# File size

A file holds one concern, and is short enough to read whole.

## The cap

- **At most 200 lines.** It holds for every file a person writes: source, tests, test helpers, Markdown, scripts and configuration.
- **A change that would take a file past 200 lines splits it in the same change.** What leaves is one concern, in a file named for it, beside the file it left.
- **A file already over the cap is split before anything is added to it.** The change that adds to it splits it first.
- **Not a sweep.** A file over the cap that no change adds to stays as it is. An edit that adds no line to it, such as a pointer to a file that moved or a wiring line that replaces another, does not have to split it.

## How a file is split

- **Source.** A responsibility its header lists moves to a file of its own. The file that stays keeps what callers import, so that no caller changes.
- **Tests.** Cases move by `describe` into files in the same folder under `tests/`, named `<file>.<topic>.test.ts` when one suite needs several. The doubles and fixtures they share move to a setup file in that folder, and table definitions to `tests/tables/`, per `tests.md`.
- **Docs.** One page per concern, under `docs/`. The page that keeps the old name says where each part went, so that an old link still leads somewhere.
- **A split moves lines and changes none.** Beyond imports, exports and the names of files, the code is the same and every comment travels with it. The tests pass before and after under the same names. A split is a commit of its own, apart from any change of behavior, so that a reviewer reads it as a move.
- **Every pointer follows.** A header, a doc or a rule file that names the old path names the new one in the same change.

## When more than 200 lines is allowed

Only where a split is not possible, or would make the file wrong. Each case is named in the PR, under `## Not in this PR`, with its reason. "It is cohesive" is not a reason.

- A binary file, and a file a tool writes: a lockfile, a snapshot, a generated file, an export.
- A file whose format is one document by contract: a vendored file, a migration that must run as one unit.

## Review checklist

- [ ] Does the diff add a file over 200 lines, or grow one past it, with no exception named in the PR?
- [ ] Did a file already over the cap grow before it was split?
- [ ] Does a split change behavior, drop a comment, or leave a pointer to the old path?
- [ ] Do the tests pass under the same names as before the split, and does the PR say so?
