import {setupTests, usersTable} from './test-setup';
import {DatabaseOperations} from '../../../src/core/database-operations';
import {QueryInputError} from '../../../src/utils/query-input-error';
import {usersDefinition, postsDefinition} from './secure-defaults.setup';

describe('Secure defaults (0.5.0)', () => {
	setupTests();

	const usersDb = new DatabaseOperations(usersDefinition);
	const postsDb = new DatabaseOperations(postsDefinition);
	const selectSql = (where: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
		usersDb.select({allowedColumns: ['id', 'name', 'email'], options: {where: where as any, ...extra}}).query;

	describe('null writes NULL', () => {
		it('writes NULL for a null value in an update and skips undefined', () => {
			const cleared = usersTable.updateUser(['name', 'email'], {data: {email: null as any}, where: {id: 1}});
			expect(cleared.query.sqlText).toBe('UPDATE users\nSET "email" = $1, "lastChangedBy" = $2\nWHERE "id" = $3;');
			expect(cleared.query.values).toEqual([null, 'SERVER', 1]);

			const skipped = usersTable.updateUser(['name', 'email'], {
				data: {name: 'Ann', email: undefined},
				where: {id: 1},
			});
			expect(skipped.query.sqlText).toBe('UPDATE users\nSET "name" = $1, "lastChangedBy" = $2\nWHERE "id" = $3;');
			expect(skipped.query.values).toEqual(['Ann', 'SERVER', 1]);
		});

		it('writes NULL for a null value in an insert and skips undefined', () => {
			const insert = usersTable.insertUser(['name', 'email', 'createdAt'], {
				data: {name: 'Ann', email: null as any, createdAt: undefined},
			});

			expect(insert.query.sqlText).toBe('INSERT INTO users ("name", "email", "lastChangedBy")\nVALUES ($1, $2, $3)\n;');
			expect(insert.query.values).toEqual(['Ann', null, 'SERVER']);
		});

		it('overwrites with NULL on conflict', () => {
			const upsert = usersTable.insertUser(['id', 'name', 'email'], {
				data: {id: 1, name: 'Ann', email: null as any},
				onConflict: true,
			});

			expect(upsert.query.sqlText).toContain(
				'ON CONFLICT ("id") DO UPDATE SET "name" = EXCLUDED."name", "email" = EXCLUDED."email"'
			);
			expect(upsert.query.values).toEqual([1, 'Ann', null, 'SERVER']);
		});

		it('still drops a key outside allowedColumns, null or not', () => {
			const update = usersTable.updateUser(['name'], {
				data: {name: 'Ann', email: null as any, unknownKey: null} as any,
				where: {id: 1},
			});
			expect(update.query.sqlText).toBe('UPDATE users\nSET "name" = $1, "lastChangedBy" = $2\nWHERE "id" = $3;');
		});
	});
});
