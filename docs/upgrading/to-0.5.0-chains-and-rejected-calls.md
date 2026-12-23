# Upgrading to 0.5.0: steps 13 and 14

Part of [Upgrading to 0.5.0](to-0.5.0.md). Read "Before you start" there first.

## 13. Chains check their names, and a step with a reference keeps `onConflict`

- **What changed.** Three things, all in the chained builder.
  1. Names. A chain writes four kinds of name into the SQL text: the name of a step, the `from` and the `field` of a reference, and the columns of `selectFrom`. Each must be a plain identifier: the letters `a` to `z` in either case, digits and underscores, not starting with a digit. The `to` of a reference must be a column of the table definition. Anything else throws `QueryInputError` when the step is added. Before, each was written as given.
  2. `selectFrom(cteName, columns)` takes `'*'`, one column name or an array of names. It writes each name in double quotes. Free text such as `'id, name'` throws, and so does an expression or an alias.
  3. A step with a reference is built like any other write. `onConflict` on `insertWithReference` is honored. Before, the clause was left out in silence and the step ran as a plain insert. On conflict the referenced column is rewritten like the other columns, unless it is a key or a target column.

  The SQL text of a step with a reference changed with it. It keeps the line breaks of a plain insert or update, and the referenced column comes before `lastChangedBy`.

  ```sql
  -- 0.4.7
    INSERT INTO posts ("title", "content", "userId") VALUES ($4, $5, (SELECT "id" FROM new_user)) RETURNING *

  -- 0.5.0
    INSERT INTO posts ("title", "content", "userId")
  VALUES ($4, $5, (SELECT "id" FROM new_user))
  RETURNING *
  ```

- **Find it.** Search for `selectFrom` with a second argument, and for `onConflict` near a step with a reference:

  ```bash
  grep -rnE "selectFrom\([^)]*," src
  grep -rn -A8 "insertWithReference\|insertIntoTableWithReference" src | grep "onConflict"
  ```

  The type check reports a `selectFrom` that passes anything but a string or an array of strings. It does not see a bad name. Read the first argument of each step, and the `from` and `field` of each reference.
- **Change it.** Pass column names as an array. Rename a step whose name is not a plain identifier.

  ```typescript
  // before
  createChainedInsert()
  	.insert('new$user', this.db, userData, {allowedColumns: ['name', 'email']})
  	.selectFrom('new$user', 'id, name');

  // after
  createChainedInsert()
  	.insert('new_user', this.db, userData, {allowedColumns: ['name', 'email']})
  	.selectFrom('new_user', ['id', 'name']);
  // ... SELECT "id", "name" FROM new_user;
  ```

  A `selectFrom` column is quoted now, so its case must match the column. Remove quotes that you wrote into the text yourself: `'"createdAt"'` becomes `'createdAt'`.

  For `onConflict` on a step with a reference there is a judgement call. The question to answer for each such step: should a conflicting row be updated? If yes, change nothing. If the plain insert was what you relied on, remove `onConflict` from the step.
- **Check it.** Print `.queries[0].sqlText` of the built chain and read it. A step that passes `onConflict` shows its `ON CONFLICT` clause.

Nothing to change for the rest of what is new in a chain. The details are in [Chained insert and update builder](../features/chained-builder.md).

- The referenced column is always written, even when the step's `allowedColumns` leaves it out.
- An update step may hold the referenced column alone.
- A table name with a schema, such as `archive.posts`, works in a step with a reference.
- A chain with no step and an unregistered table name throw `QueryInputError`, where they threw `Error`. The messages are the same.

## 14. Calls that now throw

