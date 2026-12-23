import {DatabaseOperations} from '../../../src/core/database-operations';
import {QueryLogEntry} from '../../../src/connection/postgres-connection';
import {QueryInputError} from '../../../src/utils/query-input-error';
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
} from './live-setup';
import {usersDefinition, PublicUsersTable} from './secure-defaults.setup';

describeLive('live: secure defaults (0.5.0)', () => {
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

	describe('in', () => {
		const selectIn = (value: unknown) =>
			usersTable.selectUsers(['id', 'name', 'email'], {where: {'id.in': value, 'id.orderBy': 'ASC'} as any}).execute();

		it('returns no rows for an empty list', async () => {
			expect(await selectIn([])).toEqual([]);
			expect(await selectIn('')).toEqual([]);
		});

		it('matches a list of integers', async () => {
			expect(ids(await selectIn([1, 3]))).toEqual([1, 3]);
			expect(ids(await selectIn('2,4'))).toEqual([2, 4]);
		});

		it('matches a list of strings', async () => {
			const rows = await usersTable
				.selectUsers(['id', 'name', 'email'], {
					where: {'email.in': ['bob@example.com', 'ann.two@sample.org', 'nobody@example.com'], 'id.orderBy': 'ASC'},
				})
				.execute();
			expect(ids(rows)).toEqual([2, 3]);
		});

		it('matches a list of enum values', async () => {
			const rows = await ticketsDb
				.select({allowedColumns: ['id', 'status'], options: {where: {'status.in': ['open', 'archived'], 'id.orderBy': 'ASC'}}})
				.execute();
			expect(rows.map((row) => [row.id, row.status])).toEqual([
				[1, 'open'],
				[3, 'archived'],
				[4, 'open'],
			]);

			const none = await ticketsDb.select({allowedColumns: ['id', 'status'], options: {where: {'status.in': []}}}).execute();
			expect(none).toEqual([]);
		});

		it('updates no row for an empty list', async () => {
			const updated = await usersDb
				.update({allowedColumns: ['name'], options: {data: {name: 'Nobody'}, where: {'id.in': []}, returnField: 'id'}})
				.execute();
			expect(updated).toEqual([]);
		});
	});

	describe('filters fail closed', () => {
		it('reads .null as a boolean', async () => {
			const select = (value: unknown) =>
				usersTable.selectUsers(['id', 'email'], {where: {'email.null': value, 'id.in': [1, 2, 3, 4]} as any}).execute();

			expect(ids(await select(true))).toEqual([4]);
			expect(ids(await select(false)).sort()).toEqual([1, 2, 3]);
		});

		it('compares a Date with a timestamp column', async () => {
			// A JavaScript Date carries milliseconds and NOW() stores microseconds, so the stored value is cut to match.
			await schema.admin.query(`UPDATE users SET "createdAt" = date_trunc('milliseconds', "createdAt") WHERE id = 2`);
			const [{createdAt}] = await usersTable.selectUsers(['id', 'createdAt'], {where: {id: 2}}).execute();
			const select = (value: Date) => usersTable.selectUsers(['id', 'createdAt'], {where: {id: 2, createdAt: value}});

			expect(ids(await select(createdAt as Date).execute())).toEqual([2]);
			expect(ids(await select(new Date('2001-02-03T04:05:06.000Z')).execute())).toEqual([]);
		});

		it('throws for an unknown key when the query is built, before anything is sent', () => {
			expect(() => usersTable.selectUsers(['id', 'name'], {where: {nmae: 'Ann'} as any})).toThrow(QueryInputError);
		});

		it('passes request input through an explicit list, ignoring unknown parameters', async () => {
			const publicUsers = new PublicUsersTable();

			const rows = await publicUsers
				.listUsers({name: 'Ann', 'id.orderBy': 'DESC', limit: '10', utm_source: 'newsletter', lastChangedBy: 'x'})
				.execute();
			expect(rows).toEqual([
				{id: 3, name: 'Ann'},
				{id: 1, name: 'Ann'},
			]);

			expect(() => publicUsers.listUsers({limit: '101'})).toThrow(QueryInputError);
		});
	});
});
