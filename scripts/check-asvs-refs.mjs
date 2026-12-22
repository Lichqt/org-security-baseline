#!/usr/bin/env node
/**
 * Checks every ASVS requirement ID cited in the baseline against the official
 * ASVS 5.0.0 text vendored in plugins/asvs-baseline/skills/agent-asvs/reference/.
 *
 * Cited IDs are found in Markdown as `[1.2.3, 4.5.6]` and in Semgrep rule
 * metadata as `asvs: ["1.2.3"]`.
 *
 * Usage:
 *   node scripts/check-asvs-refs.mjs           # report; exit 1 on unknown IDs
 *   node scripts/check-asvs-refs.mjs --explain # also print each cited ID with its official text
 *
 * An unknown ID fails the check. Citing an L3 requirement prints a warning,
 * because the baseline targets L2.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN = path.join(ROOT, "plugins", "asvs-baseline");
const REFERENCE = path.join(PLUGIN, "skills", "agent-asvs", "reference");
const SCANNED = [
  path.join(PLUGIN, "skills", "secure-coding"),
  path.join(PLUGIN, "semgrep", "rules"),
  path.join(ROOT, "templates"),
  path.join(PLUGIN, "hooks"),
];
const EXPLAIN = process.argv.includes("--explain");

/**
 * Loads the official requirements from the vendored reference tables.
 * @return {Map<string, {level: number, text: string}>} Requirements by ID.
 */
export function loadRequirements() {
  const reqs = new Map();
  for (const file of fs.readdirSync(REFERENCE).filter((f) => /^V\d+(-L3)?\.md$/.test(f))) {
    for (const line of fs.readFileSync(path.join(REFERENCE, file), "utf8").split(/\r?\n/)) {
      const m = line.match(/^\| \*\*(\d+\.\d+\.\d+)\*\* \| L(\d) \| (.*) \|\s*$/);
      if (m) reqs.set(m[1], { level: Number(m[2]), text: m[3] });
    }
  }
  return reqs;
}

/**
 * Lists files to scan, recursively.
 * @param {string} dir Directory.
 * @return {string[]} Markdown, YAML and JSON file paths (JSON for prompts such as the hook's).
 */
function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return walk(p);
    return /\.(md|mdc|ya?ml|json)$/i.test(e.name) ? [p] : [];
  });
}

/**
 * Extracts cited requirement IDs with their line numbers.
 * @param {string} text File content.
 * @return {{id: string, line: number}[]} Citations.
 */
export function extractCitations(text) {
  const out = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const groups = [...line.matchAll(/\[(\d+\.\d+\.\d+(?:\s*,\s*\d+\.\d+\.\d+)*)\]/g), ...line.matchAll(/asvs:\s*\[([^\]]*)\]/g)];
    for (const g of groups) {
      for (const id of g[1].match(/\d+\.\d+\.\d+/g) ?? []) out.push({ id, line: i + 1 });
    }
  });
  return out;
}

const reqs = loadRequirements();
if (reqs.size !== 345) {
  console.error(`Expected 345 ASVS 5.0.0 requirements in ${path.relative(ROOT, REFERENCE)}, found ${reqs.size}.`);
  process.exit(1);
}

let unknown = 0;
let l3 = 0;
let total = 0;
for (const file of SCANNED.flatMap(walk)) {
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");
  for (const { id, line } of extractCitations(fs.readFileSync(file, "utf8"))) {
    total += 1;
    const req = reqs.get(id);
    if (!req) {
      unknown += 1;
      console.error(`ERROR ${rel}:${line} cites ${id}, which is not an ASVS 5.0.0 requirement`);
    } else {
      if (req.level === 3) {
        l3 += 1;
        console.warn(`WARN  ${rel}:${line} cites ${id}, an L3 requirement (baseline targets L2)`);
      }
      if (EXPLAIN) console.log(`${rel}:${line} ${id} (L${req.level}) ${req.text.slice(0, 140)}`);
    }
  }
}
console.log(`${total} citations checked: ${unknown} unknown, ${l3} at L3.`);
process.exit(unknown ? 1 : 0);
