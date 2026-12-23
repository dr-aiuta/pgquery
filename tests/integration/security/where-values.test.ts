import {setupTests} from '../pg-lightquery/test-setup';
import {DatabaseOperations} from '../../../src/core/database-operations';
import {QueryInputError} from '../../../src/utils/query-input-error';
import {usersDefinition} from '../pg-lightquery/secure-defaults.setup';

// A where value that would add no condition must not make its filter vanish.
describe('Security - where values that give no condition', () => {
	setupTests();

	const usersDb = new DatabaseOperations(usersDefinition);
	const select = (where: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
		usersDb.select({allowedColumns: ['id', 'name', 'email', 'createdAt'], options: {where: where as any, ...extra}});
	const update = (where: Record<string, unknown>) =>
		usersDb.update({allowedColumns: ['name'], options: {data: {name: 'Ann'}, where: where as any}});

	it.each([
		['an empty object', {}],
		['an empty array', []],
		['an object with no own key', new Map([['id', 1]])],
	])('throws in select for %s as a plain value', (_what, value) => {
		expect(() => select({name: 'Ann', id: value})).toThrow(QueryInputError);
		expect(() => select({name: 'Ann', id: value})).toThrow('Invalid value for id');
	});

	it('throws in select with ignoreUnknownKeys too, because the column is known', () => {
		expect(() => select({name: 'Ann', id: {}}, {ignoreUnknownKeys: true})).toThrow(QueryInputError);
	});

	it.each([
		['an empty object', {}],
		['an empty array', []],
	])('throws in update for %s, where the other condition alone would widen the update', (_what, value) => {
		expect(() => update({name: 'Ann', id: value})).toThrow(QueryInputError);
		expect(() => update({id: value})).toThrow(QueryInputError);
	});

	it('compares a Date as a bound value', () => {
		const day = new Date('2026-01-02T03:04:05.000Z');

		const query = select({name: 'Ann', createdAt: day}).query;
		expect(query.sqlText).toBe(
			'SELECT "id", "name", "email", "createdAt" FROM users WHERE "name" = $1 AND "createdAt" = $2'
		);
		expect(query.values).toEqual(['Ann', day]);

		const updateQuery = update({createdAt: day}).query;
		expect(updateQuery.sqlText).toContain('WHERE "createdAt" = $3');
		expect(updateQuery.values).toEqual(['Ann', 'SERVER', day]);
	});

	it('still filters on the keys of a JSON value that has keys', () => {
		const query = select({name: {first: 'Ann'}}).query;
		expect(query.sqlText).toContain('WHERE "name" ->> $1 = $2');
		expect(query.values).toEqual(['first', 'Ann']);
	});
});
