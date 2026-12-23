# Upgrading to 0.5.0

## Who needs this

Anyone on 0.4.x. The upgrade is not automatic. A caret range such as `^0.4.7` never installs 0.5.0, so you choose when to move.

0.5.0 has breaking changes. Each step below says how to find the code it affects, in any project.

Projects on 0.0.x use a different API. Read [Upgrading from 0.0.x](from-0.0.x.md) instead.

## What is new

- `ignoreUnknownKeys` for routes that pass request input. See [Filters: the allow-list](../features/filters.md#the-allow-list).
- `maxLimit` per table. See [Filters: maxLimit](../features/filters.md#maxlimit).
- Predefined SQL may end in its own `WHERE`, `GROUP BY` or `ORDER BY`, and `columnsToReturn` works with it. See [Filters: predefined SQL](../features/predefined-sql.md).
- `null` clears a column. See [Writes: null and undefined](../features/writes.md#null-and-undefined).
- `onConflict: {target}` upserts on a unique column that is not the primary key. See [Writes: upserts](../features/writes.md#upserts).
- `QueryInputError`, one error class for every rejected input. See [Connection: errors](../features/connection.md#errors).
- An optional logger. See [Connection: logging](../features/connection.md#logging).
- More column types, each with a concrete TypeScript type. See [Schema: column types](../features/schema.md#column-types).
- `sqlExpression(...)` marks an SQL expression in a column default. See [Schema: defaults](../features/schema.md#defaults).
- `checkSchemaDrift` and `generateMigration`, served from `pg-lightquery/schema`. See [Schema](../features/schema.md).

## Before you start

1. Upgrade to 0.4.7 first, if you are on an older 0.4.x. See [Upgrading to 0.4.7](to-0.4.7.md).
2. Pin that version, for example `"pg-lightquery": "0.4.7"`.
3. Run your type check and your test suite.
4. Note the result. It is the baseline for the checks at the end.
5. Print `.query` for a few representative calls and keep the SQL. You compare it after the upgrade.

## Steps

The steps are on three pages. Their numbers are the ones that `CHANGELOG.md` cites.

| Steps | Page |
| ----- | ---- |
| 1 to 4: the columns on every call, request input, `null`, `.null` and operators | [Calls and filters](to-0.5.0-calls-and-filters.md) |
| 5 to 9: removed exports, `update`, predefined SQL, `in` lists, logging | [API changes](to-0.5.0-api-changes.md) |
| 10 to 12: column types, package entry points, string defaults | [Types and schema](to-0.5.0-types-and-schema.md) |

## After the upgrade

1. Run your type check and your test suite again. Compare the result with the baseline.
2. Print `.query` for the same representative calls as before, and compare the SQL with what you kept. Expect three kinds of difference: `= ANY($n)` in place of `IN (...)`, a subquery around predefined SQL, and `NULL` written where a `null` value used to be skipped.
3. To roll back, pin `0.4.7`.
