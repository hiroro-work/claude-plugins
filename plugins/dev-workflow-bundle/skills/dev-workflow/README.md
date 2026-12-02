# dev-workflow

A guided development workflow with fixed phases in a fixed order. What changes between runs is decided once, by one table, before any work starts, so a junior engineer can say what happens next at any point.

## Phases

| # | Phase | Tool | Skipped when |
|---|---|---|---|
| 1 | Load Settings | Read | never |
| 2 | Task Decomposition | Write | proposal only on Moderate / Complex |
| 3 | Create Plan | Read, Write | never |
| 4 | Plan Review | `Skill(<reviewer>)`; rules-only in `normal`, full in `--deep` | Trivial, `--fast` |
| 5 | Plan Approval | **user gate**: browser viewer (`serve.mjs`), chat fallback, the branch choice; plan artifact; then the branch command (`git switch -c` / `gh stack`) | never |
| 6 | Implement | Edit; a snapshot per Build order step | never |
| 7 | Tidy | `Skill(simplify)`, fallback `Skill(tidy)` | Trivial, Simple |
| 8 | Polish Prose | `Skill(prose-polish)` | Trivial, Simple, `polish_prose: false`, `--fast` |
| 9 | Check / Test | Bash, `Skill(run-tests)`; launches the two reviews in the background | never |
| 10 | Rules Compliance Review | `Skill(rules-review)` | Trivial, Simple |
| 11 | Code Review | `Skill(<reviewer>)` | Trivial, `code_review: false` |
| 12 | Verify Fixes | Bash, `Skill(rules-review)` | no review fixes |
| 13 | Completion Hooks | `hooks.on_complete` | key unset |
| 14 | Interactive Commits | **user gates**, git; one commit per Build order step with review fixes absorbed; crit browser with `commit_review_gate: crit` | never |
| 15 | Update Rules | **user gate** (covers phases 15–18), `Skill(extract-rules)`, `Skill(demo)` when `.claude/demo.md` or `.claude/demo.local.md` exists | extraction: Trivial, Simple |
| 16 | PR Rule Extraction | **user gate**, `Skill(extract-rules)` | empty answer |
| 17 | Self-Retrospective | **user gate**, `gh api` | `self_retrospective.feedback` unset, or skipped at the phase 15 gate |
| 18 | Workability Retrospective | **user gate**, project tooling candidates | `workability_retrospective.enabled: false`, or skipped at the phase 15 gate |
| 19 | Completion | summary; **user gate** for work items left undone, in decomposed runs or with `followups` set | never |

A skipped phase is marked completed with its reason. The difficulty tier (Trivial / Simple / Moderate / Complex) is assessed at Task Decomposition and re-checked once against the drafted plan at the end of Create Plan, where it can only rise (a plan that turns out to carry a real design decision lifts Simple to Moderate and reopens the skipped rows). After that it never changes.

## Self-retrospective without skill growth

With `self_retrospective.feedback` set, the run ends by turning its own friction (corrections, stalls, rejected callee output, wrong defaults) into at most three Findings and posting them as a GitHub issue or a local file, after you approve the preview. The producer is built so that the fixes it asks for do not make the skills grow: each Finding must name a behavior change or a same-size-or-smaller wording change, carry its estimated character delta and what prose could be dropped to pay for it, and is checked against the target's current text so it never asks for a reminder that already exists. Signals come from the run in context; the session log is read only when context compaction has summarized away earlier phases (`scripts/retro/session-text.mjs`, bounded output), and no agent is dispatched.

## Workability retrospective

Unless `workability_retrospective.enabled` is `false`, the run ends by turning friction with the project's own tooling into at most three candidates: a linter rule from the lint candidates extract-rules recorded at Update Rules (conventions a check the project already runs could enforce), or a check command for a failure that surfaced late. Each cites what happened and proposes something concrete; duplicates of what the project already has are dropped, and each lint candidate you decide on is removed from extract-rules' `lint-candidates.md`. You choose per candidate: `apply` (single configuration edits only, checked once), `backlog` (a file under `.claude/improvements/`), or `skip`. Prose conventions still go to Update Rules and workflow defects to Self-Retrospective; this phase covers tooling only.

## Commits per Build order step

