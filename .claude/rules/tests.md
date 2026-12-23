# Tests

## Where a test lives

Every test lives under `tests/`. Jest reads only that folder. The package build compiles `src/`, so a test file placed there would not run and would be published.

- `tests/unit/`: one function, called directly.
- `tests/integration/`: the suites that go through the table classes and the builders. Most of them mock `PostgresConnection` and assert on the SQL text and the values it would send.
- `tests/integration/security/`: the injection and input validation suites.
- `tests/integration/live/`: the suites that reach a real PostgreSQL server. They run only when `PGLIGHTQUERY_TEST_DATABASE_URL` is set, and CI sets it. Each suite creates its own schema and drops it.
- `tests/tables/`: the fixture table definitions that the suites share. The DDL in `tests/integration/live/live-setup.ts` mirrors them. A change to one side changes the other in the same commit.
- `tests/harness/`: the tests of the scripts under `.claude/hooks/`.

## When a change needs a test

A test is required, in the same pull request, when the diff changes one of these:

- The SQL text or the parameter list that a call produces.
- Anything that decides whether a name or a value may reach SQL text: column checks against the table definition, allow-lists, quoting, operators, `limit` and `offset`. The test goes in `tests/integration/security/` and includes the hostile input.
- Behavior that only a real server shows: transactions, upserts, type conversion, errors from PostgreSQL. The test goes in `tests/integration/live/`.
- Every bug fix. The test is written first and fails on the bug. The fix turns it green.

Not required: type-only changes, comments, docs, renames that keep behavior, and tooling. When such a commit touches `src/`, it carries a `No-test: <reason>` trailer. A reviewer reads the reason like any other claim.

## What a test is

- One behavior per test. The name is a sentence that states it.
- The assertion is on what the caller sees: the SQL text and values, the rows returned, the error thrown. An assertion on how a mock was called is right only when the call is the behavior, as with the statements a transaction sends.
- Fixtures are synthetic. No real project name, table, customer data or credential. `CLAUDE.md` has the full list.
- No `.only` and no `debugger`. No real clock, randomness or network that the result depends on, except the live suites' own database.
- A test must be able to fail. The author can name the line that turns it red.

## The hook

`.claude/hooks/pre-push-gate.cjs` enforces part of this before a push. It refuses when a check of the CI workflow fails. It refuses when an added line focuses a test with `.only`, or holds `debugger`. It refuses when the branch changed `src/` with nothing under `tests/` and no `No-test:` trailer.

## Review checklist

- [ ] Is every new test under `tests/`, in the folder that matches its kind?
- [ ] Does the diff change SQL text, parameters or a safety check with no test in the same pull request?
- [ ] For a bug fix, was the test seen failing before the fix?
- [ ] Is each test named for a behavior, with the assertion on the outcome?
- [ ] Any `.only`, `debugger`, real data or real credential?
- [ ] Do the fixture definitions and the live DDL still match?
