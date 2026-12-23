# 🏗️ Enhanced TableBase

`EnhancedTableBase` is a `TableBase` with a registry of related tables. A chain that it creates can name a registered table in place of the table's `db` object.

The example uses the `users`, `posts` and `addresses` tables from [`tests/tables`](../../tests/tables). `usersTable`, `postsTable` and `addressesTable` are their table definitions, written as in the [quick start](../quick-start.md).

```typescript
import {EnhancedTableBase} from 'pg-lightquery';

type NewUser = {name: string; email: string};
type NewPost = {title: string; content: string};
type NewAddress = {street: string; neighborhood: string; city: string};

class UsersTable extends EnhancedTableBase<UsersSchema> {
	constructor() {
		super(usersTable);

		// Register related tables under a name
		this.registerRelatedTable('posts', {tableDefinition: postsTable});
		this.registerRelatedTable('addresses', {tableDefinition: addressesTable});
	}

	insertUserWithRelations(user: NewUser, post: NewPost, address?: NewAddress) {
		return this.createChainedInsert()
			.insert('new_user', this.db, user, {allowedColumns: ['name', 'email']})
			.insertIntoTableWithReference<PostsSchema>(
				'first_post',
				'posts',
				post,
				{from: 'new_user', field: 'id', to: 'userId'},
				{allowedColumns: ['title', 'content']}
			)
			.insertIntoTableWithReferenceIf<AddressesSchema>(
				!!address,
				'home',
				'addresses',
				address || {},
				{from: 'new_user', field: 'id', to: 'userId'},
				{allowedColumns: ['street', 'neighborhood', 'city']}
			)
			.selectFrom('new_user')
			.build();
	}

	// Update operations with registered tables
	renameUserAndPosts(userId: number, name: string, postTitle?: string) {
		return this.createChainedInsert()
			.update('updated_user', this.db, {name}, {id: userId}, {allowedColumns: ['name']})
			.updateTableIf<PostsSchema>(!!postTitle, 'updated_posts', 'posts', {title: postTitle}, {userId}, {
				allowedColumns: ['title'],
			})
			.selectFrom('updated_user')
			.build();
	}
}
```

## Methods of the class

All three are protected, for use inside the table class.

| Method | What it does |
|---|---|
| `registerRelatedTable(name, {tableDefinition})` | Registers a table under a name. |
| `getRelatedTable(name)` | Returns the `db` object of a registered table, for a step that takes one. |
| `createChainedInsert()` | Returns a chain that has the steps below, next to those of the [chained builder](chained-builder.md). |

## Steps that name a table

| Step | Same as |
|---|---|
| `insertIntoTable(name, tableName, data, options)` | `insert` |
| `insertIntoTableWithReference(name, tableName, data, reference, options)` | `insertWithReference` |
| `insertIntoTableWithReferenceIf(condition, name, tableName, data, reference, options)` | `insertWithReferenceIf` |
| `updateTable(name, tableName, data, where, options)` | `update` |
| `updateTableWithReference(name, tableName, data, where, reference, options)` | `updateWithReference` |
| `updateTableIf(condition, name, tableName, data, where, options)` | `updateIf` |

`insertWithReference` and the other steps of the chained builder take a `db` object, not a table name. Pass `this.db`, or `this.getRelatedTable(name)`.

## Limits and failure modes

- A table name that was never registered throws `QueryInputError`: `Related table 'venues' is not registered. Call registerRelatedTable() first.` Before 0.5.0 it threw a plain `Error` with the same message.
- A step that names a table cannot infer the columns of that table. Pass its schema as a type argument, as above, and the type check reads the column names. Without it they are checked when the step is added.
- Every rule of the [chained builder](chained-builder.md) holds here: names, `selectFrom` and references.