Implement records a snapshot after every Build order step (a commit object on `refs/dev-workflow/<slug>`, built in a private index so your staging area is untouched). Before Interactive Commits, the edits made afterwards by Tidy, Polish Prose, the reviews, and Verify Fixes are attributed by `git blame` to the step that last wrote each changed line and folded into that step's commit (`scripts/absorb/attribute.mjs` plus a non-interactive `rebase --autosquash` in a throwaway worktree). Each commit you approve is therefore one step's work in its reviewed form. Edits no step owns, such as a new test file added by a review, land in one trailing `review fixes` commit, which you can fold into an earlier step's commit at the commit plan. A file the run never touched — something another task had already edited, or an untracked file already sitting there when the run began — enters no commit at all and stays in the tree as you left it.

Absorption also handles formatter output, so put `lefthook run pre-commit` in `check_commands` and formatting lands before review. A multi-step task always yields several commits, so on a project with a pre-commit hook the stashing-hook question (suppress with `LEFTHOOK=0`, or proceed) appears on most runs.

## Mob mode

`mode: mob` in the settings, or `--mob` on the command line, runs the same nineteen phases for a junior navigator: the AI drives and narrates, the junior reads each implementation unit's diff and approves commits. It adds two learning stops (a diff review after every Build order step, and the junior's question after each commit's note), one gate (plan-building checkpoints before the plan is written), narration at check/test failures and before reviews, and a junior-oriented plan shape. Everything else — tiers, gates, settings, commits, rule updates — is the solo run. The whole mode lives in `references/mob-mode.md`, read only when the mode is on; solo runs never load it.

`/mobpro <task>` is a thin entry point for the same thing (the `mobpro` plugin). Fix the mode in the project's shared settings rather than switching per run, so the team sees one behavior.

## Timing

Every run writes a per-phase timing log (`.claude/plans/timing-<stamp>.jsonl`, a workflow artifact) by marking each phase's start and end and each user or background wait. Completion prints a table of wall, waiting, and active time per phase, so a supervisor can see where a junior's task spent its time without reading session logs. Set `timing.report_dir` to also persist the table as a dated Markdown file. This runs in both solo and mob mode.

## Requirements

- Install through the `dev-workflow-bundle` plugin, which carries the callees `peer` (ask-peer), `rules-review`, `extract-rules`, `tidy`, `prose-polish`, `mobpro`, `kabeuchi`, and `artifactor`. `simplify` is a Claude Code built-in. A missing skill is reported once and its phase is done inline, except the reviewer, which asks you to choose a replacement.
- A project `run-tests` skill, generated by `--init`.
- Node.js for the browser plan review (`scripts/plan-review/serve.mjs`, bundled) and the artifact export. `crit` installed locally if `commit_review_gate: crit` is set.
- Add `.claude/plans/` to `.gitignore`. The workflow keeps its plan, decomposition state, and absorb patches there.
- A regular `.git` directory. In a linked worktree the snapshot chain is not built and commits are grouped from the final diff instead.

## Settings

Settings files: `~/.claude/dev-workflow.local.md`, `.claude/dev-workflow.md`, `.claude/dev-workflow.local.md`, YAML frontmatter, merged in that order. Only these keys are read; others are named once at start and ignored. Source of truth for what each key does: the settings table in `SKILL.md`; keep the comments below in sync with it.

```yaml
---
reviewer: "ask-peer"          # ask-peer | ask-claude | ask-codex | ask-gemini | ask-copilot | ask-agy
code_review: true
polish_prose: true
language: "ja"                # default: ~/.claude/settings.json language, then ja
check_commands:
  - "pnpm run lint"
  - "pnpm run typecheck"
test_commands:
  - "Skill(run-tests)"        # Skill(<name>) entries only
plan_artifact: "off"          # off | share | review; publishes the plan plus the exchange that shaped it, quoting your own words; --artifact overrides
commit_review_gate: "diff"    # diff | crit
custom_instructions: "Always use TDD."   # optional; rules and explicit requests win
subagent_model:              # default {trivial: sonnet, simple: sonnet}; other tiers inherit
  trivial: sonnet
  simple: sonnet
mode: "solo"                 # solo | mob; --mob overrides for one run
self_retrospective:
  feedback: "owner/repo"     # or a local directory; unset skips the phase
timing:
  report_dir: "docs/timing"  # optional; the table is always shown at Completion
workability_retrospective:
  enabled: true              # set false to skip; backlog_dir defaults to .claude/improvements
followups: ".claude/plans/dev-workflow.followups.md"   # optional; a state file path, an artifact URL, or "artifact"
hooks:
  on_complete:
    - "Skill(work-complete)"
---
```

Flags: `--fast` skips Plan Review and Polish Prose; `--deep` runs Plan Review in full scope (default `normal` runs it in rules-only scope); `--artifact off|share|review` overrides `plan_artifact` for one run.

