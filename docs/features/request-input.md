# Passing request input safely

Part of [Filters, sorting and paging](filters.md).

A route that hands `req.query` to `where` needs four pieces:

1. An explicit column list. It decides what a client may filter on.
2. `ignoreUnknownKeys: true`, if extra parameters should be ignored. Leave it out to reject them.
3. `maxLimit` on the table, so a client cannot ask for every row.
4. One place that maps `QueryInputError` to HTTP 400.

```typescript
class PublicUsersTable extends TableBase<UsersSchema> {
	constructor() {
		super({tableName: 'users', maxLimit: 100, schema: {columns: usersColumns}});
	}

	public listUsers(requestQuery: Record<string, unknown>) {
		return this.select({
			allowedColumns: ['id', 'name', 'email'],
			options: {where: requestQuery, ignoreUnknownKeys: true, columnsToReturn: ['id', 'name']},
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
```

`allowedColumns` governs filters. `columnsToReturn` governs what comes back. Keep secret columns out of both.
