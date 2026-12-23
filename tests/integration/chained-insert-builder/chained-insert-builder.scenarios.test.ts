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

	describe('Complex Business Logic Scenarios', () => {
		it('should handle a complex e-commerce-like scenario', async () => {
			// Simulate creating a user, their first post, and conditionally their address
			const userData: Partial<UsersData> = {name: 'New Customer', email: 'customer@shop.com'};
			const welcomePost: Partial<PostsData> = {title: 'Welcome!', content: 'Thanks for joining!'};
			const billingAddress: Partial<AddressesData> = {
				street: '123 Billing St',
				neighborhood: 'Commerce District',
				city: 'Business City',
			};

			const hasShippingAddress = true;
			const expectedUser = {id: 1, ...userData};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedUser]));

			const chainedInsert = createChainedInsert()
				// Create the user account
				.insert('new_customer', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				// Create welcome post
				.insertWithReference('welcome_post', postsDb, welcomePost, {
					from: 'new_customer',
					field: 'id',
					to: 'userId',
				}, {allowedColumns: '*'})
				// Conditionally create shipping address
				.insertWithReferenceIf(hasShippingAddress, 'billing_address', addressesDb, billingAddress, {
					from: 'new_customer',
					field: 'id',
					to: 'userId',
				}, {allowedColumns: '*'})
				.selectFrom('new_customer')
				.build();

			const sql = chainedInsert.queries[0].sqlText;
			expect(sql).toContain('WITH new_customer AS');
			expect(sql).toContain(',\nwelcome_post AS');
			expect(sql).toContain(',\nbilling_address AS');
			expect(sql).toContain('INSERT INTO users');
			expect(sql).toContain('INSERT INTO posts');
			expect(sql).toContain('INSERT INTO addresses');

			const result = await chainedInsert.execute();
			expect(result[0].rows).toEqual([expectedUser]);
		});

		it('should handle chain with mixed conditional logic', async () => {
			const userData: Partial<UsersData> = {name: 'Mixed User', email: 'mixed@example.com'};
			const postData: Partial<PostsData> = {title: 'Maybe Post', content: 'Maybe Content'};
			const addressData: Partial<AddressesData> = {street: 'Maybe St', neighborhood: 'Maybe Hood', city: 'Maybe City'};

			const createPost = true;
			const createAddress = false;
			const createSecondPost = true;

			const expectedUser = {id: 1, ...userData};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedUser]));

			const chainedInsert = createChainedInsert()
				.insert('user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.insertWithReferenceIf(createPost, 'post1', postsDb, postData, {
					from: 'user',
					field: 'id',
					to: 'userId',
				}, {allowedColumns: '*'})
				.insertWithReferenceIf(createAddress, 'address', addressesDb, addressData, {
					from: 'user',
					field: 'id',
					to: 'userId',
				}, {allowedColumns: '*'})
				.insertWithReferenceIf(
					createSecondPost,
					'post2',
					postsDb,
					{...postData, title: 'Second Post'},
					{
						from: 'user',
						field: 'id',
						to: 'userId',
					},
					{allowedColumns: '*'}
				)
				.selectFrom('user')
				.build();

			const sql = chainedInsert.queries[0].sqlText;
			expect(sql).toContain('WITH user AS');
			expect(sql).toContain(',\npost1 AS');
			expect(sql).not.toContain('address AS'); // Should be skipped
			expect(sql).toContain(',\npost2 AS');

			const result = await chainedInsert.execute();
			expect(result[0].rows).toEqual([expectedUser]);
		});
	});

	describe('Error Handling', () => {
		it('should throw error when no CTEs are defined', () => {
			expect(() => {
				createChainedInsert().build();
			}).toThrow('No insert or update steps defined');
		});

		it('should handle database errors gracefully', async () => {
			const userData: Partial<UsersData> = {name: 'Error User', email: 'error@example.com'};
			const dbError = new Error('Database connection failed');
			(dbpg.query as jest.Mock).mockRejectedValue(dbError);

			const chainedInsert = createChainedInsert()
				.insert('error_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
				.selectFrom('error_user')
				.build();

			await expect(chainedInsert.execute()).rejects.toThrow('Database connection failed');
		});
	});
});
