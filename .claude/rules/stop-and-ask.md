# Stop and ask

Decisions an agent does not take alone in this repository. Reaching one means: do everything that does not depend on it, then state the choice and the options, and wait.

## Ask first

- **The public API.** Anything `src/index.ts` exports: names, signatures, option keys, return shapes and the errors a caller can catch. Also `main`, `types` and `files` in `package.json`. A change that breaks an existing valid call is the maintainer's decision.
- **Default behavior.** A change that makes an existing valid call produce different SQL or a different result, even when no signature changes.
- **Runtime dependencies.** Adding, removing or replacing an entry of `dependencies` in `package.json`. Every project that installs the package receives it.
- **Releases.** The `version` in `package.json`, a `v*` tag, and anything that runs `.github/workflows/publish.yml`. A pushed tag publishes to npm, and a published version cannot be replaced.
- **The workflows.** `publish.yml` holds the right to publish. A change to it, or to the permissions of any workflow, is asked first.
- **Security reports.** A vulnerability in a released version goes to a private security advisory, as `CLAUDE.md` says. It is never described in a public issue, pull request or commit before the fix is out.

## Never without the maintainer saying so in the same request

These cannot be undone. Prepare the step, say exactly what it would do, and leave the action to the maintainer.

- Rewriting git history, including any force push. On a public repository a replaced commit can still be read by its id, so a rewrite does not unpublish it.
- Deleting a tag, or a branch that has unmerged work.
- Removing a worktree that has uncommitted changes. Worktrees under `.claude/worktrees/` that the session did not create are left alone.
- `npm unpublish`, `npm deprecate`, or deleting a GitHub release.
- Deleting or rotating a key, a token or a secret.

## Proceed without asking

- A change inside `src/` that keeps the exports and the behavior of existing valid calls.
- Tests, docs, comments, and formatting of files the change already touches.
- A `devDependencies` bump that the lockfile and the checks accept, stated in the pull request.
- Reading any file.

When a task sits between the lists, ask.

## Review checklist

- [ ] Does the diff change an export, a default, a runtime dependency, the version or a workflow? Then the pull request says who approved it.
- [ ] Does the change perform an action from the "never" list, instead of preparing it?
