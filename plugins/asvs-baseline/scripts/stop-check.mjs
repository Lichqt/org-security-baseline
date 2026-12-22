#!/usr/bin/env node
/**
 * ASVS baseline Stop hook for Claude Code.
 *
 * Before the agent ends its turn, scans the files changed in the working tree
 * (tracked changes against HEAD plus untracked, non-ignored files) with:
 *   - semgrep: OWASP registry rules plus the baseline's own rules (V1, V8, V13, V14 patterns)
 *   - gitleaks: hard-coded secrets (V13.3), with secrets redacted in the output
 *
 * Findings block the stop and are handed back to the agent as the reason, so it
 * fixes them before finishing. The Stop after that block (stop_hook_active) scans
 * again but only tells the user what is left, so it can never loop. Missing tools
 * never block: the user sees a one-time notice per session instead.
 *
 * Environment:
 *   ASVS_BASELINE_STOP_CHECK=off        disable the hook
 *   ASVS_BASELINE_SEMGREP_CONFIGS       comma-separated semgrep configs replacing the registry packs
 *                                       (the baseline's own rules are always added)
 *   ASVS_BASELINE_SEMGREP_BIN / ASVS_BASELINE_GITLEAKS_BIN
 *                                       override the tool binaries (a .mjs/.js path runs with node)
 *
 * Exit code is always 0; the decision is carried by the JSON written to stdout.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OWN_RULES = path.join(PLUGIN_ROOT, "semgrep", "rules");
const DEFAULT_REGISTRY_CONFIGS = ["p/owasp-top-ten"];
const MAX_REPORTED = 30;
const BATCH_SIZE = 100;

/**
 * Runs a tool binary, resolving .mjs/.js overrides to the current node.
 * @param {string} bin Executable name or path.
 * @param {string[]} args Arguments.
 * @param {import("node:child_process").SpawnSyncOptions} opts Spawn options.
 * @return {import("node:child_process").SpawnSyncReturns<string>} Result.
 */
function run(bin, args, opts = {}) {
  const isScript = /\.(m?js)$/i.test(bin);
  const cmd = isScript ? process.execPath : bin;
  const fullArgs = isScript ? [bin, ...args] : args;
  return spawnSync(cmd, fullArgs, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...opts });
}

/**
 * Tells whether a tool can be started.
 * @param {string} bin Executable name or path.
 * @return {boolean} True when `<bin> --version` runs.
 */
function available(bin) {
  const res = run(bin, ["--version"]);
  return !res.error && res.status === 0;
}

/**
 * Lists changed files (tracked vs HEAD, staged when there is no HEAD, and untracked).
 * @param {string} cwd Repository directory.
 * @return {string[] | null} Repo-relative paths that still exist, or null outside a git work tree.
 */
export function changedFiles(cwd) {
  const inside = run("git", ["rev-parse", "--is-inside-work-tree"], { cwd });
  if (inside.status !== 0 || inside.stdout.trim() !== "true") return null;
  const hasHead = run("git", ["rev-parse", "--verify", "HEAD"], { cwd }).status === 0;
  const tracked = hasHead
    ? run("git", ["diff", "--name-only", "-z", "HEAD"], { cwd })
    : run("git", ["diff", "--name-only", "-z", "--cached"], { cwd });
  const untracked = run("git", ["ls-files", "--others", "--exclude-standard", "-z"], { cwd });
  const names = `${tracked.stdout ?? ""}${untracked.stdout ?? ""}`.split("\0").filter(Boolean);
  return [...new Set(names)].filter((f) => {
    try {
      return fs.statSync(path.join(cwd, f)).isFile();
    } catch {
      return false;
    }
  });
}

/**
 * Runs semgrep on the given files.
 * @param {string} bin Semgrep binary.
 * @param {string} cwd Repository directory.
 * @param {string[]} files Repo-relative paths.
 * @return {{findings: string[], errors: string[]}} Formatted findings and tool errors.
 */
export function runSemgrep(bin, cwd, files) {
  const override = process.env.ASVS_BASELINE_SEMGREP_CONFIGS;
  const configs = override ? override.split(",").map((c) => c.trim()).filter(Boolean) : DEFAULT_REGISTRY_CONFIGS;
  const configArgs = [...configs, OWN_RULES].flatMap((c) => ["--config", c]);
  const findings = [];
  const errors = [];
  for (let i = 0; i < files.length; i += BATCH_SIZE) {
    const batch = files.slice(i, i + BATCH_SIZE);
    const res = run(bin, ["scan", ...configArgs, "--json", "--quiet", "--metrics=off", "--disable-version-check", ...batch], { cwd });
    let report;
    try {
      report = JSON.parse(res.stdout);
    } catch {
      errors.push(`semgrep did not return JSON (exit ${res.status}): ${(res.stderr || "").trim().slice(0, 300)}`);
      continue;
    }
    for (const r of report.results ?? []) {
      const id = String(r.check_id ?? "").split(".").pop();
      const msg = String(r.extra?.message ?? "").replace(/\s+/g, " ").trim();
      findings.push(`[semgrep ${id}] ${String(r.path).replace(/\\/g, "/")}:${r.start?.line ?? "?"} — ${msg}`);
    }
    for (const e of report.errors ?? []) {
      if (e.level === "error") errors.push(`semgrep: ${String(e.message ?? e.type).slice(0, 300)}`);
    }
  }
  return { findings, errors };
}

