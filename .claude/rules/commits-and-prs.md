# Commits and pull requests

## Commits

- The subject is one sentence in the imperative that says what the diff does: `Add limit and offset to QueryParams, and read a falsy returnField as none`. It starts with a capital letter. It has no type prefix and no final period.
- The body, when the change is not trivial, says why. It claims nothing the diff does not show. Never paste a plan into it.
- A commit that changes `src/` with no test, when `tests.md` requires none, says why in a `No-test: <reason>` trailer at the end of the body. The pre-push hook refuses a branch that changed `src/`, changed nothing under `tests/` and carries no such trailer.
- No attribution trailer or footer of any kind: no `Co-Authored-By`, no session link, no "generated with" line.
- Stage paths explicitly. Never `git add -A`, `git add .` or `git add -u`.
- A commit is public the moment it is pushed. `CLAUDE.md` lists what never goes into one.

## Branches

- Every unit of work is a new branch off `main` and becomes its own pull request. Nothing is committed on `main`, and nothing is pushed to it.
- A branch name is a short slug in kebab case: `neutral-example-names`. A branch that prepares a release ends with the version: `safety-0.4.7`.
- Push only the current branch, and only when the maintainer asked for it.

## Pull requests

The description uses these headings, in this order, every time. A section that does not apply says `None`.

```
## What changed
## Behavior change
## Impact
## Checks run
```

- What changed: the parts of the library, the docs or the tooling that the diff touches.
- Behavior change: what a caller of the library sees differently, in plain words. It opens with `Breaking` when an existing valid call now throws, returns something else or produces different SQL.
- Impact: the version the change is meant for, the `CHANGELOG.md` entry, the upgrade guide under `docs/upgrading/` when a caller has to change code, and any new dependency.
- Checks run: the exact commands, and whether the live suites ran. `None to run` needs a reason.
- An optional `## Not in this PR` closes the list when the scope needs a boundary.
- `Closes #n` is the last line, only when an issue exists.

## Merging

- A pull request is merged with a merge commit: `gh pr merge <n> --merge`. It is never squashed or rebased, so the branch's commits stay as the record.
- The maintainer merges. An agent merges only when the maintainer asks for that merge in the same request.
- `main` requires an approving review, and the author of a pull request cannot give it. When that review blocks a merge the maintainer asked for, and the account is an admin, the agent uses the admin bypass: `gh pr merge <n> --merge --admin`. The bypass is never used for a merge the maintainer did not ask for.

## Review checklist

- [ ] Does each commit subject describe only what the diff shows, as one imperative sentence?
- [ ] Any attribution trailer or footer?
- [ ] Does a commit that changes `src/` with no test carry a `No-test:` trailer whose reason holds?
- [ ] Does the pull request use the four headings in order, with the exact checks under `Checks run`?
- [ ] Does a behavior change have its `CHANGELOG.md` entry, and its upgrade guide when it is breaking?
- [ ] Is the branch off `main`, and is nothing on `main` itself?
