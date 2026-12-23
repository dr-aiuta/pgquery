import {setupTests, dbpg, createMockQueryResult} from '../pg-lightquery/test-setup';
import {createChainedInsert} from '../../../src/utils/chained-insert-builder';
import {DatabaseOperations} from '../../../src/core/database-operations';
import {UsersData, UsersSchema} from '../../tables/definitions/users';
import {PostsData, PostsSchema} from '../../tables/definitions/posts';
import {AddressesData, AddressesSchema} from '../../tables/definitions/addresses';
import {usersTableDef, postsTableDef, addressesTableDef} from './chained-insert-builder.setup';

describe('ChainedInsertBuilder - Reusability Tests', () => {
	setupTests();

	let usersDb: DatabaseOperations<UsersSchema>;
	let postsDb: DatabaseOperations<PostsSchema>;
	let addressesDb: DatabaseOperations<AddressesSchema>;

	beforeEach(() => {
		usersDb = new DatabaseOperations(usersTableDef);
		postsDb = new DatabaseOperations(postsTableDef);
		addressesDb = new DatabaseOperations(addressesTableDef);
	});

	describe('Conditional Chained Inserts', () => {
		it('should conditionally insert based on true condition', async () => {
			const userData: Partial<UsersData> = {name: 'Conditional User', email: 'conditional@example.com'};
			const postData: Partial<PostsData> = {title: 'Conditional Post', content: 'Content'};

			const shouldCreatePost = true;
			const expectedUser = {id: 1, ...userData};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedUser]));

			const chainedInsert = createChainedInsert()
				.insert('new_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.insertWithReferenceIf(shouldCreatePost, 'new_post', postsDb, postData, {
					from: 'new_user',
					field: 'id',
					to: 'userId',
				}, {allowedColumns: '*'})
				.selectFrom('new_user')
				.build();

			const sql = chainedInsert.queries[0].sqlText;
			expect(sql).toContain('WITH new_user AS');
			expect(sql).toContain(',\nnew_post AS');
			expect(sql).toContain('INSERT INTO posts');

			const result = await chainedInsert.execute();
			expect(result[0].rows).toEqual([expectedUser]);
		});

		it('should skip conditional insert when condition is false', async () => {
			const userData: Partial<UsersData> = {name: 'User Only', email: 'useronly@example.com'};
			const postData: Partial<PostsData> = {title: 'Skipped Post', content: 'Content'};

			const shouldCreatePost = false;
			const expectedUser = {id: 1, ...userData};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedUser]));

			const chainedInsert = createChainedInsert()
				.insert('new_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.insertWithReferenceIf(shouldCreatePost, 'new_post', postsDb, postData, {
					from: 'new_user',
					field: 'id',
					to: 'userId',
				}, {allowedColumns: '*'})
				.selectFrom('new_user')
				.build();

			const sql = chainedInsert.queries[0].sqlText;
			expect(sql).toContain('WITH new_user AS');
			expect(sql).not.toContain('new_post AS');
			expect(sql).not.toContain('INSERT INTO posts');

			const result = await chainedInsert.execute();
			expect(result[0].rows).toEqual([expectedUser]);
		});
	});

	describe('Different Return Field Options', () => {
		it('should return specific field from CTE', async () => {
			const userData: Partial<UsersData> = {name: 'Specific Return', email: 'specific@example.com'};
			const expectedId = {id: 42};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedId]));

			const chainedInsert = createChainedInsert()
				.insert('new_user', usersDb, userData, {allowedColumns: '*', returnField: 'id'})
				.selectFrom('new_user', 'id')
				.build();

			const sql = chainedInsert.queries[0].sqlText;
			expect(sql).toContain('RETURNING "id"');
			expect(sql).toContain('SELECT id FROM new_user');

			const result = await chainedInsert.execute();
			expect(result[0].rows).toEqual([expectedId]);
		});

		it('should return all fields when using asterisk', async () => {
			const userData: Partial<UsersData> = {name: 'Full Return', email: 'full@example.com'};
			const expectedUser = {
				id: 1,
				name: 'Full Return',
				email: 'full@example.com',
				createdAt: new Date(),
				updatedAt: new Date(),
			};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedUser]));

			const chainedInsert = createChainedInsert()
				.insert('new_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.selectFrom('new_user', '*')
				.build();

			const sql = chainedInsert.queries[0].sqlText;
			expect(sql).toContain('RETURNING *');
			expect(sql).toContain('SELECT * FROM new_user');

			const result = await chainedInsert.execute();
			expect(result[0].rows).toEqual([expectedUser]);
		});
	});

	describe('Parameter Handling and SQL Safety', () => {
		it('should properly handle parameter placeholders across multiple CTEs', async () => {
			const userData: Partial<UsersData> = {name: 'Param User', email: 'param@example.com'};
			const postData: Partial<PostsData> = {title: 'Param Post', content: 'Param Content'};
			const addressData: Partial<AddressesData> = {street: 'Param St', neighborhood: 'Param Hood', city: 'Param City'};

			const expectedUser = {id: 1, ...userData};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedUser]));

			const chainedInsert = createChainedInsert()
				.insert('user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.insertWithReference('post', postsDb, postData, {from: 'user', field: 'id', to: 'userId'}, {allowedColumns: '*'})
				.insertWithReference('address', addressesDb, addressData, {from: 'user', field: 'id', to: 'userId'}, {allowedColumns: '*'})
				.selectFrom('user')
				.build();

			const query = chainedInsert.queries[0];

			// Should have proper parameter placeholders ($1, $2, $3, etc.)
			const parameterMatches = query.sqlText.match(/\$\d+/g);
			expect(parameterMatches).toBeTruthy();
			expect(parameterMatches!.length).toBeGreaterThan(0);

			// Should have corresponding values
			expect(query.values).toContain('Param User');
			expect(query.values).toContain('param@example.com');
			expect(query.values).toContain('Param Post');
			expect(query.values).toContain('Param Content');
			expect(query.values).toContain('Param St');
			expect(query.values).toContain('Param Hood');
			expect(query.values).toContain('Param City');

			const result = await chainedInsert.execute();
			expect(result[0].rows).toEqual([expectedUser]);
		});

		it('should handle special characters and prevent SQL injection', async () => {
			const userData: Partial<UsersData> = {
				name: "O'Reilly; DROP TABLE users; --",
				email: 'potentially.malicious@example.com',
			};

			const expectedUser = {id: 1, ...userData};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedUser]));

			const chainedInsert = createChainedInsert()
				.insert('safe_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.selectFrom('safe_user')
				.build();

			const query = chainedInsert.queries[0];

			// Should use parameterized queries, not direct string interpolation
			expect(query.sqlText).not.toContain("O'Reilly; DROP TABLE users; --");
			expect(query.sqlText).toContain('$1');
			expect(query.values).toContain("O'Reilly; DROP TABLE users; --");

			const result = await chainedInsert.execute();
			expect(result[0].rows).toEqual([expectedUser]);
		});
	});
});
