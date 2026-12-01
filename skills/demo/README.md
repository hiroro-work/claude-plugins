# demo

Turns a feature built in this session, in a web app, in a Chromium-based desktop app (Electron), or in a native mobile app on an iOS simulator or Android emulator, into a demo: a page of test cases grouped by feature, published as an artifact. Each test case says in one sentence what it checks, and carries its precondition, its own screen recording and its steps — the action, the expected result, what the page showed and a screenshot. The skill starts the app itself, shows the test cases for approval, drives the browser with `playwright-cli` (or the app with `agent-device`) in one subagent, and stops the app when it is done.

The page opens with a contents list: per feature, its test cases with confirmed / not confirmed. Choosing one opens that test case. Only the first feature's main normal case starts open, so someone who wants the gist reads that one, and someone who wants everything walks the list.

```text
/demo                                   # steps from the uncommitted diff
/demo --plan .claude/plans/<slug>.md    # steps from the plan and the diff
/demo --base main --lang en --model opus
/demo --init                            # Setup mode only: propose and write the settings
```

From a dev-workflow run, the Update Rules gate asks `demo` / `no-demo` only in a project that has `.claude/demo.md` or `.claude/demo.local.md`, and `demo` runs this skill with the run's plan and base commit. Run `/demo --init` once to set a project up; a project without settings never sees the question. A direct `/demo` run without settings still enters Setup mode by itself and continues into the demo (see § Setup mode).

## How it works

