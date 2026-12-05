# Contributing

Thanks for looking. Office Town is a one-person project for now, and I'm not taking code pull requests yet.

What helps most:

- **Bug reports.** [Open an issue](https://github.com/eeshsingh123/office-town/issues/new/choose) with what happened, what you expected, and your app version (Settings → Storage and About).
- **Ideas.** Open an issue, or start a [Discussion](https://github.com/eeshsingh123/office-town/discussions) if it's still a rough thought.
- **Questions.** Ask in [Discussions](https://github.com/eeshsingh123/office-town/discussions).
- **Security problems.** Never in a public issue. See [SECURITY.md](SECURITY.md).

If you'd like to build something bigger, open an issue first so we can talk it through before anyone writes code.

## Running the code

You need Node.js 24 and pnpm 12.

```sh
git clone https://github.com/eeshsingh123/office-town.git
cd office-town
pnpm install
pnpm dev:app
```

`pnpm dev:app` opens a development copy of the app with its own data, apart from an installed Office Town. To try a change without touching your own tasks, give it an empty folder: `pnpm dev:app --data-folder <path>`.

## Checks

Every pull request runs `pnpm check` (lint, type checks and tests) and a review of any new dependencies. Run `pnpm check` yourself before you push.

The repo holds at most 51 tests, on purpose. They cover the main flows end to end and the breakage that would be silent and costly. A new test replaces a weaker one or extends a flow test; tests that only add coverage are left out.

## Changes to the app

- Anything that changes what you see needs before and after screenshots in the pull request.
- Text in the app is plain: short, active labels that say who does what. No internal words like "session", "harness" or "core"; a person sees "provider" and "task".
- Work happens on a branch named `feat/`, `fix/`, `chore/` or `docs/`, cut from an up-to-date `main`. One pull request per change, into `main`. Commit subjects are short and imperative.

## How the app is built

Office Town is built with AI coding agents, and the plan and rules they follow are written down:

- [AGENTS.md](AGENTS.md): what the product is and how work is done.
- [docs/RULES.md](docs/RULES.md): design, code and git rules.
- [docs/DECISIONS.md](docs/DECISIONS.md): every architecture decision, numbered (`D-n`).
- [docs/MODULES.md](docs/MODULES.md): the roadmap.

By contributing, you agree that your work is released under the [MIT License](LICENSE) and that you'll follow the [Code of Conduct](CODE_OF_CONDUCT.md).
