/**
 * Tests for install-into-repo.mjs: `node --test "scripts/*.test.mjs"`.
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { main, detectPacks, upsertBlock, parseGithubRepo, parseArgs, sourceFromNpx } from "./install-into-repo.mjs";

const work = fs.mkdtempSync(path.join(os.tmpdir(), "asvs-install-test-"));
after(() => fs.rmSync(work, { recursive: true, force: true }));

/** Creates a fake app repository. */
function makeRepo(files) {
  const dir = fs.mkdtempSync(path.join(work, "app-"));
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  }
  return dir;
}

const SOURCE = "acme/org-security-baseline";

/** Runs main() with console output silenced, against a fixed baseline repository unless opts sets one. */
function run(opts) {
  const { log, warn, error } = console;
  console.log = console.warn = console.error = () => {};
  try {
    return main({ check: false, ...(opts.check || opts.keepSource ? {} : { source: SOURCE }), ...opts });
  } finally {
    Object.assign(console, { log, warn, error });
  }
}

const snapshot = (dir) =>
  Object.fromEntries(
    fs.readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => {
        const p = path.join(e.parentPath ?? e.path, e.name);
        return [path.relative(dir, p), fs.readFileSync(p, "utf8")];
      }),
  );

test("detects packs from package.json", () => {
  const repo = makeRepo({ "package.json": JSON.stringify({ dependencies: { next: "16", "@supabase/ssr": "1", openai: "6" } }) });
  assert.deepEqual(detectPacks(repo), ["nextjs-supabase", "llm-features"]);
  assert.deepEqual(detectPacks(makeRepo({})), []);
});

test("installs, keeps existing AGENTS.md content, and is idempotent", () => {
  const repo = makeRepo({
    "package.json": JSON.stringify({ dependencies: { next: "16" } }),
    "AGENTS.md": "# Project rules\n\nKeep this.\n",
    "CLAUDE.md": "@AGENTS.md\n",
  });
  assert.equal(run({ repo }), 0);
  const agents = fs.readFileSync(path.join(repo, "AGENTS.md"), "utf8");
  assert.match(agents, /^# Project rules\n\nKeep this\.\n\n<!-- BEGIN:asvs-baseline -->/);
  assert.match(agents, /ASVS 5\.0\.0 at level L2/);
  assert.ok(fs.existsSync(path.join(repo, ".cursor/rules/asvs-core.mdc")));
  assert.ok(fs.existsSync(path.join(repo, ".cursor/rules/asvs-nextjs-supabase.mdc")));
  assert.ok(!fs.existsSync(path.join(repo, ".cursor/rules/asvs-llm-features.mdc")));
  const core = fs.readFileSync(path.join(repo, ".cursor/rules/asvs-core.mdc"), "utf8");
  assert.match(core, /^---\ndescription: .+\nalwaysApply: true\n---\n/);
  assert.match(core, /# Procedure\n\n## While writing/);
  assert.doesNotMatch(fs.readFileSync(path.join(repo, ".cursor/rules/asvs-nextjs-supabase.mdc"), "utf8"), /rules\/core\.md/);
  assert.match(fs.readFileSync(path.join(repo, ".github/workflows/security.yml"), "utf8"), /uses: acme\/org-security-baseline\/\.github\/workflows\/asvs-baseline\.yml@v1\n/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(repo, ".asvs-baseline.json"), "utf8")).source, SOURCE);

  const before = snapshot(repo);
  assert.equal(run({ repo }), 0);
  assert.deepEqual(snapshot(repo), before);
  assert.equal(run({ repo, check: true }), 0);
});

test("check reports hand edits, and a re-install restores them", () => {
  const repo = makeRepo({ "package.json": JSON.stringify({ dependencies: { next: "16" } }) });
  run({ repo });
  const rule = path.join(repo, ".cursor/rules/asvs-core.mdc");
  fs.appendFileSync(rule, "\n- relaxed rule\n");
  assert.equal(run({ repo, check: true }), 1);
  run({ repo });
  assert.equal(run({ repo, check: true }), 0);
});

test("check tolerates CRLF checkouts", () => {
  const repo = makeRepo({});
  run({ repo, packs: [] });
  const rule = path.join(repo, ".cursor/rules/asvs-core.mdc");
  fs.writeFileSync(rule, fs.readFileSync(rule, "utf8").replace(/\n/g, "\r\n"));
  assert.equal(run({ repo, check: true }), 0);
});

