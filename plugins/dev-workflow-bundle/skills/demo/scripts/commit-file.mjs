#!/usr/bin/env node
// Check whether files the data guide gate edits can be committed alone, and commit one of them.
//
// Usage: node commit-file.mjs --check <path> [--check <path> ...]
//        node commit-file.mjs --commit <path> --subject-file <file>   (the subject file is removed once read)
// --check stdout: {"files":[{"path","reason":null|"untracked"|"modified"|"detached"|"check-failed"}],
//                  "subjects":["<recent commit subject>",...]} (exit 0)
// --commit stdout: {"ok":true,"commit":"<short sha>","error":null} | {"ok":false,"commit":null,"error":"<why>"} (exit 0)
// A usage error exits 2.

import { spawnSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { parseArgs } from "node:util";

const git = (args, timeout) => spawnSync("git", args, { encoding: "utf8", timeout, env: { ...process.env, GIT_LITERAL_PATHSPECS: "1" } });
const lastLine = (text) => (text ?? "").split("\n").map((l) => l.trim()).filter(Boolean).at(-1);
const print = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

let values;
try {
  ({ values } = parseArgs({
    options: { check: { type: "string", multiple: true }, commit: { type: "string" }, "subject-file": { type: "string" } },
  }));
} catch (e) {
  usage(e.message);
}
const checks = values.check ?? [];
if (checks.length && values.commit !== undefined) usage("--check and --commit cannot be combined");
if (!checks.length && values.commit === undefined) usage("--check or --commit is required");
if (values.commit !== undefined && values["subject-file"] === undefined) usage("--commit needs --subject-file");

if (checks.length) print(check(checks));
else print(commit(values.commit, values["subject-file"]));

function check(paths) {
  const head = git(["symbolic-ref", "-q", "HEAD"]);
  const repoReason = head.error || head.status > 1 ? "check-failed" : head.status === 1 ? "detached" : null;
  const fileReason = (path) => {
    const tracked = git(["ls-files", "--error-unmatch", "--", path]).status;
    if (tracked !== 0) return tracked === 1 ? "untracked" : "check-failed";
    const status = git(["status", "--porcelain=v1", "-z", "--", path]);
    if (status.status !== 0) return "check-failed";
    return status.stdout === "" ? null : "modified";
  };
  const files = paths.map((path) => ({ path, reason: repoReason ?? fileReason(path) }));
  const log = git(["log", "-n", "10", "--no-merges", "--format=%s"]);
  const subjects = log.status === 0 ? log.stdout.split("\n").filter(Boolean) : [];
  return { files, subjects };
}

function commit(path, subjectFile) {
  let subject;
  try {
    subject = readFileSync(subjectFile, "utf8").split("\n").map((l) => l.trim()).find(Boolean);
    rmSync(subjectFile, { force: true });
  } catch (e) {
    return fail(`cannot read ${subjectFile}: ${e.code ?? e.message}`);
  }
  if (!subject) return fail(`${subjectFile} holds no subject`);
  const result = git(["commit", "-m", subject, "--", path], 60000);
  if (result.error) return fail(result.error.message);
  if (result.status !== 0) return fail(lastLine(result.stderr) ?? lastLine(result.stdout) ?? "(no stderr)");
  return { ok: true, commit: git(["rev-parse", "--short", "HEAD"]).stdout.trim(), error: null };
}

function fail(error) {
  return { ok: false, commit: null, error: error.slice(0, 80) };
}

function usage(message) {
  process.stderr.write(`${message}\n`);
  process.exit(2);
}
