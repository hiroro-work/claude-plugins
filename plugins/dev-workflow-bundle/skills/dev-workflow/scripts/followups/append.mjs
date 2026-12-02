#!/usr/bin/env node
// Appends work items to the follow-up state, a decomposition state file, as pending subtasks.
// Usage: node append.mjs --file <state file> < items.json
// stdin: [{"title": "...", "description": "...", "verification_hint": "..."}]
// A missing file is created.

import { mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const FIELDS = ["title", "description", "verification_hint"];

function checkItems(items) {
  if (!Array.isArray(items) || items.length === 0) throw new Error("stdin must be a non-empty JSON array of items");
  items.forEach((item, i) => {
    for (const f of FIELDS) {
      if (typeof item?.[f] !== "string" || item[f].trim() === "") throw new Error(`item ${i + 1}: ${f} must be a non-empty string`);
    }
  });
}

function entry(id, item, indent) {
  const pad = `${indent}  `;
  return [
    `${indent}- id: ${id}`,
    ...FIELDS.map((f) => `${pad}${f}: ${JSON.stringify(item[f])}`),
    `${pad}depends_on: []`,
    `${pad}status: pending`,
    `${pad}pr: null`,
    `${pad}branch: null`,
  ];
}

function freshState(now) {
  return [
    "---",
    'parent_task: "Follow-ups: work items found outside the task they turned up in"',
    'slug: "followups"',
    `created_at: ${JSON.stringify(now.toISOString())}`,
    "subtasks:",
    "---",
    "",
    "Work items found outside the task they turned up in.",
    "",
  ].join("\n");
}

// Returns { text, ids }. `text` null means the file does not exist yet.
export function appendItems(text, items, now = new Date()) {
  checkItems(items);
  const source = text ?? freshState(now);
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const lines = source.split(eol);
  if (lines[0].replace(/^\uFEFF/, "") !== "---") throw new Error("not a state file: no frontmatter");
  const close = lines.indexOf("---", 1);
  if (close < 0) throw new Error("not a state file: frontmatter is not closed");
  const key = lines.findIndex((l, i) => i > 0 && i < close && /^subtasks:/.test(l));
  if (key < 0) throw new Error("not a state file: no subtasks key");
  const inline = lines[key].slice("subtasks:".length).replace(/\s+#.*$/, "").trim();
  if (inline !== "" && inline !== "[]") throw new Error("subtasks is not a block list");
  if (inline === "[]") lines[key] = "subtasks:";

  let end = key + 1;
  while (end < close && !/^[^\s#-]/.test(lines[end])) end++;
  let at = end;
  while (at > key + 1 && lines[at - 1].trim() === "") at--;

  let max = 0;
  let indent;
  for (const line of lines.slice(key + 1, end)) {
    const item = /^(\s*)-(?:\s|$)/.exec(line);
    if (!item || item[1] !== (indent ??= item[1])) continue;
    const id = /^\s*-\s+id:\s*(\d+)\s*(?:#.*)?$/.exec(line);
    if (!id) throw new Error("subtasks is not in the expected shape: an entry does not start with a numeric id");
    max = Math.max(max, Number(id[1]));
  }

  const ids = items.map((_, i) => max + 1 + i);
  lines.splice(at, 0, ...items.flatMap((item, i) => entry(ids[i], item, indent ?? "  ")));
  return { text: lines.join(eol), ids };
}

function main(argv) {
  try {
    const { values: opts } = parseArgs({ args: argv, options: { file: { type: "string" } }, strict: true });
    if (!opts.file) throw new Error("usage: append.mjs --file <state file> < items.json");
    const file = resolve(opts.file);
    let items;
    try {
      items = JSON.parse(readFileSync(0, "utf8"));
    } catch (e) {
      throw new Error(`stdin is not JSON: ${e.message}`);
    }
    let text = null;
    try {
      text = readFileSync(file, "utf8");
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    const result = appendItems(text, items);
    if (text === null) {
      mkdirSync(dirname(file), { recursive: true });
      // wx: a file another session created since the read is never overwritten.
      writeFileSync(file, result.text, { flag: "wx" });
    } else {
      const target = realpathSync(file);
      const tmp = `${target}.${process.pid}.tmp`;
      writeFileSync(tmp, result.text);
      renameSync(tmp, target);
    }
    process.stdout.write(`added ${result.ids.join(",")} to ${file}\n`);
  } catch (e) {
    process.stderr.write(`append.mjs: ${String(e.message).split("\n")[0]}\n`);
    return 1;
  }
  return 0;
}

// Compared as real paths: the skill may be reached through a symlink, and the ESM loader resolves the module's own path.
function isMain() {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}

if (isMain()) process.exit(main(process.argv.slice(2)));
