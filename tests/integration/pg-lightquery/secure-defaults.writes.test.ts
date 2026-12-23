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

	describe('update takes no predefinedSQL', () => {
		it('throws when predefinedSQL is passed', () => {
			const update = () =>
				usersDb.update({
					allowedColumns: ['name'],
					predefinedSQL: {sqlText: 'SELECT 1'},
					options: {data: {name: 'Ann'}, where: {id: 1}},
				} as any);

			expect(update).toThrow(QueryInputError);
			expect(update).toThrow(/update does not take predefinedSQL/);
		});
	});

	describe('predefined SQL is wrapped as a subquery', () => {
		const predefined = '  SELECT id, name, email FROM users WHERE email LIKE $1 ORDER BY id;  ';
		type Row = {id: number; name: string; email: string};
		const custom = (input: Record<string, unknown>, sqlText = predefined) =>
			usersDb.selectWithCustomSchema<Row, Record<'id' | 'name' | 'email', any>>({
				predefinedSQL: {sqlText, values: ['%@example.com']},
				...input,
			} as any).query;

		it('sends predefined SQL with no filter exactly as it was given', () => {
			const query = custom({allowedColumns: ['id', 'name']});

			expect(query.sqlText).toBe(predefined);
			expect(query.values).toEqual(['%@example.com']);
			expect(custom({allowedColumns: '*', options: {where: {}}}).sqlText).toBe(predefined);
		});

		it('wraps it when a filter is added, and continues its placeholders', () => {
			const query = custom({
				allowedColumns: ['id', 'name'],
				options: {where: {'name.like': 'A%', 'id.orderBy': 'DESC', limit: 5}},
			});

			expect(query.sqlText).toBe(
				'SELECT * FROM (\nSELECT id, name, email FROM users WHERE email LIKE $1 ORDER BY id\n) AS q ' +
					'WHERE "name" LIKE $2 ORDER BY "id" DESC LIMIT 5'
			);
			expect(query.values).toEqual(['%@example.com', 'A%']);
		});

		it('returns only columnsToReturn, with or without a filter', () => {
			const withFilter = custom({
				allowedColumns: ['id', 'name'],
				options: {where: {id: 1}, columnsToReturn: ['id', 'name']},
			});
			expect(withFilter.sqlText).toMatch(/^SELECT "id", "name" FROM \(\n/);
			expect(withFilter.sqlText).toMatch(/\n\) AS q WHERE "id" = \$2$/);

			const withoutFilter = custom({allowedColumns: ['id', 'name'], options: {columnsToReturn: ['email']}});
			expect(withoutFilter.sqlText).toBe(
				'SELECT "email" FROM (\nSELECT id, name, email FROM users WHERE email LIKE $1 ORDER BY id\n) AS q'
			);
		});

		it('checks columnsToReturn before writing it into the SQL', () => {
			expect(() => custom({allowedColumns: '*', options: {columnsToReturn: ['id" FROM users; --']}})).toThrow(
				QueryInputError
			);
			expect(() =>
				custom({allowedColumns: '*', options: {schemaColumns: {id: {}, name: {}}, columnsToReturn: ['email']}})
			).toThrow('Column email is not in the provided schema');
		});

		it('keeps a trailing line comment of the predefined SQL from swallowing the filter', () => {
			const query = custom({allowedColumns: ['id'], options: {where: {id: 1}}}, 'SELECT id FROM users -- all of them');

			expect(query.sqlText).toBe('SELECT * FROM (\nSELECT id FROM users -- all of them\n) AS q WHERE "id" = $1');
		});

		it('does not change the object the caller passed', () => {
			const predefinedSQL = {sqlText: predefined, values: ['%@example.com']};
			usersDb.selectWithCustomSchema({allowedColumns: ['id'], predefinedSQL, options: {where: {id: 1}}});

			expect(predefinedSQL).toEqual({sqlText: predefined, values: ['%@example.com']});
		});

		it('wraps predefined SQL in select too, and columnsToReturn narrows it', () => {
			const query = usersDb.select({
				allowedColumns: ['id', 'name'],
				predefinedSQL: {sqlText: 'SELECT * FROM users WHERE email IS NOT NULL'},
				options: {where: {name: 'Ann'}, columnsToReturn: ['id']},
			}).query;

			expect(query.sqlText).toBe(
				'SELECT "id" FROM (\nSELECT * FROM users WHERE email IS NOT NULL\n) AS q WHERE "name" = $1'
			);

			const unfiltered = usersDb.select({
				allowedColumns: ['id', 'name'],
				predefinedSQL: {sqlText: 'SELECT * FROM users WHERE email IS NOT NULL'},
			}).query;
			expect(unfiltered.sqlText).toBe('SELECT * FROM users WHERE email IS NOT NULL');
		});

		it('has no alias option: a filter always names a result column', () => {
			const query = usersDb.select({
				allowedColumns: ['id', 'name'],
				options: {where: {name: 'Ann'}, alias: 'u'} as any,
			}).query;

			expect(query.sqlText).toBe('SELECT "id", "name" FROM users WHERE "name" = $1');
		});
	});
});
