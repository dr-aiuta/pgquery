import {setupTests} from '../pg-lightquery/test-setup';
import {DatabaseOperations} from '../../../src/core/database-operations';
import {QueryInputError} from '../../../src/utils/query-input-error';
import {usersDefinition, postsDefinition, PublicUsersTable, statusFor} from '../pg-lightquery/secure-defaults.setup';

describe('Secure defaults (0.5.0)', () => {
	setupTests();

	const usersDb = new DatabaseOperations(usersDefinition);
	const postsDb = new DatabaseOperations(postsDefinition);
	const selectSql = (where: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
		usersDb.select({allowedColumns: ['id', 'name', 'email'], options: {where: where as any, ...extra}}).query;

	describe('in sends one array parameter', () => {
		it('binds an array as one parameter', () => {
			const query = selectSql({'id.in': [1, 2, 3], name: 'Ann'});

			expect(query.sqlText).toBe('SELECT "id", "name", "email" FROM users WHERE "id" = ANY($1) AND "name" = $2');
			expect(query.values).toEqual([[1, 2, 3], 'Ann']);
		});

		it('splits a comma-separated string', () => {
			expect(selectSql({'name.in': 'Ann,Bob'}).values).toEqual([['Ann', 'Bob']]);
		});

		it('sends an empty list as an empty array, which matches no row', () => {
			expect(selectSql({'id.in': []}).sqlText).toBe('SELECT "id", "name", "email" FROM users WHERE "id" = ANY($1)');
			expect(selectSql({'id.in': []}).values).toEqual([[]]);
			expect(selectSql({'id.in': ''}).values).toEqual([[]]);
		});

		it('throws above 10,000 values', () => {
			const atTheCap = Array.from({length: 10000}, (_, index) => index);
			expect(selectSql({'id.in': atTheCap}).values[0]).toHaveLength(10000);

			expect(() => selectSql({'id.in': [...atTheCap, 10000]})).toThrow(QueryInputError);
			expect(() => selectSql({'id.in': [...atTheCap, 10000]})).toThrow(/Too many values for id.in: 10001/);
			expect(() => selectSql({'id.in': atTheCap.concat(atTheCap).join(',')})).toThrow(/Too many values/);
		});

		it('throws for a value that is neither an array nor a string', () => {
			for (const value of [5, null, undefined, {a: 1}, true]) {
				expect(() => selectSql({'id.in': value})).toThrow(/Invalid value for id.in/);
			}
		});
	});

	describe('maxLimit', () => {
		const cappedDb = new DatabaseOperations({...usersDefinition, maxLimit: 100});

		it('throws for a limit above the maximum of the table', () => {
			const select = (limit: unknown) =>
				cappedDb.select({allowedColumns: ['id'], options: {where: {limit} as any}}).query.sqlText;

			expect(select(100)).toBe('SELECT "id" FROM users LIMIT 100');
			expect(select('100')).toBe('SELECT "id" FROM users LIMIT 100');
			expect(() => select(101)).toThrow(QueryInputError);
			expect(() => select('101')).toThrow('Invalid limit value: 101. The maximum for this table is 100.');
		});

		it('applies to selectWithCustomSchema', () => {
			const custom = (limit: number) =>
				cappedDb.selectWithCustomSchema({
					allowedColumns: ['id'],
					predefinedSQL: {sqlText: 'SELECT id FROM users'},
					options: {where: {limit} as any},
				}).query.sqlText;

			expect(custom(100)).toBe('SELECT * FROM (\nSELECT id FROM users\n) AS q LIMIT 100');
			expect(() => custom(101)).toThrow(/The maximum for this table is 100/);
		});

		it('leaves a table without maxLimit unchanged', () => {
			expect(selectSql({limit: 1000000}).sqlText).toBe('SELECT "id", "name", "email" FROM users LIMIT 1000000');
		});

		it('rejects a maxLimit that is not a non-negative integer when the table is defined', () => {
			for (const maxLimit of [-1, 1.5, '100' as any, NaN]) {
				expect(() => new DatabaseOperations({...usersDefinition, maxLimit})).toThrow(/Invalid maxLimit for table users/);
			}
		});
	});

	describe('passing request input', () => {
		const publicUsers = new PublicUsersTable();

		it('filters on listed columns, ignores the rest and pages', () => {
			const query = publicUsers.listUsers({
				'name.like': 'A%',
				'id.orderBy': 'asc',
				limit: '20',
				offset: '40',
				utm_source: 'newsletter',
				lastChangedBy: 'SERVER',
			}).query;

			expect(query.sqlText).toBe(
				'SELECT "id", "name" FROM users WHERE "name" LIKE $1 ORDER BY "id" ASC LIMIT 20 OFFSET 40'
			);
			expect(query.values).toEqual(['A%']);
		});

		it('adds its default limit when the request names none, so no request reads every row', () => {
			const query = publicUsers.listUsers({name: 'Ann'}).query;

			// The two spaces are where an ORDER BY would stand.
			expect(query.sqlText).toBe('SELECT "id", "name" FROM users WHERE "name" = $1  LIMIT 50');
		});

		it('maps every rejected request to 400 through QueryInputError', () => {
			expect(statusFor(() => publicUsers.listUsers({name: 'Ann'}))).toBe(200);
			expect(statusFor(() => publicUsers.listUsers({limit: '101'}))).toBe(400);
			expect(statusFor(() => publicUsers.listUsers({limit: 'all'}))).toBe(400);
			expect(statusFor(() => publicUsers.listUsers({'name.regex': '.*'}))).toBe(400);
			expect(statusFor(() => publicUsers.listUsers({'id.orderBy': 'sideways'}))).toBe(400);
			expect(statusFor(() => publicUsers.listUsers({'email.null': 'maybe'}))).toBe(400);
		});
	});
});
