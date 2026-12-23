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
import { main, detectPacks, upsertBlock, parseGithubRepo, mergeClaudeSettings, mergeCursorHooks } from "./install-into-repo.mjs";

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
const REVIEWER = "ASVS baseline: reviewing changed files...";
const ourHooks = (settings) => (settings.hooks?.Stop ?? []).flatMap((g) => g.hooks).filter((h) => h.statusMessage === REVIEWER);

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
  const settings = JSON.parse(fs.readFileSync(path.join(repo, ".claude/settings.json"), "utf8"));
  const [hook] = settings.hooks.Stop[0].hooks;
  assert.equal(hook.type, "agent");
  assert.equal(hook.model, "haiku");
  assert.equal(hook.statusMessage, REVIEWER);
  assert.ok(!("enabledPlugins" in settings) && !("extraKnownMarketplaces" in settings), "no plugin is declared");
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
  assert.equal(workflow.match(/^\s+BASELINE_VERSION: (\S+)$/m)?.[1], plugin.version);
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

test("merges the reviewer hook, keeping other settings and hooks, and leaves correct files untouched", () => {
  const other = { type: "command", command: "npm run lint" };
  const current = JSON.stringify({ permissions: { allow: ["Bash(npm test)"] }, hooks: { Stop: [{ hooks: [other] }], PreToolUse: [{ matcher: "Bash", hooks: [other] }] } }, null, 2) + "\n";
  const merged = JSON.parse(mergeClaudeSettings(current));
  assert.deepEqual(merged.permissions, { allow: ["Bash(npm test)"] });
  assert.deepEqual(merged.hooks.PreToolUse, [{ matcher: "Bash", hooks: [other] }]);
  assert.deepEqual(merged.hooks.Stop[0], { hooks: [other] }, "an unrelated Stop hook stays first");
  assert.equal(ourHooks(merged).length, 1);
  const done = mergeClaudeSettings(current);
  const reformatted = JSON.stringify(JSON.parse(done));
  assert.equal(mergeClaudeSettings(reformatted), reformatted, "already correct: formatting kept");
  assert.throws(() => mergeClaudeSettings("{ nope"), /not valid JSON/);
});

test("replaces an older copy of the reviewer hook instead of adding a second one", () => {
  const old = { type: "agent", prompt: "old prompt", statusMessage: REVIEWER };
  const merged = JSON.parse(mergeClaudeSettings(JSON.stringify({ hooks: { Stop: [{ hooks: [old] }, { hooks: [old] }] } })));
  assert.equal(ourHooks(merged).length, 1);
  assert.notEqual(ourHooks(merged)[0].prompt, "old prompt");
  assert.equal(merged.hooks.Stop.length, 1, "the emptied duplicate group is dropped");
});

test("removes the plugin entries written by earlier versions", () => {
  const merged = JSON.parse(mergeClaudeSettings(JSON.stringify({
    extraKnownMarketplaces: { "security-baseline": { source: { source: "github", repo: SOURCE } }, other: { source: { source: "github", repo: "x/y" } } },
    enabledPlugins: { "asvs-baseline@security-baseline": true },
  })));
  assert.deepEqual(Object.keys(merged.extraKnownMarketplaces), ["other"]);
  assert.ok(!("enabledPlugins" in merged));
});

test("check reports an edited or removed reviewer hook, and the source is remembered and can move", () => {
  const repo = makeRepo({ ".claude/settings.json": `{ "model": "opus" }\n` });
  run({ repo, packs: [] });
  const file = path.join(repo, ".claude/settings.json");
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).model, "opus");
  const settings = JSON.parse(fs.readFileSync(file, "utf8"));
  ourHooks(settings)[0].model = "opus";
  fs.writeFileSync(file, JSON.stringify(settings));
  assert.equal(run({ repo, check: true }), 1, "edited hook");
  fs.writeFileSync(file, JSON.stringify({ model: "opus" }));
  assert.equal(run({ repo, check: true }), 1, "removed hook");
  run({ repo, keepSource: true });
  assert.equal(run({ repo, check: true }), 0);

  run({ repo, source: "neworg/org-security-baseline" });
  assert.match(fs.readFileSync(path.join(repo, ".github/workflows/security.yml"), "utf8"), /uses: neworg\/org-security-baseline\//);
  run({ repo, keepSource: true });
  assert.equal(run({ repo, check: true }), 0, "the moved source is remembered");
});

const cursorOurs = (config, event) => (config.hooks?.[event] ?? []).filter((h) => h.command?.includes("asvs-review.mjs"));

test("writes the Cursor hooks and their script, keeping other hooks, without duplicates", () => {
  const other = { command: "npm run lint" };
  const repo = makeRepo({ ".cursor/hooks.json": JSON.stringify({ version: 1, hooks: { stop: [other], beforeShellExecution: [other] } }) });
  run({ repo, packs: [] });
  const config = JSON.parse(fs.readFileSync(path.join(repo, ".cursor/hooks.json"), "utf8"));
  assert.equal(config.version, 1);
  assert.deepEqual(config.hooks.beforeShellExecution, [other]);
  assert.deepEqual(config.hooks.stop[0], other, "an unrelated stop hook stays first");
  assert.equal(cursorOurs(config, "stop").length, 1);
  assert.match(cursorOurs(config, "stop")[0].command, /^node \.cursor\/hooks\/asvs-review\.mjs stop$/);
  assert.equal(cursorOurs(config, "afterFileEdit").length, 1);
  assert.ok(fs.existsSync(path.join(repo, ".cursor/hooks/asvs-review.mjs")));
  assert.match(fs.readFileSync(path.join(repo, ".asvs-baseline.sha256"), "utf8"), / {2}\.cursor\/hooks\/asvs-review\.mjs\n/);

  const stale = { version: 1, hooks: { stop: [{ command: "node old/asvs-review.mjs stop" }, { command: "node .cursor/hooks/asvs-review.mjs stop" }] } };
  const merged = JSON.parse(mergeCursorHooks(JSON.stringify(stale)));
  assert.equal(merged.hooks.stop.length, 1, "an older copy is replaced, not duplicated");
  const done = JSON.stringify(JSON.parse(mergeCursorHooks(null)));
  assert.equal(mergeCursorHooks(done), done, "already correct: formatting kept");
  assert.throws(() => mergeCursorHooks("{ nope"), /not valid JSON/);
});

test("check reports edited or removed Cursor hooks", () => {
  const repo = makeRepo({});
  run({ repo, packs: [] });
  const hooks = path.join(repo, ".cursor/hooks.json");
  const script = path.join(repo, ".cursor/hooks/asvs-review.mjs");
  const good = { hooks: fs.readFileSync(hooks, "utf8"), script: fs.readFileSync(script, "utf8") };
  fs.writeFileSync(hooks, JSON.stringify({ version: 1, hooks: {} }));
  assert.equal(run({ repo, check: true }), 1, "removed hooks");
  fs.writeFileSync(hooks, good.hooks);
  fs.writeFileSync(script, good.script.replace("once per turn", "never"));
  assert.equal(run({ repo, check: true }), 1, "edited script");
  fs.writeFileSync(script, good.script);
  assert.equal(run({ repo, check: true }), 0);
});

test("rejects a malformed --source", () => {
  assert.throws(() => run({ repo: makeRepo({}), packs: [], source: "not a repo" }), /--source must look like owner\/repo/);
});
