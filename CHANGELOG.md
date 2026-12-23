# v0.5.0

Breaking release. A caret range on 0.4.x does not install it. See the upgrade guide: [docs/upgrading/to-0.5.0.md](docs/upgrading/to-0.5.0.md).

Schema features, described in [docs/features/schema.md](docs/features/schema.md):

- `checkSchemaDrift()` compares table definitions with the live catalog and reports every difference. It only reads.
- `generateMigration()` turns the drift into a draft migration, as a node-pg-migrate file in TypeScript or JavaScript, or as plain SQL. Active steps only add things. Everything that removes or changes something is commented out for review.
- Both are imported from `pg-lightquery/schema`.
- `sqlExpression('now()')` marks an SQL expression in a column default. It is exported from the package root.
- `ColumnDefinition.references` declares a foreign key with `table`, `column`, and optional `onDelete` and `onUpdate`.
- `ColumnDefinition.enumTypeName` names the PostgreSQL enum type of an `ENUM` column. It defaults to `<table>_<column>`.

New column types, each with its TypeScript type:

| Column type | TypeScript type |
| --- | --- |
| `UUID` | `string` |
| `SMALLINT` | `number` |
| `BIGINT` | `string \| number` |
| `REAL` | `number` |
| `DOUBLE PRECISION` | `number` |
| `BOOLEAN` | `boolean` |
| `JSON` | `unknown` |
| `JSONB` | `unknown` |
| `TIME WITHOUT TIME ZONE` | `string` |
| `TIMESTAMP WITH TIME ZONE` | `Date \| string` |
| `TIMESTAMPTZ`, an alias of `TIMESTAMP WITH TIME ZONE` | `Date \| string` |

`BIGINT` is `string | number`, because node-postgres returns it as a string. `JSON` and `JSONB` are `unknown` and need a cast when read.

Query features:

- `ignoreUnknownKeys` in the select options drops `where` keys outside `allowedColumns`. See [docs/features/filters.md](docs/features/filters.md).
- `maxLimit` in a table definition caps `limit`.
- `columnsToReturn` works with predefined SQL.
- `onConflict: {target: [...]}` upserts on a unique column that is not the primary key. See [docs/features/writes.md](docs/features/writes.md).
- `WriteData<T>` types the `data` of an insert, an update and a chain step. It takes `null` for every column, so `{email: null}` compiles with no cast. It is exported from the package root. See [docs/features/writes.md](docs/features/writes.md).
- `QueryInputError` is thrown for every input a query call rejects, a call with no argument or with no `data` included. Errors from PostgreSQL still pass through unchanged. The query layer keeps one plain `Error` for input: an invalid `maxLimit`, thrown when the table is defined. See [docs/features/connection.md](docs/features/connection.md).
- `PostgresConnection.initialize(config, {logger, slowQueryMs})` attaches a logger. It receives the SQL text, the duration and the row count, and never a bound value.
- A logger that throws, or that returns a rejected promise, does not fail the query.

Breaking changes. Each has a migration note, and a step in the upgrade guide:

