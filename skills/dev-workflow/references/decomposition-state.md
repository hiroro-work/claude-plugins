# Decomposition state file

Read from `SKILL.md` Phase 2 (Task Decomposition) and Phase 19 (Completion), from `decomposition.md` § Propose a split, and from `plan-approval.md` § Branch action. Unqualified `§` references point into this file.

## State file

Path `.claude/plans/dev-workflow.<slug>.md`. YAML frontmatter plus a short body for people: the parent task in a sentence, no commands, never read as instructions.

```yaml
---
parent_task: "<the user's request>"
slug: "<kebab-case>"
created_at: "<ISO 8601>"
pr_stack:                  # only when the user chose stacked PRs
  trunk: "<branch>"
  top: "<branch>"
subtasks:
  - id: 1
    title: "..."
    description: "..."
    verification_hint: "How completion is observed"
    depends_on: []
    status: pending        # pending | in_progress | completed
    pr: null               # URL string once known
    branch: null           # stacked PRs only: the subtask's branch
---
```

Validate on every read: the four top-level keys present, ids unique integers, `depends_on` only earlier existing ids with no cycles, every string non-empty except `pr` and `branch`, which may be null (a missing `branch` reads as null). With `pr_stack`, `trunk` and `top` are non-empty strings. Stop and report the first violation; the user repairs it. Once resolved, hold the state's location: the file's absolute path, or the artifact URL. "Write back" reads the file again and overwrites it with that text plus only this run's changes, never renumbering or reordering subtasks; for a URL it follows `state-artifact.md` § Write. A `--resume` line shown to the user names the URL, or the path of a state file kept elsewhere than the path above, in place of `<slug>`. Never resume one local state file from two sessions at once.

## Resume

1. Resolve the argument, first hit wins: a claude.ai artifact URL (read `state-artifact.md` and follow its § Read; steps 2–3 take the state it yields); an existing path; `.claude/plans/<arg>`; `.claude/plans/dev-workflow.<arg>.md`. Not found → list `.claude/plans/dev-workflow.*.md` and stop.
2. A file with no frontmatter, or without `parent_task` / `subtasks`, is not a state file: say so, treat it as an inherited spec, set the effective task to its first heading or paragraph, and continue in Normal sub-mode without a state file.
3. Validate (§ State file).
4. Pick the subtask. All `completed` → go to § Finish a subtask's final step. No leftover `in_progress` → take the runnable frontier (`pending` with all dependencies `completed`); empty frontier → stop and report; one candidate → take it; more → ask the user to pick (USER GATE). Leftover `in_progress` entries → keep the runnable ones as candidates alongside the runnable `pending` ones, reset unrunnable leftovers to `pending` in a state file only, and ask the user to pick, showing each one's `status`, when more than one remains or the state is at a URL. Mark the choice `in_progress`, write back. With `pr_stack`, run § Stacked PRs's "Resume" paragraph next.
5. Summarize which parent task resumes, which subtask is current, and its `verification_hint`. The subtask is the effective task; the parent text and sibling statuses are background context.

## Finish a subtask (Completion, decomposed runs only)

1. If work items were excluded or deferred during this run, live only in prose, and were given no disposition earlier in Completion, ask the user per item: add as a new `pending` subtask (with `depends_on` when order matters), merge into an existing pending subtask, or accept as out of scope.
2. Mark the subtask `completed`; write back, unless the state is at a URL.
3. Ask for an optional PR URL (USER GATE); set `pr` when given. With `pr_stack`, § Stacked PRs's "Finish" paragraph replaces this step and adds to steps 4–5.
4. Write back when step 3 changed the state or the state is at a URL. Find the next runnable subtask. If one exists and `landed_count > 0`: tell the user to open a PR for this run's commits, then start a new session with `--resume <slug>`. If one exists and `landed_count` is 0: tell the user to commit and open a PR first, because the next run takes a fresh `<base-commit>` and uncommitted changes would end up in the next subtask's diff. Add, when rule files remain uncommitted, that those need committing too. Never push outside `submit` in § Stacked PRs's "Finish" paragraph.
5. If no subtask remains: `rm -f` the state file, leaving a state artifact as it is, and list every subtask's title and `pr` in the summary.

## Stacked PRs

Used in decomposed runs with stacked PRs. A `git switch` or `gh stack` command that fails is retried once after 1–2 seconds; `<reason>` is its last non-empty stderr line cut to 80 chars, or `(no stderr)`. Do not auto-recover (no force push, no rebase, no branch rename). When the retry fails too: at **Record**, say `stack-record-failed (<reason>)` in one line and leave `pr_stack` unwritten; at **Resume**, stop with `<reason>`, leaving the state file as last written; at **Finish**, say `submit-failed (<reason>)` in one line and continue. A subtask's branch is `<slug>-<id>-<title>`, `<title>` the subtask's `title` in ASCII kebab-case, or the form a branch-naming convention in the project instructions gives with that as its free part, with `-2`, `-3` appended while `git rev-parse --verify -q refs/heads/<name>` finds one.

**Record** (after the Branch action, when the current subtask has no `branch` and the choice was `stack` or the current branch is `pr_stack.top`): without `pr_stack`, set `pr_stack.trunk` = the `trunk` of `gh stack view --json`. Set `pr_stack.top` and the subtask's `branch` to the current branch; write back.

**Resume**:

1. Before the first `git switch` below (none when already on the subtask's `branch`), run `git status --porcelain=v1 --untracked-files=all -z` once. When anything outside `SKILL.md` § Workflow artifacts is listed, stop and ask the user to commit or stash it and resume again.
2. The subtask has a `branch` (an earlier run of it stopped): `git switch <branch>` unless already on it, then go to step 4.
3. No `branch`, in this order:
   1. Note whether the current branch is `<trunk>`.
   2. `<top>` exists locally → `git switch <top>` unless already on it, then `gh stack view --json`.
   3. `<top>` missing locally, or `isMerged` on it → when the noted branch was `<trunk>`, `git switch <trunk>`, `gh stack init --base <trunk> <branch>`, set the subtask's `branch` and `pr_stack.top` to it, write back, go to the `<base-commit>` step; otherwise stop and tell the user to switch to `<trunk>`, pull it, and resume again.
   4. Any branch has `needsRebase` → stop. Tell the user to run `gh stack sync` (it rebases the stack and pushes it) and resume again. Never run sync or rebase here.
4. When `git rev-parse HEAD` now differs from `<base-commit>`, re-record `<base-commit>` and `<start-tree>` per `SKILL.md` Phase 1 (Load Settings) step 3.

**Finish**: when `landed_count` is 0, skip the gate. Otherwise ask `submit` / `later` (USER GATE). Say that `submit` runs `gh stack submit --auto`, which pushes every branch of the stack and opens a draft PR for each branch without one.

- `submit`: run it. Set `pr` on each subtask whose `branch` has a PR URL in the output.
- `later`: show `gh stack submit`.
- In § Finish a subtask step 4 (next runnable subtask), when `landed_count > 0`, say instead that `--resume <slug>` can start right away on top of this branch, pushed or not.
- In § Finish a subtask step 5 (no subtask remains), add that `gh stack view` shows the stack and its PRs.
