# Writes: insert, upsert and update

`insert` and `update` build one statement from a `data` object. `allowedColumns` decides which keys of that object may be written. Values are bound as parameters. `returnField` asks for columns of the written rows.

The examples use the `users` table from [`tests/tables`](../../tests/tables). There, `usersTable.insertUser(allowedColumns, options)` and `usersTable.updateUser(allowedColumns, options)` are thin wrappers around `insert` and `update`.

## Minimal example

```typescript
const [inserted] = await usersTable
	.insertUser(['name', 'email'], {
		data: {name: 'John Doe', email: 'john.doe@example.com'},
		returnField: 'id',
	})
	.execute();

const updated = await usersTable
	.updateUser(['name'], {
		data: {name: 'John Updated'},
		where: {id: inserted.id},
		returnField: 'id',
	})
	.execute();
// [{id: inserted.id}]
```

## `allowedColumns` for writes

Since 0.5.0 `allowedColumns` has no default. Every write names its columns, or writes `'*'` out.

A key of `data` outside `allowedColumns` is dropped. It is not an error. This lets you pass an object with extra keys, and the list is the guard. A key that is no column of the table is dropped the same way.

```typescript
const update = usersTable.updateUser(['name'], {
	data: {name: 'Ann', email: null},
	where: {id: 1},
});
// UPDATE users
// SET "name" = $1, "lastChangedBy" = $2
// WHERE "id" = $3;
```

Pass a list whenever the object comes from outside your code, such as a request body. Pass `'*'` only when your own code builds the object.

