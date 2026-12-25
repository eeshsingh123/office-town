# Rules

## Design

- Open/closed first: a new harness, connector, agent role or view is a new module implementing an existing interface. It must not require edits to the core.
- Dependencies point inward: UI and adapters depend on the core's contracts; the core depends on nothing outside itself.
- One reason to change per module. If a change request touches more than two modules, revisit the boundary before coding.
- Abstract only at real seams: an external boundary (harness, connector, storage, shell) or a second concrete implementation. No speculative interfaces, options or config.
- Reuse before writing. Delete before adding.
- A page, pane or list with nothing to show uses `ui/EmptyState` (`NoMatch` when search or filters find nothing). No buttons in it: creating sits in the page header, Clear filters beside the filters; only Try again after a failure goes inside.
- Every page keeps its scroll: going back to it opens it where it was left. The app frame does this (`ui/kept-scroll.ts`) for anything that scrolls inside a page, so a new page needs nothing and adds no scroll keeping of its own; keep a page's DOM order stable between visits. Only a chat that follows new work keeps its own place (`features/task/follow.ts`).
- A chat appears once, in its place: `AgentTrace` draws nothing until every run it will show is in. A label or a closed card never loads runs (`useTraces`): on a long task that is megabytes behind every click. Time chat changes on a task of 20 or more runs; small demo tasks hide it.

## Code

- No module docstrings and no file header comments.
- Comments explain a non-obvious why in one line. Never restate the code, never narrate history.
- Plain, conventional names. No clever, abbreviated or joke names; no `Manager`/`Helper`/`Utils` dumping grounds.
- Small functions, early returns, no dead code, no commented-out code.
- Types on every public boundary. Validate data at the edges, trust it inside.
- Errors are handled where something can be done about them; otherwise they propagate. No silent catches.
- At most 51 tests in the repo (owner): end-to-end core flows and breakage that would be silent and costly. To add one at the cap, extend a flow test or remove a weaker one. One test per rule, not per example. No tests for what the type checker or the schema library already proves, and none added only for coverage.

## Git

- `main` is protected. Work happens on `feat/`, `fix/`, `chore/`, `docs/` branches.
- Every branch is cut from an up-to-date `main` and every PR targets `main`. No stacked PRs, no PR into another branch.
- A new branch starts only after the previous PR is merged into `main`.
- One branch and one PR per module. A change that belongs to an open PR is committed onto that PR's branch, not a new one.
- No force-push and no rebase on a pushed branch. To update a branch, merge `main` into it.
- Each sub-module is its own series of commits, each one logical change, so the PR can be reviewed commit by commit.
- The owner reviews and merges every PR. The agent never merges.
- Commit messages: imperative subject under 72 chars, body only when the why is not obvious.

## Definition of done

1. The module works end to end and was actually run.
2. Lint, typecheck and tests pass.
3. The diff was re-read against this file.
4. MEMORY.md reflects the new state; DECISIONS.md changes only for a decision that meets its bar (Docs).

## Docs

The four docs drive every session, so they stay short and current.

- DECISIONS.md holds at most 50 bullets (owner). A decision earns one only if it constrains work across features: architecture, a safety or product rule, a hard-won why. A feature's behaviour, limits, copy, layout and edge cases are not decisions: they live in the code and the PR. Most PRs add none. A refinement merges into its bullet (adding its number); at the cap, merge or drop one first. Numbers are never reused, every number the code cites appears in a bullet, and a dropped number leaves the code too.
- MEMORY.md holds what the next session needs: state, open questions, how to run. No history, no per-PR changelog, no "not checked" list (owner): those go in the PR and the final report.
- MODULES.md: built modules shrink to where they live; only the next module is detailed.
- A brief in `docs/briefs/` is deleted once its work is built; its PR keeps the outcome.
- What's new (`features/help/whats-new.ts`) keeps at most 5 releases from the last 7 days (owner), each at most 5 lines of what the user can now do or will notice. No polish, internal fixes or how it works. When adding one, delete what falls outside.
- After each milestone (a module or phase merged), audit all four: merge overlaps, cut what no longer changes what the next session does, fix what went stale.
