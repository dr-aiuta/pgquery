import {DatabaseError} from 'pg';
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

	describe('null writes NULL', () => {
		it('clears a column with null in an update, and leaves it alone with undefined', async () => {
			const [inserted] = await usersTable
				.insertUser(['name', 'email'], {data: {name: 'Dora', email: 'dora@example.com'}, returnField: 'id'})
				.execute();
			const id = inserted.id as number;

			await usersTable.updateUser(['name', 'email'], {data: {name: 'Dora B', email: undefined}, where: {id}}).execute();
			expect(await stored(id)).toEqual({name: 'Dora B', email: 'dora@example.com', lastChangedBy: 'SERVER'});

			await usersTable
				.updateUser(['name', 'email'], {data: {email: null}, where: {id}, idUser: 'editor'})
				.execute();
			expect(await stored(id)).toEqual({name: 'Dora B', email: null, lastChangedBy: 'editor'});
		});

		it('writes NULL with null in an insert, where undefined leaves the column default', async () => {
			const [withNull] = await usersTable
				.insertUser(['name', 'email'], {data: {name: 'Eve', email: null}, returnField: 'id'})
				.execute();
			expect(await stored(withNull.id as number)).toMatchObject({name: 'Eve', email: null});

			// createdAt has a default and is NOT NULL. undefined keeps the default.
			const [withDefault] = await usersTable
				.insertUser(['name', 'createdAt'], {data: {name: 'Fay', createdAt: undefined}, returnField: 'createdAt'})
				.execute();
			expect(withDefault.createdAt).toBeInstanceOf(Date);

			// null is written as NULL, so the default no longer applies and the constraint rejects it.
			const rejected = usersTable
				.insertUser(['name', 'createdAt'], {data: {name: 'Gus', createdAt: null}})
				.execute();
			await expect(rejected).rejects.toBeInstanceOf(DatabaseError);
			await expect(rejected).rejects.toHaveProperty('code', '23502');
		});
	});

	describe('upsert with a conflict target', () => {
		it('upserts on a unique column that is not the primary key', async () => {
			const upsert = (name: string) =>
				usersDb
					.insert({
						allowedColumns: ['name', 'email'],
						options: {data: {name, email: 'upsert@example.com'}, onConflict: {target: ['email']}, returnField: ['id', 'name']},
					})
					.execute();

			const [first] = await upsert('First name');
			const [second] = await upsert('Second name');

			expect(second).toEqual({id: first.id, name: 'Second name'});
			const count = await schema.admin.query(`SELECT count(*)::int AS count FROM users WHERE email = 'upsert@example.com'`);
			expect(count.rows).toEqual([{count: 1}]);
		});

		it('takes the primary key as a named target and rewrites only the other columns', async () => {
			const upsertStatus = () =>
				ticketsDb
					.insert({
						allowedColumns: ['id', 'status'],
						options: {data: {id: 1, status: 'closed'}, onConflict: {target: ['id']}, returnField: '*'},
					})
					.execute();

			// The row with id 1 exists and is open. Its title is not in the data, so it stays.
			expect(await upsertStatus()).toEqual([{id: 1, status: 'closed', title: 'one'}]);
			await schema.admin.query(`UPDATE tickets SET status = 'open' WHERE id = 1`);
		});

		it('fails in PostgreSQL when the target has no unique constraint', async () => {
			const upsert = usersDb
				.insert({
					allowedColumns: ['name', 'email'],
					options: {data: {name: 'Ann', email: 'no-constraint@example.com'}, onConflict: {target: ['name']}},
				})
				.execute();

			// 42P10: there is no unique or exclusion constraint matching the ON CONFLICT specification
			await expect(upsert).rejects.toHaveProperty('code', '42P10');
		});
	});
});
