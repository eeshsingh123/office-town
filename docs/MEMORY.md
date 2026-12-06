# Memory

Last updated: 2026-12-06

## State

- Merged to `main`: M1 to M12, M15, M16, the store audit (D-142), the Automations revamp (D-143 to D-146) and connector polish (PR #121 last).
- Open: the owner's dev-test fixes, rounds 1 and 2 both on `fix/dev-test-round-1` (PR #137, owner's call). Round 1: Tasks, the chief's goal tree, office floor, Board, Feed previews, usage. Round 2: past answers in Feed and Needs you (D-148), an output's code (D-149). Round 3: the Home page redesign, mockup first; brief in `docs/briefs/dev-test-round-3/`.
- Showcase runs (README, M17) are kept on disk for M18; notes in `docs/briefs/release/m17-pr2/`.
- Next: the release track, M17 to M21 in MODULES.md; its plans are local in `docs/briefs/release/`. M13 and M14 wait until real users ask.
- Parked (owner, 2026-12-06): closing programs agents leave open on Windows, such as browser windows from a test run. A Windows job per harness process catches them (tested); not built, as it touches every launch.
- Parked: OpenCode's own automations. OpenCode 2.4's HTTP API lists, pauses, resumes and deletes them (`/api/experimental/automation`, via `opencode api --standalone`); its event stream has no automation events.
- CI is the `checks` workflow, Linux only (D-135, D-147). Nothing tests the Mac before a merge; the Mac beta built after each merge is its only check.

## Owner requirements not yet built

- OpenCode 2's background service (ignores an account's folder, leaves a process running) and Code Mode for the user's own OpenCode servers. An OpenCode session whose app list cannot be read leaves the user's servers on.
- A result told to a lead whose CLI dies before reading it counts as delivered (D-120).
- "Always allow this" rules (D-57).
- Telling the user a CLI is out of date (needs the CLI's version in the catalog: a contract change).
- Voice input, parked (plan on closed PR #68). Pixel art and character themes, later, as a skin of `features/office/Character.tsx`.

## Open questions for the owner

- Whether Whole department stays the run card's default (D-79).
- Apply to SignPath Foundation for signing (D-75).
- Before the release: the intro video (a discussion first).

## How to run

- `pnpm check`: lint, typecheck, tests, with no subscription needed. Read the test count from vitest; the repo sits at the cap of 51.
- `pnpm dev:app`: "Office Town Dev" beside the installed app, on the `OfficeTown Dev` data folder unless given `--data-folder`.
- `pnpm dev:web [--data-folder path]`: browser mode at http://localhost:5173; folder pickers need the app.
- `pnpm package [--beta n | --stable]`: installers in `apps/desktop/out/package/installers`. Install silently with `<setup>.exe /S`.
- `pnpm dev:run "<prompt>" [--harness claude|opencode] [--wsl Ubuntu] [--workspace path] [--model m] [--effort e] [--permission-mode ask|acceptEdits|bypass] [--resume id]`; `pnpm dev:catalog` lists models and efforts.
- `pnpm dev:core [--data-folder path] [--port n]`: prints `{url, token}`; send `Authorization: Bearer <token>`; the stream is `<url>/events?after=0`. In Git Bash set `MSYS_NO_PATHCONV=1` and build JSON with Windows paths inside Node.
- Live checks use the cheapest models only: `--model claude-haiku-5-5 --effort low` for Claude; for OpenCode `opencode/deepseek-v4.1-flash-free`, `opencode-go/deepseek-v4.1-flash` or `opencode-go/muse-spark-1.3-contributor`. Never `gpt-5.4-nano` (refused) or Hugging Face models.
- New recording: `packages/harness/test/fixtures/<harness>/<name>.jsonl` (`{"receive": ...}` and `{"send": ...}`), stripped of machine paths, account details and the user's skill lists.
- Mockups: the `mockup` entry in `.claude/launch.json` (port 5190), shot with `out/capture` in dark and light.

## Where things are

- Core: `packages/service/src`. API messages: `packages/contract/src/api.ts`. Desktop: `apps/desktop/electron` (shell), `src/api`, `src/store`, `src/trace`, `src/features`, `src/ui`, `src/styles/tokens.css`.
- Data folders: `%LOCALAPPDATA%\OfficeTown` and `OfficeTown Dev` (Linux `office-town[-dev]` under XDG data; Mac under `~/Library/Application Support`).
- Local only, outside git: `.claude/launch.json`, `out/capture`, `out/burn.mjs` (a run's token spend from a store copy), `docs/briefs/`, `feedback_images/`.
- Test app for connectors: `node packages/service/test/support/notes-app.ts <port>` (`--stdio` for a local program).
- Repo: github.com/eeshsingh123/office-town, public. `main` only accepts PRs; the owner merges.

## What the harnesses do

Facts the fixtures do not show at a glance.

- Claude Code (2.1.287 fixtures). A message sent during a turn folds in at the next tool end; `--replay-user-messages` echoes it. MCP tools are deferred behind `ToolSearch`, so a tool an agent must use needs a brief line. Read the plan from `tool_use_result`, not the model's input. Background sub-agents outlive the turn and the CLI then starts a turn of its own. It refuses a standalone `sleep` (use `ping -n N 127.0.0.1`). `AskUserQuestion` comes as a permission request. `CLAUDE_CONFIG_DIR` moves the login. Gmail, Drive and Calendar need `claude mcp login --no-browser "<app>"` headless.
- OpenCode 1 (1.18.34) and 2 (2.3.0 fixtures; 2.4.2 checked live 2026-11-28, native and WSL) over ACP, one adapter (D-97). 2.4: a just-started server lists models and plugins empty, and 2.4.5 (checked live 2026-12-05) adds its free models about a second after the rest, so the model list is asked until it stops changing; MCP servers get a `server/discover` probe first, which the core's tool server answers "method not found" before the usual handshake; its own automations run later in any OpenCode on that data folder, with no events, so sessions set `automations: false`. A tool call comes as `pending` and gets its input only once the model has written all of it, so a long file write can take minutes with nothing to show; tokens come only at the turn's end. 2.x: every command but `acp` uses a shared background service unless `--standalone`; Code Mode wraps MCP calls in a script unless the server has `codemode: false`; a finished background sub-agent wakes the agent with no end signal. 1.x: an `ask` rule on an MCP tool comes with an empty input (why the core decides connector calls); no sub-agent steps. Both wait for every MCP server in the user's global config before a session starts.
- Codex 0.167.2 (`codex app-server`): asks before every MCP call as an elicitation, ignoring `auto`, so the translator accepts the core's own. Its sub-agent results wait for the parent's next turn. ChatGPT apps are grouped by `_meta.connector_id`.
- Copilot 1.0.103 (`copilot --acp`), Cursor (`cursor-agent acp`), Muse 1.4.13 (`muse serve`); their sub-agents are unverified.

## Risks and known limits

- The CLIs' wire formats are not versioned; an upgrade can break an adapter.
- WSL path mapping assumes `/mnt/<drive>`. On Windows, children a harness leaves behind after it exits are not killed.
- `node:sqlite` is a release candidate in Node 24; a change touches `packages/service/src/store` only.
- A checker's worktree shares the user's `.git`; its brief forbids commits, pushes and branch changes.
- `costUsd` and `action.updated.title` are in the contract but never filled.
- Betas are unsigned, so SmartScreen warns on first install. Vendor policy on third-party use of subscriptions keeps changing.
