# Modules

The roadmap. One module at a time, one branch and one PR each. The next module is detailed once chosen, later ones stay an outline, built ones shrink to where they live.

## Package layout

```
packages/contract   shared types and schemas: events, commands, API messages. No runtime dependencies except the schema library.
packages/harness    runs one agent session on one harness and emits contract events.
packages/service    the long-running core: registry, store, HTTP and SSE API, teams, tool server, autonomy, chief, connectors.
apps/desktop        Electron shell and React UI; pages live under src/features.
apps/site           the website: one static page, prerendered; shares only the tokens with desktop.
```

Dependencies point one way: `desktop -> contract`, `service -> harness -> contract`. The UI only speaks the API in `contract`.

## Vocabulary

- Harness: a vendor CLI ("Provider" to the user). Adapter: its translator to events. Environment: where it runs (native, WSL).
- Session: one conversation with one harness process; resuming starts a new session of the same agent.
- Event: one normalized fact a session reports; UI, storage and orchestration consume only events.
- Agent: a stored worker with a name, a role and settings. A template (profile in code) is a description an agent copies.
- Department: a standing team with one lead, workers, workspaces and one permission level. A delegation is work a lead hands a worker.
- Tool server: the core's own MCP server giving agents team tools.

## Built

M1 to M12 and M15 to M19 are merged.

- Harness, core, shell: `packages/harness`, `packages/service`, `apps/desktop/electron`; packaging in `apps/desktop/packaging`.
- Teams, chief, milestones, handovers: `service/src/team`, `tools`, `autonomy`, `chief`, `goal`. Files, connectors, outputs: `attachments`, `library`, `connectors`, `outputs`.
- Unattended runs (M11): `service/src/queue`, `notify`. Automations (M12): `service/src/automations`, `features/updates/`. Ready-made teams (M15): `features/ready-made/`. Feed (M16): `service/src/feed`, `features/feed/`.
- Open source (M17): `LICENSE`, `README.md`, `.github/`. Website (M18): `apps/site`, published by `.github/workflows/site.yml`. Release (M19): `.github/workflows/release.yml`, notes in `.github/release-notes/`.

## Next: the release track (owner's go-ahead at each step)

Plans are local in `docs/briefs/release/`.

- **M20 Intro video.** Made with Claude and Remotion, discussed with the owner first.
- **M21 Launch.** Posts on X, Show HN and Reddit, drafted for the owner; a portfolio case study.
- **Signing, once there are users.** SignPath Foundation for Windows, an Apple Developer ID for the Mac.

## Later (outline only, wait until real users ask)

- **M13 Remote control.** A paired phone over Tailscale (D-119); plan in the local `docs/briefs/autonomy/README.md`.
- **M14 Always-on host.** The same core on a machine the user owns (D-115).
- Swarms: discuss a decisions list and a read-only goal file first. A sandbox environment for computer use.
