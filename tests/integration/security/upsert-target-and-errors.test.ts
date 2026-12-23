import {setupTests, dbpg, usersTable} from '../pg-lightquery/test-setup';
import {DatabaseOperations} from '../../../src/core/database-operations';
import {QueryInputError} from '../../../src/utils/query-input-error';
import {usersDefinition, postsDefinition} from '../pg-lightquery/secure-defaults.setup';

describe('Secure defaults (0.5.0)', () => {
	setupTests();

	const usersDb = new DatabaseOperations(usersDefinition);
	const postsDb = new DatabaseOperations(postsDefinition);
	const selectSql = (where: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
		usersDb.select({allowedColumns: ['id', 'name', 'email'], options: {where: where as any, ...extra}}).query;

	describe('conflict target for upserts', () => {
		const upsert = (data: Record<string, unknown>, onConflict: any) =>
			usersDb.insert({allowedColumns: ['id', 'name', 'email'], options: {data: data as any, onConflict, returnField: 'id'}})
				.query.sqlText;

		it('targets the named unique column and never rewrites it or the primary key', () => {
			expect(upsert({id: 5, name: 'Ann', email: 'ann@example.com'}, {target: ['email']})).toBe(
				'INSERT INTO users ("id", "name", "email", "lastChangedBy")\n' +
					'VALUES ($1, $2, $3, $4) ON CONFLICT ("email") DO UPDATE SET "name" = EXCLUDED."name"\n' +
					'RETURNING "id";'
			);
		});

		it('does nothing on conflict when only target and key columns are sent', () => {
			expect(upsert({email: 'ann@example.com'}, {target: ['email']})).toContain('ON CONFLICT ("email") DO NOTHING');
		});

		it('quotes each column of a composite target', () => {
			expect(upsert({name: 'Ann', email: 'ann@example.com'}, {target: ['name', 'email']})).toContain(
				'ON CONFLICT ("name", "email") DO NOTHING'
			);
		});

		it('keeps true as the primary key', () => {
			expect(upsert({id: 5, name: 'Ann'}, true)).toContain('ON CONFLICT ("id") DO UPDATE SET "name" = EXCLUDED."name"');
			expect(upsert({id: 5, name: 'Ann'}, false)).not.toContain('ON CONFLICT');
		});

		it('validates the target against the table definition', () => {
			expect(() => upsert({name: 'Ann'}, {target: ['nickname']})).toThrow('Invalid onConflict target: nickname');
			expect(() => upsert({name: 'Ann'}, {target: ['email") DO NOTHING; --']})).toThrow(QueryInputError);
			expect(() => upsert({name: 'Ann'}, {target: []})).toThrow(/target must be a non-empty array/);
			expect(() => upsert({name: 'Ann'}, {})).toThrow(/target must be a non-empty array/);
			expect(() => upsert({name: 'Ann'}, {target: ['email', 'email']})).toThrow(QueryInputError);
		});
	});

	describe('QueryInputError', () => {
		const failures: [string, () => unknown][] = [
			['an unknown key', () => selectSql({nmae: 1})],
			['an unknown operator', () => selectSql({'name.gte': 1})],
			['a bad limit', () => selectSql({limit: -1})],
			['a bad offset', () => selectSql({offset: 'x'})],
			['a bad orderBy', () => selectSql({'name.orderBy': 'UP'})],
			['a bad .null', () => selectSql({'name.null': 'maybe'})],
			['a bad .in', () => selectSql({'id.in': 5})],
			[
				'a bad returnField',
				() => usersDb.insert({allowedColumns: ['name'], options: {data: {name: 'Ann'}, returnField: 'nope' as any}}),
			],
			['missing allowedColumns', () => usersDb.select({} as any)],
			['a column outside the schema in allowedColumns', () => usersDb.select({allowedColumns: ['nope' as any]})],
			['a duplicate in allowedColumns', () => usersDb.select({allowedColumns: ['id', 'id']})],
			[
				'an update without where',
				() => usersDb.update({allowedColumns: ['name'], options: {data: {name: 'Ann'}, where: {}}}),
			],
			[
				'an update with no column to write',
				() => usersDb.update({allowedColumns: ['name'], options: {data: {}, where: {id: 1}} as any}) && postsDb.update({allowedColumns: ['title'], options: {data: {}, where: {id: 1}}}),
			],
		];

		it.each(failures)('is thrown for %s', (_what, run) => {
			let thrown: unknown;
			try {
				run();
			} catch (error) {
				thrown = error;
			}
			expect(thrown).toBeInstanceOf(QueryInputError);
			expect(thrown).toBeInstanceOf(Error);
			expect((thrown as Error).name).toBe('QueryInputError');
		});

		it('never wraps an error from PostgreSQL', async () => {
			const pgError = Object.assign(new Error('duplicate key value violates unique constraint'), {code: '23505'});
			(dbpg.query as jest.Mock).mockRejectedValue(pgError);

			const insert = usersTable.insertUser(['name'], {data: {name: 'Ann'}}).execute();

			await expect(insert).rejects.toBe(pgError);
			await expect(insert).rejects.not.toBeInstanceOf(QueryInputError);
		});
	});
});