1. Reads `.claude/demo.md` and `.claude/demo.local.md` (Setup mode proposes them when neither exists, see below), including their body, the data guide, and the seed or fixture files it names.
2. Groups the change into features, the actions a checker performs in a row for one purpose, and derives test cases from the plan's After, Scope and Test plan and from the diff: each feature's main normal flow (3–10 normal steps in all), and one error case per branch the diff implements (input validation, permissions, behavior that depends on state). Each test case has a precondition and the setup actions that reach it from where the case reset leaves the app (a fresh, signed-out browser, the reset windows or the restarted app, unless `case_reset` says otherwise). Data comes from the seed or fixtures the guide names where it can, from the screen where an earlier step creates it, and from a one-line insertion script written the way the guide says otherwise. A value that can be taken only once, such as a confirmation code, is saved by the step that takes it and reused by later steps. A password, token or key the data guide, a seed or a fixture holds appears in the step table, `steps.json` and the page only as where it comes from (the file, and the heading it sits under); the subagent reads the value from there when it types it, with the action callouts of a recording turned off while it types. Records created on screen get unique values (a timestamp in the email address, for example), so a second capture does not collide with the first.
3. Starts the app: picks a free port (or the configured one), runs `reset_command`, runs `start_command` with `DEMO_PORT`, `DEMO_BASE_REF` and `DEMO_CHANGED_FILES` in the environment and its stdin held open (some launchers, electron-forge among them, exit before starting the app once stdin is closed), resolves the URL (re-running a `url` command until it prints one), and waits until it answers. A start that times out shows the log and asks `retry` / `skip`. Before the app is opened, it checks the records the steps rely on against the seed or fixture files the guide names. Once the app answers (with `target: ios` / `android`, it opens the app with `agent-device` instead, booting the simulator or emulator when needed, and reads the first screen only), it opens each step's page once, tries each kind of setup once (with `target: cdp`, it attaches and reads the windows the steps name, performing no setup), and adds an insertion script for any data the page shows to be missing.
4. Shows the URL, the features, the test cases, the step table, each step whose path carries a state no on-screen operation could produce, every data script, what the data check found and any Setup mode placeholder left in the settings, and asks `approve` / `approve without video` / `revise` / `skip`. `approve without video` takes only the screenshots for this run, which skips the title cards, the cursor pacing and the compression of recordings. `revise` can drop error cases; more than 10 of them come with a count and a time estimate. It also asks whether a test case that fails for missing data or for how its steps were written may be corrected and captured again.
5. Hands the test cases to one subagent. For each case it opens a fresh browser (with `target: cdp`, it attaches to the running app; with `target: ios` / `android`, it opens the app with `agent-device`), runs the case reset (`case_reset`; the built-in one clears and reloads the windows with `target: cdp`, and restarts the app with `--relaunch` with `target: ios` / `android`), performs the setup, starts that case's recording with a title card (none with `ios` / `android`, where the recording is `.mp4`), then per step takes a snapshot, performs the action and takes a screenshot in the same command line, writes what the page showed, checks it against the expected result (from the screenshot when the snapshot does not show it), and finally stops the recording and closes the browser (with `ios` / `android`, the skill closes the `agent-device` session after the last case). A message shown only briefly may still be missed: a `playwright-cli` click can take several seconds to return, and a message gone by then is not in the screenshot. A failed step is marked as missing data, a problem with how the steps were written, or the app behaving differently from the expected result.
6. When re-capture was allowed, corrects the test cases that failed for missing data or for how their steps were written and captures only those again, at most twice. If any step still fails, it shows those steps with their screenshots before publishing and asks `publish` (as not confirmed) / `revise` (correct and capture those cases again) / `stop`. Then it stops the app: `stop_command` first when it is set, then everything `start_command` started, then whatever still listens on the port.
7. Renders `index.html` with the screenshots and each case's recording embedded in it, and publishes it as an artifact. The page is kept within 12.8MB, 80% of the 16MB artifact page limit (the `Artifact` tool's limit as of Claude Code 2.1.305): the recordings share what the screenshots leave, and one over its share is compressed again when a compressor is found (see Requirements). A recording that still does not fit, or that nothing could compress, stays out of the page, and the report says which, naming ffmpeg when none was found. `confirmed` / `not confirmed` say whether the page matched the expected result; whether that result is right is the reader's call.
8. Offers to grow the data guide: what this run used that the guide does not state yet, as one or two lines each, appended to the settings file on `yes`; and, when the guide names a seed file, a diff adding the records the normal cases' scripts inserted, applied on `apply` (`decline` leaves the seed alone). A credential-like value is replaced by where it comes from. For a tracked file with no uncommitted changes, while HEAD is on a branch, each question also offers `commit`: the edit, then a commit holding only that file, under a subject the question shows. An edit made without `commit` is left uncommitted; the report and the return value name the files touched. A run with nothing new to offer asks nothing.

## Settings

`.claude/demo.md` is shared by the team and committed; `.claude/demo.local.md` is personal and gitignored. Both hold YAML frontmatter and, after it, an optional Markdown body. For the keys, the local file overrides the shared one key by key, and a `null` or empty value in it clears the key.

The bodies, shared then local, form the **data guide**: prose saying where the seed or fixture files are, which accounts and main records they hold, and how one shell command line inserts a record the seed lacks. The skill reads it before deriving the test cases and before checking data, so it does not search the project for this on every run. Name where a credential comes from (a seed file, the local body, `auth_state`) rather than writing it in the shared file; a personal credential or a personal insertion command belongs in the local body.

