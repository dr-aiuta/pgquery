import {readFileSync} from 'fs';
import {join} from 'path';

// The hook is plain CommonJS with no types, so that Claude Code can run it with node alone.
const hook = require('../../.claude/hooks/pre-push-gate.cjs');

describe('pre-push-gate hook', () => {
	describe('isGuarded', () => {
		it.each([
			'git push',
			'git push -u origin my-branch',
			'git -C ../other-checkout push',
			'git --no-pager push origin my-branch',
			'npm test && git push',
			'gh pr create --title "x" --body-file body.md',
			'gh pr ready 12',
		])('guards %s', (command) => {
			expect(hook.isGuarded(command)).toBe(true);
		});

		it.each(['git status', 'git stash push -m wip', 'git commit -m "Describe the push hook"', 'gh pr view 12', ''])(
			'lets %s through',
			(command) => {
				expect(hook.isGuarded(command)).toBe(false);
			}
		);

		it('lets a call with no command through', () => {
			expect(hook.isGuarded(undefined)).toBe(false);
		});
	});

	describe('repoDirFor', () => {
		it('follows git -C to the checkout the command names', () => {
			expect(hook.repoDirFor('git -C worktrees/a push', '/repo')).toBe('/repo/worktrees/a');
		});

		it('follows a leading cd, with or without quotes', () => {
			expect(hook.repoDirFor('cd "/elsewhere/b" && gh pr create', '/repo')).toBe('/elsewhere/b');
			expect(hook.repoDirFor('cd worktrees/c; git push', '/repo')).toBe('/repo/worktrees/c');
		});

		it('falls back to the working directory', () => {
			expect(hook.repoDirFor('git push', '/repo')).toBe('/repo');
		});
	});

	describe('ciCommands', () => {
		const workflow = [
			'jobs:',
			'  test:',
			'    steps:',
			'      - uses: actions/checkout@v4',
			'      - run: npm ci',
			'      - run: npx tsc --noEmit # the type check',
			'      - name: Check a folder',
			'        run: |',
			'          if grep -rn "forbidden" src/sql; then',
			'            exit 1',
			'          fi',
			'',
			'      # The live suites are skipped when this variable is unset.',
			'      - run: npm test',
			'        env:',
			'          SOME_URL: postgres://localhost/postgres',
			'      - run: echo ${{ github.sha }}',
		].join('\n');

		it('returns every run step in order, without the dependency install', () => {
			expect(hook.ciCommands(workflow)).toEqual([
				'npx tsc --noEmit',
				'if grep -rn "forbidden" src/sql; then\n  exit 1\nfi',
				'npm test',
			]);
		});

		it('skips a step that holds a GitHub expression', () => {
			expect(hook.ciCommands(workflow).join('\n')).not.toContain('github.sha');
		});

		it('joins a folded block into one line', () => {
			expect(hook.ciCommands('      - run: >-\n          npm test\n          --runInBand\n')).toEqual([
				'npm test --runInBand',
			]);
		});

		it('returns nothing for a file with no run step', () => {
			expect(hook.ciCommands('jobs:\n  test:\n    steps:\n      - uses: actions/checkout@v4\n')).toEqual([]);
			expect(hook.ciCommands('')).toEqual([]);
		});

		it('finds the checks of this repository, so the hook never runs an empty gate', () => {
			const commands = hook.ciCommands(readFileSync(join(__dirname, '../../.github/workflows/ci.yml'), 'utf8'));
			expect(commands).toContain('npm test');
			expect(commands).not.toContain('npm ci');
		});
	});

	describe('classifyChanges', () => {
		it('counts src as code and tests as tests, and nothing else', () => {
			const files = ['src/core/table-base.ts', 'tests/unit/a.test.ts', 'README.md', '.claude/hooks/x.cjs', ''];
			expect(hook.classifyChanges(files)).toEqual({code: ['src/core/table-base.ts'], tests: ['tests/unit/a.test.ts']});
		});
	});

	describe('hasNoTestTrailer', () => {
		it('accepts a trailer that gives a reason', () => {
			expect(hook.hasNoTestTrailer('Rename a local variable\n\nNo-test: rename only, no behavior change\n')).toBe(true);
		});

		it('rejects a trailer with no reason, and a body with no trailer', () => {
			expect(hook.hasNoTestTrailer('Rename a local variable\n\nNo-test:\n')).toBe(false);
			expect(hook.hasNoTestTrailer('Rename a local variable\n')).toBe(false);
		});
	});

	describe('scanAddedLines', () => {
		const diff = (file: string, ...lines: string[]) =>
			[`diff --git a/${file} b/${file}`, `--- a/${file}`, `+++ b/${file}`, '@@ -1,2 +1,3 @@', ...lines].join('\n');

		// Built from parts, so that this file holds no focused test for the hook to find in its own diff.
		const focused = `\t${['it', 'only'].join('.')}('runs alone', () => {});`;

		it('reports a focused test and a debugger statement in added lines', () => {
			expect(hook.scanAddedLines(diff('tests/unit/a.test.ts', `+${focused}`))).toEqual([
				'tests/unit/a.test.ts: a focused test (.only)',
			]);
			expect(hook.scanAddedLines(diff('src/core/table-base.ts', '+\tdebugger;'))).toEqual([
				'src/core/table-base.ts: debugger',
			]);
		});

		it('reports one finding per file, however many lines hold it', () => {
			expect(hook.scanAddedLines(diff('tests/unit/a.test.ts', `+${focused}`, `+${focused}`))).toHaveLength(1);
		});

		it('leaves a focused test outside tests/ alone, and text that only mentions the word', () => {
			expect(hook.scanAddedLines(diff('README.md', `+${focused}`))).toEqual([]);
			expect(hook.scanAddedLines(diff('tests/unit/a.test.ts', '+\t// runs only when a database is set'))).toEqual([]);
		});

		it('ignores removed and unchanged lines', () => {
			expect(hook.scanAddedLines(diff('tests/unit/a.test.ts', `-${focused}`, ' debugger;'))).toEqual([]);
		});
	});

	describe('main', () => {
		it('allows a command that is not guarded, without touching git', () => {
			expect(hook.main({tool_name: 'Bash', tool_input: {command: 'npm test'}})).toEqual({block: false, reasons: []});
		});

		it('allows a tool that is not Bash', () => {
			expect(hook.main({tool_name: 'Read', tool_input: {file_path: 'git push'}})).toEqual({block: false, reasons: []});
		});
	});
});
