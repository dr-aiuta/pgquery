# Upgrading from 0.0.x: the old API and the new one

Part of [Upgrading from 0.0.x](from-0.0.x.md).

## How the old API maps to the new one

Each row was checked against the 0.0.19 source.

| 0.0.x | 0.5.0 |
|---|---|
| `new DatabaseManager(dbConfig, modelsConfig)` | `PostgresConnection.initialize(dbConfig)` once, plus one table class per model |
| one entry of `modelsConfig`, with `tableName` and `schema` | one table definition, `{tableName, schema: {columns}}`, and one class that extends `TableBase` |
| a query with `type: 'select'` and SQL such as `SELECT * FROM users` | a method that calls `this.select({allowedColumns, options: {where}})` |
| a query with `type: 'select'` and its own SQL: a join, an aggregate | a method that calls `this.select` or `this.selectWithCustomSchema` with `predefinedSQL: {sqlText}` |
| `db.models.users.queries.getUsers(allowedColumns, whereObj)` | `users.getUsers(whereObj)`. `allowedColumns` and `options.where` live inside the method. |
| `allowedColumns` as quoted names, `['"id"', '"name"']`, or `['*']` | plain names, `['id', 'name']`, or `'*'` |
| the `alias` argument | removed. Predefined SQL is wrapped, so filters name the columns of its result. |
| `sql` as a function of `sqlArgs` | build the SQL text in the method and pass it as `predefinedSQL.sqlText`, with its values in `predefinedSQL.values` |
| a query of another `type`, with `sql` and `values(args)` | `this.insert(...)` or `this.update(...)`. For hand-written SQL, `PostgresConnection.query(sql, values)`. |
| `processResult(result)` | `execute()` resolves to the rows. Transform them in the method. |

The same model on both versions:

```typescript
// 0.0.x
const modelsConfig = {
	users: {
		tableName: 'users',
		schema: {/* ... */},
		queries: {
			getUsers: {sql: 'SELECT * FROM users', type: 'select'},
		},
	},
};
const db = new DatabaseManager(dbConfig, modelsConfig);
// Resolves to the whole pg result. The rows are in result.rows.
const result = await db.models.users.queries.getUsers(['"id"', '"name"', '"limit"'], where);
```

```typescript
// 0.5.0
class UsersModel extends TableBase<UsersSchema> {
	constructor() {
		super({tableName: 'users', schema: {columns: usersColumns}});
	}

	public getUsers(where: QueryParams<UsersSchema>) {
		return this.select({allowedColumns: ['id', 'name'], options: {where, columnsToReturn: '*'}});
	}

	// A query with its own SQL
	public getUsersWithPostCount(where: Record<string, unknown>) {
		return this.selectWithCustomSchema({
			allowedColumns: ['id', 'name', 'postCount'],
			predefinedSQL: {
				sqlText: `SELECT u.id, u.name, count(p.id)::int AS "postCount" FROM users u LEFT JOIN posts p ON p."userId" = u.id GROUP BY u.id, u.name`,
			},
			options: {where},
		});
	}
}

PostgresConnection.initialize(dbConfig);
const users = new UsersModel();
// Resolves to the rows.
const rows = await users.getUsers(where).execute();
```

For a plain select the SQL text is the same on both versions:

```typescript
users.getUsers({name: 'Ann', 'id.orderBy': 'DESC', limit: 10}).query.sqlText;
// SELECT * FROM users WHERE "name" = $1 ORDER BY "id" DESC LIMIT 10
```

## Differences in behavior to check

| Input | 0.0.x | 0.5.0 |
|---|---|---|
| the resolved value | the whole `pg` result, unless `processResult` changes it | the rows |
| `{name: null}` | `"name" IS NULL` | the same |
| `{name: {}}`, `{name: []}` | no condition, so that filter is left out | throws `QueryInputError` |
| a `Date` as a plain value | no condition | `"createdAt" = $1` |
| `{'name.not': null}` | `"name" IS NULL` | `"name" <> $1` with `null`, which matches no row. Use `{'name.null': false}` for `IS NOT NULL`. |
| `limit` | allowed only when `'"limit"'` or `'*'` is in `allowedColumns`. The value goes into the SQL unchecked. | always allowed in `select`. It must be a non-negative integer. `offset` works the same way. |
| `{'id.in': '1,2'}` | split on commas, `"id" IN ($1, $2)` | split on commas, `"id" = ANY($1)` with one array parameter |
| `{'id.in': [1, 2]}` | read as a JSON key filter, `"id" ->> '0' = $1 AND "id" ->> '1' = $2`. Only a comma-separated string made an `IN` list. | `"id" = ANY($1)` with one array parameter |
| `{'id.in': []}` | no condition, so that filter is left out | an empty array, which matches no row |
| a key outside `allowedColumns` | dropped in silence | throws `QueryInputError`. Set `ignoreUnknownKeys: true` to drop it. |
| `<column>.orderBy` with a value outside `ASC` and `DESC` | written into the SQL | throws |
| a query with its own SQL plus a filter | the filter is appended to the SQL | the SQL is wrapped as a subquery, and the filter applies to its result columns |
| a failed query | the `pg` error | the same `pg` error, unchanged |
