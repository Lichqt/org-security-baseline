/**
 * Tests for the ASVS baseline Stop hook. Real semgrep/gitleaks are replaced by
 * small node scripts so the tests run anywhere: `node --test "plugins/asvs-baseline/scripts/*.test.mjs"`.
 */
import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { evaluate } from "./stop-check.mjs";

const work = fs.mkdtempSync(path.join(os.tmpdir(), "asvs-stop-test-"));
after(() => fs.rmSync(work, { recursive: true, force: true }));

const fakeSemgrep = path.join(work, "fake-semgrep.mjs");
fs.writeFileSync(
  fakeSemgrep,
  `import fs from "node:fs";
const a = process.argv.slice(2);
if (a[0] === "--version") { console.log("1.0.0"); process.exit(0); }
const files = a.filter((x) => /\\.(ts|tsx|js)$/.test(x));
const results = files.filter((f) => fs.readFileSync(f, "utf8").includes("dangerouslySetInnerHTML"))
  .map((f) => ({ check_id: "baseline.react-dangerous-html", path: f, start: { line: 1 }, extra: { message: "Unsanitized HTML" } }));
console.log(JSON.stringify({ results, errors: [] }));`,
);

const fakeGitleaks = path.join(work, "fake-gitleaks.mjs");
fs.writeFileSync(
  fakeGitleaks,
  `import fs from "node:fs"; import path from "node:path";
const a = process.argv.slice(2);
if (a[0] === "--version") { console.log("8.0.0"); process.exit(0); }
const report = a[a.indexOf("--report-path") + 1];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const leaks = walk(".").filter((f) => fs.readFileSync(f, "utf8").includes("AKIA"))
  .map((f) => ({ RuleID: "aws-access-token", File: f, StartLine: 1, Description: "AWS key", Secret: "REDACTED" }));
fs.writeFileSync(report, JSON.stringify(leaks));`,
);

/** Creates a fresh git repo with one commit and returns its path. */
function makeRepo() {
  const dir = fs.mkdtempSync(path.join(work, "repo-"));
  const git = (...args) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });
  git("init", "-q");
  git("config", "user.email", "test@example.invalid");
  git("config", "user.name", "test");
  fs.writeFileSync(path.join(dir, "README.md"), "x\n");
  git("add", ".");
  git("commit", "-qm", "init");
  return dir;
}

beforeEach(() => {
  delete process.env.ASVS_BASELINE_STOP_CHECK;
  process.env.ASVS_BASELINE_SEMGREP_BIN = fakeSemgrep;
  process.env.ASVS_BASELINE_GITLEAKS_BIN = fakeGitleaks;
});

test("re-checks after its own block but only notifies, never blocks again (no loops)", () => {
  const repo = makeRepo();
  fs.writeFileSync(path.join(repo, "a.tsx"), "<div dangerouslySetInnerHTML={x} />");
  const out = evaluate({ cwd: repo, stop_hook_active: true, session_id: "s1" });
  assert.equal(out?.decision, undefined);
  assert.match(out.systemMessage, /1 issue\(s\) remain after the agent's fix attempt:\n\[semgrep react-dangerous-html\] a\.tsx:1/);
  fs.writeFileSync(path.join(repo, "a.tsx"), "<div>{x}</div>");
  assert.equal(evaluate({ cwd: repo, stop_hook_active: true, session_id: "s1" }), null);
});

test("does nothing outside a git work tree or without changes", () => {
  assert.equal(evaluate({ cwd: work, session_id: "s2" }), null);
  assert.equal(evaluate({ cwd: makeRepo(), session_id: "s2" }), null);
});

test("blocks on a semgrep finding in a changed file", () => {
  const repo = makeRepo();
  fs.mkdirSync(path.join(repo, "src"));
  fs.writeFileSync(path.join(repo, "src", "a.tsx"), "<div dangerouslySetInnerHTML={x} />");
  const out = evaluate({ cwd: repo, session_id: "s3" });
  assert.equal(out?.decision, "block");
  assert.match(out.reason, /react-dangerous-html\] src\/a\.tsx:1/);
});

test("blocks on a gitleaks finding and never echoes the secret", () => {
  const repo = makeRepo();
  const fakeKey = "AKIA" + "ABCDEFGHIJKLMNOP"; // assembled so this file holds no secret-shaped literal
  fs.appendFileSync(path.join(repo, "README.md"), `key ${fakeKey}\n`);
  const out = evaluate({ cwd: repo, session_id: "s4" });
  assert.equal(out?.decision, "block");
  assert.match(out.reason, /aws-access-token\] README\.md:1/);
  assert.ok(!out.reason.includes(fakeKey));
});

test("warns once per session when tools are missing, without blocking", () => {
  process.env.ASVS_BASELINE_SEMGREP_BIN = path.join(work, "no-such-semgrep");
  process.env.ASVS_BASELINE_GITLEAKS_BIN = path.join(work, "no-such-gitleaks");
  const repo = makeRepo();
  fs.writeFileSync(path.join(repo, "b.ts"), "export const x = 1;\n");
  const session = `missing-${Date.now()}`;
  const first = evaluate({ cwd: repo, session_id: session });
  assert.equal(first?.decision, undefined);
  assert.match(first.systemMessage, /semgrep and gitleaks are not installed, so the ASVS baseline Stop check skipped them/);
  assert.equal(evaluate({ cwd: repo, session_id: session }), null);
});

test("can be switched off", () => {
  process.env.ASVS_BASELINE_STOP_CHECK = "off";
  const repo = makeRepo();
  fs.writeFileSync(path.join(repo, "a.tsx"), "<div dangerouslySetInnerHTML={x} />");
  assert.equal(evaluate({ cwd: repo, session_id: "s6" }), null);
});
