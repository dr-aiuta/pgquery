import {EnhancedTableBase} from '../../../src/core/table-base-extensions';
import {TableDefinition} from '../../../src/types/core-types';
import {DatabaseOperations} from '../../../src/core/database-operations';
import {UsersData, UsersSchema, usersColumns} from '../../tables/definitions/users';
import {PostsData, PostsSchema, postsColumns} from '../../tables/definitions/posts';
import {AddressesData, AddressesSchema, addressesColumns} from '../../tables/definitions/addresses';

// Define test table definitions
export const usersTableDef: TableDefinition<UsersSchema> = {
	tableName: 'users',
	schema: {columns: usersColumns},
};

export const postsTableDef: TableDefinition<PostsSchema> = {
	tableName: 'posts',
	schema: {columns: postsColumns},
};

export const addressesTableDef: TableDefinition<AddressesSchema> = {
	tableName: 'addresses',
	schema: {columns: addressesColumns},
};

// Test implementations of EnhancedTableBase
export class TestUsersTable extends EnhancedTableBase<UsersSchema> {
	constructor() {
		super(usersTableDef);
		this.registerRelatedTable('posts', {tableDefinition: postsTableDef});
		this.registerRelatedTable('addresses', {tableDefinition: addressesTableDef});
	}

	// Make protected method public for testing
	public getRelatedTable<R extends Record<string, {type: any}>>(name: string): DatabaseOperations<R> {
		return super.getRelatedTable(name);
	}

	public createUserWithProfile(userData: Partial<UsersData>, includePost = false, includeAddress = false) {
		const postData: Partial<PostsData> = {
			title: 'Welcome Post',
			content: 'Welcome to our platform!',
		};

		const addressData: Partial<AddressesData> = {
			street: '123 Default St',
			neighborhood: 'Default Area',
			city: 'Default City',
		};

		return this.createChainedInsert()
			.insert('new_user', this.db, userData, {allowedColumns: '*', returnField: '*'})
			.insertWithReferenceIf(includePost, 'user_post', this.getRelatedTable('posts'), postData, {
				from: 'new_user',
				field: 'id',
				to: 'userId',
			}, {allowedColumns: '*'})
			.insertWithReferenceIf(includeAddress, 'user_address', this.getRelatedTable('addresses'), addressData, {
				from: 'new_user',
				field: 'id',
				to: 'userId',
			}, {allowedColumns: '*'})
			.selectFrom('new_user')
			.build();
	}

	public createUserWithMultiplePosts(userData: Partial<UsersData>, postTitles: string[]) {
		let builder = this.createChainedInsert().insert('new_user', this.db, userData, {allowedColumns: '*', returnField: '*'});

		postTitles.forEach((title, index) => {
			const postData: Partial<PostsData> = {
				title,
				content: `Content for post: ${title}`,
			};

			builder = builder.insertWithReference(`user_post_${index}`, this.getRelatedTable('posts'), postData, {
				from: 'new_user',
				field: 'id',
				to: 'userId',
			}, {allowedColumns: '*'});
		});

		return builder.selectFrom('new_user').build();
	}

	// Example method showing integration with existing TableBase methods
	public createUserAndGetDetails(userData: Partial<UsersData>) {
		// First create the user with chained inserts
		const createResult = this.createUserWithProfile(userData, true, true);

		// Then use existing select methods for queries
		const selectResult = this.select<UsersData>({
			allowedColumns: '*',
			options: {where: {email: userData.email}},
		});

		return {
			create: createResult,
			select: selectResult,
		};
	}
}

// Another test table showing different patterns
export class TestBlogTable extends EnhancedTableBase<PostsSchema> {
	constructor() {
		super(postsTableDef);
		this.registerRelatedTable('users', {tableDefinition: usersTableDef});
	}

	public createBlogPostWithAuthor(authorData: Partial<UsersData>, postData: Partial<PostsData>) {
		return this.createChainedInsert()
			.insert('new_author', this.getRelatedTable('users'), authorData, {allowedColumns: '*', returnField: '*'})
			.insertWithReference(
				'new_post',
				this.db,
				postData,
				{
					from: 'new_author',
					field: 'id',
					to: 'userId',
				},
				{allowedColumns: '*', returnField: '*'}
			)
			.selectFrom('new_post')
			.build();
	}
}
