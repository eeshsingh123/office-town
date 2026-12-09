# Modules

The roadmap. Modules are built in order; each is one branch and one PR. The next module is detailed once chosen; later ones stay an outline; built ones shrink to what later work builds on. A sub-module handed to another agent gets a self-contained story brief (AGENTS.md) in `docs/briefs/`, deleted once built.

## Package layout

```
packages/contract   shared types and schemas: events, commands, API messages. No runtime dependencies except the schema library.
packages/harness    runs one agent session on one harness and emits contract events.
packages/service    the long-running core: registry, store, HTTP and SSE API, teams, tool server, autonomy, chief, connectors.
apps/desktop        Electron shell and React UI; pages live under src/features.
apps/site           the website: one static page, prerendered; shares only the tokens with desktop.
```

Dependencies point one way: `desktop -> contract`, `service -> harness -> contract`. The UI never imports `harness` or `service`; it only speaks the API in `contract`.

## Vocabulary

- Harness: a vendor CLI. "Provider" in what the user reads.
- Session: one running conversation with one harness process. Resuming starts a new session of the same agent.
- Event: one normalized fact a session reports. The UI, storage and orchestration consume only events.
- Environment: where a harness process runs (native, WSL, later a sandbox).
- Adapter: the per-harness translator between its wire format and events.
- Agent (employee): a stored worker with a name, a role and settings. A template (profile in code) is a saved agent description an agent copies.
- Department: a standing team with one lead, workers, workspaces and one permission level. A delegation is a piece of work a lead hands a worker.
- Tool server: the core's own MCP server giving agents team tools.

## Built

Merged: M1 to M12, M15 to M17. Where each lives:

- Harness, core, shell: `packages/harness` (`pnpm dev:run`, `pnpm dev:catalog`), `packages/service`, `apps/desktop/electron`. Packaging: `apps/desktop/packaging`, a beta on every merge (D-75, D-116, D-135).
- Teams, chief, milestones, handovers: `service/src/team`, `tools`, `autonomy`, `chief`, `goal`. Files, connectors, outputs: `attachments`, `library`, `connectors`, `outputs`.
- M11 Unattended runs: `service/src/queue`, `notify`. M12 Automations: `service/src/automations`, Updates in `notify/` and `features/updates/` (D-143 to D-146).
- M15 Ready-made teams: `features/ready-made/`, as data. M16 Feed: `service/src/feed`, `store/feed-store.ts`, `features/feed/`.
- M17 Open source: `LICENSE`, `README.md` (pictures in `docs/media/`), community files, `.github/` (the `checks` workflow, issue forms) (D-147).

## Next: the release track (owner's go-ahead at each step)

Plans are local in `docs/briefs/release/`.

- **M18 Website.** Built on `feat/website` (D-154), awaiting the owner's merge; then Pages is turned on (source: GitHub Actions) and the repo gets its website link and social preview. Download links go to the Releases page until 0.1.0.
- **M19 Release.** 0.1.0, run only when the owner says release. Swap the README's Releases-page links for real latest-release links. Code signing through SignPath Foundation and an Apple Developer ID (D-116). Every vetted connector checked again (D-96). Security alerts reviewed and libraries updated in one PR, with the app checked after (D-147).
- **M20 Intro video.** Made with Claude and Remotion, discussed with the owner first.
- **M21 Launch.** Posts on X, Show HN and Reddit, drafted for the owner; a portfolio case study.

### M13 and M14 (outline only, wait until real users ask)

- **M13 Remote control.** A paired phone over Tailscale (D-119); its plan is in the local `docs/briefs/autonomy/README.md`.
- **M14 Always-on host.** The same core on a machine the user owns (D-115, D-119).

## Later (outline only)

- Swarms: discuss first a Decisions list (from send-back notes, `propose_change` answers and handovers) and a read-only goal file, and free workers picking up parts whose inputs are done.
- Deferred: a sandbox environment for computer use.
