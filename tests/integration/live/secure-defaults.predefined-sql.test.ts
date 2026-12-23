import {DatabaseOperations} from '../../../src/core/database-operations';
import {QueryLogEntry} from '../../../src/connection/postgres-connection';
import UsersTable from '../../tables/entities/UsersTable';
import PostsTable from '../../tables/entities/PostsTable';
import {
	describeLive,
	createLiveSchema,
	dropLiveSchema,
	fixtureTablesDdl,
	ticketsTable,
	ticketsDdl,
	LiveSchema,
	silenceLibraryLogs,
} from './live-setup';
import {usersDefinition} from './secure-defaults.setup';

describeLive('live: secure defaults (0.5.0)', () => {
	silenceLibraryLogs();

	let schema: LiveSchema;
	const logEntries: QueryLogEntry[] = [];
	const usersTable = new UsersTable();
	const postsTable = new PostsTable();
	const usersDb = new DatabaseOperations(usersDefinition);
	const ticketsDb = new DatabaseOperations(ticketsTable);

	const ids = (rows: {id?: number}[]) => rows.map((row) => row.id);
	const stored = async (id: number) => {
		const result = await schema.admin.query('SELECT name, email, "lastChangedBy" FROM users WHERE id = $1', [id]);
		return result.rows[0];
	};

	beforeAll(async () => {
		schema = await createLiveSchema([...fixtureTablesDdl, ...ticketsDdl], {
			logger: (entry) => logEntries.push(entry),
		});
		// ids 1 to 4
		await schema.admin.query(
			`INSERT INTO users (name, email) VALUES
				('Ann', 'ann@example.com'), ('Bob', 'bob@example.com'), ('Ann', 'ann.two@sample.org'), ('Carol', NULL)`
		);
		// Ann has two posts, Bob has one, the others have none.
		await schema.admin.query(
			`INSERT INTO posts ("userId", title, content) VALUES (1, 'First', 'a'), (1, 'Second', 'b'), (2, 'Hello', 'c')`
		);
		await schema.admin.query(
			`INSERT INTO tickets (status, title) VALUES ('open', 'one'), ('closed', 'two'), ('archived', 'three'), ('open', 'four')`
		);
	});

	afterAll(async () => {
		await dropLiveSchema(schema);
	});

	describe('predefined SQL is wrapped as a subquery', () => {
		type PostWithAuthor = {id: number; title: string; authorName: string};
		type UserWithCount = {id: number; name: string; postCount: number};

		it('filters a join on a column of its result', async () => {
			const rows = await usersDb
				.selectWithCustomSchema<PostWithAuthor, Record<keyof PostWithAuthor, any>>({
					allowedColumns: ['id', 'title', 'authorName'],
					predefinedSQL: {
						sqlText: `SELECT p.id, p.title, u.name AS "authorName" FROM posts p JOIN users u ON u.id = p."userId"`,
					},
					options: {where: {authorName: 'Ann', 'title.orderBy': 'DESC', limit: 5} as any},
				})
				.execute();

			expect(rows).toEqual([
				{id: 2, title: 'Second', authorName: 'Ann'},
				{id: 1, title: 'First', authorName: 'Ann'},
			]);
		});

		it('filters a GROUP BY query on an aggregated column', async () => {
			const rows = await usersDb
				.selectWithCustomSchema<UserWithCount, Record<keyof UserWithCount, any>>({
					allowedColumns: ['id', 'name', 'postCount'],
					predefinedSQL: {
						sqlText: `SELECT u.id, u.name, count(p.id)::int AS "postCount"
							FROM users u LEFT JOIN posts p ON p."userId" = u.id
							GROUP BY u.id, u.name`,
					},
					options: {where: {'postCount.in': [1, 2], 'id.orderBy': 'ASC'} as any, columnsToReturn: ['name', 'postCount']},
				})
				.execute();

			expect(rows).toEqual([
				{name: 'Ann', postCount: 2},
				{name: 'Bob', postCount: 1},
			]);
		});

		it('filters a query that has its own WHERE, ORDER BY and placeholders', async () => {
			const query = usersDb.selectWithCustomSchema<{id: number; name: string}, Record<'id' | 'name' | 'email', any>>({
				allowedColumns: ['id', 'name'],
				predefinedSQL: {
					sqlText: 'SELECT id, name, email FROM users WHERE email LIKE $1 ORDER BY id;',
					values: ['%@example.com'],
				},
				options: {where: {name: 'Ann', 'id.in': [1, 2, 3, 4]} as any},
			});

			expect(query.query.sqlText).toBe(
				'SELECT * FROM (\nSELECT id, name, email FROM users WHERE email LIKE $1 ORDER BY id\n) AS q ' +
					'WHERE "name" = $2 AND "id" = ANY($3)'
			);
			expect(await query.execute()).toEqual([{id: 1, name: 'Ann', email: 'ann@example.com'}]);
		});

		it('filters the joined fixture query, which ends in its own WHERE', async () => {
			const rows = await usersTable
				.selectUserDetails(['id', 'name', 'posts'], {
					where: {'name.like': 'A%', 'posts.null': false, 'id.orderBy': 'ASC'} as any,
					whereClause: 'u.id < 100',
				})
				.execute();

			expect(rows).toHaveLength(1);
			expect(rows[0]).toMatchObject({id: 1, name: 'Ann'});
			expect(rows[0].posts).toHaveLength(2);
		});

		it('runs predefined SQL with no filter unchanged', async () => {
			const sqlText = 'SELECT id, name FROM users WHERE id < $1 ORDER BY id DESC';
			const query = usersDb.selectWithCustomSchema<{id: number; name: string}, Record<'id' | 'name', any>>({
				allowedColumns: ['id', 'name'],
				predefinedSQL: {sqlText, values: [3]},
			});

			expect(query.query.sqlText).toBe(sqlText);
			expect(ids(await query.execute())).toEqual([2, 1]);
		});

		it('wraps predefined SQL in select, where columnsToReturn narrows the result', async () => {
			const rows = await postsTable
				.selectPosts(['id', 'title'], {where: {'id.in': [1, 3], 'id.orderBy': 'ASC'}})
				.execute();
			expect(rows).toEqual([
				{id: 1, title: 'First'},
				{id: 3, title: 'Hello'},
			]);

			const narrowed = await usersDb
				.select({
					allowedColumns: ['id', 'name'],
					predefinedSQL: {sqlText: 'SELECT * FROM users WHERE email IS NOT NULL'},
					options: {where: {name: 'Ann', 'id.orderBy': 'ASC'}, columnsToReturn: ['id']},
				})
				.execute();
			expect(narrowed).toEqual([{id: 1}, {id: 3}]);
		});
	});

	describe('logger', () => {
		it('receives the SQL text, the duration and the row count, and never a bound value', async () => {
			logEntries.length = 0;
			const secret = 'logger-secret@example.com';

			await usersTable.insertUser(['name', 'email'], {data: {name: 'Logged', email: secret}, returnField: 'id'}).execute();
			await usersTable.selectUsers(['id', 'email'], {where: {email: secret}}).execute();
			const failed = usersTable.insertUser(['name', 'email'], {data: {name: 'Logged again', email: secret}}).execute();
			await expect(failed).rejects.toHaveProperty('code', '23505');

			expect(logEntries.map((entry) => [entry.sqlText.split('\n')[0], entry.rowCount, entry.failed])).toEqual([
				['INSERT INTO users ("name", "email", "lastChangedBy")', 1, false],
				['SELECT "id", "email" FROM users WHERE "email" = $1', 1, false],
				['INSERT INTO users ("name", "email", "lastChangedBy")', null, true],
			]);
			for (const entry of logEntries) {
				expect(entry.durationMs).toEqual(expect.any(Number));
				expect(entry.slow).toBe(false);
			}
			expect(JSON.stringify(logEntries)).not.toContain(secret);
		});
	});
});