The same rule holds for every step of a chained insert. Each step takes its own `allowedColumns`. The column that a step takes from an earlier step is always written. See [Chained builder: references](chained-builder.md#references).

## `null` and `undefined`

Since 0.5.0 a `null` value writes `NULL`. Only `undefined` is skipped. Before 0.5.0 both were skipped, so a column could not be cleared.

```typescript
// null clears the column
usersTable.updateUser(['name', 'email'], {data: {email: null}, where: {id: 1}});
// UPDATE users
// SET "email" = $1, "lastChangedBy" = $2
// WHERE "id" = $3;
// values: [null, 'SERVER', 1]

// undefined leaves it alone
usersTable.updateUser(['name', 'email'], {data: {name: 'Ann', email: undefined}, where: {id: 1}});
// SET "name" = $1, "lastChangedBy" = $2
```

In an insert, `null` is written as `NULL` too. The column default then does not apply. Leave the key out, or pass `undefined`, to get the default.

### `WriteData`

Since 0.5.0. `WriteData<T>` is the type of `data` in `insert`, `update` and every chain step. It is the row type with every key optional and `null` accepted for every column. Type the `data` parameter of your own methods with it, as the `UsersTable` fixture does.

```typescript
import {WriteData} from 'pg-lightquery';

const data: WriteData<typeof usersColumns> = {name: 'Ann', email: null};
usersTable.updateUser(['name', 'email'], {data, where: {id: 1}});
// SET "name" = $1, "email" = $2, "lastChangedBy" = $3
// values: ['Ann', null, 'SERVER', 1]
```

The row type, `SchemaToData`, is unchanged. A `TEXT` column is still `string` there, so a parameter typed `Partial<SchemaToData<...>>` rejects `null`.

## Upserts

`onConflict` turns an insert into an upsert.

| `onConflict` | Conflict target | Since |
|---|---|---|
| `false`, or left out | none. A plain insert. | |
| `true` | the primary key columns of the table definition. A definition with no primary key throws. | throws since 0.5.0 |
| `{target: ['email']}` | the named columns. They must have a unique constraint in the database. | 0.5.0 |

```typescript
// inside a table class
const upsert = this.insert({
	allowedColumns: ['name', 'email'],
	options: {
		data: {name: 'Second name', email: 'upsert@example.com'},
		onConflict: {target: ['email']},
		returnField: ['id', 'name'],
	},
});
// INSERT INTO users ("name", "email", "lastChangedBy")
// VALUES ($1, $2, $3) ON CONFLICT ("email") DO UPDATE SET "name" = EXCLUDED."name"
// RETURNING "id", "name";
```

On conflict the row is updated with the other columns of `data`. The target columns and the primary key columns are never rewritten.

When `data` holds nothing but target and key columns, there is nothing to update. The statement then ends in `ON CONFLICT (...) DO NOTHING`. It succeeds and returns no row for a conflicting insert. Since 0.4.7.

Every column of a composite target is quoted on its own. Since 0.4.7.

An insert with empty `data` inserts a row of defaults. On a table without `lastChangedBy` the statement is `INSERT INTO ... DEFAULT VALUES`, since 0.4.7. On a table with it, the statement starts with `INSERT INTO users ("lastChangedBy")` and writes that column alone.

An insert whose `data` has keys, none of which yields a column, throws `No valid columns provided for insert operation.` An update with no column from its `data` throws `No valid columns provided for update operation.` `lastChangedBy` is written by the library, so it does not count. Before 0.5.0 a table with that column got it written alone in both cases.

## `returnField`

| Value | SQL |
|---|---|
| left out | no `RETURNING` clause. `execute()` resolves to an empty array. |
| `'*'` | `RETURNING *` |
| `'id'` | `RETURNING "id"` |
| `['id', 'name']` | `RETURNING "id", "name"` |

Since 0.4.7 a name must be a column of the table definition. Anything else throws.

## Update safety

`update` needs a `where` object. An empty one throws, unless `allowUpdateAll: true` is set.

`where` may use any column of the table definition, with the filter operators of [Filters](filters.md#operators): `.not`, `.like`, `.in`, `.null`, `.startDate` and `.endDate`. `allowedColumns` governs only what is written. A key that is not a column throws, and `update` has no `ignoreUnknownKeys`.

An update takes filters only. Since 0.5.0 a sort key throws `Invalid where key for update: <key>. An update takes filters, not a sort key.`, and `limit` and `offset` throw `Unknown column in query parameters: limit`.

Since 0.5.0 `update` takes no `predefinedSQL`. PostgreSQL rejects two commands in one prepared statement, so that option never worked.

## The `lastChangedBy` convention

A table whose definition has a column named `lastChangedBy` gets it written on every insert and every update. The value is the `idUser` option, and `'SERVER'` when `idUser` is left out.

```typescript
await usersTable
	.updateUser(['name', 'email'], {data: {email: null}, where: {id}, idUser: 'editor'})
	.execute();
// the row now has lastChangedBy = 'editor'
```

- The column is written whatever `allowedColumns` says. A `lastChangedBy` key in `data` is not the source of the value. With a list that leaves the column out, such a key is dropped.
- A table without that column is not affected.
- An upsert that updates an existing row does not rewrite `lastChangedBy`.

## Options

`insert`:

| Option | Meaning |
|---|---|
| `data` | the values to write, by column name |
| `returnField` | the columns to return |
| `onConflict` | see Upserts |
| `idUser` | the value for `lastChangedBy` |

`update`:

| Option | Meaning |
|---|---|
| `data` | the values to write, by column name |
| `where` | which rows to update. Required. |
| `returnField` | the columns to return |
| `idUser` | the value for `lastChangedBy` |
| `allowUpdateAll` | allows an update with an empty `where` |

## Limits and failure modes

- Bad input throws `QueryInputError` when the query is built: a missing `allowedColumns` or `data`, a column in `allowedColumns` that the definition lacks, a bad `returnField`, a bad `onConflict` target, `onConflict: true` with no primary key, an empty `where`, a sort or paging key in the `where` of an update, an insert whose data has keys and yields no column, or an update with no column left to write.
- Errors from PostgreSQL pass through unchanged, with their `code`. A unique violation has code `23505`.
- `onConflict: {target}` needs a unique constraint or unique index on exactly those columns. Without one, PostgreSQL rejects the statement with code `42P10`.
- A `null` for a `NOT NULL` column is rejected by PostgreSQL with code `23502`, even when the column has a default.
- A `lastChangedBy` key in `data` that passes `allowedColumns` puts the column into the statement twice, and PostgreSQL rejects it. Set the value with `idUser`.
- One call writes one row. There is no multi-row insert.
