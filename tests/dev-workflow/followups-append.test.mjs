// scripts/followups/append.mjs: work items are appended to the follow-up state as pending
// subtasks, without rewriting the lines already there.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { appendItems } from "../../skills/dev-workflow/scripts/followups/append.mjs";
import { buildPage } from "../../skills/dev-workflow/scripts/state/page.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const script = join(repoRoot, "skills", "dev-workflow", "scripts", "followups", "append.mjs");
const NOW = new Date("2026-01-02T03:04:05Z");

const ITEM = { title: "Fix the stale link", description: "docs/guide.md links to a removed page; found during the sample task", verification_hint: "The link resolves" };
const OTHER = { title: "Rename the helper", description: "lib/util.js: rename tmp() to scratchDir()", verification_hint: "Tests pass" };

const STATE = `---
parent_task: "Sample parent"
slug: "sample"
created_at: "2026-01-01T00:00:00Z"
subtasks:
  - id: 1
    title: "First"
    description: "Do the first thing"
    verification_hint: "It works"
    depends_on: []
    status: completed
    pr: null
    branch: null
  - id: 4
    title: "Fourth"
    description: "Do the fourth thing"
    verification_hint: "It works"
    depends_on: [1]
    status: pending
    pr: null
    branch: null
---

Sample parent.
`;

function run(file, stdin) {
  return spawnSync(process.execPath, [script, "--file", file], { input: stdin, encoding: "utf8" });
}

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), "followups-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("a missing file becomes a new state holding the items", () => {
  const { text, ids } = appendItems(null, [ITEM, OTHER], NOW);
  assert.deepEqual(ids, [1, 2]);
  assert.match(text, /^---\nparent_task: ".+"\nslug: "followups"\ncreated_at: "2026-01-02T03:04:05.000Z"\nsubtasks:\n  - id: 1\n/);
  assert.match(text, /\n {4}status: pending\n {4}pr: null\n {4}branch: null\n---\n/);
});

test("items go after the last subtask and take the ids after the largest one", () => {
  const { text, ids } = appendItems(STATE, [ITEM, OTHER], NOW);
  assert.deepEqual(ids, [5, 6]);
  const cut = STATE.indexOf("---\n\nSample parent.");
  assert.equal(text.slice(0, cut), STATE.slice(0, cut));
  assert.ok(text.endsWith("---\n\nSample parent.\n"));
  assert.match(text.slice(cut), /^ {2}- id: 5\n {4}title: "Fix the stale link"\n[\s\S]+ {2}- id: 6\n/);
});

test("the page builder reads the result", () => {
  const { text } = appendItems(STATE, [ITEM], NOW);
  const page = buildPage(text, NOW);
  assert.match(page, /1 of 3 completed/);
  assert.match(page, /Fix the stale link/);
});

test("a top-level key after subtasks stays after the new items", () => {
  const state = STATE.replace("---\n\nSample parent.", 'pr_stack:\n  trunk: "main"\n  top: "sample-4"\n---\n\nSample parent.');
  const { text } = appendItems(state, [ITEM], NOW);
  assert.ok(text.indexOf("- id: 5") < text.indexOf("pr_stack:"));
  assert.ok(text.indexOf("- id: 4") < text.indexOf("- id: 5"));
});

test("an empty inline list becomes a block list", () => {
  const state = '---\nparent_task: "P"\nslug: "s"\ncreated_at: "2026-01-01T00:00:00Z"\nsubtasks: []\n---\n';
  const { text, ids } = appendItems(state, [ITEM], NOW);
  assert.deepEqual(ids, [1]);
  assert.match(text, /\nsubtasks:\n {2}- id: 1\n/);
});

test("new items follow the file's own indentation", () => {
  const state = STATE.replace(/^ {4}/gm, "      ").replace(/^ {2}- id/gm, "    - id");
  const { text } = appendItems(state, [ITEM], NOW);
  assert.match(text, /\n {4}- id: 5\n {6}title: /);
});

test("a list written without indentation is continued without indentation", () => {
  const state = STATE.replace(/^ {2}/gm, "");
  const { text, ids } = appendItems(state, [ITEM], NOW);
  assert.deepEqual(ids, [5]);
  assert.match(text, /\n- id: 4\n[\s\S]+\n- id: 5\n {2}title: /);
});

