// Tests for the Cursor review hook script that the installer copies to .cursor/hooks/asvs-review.mjs.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "templates", "repo", "cursor", "asvs-review.mjs");
const work = fs.mkdtempSync(path.join(os.tmpdir(), "asvs-review-test-"));
const repo = fs.mkdtempSync(path.join(work, "repo-"));
const tmp = fs.mkdtempSync(path.join(work, "tmp-"));
after(() => fs.rmSync(work, { recursive: true, force: true }));

/** Runs one hook call as Cursor does: from the repository root, with the input on stdin. */
function hook(mode, input) {
  const raw = typeof input === "string" ? input : JSON.stringify(input);
  const r = spawnSync(process.execPath, [SCRIPT, mode], { cwd: repo, input: raw, encoding: "utf8", env: { ...process.env, TMPDIR: tmp, TEMP: tmp, TMP: tmp } });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

let n = 0;
const conversation = () => `conv-${++n}`;
const edit = (id, rel) => hook("record", { conversation_id: id, file_path: path.join(repo, rel) });

test("asks once per turn to review the code files edited in it", () => {
  const id = conversation();
  assert.deepEqual(edit(id, "src/Perfil.tsx"), {});
  edit(id, "src/Perfil.tsx");
  edit(id, "app/api/route.ts");
  const out = hook("stop", { conversation_id: id, status: "completed", loop_count: 0 });
  assert.match(out.followup_message, /\.cursor\/rules\/asvs-core\.mdc/);
  assert.match(out.followup_message, /^- src\/Perfil\.tsx$/m);
  assert.match(out.followup_message, /^- app\/api\/route\.ts$/m);
  assert.equal(out.followup_message.match(/Perfil\.tsx/g).length, 1, "each file once");
  assert.deepEqual(hook("stop", { conversation_id: id, status: "completed", loop_count: 0 }), {}, "the list was cleared");
});

test("skips Markdown, text, lockfiles and images", () => {
  const id = conversation();
  for (const f of ["README.md", "notes.txt", "package-lock.json", "pnpm-lock.yaml", "logo.png"]) edit(id, f);
  assert.deepEqual(hook("stop", { conversation_id: id, status: "completed", loop_count: 0 }), {});
});

test("does not review the review turn itself", () => {
  const id = conversation();
  edit(id, "src/fix.ts");
  assert.deepEqual(hook("stop", { conversation_id: id, status: "completed", loop_count: 1 }), {});
  assert.deepEqual(hook("stop", { conversation_id: id, status: "completed", loop_count: 0 }), {}, "and forgets its edits");
});

test("keeps the list when the turn was cancelled", () => {
  const id = conversation();
  edit(id, "src/a.ts");
  assert.deepEqual(hook("stop", { conversation_id: id, status: "aborted", loop_count: 0 }), {});
  assert.match(hook("stop", { conversation_id: id, status: "completed", loop_count: 0 }).followup_message, /src\/a\.ts/);
});

test("keeps conversations apart", () => {
  const a = conversation();
  const b = conversation();
  edit(a, "src/a.ts");
  assert.deepEqual(hook("stop", { conversation_id: b, status: "completed", loop_count: 0 }), {});
  assert.ok(hook("stop", { conversation_id: a, status: "completed", loop_count: 0 }).followup_message);
});

test("answers {} to broken input or an unknown mode", () => {
  assert.deepEqual(hook("stop", "{ nope"), {});
  assert.deepEqual(hook("record", ""), {});
  assert.deepEqual(hook("other", { conversation_id: "x" }), {});
});
