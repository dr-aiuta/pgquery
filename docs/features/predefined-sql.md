# Predefined SQL

Part of [Filters, sorting and paging](filters.md).

`select` and `selectWithCustomSchema` take hand-written SQL in `predefinedSQL`. Since 0.5.0 the library wraps it as a subquery when it adds a filter, a sort key, a paging key or a column list.

```typescript
// inside a table class
const query = this.selectWithCustomSchema({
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
  this.selectWithCustomSchema({
  	allowedColumns: ['id', 'name', 'postCount'],
  	predefinedSQL: {
  		sqlText: `SELECT u.id, u.name, count(p.id)::int AS "postCount"
  			FROM users u LEFT JOIN posts p ON p."userId" = u.id
  			GROUP BY u.id, u.name`,
  	},
  	options: {where: {'postCount.in': [1, 2], 'id.orderBy': 'ASC'}, columnsToReturn: ['name', 'postCount']},
  });
  ```

- `columnsToReturn` works with predefined SQL. It narrows the outer column list. Without it, the columns of the predefined SQL stand.
- With nothing to add, the predefined SQL is sent exactly as it was given.
- The `alias` option is gone. It is not needed, because a filter never has to reach into the predefined query.

`limit` and `offset` work in `selectWithCustomSchema` with an explicit column list since 0.4.7.

## Placeholders

The added clause numbers its placeholders after the values given with the predefined SQL. In the first example one value is given, so the filters start at `$2`.

Pass one value for each placeholder number of the predefined SQL. The text itself is not scanned, so a `$5` inside a string literal does not shift the numbers.

## Limits and failure modes

- A result that has two columns of the same name cannot be filtered on that name. PostgreSQL answers with code `42702`, `column reference "id" is ambiguous`. Give one of them its own name with `AS`.
- A `LIMIT` inside the predefined SQL is applied before the added filter, so the filter sees only those rows. Pass `limit` in `where` to page the filtered result.
- Wrapping moves an `ORDER BY` of the predefined SQL inside the subquery. PostgreSQL keeps that order for a plain outer filter in practice, but the SQL standard does not promise it. Pass `.orderBy` when a filtered query must be ordered.
- A data-modifying `WITH` clause cannot run inside a subquery. Predefined SQL that holds one cannot take a filter.
- A name in `columnsToReturn` is checked before it is written. In `select` it must be a column of the table definition. In `selectWithCustomSchema` it must be a key of `options.schemaColumns`, or a plain identifier when that option is left out. An empty list throws.
