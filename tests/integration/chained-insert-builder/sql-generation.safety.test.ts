import {setupTests} from '../pg-lightquery/test-setup';
import {createChainedInsert} from '../../../src/utils/chained-insert-builder';
import {DatabaseOperations} from '../../../src/core/database-operations';
import {UsersData, UsersSchema} from '../../tables/definitions/users';
import {PostsSchema} from '../../tables/definitions/posts';
import {usersTableDef, postsTableDef} from './sql-generation.setup';

/**
 * SQL Generation Tests - Verify correct SQL output
 *
 * These tests verify that the ChainedInsertBuilder generates
 * correct, well-formed SQL that matches expected patterns.
 */

describe('ChainedInsertBuilder - SQL Generation Tests', () => {
	setupTests();

	let usersDb: DatabaseOperations<UsersSchema>;
	let postsDb: DatabaseOperations<PostsSchema>;

	beforeEach(() => {
		usersDb = new DatabaseOperations(usersTableDef);
		postsDb = new DatabaseOperations(postsTableDef);
	});

	describe('SQL Injection Prevention', () => {
		it('should prevent SQL injection through parameterized queries', () => {
			const maliciousData: Partial<UsersData> = {
				name: "'; DROP TABLE users; --",
				email: 'malicious@example.com',
			};

			const chainedInsert = createChainedInsert()
				.insert('safe_user', usersDb, maliciousData, {allowedColumns: '*', returnField: '*'})
				.build();

			const {sqlText, values} = chainedInsert.queries[0];

			// SQL should not contain the malicious string directly
			expect(sqlText).not.toContain("'; DROP TABLE users; --");

			// Malicious string should be in values array (parameterized)
			expect(values).toContain("'; DROP TABLE users; --");

			// Should use proper parameterized placeholders
			expect(sqlText).toContain('$1');
			expect(sqlText).toContain('$2');
		});
	});

	describe('Edge Cases', () => {
		it('should handle empty data objects with lastChangedBy', () => {
			const emptyData: Partial<UsersData> = {};

			const chainedInsert = createChainedInsert()
				.insert('empty_user', usersDb, emptyData, {allowedColumns: '*', returnField: '*', idUser: 'SERVER'})
				.build();

			const sql = chainedInsert.queries[0].sqlText;

			// Should still generate valid SQL (with only lastChangedBy)
			expect(sql).toContain('INSERT INTO users');
			expect(sql).toContain('VALUES');
			expect(sql).toContain('RETURNING *');
			expect(sql).toContain('lastChangedBy');
		});

		it('should handle empty data objects with default lastChangedBy', () => {
			const emptyData: Partial<UsersData> = {};

			const chainedInsert = createChainedInsert().insert('empty_user', usersDb, emptyData, {allowedColumns: '*', returnField: '*'}).build();

			const sql = chainedInsert.queries[0].sqlText;

			// Should still generate valid SQL (with only lastChangedBy)
			expect(sql).toContain('INSERT INTO users');
			expect(sql).toContain('VALUES');
			expect(sql).toContain('RETURNING *');
			expect(sql).toContain('lastChangedBy');
		});

		it('inserts the referenced column alone when a referenced step has no other column', () => {
			// posts has no lastChangedBy column, so empty data yields no column of its own.
			const chainedInsert = createChainedInsert()
				.insert('new_user', usersDb, {name: 'Test User'}, {allowedColumns: '*', returnField: '*'})
				.insertWithReference('new_post', postsDb, {}, {from: 'new_user', field: 'id', to: 'userId'}, {allowedColumns: '*'})
				.build();

			const {sqlText, values} = chainedInsert.queries[0];

			expect(sqlText).toContain(
				'new_post AS (\n  INSERT INTO posts ("userId") VALUES ((SELECT "id" FROM new_user)) RETURNING *\n)'
			);
			expect(sqlText).not.toContain('DEFAULT VALUES');
			expect(values).toEqual(['Test User', 'SERVER']);
		});

		it('should handle special characters in CTE names', () => {
			const userData: Partial<UsersData> = {name: 'Special User', email: 'special@example.com'};

			const chainedInsert = createChainedInsert()
				.insert('special_user_123', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.selectFrom('special_user_123')
				.build();

			const sql = chainedInsert.queries[0].sqlText;

			expect(sql).toContain('WITH special_user_123 AS');
			expect(sql).toContain('SELECT * FROM special_user_123;');
		});
	});
});