- `allowedColumns` has no default in `select`, `selectWithCustomSchema`, `insert`, `update` and every step of a chained insert. Migration: pass a column list, or write `'*'` out. Guide step 1.
- A `where` key whose column is not in `allowedColumns` throws. It used to be dropped. Migration: pass an explicit list, and set `ignoreUnknownKeys: true` on routes that should ignore extra parameters. Guide step 2.
- The `where` of an `update` throws for a key that is not a column of the table definition. It used to be dropped, so that filter was left out. `update` has no `ignoreUnknownKeys`. Migration: remove the key before the call. Guide step 2.
- `null` in insert and update data writes `NULL`. Only `undefined` is skipped. Migration: where `null` means "keep what is stored", remove the null keys before the call. Guide step 3.
- `'<column>.null': true` means `IS NULL`. Boolean `true` used to mean `IS NOT NULL`. A value other than `true`, `false`, `'true'` and `'false'` throws. It used to mean `IS NOT NULL`. Migration: pass `false` for `IS NOT NULL`. Guide step 4.
- An operator outside `not`, `like`, `in`, `null`, `startDate`, `endDate` and `orderBy` throws. It used to fall back to equality. Migration: fix the key. A JSON key filter is an object value. Guide step 4.
- `limit` and `offset` take no operator. `'limit.not'` throws. The operator used to be ignored. Migration: remove it. Guide step 4.
- The default export, `QueryBuilder`, `pgUtilsDb`, `pgUtilsHelpers`, `CTETransactionBuilder`, `createCTETransaction`, `EnhancedCTEBuilder`, `createEnhancedCTE` and their types are no longer exported. Migration: import `{TableBase}` by name, and use `createChainedInsert` for chains. Guide step 5.
- `update` no longer takes `predefinedSQL`. Migration: run the update on its own, or send the whole statement through `PostgresConnection.query`. Guide step 6.
- Predefined SQL is wrapped as a subquery when a filter, a sort key, a paging key or a column list is added. Filters apply to the columns of its result. The `alias` option is removed. Migration: remove `alias`, and filter on result column names. Guide step 7.
- `<column>.in` sends one array parameter, `= ANY($n)`. An empty list returns no rows. More than 10,000 values throw. Migration: code that reads `.query.values` finds one array. Guide step 8.
- The library no longer prints a line for every statement, nor the bound values of a slow one. A failed statement is still logged through `mocklogs`. Migration: pass a logger to `initialize`. Guide step 9.
- A failed statement is printed through `mocklogs` only. Its line ends in `Error: <message>`, or in `error: <message>` for a transaction. 0.4.7 printed a stray `%s` in front of the message. It also printed lines of its own: `Error executing select query:`, `Error executing update query:`, `Duplicate key detected:`, three `... constraint violation during update:` lines and `Transaction Error:`. Migration: point a log filter at the `mocklogs` line, or at the logger. Guide step 9.
- TypeScript types only: the column types above used to accept any value. A value of another type no longer compiles for those columns, and neither does `null` in the row type. The `data` of a write takes `null` through `WriteData`. Migration: fix the value's type, or remove the cast. Guide step 10.
- TypeScript types only: `NUMERIC` is `string | number`. It was `number`, but node-postgres returns it as a string. Migration: convert a value before you calculate with it. Guide step 10.
- The package has an `exports` map. Only `pg-lightquery` and `pg-lightquery/schema` can be imported. An import of any other path inside the package, such as `pg-lightquery/dist/...`, fails. Migration: import from one of the two entry points. Guide step 11.
- A string `default` in a table definition is a literal. Exactly `now()`, `CURRENT_TIMESTAMP`, `CURRENT_DATE` and `gen_random_uuid()`, in any case, are still read as expressions. No query reads `default`, so this affects only the schema tools. Migration: wrap an expression in `sqlExpression(...)`. Guide step 12.
- A chain checks the names it writes into the SQL text. A step name, the `from` and the `field` of a reference and each `selectFrom` column must be a plain identifier. The `to` of a reference must be a column of the table definition. `selectFrom` takes `'*'`, one column name or an array of names, and `'id, name'` throws. All of them used to be written as given. Migration: pass `['id', 'name']`, and rename a step whose name is not a plain identifier. Guide step 13.
- A chain step with a reference is built like any other write. `onConflict` on `insertWithReference` is honored. It used to be lost in silence. The SQL text of such a step keeps the line breaks of a plain insert or update, and the referenced column comes before `lastChangedBy`. Migration: review each `insertWithReference` step that passes `onConflict`, and update code that compares SQL text. Guide step 13.
- A plain `where` value that is an empty object or an empty array throws. It used to add no condition, so that filter was left out. A `Date` as a plain value is compared, as `"createdAt" = $n`. It used to add no condition too. Both hold in `select` and in `update`. Migration: leave the key out when there is nothing to filter on. Guide step 14.
- A write whose `data` yields no column throws `No valid columns provided`. On a table with a `lastChangedBy` column, 0.4.7 wrote that column alone: such an insert added a row, and such an update rewrote the column. An insert with empty `data` is still allowed. Migration: check the keys of `data` against `allowedColumns`. Guide step 14.
- `onConflict: true` throws on a table whose definition has no primary key. It used to build a plain `INSERT`. Migration: pass `onConflict: {target: [...]}`, or mark the primary key in the definition. Guide step 14.
- A sort key in the `where` of an `update` throws when the query is built. It used to build a statement that PostgreSQL rejected. `limit` and `offset` there throw as unknown columns. They used to be dropped. Migration: remove them. Guide step 14.
- An empty column list throws: `allowedColumns: []` with no `columnsToReturn`, and `columnsToReturn: []`. It used to build `SELECT  FROM <table>`, which returns rows that hold nothing. Migration: pass `'*'` or at least one column. Guide step 14.

Removed dependency: `sql-ddl-to-json-schema`. Removed dev dependency: `@types/json-schema`. The package now depends on `pg`, `mocklogs` and `uuid`.

