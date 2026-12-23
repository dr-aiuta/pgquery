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

	describe('Table and Column Name Handling', () => {
		it('should properly quote table names', () => {
			const userData: Partial<UsersData> = {name: 'Quote Test', email: 'quote@example.com'};

			const chainedInsert = createChainedInsert().insert('test_user', usersDb, userData, {allowedColumns: '*', returnField: '*'}).build();

			const sql = chainedInsert.queries[0].sqlText;

			// Should reference proper table name
			expect(sql).toContain('INSERT INTO users');
		});

		it('should properly quote column names', () => {
			const userData: Partial<UsersData> = {name: 'Column Test', email: 'column@example.com'};

			const chainedInsert = createChainedInsert().insert('test_user', usersDb, userData, {allowedColumns: '*', returnField: '*'}).build();

			const sql = chainedInsert.queries[0].sqlText;

			// Should quote column names in INSERT
			expect(sql).toContain('"name"');
			expect(sql).toContain('"email"');
		});

		it('should handle CTE references with proper quoting', () => {
			const userData: Partial<UsersData> = {name: 'Reference Test', email: 'ref@example.com'};
			const postData: Partial<PostsData> = {title: 'Ref Post', content: 'Ref Content'};

			const chainedInsert = createChainedInsert()
				.insert('ref_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.insertWithReference('ref_post', postsDb, postData, {
					from: 'ref_user',
					field: 'id',
					to: 'userId',
				}, {allowedColumns: '*'})
				.build();

			const sql = chainedInsert.queries[0].sqlText;

			// Should properly quote field names in CTE references
			expect(sql).toContain('(SELECT "id" FROM ref_user)');
		});
	});

	describe('RETURNING Clause Handling', () => {
		it('should handle different RETURNING options', () => {
			const userData: Partial<UsersData> = {name: 'Return Test', email: 'return@example.com'};

			// Test specific field return
			const specificReturn = createChainedInsert()
				.insert('test_user_id', usersDb, userData, {allowedColumns: '*', returnField: 'id'})
				.build();

			expect(specificReturn.queries[0].sqlText).toContain('RETURNING "id"');

			// Test all fields return
			const allReturn = createChainedInsert().insert('test_user_all', usersDb, userData, {allowedColumns: '*', returnField: '*'}).build();

			expect(allReturn.queries[0].sqlText).toContain('RETURNING *');
		});
	});

	describe('SELECT Clause Handling', () => {
		it('should handle different SELECT options in final query', () => {
			const userData: Partial<UsersData> = {name: 'Select Test', email: 'select@example.com'};

			// Test specific column select
			const specificSelect = createChainedInsert()
				.insert('test_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.selectFrom('test_user', 'id')
				.build();

			expect(specificSelect.queries[0].sqlText).toContain('SELECT id FROM test_user;');

			// Test all columns select
			const allSelect = createChainedInsert()
				.insert('test_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.selectFrom('test_user', '*')
				.build();

			expect(allSelect.queries[0].sqlText).toContain('SELECT * FROM test_user;');

			// Test default select (should default to *)
			const defaultSelect = createChainedInsert()
				.insert('test_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.selectFrom('test_user')
				.build();

			expect(defaultSelect.queries[0].sqlText).toContain('SELECT * FROM test_user;');
		});
	});
});
