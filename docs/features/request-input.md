# Passing request input safely

Part of [Filters, sorting and paging](filters.md).

A route that hands `req.query` to `where` needs four pieces:

1. An explicit column list. It decides what a client may filter on.
2. `ignoreUnknownKeys: true`, if extra parameters should be ignored. Leave it out to reject them.
3. A default `limit` in the method, and `maxLimit` on the table. `maxLimit` rejects a `limit` above the cap. It adds none, so without the default a request that sends no `limit` gets every row.
4. One place that maps `QueryInputError` to HTTP 400.

```typescript
class PublicUsersTable extends TableBase<UsersSchema> {
	constructor() {
		super({tableName: 'users', maxLimit: 100, schema: {columns: usersColumns}});
	}

	public listUsers(requestQuery: Record<string, unknown>) {
		return this.select({
			allowedColumns: ['id', 'name', 'email'],
			// The default limit comes first, so a limit in the request replaces it. maxLimit then caps it.
			options: {where: {limit: 50, ...requestQuery}, ignoreUnknownKeys: true, columnsToReturn: ['id', 'name']},
		});
	}
}

const query = publicUsers.listUsers({
	'name.like': 'A%',
	'id.orderBy': 'asc',
	limit: '20',
	offset: '40',
	utm_source: 'newsletter', // not a column: ignored
	lastChangedBy: 'SERVER', // a column, but not on the list: ignored
});
// SELECT "id", "name" FROM users WHERE "name" LIKE $1 ORDER BY "id" ASC LIMIT 20 OFFSET 40

publicUsers.listUsers({});
// SELECT "id", "name" FROM users LIMIT 50
```

Map the error where your application handles errors:

```typescript
function statusFor(run: () => unknown): number {
	try {
		run();
		return 200;
	} catch (error) {
		if (error instanceof QueryInputError) {
			return 400;
		}
		throw error;
	}
}

statusFor(() => publicUsers.listUsers({limit: '101'})); // 400, above maxLimit
statusFor(() => publicUsers.listUsers({'name.regex': '.*'})); // 400, unknown operator
statusFor(() => publicUsers.listUsers({'email.null': 'maybe'})); // 400
statusFor(() => publicUsers.listUsers({name: []})); // 400, an empty array gives no condition
```

`allowedColumns` governs filters. `columnsToReturn` governs what comes back. When it is left out, the allowed columns come back. Keep secret columns out of both.

## Values that are not strings

A query string parser can hand over an array or an object as a value, for example for a parameter that repeats. As a plain value, a non-empty one is read as a JSON key filter. On a column that is not JSON, PostgreSQL rejects that statement, and its error is not a `QueryInputError`. Check that each value is a string before the call, or map that error too.
