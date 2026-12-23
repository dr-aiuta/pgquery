import {setupTests} from '../pg-lightquery/test-setup';
import {createChainedInsert} from '../../../src/chained-insert/builder';
import {DatabaseOperations} from '../../../src/core/database-operations';
import {postsColumns} from '../../tables/definitions/posts';
import {usersTableDef, postsTableDef} from './chained-insert-builder.setup';

// A step that takes one column from an earlier step is built like any other write.
describe('ChainedInsertBuilder - steps with a reference', () => {
	setupTests();

	const usersDb = new DatabaseOperations(usersTableDef);
	const postsDb = new DatabaseOperations(postsTableDef);
	const reference = {from: 'new_user', field: 'id', to: 'userId' as const};
	const start = () => createChainedInsert().insert('new_user', usersDb, {name: 'Ann'}, {allowedColumns: ['name']});
	const stepSql = (sqlText: string, name: string) => sqlText.split(`${name} AS (\n  `)[1].split('\n)')[0];

	it('keeps ON CONFLICT on an insert step, and rewrites the referenced column on conflict', () => {
		const {sqlText, values} = start()
			.insertWithReference('new_post', postsDb, {id: 7, title: 'T'}, reference, {
				allowedColumns: ['id', 'title'],
				onConflict: true,
			})
			.build().queries[0];

		expect(stepSql(sqlText, 'new_post')).toBe(
			'INSERT INTO posts ("id", "title", "userId")\n' +
				'VALUES ($3, $4, (SELECT "id" FROM new_user)) ' +
				'ON CONFLICT ("id") DO UPDATE SET "title" = EXCLUDED."title", "userId" = EXCLUDED."userId"\n' +
				'RETURNING *'
		);
		expect(values).toEqual(['Ann', 'SERVER', 7, 'T']);
	});

	it('keeps a named conflict target on an insert step', () => {
		const {sqlText} = start()
			.insertWithReference('new_post', postsDb, {title: 'T', content: 'C'}, reference, {
				allowedColumns: ['title', 'content'],
				onConflict: {target: ['title']},
			})
			.build().queries[0];

		expect(stepSql(sqlText, 'new_post')).toContain(
			'ON CONFLICT ("title") DO UPDATE SET "content" = EXCLUDED."content", "userId" = EXCLUDED."userId"'
		);
	});

	it('does nothing on conflict when the referenced column is the conflict target', () => {
		const {sqlText} = start()
			.insertWithReference('new_post', postsDb, {}, reference, {allowedColumns: [], onConflict: {target: ['userId']}})
			.build().queries[0];

		expect(stepSql(sqlText, 'new_post')).toBe(
			'INSERT INTO posts ("userId")\nVALUES ((SELECT "id" FROM new_user)) ON CONFLICT ("userId") DO NOTHING\nRETURNING *'
		);
	});

	it('builds a step with a reference for a table name with a schema', () => {
		const archiveDb = new DatabaseOperations({tableName: 'archive.posts', schema: {columns: postsColumns}});

		const {sqlText} = start()
			.insertWithReference('new_post', archiveDb, {title: 'T'}, reference, {allowedColumns: ['title']})
			.updateWithReference('moved', archiveDb, {title: 'U'}, {id: 1}, reference, {allowedColumns: ['title']})
			.build().queries[0];

		expect(stepSql(sqlText, 'new_post')).toContain('INSERT INTO archive.posts ("title", "userId")');
		expect(stepSql(sqlText, 'moved')).toContain('UPDATE archive.posts');
	});

	it('writes the referenced column alone in an update step that has no other column', () => {
		const {sqlText, values} = start()
			.updateWithReference('moved', postsDb, {}, {id: 5}, reference, {allowedColumns: []})
			.build().queries[0];

		expect(stepSql(sqlText, 'moved')).toBe(
			'UPDATE posts\nSET "userId" = (SELECT "id" FROM new_user)\nWHERE "id" = $3\nRETURNING *'
		);
		expect(values).toEqual(['Ann', 'SERVER', 5]);
	});

	it('numbers the placeholders across steps without a gap for a reference', () => {
		const {sqlText, values} = start()
			.insertWithReference('new_post', postsDb, {title: 'T', content: 'C'}, reference, {
				allowedColumns: ['title', 'content'],
			})
			.updateWithReference('moved', postsDb, {title: 'U'}, {id: 9}, reference, {allowedColumns: ['title']})
			.build().queries[0];

		expect(stepSql(sqlText, 'new_post')).toContain('VALUES ($3, $4, (SELECT "id" FROM new_user))');
		expect(stepSql(sqlText, 'moved')).toContain(
			'SET "title" = $5, "userId" = (SELECT "id" FROM new_user)\nWHERE "id" = $6'
		);
		expect(values).toEqual(['Ann', 'SERVER', 'T', 'C', 'U', 9]);
	});
});
