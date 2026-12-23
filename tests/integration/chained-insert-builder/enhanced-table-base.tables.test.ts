import {setupTests, dbpg, createMockQueryResult} from '../pg-lightquery/test-setup';
import {EnhancedTableBase} from '../../../src/core/table-base-extensions';
import {UsersData} from '../../tables/definitions/users';
import {PostsData} from '../../tables/definitions/posts';
import {TestUsersTable, TestBlogTable} from './enhanced-table-base.setup';

describe('EnhancedTableBase - Advanced Reusability Tests', () => {
	setupTests();

	let usersTable: TestUsersTable;
	let blogTable: TestBlogTable;

	beforeEach(() => {
		usersTable = new TestUsersTable();
		blogTable = new TestBlogTable();
	});

	describe('Related Table Registration', () => {
		it('should register and retrieve related tables', () => {
			// Verify tables were registered in constructor
			expect(() => usersTable.getRelatedTable('posts')).not.toThrow();
			expect(() => usersTable.getRelatedTable('addresses')).not.toThrow();

			// Should throw for unregistered tables
			expect(() => usersTable.getRelatedTable('nonexistent')).toThrow("Related table 'nonexistent' is not registered");
		});
	});

	describe('Business Logic Methods', () => {
		it('should create user with optional profile components', async () => {
			const userData: Partial<UsersData> = {
				name: 'Profile User',
				email: 'profile@example.com',
			};

			const expectedUser = {id: 1, ...userData};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedUser]));

			// Test with both post and address
			const fullProfile = usersTable.createUserWithProfile(userData, true, true);
			const fullSql = fullProfile.queries[0].sqlText;

			expect(fullSql).toContain('WITH new_user AS');
			expect(fullSql).toContain(',\nuser_post AS');
			expect(fullSql).toContain(',\nuser_address AS');
			expect(fullSql).toContain('INSERT INTO users');
			expect(fullSql).toContain('INSERT INTO posts');
			expect(fullSql).toContain('INSERT INTO addresses');

			const result = await fullProfile.execute();
			expect(result[0].rows).toEqual([expectedUser]);
		});

		it('should create user with selective profile components', async () => {
			const userData: Partial<UsersData> = {
				name: 'Selective User',
				email: 'selective@example.com',
			};

			const expectedUser = {id: 1, ...userData};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedUser]));

			// Test with only post, no address
			const partialProfile = usersTable.createUserWithProfile(userData, true, false);
			const partialSql = partialProfile.queries[0].sqlText;

			expect(partialSql).toContain('WITH new_user AS');
			expect(partialSql).toContain(',\nuser_post AS');
			expect(partialSql).not.toContain('user_address AS');
			expect(partialSql).toContain('INSERT INTO users');
			expect(partialSql).toContain('INSERT INTO posts');
			expect(partialSql).not.toContain('INSERT INTO addresses');

			const result = await partialProfile.execute();
			expect(result[0].rows).toEqual([expectedUser]);
		});

		it('should create user with multiple posts dynamically', async () => {
			const userData: Partial<UsersData> = {
				name: 'Prolific Writer',
				email: 'writer@example.com',
			};

			const postTitles = ['First Post', 'Second Post', 'Third Post'];
			const expectedUser = {id: 1, ...userData};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedUser]));

			const multiPost = usersTable.createUserWithMultiplePosts(userData, postTitles);
			const multiSql = multiPost.queries[0].sqlText;

			expect(multiSql).toContain('WITH new_user AS');
			expect(multiSql).toContain(',\nuser_post_0 AS');
			expect(multiSql).toContain(',\nuser_post_1 AS');
			expect(multiSql).toContain(',\nuser_post_2 AS');

			// Should have three INSERT INTO posts statements
			const postInserts = multiSql.match(/INSERT INTO posts/g);
			expect(postInserts).toHaveLength(3);

			const result = await multiPost.execute();
			expect(result[0].rows).toEqual([expectedUser]);
		});
	});

	describe('Different Table Base Classes', () => {
		it('should work with different table types (blog posts)', async () => {
			const authorData: Partial<UsersData> = {
				name: 'Blog Author',
				email: 'author@blog.com',
			};

			const postData: Partial<PostsData> = {
				title: 'My Blog Post',
				content: 'This is a great blog post about testing.',
			};

			const expectedPost = {id: 1, userId: 1, ...postData};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedPost]));

			const blogPost = blogTable.createBlogPostWithAuthor(authorData, postData);
			const blogSql = blogPost.queries[0].sqlText;

			expect(blogSql).toContain('WITH new_author AS');
			expect(blogSql).toContain(',\nnew_post AS');
			expect(blogSql).toContain('INSERT INTO users');
			expect(blogSql).toContain('INSERT INTO posts');
			expect(blogSql).toContain('SELECT * FROM new_post'); // Different final select

			const result = await blogPost.execute();
			expect(result[0].rows).toEqual([expectedPost]);
		});
	});
});