test("remembers packs and level, and removes rules of dropped packs", () => {
  const repo = makeRepo({});
  run({ repo, packs: ["nextjs-supabase", "llm-features"], level: "L3" });
  assert.match(fs.readFileSync(path.join(repo, "docs/security/asvs/README.md"), "utf8"), /\*\*L3\*\*/);
  run({ repo });
  assert.ok(fs.existsSync(path.join(repo, ".cursor/rules/asvs-llm-features.mdc")));
  run({ repo, packs: ["nextjs-supabase"] });
  assert.ok(!fs.existsSync(path.join(repo, ".cursor/rules/asvs-llm-features.mdc")));
  assert.equal(run({ repo, check: true }), 0);
});

test("does not overwrite repo-owned files", () => {
  const repo = makeRepo({ "CLAUDE.md": "custom\n", "docs/security/asvs/README.md": "ours\n" });
  run({ repo, packs: [] });
  assert.equal(fs.readFileSync(path.join(repo, "CLAUDE.md"), "utf8"), "custom\n");
  assert.equal(fs.readFileSync(path.join(repo, "docs/security/asvs/README.md"), "utf8"), "ours\n");
});

test("upsertBlock replaces only the marked block", () => {
  const first = upsertBlock("a\n", "one");
  const second = upsertBlock(`${first}z\n`, "two");
  assert.equal(second, "a\n\n<!-- BEGIN:asvs-baseline -->\ntwo\n<!-- END:asvs-baseline -->\nz\n");
});

test("copies the Semgrep rules and records the hash of each whole managed file", () => {
  const repo = makeRepo({});
  run({ repo, packs: [] });
  const rulesDir = path.join(repo, ".semgrep/asvs-baseline");
  const rules = fs.readdirSync(rulesDir);
  assert.ok(rules.length > 0 && rules.every((f) => f.endsWith(".yml")), "only rule files are copied");
  const lines = fs.readFileSync(path.join(repo, ".asvs-baseline.sha256"), "utf8").trimEnd().split("\n");
  const hashes = Object.fromEntries(lines.map((l) => { const m = l.match(/^([0-9a-f]{64}) {2}(\S+)$/); assert.ok(m, `sha256sum format: ${l}`); return [m[2], m[1]]; }));
  for (const rule of rules) assert.ok(hashes[`.semgrep/asvs-baseline/${rule}`], `hash recorded for ${rule}`);
  assert.ok(hashes[".github/workflows/security.yml"]);
  assert.ok(!("AGENTS.md" in hashes), "shared files with a marked block are not hashed");
  for (const [rel, hash] of Object.entries(hashes)) {
    assert.equal(crypto.createHash("sha256").update(fs.readFileSync(path.join(repo, rel))).digest("hex"), hash, rel);
  }
});

test("removes Semgrep rules that the baseline no longer ships", () => {
  const repo = makeRepo({ ".semgrep/asvs-baseline/retired-rule.yml": "rules: []\n", ".semgrep/own-rule.yml": "rules: []\n" });
  run({ repo, packs: [] });
  assert.ok(!fs.existsSync(path.join(repo, ".semgrep/asvs-baseline/retired-rule.yml")));
  assert.ok(fs.existsSync(path.join(repo, ".semgrep/own-rule.yml")), "repo-owned rules outside the baseline folder stay");
  assert.equal(run({ repo, check: true }), 0);
});

test("the reusable workflow expects the version the installer writes", () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const workflow = fs.readFileSync(path.join(root, ".github/workflows/asvs-baseline.yml"), "utf8");
  const plugin = JSON.parse(fs.readFileSync(path.join(root, "plugins/asvs-baseline/.claude-plugin/plugin.json"), "utf8"));
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.equal(workflow.match(/^\s+BASELINE_VERSION: (\S+)$/m)?.[1], plugin.version);
  assert.equal(pkg.version, plugin.version, "package.json, which npx runs, has the same version");
  assert.equal(pkg.bin["asvs-baseline"], "scripts/install-into-repo.mjs");
});

test("reads owner/repo from github.com remotes", () => {
  for (const url of [
    "https://github.com/acme/org-security-baseline.git",
    "https://github.com/acme/org-security-baseline",
    "https://someone@github.com/acme/org-security-baseline.git\n",
    "git@github.com:acme/org-security-baseline.git",
    "ssh://git@github.com/acme/org-security-baseline.git",
  ]) assert.equal(parseGithubRepo(url), "acme/org-security-baseline", url);
  assert.equal(parseGithubRepo("https://gitlab.com/acme/org-security-baseline.git"), null);
  assert.equal(parseGithubRepo("https://github.com/acme"), null);
});

