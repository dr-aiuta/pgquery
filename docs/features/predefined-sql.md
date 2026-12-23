# Predefined SQL

Part of [Filters, sorting and paging](filters.md).

`select` and `selectWithCustomSchema` take hand-written SQL in `predefinedSQL`. Since 0.5.0 the library wraps it as a subquery when it adds a filter, a sort key, a paging key or a column list.

```typescript
const query = usersDb.selectWithCustomSchema({
	allowedColumns: ['id', 'name'],
	predefinedSQL: {
		sqlText: 'SELECT id, name, email FROM users WHERE email LIKE $1 ORDER BY id;',
		values: ['%@example.com'],
	},
	options: {where: {name: 'Ann', 'id.in': [1, 2, 3, 4]}},
});

console.log(query.query.sqlText);
// SELECT * FROM (
// SELECT id, name, email FROM users WHERE email LIKE $1 ORDER BY id
// ) AS q WHERE "name" = $2 AND "id" = ANY($3)
```

What follows from the wrapping:

- The predefined SQL may end in its own `WHERE`, `GROUP BY` or `ORDER BY`. Before 0.5.0 the filter was appended to it and broke such queries.
- Filters name the columns of the predefined query's result. A filter on an aggregated column works:

  ```typescript
  usersDb.selectWithCustomSchema({
  	allowedColumns: ['id', 'name', 'postCount'],
  	predefinedSQL: {
  		sqlText: `SELECT u.id, u.name, count(p.id)::int AS "postCount"
  			FROM users u LEFT JOIN posts p ON p."userId" = u.id
  			GROUP BY u.id, u.name`,
  	},
  	options: {where: {'postCount.in': [1, 2], 'id.orderBy': 'ASC'}, columnsToReturn: ['name', 'postCount']},
  });
  ```

- `columnsToReturn` works with predefined SQL. It narrows the outer column list.
- Placeholders continue after the highest one of the predefined SQL.
- With nothing to add, the predefined SQL is sent exactly as it was given.
- The `alias` option is gone. It is not needed, because a filter never has to reach into the predefined query.

`limit` and `offset` work in `selectWithCustomSchema` with an explicit column list since 0.4.7.
