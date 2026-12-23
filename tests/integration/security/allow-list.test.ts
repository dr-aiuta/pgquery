import {setupTests} from '../pg-lightquery/test-setup';
import {DatabaseOperations} from '../../../src/core/database-operations';
import {EnhancedTableBase} from '../../../src/core/table-base-extensions';
import {createChainedInsert} from '../../../src/chained-insert/builder';
import {QueryInputError} from '../../../src/utils/query-input-error';
import {UsersSchema} from '../../tables/definitions/users';
import {usersDefinition, postsDefinition} from '../pg-lightquery/secure-defaults.setup';

describe('Secure defaults (0.5.0)', () => {
	setupTests();

	const usersDb = new DatabaseOperations(usersDefinition);
	const postsDb = new DatabaseOperations(postsDefinition);
	const selectSql = (where: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
		usersDb.select({allowedColumns: ['id', 'name', 'email'], options: {where: where as any, ...extra}}).query;

	describe('allowedColumns is required', () => {
		const missing = /allowedColumns is required for/;

		it('throws for select, selectWithCustomSchema, insert and update without it', () => {
			expect(() => usersDb.select({} as any)).toThrow(/allowedColumns is required for select/);
			expect(() => usersDb.select({options: {where: {id: 1}}} as any)).toThrow(QueryInputError);
			expect(() => usersDb.selectWithCustomSchema({predefinedSQL: {sqlText: 'SELECT 1'}} as any)).toThrow(
				/allowedColumns is required for selectWithCustomSchema/
			);
			expect(() => usersDb.insert({options: {data: {name: 'Ann'}}} as any)).toThrow(
				/allowedColumns is required for insert/
			);
			expect(() => usersDb.update({options: {data: {name: 'Ann'}, where: {id: 1}}} as any)).toThrow(
				/allowedColumns is required for update/
			);
		});

		it("accepts '*' when it is written out", () => {
			expect(usersDb.select({allowedColumns: '*'}).query.sqlText).toBe('SELECT * FROM users ');
			expect(usersDb.insert({allowedColumns: '*', options: {data: {name: 'Ann'}}}).query.sqlText).toContain(
				'INSERT INTO users ("name", "lastChangedBy")'
			);
		});

		it('throws for every step of a chain without it', () => {
			const chain = () => createChainedInsert() as any;
			const reference = {from: 'new_user', field: 'id', to: 'userId'};

			expect(() => chain().insert('new_user', usersDb, {name: 'Ann'})).toThrow(missing);
			expect(() => chain().insert('new_user', usersDb, {name: 'Ann'}, {returnField: '*'})).toThrow(missing);
			expect(() => chain().insertWithReference('post', postsDb, {title: 'T'}, reference)).toThrow(missing);
			expect(() => chain().insertWithReferenceIf(true, 'post', postsDb, {title: 'T'}, reference)).toThrow(missing);
			expect(() => chain().update('user', usersDb, {name: 'Ann'}, {id: 1})).toThrow(missing);
			expect(() => chain().updateWithReference('post', postsDb, {title: 'T'}, {id: 1}, reference)).toThrow(missing);
			expect(() => chain().updateIf(true, 'user', usersDb, {name: 'Ann'}, {id: 1})).toThrow(missing);
			expect(() => chain().updateWithReferenceIf(true, 'post', postsDb, {title: 'T'}, {id: 1}, reference)).toThrow(
				missing
			);
		});

		it('checks nothing for a conditional step whose condition is false, because no step is added', () => {
			const chain = () => createChainedInsert() as any;
			const reference = {from: 'new_user', field: 'id', to: 'userId'};

			expect(() => chain().insertWithReferenceIf(false, 'post', postsDb, {title: 'T'}, reference)).not.toThrow();
			expect(() => chain().updateIf(false, 'user', usersDb, {name: 'Ann'}, {id: 1})).not.toThrow();
		});

		it('throws for the name-based steps of a chain without it', () => {
			class RelatedUsers extends EnhancedTableBase<UsersSchema> {
				constructor() {
					super(usersDefinition);
					this.registerRelatedTable('posts', {tableDefinition: postsDefinition});
				}
				public chain() {
					return this.createChainedInsert() as any;
				}
			}
			const related = new RelatedUsers();
			const reference = {from: 'new_user', field: 'id', to: 'userId'};

			expect(() => related.chain().insertIntoTable('post', 'posts', {title: 'T'})).toThrow(missing);
			expect(() => related.chain().insertIntoTableWithReference('post', 'posts', {title: 'T'}, reference)).toThrow(
				missing
			);
			expect(() =>
				related.chain().insertIntoTableWithReferenceIf(true, 'post', 'posts', {title: 'T'}, reference)
			).toThrow(missing);
			expect(() => related.chain().updateTable('post', 'posts', {title: 'T'}, {id: 1})).toThrow(missing);
			expect(() => related.chain().updateTableIf(true, 'post', 'posts', {title: 'T'}, {id: 1})).toThrow(missing);
			expect(() =>
				related.chain().updateTableWithReference('post', 'posts', {title: 'T'}, {id: 1}, reference)
			).toThrow(missing);
		});

		it('writes only the listed columns in a chained step', () => {
			const chain = createChainedInsert()
				.insert(
					'new_user',
					usersDb,
					{name: 'Ann', email: 'ann@example.com', lastChangedBy: 'forged'},
					{allowedColumns: ['name'], returnField: 'id'}
				)
				.insertWithReference(
					'new_post',
					postsDb,
					{title: 'Hello', content: 'World', userId: 999},
					{from: 'new_user', field: 'id', to: 'userId'},
					{allowedColumns: ['title'], returnField: 'id'}
				)
				.update('renamed', usersDb, {name: 'Bea', email: 'bea@example.com'}, {id: 7}, {allowedColumns: ['name']})
				.selectFrom('new_user')
				.build();

			const {sqlText, values} = chain.queries[0];
			expect(sqlText).toContain('INSERT INTO users ("name", "lastChangedBy")');
			expect(sqlText).toContain('INSERT INTO posts ("title", "userId")\nVALUES ($3, (SELECT "id" FROM new_user))');
			expect(sqlText).toContain('SET "name" = $4, "lastChangedBy" = $5');
			expect(sqlText).not.toContain('"email"');
			expect(sqlText).not.toContain('"content"');
			// email, content, the forged audit value and the forged userId are all dropped.
			expect(values).toEqual(['Ann', 'SERVER', 'Hello', 'Bea', 'SERVER', 7]);
		});
	});

	describe('filters fail closed', () => {
		it('throws for a key that is not on the allow-list', () => {
			expect(() => selectSql({nmae: 'Ann'})).toThrow(QueryInputError);
			expect(() => selectSql({nmae: 'Ann'})).toThrow('Unknown column in query parameters: nmae');
			// A column of the table that the allow-list leaves out is unknown too.
			expect(() => selectSql({lastChangedBy: 'SERVER'})).toThrow(
				'Unknown column in query parameters: lastChangedBy'
			);
		});

		it('drops the same key with ignoreUnknownKeys, and keeps the known ones', () => {
			const query = selectSql({nmae: 'Ann', lastChangedBy: 'SERVER', 'nmae.like': 'A%', id: 1}, {ignoreUnknownKeys: true});

			expect(query.sqlText).toBe('SELECT "id", "name", "email" FROM users WHERE "id" = $1');
			expect(query.values).toEqual([1]);
		});

		it('throws for an unknown operator, with and without ignoreUnknownKeys', () => {
			for (const key of ['age.gte', 'name.gte', 'name.like.extra', 'name.', 'name.LIKE', 'limit.max']) {
				expect(() => selectSql({[key]: 1})).toThrow(/Unknown operator in query parameters/);
				expect(() => selectSql({[key]: 1}, {ignoreUnknownKeys: true})).toThrow(QueryInputError);
			}
			// limit and offset are paging keys. A supported operator on them is rejected too.
			expect(() => selectSql({'limit.orderBy': 'ASC'})).toThrow(/limit takes no operator/);
			expect(() => selectSql({'offset.in': [1]})).toThrow(/offset takes no operator/);
		});

		it('still validates the known keys with ignoreUnknownKeys', () => {
			expect(() => selectSql({limit: 'ten'}, {ignoreUnknownKeys: true})).toThrow(/Invalid limit value/);
			expect(() => selectSql({'name.orderBy': 'UP'}, {ignoreUnknownKeys: true})).toThrow(/Invalid orderBy direction/);
		});

		it('reads .null as true for IS NULL and false for IS NOT NULL', () => {
			const isNull = 'SELECT "id", "name", "email" FROM users WHERE "email" IS NULL';
			const isNotNull = 'SELECT "id", "name", "email" FROM users WHERE "email" IS NOT NULL';

			expect(selectSql({'email.null': true}).sqlText).toBe(isNull);
			expect(selectSql({'email.null': 'true'}).sqlText).toBe(isNull);
			expect(selectSql({'email.null': false}).sqlText).toBe(isNotNull);
			expect(selectSql({'email.null': 'false'}).sqlText).toBe(isNotNull);
			expect(selectSql({'email.null': true}).values).toEqual([]);
		});

		it('throws for any other .null value', () => {
			for (const value of ['yes', 'TRUE', 1, 0, null, undefined, '']) {
				expect(() => selectSql({'email.null': value})).toThrow(/Invalid value for email.null/);
			}
		});

		it('throws for an unknown where key in an update', () => {
			const update = (where: Record<string, unknown>) =>
				usersDb.update({allowedColumns: ['name'], options: {data: {name: 'Ann'}, where: where as any}});

			expect(() => update({nmae: 'Ann'})).toThrow('Unknown column in query parameters: nmae');
			expect(() => update({'id.gte': 1})).toThrow(/Unknown operator/);
			expect(() => update({id: 1, limit: 1})).toThrow('Unknown column in query parameters: limit');
		});
	});
});
