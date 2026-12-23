import {setupTests} from '../pg-lightquery/test-setup';
import {DatabaseOperations} from '../../../src/core/database-operations';
import {createChainedInsert} from '../../../src/chained-insert/builder';
import {QueryInputError} from '../../../src/utils/query-input-error';
import {usersDefinition, postsDefinition} from '../pg-lightquery/secure-defaults.setup';

// The names of a chain are written into the SQL text. Each one is checked before a step is added.
describe('Security - names of a chain', () => {
	setupTests();

	const usersDb = new DatabaseOperations(usersDefinition);
	const postsDb = new DatabaseOperations(postsDefinition);
	const hostileName = 'x AS (SELECT 1), y';
	const hostileQuoted = 'id" FROM users; --';
	const lists = {users: {allowedColumns: ['name' as const]}, posts: {allowedColumns: ['title' as const]}};
	const start = () => createChainedInsert().insert('new_user', usersDb, {name: 'Ann'}, lists.users);
	const reference = {from: 'new_user', field: 'id', to: 'userId' as const};

	it.each([
		['insert', () => createChainedInsert().insert(hostileName, usersDb, {name: 'Ann'}, lists.users)],
		[
			'insertWithReference',
			() => start().insertWithReference(hostileName, postsDb, {title: 'T'}, reference, lists.posts),
		],
		['update', () => start().update(hostileName, usersDb, {name: 'Bea'}, {id: 1}, lists.users)],
		[
			'updateWithReference',
			() => start().updateWithReference(hostileName, postsDb, {title: 'T'}, {id: 1}, reference, lists.posts),
		],
		['selectFrom', () => start().selectFrom(hostileName)],
	])('throws for a step name that is not a plain identifier in %s', (_method, run) => {
		expect(run).toThrow(QueryInputError);
		expect(run).toThrow('Invalid step name');
	});

	it.each([
		['from', {...reference, from: hostileName}, 'Invalid step name'],
		['field', {...reference, field: hostileQuoted}, 'Invalid reference field'],
		['to, a hostile name', {...reference, to: hostileQuoted as any}, 'Invalid reference target'],
		['to, a name outside the table definition', {...reference, to: 'nope' as any}, 'Invalid reference target'],
	])('throws for a reference whose %s is not accepted', (_part, badReference, message) => {
		const insert = () => start().insertWithReference('new_post', postsDb, {title: 'T'}, badReference, lists.posts);
		const update = () =>
			start().updateWithReference('moved_post', postsDb, {title: 'T'}, {id: 1}, badReference, lists.posts);

		expect(insert).toThrow(QueryInputError);
		expect(insert).toThrow(message);
		expect(update).toThrow(QueryInputError);
		expect(update).toThrow(message);
	});

	it.each([
		['an expression', 'id, (SELECT count(*) FROM users)'],
		['a name with a quote', hostileQuoted],
		['a list that holds one bad name', ['id', hostileQuoted]],
		['an empty list', []],
		['a number', 42],
	])('throws for selectFrom columns that are %s', (_what, columns) => {
		expect(() => start().selectFrom('new_user', columns as any)).toThrow(QueryInputError);
		expect(() => start().selectFrom('new_user', columns as any)).toThrow('Invalid selectFrom column');
	});

	it("accepts '*', one name or a list of names in selectFrom, and quotes the names", () => {
		const finalSelect = (columns?: string | string[]) =>
			start().selectFrom('new_user', columns).build().queries[0].sqlText.split('\n').pop();

		expect(finalSelect()).toBe('SELECT * FROM new_user;');
		expect(finalSelect('*')).toBe('SELECT * FROM new_user;');
		expect(finalSelect('id')).toBe('SELECT "id" FROM new_user;');
		expect(finalSelect(['id', 'createdAt'])).toBe('SELECT "id", "createdAt" FROM new_user;');
	});

	it('writes the checked names into the statement, and binds every value', () => {
		const {sqlText, values} = start()
			.insertWithReference('new_post', postsDb, {title: hostileQuoted}, reference, lists.posts)
			.build().queries[0];

		expect(sqlText).toContain('new_post AS (');
		expect(sqlText).toContain('(SELECT "id" FROM new_user)');
		expect(sqlText).not.toContain(hostileQuoted);
		expect(values).toEqual(['Ann', 'SERVER', hostileQuoted]);
	});
});
