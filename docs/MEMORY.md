# Memory

Last updated: 2026-12-26

## State

- Merged: M1 to M12, M15 to M19 and the polish rounds since. Released 0.1.0 to 0.1.3 (latest 2026-12-22); `main` is on 0.1.4 betas. Website live at https://eeshsingh123.github.io/office-town/, no custom domain yet.
- 0.1.3 shipped the department builder, real names and colours, Improve, @ tags and the Office as an org chart (PRs #155 to #158).
- Website redesign and README refresh are merged (PR #162). The owner still uploads `apps/site/public/og.png` as the social preview.
- The backend audit's fixes (crash recovery, lost chats, daily backups and restore, agents that never answer, long command output) are merged (PR #163), with the UI audit's changes: setup, starter jobs, Home, Needs you, step and edit display, the task page, the sidebar, the Board in Tasks, one filter bar (`ui/FilterBar`) and one switch (`ui/Segments`).
- The OpenCode 2 chat length fix, checked milestones, and Milestones and Efficient per department are merged (PR #168, D-94, D-95), with the new agent names (PR #169, D-170). Next is a release, when the owner asks.
- Next: M20 and M21 (MODULES.md). M13 and M14 wait until real users ask.
- The showcase office (four demos) stays on disk for the video; its kit is in `docs/briefs/release/m17-pr2/`.

## Owner requirements not yet built

- "Always allow this" rules (D-57). Telling the user a CLI is out of date (needs a contract change).
- A result told to a lead whose CLI dies before reading it counts as delivered (D-120), unless the lead never answered at all.
- From the UI audit: one form for a person everywhere, and an Office that reads at a small window size.
- From the audit, structure only: split `sqlite-store.ts` further (connectors, delegations, usage), and untangle folders that import each other (`team` and `chief` most).
- OpenCode 2's background service and Code Mode for the user's own OpenCode servers; its own automations (2.4's HTTP API can list and pause them).
- Closing programs agents leave open on Windows (a Windows job per harness process works; parked, it touches every launch).
- Voice input (plan on closed PR #68). Pixel art themes as a skin of `features/office/Character.tsx`.

## Open questions for the owner

- SignPath Foundation for signing once there are real users (D-116).

## How to run

- `pnpm check`: lint, typecheck, tests, no subscription needed. Read the test count from vitest; the repo sits at the cap of 51.
- `pnpm dev:app`: "Office Town Dev" beside the installed app, on the `OfficeTown Dev` data folder unless given `--data-folder`. `pnpm dev:web`: browser mode at http://localhost:5173.
- `pnpm package [--beta n | --stable]`: installers in `apps/desktop/out/package/installers`; install silently with `<setup>.exe /S`.
- Beta (owner's word only): `gh workflow run beta.yml` on main. Merging to main builds nothing.
- Release (owner's word only): write `.github/release-notes/<version>.md`, run `gh workflow run release.yml -f publish=true` on main; the owner approves it on GitHub. Without `publish` it is a dry run. Right after, bump the version.
- `pnpm dev:run "<prompt>" [--harness claude|opencode|codex] [--wsl Ubuntu] [--model m] [--effort e] [--resume id]`; `pnpm dev:catalog` lists models and efforts.
- `pnpm dev:core [--data-folder path]`: prints `{url, token}`; send `Authorization: Bearer <token>`; the stream is `<url>/events?after=0`. In Git Bash set `MSYS_NO_PATHCONV=1`.
- Live checks use the cheapest models: `--model claude-haiku-5-5 --effort low`; OpenCode `opencode/deepseek-v4.1-flash-free` or `opencode-go/deepseek-v4.1-flash` (check `opencode models` first). Never `gpt-5.4-nano` or Hugging Face models. Codex: its default model.
- New recording: `packages/harness/test/fixtures/<harness>/<name>.jsonl`, stripped of machine paths, account details and skill lists.
- Mockups: the `mockup` entry in `.claude/launch.json` (port 5190), shot with `out/capture`. Website: `pnpm --filter @office-town/site build`, then `preview` (http://localhost:4173/office-town/).

## Where things are

- Core: `packages/service/src`; API messages: `packages/contract/src/api.ts`. Desktop: `apps/desktop/electron`, `src/api`, `src/store`, `src/trace`, `src/features`, `src/ui`, `src/styles/tokens.css`.
- `service/src/core.ts` wires the core for both `main.ts` and the tests. The app's log is `office-town.log` in Electron's logs folder.
- Data folders: `%LOCALAPPDATA%\OfficeTown` and `OfficeTown Dev` (Linux under XDG data, Mac under `~/Library/Application Support`).
- Local only, outside git: `.claude/launch.json`, `out/capture`, `out/burn.mjs`, `docs/briefs/`, `feedback_images/`.
- Test app for connectors: `node packages/service/test/support/notes-app.ts <port>` (`--stdio` for a local program).

## What the harnesses do

Facts the fixtures do not show at a glance.

- Claude Code (2.1.287): a message sent mid-turn folds in at the next tool end. MCP tools sit behind `ToolSearch`, so a tool an agent must use needs a brief line. Background sub-agents outlive the turn, then the CLI starts a turn of its own. It refuses a standalone `sleep`. `AskUserQuestion` comes as a permission request. `CLAUDE_CONFIG_DIR` moves the login.
- OpenCode 1 (1.18) and 2 (2.4) over ACP (D-97). 2.4 lists models empty at first and adds free ones a second later, so the list is asked until it stops changing. A tool call gets its input only once fully written; tokens come only at turn end, where 2.x sums every step, so a chat's size is read from `usage_update`. 2.x commands share a background service unless `--standalone`; Code Mode wraps MCP calls unless `codemode: false`. 1.x: an `ask` rule on an MCP tool arrives with empty input. Both wait for every MCP server in the user's global config.
- Codex 0.179 (`codex app-server`): asks before every MCP call as an elicitation, ignoring `auto`. A sub-agent runs in its own thread on the same connection and never wakes the parent. `codex app-server generate-json-schema --out <dir>` prints the protocol.
- Copilot (`copilot --acp`), Muse (`muse serve`): sub-agents unverified.
- Grok Build (Cursor until 2026-11-30; harness id still `cursor`): `grok agent stdio` from 2.x, else an installed `cursor-agent acp`. `grok` sign-in, model choice and a real task are untested here; the wire details come from its open source (1.x) and a third-party port run on 2.0.21. Chats started on `cursor-agent` do not reopen in `grok`.

## Risks and known limits

- The CLIs' wire formats are not versioned; an upgrade can break an adapter. Vendor policy on third-party use of subscriptions keeps changing.
- WSL path mapping assumes `/mnt/<drive>`. On Windows, children a harness leaves behind are not killed.
- `node:sqlite` is a release candidate in Node 24.
- A checker's worktree shares the user's `.git`; its brief forbids commits, pushes and branch changes.
- GitHub has been short of Mac machines since November 2026: a Mac build may wait 15 minutes, be dropped and tried once more. The beta then goes out late, or without a Mac file. A release needs the Mac build.
- Builds are unsigned, so Windows and macOS warn on first open.