test("writes the same rules for Claude Code, packs scoped by paths, and no hooks", () => {
  const repo = makeRepo({});
  run({ repo, packs: ["nextjs-supabase", "llm-features"] });
  const read = (rel) => fs.readFileSync(path.join(repo, rel), "utf8");
  const body = (text) => text.slice(text.indexOf("<!-- Generated"));
  assert.equal(body(read(".claude/rules/asvs-core.md")), body(read(".cursor/rules/asvs-core.mdc")), "same core rules as Cursor");
  assert.match(read(".claude/rules/asvs-core.md"), /^<!-- Generated/, "core: no paths, always loaded");
  assert.match(read(".claude/rules/asvs-nextjs-supabase.md"), /^---\npaths:\n {2}- "\*\*\/\*\.ts"\n(.+\n)*---\n/);
  assert.match(read(".claude/rules/asvs-llm-features.md"), /^<!-- Generated/, "a pack without globs is always loaded");
  assert.doesNotMatch(read("AGENTS.md"), /^@/m, "no import line");
  for (const rel of [".claude/settings.json", ".cursor/hooks.json"]) assert.ok(!fs.existsSync(path.join(repo, rel)), `${rel} is not written`);
  run({ repo, packs: [] });
  assert.ok(!fs.existsSync(path.join(repo, ".claude/rules/asvs-nextjs-supabase.md")), "rules of dropped packs are removed");
  assert.ok(!fs.existsSync(path.join(repo, ".claude/rules/asvs-llm-features.md")));
});

test("the source is remembered and can move", () => {
  const repo = makeRepo({});
  run({ repo, packs: [] });
  assert.equal(run({ repo, check: true }), 0);
  run({ repo, source: "neworg/org-security-baseline" });
  assert.match(fs.readFileSync(path.join(repo, ".github/workflows/security.yml"), "utf8"), /uses: neworg\/org-security-baseline\//);
  run({ repo, keepSource: true });
  assert.equal(run({ repo, check: true }), 0, "the moved source is remembered");
});

test("rejects a malformed --source", () => {
  assert.throws(() => run({ repo: makeRepo({}), packs: [], source: "not a repo" }), /--source must look like owner\/repo/);
});

test("installs into the current folder when no folder is given", () => {
  assert.equal(parseArgs([]).repo, ".");
  assert.equal(parseArgs(["--check"]).repo, ".");
  assert.throws(() => parseArgs(["--pr"]), /Unknown option: --pr/);
});

test("a re-run adds the packs of new dependencies; --packs sets the exact list", () => {
  const repo = makeRepo({ "package.json": JSON.stringify({ dependencies: { next: "16" } }) });
  run({ repo });
  const state = () => JSON.parse(fs.readFileSync(path.join(repo, ".asvs-baseline.json"), "utf8")).packs;
  assert.deepEqual(state(), ["nextjs-supabase"]);
  fs.writeFileSync(path.join(repo, "package.json"), JSON.stringify({ dependencies: { next: "16", ai: "5" } }));
  run({ repo });
  assert.deepEqual(state(), ["nextjs-supabase", "llm-features"]);
  assert.ok(fs.existsSync(path.join(repo, ".claude/rules/asvs-llm-features.md")));
  run({ repo, packs: ["llm-features"] });
  assert.deepEqual(state(), ["llm-features"], "--packs can drop a pack even when the dependency is there");
});

test("finds the repository npx fetched the baseline from", () => {
  const modules = path.join(makeRepo({}), "node_modules");
  const root = path.join(modules, "org-security-baseline");
  fs.mkdirSync(root, { recursive: true });
  assert.equal(sourceFromNpx(root), null, "no lock file");
  fs.writeFileSync(path.join(modules, ".package-lock.json"), JSON.stringify({
    packages: { "node_modules/org-security-baseline": { resolved: "git+ssh://git@github.com/acme/org-security-baseline.git#0123abc" } },
  }));
  assert.equal(sourceFromNpx(root), "acme/org-security-baseline");
});

test("adds .gitignore exceptions so the agent rules get committed", { skip: spawnSync("git", ["--version"]).status !== 0 }, () => {
  const repo = makeRepo({ ".gitignore": "node_modules/\n.claude/\n" });
  spawnSync("git", ["init", "-q", repo]);
  const ignored = (rel) => spawnSync("git", ["-C", repo, "check-ignore", "-q", rel]).status === 0;
  run({ repo, packs: [] });
  assert.ok(!ignored(".claude/rules/asvs-core.md"), "rules are no longer ignored");
  assert.ok(ignored(".claude/settings.local.json"), "the rest of .claude/ stays ignored");
  assert.ok(!ignored(".cursor/rules/asvs-core.mdc"));
  const gitignore = fs.readFileSync(path.join(repo, ".gitignore"), "utf8");
  assert.match(gitignore, /^node_modules\/\n\.claude\/\n\n# asvs-baseline: .+\n!\.claude\/\n\.claude\/\*\n!\.claude\/rules\/\n$/);
  run({ repo });
  assert.equal(fs.readFileSync(path.join(repo, ".gitignore"), "utf8"), gitignore, "a second run adds nothing");
});
