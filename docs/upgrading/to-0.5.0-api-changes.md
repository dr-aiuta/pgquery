# Upgrading to 0.5.0: steps 5 to 9

Part of [Upgrading to 0.5.0](to-0.5.0.md). Read "Before you start" there first.

## 5. Removed exports

- **What changed.** The default export, `QueryBuilder`, `pgUtilsDb`, `pgUtilsHelpers`, `CTETransactionBuilder`, `createCTETransaction`, `EnhancedCTEBuilder` and `createEnhancedCTE` are gone, with the types `CTEStep`, `CTEInsertConfig`, `CTEReference` and `CTEConfig`.
- **Find it.** Search the imports from `pg-lightquery`. The type check reports each one.

  ```bash
  grep -rnE "from 'pg-lightquery'" src
  ```

- **Change it.** Import `{TableBase}` by name. Replace either CTE builder with `createChainedInsert`.

  ```typescript
  // before
  import QueryBuilder from 'pg-lightquery';

  // after
  import {TableBase} from 'pg-lightquery';
  ```

  | Removed | Replacement |
  |---|---|
  | `import X from 'pg-lightquery'` | `import {TableBase} from 'pg-lightquery'` |
  | `QueryBuilder` | `TableBase` |
  | `pgUtilsDb`, `pgUtilsHelpers` | none. They were internals. |
  | `createCTETransaction()`, `createEnhancedCTE()` | `createChainedInsert()` |
  | `insertCTE({name, table, data, options})`, `addInsert({name, table, data, options})` | `insert(name, table, data, options)` |
  | `insertCTE` with `useValueFrom`, `addInsert` with `references` | `insertWithReference(name, table, data, {from, field, to}, options)` |
  | `conditionalInsertCTE({condition, ...})`, `addConditionalInsert(condition, config)` | `insertWithReferenceIf(condition, name, table, data, reference, options)` |
  | `finalSelect(cteName, columns)`, `build({cteName, columns})` | `selectFrom(cteName, columns)`, then `build()` |
  | `build()` | `build()`. It returns the same `{queries, execute}` shape. |

- **Check it.** The type check passes.

## 6. `update` no longer takes `predefinedSQL`

- **What changed.** `update` throws when it gets `predefinedSQL`. The option never worked: it joined two commands with a semicolon, and PostgreSQL rejects that in a prepared statement.
- **Find it.** Search for `predefinedSQL` next to `update`:

  ```bash
  grep -rn -B5 "predefinedSQL" src | grep -n "update"
  ```

- **Change it.** Run the update on its own, or send the whole statement through `PostgresConnection.query`.
- **Check it.** The call no longer throws.

## 7. Predefined SQL is wrapped, and `alias` is gone

- **What changed.** When `select` or `selectWithCustomSchema` adds a filter, a sort key, a paging key or a column list to predefined SQL, it wraps the predefined SQL as a subquery. Filters therefore apply to the columns of the predefined query's result. Before, the clause was appended to the predefined SQL. The `alias` option is removed.
- **Find it.** Search for `alias:` and for predefined SQL you wrapped in a subquery by hand:

  ```bash
  grep -rnE "alias:" src
  grep -rnE "SELECT \* FROM \(" src
  ```

  Also look for predefined SQL that ends in `WHERE 1=1` so a filter could be appended.
- **Change it.** Remove `alias`. Remove the hand-written wrapper if you want. Pass `.orderBy` when a filtered query must be ordered. Filter on result column names, not on names inside the predefined query.

  ```typescript
  // before: the filter was appended, so it needed the alias of the inner table
  this.select({allowedColumns: ['name'], predefinedSQL: {sqlText: 'SELECT * FROM users u'}, options: {where, alias: 'u'}});

  // after: the filter names a column of the result
  this.select({allowedColumns: ['name'], predefinedSQL: {sqlText: 'SELECT * FROM users u'}, options: {where}});
  ```

- **Check it.** Print `.query` for one filtered call and read the SQL.

## 8. `in` lists

- **What changed.** A list is sent as one array parameter: `"id" = ANY($1)`. An empty list returns no rows, where it failed before. A list above 10,000 values throws. A value that is neither an array nor a string throws.
- **Find it.** Search for `.in'`:

  ```bash
  grep -rnE "\.in['\"]" src
  ```

- **Change it.** Usually nothing. Code that skipped the query for an empty list can drop that guard. Code that reads `.query.values` now finds one array where it found one value per item.
- **Check it.** A call with an empty list returns no rows.

## 9. The library no longer logs every statement

- **What changed.** The library prints nothing for a statement that succeeds. Before, it wrote `Executed Query` for every statement and a `[SLOW ...]` line, with bound values, for slow ones. A failed statement is still logged through `mocklogs`, as in 0.4.7. The extra `Transaction Error:` line of a failed transaction is gone.
- **Find it.** Check whether anything reads those lines: a log filter, an alert, a dashboard.
- **Change it.** Pass a logger to `initialize`.

  ```typescript
  PostgresConnection.initialize(config, {
  	logger: (entry) => console.log(entry.sqlText, entry.durationMs, entry.rowCount),
  	slowQueryMs: 500,
  });
  ```

- **Check it.** Your log shows one entry per statement, and no bound values.
