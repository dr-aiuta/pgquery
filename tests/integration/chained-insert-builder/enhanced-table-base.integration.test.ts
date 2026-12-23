import {setupTests, dbpg, createMockQueryResult} from '../pg-lightquery/test-setup';
import {EnhancedTableBase} from '../../../src/core/table-base-extensions';
import {UsersData} from '../../tables/definitions/users';
import {TestUsersTable, TestBlogTable} from './enhanced-table-base.setup';

describe('EnhancedTableBase - Advanced Reusability Tests', () => {
	setupTests();

	let usersTable: TestUsersTable;
	let blogTable: TestBlogTable;

	beforeEach(() => {
		usersTable = new TestUsersTable();
		blogTable = new TestBlogTable();
	});

	describe('Integration with Existing TableBase Methods', () => {
		it('should combine chained inserts with regular table operations', async () => {
			const userData: Partial<UsersData> = {
				name: 'Integration User',
				email: 'integration@example.com',
			};

			const expectedUser = {id: 1, ...userData};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedUser]));

			const combined = usersTable.createUserAndGetDetails(userData);

			// Should have both create and select operations
			expect(combined.create).toBeDefined();
			expect(combined.select).toBeDefined();

			// Create operation should use chained inserts
			const createSql = combined.create.queries[0].sqlText;
			expect(createSql).toContain('WITH new_user AS');

			// Select operation should use regular TableBase methods
			const selectSql = combined.select.query.sqlText;
			expect(selectSql).toContain('SELECT * FROM users');
			expect(selectSql).toContain('WHERE');

			// Both should be executable
			const createResult = await combined.create.execute();
			const selectResult = await combined.select.execute();

			expect(createResult[0].rows).toEqual([expectedUser]);
			expect(selectResult).toEqual([expectedUser]);
		});
	});

	describe('Real-world Scenario Simulation', () => {
		it('should handle complex user onboarding flow', async () => {
			// Simulate a complete user onboarding with welcome post and default address
			const newUserData: Partial<UsersData> = {
				name: 'New Customer',
				email: 'newcustomer@company.com',
			};

			const expectedUser = {id: 1, ...newUserData, createdAt: new Date(), updatedAt: new Date()};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedUser]));

			// Create user with full onboarding
			const onboarding = usersTable.createUserWithProfile(newUserData, true, true);

			// Verify the transaction includes all onboarding steps
			const sql = onboarding.queries[0].sqlText;
			expect(sql).toContain('INSERT INTO posts'); // Should contain posts insert
			expect(sql).toContain('INSERT INTO addresses'); // Should contain addresses insert

			// Execute onboarding
			const result = await onboarding.execute();
			expect(result[0].rows).toEqual([expectedUser]);

			// Verify transaction was called with correct structure
			expect(dbpg.query).toHaveBeenCalled();
			const calls = (dbpg.query as jest.Mock).mock.calls;
			// Find the call with the actual query (not BEGIN/COMMIT)
			const queryCall = calls.find(([sql]) => sql.includes('WITH new_user AS'));
			expect(queryCall).toBeDefined();
			const [sqlArg, valuesArg] = queryCall;
			expect(valuesArg).toContain(newUserData.name);
			expect(valuesArg).toContain(newUserData.email);
		});

		it('should handle content creation workflow', async () => {
			// Simulate creating multiple posts for an author
			const authorData: Partial<UsersData> = {
				name: 'Content Creator',
				email: 'creator@content.com',
			};

			const postTitles = [
				'Getting Started with Our Platform',
				'Advanced Features You Should Know',
				'Tips and Tricks for Power Users',
			];

			const expectedUser = {id: 1, ...authorData};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedUser]));

			const contentCreation = usersTable.createUserWithMultiplePosts(authorData, postTitles);
			const sql = contentCreation.queries[0].sqlText;

			// Should contain all post titles in the values
			postTitles.forEach((title) => {
				expect(contentCreation.queries[0].values).toContain(title);
			});

			// Should create the correct CTE structure
			expect(sql).toContain('WITH new_user AS');
			expect(sql).toContain('user_post_0 AS');
			expect(sql).toContain('user_post_1 AS');
			expect(sql).toContain('user_post_2 AS');

			const result = await contentCreation.execute();
			expect(result[0].rows).toEqual([expectedUser]);
		});
	});

	describe('Performance and Optimization', () => {
		it('should generate efficient SQL for large chains', async () => {
			const userData: Partial<UsersData> = {
				name: 'Performance Test User',
				email: 'performance@test.com',
			};

			// Create a large number of posts to test parameter handling
			const manyPosts = Array.from({length: 10}, (_, i) => `Post ${i + 1}`);
			const expectedUser = {id: 1, ...userData};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedUser]));

			const largChain = usersTable.createUserWithMultiplePosts(userData, manyPosts);
			const query = largChain.queries[0];

			// Should only generate one combined query (not multiple separate queries)
			expect(largChain.queries).toHaveLength(1);

			// Should have correct number of parameters
			const paramCount = query.values.length;
			expect(paramCount).toBeGreaterThan(20); // User data + 10 posts * 2 fields each + server values

			// Should have correct parameter placeholders
			const maxParam = Math.max(...(query.sqlText.match(/\$(\d+)/g) || []).map((p) => parseInt(p.slice(1))));
			expect(maxParam).toBe(paramCount);

			const result = await largChain.execute();
			expect(result[0].rows).toEqual([expectedUser]);
		});
	});
});
