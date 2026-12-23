# pg-lightquery

## This repository is public

`dr-aiuta/pgquery` is a public GitHub repository, and the package is published to npm. Safety guards must treat this repository as public. Apply every privacy and security check on that basis.

Everything that reaches the remote is world-readable and stays in its history. That covers files, commit messages, branch names, pull request titles and descriptions, review comments and issues.

Never put any of the following into this repository, or into anything posted to it:

- The name of a private project that uses the library. Write "Consumer A", "Consumer B" and so on. The list of letters in use is kept outside this repository, with the plans.
- File paths, routes, table names or code from a private project.
- A weakness in a private project, or in a deployment of one.
- A vulnerability in a released version of this library that is not fixed yet. Open a private security advisory on GitHub instead, and publish the details together with the fix.
- Secrets, tokens, connection strings with credentials, personal data or real customer data. Examples use the fixtures in `tests/tables/`.
- Absolute paths from a local machine.
- Maintainer plans, review notes and surveys of the consuming projects. `docs/plans/` is ignored by git for that reason. Never add it with `git add -f`.

If a task needs such material, keep it outside the repository and say where it is.

If any of it is already in a file, a commit, a branch or a pull request, stop and tell the user before pushing. Removing it from the latest commit does not remove it from the history.

## Rules, skills and the push hook

This file is the canonical rule file. `AGENTS.md` points here.

- `.claude/rules/` holds one rule per file. The rules apply to every change, and each one closes with a review checklist.
  - `commits-and-prs.md`: commit messages, branches and pull request descriptions.
  - `tests.md`: where a test lives, when a change needs one and what a test proves.
  - `agent-quality-protocol.md`: the steps an agent follows when it edits code, commits or pushes.
  - `stop-and-ask.md`: the decisions an agent does not take alone, and the actions that cannot be undone.
  - `file-size.md`: the 200-line cap on a file, how a file is split and when more is allowed.
  - `comments-and-headers.md`: the header a source file starts with, and how comments are kept and written.
- `.claude/skills/` holds two skills. `/pre-review-gate` runs the checks and scans the diff before a pull request. `/review-pr` reviews a pull request or the current branch.
- `.claude/hooks/pre-push-gate.cjs` runs before every `git push`, `gh pr create` and `gh pr ready` that Claude Code issues. It refuses the command while a check of `.github/workflows/ci.yml` fails. `.claude/settings.json` wires it.

## Checks

Run both before a commit:

- `npx tsc --noEmit`
- `npm test`

The suites in `tests/integration/live/` run only when `PGLIGHTQUERY_TEST_DATABASE_URL` is set. CI sets it and runs them against PostgreSQL.
