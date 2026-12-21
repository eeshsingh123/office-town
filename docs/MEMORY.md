# Memory

Last updated: 2026-12-21

## State

- Merged to `main`: M1 to M12 and M15 to M18, with the polish and fix rounds since. M17 (open source) is PRs #122, #133 and #134; M18 (website) is PR #143.
- The website is live at https://eeshsingh123.github.io/office-town/ (Pages from GitHub Actions, repo website link and social preview set). No custom domain yet. 0.1.0 was released on 2026-12-19 (M19), 0.1.1 the same day, 0.1.2 on 2026-12-20 (Codex 0.179 sub-agents). Next: M20 and M21 (MODULES.md); plans are local in `docs/briefs/release/`. M13 and M14 wait until real users ask.
- The 2026-12-21 feedback round (D-161 to D-170: name plates on the floor and a soft role chip, one shared long-text field, task chat step timers, Improve inside its field with a model and calmer progress, formatted fields, drafting usage, Google Sans Flex, Dusk refined, then the review fixes: unique full names and 12 colours (D-170, replacing D-164's job-title names), facts as parts instead of comma lines, Apply no longer reloads the app) is on `feat/feedback-round`, open as PR #156 awaiting review. Its plan in `docs/briefs/feedback-2026-12-21.md` is deleted once it merges.
- The showcase office (four demos, M17) is kept on disk for M18 and the video; its run sheet, capture kit and captures are in `docs/briefs/release/m17-pr2/`. Kyoto and the interview kit's step badges need a redo later.
- Parked (owner, 2026-12-06): closing programs agents leave open on Windows, such as browser windows from a test run. A Windows job per harness process catches them (tested); not built, as it touches every launch.
- Parked: OpenCode's own automations. OpenCode 2.4's HTTP API lists, pauses, resumes and deletes them (`/api/experimental/automation`, via `opencode api --standalone`); its event stream has no automation events.

## Owner requirements not yet built

- OpenCode 2's background service (ignores an account's folder, leaves a process running) and Code Mode for the user's own OpenCode servers. An OpenCode session whose app list cannot be read leaves the user's servers on.
- A result told to a lead whose CLI dies before reading it counts as delivered (D-120).
- "Always allow this" rules (D-57).
- Telling the user a CLI is out of date (needs the CLI's version in the catalog: a contract change).
- Voice input, parked (plan on closed PR #68). Pixel art and character themes, later, as a skin of `features/office/Character.tsx`.

## Open questions for the owner

- Whether Whole department stays the run card's default (D-79).
- Apply to SignPath Foundation for signing once there are real users (D-116).

## How to run

- `pnpm check`: lint, typecheck, tests, with no subscription needed. Read the test count from vitest; the repo sits at the cap of 51.
- `pnpm dev:app`: "Office Town Dev" beside the installed app, on the `OfficeTown Dev` data folder unless given `--data-folder`.
- `pnpm dev:web [--data-folder path]`: browser mode at http://localhost:5173; folder pickers need the app.
- `pnpm package [--beta n | --stable]`: installers in `apps/desktop/out/package/installers`. Install silently with `<setup>.exe /S`.
- Release (owner's word only): write `.github/release-notes/<version>.md`, run `gh workflow run release.yml -f publish=true` on main; the owner approves it on GitHub. Without `publish` it is a dry run, also from a branch. Right after, bump the version.
- `pnpm dev:run "<prompt>" [--harness claude|opencode|codex] [--wsl Ubuntu] [--workspace path] [--model m] [--effort e] [--permission-mode ask|acceptEdits|bypass] [--resume id]`; `pnpm dev:catalog` lists models and efforts.
- `pnpm dev:core [--data-folder path] [--port n]`: prints `{url, token}`; send `Authorization: Bearer <token>`; the stream is `<url>/events?after=0`. In Git Bash set `MSYS_NO_PATHCONV=1` and build JSON with Windows paths inside Node.
- Live checks use the cheapest models only: `--model claude-haiku-5-5 --effort low` for Claude; for OpenCode `opencode/deepseek-v4.1-flash-free`, `opencode-go/deepseek-v4.1-flash` or `opencode-go/muse-ember-1.1` (checked 2026-12-19; vendors rename and retire models, so check `opencode models` first). Never `gpt-5.4-nano` (refused) or Hugging Face models. Codex: its default model on the owner's ChatGPT Free login.
- New recording: `packages/harness/test/fixtures/<harness>/<name>.jsonl` (`{"receive": ...}` and `{"send": ...}`), stripped of machine paths, account details and the user's skill lists.
- Mockups: the `mockup` entry in `.claude/launch.json` (port 5190), shot with `out/capture` in dark and light.
- Website: `pnpm --filter @office-town/site build`, then `preview` (the `site` entry in `.claude/launch.json`, http://localhost:4173/office-town/). The preview pane blocks framed pages, so check the playable results in a normal browser.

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
- Codex 0.179.0 (`codex app-server`, checked live 2026-12-20): asks before every MCP call as an elicitation, ignoring `auto`, so the translator accepts the core's own. A sub-agent runs in a thread of its own on the same connection: `subAgentActivity` items (0.179, v2 models) or a `spawnAgent` call (v1 models) name it, and its thread's turn end ends it; it never wakes the parent. ChatGPT apps are grouped by `_meta.connector_id`. `-c` still takes `mcp_servers.*`, `apps.*`, `writable_roots` and `project_doc_max_bytes`. `codex app-server generate-json-schema --out <dir>` prints the whole protocol.
- Copilot 1.0.103 (`copilot --acp`), Cursor (`cursor-agent acp`), Muse 1.4.13 (`muse serve`); their sub-agents are unverified.

## Risks and known limits

- The CLIs' wire formats are not versioned; an upgrade can break an adapter.
- WSL path mapping assumes `/mnt/<drive>`. On Windows, children a harness leaves behind after it exits are not killed.
- `node:sqlite` is a release candidate in Node 24; a change touches `packages/service/src/store` only.
- A checker's worktree shares the user's `.git`; its brief forbids commits, pushes and branch changes.
- `costUsd` and `action.updated.title` are in the contract but never filled.
- Builds are unsigned, so Windows and macOS warn on first open. Vendor policy on third-party use of subscriptions keeps changing.
