import {EnhancedTableBase} from '../../../src/core/table-base-extensions';
import {TableDefinition} from '../../../src/types/core-types';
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

// Create test enhanced table classes
export class TestUsersTable extends EnhancedTableBase<UsersSchema> {
	constructor() {
		super(usersTableDef);
		this.registerRelatedTable('posts', {tableDefinition: postsTableDef});
		this.registerRelatedTable('addresses', {tableDefinition: addressesTableDef});
	}

	public testUpdateWithRelatedTables(
		userId: number,
		userData: Partial<UsersData>,
		postData?: {id: number; data: Partial<PostsData>},
		addressData?: {id: number; data: Partial<AddressesData>}
	) {
		let chainedBuilder = this.createChainedInsert();

		// Update user
		chainedBuilder = chainedBuilder.update('user_update', this.db, userData, {id: userId}, {allowedColumns: '*', returnField: '*'});

		// Update post if provided
		if (postData) {
			chainedBuilder = chainedBuilder.updateTable(
				'post_update',
				'posts',
				postData.data,
				{id: postData.id},
				{allowedColumns: '*', returnField: '*'}
			);
		}

		// Update address if provided
		if (addressData) {
			chainedBuilder = chainedBuilder.updateTable(
				'address_update',
				'addresses',
				addressData.data,
				{id: addressData.id},
				{allowedColumns: '*', returnField: '*'}
			);
		}

		return chainedBuilder.selectFrom('user_update').build();
	}

	public testMixedOperations(newUserData: Partial<UsersData>, existingPostId: number, postUpdate: Partial<PostsData>) {
		return (
			this.createChainedInsert()
				// Insert new user
				.insert('new_user', this.db, newUserData, {allowedColumns: '*', returnField: '*'})
				// Update existing post with new user's ID
				.updateTableWithReference(
					'updated_post',
					'posts',
					postUpdate,
					{id: existingPostId},
					{from: 'new_user', field: 'id', to: 'userId'},
					{allowedColumns: '*', returnField: '*'}
				)
				.selectFrom('new_user')
				.build()
		);
	}

	public testConditionalUpdates(
		userId: number,
		userData: Partial<UsersData>,
		shouldUpdatePost: boolean,
		postData?: {id: number; data: Partial<PostsData>}
	) {
		return this.createChainedInsert()
			.update('user_update', this.db, userData, {id: userId}, {allowedColumns: '*', returnField: '*'})
			.updateTableIf(
				shouldUpdatePost && !!postData,
				'post_update',
				'posts',
				postData?.data || {},
				{id: postData?.id || 0},
				{allowedColumns: '*', returnField: '*'}
			)
			.selectFrom('user_update')
			.build();
	}

	// Public method to test type safety and method chaining
	public testTypeSafety() {
		return this.createChainedInsert()
			.insert('user1', this.db, {name: 'User 1'}, {allowedColumns: '*', returnField: '*'})
			.insertIntoTable('user2', 'posts', {title: 'Post 1'}, {allowedColumns: '*', returnField: '*'})
			.update('user3', this.db, {name: 'Updated'}, {id: 1}, {allowedColumns: '*'})
			.updateTable('post1', 'posts', {title: 'Updated'}, {id: 1}, {allowedColumns: '*'})
			.updateTableWithReference(
				'post2',
				'posts',
				{content: 'New content'},
				{id: 2},
				{from: 'user1', field: 'id', to: 'userId'},
				{allowedColumns: '*'}
			)
			.selectFrom('user1');
	}
}
