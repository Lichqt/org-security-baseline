/**
 * Tests for install-into-repo.mjs: `node --test "scripts/*.test.mjs"`.
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { main, detectPacks, upsertBlock } from "./install-into-repo.mjs";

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

/** Runs main() with console output silenced. */
function run(opts) {
  const { log, warn, error } = console;
  console.log = console.warn = console.error = () => {};
  try {
    return main({ check: false, ...opts });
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
  assert.match(fs.readFileSync(path.join(repo, ".github/workflows/security.yml"), "utf8"), /asvs-baseline\.yml@v1\n/);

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
  assert.equal(workflow.match(/^\s+BASELINE_VERSION: (\S+)$/m)?.[1], plugin.version);
});
