---
name: review-pr
description: Senior review of a pull request or of the current branch, with the SQL safety gate, the test gate, the public repository gate and every rule's review checklist, reported in a severity table. Use when the user says "review", "review-pr", or asks for a code review.
allowed-tools: Read, Grep, Glob, Bash(git:*), Bash(gh:*)
argument-hint: [PR number or URL] (omit to review the current branch)
---

# review-pr

Hard on the work, easy on the person. Every finding has a file and a line, a reason, and the smallest fix.

## 1. Resolve what to review

- With an argument: `gh pr view <n> --json number,title,body,author,baseRefName,headRefName,state,url`, then `gh pr diff <n>`.
- Without: `git branch --show-current`, then `gh pr list --head <branch> --state open --json number,url`. One match: review that pull request as above. No match: review `git diff origin/main...HEAD` as a self-review and post nothing.
- Prior feedback, when a pull request exists: `gh pr view <n> --comments` and `gh api repos/{owner}/{repo}/pulls/<n>/reviews`. Open the output with a "Prior feedback" section: who said what, what is resolved, what this review must address. No comments: skip the section silently.

## 2. Intent check

Two to four bullets on what the change sets out to do, then the files touched. Compare with the description. A `Checks run` section that names a command the diff could not have passed is a finding.

## 3. Regression scan against the base

Behavior before versus after, for a caller of the library: the SQL text and parameters of existing calls, return shapes, errors thrown, exports, edge cases such as empty data and composite keys. When the diff alone cannot settle a point, say what is missing and how to check it.

## 4. Review dimensions

Correctness. Transactions and connection handling: one client per transaction, a client always released, a pool never left open. Code quality and naming. Maintainability. Performance. Security. Docs that the change makes stale: `README.md`, `docs/features/`, `docs/upgrading/`, `CHANGELOG.md`. Verification: the checks are the `run:` steps of `.github/workflows/ci.yml`.

## 5. SQL safety gate

Mandatory when the diff changes anything under `src/` that builds SQL text.

1. Every column or table name that reaches SQL text is checked against the table definition, or an allow-list derived from it, before the query is built. A caller-supplied name that reaches SQL text unchecked is a BLOCKER.
2. Every caller-supplied value is sent as a bound parameter. A value written into SQL text is a BLOCKER. `limit` and `offset` keep their non-negative integer check.
3. A change to a check from points 1 or 2 has a test in `tests/integration/security/` that sends the hostile input. Missing: BLOCKER.
4. A change to the SQL that an existing valid call produces is named under `Behavior change`, with a `CHANGELOG.md` entry, and an upgrade guide when a caller has to change code. Missing: MAJOR.

A finding that is an exploitable weakness in a released version is not written into a public review. Stop and tell the user. `CLAUDE.md` says where it goes.

## 6. Test gate

Mandatory when the diff adds or changes a file under `tests/`.

- `.only` is a BLOCKER.
- A mock of `PostgresConnection` mirrors what the real class exposes to the code under test, as `tests/integration/pg-lightquery/test-setup.ts` does. A mock with another shape is a MAJOR.
- A live suite uses `describeLive`, so it is skipped without a database, and touches nothing outside its own schema. Otherwise: BLOCKER.
- When the diff changes a fixture definition under `tests/tables/` or the DDL in `tests/integration/live/live-setup.ts`, compare the two column by column. A mismatch is a MAJOR.

## 7. Public repository gate

This repository is public. Walk the "never put" list of `CLAUDE.md` against the diff, the commit messages, the branch name, and the title and description. Any hit is a BLOCKER. Report it to the user first, name the file and the line, and do not quote the content.

## 8. Rule checklists

For every file in `.claude/rules/`, read the "Review checklist" that closes it and answer each box for this diff. Report every "no" under the rule's name, with file and line. Boxes that do not apply get one line, `n/a`.

## Output, in the language the user is writing in

```
A) Prior feedback            (only when the pull request has comments or reviews)
B) What is good              (two to five specific choices)
C) Findings
   | Severity | File:line | What | Why it matters | Fix |
   Severity is one of BLOCKER, MAJOR, MINOR, NIT. Sorted by severity.
D) Rule checklists           (one line per rule: clean, n/a, or the boxes that failed)
E) Summary and verdict       (two to four bullets, then APPROVE, COMMENT or REQUEST CHANGES)
```

Rules: do not invent code or claim to have run anything you did not run. Report pre-existing bugs in touched code. No speculative finding. When unsure, label it and say how to confirm. Prefer the smallest safe change. When two fixes are valid, show both and recommend one.

## Posting

Only when the user asks, and only for a pull request that exists. A posted review is public and stays public. Show the review, say it will be posted, and wait for a yes. Then `gh pr review <n> --request-changes | --comment | --approve --body-file <file>`: request changes with any BLOCKER, comment with MAJOR or MINOR only, approve when clean. No attribution line in the body.
