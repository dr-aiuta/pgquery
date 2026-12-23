/**
 * Purpose:
 * PreToolUse hook for Claude Code's Bash tool. Refuses `git push`, `gh pr create` and `gh pr ready`
 * while a check of the CI workflow fails locally, a blocker sits in the branch's diff, or a
 * `No-test:` trailer is owed. Claude Code runs it, so no prompt can skip it.
 *
 * Responsibilities:
 * - Read the tool call from stdin and let every command that is not guarded through untouched.
 * - Judge the checkout the command names (`git -C`, a leading `cd`), else the working directory,
 *   so a session is held to the same rule in every worktree it pushes from.
 * - Run the `run:` steps of `.github/workflows/ci.yml`, minus dependency installs. That file is the
 *   only list of checks, so the hook reads it and keeps no copy.
 * - Compare the branch with the default branch: files under `src/`, files under `tests/`, trailers.
 * - Exit 2 with the reasons on stderr to block. Exit 0 to allow.
 *
 * Boundaries:
 * - Never writes, never pushes, never installs. No dependency. Node 18 or newer.
 * - Reads `run:` steps only: one-line steps and `|` or `>` blocks. A step that holds a `${{ }}`
 *   expression is skipped, because only GitHub can evaluate it.
 * - Refuses every push made from the default branch, a tag push included. Publishing stays in the
 *   maintainer's hands.
 * - Wired by `.claude/settings.json`.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

// `git push` with any global options before the verb (`-C <path>`, `--no-pager`, `-c k=v`), and PR creation.
const GUARDED =
	/(^|[\s;&|(])(git(?:\s+-[\w-]+(?:\s+(?:"[^"]*"|'[^']*'|[^-\s]\S*))?)*\s+push\b|gh\s+pr\s+(create|ready)\b)/;
const CI_WORKFLOW = path.join('.github', 'workflows', 'ci.yml');
const INSTALL = /^npm (ci|install|i)\b/;
const NO_TEST_TRAILER = /^No-test:[ \t]*\S/m;
// A focused test: `it.only(`, `describe.only(`, `test.only.each(`. Jest then skips every other test of the file.
const FOCUSED_TEST = /\b(describe|it|test)\.only\b/;
const CHECK_TIMEOUT_MS = 9 * 60 * 1000;

/** True when the shell command pushes, or opens or readies a pull request. */
function isGuarded(command) {
	return typeof command === 'string' && GUARDED.test(command);
}

/**
 * The directory a guarded command acts on. A session works in a worktree through `git -C <path> push`
 * or `cd <path> && gh pr create`, while the hook's own working directory may be another checkout.
 * Relative paths resolve against `cwd`.
 */
function repoDirFor(command, cwd) {
	const text = typeof command === 'string' ? command : '';
	const quoted = '("([^"]+)"|\'([^\']+)\'|(\\S+))';
	const dashC = text.match(new RegExp(`\\bgit\\s+(?:-[^C\\s]\\S*\\s+)*-C\\s+${quoted}`));
	if (dashC) return path.resolve(cwd, dashC[2] || dashC[3] || dashC[4]);
	const cd = text.match(new RegExp(`^\\s*cd\\s+${quoted}\\s*(&&|;)`));
	if (cd) return path.resolve(cwd, cd[2] || cd[3] || cd[4]);
	return cwd;
}

function indentOf(line) {
	return line.length - line.trimStart().length;
}

/**
 * The checks of a workflow file: every `run:` step, in order, with dependency installs dropped.
 * This is a line reader for the shapes the CI workflow uses, not a YAML parser.
 */
