# Comments and file headers

Comments in this repository are kept and written with intent. This replaces any rule that says the default is no comment.

## File headers

Every non-trivial source file starts with a JSDoc block (or the language's equivalent) that states intent, scope and constraints. It never restates the filename, lists exports or narrates the implementation.

```ts
/**
 * Purpose:
 * One or two sentences: what this file is for.
 *
 * Responsibilities:
 * - One bullet per concrete responsibility.
 *
 * Boundaries:
 * - What this file does not do, and where that work lives instead.
 *
 * Side effects: (only when relevant: external writes, network calls, process signals)
 * Invariants: (only when relevant: conditions that must hold for this module to be correct)
 */
```

- `Purpose`, `Responsibilities`, `Boundaries` are required on the table classes, the builders, the SQL helpers, the connection, the schema tools, utilities and entry points. `Side effects` and `Invariants` are added when the file has I/O, mutates external state or relies on a non-obvious assumption.
- Skip the header on barrels, constants-only files and one-function helpers whose name says it all.
- Under 20 lines. No author, date or update history; git holds that.
- Headers are added when a file is touched, not in a sweep.

## Preserve comments

When refactoring, moving or splitting code, every existing comment travels with it verbatim, including commented-out code. Deleting a comment is a deliberate change stated in the PR, never a side effect of a move. Per-function JSDoc that a tool or a caller depends on is part of the API and stays.

## Writing a comment

Say why, not what. A workaround for an external bug, a non-obvious constraint, a deliberate deviation. One or two lines. Renaming or extracting is better than a comment that explains a name.

## Review checklist

- [ ] Does every new non-trivial file carry the header with the three required sections, under 20 lines?
- [ ] Did a move or refactor drop a comment without the PR saying so?