Commands in `check_commands` must match the Bash patterns the skill allows (pnpm / npm / yarn / bun / bundle exec / make lint|format|test|typecheck|check / pytest / poetry / uv / cargo / go). Others, and shell strings in `hooks.on_complete`, trigger a permission prompt.

`/dev-workflow --init` detects the commands, writes `.claude/dev-workflow.md`, and generates the `run-tests` skill. Start a new session before the first run.

## Follow-ups

A run often turns up work that has nothing to do with its task. Adding it to the task's own subtasks keeps that task from ever finishing. With `followups` set, Completion asks about each work item the run noticed or deferred without doing it: `followup` adds it to the follow-up state, `drop` accepts it as out of scope, and a decomposed run still offers adding it as a subtask or merging it into one. Without `followups`, nothing here is asked and nothing is read.

- The follow-up state is an ordinary state file, so `/dev-workflow --resume <path>` or `/mobpro --resume <path>` works through its items, asking which one to take. With the path in the example above, `--resume followups` is enough.
- Items from different tasks collect in the one file. Each carries what to change, where, and the task it was found during.
- The file is created on the first item. Whether it enters commits follows your `.gitignore`; `.claude/plans/` is normally ignored.
- To share the list with a team, set `followups: "artifact"`. The first item publishes a new private claude.ai artifact, and the run replaces `artifact` with its URL in the settings file that set it, so later runs add to the same page. Commit that change when the settings file is tracked.
- Do not resume one state file from two sessions at once. Adding follow-ups from another session while the file is being resumed is safe: each write-back reads the file again first.

## Decomposed tasks

Moderate and Complex tasks may be split into subtasks, each shipped as its own PR. The state file is `.claude/plans/dev-workflow.<slug>.md`, resumed with `--resume <slug>`. When more than one subtask can be started, each resume asks which one to take.

The state can also live in a claude.ai artifact, for a task list a team shares without committing it: `/dev-workflow --resume <artifact URL>` or `/mobpro --resume <artifact URL>`.

- Answer `artifact` to the split proposal and the workflow publishes the state as a new private artifact in place of the file; when publishing fails it says so and writes the file. Another tool may publish the page too. Whatever publishes it follows one rule: the page holds a `<pre id="dev-workflow-state">` whose text is the state file's text (the same frontmatter and body), with `&`, `<`, `>` written as `&amp;`, `&lt;`, `&gt;`. The rest of the page is the publisher's to design.
- The workflow writes its own changes back to the same URL: the subtask it worked on (`status`, `pr`, `branch`), a subtask it added, and the stack it recorded. A subtask someone else has in progress is left alone, and is taken only when you pick it. A write-back republishes the whole page as a list of the subtasks (what each one does, how it is verified, what it depends on, its status, branch and PR) under a progress summary, with the state text folded below it, titled `dev-workflow.<slug>`, so a publisher's own layout and title last until then. When every subtask is completed the page stays.
- Whoever resumes must own the artifact or have been given edit access to it from the page's Share menu. Without that the resume stops.
- Nothing is copied into the repository.

Every plan has a Branch section, chosen on the plan review page with radio buttons (or in the chat reply): `stay` on the current branch, `new` to branch off here, or `stack` to stack a branch on top of this one with the [`gh stack`](https://github.com/github/gh-stack) extension, offered only when it is installed. The page lists the choices as radio buttons under the current branch, with the default already selected; the plan text keeps the command each choice runs. When your `CLAUDE.md` or `.claude/rules/` state a branch-naming convention, a base branch, or that stacked PRs are not used, the plan follows them: the `new` / `stack` command names the branch per the convention, the base is the one you named, and `stack` is left out. A stacked subtask's branch is `<slug>-<id>-<subtask title>` and follows the convention the same way. Changing the choice does not send the plan back for revision; approving runs the command before implementation starts, and a comment on the Branch card asking for a different branch sends the run back to planning on that branch.

On a decomposed task's first subtask, choosing `stack` records the stack in the state file, and each later `--resume` (from `/dev-workflow` or `/mobpro`) switches to the top of the stack. The plan's Branch section then offers `stack` (the default: add the next subtask's branch with `gh stack add`) or `stay` (keep committing on the previous subtask's branch). Nothing is added before you approve the plan. At the end of each stacked subtask the workflow asks `submit` (run `gh stack submit --auto`: push the stack and open draft PRs) or `later`. Pushing yourself works too: the next subtask starts from the local branch whether or not it was pushed. When the stack needs a rebase (for example after a lower PR was merged), the resume stops and asks you to run `gh stack sync`; it never rebases or pushes on its own.