function ciCommands(yamlText) {
	const lines = (yamlText || '').split('\n');
	const commands = [];
	for (let i = 0; i < lines.length; i++) {
		const step = lines[i].match(/^(\s*(?:-\s+)?)run:\s*(.*)$/);
		if (!step) continue;
		const keyIndent = step[1].length;
		let command = step[2].trim();
		const block = command.match(/^([|>])[+-]?$/);
		if (block) {
			const body = [];
			while (i + 1 < lines.length && (!lines[i + 1].trim() || indentOf(lines[i + 1]) > keyIndent)) {
				body.push(lines[++i]);
			}
			const indent = Math.min(...body.filter((line) => line.trim()).map(indentOf));
			command = body
				.map((line) => line.slice(indent))
				.join(block[1] === '|' ? '\n' : ' ')
				.trim();
		} else {
			command = command.replace(/\s+#.*$/, '').replace(/^(['"])(.*)\1$/, '$2');
		}
		if (!command || INSTALL.test(command) || command.includes('${{')) continue;
		commands.push(command);
	}
	return commands;
}

/** Splits changed paths into library code (`src/`) and tests (`tests/`). Docs and tooling count as neither. */
function classifyChanges(files) {
	const code = [];
	const tests = [];
	for (const file of files) {
		if (!file) continue;
		if (file.startsWith('tests/')) tests.push(file);
		else if (file.startsWith('src/')) code.push(file);
	}
	return {code, tests};
}

/** True when at least one commit body on the branch carries a `No-test: <reason>` trailer. */
function hasNoTestTrailer(commitBodies) {
	return NO_TEST_TRAILER.test(commitBodies || '');
}

/** Blockers in the added lines of a unified diff, one per file and kind. */
function scanAddedLines(diffText) {
	const findings = new Set();
	let file = '';
	for (const raw of (diffText || '').split('\n')) {
		if (raw.startsWith('+++ ')) {
			file = raw.replace(/^\+\+\+ (b\/)?/, '');
			continue;
		}
		if (!raw.startsWith('+')) continue;
		const line = raw.slice(1);
		if (FOCUSED_TEST.test(line) && file.startsWith('tests/')) findings.add(`${file}: a focused test (.only)`);
		if (/^\s*debugger\b/.test(line)) findings.add(`${file}: debugger`);
	}
	return [...findings];
}

function git(root, ...args) {
	if (!fs.existsSync(root)) return null;
	const res = spawnSync('git', args, {cwd: root, encoding: 'utf8'});
	return res.status === 0 ? res.stdout.trim() : null;
}

function defaultBranch(root) {
	const head = git(root, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD');
	if (head) return head.replace(/^origin\//, '');
	for (const name of ['main', 'master']) {
		if (git(root, 'rev-parse', '--verify', '--quiet', `refs/remotes/origin/${name}`) !== null) return name;
	}
	return null;
}

function tail(text, lines = 25) {
	return (text || '').trim().split('\n').slice(-lines).join('\n');
}

/** The reasons the CI checks give against a push, after running each one in `root`. */
function runChecks(root) {
	const workflow = path.join(root, CI_WORKFLOW);
	const commands = fs.existsSync(workflow) ? ciCommands(fs.readFileSync(workflow, 'utf8')) : [];
	if (!commands.length) return [`no check found in ${CI_WORKFLOW}: the hook cannot tell whether the branch passes`];
	if (!fs.existsSync(path.join(root, 'node_modules'))) {
		return [`dependencies are not installed in ${root}: run npm ci there first, the hook never installs`];
	}
	const reasons = [];
	// npm_config_yes=false makes npx refuse to install a package that node_modules does not hold.
	const env = {...process.env, npm_config_yes: 'false'};
	for (const command of commands) {
		const res = spawnSync('sh', ['-c', command], {
			cwd: root,
			env,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe'],
			timeout: CHECK_TIMEOUT_MS,
		});
		if (res.status !== 0) reasons.push(`check failed: ${command}\n${tail(`${res.stdout}\n${res.stderr}`)}`);
	}
	return reasons;
}

/** Decides for one tool call. */
function main(input) {
	const command = input.tool_input && input.tool_input.command;
	if (input.tool_name !== 'Bash' || !isGuarded(command)) return {block: false, reasons: []};

	const start = repoDirFor(command, process.cwd());
	const root = git(start, 'rev-parse', '--show-toplevel') || start;
	const branch = git(root, 'branch', '--show-current');
	const base = defaultBranch(root);
	if (branch && base && branch === base) {
		return {block: true, reasons: [`on the default branch ${base}: nothing is pushed from it, branch first`]};
	}

	const reasons = runChecks(root);
	const mergeBase = base ? git(root, 'merge-base', `origin/${base}`, 'HEAD') : null;
	if (mergeBase) {
		const range = `${mergeBase}..HEAD`;
		const {code, tests} = classifyChanges((git(root, 'diff', '--name-only', range) || '').split('\n'));
		if (code.length && !tests.length && !hasNoTestTrailer(git(root, 'log', '--format=%B', range))) {
			reasons.push(
				`src/ changed with no test: ${code.slice(0, 5).join(', ')}${code.length > 5 ? ', ...' : ''}\n` +
					'add the test (.claude/rules/tests.md) or, when none is required, a "No-test: <reason>" trailer on the commit'
			);
		}
		for (const finding of scanAddedLines(git(root, 'diff', range))) reasons.push(`blocker: ${finding}`);
	}
	return {block: reasons.length > 0, reasons};
}

module.exports = {isGuarded, repoDirFor, ciCommands, classifyChanges, hasNoTestTrailer, scanAddedLines, main};

if (require.main === module) {
	let input = {};
	try {
		input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
	} catch {
		input = {};
	}
	const result = main(input);
	if (result.block) {
		process.stderr.write(`pre-push-gate: refused\n\n${result.reasons.join('\n\n')}\n`);
		process.exit(2);
	}
	process.exit(0);
}
