---
name: pre-review-gate
description: Self-review before a pull request. Runs the checks of the CI workflow, scans the diff for blockers, fixes the trivial ones, and gives a PASS or FAIL verdict. Use when the user says "pre-review", "gate", "run the gate", or right before opening a pull request.
allowed-tools: Read, Edit, Write, Grep, Glob, Bash
---

# pre-review-gate

Catch what a reviewer should not have to. The checks come from `.github/workflows/ci.yml`, never from this file and never from memory.

## 1. Find the checks

Read `.github/workflows/ci.yml`. The checks are its `run:` steps, in order, without the dependency install. If `node_modules` is missing, say so and stop: installing is the user's call.

## 2. Run the checks

Run each one as its own command. Record its exit code and the tail of its output. A failing check is reported with file and line. It is not fixed here, because that needs judgment.

The suites in `tests/integration/live/` are skipped unless `PGLIGHTQUERY_TEST_DATABASE_URL` is set. Say whether they ran.

## 3. Scan the diff

Use `git diff origin/main...HEAD`. Look only at added lines. Every finding cites `file:line`.

| Pattern in added lines                                                                                                                                    | Severity | Auto-fix    |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ----------- |
| Anything on the "never put" list of `CLAUDE.md`: a private project's name, path, route, table or code, an absolute local path, a file under `docs/plans/` | BLOCKER  | no          |
| A credential-looking literal, or a connection string that holds a password other than the CI placeholder                                                  | BLOCKER  | no          |
| A caller-supplied name or value written into SQL text without the column check against the table definition, or without a `$n` placeholder                | BLOCKER  | no          |
| A test focused with `.only`                                                                                                                               | BLOCKER  | yes, remove |
| `debugger`                                                                                                                                                | BLOCKER  | yes, remove |
| `src/` changed, nothing under `tests/` changed, and no `No-test:` trailer on the branch                                                                   | BLOCKER  | no          |
| An export of `src/index.ts` added, removed or changed with no `CHANGELOG.md` entry                                                                        | WARNING  | no          |
| A new `console.log` in `src/`                                                                                                                             | WARNING  | no          |
| `TODO` or `FIXME`                                                                                                                                         | WARNING  | no          |
| `any` in new TypeScript                                                                                                                                   | WARNING  | no          |
| Commented-out code, more than 5 lines                                                                                                                     | WARNING  | no          |

The pre-push hook refuses the `.only`, `debugger` and missing-test rows mechanically. This skill adds the rows a script cannot judge.

A BLOCKER from the first row also means: stop and tell the user before anything is pushed. Do not quote the private content in the report. Name the file and the line.

## 4. Auto-fix

Apply only the fixes marked yes. Then run the checks again, so the fix is proven.

## 5. Report

```
PRE-REVIEW GATE  <branch>
Checks:
  <command>            PASS | FAIL (exit n)      one line per command
  live suites          RAN | SKIPPED (no database)
Diff scan: CLEAN | n warnings | n blockers
Auto-fixed:
  - <what> in <file:line>
Needs attention:
  - BLOCKER <what> in <file:line>
  - WARNING <what> in <file:line>
VERDICT: PASS | FAIL (<reason>)
```

PASS means no blocker and every check exited 0. Warnings never fail the gate. FAIL names the first reason.