| Key | Default | Meaning |
|---|---|---|
| `target` | `web` | `web`: a browser the skill opens. `cdp`: a Chromium-based desktop app that exposes a DevTools endpoint on `DEMO_PORT`; the skill attaches to it instead of opening a browser (see § Desktop apps over CDP (Electron)). `ios` / `android`: a native app on a simulator or emulator, driven with `agent-device` (see § Native mobile apps (iOS simulator / Android emulator)). Any other value counts as `web` |
| `attach` | none | `cdp`, with `target` unset: the same as `target: cdp` (settings written for 1.3.0 need no change). Otherwise ignored |
| `app` | none | With `ios` / `android`: the bundle identifier or package name `agent-device open` takes (required). No meaning with `web` / `cdp` |
| `device` | none | With `ios` / `android`: the device selector `agent-device` takes, verbatim (`--udid <id>`, `--device <name>` or `--serial <id>`). Unset: the booted device of that platform; several booted ones fail the start. No meaning with `web` / `cdp` |
| `start_command` | required with `web` / `cdp` | Starts the app, under `sh -c` with the environment below and its stdin held open, with `${DEMO_PORT}` in the command text replaced by the port first. A local app listens on `DEMO_PORT`; a remote target names its URL in `url`. Optional with `ios` / `android` |
| `reset_command` | none | Runs once before the start, with the same environment and the same replacement. Resets a throwaway environment, or builds and installs a mobile app. Bounded by `ready_timeout` |
| `stop_command` | none | Runs once, in the foreground, when the demo is done, before the process tree and the port are stopped, with the same environment. Stops or cleans up what `start_command` created, with the same replacement. Bounded by `ready_timeout` |
| `case_reset` | unset | What runs before each test case's setup. Unset: the built-in reset (`web`: a fresh browser; `cdp`: every window's storage and cookies cleared and reloaded; `ios` / `android`: the app restarted with its data kept). `none`: nothing (with `web` the same as unset; with `ios` / `android` the app opened again without `--relaunch`). Anything else: a shell command line run with the environment below and `DEMO_SESSION` (the `playwright-cli` or `agent-device` session the command can drive) exported; a non-zero exit fails the case like a failed setup action |
| `url` | none | A URL (`http://` / `https://`, `${VAR}` expanded from the environment plus `DEMO_PORT`), or a command re-run until it exits zero and prints the URL on its first non-empty stdout line, within `ready_timeout`. With `target: cdp`, only a URL: the endpoint's origin. No meaning with `ios` / `android` |
| `ready_timeout` | `120` | Seconds to wait for the URL to resolve and answer, or for `agent-device boot` and `open` to return; also bounds `reset_command` and `stop_command`; at most 590 (the Bash tool's 600 s limit minus the 10 s the wait call adds) |
| `port` | none | Use this port as `DEMO_PORT` instead of a free one: a number (`${VAR}` expanded), or a command whose first stdout line is the port, run before the start with `DEMO_PORT=0`. With `ios` / `android` it only expands `${DEMO_PORT}` and names what to stop |
| `auth_state` | none | Storage state file loaded with `playwright-cli state-load` after the browser opens or, with `target: cdp`, right after attaching and before the case's setup (over CDP its cookies are loaded, not its localStorage). No meaning with `ios` / `android` |
| `native_app` | none | With `target: cdp`: the app's name as `agent-desktop list-apps` shows it (`Electron` for a development start). Lets a step's path name the app's native UI as `native:<surface>` (see § Desktop apps over CDP (Electron)). No meaning with `web` / `ios` / `android` |
| `native_tray` | none | With `target: cdp`, on Windows: the name the taskbar shows for the app's tray icon, usually the tray's tooltip; unset, the `native_app` value. No meaning with `web` / `ios` / `android` |
| `error_cases` | `true` | `false` leaves the error test cases out |
| `video` | `full` | `normal` records only the normal test cases; the error cases still get their screenshots. `approve without video` at the step table records nothing for that run |

Every configured command sees three variables: `DEMO_PORT` (the port; `0` for the `port` command), `DEMO_BASE_REF` (the git ref the change is taken against, `HEAD` by default and in Setup mode's trial run) and `DEMO_CHANGED_FILES` (the path of a file under `.demo/<slug>/` listing the changed and new files, one per line). With `ios` / `android` they also see `DEMO_APP` (the `app` value) and `DEMO_TARGET` (`ios` or `android`). A start command in a monorepo can read the list to decide which package to serve.

```yaml
---
start_command: "pnpm dev"
reset_command: "pnpm db:seed"
url: "http://localhost:${DEMO_PORT}"
ready_timeout: 180
---
The seed is `db/seed.ts`; `pnpm db:seed` loads it. It holds the admin `admin@example.com` (password in the seed file) and three sample projects.
A missing record: `pnpm tsx scripts/insert.ts '<json>'` inserts one row from a JSON object.
```

Without `url`, the first `http(s)://` URL printed by the app is used, then `http://localhost:<port>`. A wrong URL can be corrected at the step-table gate with `revise`.

When the project has a script that prints its port, a `port` command is usually enough and `url` can stay unset:

```yaml
---
start_command: "pnpm dev"
port: "node scripts/print-port.mjs --web"
---
```

### Desktop apps over CDP (Electron)

A Chromium-based desktop app (Electron, or another shell that accepts `--remote-debugging-port`) is driven through its DevTools endpoint instead of a browser the skill opens. Set `target: cdp` and start the app with `--remote-debugging-port=${DEMO_PORT}`; the skill waits until the endpoint's `/json/list` shows a window, attaches with `playwright-cli attach --cdp`, and stops the app by stopping the process tree `start_command` started and whatever listens on the port. `url`, when set, is the endpoint's origin. agent-desktop lists only an app's normal-level windows ([vercel-labs/agent-desktop#548](https://github.com/vercel-labs/agent-desktop/issues/548)), so an app whose only window is `alwaysOnTop` reads as having no window, and every `native:` step fails with `WINDOW_NOT_FOUND`; turn `alwaysOnTop` off for the demo. One example, for a project started through electron-forge, which passes everything after `--` to the app:

```yaml
---
target: cdp
start_command: "pnpm start -- --remote-debugging-port=${DEMO_PORT} --user-data-dir=.demo/userdata"
---
The app keeps its sign-in and settings under `.demo/userdata`; delete the directory for a signed-out run.
```

What differs from a web app:

- A step's path names the **window** instead: a string the window's title or URL shows in `playwright-cli tab-list`. The capture agent switches windows with `tab-select`, and a window the previous action opened appears in that list.
- Each test case starts after the capture agent has cleared every window's localStorage, sessionStorage and cookies and reloaded it, unless `case_reset` says otherwise. State the app keeps outside its windows (its user data directory, a local database) is not cleared: it carries over between test cases like data an earlier case created, so the first case that needs it brings it about, and later cases say so in their precondition. The data guide says where that state lives and how a run starts with it fresh (a throwaway user data directory, a `reset_command` that deletes it), or that it is kept on purpose.
- An app whose `beforeunload` handler cancels the unload or closes the window cannot be reloaded. Set `case_reset: none` and give every run its fresh start as above, or write a `case_reset` command that resets through the app's own means.
- The data check after the start attaches, reads the windows the steps name, and performs no `setup`, so it does not change the running app's state. Data visible only after a `setup` is found at capture, and re-capture corrects it.
- `video-start` records every window, one file per window. The page shows the largest of them.
- With `native_app` set, a step whose path is `native:<surface>` runs on the app's native UI through agent-desktop: `native:tray` for the tray menu, `native:menu` for an open menu, `native:dialog` for a dialog, `native:app-menu` for the app menu. `scripts/native.mjs` maps these names to each OS's agent-desktop surfaces; any other name goes to agent-desktop as it is. On Linux `native:tray` is not reachable, since the shell draws every app's tray menu. On Windows, when no menu is open, `native:tray` opens the tray menu by right-clicking the taskbar icon named by `native_tray` (`native_app` when unset). The icon must be shown on the taskbar; a hidden icon is not reached. On Windows a menu item is clicked at its position, since agent-desktop cannot act on it by reference. A check or uncheck already in place clicks nothing. On Windows a dialog in a window of its own, one the DevTools endpoint does not list or one that shows no page, and on macOS a dialog without a parent window are reached by a step that names their button. On Windows a message box's button names carry an access key (`Yes(Y)` on an English Windows, `はい(Y)` on a Japanese one) that the step's name may leave out. The common buttons (Yes, No, OK, Cancel) appear in the language of Windows. The action names the item or button; the step's result also carries the text of a dialog or menu the action opened. The step gets a screenshot of the window the action opened (the dialog), or of the app window; when that window cannot be captured alone (Wayland, or macOS while a dialog without a parent window is up), it gets the whole display instead, on Wayland after a consent dialog the first time. The recording stays on the renderer, so the page marks those steps as not in the recording. agent-desktop runs headless (no `--headed`), so it does not take over the keyboard or the pointer. On Windows, the tray and menu clicks move the pointer, and a `press` that did not reach the app is resent after the app's focused window is brought to the front. On Linux a `press` reaches the app only while it is in the foreground. A dialog left open is closed before each test case and before the stop, except those two kinds. A run stops when agent-desktop cannot reach the app (see Requirements).
- Under a strict Content Security Policy (`style-src 'self'`), the chapter cards and action callouts render as plain text; the cursor still shows. Relax the policy in development builds for full recordings.
- When the app exits at once and `server.log` holds a Node.js stack with `Cannot find module 'electron'`, the environment carries `ELECTRON_RUN_AS_NODE=1` (VS Code's extension host sets it). electron-forge removes it itself; a `start_command` that runs the shell directly needs to unset it, for example through the project's own start script.

### Remote targets

When the app does not listen on a local port (a throwaway environment created for the run, a preview deployment), `start_command` creates it, a `url` command prints its URL once it exists, and `stop_command` removes it. The URL may carry a base path; each step's path is appended to it.

```yaml
---
start_command: "pnpm run demo:up"
url: "cat .demo/url.txt"
stop_command: "pnpm run demo:down"
ready_timeout: 300
auth_state: ".demo/auth.json"
---
```

The `url` command runs through `sh -c`, so write it in POSIX shell. Without `stop_command`, the stop kills what `start_command` started but leaves the environment it created in place. Browser settings such as HTTP credentials or a locale go in `.playwright/cli.config.json` at the project root, which `playwright-cli open` reads by itself.

### Native mobile apps (iOS simulator / Android emulator)

A native app (Swift, Kotlin, React Native, Expo, Flutter) on an iOS simulator or Android emulator is driven with `agent-device` instead of a browser. Set `target: ios` or `target: android` and `app` to the bundle identifier or package name; `device` picks the simulator or emulator when more than one is booted or bootable. `start_command` is optional: use it for Metro or a mock server the app talks to, or leave it out for an installed app. The skill opens the app with `agent-device open <app> --platform <target> <device> --relaunch` after starting the simulator or emulator with `agent-device boot` (it returns at once when the device is running), reads the first screen, and hands the test cases to the capture agent. `/demo --init` proposes these keys for a native mobile project (see § Setup mode). One example, for a React Native project whose debug build is already installed on the simulator:

```yaml
---
target: ios
app: jp.example.app.debug
device: "--udid <simulator udid>"
start_command: "yarn start"
ready_timeout: 300
---
Sign-in state stays in the app's own storage across test cases; a `case_reset` command such as `xcrun simctl` or `adb shell pm clear` clears it. The seed accounts are listed in `e2e/mockServer/`.
```

What differs from a web app:

- A step's path names the **screen** instead: a heading or a label `agent-device snapshot -i` shows on it. A screen is reached only through the case's setup actions and its earlier steps, never opened by hand; a deep link is an action like any other.
- Each test case starts after the app is restarted (`agent-device open --relaunch`); its data is kept. State the app keeps on the device (a signed-in session, local records) carries over between test cases like data an earlier case created, so the first case that needs it brings it about, and later cases say so in their precondition. A `case_reset` command can clear the app's storage before each case.
- The data check after the start reads the first screen only and performs no setup. Data visible only after a setup is found at capture, and re-capture corrects it.
- Recordings are `.mp4`, without title cards, cursor or action callouts; agent-device burns the taps in. On Android, `adb screenrecord` stops at 180 seconds and the recording comes back in several files (`<id>.mp4`, `<id>.part-002.mp4`, …) without the taps burned in; only the first is on the page, and the report says so. agent-device writes a `<id>.gesture-telemetry.json` beside each recording.
- The stop closes the agent-device sessions but leaves the simulator or emulator running. The first boot of a simulator or emulator can take a minute or two; `ready_timeout: 300` leaves room for it.

### Setup mode

`/demo --init`, or a run when neither settings file exists, reads the project's package scripts, the end-to-end runner's web-server configuration, port scripts, emulator or container configurations, a desktop shell dependency and its launcher, seed tasks and the seed or fixture files they load, and the tracked configuration that names the server each build talks to (only the server URLs are taken from it), proposes the keys (including `target: cdp` for a desktop app, `case_reset: none` when its windows cancel the unload, `native_app` when the main process creates a tray or a message box and agent-desktop is installed with its permissions granted, with `native_tray` when the tray's tooltip is a string literal, and for a native mobile project `target: ios` / `android` with `app`, `device`, a `reset_command` that builds the app and installs it with `agent-device install`, for a real server's build too when the project's scripts give its build command and binary path or the end-to-end build can be switched to its configuration, and a `start_command` for Metro or a mock server) and drafts the data guide, checks the driver of the proposed target (`playwright-cli`, or `agent-device` for a mobile target; a missing one stops before anything is written), tries the keys once, and shows the proposal for `approve` / `edit` / `cancel`. On `approve` it writes `.claude/demo.md` (and `.claude/demo.local.md` with an account section, see below) and adds `.demo/`, `.playwright-cli/` and `.claude/demo.local.md` to `.gitignore` when they are not ignored yet.

When the app can talk to more than one server — the end-to-end mock server and a non-production server such as the staging server the development build uses — each is a candidate with its own keys (with a mobile target, its own build and the `reset_command` that installs it), for web, `cdp` and mobile targets alike. Before the trial, Setup mode asks which one to use, showing each candidate's keys, whether its server answered, and what it shows well and cannot show: the mock has fixed data that resets but shows only what it implements; a real server shows the app's real behavior but needs the network and an account and keeps what a run changes. A reachable real server is recommended; the mock only when no real server answers. A production server is never a candidate. When the chosen server needs an account the project does not name, Setup mode also writes `.claude/demo.local.md` with a sign-in account section, in the resolved language, holding the identifier and the password as placeholders to fill in; a password typed at the gate stays in the conversation, so it can be written into the file by hand instead. A placeholder still left when a run reaches the step table is named there with its file and line; write the value into the file before answering, and `approve` or `revise` reads it again. An `app` or a `native_app` Setup mode could not find stays a placeholder too, and a run stops on it before starting anything. `--init` stops there; a plain run continues into the demo. With `--init` and a settings file already present, nothing is written. Outside Setup mode the skill never edits `.gitignore`; it only reports when `.demo/` or `.playwright-cli/` is not ignored.

## Output

Everything goes under `.demo/<slug>/` at the repository root: `step-NN.png`, one `<case id>.webm` (`.mp4` with `ios` / `android`) per recorded test case, `<case id>.small.webm` (or `.mp4`) for a recording compressed to fit, values saved by steps under `values/`, `steps.json`, `start-command` (the `start_command` text the run started, with `start-command.pgid` naming its process group, or on Windows its process id, while it runs), `server.log`, `index.html`. `<slug>` is the plan file's name, or a timestamp without a plan. `steps.json` holds the target, the features, the test cases (id, feature, kind, title, precondition, video) and the steps (test case, action, expected result, what the page showed, status, screenshot). With `ios` / `android` the page caps each screenshot and recording at 70% of the window height and puts a step's text beside its screenshot. The directory is meant to be gitignored; the skill never commits it. `playwright-cli` also writes its snapshots to `.playwright-cli/` in the working directory.

## Requirements

- macOS, Linux or Windows. On Windows, Claude Code's Bash tool runs in Git Bash, and the configured commands are written in POSIX shell there too. `ios` needs macOS. Stopping the app needs `lsof` (or `ss` on Linux) or, on Windows, `netstat`. Verified on macOS only.
- `@playwright/cli` 0.1.21 or newer on `PATH` as `playwright-cli` (`npm i -g @playwright/cli@latest`, or the Homebrew formula). Verified with 0.1.21 and 0.1.22. An older version (such as 0.1.1, whose `--version` prints a `1.59.0-alpha…` string) still works, but records without title cards, cursor or action callouts (the file name is given at `video-stop` there). Check with `which -a playwright-cli`: an old global install earlier on `PATH` hides a newer one.
- `agent-device` 0.21.25 or newer on `PATH` for `ios` / `android` (`npm i -g agent-device@latest`; Node.js 22.12 or newer), with Xcode for iOS simulators and the Android SDK with `adb` for emulators. `agent-device doctor` checks them. Verified with 0.21.25. In a project pinned to an older Node through a version manager, install it with a Node outside that manager (Homebrew's, for one).
- `agent-desktop` 1.1.0 or newer on `PATH` for `native_app` (`npm i -g agent-desktop@latest`, or `mise use -g npm:agent-desktop`), with Accessibility and Screen Recording granted to the app that runs Claude Code on macOS (`agent-desktop permissions --guide`), the AT-SPI bus in the graphical session on Linux (`agent-desktop status`), and, on Windows, npm allowed to run its install script (installed another way, such as mise, run `node scripts/postinstall.js` in the agent-desktop package directory) and Claude Code running at the app's integrity level. Verified with 1.1.0.
- Optional: a compressor for recordings too large for their share of the page. The skill tries `ffmpeg` on `PATH` first. A `.webm` falls back to the ffmpeg Playwright downloads for recording, so it needs nothing more. An `.mp4` falls back to `avconvert`, built into macOS. On Linux, an `.mp4` needs an `ffmpeg` with H.264 (`libx264`) on `PATH`.
- The `Artifact` tool for publishing. Without it the page stays at `.demo/<slug>/index.html` and its path is reported.
- The `Agent` tool. Without it the main thread drives the browser (or the app) itself.

## Permissions

The configured commands run as `DEMO_PORT=<port> DEMO_BASE_REF=<ref> DEMO_CHANGED_FILES=<path> <command>` (with `ios` / `android`, `DEMO_APP` and `DEMO_TARGET` follow). `start_command` runs through the skill's own `node` script in that shape, so it asks for no permission of its own, whatever it contains. For the other commands the skill pre-authorizes that shape for common runners: pnpm, npm, yarn, bun, make, bundle exec, rails, python, uv run, docker compose, go run, cargo run, node. Any other command asks for permission once per run. The stop runs inside `scripts/stop-app.mjs`, under the `node` permission: it sends the process tree `start_command` started, and whatever listens on the port, a TERM and then a KILL. A `url` command runs inside `scripts/wait-ready.mjs`, under the `node` permission, so it is not asked for. Neither are `ffmpeg` and `avconvert`, which run inside `scripts/fit-videos.mjs`. A `case_reset` command runs inside the capture agent and may ask for permission once per run. agent-desktop runs inside `scripts/native.mjs`, under the `node` permission, in the main thread and in the capture agent. `playwright-cli` and `agent-device` are authorized for the main thread (the start, the data check and the stop); the capture agent runs them inside the subagent.

## Language

`--lang` or `Language:`, else the `language` key of `~/.claude/dev-workflow.local.md`, `.claude/dev-workflow.md`, `.claude/dev-workflow.local.md`, else `language` in `~/.claude/settings.json`, else `ja`.
