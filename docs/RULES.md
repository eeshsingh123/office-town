# Rules

## Design

- Open/closed first: a new harness, connector, agent role or view is a new module implementing an existing interface. It must not require edits to the core.
- Dependencies point inward: UI and adapters depend on the core's contracts; the core depends on nothing outside itself.
- One reason to change per module. If a change request touches more than two modules, revisit the boundary before coding.
- Abstract only at real seams: an external boundary (harness, connector, storage, shell) or a second concrete implementation. No speculative interfaces, options or config.
- Reuse before writing. Delete before adding.
- A page, pane or list with nothing to show uses `ui/EmptyState` (`NoMatch` when search or filters find nothing). No buttons in it: creating sits in the page header, Clear filters beside the filters; only Try again after a failure goes inside.
- Every page keeps its scroll: going back to it opens it where it was left. The app frame does this (`ui/kept-scroll.ts`) for anything that scrolls inside a page, so a new page needs nothing; keep a page's DOM order stable between visits.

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
4. DECISIONS.md and MEMORY.md reflect any new decision or state.

## Docs

The four docs drive every session, so they stay short and current.

- A new decision joins its topic in DECISIONS.md as one bullet under a new `D-n`, merged into an existing bullet where it refines one. A bullet is at most three lines: what was decided and, while it still guides work, why. Limits, counts, copy, screen layouts and edge cases are how it is built: they go in the code comment that cites the number and in the PR, never in the bullet. Numbers are never reused; a number the code cites stays findable, and one nothing cites or needs may be dropped at an audit.
- MEMORY.md holds what the next session needs: state, open questions, how to run. No "not checked" list (owner): unchecked items go in the PR description and the final report. Git already holds history; drop it.
- A brief in `docs/briefs/` is deleted once its work is built; its decision keeps the outcome.
- What's new (`features/help/whats-new.ts`) keeps at most 5 releases from the last 7 days (owner), each at most 5 lines of what the user can now do or will notice. No polish, internal fixes or how it works. When adding one, delete what falls outside.
- After each milestone (a module or phase merged), audit all four: merge overlaps, cut what no longer changes what the next session does, fix what went stale.
