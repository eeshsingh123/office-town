# Decisions

The 50 decisions that shape the work, at most 50 (owner). Code cites them as `D-n`; a bullet lists every number folded into it, and a number is never reused. A bullet says what was decided and, where it still guides work, why. Details live in the code and its PR; earlier text is in git history.

## Product and stack

- **D-1, D-2, D-3, D-4, D-12, D-19** A desktop app, since it drives CLIs on the user's machine: the core is its own local process, Electron a thin shell. TypeScript on Node 24 (pnpm, Zod, `node:sqlite`, React, Vite, Zustand, Biome, Vitest); no build step in development.
- **D-7, D-147, D-154** Open source under MIT; free and low-cost models are first class. Only collaborators open PRs and the owner merges; `checks` is required on `main`. Dependabot opens no PRs: alerts are fixed in one PR before each release. The website (`apps/site`, GitHub Pages) is static, reads the app's tokens and runs no model.
- **D-8, D-9, D-11, D-29** A task-agnostic command center across harnesses, with connectors as plugins. No per-agent budgets or dollar tracking: each provider's own limit is the truth.
- **D-115, D-119** No Office Town cloud: "always on" is a machine the user owns running the same core. Remote use goes over Tailscale only, the core stays on `127.0.0.1`, each phone has its own revocable key. Desktop control only ever in a sandbox.

## Harnesses