Projects on 0.0.x: see [docs/upgrading/from-0.0.x.md](docs/upgrading/from-0.0.x.md).

# v0.4.7

Safety patch. No breaking API change, and no code change is expected. The upgrade guide names the cases that need one: [docs/upgrading/to-0.4.7.md](docs/upgrading/to-0.4.7.md).

Fixes:

- Transactions run on one connection. `transaction().add().execute()` and chained `.build().execute()` used to send `BEGIN`, each statement and `COMMIT` through separate pool checkouts, so they were not atomic under concurrent load.
- A failed `PostgresConnection.transaction(text, params)` rethrows the original pg error, with its `code`. It used to throw a new plain `Error`.
- An upsert on a composite primary key quotes each key column on its own in `ON CONFLICT`.
- An upsert whose data holds only key columns emits `ON CONFLICT (...) DO NOTHING`. It used to emit an empty `DO UPDATE SET`.
- An insert with empty data emits `INSERT INTO ... DEFAULT VALUES`. It used to emit an empty column list.
- An insert whose data has keys, none of which yields a column, throws `No valid columns provided for insert operation` when the query is built. It used to emit an empty column list, which PostgreSQL rejected.
- A chained `insertWithReference` step whose data yields no other column inserts the referenced column alone. It used to throw `Unable to parse INSERT statement for reference injection`.
- Two or more `<column>.orderBy` keys produce one `ORDER BY` clause. Keys keep their object order. The exported helper `pgUtilsHelpers.default.orderByField` therefore pushes `"<column>" ASC` without the `ORDER BY` keyword.
- `select()` no longer adds `limit` and `offset` to the caller's `allowedColumns` array. A second call with the same array used to throw `Array must contain unique items`.
- `offset` in a `where` object emits `OFFSET n`. It used to become a filter on a column named `offset`. It takes the same non-negative integer check as `limit`.
- `selectWithCustomSchema()` keeps `limit` and `offset` when `allowedColumns` is an explicit list.
- `returnField` must be `'*'`, a column of the table definition, or an array of such columns. Anything else throws. It used to be written into the SQL unchecked. A missing or falsy value still returns nothing.
- The `QueryParams` type has `limit` and `offset`. A typed `where` literal that holds them no longer needs a cast.

Added:

- `PostgresConnection.transaction(queries)` runs a list of query objects as one transaction.
- `PostgresConnection.end()` closes the pool and clears the singleton.

Packaging and tooling:

- The published package holds only `dist/`, `package.json` and `README.md`. Declaration maps are no longer built, because they point to `src/`, which is not published.
- The publish workflow reads the tag from the environment, pins npm to major version 11 and pins its actions to commit SHAs.
- A CI workflow runs the type check and the tests, with a PostgreSQL service, on every pull request and on every push to `main`.
- A live test suite runs against PostgreSQL when `PGLIGHTQUERY_TEST_DATABASE_URL` is set.

# v0.4.6

Security fix for GHSA-m2wx-4cwh-cgw5 (SQL injection through the `where` object).

- `limit` must now be a non-negative integer (number or numeric string). Anything else throws.
- `<column>.orderBy` must now be `ASC` or `DESC` (case-insensitive). Anything else throws.
- Under the `'*'` allow-list, a `where` key must be a plain identifier (`/^[A-Za-z_][A-Za-z0-9_]*$/`). Anything else throws.
- `update()` now restricts `where` keys to the table schema instead of accepting any key.
- `selectWithCustomSchema()` uses `options.schemaColumns` as the allow-list when `allowedColumns` is `'*'`.
- Nested JSON keys (`where: {col: {key: value}}`) are bound as parameters instead of being interpolated.

# v0.0.19

- Added sql functions

# v0.0.18

- Added json queries

# v0.0.17

- Added like and in queries

# v0.0.16

- npm run build

# v0.0.15

- Fixed queries for null values

# v0.0.14

- npm run build

# v0.0.13

- Updated order By queries

# v0.0.12

- Adjusted import and exports

# v0.0.11

- Updated with npm run build and new Date() for date ranges

# v0.0.10

- Refactor queries and special queries

# v0.0.7

- Introduced query constructors

# v0.0.6

- Adjusted folder structures and imports

# v0.0.4

- Adjusted folder structures and imports

# v0.0.3

- General updates

# v0.0.2

- Updated to Class
- Updated methods

# v0.0.1

- First commit with first structure of the module