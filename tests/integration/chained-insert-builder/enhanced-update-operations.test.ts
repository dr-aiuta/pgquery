import {setupTests, dbpg, createMockQueryResult} from '../pg-lightquery/test-setup';
import {EnhancedTableBase} from '../../../src/core/table-base-extensions';
import {UsersData, UsersSchema} from '../../tables/definitions/users';
import {PostsData} from '../../tables/definitions/posts';
import {AddressesData} from '../../tables/definitions/addresses';
import {usersTableDef, TestUsersTable} from './enhanced-update-operations.setup';

describe('EnhancedTableBase - Update Operations', () => {
	setupTests();

	let testUsersTable: TestUsersTable;

	beforeEach(() => {
		testUsersTable = new TestUsersTable();
	});

	describe('Update with registered tables', () => {
		it('should update main table and related tables using registered names', async () => {
			const userData: Partial<UsersData> = {name: 'Updated Name'};
			const postData: Partial<PostsData> = {title: 'Updated Title'};
			const addressData: Partial<AddressesData> = {city: 'Updated City'};

			const expectedResults = [{id: 1, name: 'Updated Name', email: 'user@example.com'}];
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult(expectedResults));

			const result = testUsersTable.testUpdateWithRelatedTables(
				1,
				userData,
				{id: 10, data: postData},
				{id: 20, data: addressData}
			);

			// Verify SQL structure
			expect(result.queries).toHaveLength(1);
			const sql = result.queries[0].sqlText;
			expect(sql).toContain('WITH user_update AS');
			expect(sql).toContain('UPDATE users');
			expect(sql).toContain(',\npost_update AS');
			expect(sql).toContain('UPDATE posts');
			expect(sql).toContain(',\naddress_update AS');
			expect(sql).toContain('UPDATE addresses');
			expect(sql).toContain('SELECT * FROM user_update');

			// Execute and verify result
			const executionResult = await result.execute();
			expect(executionResult[0].rows).toEqual(expectedResults);
		});

		it('should handle updateTableWithReference correctly', async () => {
			const newUserData: Partial<UsersData> = {
				name: 'New User',
				email: 'newuser@example.com',
			};
			const postUpdate: Partial<PostsData> = {
				title: 'Post now owned by new user',
				content: 'Updated content',
			};

			const expectedResults = [{id: 1, ...newUserData}];
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult(expectedResults));

			const result = testUsersTable.testMixedOperations(
				newUserData,
				5, // existing post ID
				postUpdate
			);

			// Verify SQL structure
			const sql = result.queries[0].sqlText;
			expect(sql).toContain('WITH new_user AS');
			expect(sql).toContain('INSERT INTO users');
			expect(sql).toContain(',\nupdated_post AS');
			expect(sql).toContain('UPDATE posts');
			expect(sql).toContain('(SELECT "id" FROM new_user)'); // Reference injection

			// Execute and verify result
			const executionResult = await result.execute();
			expect(executionResult[0].rows).toEqual(expectedResults);
		});

		it('should handle conditional updates with registered tables', async () => {
			const userData: Partial<UsersData> = {name: 'Updated User'};
			const postData = {id: 10, data: {title: 'Should not appear'} as Partial<PostsData>};

			const expectedResults = [{id: 1, name: 'Updated User'}];
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult(expectedResults));

			// Test with condition false
			const resultFalse = testUsersTable.testConditionalUpdates(
				1,
				userData,
				false, // Should not update post
				postData
			);

			let sql = resultFalse.queries[0].sqlText;
			expect(sql).toContain('WITH user_update AS');
			expect(sql).not.toContain('post_update');
			expect(sql).not.toContain('UPDATE posts');

			// Test with condition true
			const resultTrue = testUsersTable.testConditionalUpdates(
				1,
				userData,
				true, // Should update post
				postData
			);

			sql = resultTrue.queries[0].sqlText;
			expect(sql).toContain('WITH user_update AS');
			expect(sql).toContain(',\npost_update AS');
			expect(sql).toContain('UPDATE posts');
		});
	});

	describe('Type safety and method chaining', () => {
		it('should maintain type safety through method chains', async () => {
			// This test verifies that the type system works correctly
			// and we can chain methods without type errors
			const builder = testUsersTable.testTypeSafety();

			// Should compile without errors and build successfully
			const result = builder.build();
			expect(result.queries).toHaveLength(1);
			expect(result.queries[0].sqlText).toContain('WITH user1 AS');
		});
	});

	describe('Error handling', () => {
		it('should throw error for unregistered table', () => {
			// Add a public method to test error handling
			class TestErrorTable extends EnhancedTableBase<UsersSchema> {
				constructor() {
					super(usersTableDef);
				}

				public testUnregisteredTable() {
					return this.createChainedInsert().updateTable('update1', 'unregistered_table', {}, {id: 1}, {allowedColumns: '*'}).build();
				}
			}

			const errorTable = new TestErrorTable();
			expect(() => {
				errorTable.testUnregisteredTable();
			}).toThrow("Related table 'unregistered_table' is not registered");
		});
	});
});