- **D-5, D-13, D-20** One contract, one adapter per wire format. Adapters only translate, do no I/O, and pass conformance tests against recordings of the real CLI.
- **D-6, D-41** Only the unmodified vendor binary in its official headless mode; never touch its credentials; no Google CLIs (their terms risk the account). Our tool server is attached and the CLI isolated with its own flags, never `--bare` (breaks the subscription login); the token never goes on a command line.
- **D-14, D-21, D-22, D-26, D-28** Where a harness runs (native, WSL) is an `Environment`, apart from which harness it is. The agent's text is never rewritten. Models and efforts come from a catalog query; a session resumes by the harness's own id, only in its original environment and folder.
- **D-76, D-99, D-117** Adapters declare sign-in, version, install, account folder and sub-agent behaviour, so the UI never names a harness and the core fills gaps. A new harness must not break the others; the app never installs a CLI unasked. On a Mac the core reads the login shell's environment.
- **D-77, D-83, D-134** A message reaches an agent at a tool end, never mid-tool, on every harness; until the CLI takes it, it shows as waiting.
- **D-97, D-98** OpenCode 1 and 2 under one harness, the installed version picking the adapter. 2.x side commands run `--standalone`, so the user's background service is never touched, and sessions turn OpenCode's own automations off (they would run unseen).
- **D-92, D-93** One-off CLI queries run two at a time (each process start blocks the core's thread on Windows); provider status is a background job, so reads answer at once. Speed up only what measurements show is slow.
- **D-155** Models are picked by rule, never by id, since vendors rename and retire them. A saved model is gone only when a complete list read this launch leaves it out; then the user picks another, and an automation holds and asks.

## Core

- **D-15, D-30, D-142** Every event goes to one local SQLite file behind a synchronous store; one core per data folder. Every index serves a named query; no full scans, no `OFFSET`. Merged migrations are never edited. Keep only what something reads; a record is read again before it is written back after any wait. A checked copy is made a day (3 kept, bounded in size); a damaged or restored-over store is never deleted without a copy.
- **D-31, D-50** Store, then publish: if the store fails the agent stops, since work that cannot be recorded cannot be traced. A changed record is published whole; task state is decided only in `team/task-state.ts`.
- **D-17, D-32, D-36** Commands are HTTP; events flow on one SSE stream resuming from `Last-Event-ID`. `127.0.0.1` only, with a per-launch token that never reaches a page showing agent text.
- **D-91, D-101, D-103** One task status everywhere (`contract/task-status.ts`, `TaskStatusIcon`). Finished work is To review until the user marks it Done.
- **D-121, D-122** Every start no person typed goes through one stored admission queue, and every wait says why. After a close or crash nothing the user started resumes on its own: Home lists what stopped. The core ends after an error nobody caught and the app starts it again, at most 3 times in 5 minutes, then asks. Startup steps, timers and listeners log their failures (`safely.ts`) and never end it.

## Shell and packaging

- **D-34, D-123** Closing the window keeps agents running in the tray; quitting with agents running asks first. The core stops when its stdin closes (Windows cannot send a child SIGTERM). While agents work the app is kept from being suspended.
- **D-75** Windows installer and Linux AppImage via electron-updater. A beta or a stable release only when the owner asks, never on a merge; the stable one is approved by the owner on GitHub, with release notes, locked once published. Bump the version after each release. Updates never install under a running agent.
- **D-116, D-135** macOS 13+ on Apple silicon from the same code, ad-hoc signed for now. Mac builds run apart from `checks` (Linux), so a Mac failure never holds back the others. Everything works on Windows, Linux and macOS.

## Human in the loop

- **D-10, D-24, D-25, D-33, D-45, D-124, D-148** One queue, Needs you, for permission requests and questions. Agents run in the harness's ask mode; one core policy answers, and anything it cannot read goes to the user. Answers are kept with the task. Alerts are notices the core words, never agent text.
- **D-40, D-51, D-57, D-64, D-82** Levels: Manual, Auto, and No safety checks behind a warning. Outward actions (push, PR, publish) only under Auto; every team proposal and plan waits for the user at every level; a read-only folder allows only reads. The core refuses an answer it did not offer.
- **D-71, D-78, D-89** Every Stop asks first, and an agent cutting off another needs the user's approval. A lead that would change direction asks first with `propose_change`. Menus only repeat existing actions.

## Teams

- **D-40, D-42, D-55** A department is a standing team: one lead, workers, a room. Settings flow department, role, agent; an agent may be more careful than its team, never less. Every agent reads About you, its team's rules, its own instructions, then the task.
- **D-39, D-43** Team tools come from the core's own MCP server and return at once; outcomes reach the agent later as a message. Why: it works on every harness, and a tool that waits on a person times out.
- **D-44, D-84, D-86, D-88** A worker's result is its last message once nothing waits on it; no time limit, and an agent idle 10 minutes is stopped and resumed when needed. A new task starts every agent fresh. Progress is honest: a stale plan step gives way to the current action.
- **D-46, D-72** The lead plans, merges and decides; workers build in worktrees from the lead's branch and report briefly, details in a file. The lead's context is what to protect. Past 95% of an account's window its tasks pause.
- **D-77, D-120** A failed turn gets one stored automatic retry, then the lead hears the real error. A lead never waits by sleeping or polling; a quiet worker is flagged, never stopped. An agent that never began on its message ends as failed at the idle stop. No limit on agents at once (the owner's choice).
- **D-95** Milestones: the lead reads the ask, then sets an ordered list of outcomes with checks, and works one at a time. It may change the list as it learns; the core caps its length and growth, and only the user removes what they wrote. Every finished milestone is tried by another agent on its own (the model picked in Settings, else the lead's); after a second failed check the user decides, and one they asked to try is reached only when they say so. A check or question cut off by a restart, a pause or a stop is asked for again. A mode set on a task wins, then its department's, then the app's; a chief's goal leaves it to each department. On for new departments, off for older ones and single agents.
- **D-49** One standing chief. A goal goes to it only when the user chooses; its plan is one piece per department, approved by the user with every change. It messages leads, never workers.
- **D-136** Ready-made teams: a few hand-picked starting points beside each Describe box, never a gallery. A pick fills the existing steps and never replaces the user's work.
- **D-156, D-157, D-158, D-159** A department is drafted from a description: the newest note applies, the drafter asks only what changes the team, the draft streams live and is never stored, and versions can be undone or restored. Groups are sections only; the lead hands out all work. Removing a department leaves no trace in shared items and never touches files.
- **D-161, D-164, D-166, D-170** Every person has a handle (`@hazel-harbor`, never changes) and a display name: a unique warm first name and nature word ("Hazel Harbor") that reads as a name but not a real person. The core picks it, never the model, so the user approves what they will see. The role is a chip, shown only when the name does not say it. A one-off task's agent reads "Otto Pebble (Assistant)". A person's colour is one of twelve presets or any hex the user picks; faces show it exactly, chips and names in chat tint it.

## Workspaces, files, outputs

- **D-56, D-127** A workspace is a named list of folders; the first is where agents work. Scratch is only the fallback for a department with no folder. Nothing is locked: the core tells an agent at once when a file it read was changed by another. Removing a workspace never touches files.
- **D-64, D-85, D-87, D-151** Attachments go with a message; a Library gives read-only items to everyone, departments or agents. No indexed knowledge base: search hands agents fragments, where made-up answers start. Side jobs (titles, image descriptions) use a free or the cheapest model, never a paid plan.
- **D-74, D-149** An output is a file or a local site. An agent's page is untrusted and loads from a separate port that never sees the app's token. The user can edit an output's text; a save is refused if the file changed since it was read.
- **D-73** Finished work is checked outside the team, as an offer, never automatically (milestones are, D-95): a fresh checker in a sandbox reports on a list the user approved. The user is the round limit, since tester and developer loop without end.

## Usage and long runs

- **D-61, D-113, D-163** An account is one login on one harness, in its own folder handed to the CLI. Automatic picks the signed-in account with the most room. Amber from 70%, red from 90%. Every token spent is counted, drafting included.
- **D-94** A handover only when the user asks, or with Efficient on (its own choice, off by default) before the CLI's own compaction. The new session gets the brief, the handover and the records word for word.

## Connectors

- **D-67, D-68, D-96, D-104** The core is the hub for key apps and local programs, so every harness reaches them; keys live only in the OS credential store and the core decides each app's permission. Provider apps (claude.ai connectors, ChatGPT apps) are signed in to and held by their provider; the app only turns them on and off. The tool list never changes inside a conversation (prompt cache).

## Automations

- **D-125, D-128, D-131, D-133, D-143, D-144, D-145, D-146** An automation is a saved New task plus a When: a schedule, another automation, or an event source. Every run is an ordinary task, stored under its key before it starts, so nothing runs twice; its own changes never start it. A run with nothing new sends nothing. It keeps notes across runs.
- **D-118, D-126, D-129** Automations start at the Settings default level; event-triggered ones never use No safety checks. Auto answers plans, proposals and stops in the run's place and the trace says so; it never means No safety checks. `propose_schedule` always waits for the user.
- **D-130** Updates go one way to Slack, Discord, Telegram, email or a webhook, connected in Connectors with a pasted link or key. Every message goes through a stored outbox; a failed send never fails the task.

## Feed

- **D-137, D-138, D-139, D-140, D-141** Feed is the office's story in moments (results, questions, stops, runs; an approval only waits in Needs you), written by the core from what it already records, never per step. A task is one card. Agent posts are capped; progress updates are opt-in and refused when too soon or with nothing new. Suggestions never start anything.

## Interface

- **D-37, D-53, D-169** React, Radix, CSS Modules with one tokens file, `react-markdown` (never raw HTML). The Dusk palette: warm greys, slate blue for actions, amber only for what needs the user; text keeps 4.5:1 on every surface; reduced motion respected.
- **D-55, D-59, D-66, D-114, D-160** One name per thing, plain words, labels and short hints only. No internal terms (session, harness, turn, core): "Provider" for a harness, models by display name, "Free" only for a free model. No dot chains ("a · b"): say it in words.
- **D-35, D-48, D-52, D-60, D-62, D-63, D-150** Home is the first screen: the Describe box, four counts that each open their page, what waits on the user, what is worth checking and the activity charts, no number twice; first jobs to pick from until the user has a few tasks. The office floor is a view, a room per department. One side panel shape for an agent, a department and the chief. Tasks are grouped by team, open work on top.
- **D-38, D-58, D-80, D-81, D-90, D-110, D-111, D-112** One way to do each thing: one composer and the New task page start every task; one model picker, ordered by cost; a department is made only through New department. Typed text survives a restart. App-wide choices live on Settings, saved at once; a task's own on its run card.
- **D-162, D-165, D-167** Improve rewrites a field's text as a suggestion the user takes or leaves; a field never changes on its own. A long text is one field (`LongTextField`), formatted until clicked, with Improve inside it.
