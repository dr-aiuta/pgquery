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

	describe('Basic Chained Insert Functionality', () => {
		it('should create a simple chained insert with one CTE', async () => {
			const userData: Partial<UsersData> = {
				name: 'John Doe',
				email: 'john@example.com',
			};

			const expectedUser = {id: 1, ...userData};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedUser]));

			const chainedInsert = createChainedInsert()
				.insert('new_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.selectFrom('new_user')
				.build();

			// Verify SQL structure
			expect(chainedInsert.queries).toHaveLength(1);
			expect(chainedInsert.queries[0].sqlText).toContain('WITH new_user AS');
			expect(chainedInsert.queries[0].sqlText).toContain('INSERT INTO users');
			expect(chainedInsert.queries[0].sqlText).toContain('SELECT * FROM new_user');

			// Execute and verify result
			const result = await chainedInsert.execute();
			expect(result[0].rows).toEqual([expectedUser]);
		});

		it('should handle multiple independent CTEs', async () => {
			const userData: Partial<UsersData> = {name: 'Jane Doe', email: 'jane@example.com'};
			const userData2: Partial<UsersData> = {name: 'Bob Smith', email: 'bob@example.com'};

			const expectedResults = [
				{id: 1, ...userData},
				{id: 2, ...userData2},
			];
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult(expectedResults));

			const chainedInsert = createChainedInsert()
				.insert('user1', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.insert('user2', usersDb, userData2, {allowedColumns: '*', returnField: '*'})
				.selectFrom('user1')
				.build();

			const sql = chainedInsert.queries[0].sqlText;
			expect(sql).toContain('WITH user1 AS');
			expect(sql).toContain(',\nuser2 AS');
			expect(sql).toContain('SELECT * FROM user1');

			const result = await chainedInsert.execute();
			expect(result[0].rows).toEqual(expectedResults);
		});
	});

	describe('Chained Inserts with References', () => {
		it('should create user and related post in one transaction', async () => {
			const userData: Partial<UsersData> = {name: 'Author Name', email: 'author@example.com'};
			const postData: Partial<PostsData> = {title: 'My First Post', content: 'Post content here'};

			const expectedUser = {id: 1, ...userData};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedUser]));

			const chainedInsert = createChainedInsert()
				.insert('new_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.insertWithReference(
					'new_post',
					postsDb,
					postData,
					{
						from: 'new_user',
						field: 'id',
						to: 'userId',
					},
					{allowedColumns: '*', returnField: '*'}
				)
				.selectFrom('new_user')
				.build();

			const sql = chainedInsert.queries[0].sqlText;
			expect(sql).toContain('WITH new_user AS');
			expect(sql).toContain(',\nnew_post AS');
			expect(sql).toContain('INSERT INTO users');
			expect(sql).toContain('INSERT INTO posts');
			expect(sql).toContain('(SELECT "id" FROM new_user)');

			const result = await chainedInsert.execute();
			expect(result[0].rows).toEqual([expectedUser]);
		});

		it('should create user with multiple related records', async () => {
			const userData: Partial<UsersData> = {name: 'User With Data', email: 'user@example.com'};
			const postData: Partial<PostsData> = {title: 'User Post', content: 'Content'};
			const addressData: Partial<AddressesData> = {
				street: '123 Main St',
				neighborhood: 'Downtown',
				city: 'Anytown',
			};

			const expectedUser = {id: 1, ...userData};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedUser]));

			const chainedInsert = createChainedInsert()
				.insert('new_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.insertWithReference('new_post', postsDb, postData, {
					from: 'new_user',
					field: 'id',
					to: 'userId',
				}, {allowedColumns: '*'})
				.insertWithReference('new_address', addressesDb, addressData, {
					from: 'new_user',
					field: 'id',
					to: 'userId',
				}, {allowedColumns: '*'})
				.selectFrom('new_user')
				.build();

			const sql = chainedInsert.queries[0].sqlText;
			expect(sql).toContain('WITH new_user AS');
			expect(sql).toContain(',\nnew_post AS');
			expect(sql).toContain(',\nnew_address AS');
			expect(sql).toContain('INSERT INTO users');
			expect(sql).toContain('INSERT INTO posts');
			expect(sql).toContain('INSERT INTO addresses');

			// Should have two CTE references
			const cteReferences = sql.match(/\(SELECT "[^"]*" FROM [^)]+\)/g);
			expect(cteReferences).toHaveLength(2);

			const result = await chainedInsert.execute();
			expect(result[0].rows).toEqual([expectedUser]);
		});
	});
});
