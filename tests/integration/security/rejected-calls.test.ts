import {setupTests} from '../pg-lightquery/test-setup';
import {DatabaseOperations} from '../../../src/core/database-operations';
import {QueryInputError} from '../../../src/utils/query-input-error';
import {usersDefinition, postsDefinition} from '../pg-lightquery/secure-defaults.setup';

// Calls that would run a statement the caller did not ask for. Each throws before a query is built.
describe('Security - calls that are rejected before a query is built', () => {
	setupTests();

	// users has a lastChangedBy column, which the library writes by itself. posts has none.
	const usersDb = new DatabaseOperations(usersDefinition);
	const postsDb = new DatabaseOperations(postsDefinition);
	const eventsDb = new DatabaseOperations({
		tableName: 'events',
		schema: {columns: {kind: {type: 'TEXT'}, payload: {type: 'TEXT'}}},
	});
	const throwsInputError = (run: () => unknown, message: string | RegExp) => {
		expect(run).toThrow(QueryInputError);
		expect(run).toThrow(message);
	};

	describe('a write with no column from its data', () => {
		const insertMessage = 'No valid columns provided for insert operation.';
		const updateMessage = 'No valid columns provided for update operation.';

		it('throws for an insert whose keys were all dropped, with or without lastChangedBy', () => {
			throwsInputError(
				() => usersDb.insert({allowedColumns: ['name'], options: {data: {email: 'a@example.com'}}}),
				insertMessage
			);
			throwsInputError(
				() => usersDb.insert({allowedColumns: '*', options: {data: {nmae: 'Ann'} as any}}),
				insertMessage
			);
			throwsInputError(
				() => postsDb.insert({allowedColumns: ['title'], options: {data: {content: 'C'}}}),
				insertMessage
			);
		});

		it('still inserts a row for empty data, with lastChangedBy when the table has it', () => {
			const insert = usersDb.insert({allowedColumns: '*', options: {data: {}}}).query;

			expect(insert.sqlText).toBe('INSERT INTO users ("lastChangedBy")\nVALUES ($1)\n;');
			expect(insert.values).toEqual(['SERVER']);
		});

		it('throws for an update with no column from its data, with or without lastChangedBy', () => {
			const where = {id: 1};

			throwsInputError(() => usersDb.update({allowedColumns: ['name'], options: {data: {}, where}}), updateMessage);
			throwsInputError(
				() => usersDb.update({allowedColumns: ['name'], options: {data: {email: 'a@example.com'}, where}}),
				updateMessage
			);
			throwsInputError(() => postsDb.update({allowedColumns: ['title'], options: {data: {}, where}}), updateMessage);
		});
	});

	describe('a call with no input', () => {
		it.each(['select', 'selectWithCustomSchema', 'insert', 'update'] as const)('throws for %s()', (method) => {
			throwsInputError(() => (usersDb as any)[method](), `allowedColumns is required for ${method}`);
		});

		it('throws for an insert or an update without data', () => {
			throwsInputError(() => usersDb.insert({allowedColumns: ['name']} as any), 'data is required for insert');
			throwsInputError(
				() => usersDb.update({allowedColumns: ['name'], options: {where: {id: 1}}} as any),
				'data is required for update'
			);
		});
	});

	describe('an upsert on a table with no primary key', () => {
		it('throws for onConflict: true, where the insert used to lose its conflict clause', () => {
			throwsInputError(
				() => eventsDb.insert({allowedColumns: ['kind'], options: {data: {kind: 'a'}, onConflict: true}}),
				'Invalid onConflict'
			);
		});

		it('accepts a named target', () => {
			const upsert = eventsDb.insert({
				allowedColumns: ['kind', 'payload'],
				options: {data: {kind: 'a', payload: 'p'}, onConflict: {target: ['kind']}},
			}).query;

			expect(upsert.sqlText).toContain('ON CONFLICT ("kind") DO UPDATE SET "payload" = EXCLUDED."payload"');
		});
	});

	describe('a sort key in the where of an update', () => {
		it('throws, alone or beside a filter', () => {
			const update = (where: Record<string, unknown>) => () =>
				postsDb.update({allowedColumns: ['title'], options: {data: {title: 'T'}, where: where as any}});

			throwsInputError(update({'title.orderBy': 'ASC'}), 'Invalid where key for update: title.orderBy');
			throwsInputError(update({id: 1, 'title.orderBy': 'ASC'}), 'Invalid where key for update: title.orderBy');
		});
	});

	describe('a select with no column to return', () => {
		const predefinedSQL = {sqlText: 'SELECT id, title FROM posts'};

		it('throws for an empty column list', () => {
			throwsInputError(() => postsDb.select({allowedColumns: []}), 'No column to return');
			throwsInputError(
				() => postsDb.select({allowedColumns: '*', options: {columnsToReturn: []}}),
				'No column to return'
			);
			throwsInputError(
				() => postsDb.selectWithCustomSchema({allowedColumns: '*', predefinedSQL, options: {columnsToReturn: []}}),
				'No column to return'
			);
		});

		it('accepts an empty allow-list when the columns to return are named', () => {
			const query = postsDb.select({allowedColumns: [], options: {columnsToReturn: '*'}}).query;

			expect(query.sqlText.trim()).toBe('SELECT * FROM posts');
		});
	});
});