/**
 * Runs gitleaks over a temporary copy of the changed files, keeping repo-relative
 * paths so `.gitleaksignore` fingerprints still match. Secrets are redacted.
 * @param {string} bin Gitleaks binary.
 * @param {string} cwd Repository directory.
 * @param {string[]} files Repo-relative paths.
 * @return {{findings: string[], errors: string[]}} Formatted findings and tool errors.
 */
export function runGitleaks(bin, cwd, files) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "asvs-gitleaks-"));
  try {
    for (const f of files) {
      const dest = path.join(tmp, f);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(cwd, f), dest);
    }
    const reportPath = path.join(os.tmpdir(), `asvs-gitleaks-${process.pid}-${Date.now()}.json`);
    const args = ["dir", ".", "--redact", "--no-banner", "--exit-code", "0", "--report-format", "json", "--report-path", reportPath];
    const ignore = path.join(cwd, ".gitleaksignore");
    if (fs.existsSync(ignore)) args.push("--gitleaks-ignore-path", ignore);
    const config = path.join(cwd, ".gitleaks.toml");
    if (fs.existsSync(config)) args.push("--config", config);
    const res = run(bin, args, { cwd: tmp });
    let leaks;
    try {
      leaks = JSON.parse(fs.readFileSync(reportPath, "utf8"));
    } catch {
      return { findings: [], errors: [`gitleaks did not write a report (exit ${res.status}): ${(res.stderr || "").trim().slice(0, 300)}`] };
    } finally {
      fs.rmSync(reportPath, { force: true });
    }
    const findings = (leaks ?? []).map(
      (l) => `[gitleaks ${l.RuleID}] ${String(l.File).replace(/\\/g, "/").replace(/^\.\//, "")}:${l.StartLine} — ${l.Description} (secret redacted)`,
    );
    return { findings, errors: [] };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Shows a notice to the user at most once per session.
 * @param {string} sessionId Session id from the hook input.
 * @param {string} message Notice text.
 * @return {object | null} Hook output, or null when already shown.
 */
function noticeOnce(sessionId, message) {
  const marker = path.join(os.tmpdir(), `asvs-baseline-notice-${String(sessionId || "nosession").replace(/[^\w-]/g, "")}`);
  if (fs.existsSync(marker)) return null;
  try {
    fs.writeFileSync(marker, "");
  } catch {
    // A notice shown twice is acceptable.
  }
  return { systemMessage: message };
}

/**
 * Decides the hook output for one Stop event.
 * @param {object} input Parsed hook input (cwd, session_id, stop_hook_active).
 * @return {object | null} JSON to print, or null for a silent pass.
 */
export function evaluate(input) {
  if (process.env.ASVS_BASELINE_STOP_CHECK === "off") return null;
  const cwd = input.cwd || process.cwd();
  const files = changedFiles(cwd);
  if (!files || files.length === 0) return null;

  const semgrepBin = process.env.ASVS_BASELINE_SEMGREP_BIN || "semgrep";
  const gitleaksBin = process.env.ASVS_BASELINE_GITLEAKS_BIN || "gitleaks";
  const missing = [];
  const findings = [];
  const errors = [];

  if (available(semgrepBin)) {
    const r = runSemgrep(semgrepBin, cwd, files);
    findings.push(...r.findings);
    errors.push(...r.errors);
  } else missing.push("semgrep");

  if (available(gitleaksBin)) {
    const r = runGitleaks(gitleaksBin, cwd, files);
    findings.push(...r.findings);
    errors.push(...r.errors);
  } else missing.push("gitleaks");

  if (findings.length > 0) {
    const shown = findings.slice(0, MAX_REPORTED);
    const more = findings.length > shown.length ? `\n…and ${findings.length - shown.length} more.` : "";
    // A Stop that follows this hook's own block re-checks the fix but never blocks
    // again, so the agent cannot loop: what is left goes to the user instead.
    if (input.stop_hook_active) {
      return {
        systemMessage:
          `ASVS baseline check: ${findings.length} issue(s) remain after the agent's fix attempt:\n` +
          `${shown.join("\n")}${more}\nCI will block them too; ask the agent to fix them or suppress them with a reason.`,
      };
    }
    return {
      decision: "block",
      reason:
        `ASVS baseline check found ${findings.length} issue(s) in the files you changed:\n` +
        `${shown.join("\n")}${more}\n\n` +
        "Fix each one before finishing (see the asvs-baseline:secure-coding skill). " +
        "If one is a false positive, add an inline `nosemgrep: <rule-id>` comment with a one-line justification " +
        "(or a .gitleaksignore fingerprint for gitleaks) and tell the user which ones you suppressed and why.",
    };
  }

  const notes = [];
  if (missing.length) notes.push(`${missing.join(" and ")} ${missing.length > 1 ? "are" : "is"} not installed, so the ASVS baseline Stop check skipped ${missing.length > 1 ? "them" : "it"} (CI still runs ${missing.length > 1 ? "them" : "it"}).`);
  if (errors.length) notes.push(`ASVS baseline check could not complete: ${errors.join(" | ")}`);
  return notes.length ? noticeOnce(input.session_id, notes.join(" ")) : null;
}

/**
 * Reads all of stdin.
 * @return {Promise<string>} Stdin text.
 */
async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let input = {};
  try {
    input = JSON.parse((await readStdin()) || "{}");
  } catch {
    input = {};
  }
  try {
    const out = evaluate(input);
    if (out) process.stdout.write(JSON.stringify(out));
  } catch (err) {
    process.stdout.write(JSON.stringify({ systemMessage: `ASVS baseline Stop check failed: ${err?.message ?? err}` }));
  }
  process.exit(0);
}
