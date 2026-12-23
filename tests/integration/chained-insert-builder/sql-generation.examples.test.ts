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

	describe('Generated SQL Examples', () => {
		it('should generate expected SQL for simple insert with lastChangedBy', () => {
			const userData: Partial<UsersData> = {name: 'Simple User', email: 'simple@example.com'};

			const chainedInsert = createChainedInsert()
				.insert('simple_user', usersDb, userData, {allowedColumns: '*', returnField: '*', idUser: 'SERVER'})
				.selectFrom('simple_user')
				.build();

			const expectedSqlPattern = [
				'WITH simple_user AS \\(',
				'INSERT INTO users \\("name", "email", "lastChangedBy"\\)',
				'VALUES \\(\\$1, \\$2, \\$3\\)',
				'RETURNING \\*',
				'\\)',
				'SELECT \\* FROM simple_user;',
			].join('\\s*');

			expect(chainedInsert.queries[0].sqlText).toMatch(new RegExp(expectedSqlPattern));
			expect(chainedInsert.queries[0].values).toEqual(['Simple User', 'simple@example.com', 'SERVER']);
		});

		it('should generate expected SQL for simple insert with default lastChangedBy', () => {
			const userData: Partial<UsersData> = {name: 'Simple User', email: 'simple@example.com'};

			const chainedInsert = createChainedInsert()
				.insert('simple_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.selectFrom('simple_user')
				.build();

			const expectedSqlPattern = [
				'WITH simple_user AS \\(',
				'INSERT INTO users \\("name", "email", "lastChangedBy"\\)',
				'VALUES \\(\\$1, \\$2, \\$3\\)',
				'RETURNING \\*',
				'\\)',
				'SELECT \\* FROM simple_user;',
			].join('\\s*');

			expect(chainedInsert.queries[0].sqlText).toMatch(new RegExp(expectedSqlPattern));
			expect(chainedInsert.queries[0].values).toEqual(['Simple User', 'simple@example.com', 'SERVER']);
		});

		it('should generate expected SQL for insert with reference and lastChangedBy', () => {
			const userData: Partial<UsersData> = {name: 'Ref User', email: 'ref@example.com'};
			const postData: Partial<PostsData> = {title: 'Ref Post', content: 'Ref Content'};

			const chainedInsert = createChainedInsert()
				.insert('ref_user', usersDb, userData, {allowedColumns: '*', returnField: '*', idUser: 'SERVER'})
				.insertWithReference(
					'ref_post',
					postsDb,
					postData,
					{
						from: 'ref_user',
						field: 'id',
						to: 'userId',
					},
					{allowedColumns: '*', idUser: 'SERVER'}
				)
				.selectFrom('ref_user')
				.build();

			const sql = chainedInsert.queries[0].sqlText;

			// Should contain both CTE definitions
			expect(sql).toContain('WITH ref_user AS (');
			expect(sql).toContain(',\nref_post AS (');

			// Should contain proper INSERT statements
			expect(sql).toContain('INSERT INTO users');
			expect(sql).toContain('INSERT INTO posts');

			// Should contain CTE reference
			expect(sql).toContain('(SELECT "id" FROM ref_user)');

			// Should have proper final SELECT
			expect(sql).toContain('SELECT * FROM ref_user;');

			// Should have all expected values
			expect(chainedInsert.queries[0].values).toEqual([
				'Ref User',
				'ref@example.com',
				'SERVER',
				'Ref Post',
				'Ref Content',
			]);
		});

		it('should generate expected SQL for insert with reference with default lastChangedBy', () => {
			const userData: Partial<UsersData> = {name: 'Ref User', email: 'ref@example.com'};
			const postData: Partial<PostsData> = {title: 'Ref Post', content: 'Ref Content'};

			const chainedInsert = createChainedInsert()
				.insert('ref_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.insertWithReference('ref_post', postsDb, postData, {
					from: 'ref_user',
					field: 'id',
					to: 'userId',
				}, {allowedColumns: '*'})
				.selectFrom('ref_user')
				.build();

			const sql = chainedInsert.queries[0].sqlText;

			// Should contain both CTE definitions
			expect(sql).toContain('WITH ref_user AS (');
			expect(sql).toContain(',\nref_post AS (');

			// Should contain proper INSERT statements
			expect(sql).toContain('INSERT INTO users');
			expect(sql).toContain('INSERT INTO posts');

			// Should contain CTE reference
			expect(sql).toContain('(SELECT "id" FROM ref_user)');

			// Should have proper final SELECT
			expect(sql).toContain('SELECT * FROM ref_user;');

			// Should have all expected values (with default lastChangedBy)
			expect(chainedInsert.queries[0].values).toEqual([
				'Ref User',
				'ref@example.com',
				'SERVER',
				'Ref Post',
				'Ref Content',
			]);
		});
	});
});
