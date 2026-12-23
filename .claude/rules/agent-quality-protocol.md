# Agent quality protocol

Mandatory for any agent or session that edits code, commits or pushes in this repository. It exists because an agent can write a commit message that describes changes the diff does not hold.

## The six gates, in order

1. **Pre-flight sync.** Before the first edit, run `git fetch origin main` and confirm the branch starts from the commit you expect. A merge conflict stops the work. Report it. Never resolve it blindly.
2. **Manifest.** Before editing, list every discrete change, one line each, with its file. Nothing outside the list is committed. Nothing in it is skipped without a stated reason. For a bug fix, the first item is the test that fails on the bug.
3. **Diff audit.** Before committing, read `git diff --stat` and `git diff`. Mark each manifest item as in the diff or not in the diff. One missing item means no commit until it is fixed or reported.
4. **Honest commit message.** The message describes only what the diff proves. "Add X" needs X in added lines. "Fix Y" needs lines about Y changed. "Remove Z" needs Z in deleted lines.
5. **Checks.** Run every check of `.github/workflows/ci.yml` before the push. Report which ran, and say separately whether the live suites ran. The pre-push hook runs the checks again and refuses the push when one fails. A refusal is reported as a failing check. It is never worked around.
6. **Cross-check.** When several agents touch the same file, the parent reads the combined diff and at least one code excerpt per reported change. "Implemented" needs the call path that reaches the code.

## When the protocol does not apply

Read-only research, search and analysis. Work that touches neither files nor git.

## Review checklist

- [ ] Does a commit message claim anything the diff does not show?
- [ ] Did the checks run, and does the pull request name them?
- [ ] For work by several agents, were overlapping files reconciled before the report?
