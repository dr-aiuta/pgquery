# 🔗 Chained Insert & Update Builder

A chain sends several inserts and updates as one statement. Each step is one entry of a `WITH` list, and a step can take one column from a row that an earlier step returned.

The examples use the `users`, `posts` and `addresses` tables from [`tests/tables`](../../tests/tables). A step takes the `db` object of a table. Inside a table class that is `this.db`, and `usersDb`, `postsDb` and `addressesDb` stand for it here. A class reaches the `db` of another table through [Enhanced TableBase](enhanced-table-base.md).

```typescript
import {createChainedInsert} from 'pg-lightquery';

const userData = {name: 'Ann', email: 'ann@example.com'};
const postData = {title: 'First', content: 'Hello'};

const chain = createChainedInsert()
	.insert('new_user', usersDb, userData, {allowedColumns: ['name', 'email']})
	.insertWithReference('user_post', postsDb, postData, {from: 'new_user', field: 'id', to: 'userId'}, {
		allowedColumns: ['title', 'content'],
	})
	.selectFrom('new_user')
	.build();

console.log(chain.queries[0].sqlText);
// WITH new_user AS (
//   INSERT INTO users ("name", "email", "lastChangedBy")
// VALUES ($1, $2, $3)
// RETURNING *
// ),
// user_post AS (
//   INSERT INTO posts ("title", "content", "userId")
// VALUES ($4, $5, (SELECT "id" FROM new_user))
// RETURNING *
// )
// SELECT * FROM new_user;

const [result] = await chain.execute();
// result.rows holds the rows of the final SELECT
```

## Steps

Every step takes a name, a table, its `data` and its options. An update step also takes `where`.

- `allowedColumns` is required in the options of every step since 0.5.0. Keys of `data` outside it are dropped, as in [Writes](writes.md#allowedcolumns-for-writes).
- A step returns `*` unless `returnField` names its columns. A later step can only read a field that the earlier step returns.
- An insert step takes `onConflict`. Every step takes `idUser`.
- `insertWithReferenceIf`, `updateIf` and `updateWithReferenceIf` take a condition first. The step is added only when it is true.
- The `WITH` list holds the insert steps first and the update steps after them, whatever the order of the calls.

```typescript
// A conditional insert, and columns for the final SELECT
createChainedInsert()
	.insert('new_user', usersDb, userData, {allowedColumns: ['name', 'email']})
	.insertWithReferenceIf(hasAddress, 'user_address', addressesDb, addressData, {from: 'new_user', field: 'id', to: 'userId'}, {
		allowedColumns: ['street', 'neighborhood', 'city'],
	})
	.selectFrom('new_user', ['id', 'name'])
	.build();

// Updates only
createChainedInsert()
	.update('updated_user', usersDb, {name: 'Updated Name'}, {id: userId}, {allowedColumns: ['name']})
	.update('updated_post', postsDb, {title: 'Updated Title'}, {id: postId}, {allowedColumns: ['title']})
	.selectFrom('updated_user')
	.build();
```

## Names

Since 0.5.0. A chain writes four kinds of name into the SQL text: the name of a step, the `from` and the `field` of a reference, and the columns of `selectFrom`. Each must be a plain identifier: the letters `a` to `z` in either case, digits and underscores, not starting with a digit.

Anything else throws `QueryInputError` when the step is added, for example `Invalid step name: new user. Expected letters, digits and underscores, not starting with a digit.` Before 0.5.0 a name was written as given.

## `selectFrom`

`selectFrom(name, columns)` sets the final `SELECT`. Without it the chain selects `*` from its first step.

`columns` is `'*'`, one column name or an array of names. Each name is written in double quotes, so `selectFrom('new_user', ['id', 'name'])` ends the statement with `SELECT "id", "name" FROM new_user;`. Since 0.5.0 free text such as `'id, name'` throws, and so does an expression.

## References

A reference `{from, field, to}` gives the column `to` of the step's table the value of `field` in the row that the step `from` returned. It is written as a subquery where a placeholder would stand, and binds no value.

```typescript
// An update that takes a column from an insert of the same chain
const mixed = createChainedInsert()
	.insert('new_user', usersDb, userData, {allowedColumns: ['name', 'email']})
	.updateWithReference(
		'moved_post',
		postsDb,
		{content: 'Moved to the new user'},
		{id: postId},
		{from: 'new_user', field: 'id', to: 'userId'},
		{allowedColumns: ['content']}
	)
	.selectFrom('new_user')
	.build();
// ...
// moved_post AS (
//   UPDATE posts
// SET "content" = $4, "userId" = (SELECT "id" FROM new_user)
// WHERE "id" = $5
// RETURNING *
// )
// SELECT * FROM new_user;
```

- `to` must be a column of the table definition. Since 0.5.0 anything else throws `Invalid reference target: <to>. Expected a column of the table definition.`
- The referenced column is always written, even when the step's `allowedColumns` leaves it out. A value for that column in `data` gives way to the reference.
- A step takes one reference.
- An update step may hold the referenced column alone. Pass `{}` as `data` and `[]` as `allowedColumns`.
- `onConflict` works on `insertWithReference` since 0.5.0. Before, the clause was left out in silence. On conflict the referenced column is rewritten like the other columns, unless it is a key or a target column.
- A table name with a schema, such as `archive.posts`, works in a step with a reference since 0.5.0.

## Limits and failure modes

- `build()` on a chain with no step throws `No insert or update steps defined`.
- Each step is checked like an insert or an update of its own. A step with no reference whose `data` yields no column throws, and so does a bad `returnField`. See [Writes](writes.md#limits-and-failure-modes).
- `execute()` sends the chain as one statement inside a transaction. See [Transactions and chains](transactions-and-chains.md).
