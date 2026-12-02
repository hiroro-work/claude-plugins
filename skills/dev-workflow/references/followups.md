# Follow-ups

Read from `SKILL.md` Phase 19 (Completion) when `followups` is set. Unqualified `§` references point into this file; "the rest of Completion" is the decomposed-run part of `SKILL.md` Phase 19 (Completion) step 2, then its later steps.

## Collect

1. List the work items this run noticed, excluded, or deferred without doing them and that live only in prose. With none, or when the run's own state is at the `followups` location, ask nothing and go to the rest of Completion.
2. Ask per item (USER GATE): `followup` (add it to the follow-up state) or `drop` (accept as out of scope). In a decomposed run, also offer the new-subtask and merge dispositions of `decomposition-state.md` § Finish a subtask step 1, applied as that step applies them.
3. Give each `followup` item a `title`, a `description`, and a `verification_hint`, none empty. The `description` names what to change, where, and the task it was found during, in words a session without this conversation can act on. With no `followup` item, go to the rest of Completion; otherwise § Add.

## Add

One Bash call writes the items, as a JSON array of those three fields:

```bash
node "<base dir>/scripts/followups/append.mjs" --file "<file>" <<'EOF'
[{"title": "...", "description": "...", "verification_hint": "..."}]
EOF
```

`<file>` by the value of `followups`:

- A path: that path.
- A claude.ai artifact URL: read `state-artifact.md` and follow its § Write with the follow-up state's `slug`; in place of its step 2, overwrite its step 3 file with step 1's text and run the call on that file, then continue step 3 from its `page.mjs` command, without rewriting that file.
- `artifact`: `dev-workflow.followups.md` in a new directory outside the repository (under the session's scratchpad directory, else the OS temp directory). Run the call, then read `state-artifact.md` and follow its § Create step 1 with that file as the state; retry a failed publish once after 1–2 seconds. The returned URL is the follow-up state's, never this run's state location. `Edit` `followups` to that URL in the highest-precedence settings file that sets it to `artifact`, and name that file to the user; when the edit fails, tell them to set it.

The call exits non-zero → say `followups-add-failed (<reason>)` in one line; `<reason>` is its last non-empty stderr line cut to 80 chars, or `(no stderr)`. A publish that failed twice → say `state-artifact.md` § Write step 4's `state-publish-failed` line. After either line, or the one § Write itself said, list the items left unwritten and go to the rest of Completion. Do not auto-recover (no write to another location, no overwrite of the file).

Otherwise tell the user how many items went where, with the line `--resume <the path or URL>`, and go to the rest of Completion.
