# Upgrading to 0.5.0: steps 1 to 4

Part of [Upgrading to 0.5.0](to-0.5.0.md). Read "Before you start" there first.

## 1. Name the columns on every call

- **What changed.** `allowedColumns` has no default. `select`, `selectWithCustomSchema`, `insert`, `update` and every step of a chained insert throw without it. Before, a call without it allowed every column.
- **Find it.** Run the type check. It reports each call without `allowedColumns`.

  ```bash
  npx tsc --noEmit
  ```

  In a JavaScript project, search for the calls and for each step of a chain:

  ```bash
  grep -rnE "\.(select|insert|update|selectWithCustomSchema)\(" src
  grep -rnE "\.(insertWithReference|insertWithReferenceIf|updateWithReference|updateIf|insertIntoTable|updateTable)" src
  ```

- **Change it.** Pass a list. Pass `'*'` only when your own code builds the object.

  ```typescript
  // before
  this.update({options: {data: body, where: {id}}});
  createChainedInsert().insert('new_user', this.db, userData, {returnField: '*'});

  // after
  this.update({allowedColumns: ['name', 'email'], options: {data: body, where: {id}}});
  createChainedInsert().insert('new_user', this.db, userData, {allowedColumns: ['name', 'email'], returnField: '*'});
  ```

- **Check it.** Write a test that sends a field outside the list. The field is not written. In a `select` it cannot be filtered on. In an `update`, `where` may still use any column of the table definition.

## 2. Request input passed as `where`

- **What changed.** A `where` key whose column is not in `allowedColumns` throws. Before, it was dropped in silence. The `where` of an `update` is checked against the table definition, whatever `allowedColumns` says. A key that is not a column throws there too. Before, it was dropped, so that filter was left out.
- **Find it.** Search for request objects, and for any object spread into `where`:

  ```bash
  grep -rnE "req\.query|req\.body|ctx\.query" src
  grep -rnE "where: ?\{ ?\.\.\." src
  ```

- **Change it.** Four changes, per route:
  1. Pass an explicit column list as `allowedColumns`.
  2. Set `ignoreUnknownKeys: true` if the route should ignore extra parameters.
  3. Set `maxLimit` on the table definition, and give the route a default `limit`. `maxLimit` rejects a `limit` above the cap. It adds none.
  4. Map `QueryInputError` to HTTP 400 where your application handles errors.

  ```typescript
  // before
  this.select({allowedColumns: '*', options: {where: req.query}});

  // after
  this.select({
  	allowedColumns: ['id', 'name', 'email'],
  	options: {where: {limit: 50, ...req.query}, ignoreUnknownKeys: true, columnsToReturn: ['id', 'name']},
  });
  ```

  The full pattern is in [Filters: passing request input safely](../features/request-input.md).

  `update` has no `ignoreUnknownKeys`. Remove a key that is not a column before the call.

  This step needs a judgement call. The question to answer for each route: should an unknown parameter be ignored or rejected?
- **Check it.** A request with an unknown parameter gets the response you chose. A `limit` above the maximum gets 400. A request with no `limit` gets the default.

## 3. `null` now writes NULL

- **What changed.** In insert and update data, only `undefined` is skipped. A `null` value writes `NULL`. Before, `null` was skipped like `undefined`.
- **Find it.** Search for every place where an object from outside your code becomes `data`. Typical sources are request bodies, webhook payloads and imported rows. Also search for `null` literals in `data`.

  ```bash
  grep -rnE "data: ?(req\.|body|payload|row)" src
  grep -rnE ": null" src
  ```

- **Change it.** Where `null` means "keep what is stored", remove the null keys before the call. Where `null` means "clear this column", change nothing.

  ```typescript
  // before: nulls in the payload were skipped
  this.update({allowedColumns: ['name', 'email'], options: {data: payload, where: {id}}});

  // after: keep the old behavior for this payload
  const data = Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== null));
  this.update({allowedColumns: ['name', 'email'], options: {data, where: {id}}});
  ```

  This step needs a judgement call. The question to answer for each site: what does `null` mean in this payload?

  Note for inserts: a `null` is now written as `NULL`, where it used to leave the column default in place.

  In TypeScript, `data` is typed as `WriteData<T>`, which takes `null` for every column. A method of your own that types its `data` as `Partial<SchemaToData<...>>` still rejects `null`. Type it as `WriteData<typeof yourColumns>`, imported from `pg-lightquery`.
- **Check it.** A test that updates with `null` clears the column. A test with the key removed leaves it alone.

## 4. `.null` and unknown operators

- **What changed.** `'<column>.null': true` means `IS NULL`, and `false` means `IS NOT NULL`. Before, boolean `true` meant `IS NOT NULL`. The strings `'true'` and `'false'` keep their meaning. Any other value throws. Before, every value but the string `'true'` meant `IS NOT NULL`. An operator outside the supported list throws. Before, it fell back to equality. `limit` and `offset` take no operator, so `'limit.not'` throws. Before, the operator was ignored.
- **Find it.** Search for `.null` and for where keys that contain a dot:

  ```bash
  grep -rnE "\.null['\"]" src
  grep -rnE "'[A-Za-z_]+\.[A-Za-z]+'" src
  ```

- **Change it.** Pass `false` where the old code passed boolean `true` and expected `IS NOT NULL`. Pass `true` or `false` where it passed another value, such as `1` from a query string.

  ```typescript
  // before: boolean true produced IS NOT NULL
  {'email.null': true}

  // after
  {'email.null': false}
  ```

  The supported operators are `not`, `like`, `in`, `null`, `startDate`, `endDate` and `orderBy`. A filter on a JSON key is an object value: `{settings: {theme: 'dark'}}`.
- **Check it.** Print `.query.sqlText` for one call of each kind and read the clause.