test("a comment line at column 0 does not end the list", () => {
  const state = STATE.replace("  - id: 4", "# later\n  - id: 4");
  assert.deepEqual(appendItems(state, [ITEM], NOW).ids, [5]);
});

test("CRLF line endings are kept", () => {
  const { text, ids } = appendItems(STATE.replace(/\n/g, "\r\n"), [ITEM], NOW);
  assert.deepEqual(ids, [5]);
  assert.ok(!/[^\r]\n/.test(text));
});

test("an entry whose id cannot be read is refused", () => {
  assert.throws(() => appendItems(STATE.replace("- id: 4", '- id: "4"'), [ITEM], NOW), /not in the expected shape/);
  assert.throws(() => appendItems(STATE.replace('  - id: 4\n    title: "Fourth"', '  - title: "Fourth"\n    id: 4'), [ITEM], NOW), /not in the expected shape/);
});

test("quotes, newlines and non-ASCII text survive as one line each", () => {
  const item = { ...ITEM, title: '「引用」 "quoted"', description: "line one\nline two: # not a comment" };
  const { text } = appendItems(STATE, [item], NOW);
  assert.ok(text.includes('    title: "「引用」 \\"quoted\\""\n'));
  assert.ok(text.includes('    description: "line one\\nline two: # not a comment"\n'));
});

test("a file that is not a state file is refused", () => {
  assert.throws(() => appendItems("# Notes\n\n- one\n", [ITEM], NOW), /not a state file/);
  assert.throws(() => appendItems("---\ntitle: x\n---\n", [ITEM], NOW), /no subtasks key/);
  assert.throws(() => appendItems("---\nsubtasks: [1]\n---\n", [ITEM], NOW), /not a block list/);
});

test("items missing a field are refused", () => {
  assert.throws(() => appendItems(STATE, [], NOW), /non-empty JSON array/);
  assert.throws(() => appendItems(STATE, [{ ...ITEM, verification_hint: " " }], NOW), /item 1: verification_hint/);
  assert.throws(() => appendItems(STATE, [ITEM, { title: "x" }], NOW), /item 2: description/);
});

test("the CLI creates the file, then appends to it", (t) => {
  const dir = tempDir(t);
  const file = join(dir, "nested", "followups.md");
  const first = run(file, JSON.stringify([ITEM]));
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /^added 1 to .+followups\.md\n$/);
  const second = run(file, JSON.stringify([OTHER, ITEM]));
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /^added 2,3 to /);
  assert.equal((readFileSync(file, "utf8").match(/- id: /g) ?? []).length, 3);
});

test("the CLI appends through a symlink and keeps the link", (t) => {
  const dir = tempDir(t);
  const real = join(dir, "real.md");
  const link = join(dir, "link.md");
  writeFileSync(real, STATE);
  symlinkSync(real, link);
  assert.equal(run(link, JSON.stringify([ITEM])).status, 0);
  assert.match(readFileSync(real, "utf8"), /- id: 5\n/);
  assert.deepEqual(readdirSync(dir).sort(), ["link.md", "real.md"]);
});

test("the CLI leaves a refused file as it was and reports one line", (t) => {
  const dir = tempDir(t);
  const file = join(dir, "notes.md");
  writeFileSync(file, "# Notes\n");
  const refused = run(file, JSON.stringify([ITEM]));
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /^append\.mjs: not a state file: no frontmatter\n$/);
  assert.equal(readFileSync(file, "utf8"), "# Notes\n");

  const state = join(dir, "state.md");
  writeFileSync(state, STATE);
  const bad = run(state, "not json");
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /^append\.mjs: stdin is not JSON: .+\n$/);
  assert.equal(readFileSync(state, "utf8"), STATE);
});

test("a read error other than a missing file creates nothing", (t) => {
  const dir = tempDir(t);
  const result = run(dir, JSON.stringify([ITEM]));
  assert.equal(result.status, 1);
  assert.equal(result.stderr.trim().split("\n").length, 1);
  assert.deepEqual(readdirSync(dir), []);
});