- **What changed.** Each call below built a statement that the caller did not ask for, or failed with an error that named nothing. All but one now throw `QueryInputError` when the query is built. A `Date` is compared instead.

  | Call | 0.4.7 | 0.5.0 |
  |---|---|---|
  | a plain `where` value that is `{}` or `[]` | added no condition, so that filter was left out | throws `Invalid value for <column>: an empty object or an empty array gives no condition.` |
  | a `Date` as a plain `where` value | added no condition | compares it: `"createdAt" = $n`. It does not throw. |
  | an insert whose keys were all dropped, on a table with `lastChangedBy` | inserted a row that held `lastChangedBy` alone | throws `No valid columns provided for insert operation.` |
  | an update with no column from its `data`, on a table with `lastChangedBy` | rewrote `lastChangedBy` alone | throws `No valid columns provided for update operation.` |
  | `onConflict: true` on a table whose definition has no primary key | built a plain `INSERT` | throws `Invalid onConflict: table <name> has no primary key in its definition. Name the columns with {target: [...]}.` |
  | a sort key in the `where` of an update | built `UPDATE ... ORDER BY`, which PostgreSQL rejected | throws `Invalid where key for update: <key>. An update takes filters, not a sort key.` |
  | `limit` or `offset` in the `where` of an update | dropped | throws `Unknown column in query parameters: limit` |
  | `allowedColumns: []` with no `columnsToReturn`, or `columnsToReturn: []` | built `SELECT  FROM <table>`, which returns rows that hold nothing | throws `No column to return: the list is empty. Pass '*' or at least one column.` |
  | `insert()` or `update()` with no argument, or with no `data` | threw a `TypeError` | throws `allowedColumns is required for insert. ...` or `data is required for insert. Pass an object of column values.` |

  The first two rows hold in `select` and in `update`, with and without `ignoreUnknownKeys`. An insert with empty `data` is still allowed. On a table without `lastChangedBy`, the two writes of rows three and four threw in 0.4.7 too. `select()` with no argument is covered by [step 1](to-0.5.0-calls-and-filters.md#1-name-the-columns-on-every-call).
- **Find it.** Three of them show in the source:

  ```bash
  grep -rnE "onConflict: ?true" src
  grep -rnE "(allowedColumns|columnsToReturn): ?\[\]" src
  grep -rn -A8 "\.update(" src | grep -E "orderBy|limit|offset"
  ```

  The others depend on a value: an empty object, an empty array or a `Date` in `where`, and a `data` object that loses every key. Run your test suite. Each of them but the `Date` throws when the query is built, so a test that builds the query finds it. For the `Date`, read the `where` objects that can hold one. The comparison is an equality, which seldom matches a stored timestamp: see [Filters: limits and failure modes](../features/filters.md#limits-and-failure-modes).
- **Change it.**

  ```typescript
  // before: an empty jsonFilter added no condition, and the query returned every row
  this.select({allowedColumns: ['id', 'settings'], options: {where: {settings: jsonFilter}}});

  // after: leave the key out when there is nothing to filter on
  const where = Object.keys(jsonFilter).length > 0 ? {settings: jsonFilter} : {};
  this.select({allowedColumns: ['id', 'settings'], options: {where}});
  ```

  ```typescript
  // before: built a plain INSERT, because the definition marks no primary key
  this.insert({allowedColumns: ['postId', 'tag'], options: {data, onConflict: true}});

  // after: name the columns of the unique constraint
  this.insert({allowedColumns: ['postId', 'tag'], options: {data, onConflict: {target: ['postId', 'tag']}}});
  ```

  ```typescript
  // before: the sort key reached PostgreSQL as ORDER BY, and limit was dropped
  this.update({allowedColumns: ['name'], options: {data, where: {id, 'name.orderBy': 'ASC', limit: 1}}});

  // after
  this.update({allowedColumns: ['name'], options: {data, where: {id}}});
  ```

  ```typescript
  // before: built SELECT  FROM users
  this.select({allowedColumns: []});

  // after: a list that allows no filter, and every column back
  this.select({allowedColumns: [], options: {columnsToReturn: '*'}});
  ```

  A write whose `data` loses every key needs a judgement call. The question to answer for each site: what should happen when no allowed key is left? Skip the write, or answer the caller with an error.
- **Check it.** A test that sends an empty filter gets the response you chose. A test that sends a body with no allowed key writes nothing.
