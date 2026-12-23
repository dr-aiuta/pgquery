import {DatabaseOperations} from '../../../src/core/database-operations';
import {createChainedInsert} from '../../../src/chained-insert/builder';
import {TableDefinition} from '../../../src/types/core-types';
import {UsersSchema, usersColumns} from '../../tables/definitions/users';
import {PostsSchema, postsColumns} from '../../tables/definitions/posts';
import {describeLive, createLiveSchema, dropLiveSchema, fixtureTablesDdl, LiveSchema} from './live-setup';

const usersDefinition: TableDefinition<UsersSchema> = {tableName: 'users', schema: {columns: usersColumns}};
const postsDefinition: TableDefinition<PostsSchema> = {tableName: 'posts', schema: {columns: postsColumns}};

// A step that takes a column from an earlier step, run against a real server.
describeLive('live: chain steps with a reference', () => {
	let schema: LiveSchema;
	const usersDb = new DatabaseOperations(usersDefinition);
	const postsDb = new DatabaseOperations(postsDefinition);
	const reference = {from: 'new_user', field: 'id', to: 'userId' as const};
	const newUser = (name: string) =>
		createChainedInsert().insert('new_user', usersDb, {name}, {allowedColumns: ['name'], returnField: 'id'});
	const post = async (id: number) => {
		const result = await schema.admin.query('SELECT "userId", title, content FROM posts WHERE id = $1', [id]);
		return result.rows[0];
	};

	beforeAll(async () => {
		schema = await createLiveSchema(fixtureTablesDdl);
		// User 1 owns post 500.
		await schema.admin.query(`INSERT INTO users (name) VALUES ('Owner')`);
		await schema.admin.query(`INSERT INTO posts (id, "userId", title, content) VALUES (500, 1, 'First', 'a')`);
	});

	afterAll(async () => {
		await dropLiveSchema(schema);
	});

	it('writes the id that the first step returned into the second step', async () => {
		const chain = newUser('Ann')
			.insertWithReference('new_post', postsDb, {title: 'Hello', content: 'c'}, reference, {
				allowedColumns: ['title', 'content'],
				returnField: ['id', 'userId'],
			})
			.selectFrom('new_post', ['id', 'userId'])
			.build();

		const [result] = await chain.execute();

		const [{id, userId}] = result.rows;
		const owner = await schema.admin.query('SELECT name FROM users WHERE id = $1', [userId]);
		expect(owner.rows).toEqual([{name: 'Ann'}]);
		expect(await post(id)).toEqual({userId, title: 'Hello', content: 'c'});
	});

	it('upserts in a step with a reference, and moves the row to the new user on conflict', async () => {
		const chain = newUser('Bea')
			.insertWithReference('moved_post', postsDb, {id: 500, title: 'Second', content: 'b'}, reference, {
				allowedColumns: ['id', 'title', 'content'],
				onConflict: true,
				returnField: 'userId',
			})
			.selectFrom('new_user', 'id')
			.build();

		const [result] = await chain.execute();

		expect(await post(500)).toEqual({userId: result.rows[0].id, title: 'Second', content: 'b'});
		const count = await schema.admin.query('SELECT count(*)::int AS count FROM posts WHERE id = 500');
		expect(count.rows[0].count).toBe(1);
	});

	it('updates the referenced column alone, on a table that is named with its schema', async () => {
		const qualifiedPosts = new DatabaseOperations({tableName: `${schema.name}.posts`, schema: {columns: postsColumns}});
		const chain = newUser('Cy')
			.updateWithReference('moved_post', qualifiedPosts, {}, {id: 500}, reference, {allowedColumns: []})
			.selectFrom('new_user', 'id')
			.build();

		const [result] = await chain.execute();

		expect(await post(500)).toEqual({userId: result.rows[0].id, title: 'Second', content: 'b'});
	});
});
