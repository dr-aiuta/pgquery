import {setupTests, usersTable} from '../pg-lightquery/test-setup';
import {DatabaseOperations} from '../../../src/core/database-operations';
import {QueryInputError} from '../../../src/utils/query-input-error';
import {usersDefinition} from '../pg-lightquery/secure-defaults.setup';

describe('Security - SQL Injection Prevention', () => {
	setupTests();

	// GHSA-m2wx-4cwh-cgw5: values and keys that used to be interpolated into the SQL text
	describe('GHSA-m2wx-4cwh-cgw5 regression', () => {
		describe('limit value', () => {
			it('rejects a limit that is not a non-negative integer', () => {
				const payloads = [
					'1; DELETE FROM users',
					'(SELECT pg_sleep(5))',
					'10 OFFSET 1',
					'-1',
					'1.5',
					'',
					null,
					true,
					{},
				];
				for (const limit of payloads) {
					expect(() => usersTable.selectUsers(['id', 'name'], {where: {limit} as any})).toThrow(/Invalid limit value/);
				}
			});

			it('accepts an integer limit given as a number or a numeric string', () => {
				const fromNumber = usersTable.selectUsers(['id', 'name'], {where: {limit: 10} as any});
				expect(fromNumber.query.sqlText).toMatch(/LIMIT 10$/);
				expect(fromNumber.query.values).toEqual([]);

				const fromString = usersTable.selectUsers(['id', 'name'], {where: {id: 1, limit: '25'} as any});
				expect(fromString.query.sqlText).toMatch(/WHERE "id" = \$1\s+LIMIT 25$/);
				expect(fromString.query.values).toEqual([1]);
			});
		});

		describe('orderBy direction', () => {
			it('rejects a direction outside ASC and DESC', () => {
				const payloads = ['ASC; DROP TABLE users', 'ASC, (SELECT pg_sleep(5))', 'ASCENDING', '', undefined, null, 1];
				for (const direction of payloads) {
					expect(() => usersTable.selectUsers(['id', 'name'], {where: {'name.orderBy': direction}})).toThrow(
						/Invalid orderBy direction/
					);
				}
			});

			it('accepts ASC and DESC in any case and normalizes them', () => {
				const asc = usersTable.selectUsers(['id', 'name'], {where: {'name.orderBy': 'asc'}});
				expect(asc.query.sqlText).toMatch(/ORDER BY "name" ASC$/);

				const desc = usersTable.selectUsers(['id', 'name'], {where: {'name.orderBy': 'DESC'}});
				expect(desc.query.sqlText).toMatch(/ORDER BY "name" DESC$/);
			});
		});

		describe('sort key column names', () => {
			const injectedSortKey = 'id" ASC; DROP TABLE users; --.orderBy';

			it('rejects a sort key outside allowedColumns, a real column or not', () => {
				const sortBy = (key: string, list: any) => () => usersTable.selectUsers(list, {where: {[key]: 'ASC'} as any});

				expect(sortBy('email.orderBy', ['id', 'name'])).toThrow('Unknown column in query parameters: email');
				expect(sortBy(injectedSortKey, ['id', 'name'])).toThrow(QueryInputError);
				expect(sortBy(injectedSortKey, '*')).toThrow(QueryInputError);
			});

			it('drops such a sort key with ignoreUnknownKeys, so nothing is sorted', () => {
				const select = usersTable.selectUsers(['id', 'name'], {
					where: {[injectedSortKey]: 'ASC', 'email.orderBy': 'ASC'} as any,
					ignoreUnknownKeys: true,
				});

				expect(select.query.sqlText).not.toContain('ORDER BY');
				expect(select.query.sqlText).not.toContain('DROP TABLE');
			});
		});

		describe('WHERE column names under the "*" wildcard', () => {
			const injectedKey = 'id" = $1 OR true OR "id';

			it('rejects a column name outside the table schema in select', () => {
				// select() expands '*' to the table schema before validation, so the key is unknown.
				expect(() => usersTable.selectUsers('*', {where: {[injectedKey]: 1} as any})).toThrow(QueryInputError);
				expect(() => usersTable.selectUsers('*', {where: {[injectedKey]: 1} as any})).toThrow(
					/Unknown column in query parameters/
				);
			});

			it('drops a column name outside the table schema in select with ignoreUnknownKeys', () => {
				const select = usersTable.selectUsers('*', {where: {[injectedKey]: 1} as any, ignoreUnknownKeys: true});
				expect(select.query.sqlText).not.toContain('OR true');
				expect(select.query.sqlText).not.toContain('WHERE');
				expect(select.query.values).toEqual([]);
			});

			it('rejects a column name that is not a plain identifier in selectWithCustomSchema', () => {
				expect(() => usersTable.selectUserDetails('*', {where: {[injectedKey]: 1} as any})).toThrow(
					/Invalid column name in query parameters/
				);
			});

			it('drops that name in selectWithCustomSchema with ignoreUnknownKeys, and keeps the known key', () => {
				// Without schemaColumns, '*' stays a bare wildcard here, and only a plain identifier passes.
				const select = new DatabaseOperations(usersDefinition).selectWithCustomSchema({
					allowedColumns: '*',
					predefinedSQL: {sqlText: 'SELECT id FROM users'},
					options: {where: {[injectedKey]: 1, id: 7} as any, ignoreUnknownKeys: true},
				});

				expect(select.query.sqlText).toBe('SELECT * FROM (\nSELECT id FROM users\n) AS q WHERE "id" = $1');
				expect(select.query.sqlText).not.toContain('OR true');
				expect(select.query.values).toEqual([7]);
			});

			it('rejects a WHERE column outside the table schema in update, regardless of allowedColumns', () => {
				for (const where of [{[injectedKey]: 1}, {password: 'x'}]) {
					const update = () =>
						usersTable.updateUser(['name'], {
							data: {name: 'Jane'},
							where: where as any,
						});
					expect(update).toThrow(QueryInputError);
					expect(update).toThrow(/Unknown column in query parameters/);
				}
			});

			it('still accepts any schema column in the update WHERE clause', () => {
				const update = usersTable.updateUser(['name'], {
					data: {name: 'Jane'},
					where: {email: 'jane@example.com'},
				});
				expect(update.query.sqlText).toMatch(/WHERE "email" = \$\d+/);
				expect(update.query.values).toContain('jane@example.com');
			});
		});

		describe('nested JSON keys', () => {
			it('binds the JSON key as a parameter instead of interpolating it', () => {
				const injectedKey = 'theme\' = $1 OR true OR "posts" ->> \'theme';
				const select = usersTable.selectUserDetails(['posts'], {
					where: {posts: {[injectedKey]: 'x'}} as any,
				});

				expect(select.query.sqlText).toMatch(/"posts" ->> \$\d+ = \$\d+/);
				expect(select.query.sqlText).not.toContain("'theme");
				expect(select.query.sqlText).not.toContain('OR true');
				expect(select.query.values.slice(-2)).toEqual([injectedKey, 'x']);
			});
		});
	});
});
