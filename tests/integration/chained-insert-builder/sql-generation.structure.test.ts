import {setupTests} from '../pg-lightquery/test-setup';
import {createChainedInsert} from '../../../src/utils/chained-insert-builder';
import {DatabaseOperations} from '../../../src/core/database-operations';
import {UsersData, UsersSchema} from '../../tables/definitions/users';
import {PostsData, PostsSchema} from '../../tables/definitions/posts';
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

	describe('SQL Structure Validation', () => {
		it('should generate well-formed CTE SQL structure', () => {
			const userData: Partial<UsersData> = {
				name: 'Test User',
				email: 'test@example.com',
			};

			const chainedInsert = createChainedInsert()
				.insert('new_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.selectFrom('new_user')
				.build();

			const sql = chainedInsert.queries[0].sqlText;

			// Should follow proper CTE structure
			expect(sql).toMatch(/^WITH \w+ AS \(\s*INSERT INTO/);
			expect(sql).toMatch(/RETURNING \*\s*\)\s*SELECT \* FROM \w+;$/);

			// Should not have syntax errors (basic validation)
			expect(sql).not.toContain(',,'); // No double commas
			expect(sql).not.toContain('()'); // No empty parentheses
			expect(sql.split('(').length).toBe(sql.split(')').length); // Balanced parentheses
		});

		it('should generate correct multi-CTE structure', () => {
			const userData: Partial<UsersData> = {name: 'Multi User', email: 'multi@example.com'};
			const postData: Partial<PostsData> = {title: 'Multi Post', content: 'Multi Content'};

			const chainedInsert = createChainedInsert()
				.insert('user_cte', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.insertWithReference('post_cte', postsDb, postData, {
					from: 'user_cte',
					field: 'id',
					to: 'userId',
				}, {allowedColumns: '*'})
				.selectFrom('user_cte')
				.build();

			const sql = chainedInsert.queries[0].sqlText;

			// Should have proper multi-CTE structure
			expect(sql).toMatch(/^WITH user_cte AS \(/);
			expect(sql).toMatch(/,\npost_cte AS \(/);
			expect(sql).toMatch(/SELECT \* FROM user_cte;$/);

			// Should have proper CTE references
			expect(sql).toContain('(SELECT "id" FROM user_cte)');
		});
	});

	describe('Parameter Placeholder Validation', () => {
		it('should generate sequential parameter placeholders', () => {
			const userData: Partial<UsersData> = {name: 'Param User', email: 'param@example.com'};
			const postData: Partial<PostsData> = {title: 'Param Post', content: 'Param Content'};

			const chainedInsert = createChainedInsert()
				.insert('user_cte', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.insertWithReference('post_cte', postsDb, postData, {
					from: 'user_cte',
					field: 'id',
					to: 'userId',
				}, {allowedColumns: '*'})
				.build();

			const {sqlText, values} = chainedInsert.queries[0];

			// Extract all parameter placeholders
			const placeholders = sqlText.match(/\$\d+/g) || [];
			const maxPlaceholder = Math.max(...placeholders.map((p) => parseInt(p.slice(1))));

			// Should have sequential placeholders starting from $1
			expect(maxPlaceholder).toBe(values.length);

			// Should not skip any placeholders
			for (let i = 1; i <= maxPlaceholder; i++) {
				expect(sqlText).toContain(`$${i}`);
			}
		});

		it('should handle complex parameter sequences correctly', () => {
			const user1: Partial<UsersData> = {name: 'User 1', email: 'user1@example.com'};
			const user2: Partial<UsersData> = {name: 'User 2', email: 'user2@example.com'};
			const post1: Partial<PostsData> = {title: 'Post 1', content: 'Content 1'};
			const post2: Partial<PostsData> = {title: 'Post 2', content: 'Content 2'};

			const chainedInsert = createChainedInsert()
				.insert('user1', usersDb, user1, {allowedColumns: '*', returnField: '*'})
				.insert('user2', usersDb, user2, {allowedColumns: '*', returnField: '*'})
				.insertWithReference('post1', postsDb, post1, {
					from: 'user1',
					field: 'id',
					to: 'userId',
				}, {allowedColumns: '*'})
				.insertWithReference('post2', postsDb, post2, {
					from: 'user2',
					field: 'id',
					to: 'userId',
				}, {allowedColumns: '*'})
				.build();

			const {sqlText, values} = chainedInsert.queries[0];

			// Should have correct number of values
			expect(values).toHaveLength(10); // 2 users * 3 fields (including lastChangedBy) + 2 posts * 2 fields + 2 SERVER values for posts

			// All values should be referenced in SQL
			for (let i = 1; i <= values.length; i++) {
				expect(sqlText).toContain(`$${i}`);
			}
		});
	});
});
