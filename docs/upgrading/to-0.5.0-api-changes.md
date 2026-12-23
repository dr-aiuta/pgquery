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
  | `finalSelect(cteName, columns)`, `build({cteName, columns})` | `selectFrom(cteName, columns)`, then `build()`. `columns` is `'*'`, a name or an array of names. See [step 13](to-0.5.0-chains-and-rejected-calls.md). |
  | `build()` | `build()`. It returns the same `{queries, execute}` shape. |

  A step takes one reference. A step that needs two is written by hand and sent through `PostgresConnection.query`. In 0.4.7 `useValueFrom` was accepted and never written into the statement, so a step that listed one now gains that column.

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

- **What changed.** When `select` or `selectWithCustomSchema` adds a filter, a sort key, a paging key or a column list to predefined SQL, it wraps the predefined SQL as a subquery. Filters therefore apply to the columns of the predefined query's result. Before, the clause was appended to the predefined SQL. The `alias` option is removed. The added clause numbers its placeholders after the values given with the predefined SQL.

  Three kinds of predefined SQL need a second look once they are wrapped:
  - A result that has two columns of the same name. A filter on that name fails in PostgreSQL with code `42702`, `column reference "id" is ambiguous`. `alias` used to tell them apart.
  - A `LIMIT` inside the predefined SQL. It is applied before the added filter, so the filter sees only those rows.
  - A data-modifying `WITH`. PostgreSQL does not run one inside a subquery, so such SQL takes no filter.
- **Find it.** Search for `alias:` and for predefined SQL you wrapped in a subquery by hand:

  ```bash
  grep -rnE "alias:" src
  grep -rnE "SELECT \* FROM \(" src
  ```

  Also look for predefined SQL that ends in `WHERE 1=1` so a filter could be appended.
- **Change it.** Remove `alias`. Remove the hand-written wrapper if you want. Pass `.orderBy` when a filtered query must be ordered. Filter on result column names, not on names inside the predefined query. Give a duplicated result column its own name with `AS`. Take a `LIMIT` out of the predefined SQL and pass `limit` in `where`. Pass one value for each placeholder number of the predefined SQL.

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

- **What changed.** The library prints nothing for a statement that succeeds. Before, it wrote `Executed Query` for every statement, `Executed Transaction` for every transaction and a `[SLOW ...]` line, with bound values, for slow ones.

  A failed statement is still logged through `mocklogs`, as in 0.4.7. Its line now ends in `Error: <message>`, or in `error: <message>` for a transaction. 0.4.7 printed a stray `%s` in front of the message. Every other line of a failed statement is gone:

  | Line | Printed by 0.4.7 for |
  |---|---|
  | `Transaction Error:` | a failed transaction |
  | `Error executing select query:` | a failed select |
  | `Duplicate key detected:` | an insert that broke a unique constraint |
  | `Unique constraint violation during update:`, `Foreign key constraint violation during update:`, `Check constraint violation during update:` | an update that broke that constraint |
  | `Error executing update query:` | a failed update |

- **Find it.** Check whether anything reads those lines: a log filter, an alert, a dashboard.
- **Change it.** Pass a logger to `initialize`. Point a filter on failed statements at the `mocklogs` line, or at entries with `failed: true`.

  ```typescript
  PostgresConnection.initialize(config, {
  	logger: (entry) => console.log(entry.sqlText, entry.durationMs, entry.rowCount),
  	slowQueryMs: 500,
  });
  ```

- **Check it.** Your log shows one entry per statement, and no bound values.
