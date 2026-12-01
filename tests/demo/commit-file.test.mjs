// commit-file.mjs: which files the data guide gate may commit, and a commit that holds only the named file.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const script = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "demo", "scripts", "commit-file.mjs");
const ident = { name: "demo-test", email: "demo-test@example.invalid" };
const env = {
  ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: ident.name, GIT_AUTHOR_EMAIL: ident.email, GIT_COMMITTER_NAME: ident.name, GIT_COMMITTER_EMAIL: ident.email,
};

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), "commit-file-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function repo(t) {
  const dir = tempDir(t);
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", env });
  git("init", "-q");
  writeFileSync(join(dir, "guide.md"), "guide\n");
  writeFileSync(join(dir, "seed.rb"), "seed\n");
  writeFileSync(join(dir, ".gitignore"), "local.md\n");
  git("add", "guide.md", "seed.rb", ".gitignore");
  git("commit", "-q", "-m", "first subject");
  git("commit", "-q", "--allow-empty", "-m", "second subject");
  return { dir, git };
}

const run = (dir, ...args) => spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: "utf8", env });
const json = (dir, ...args) => {
  const r = run(dir, ...args);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};

test("--check tells committable files from modified, untracked and ignored ones, and lists recent subjects", (t) => {
  const { dir } = repo(t);
  writeFileSync(join(dir, "seed.rb"), "seed\nmore\n");
  writeFileSync(join(dir, "new.md"), "new\n");
  writeFileSync(join(dir, "local.md"), "local\n");
  const out = json(dir, "--check", "guide.md", "--check", "seed.rb", "--check", "new.md", "--check", "local.md");
  assert.deepEqual(out.files, [
    { path: "guide.md", reason: null },
    { path: "seed.rb", reason: "modified" },
    { path: "new.md", reason: "untracked" },
    { path: "local.md", reason: "untracked" },
  ]);
  assert.deepEqual(out.subjects, ["second subject", "first subject"]);
});

test("a path with glob characters names only that file", (t) => {
  const { dir, git } = repo(t);
  writeFileSync(join(dir, "[x].rb"), "bracket\n");
  writeFileSync(join(dir, "x.rb"), "plain\n");
  git("add", "[x].rb", "x.rb");
  git("commit", "-q", "-m", "add both");
  writeFileSync(join(dir, "x.rb"), "plain\nchanged\n");
  assert.deepEqual(json(dir, "--check", "[x].rb").files, [{ path: "[x].rb", reason: null }]);
  writeFileSync(join(dir, "[x].rb"), "bracket\nchanged\n");
  writeFileSync(join(dir, "subject.txt"), "docs: bracket only\n");
  assert.equal(json(dir, "--commit", "[x].rb", "--subject-file", "subject.txt").ok, true);
  assert.equal(git("show", "--name-only", "--format=", "HEAD").trim(), "[x].rb");
  assert.equal(git("status", "--porcelain", "--", "x.rb").trim(), "M x.rb");
});

test("--check reports detached on a detached HEAD", (t) => {
  const { dir, git } = repo(t);
  git("checkout", "-q", "--detach");
  assert.deepEqual(json(dir, "--check", "guide.md").files, [{ path: "guide.md", reason: "detached" }]);
});

test("--check reports check-failed outside a repository", (t) => {
  const dir = tempDir(t);
  const out = json(dir, "--check", "guide.md");
  assert.deepEqual(out, { files: [{ path: "guide.md", reason: "check-failed" }], subjects: [] });
});

test("--commit commits only the named file, leaving other staged changes staged, and removes the subject file", (t) => {
  const { dir, git } = repo(t);
  writeFileSync(join(dir, "guide.md"), "guide\nadded line\n");
  writeFileSync(join(dir, "seed.rb"), "seed\nstaged\n");
  git("add", "seed.rb");
  writeFileSync(join(dir, "subject.txt"), "\ndocs: extend the demo data guide\n");
  const out = json(dir, "--commit", "guide.md", "--subject-file", "subject.txt");
  assert.equal(out.ok, true);
  assert.equal(out.error, null);
  assert.equal(out.commit, git("rev-parse", "--short", "HEAD").trim());
  assert.equal(git("log", "-1", "--format=%s").trim(), "docs: extend the demo data guide");
  assert.equal(git("show", "--name-only", "--format=", "HEAD").trim(), "guide.md");
  assert.equal(git("diff", "--cached", "--name-only").trim(), "seed.rb");
  assert.equal(existsSync(join(dir, "subject.txt")), false);
});

test("--commit fails with a reason when there is nothing to commit or no subject", (t) => {
  const { dir } = repo(t);
  writeFileSync(join(dir, "subject.txt"), "docs: nothing\n");
  const unchanged = json(dir, "--commit", "guide.md", "--subject-file", "subject.txt");
  assert.equal(unchanged.ok, false);
  assert.equal(unchanged.commit, null);
  assert.ok(unchanged.error.length > 0 && unchanged.error.length <= 80);
  writeFileSync(join(dir, "guide.md"), "guide\nchanged\n");
  writeFileSync(join(dir, "empty.txt"), "\n\n");
  assert.equal(json(dir, "--commit", "guide.md", "--subject-file", "empty.txt").ok, false);
  assert.equal(json(dir, "--commit", "guide.md", "--subject-file", "missing.txt").ok, false);
});

test("a usage error exits 2", (t) => {
  const dir = tempDir(t);
  assert.equal(run(dir).status, 2);
  assert.equal(run(dir, "--check", "guide.md", "--commit", "guide.md", "--subject-file", "s").status, 2);
  assert.equal(run(dir, "--commit", "guide.md").status, 2);
  assert.equal(run(dir, "--unknown").status, 2);
});
