# Core features

A tour of what a table class can do. The chained builder and the enhanced table base have pages of their own: [Chained insert and update builder](chained-builder.md) and [Enhanced TableBase](enhanced-table-base.md).

In the examples `users` is an instance of the `UsersTable` class of the [quick start](../quick-start.md). A snippet marked "inside a table class" is the body of a method of such a class.

## 🔍 Query Inspection

Every query returns a `QueryResult` object with `.query` and `.execute()` methods:

```typescript
const query = users.selectUsers({name: 'John'});

// Inspect before execution
console.log(query.query.sqlText); // SELECT "id", "name", "email", "createdAt" FROM users WHERE "name" = $1
console.log(query.query.values); // ["John"]

// Execute when ready
const results = await query.execute();
```

## 🎨 Smart Query Operators

A `where` key is a column name, or a column name with one operator: `.like`, `.in`, `.not`, `.null`, `.startDate`, `.endDate` and `.orderBy`. `limit` and `offset` page the result.

```typescript
// inside a table class
this.select({
	allowedColumns: ['id', 'name'],
	options: {where: {'name.like': 'John%', 'id.in': [1, 2, 3], 'id.orderBy': 'DESC', limit: 10}},
});
// SELECT "id", "name" FROM users WHERE "name" LIKE $1 AND "id" = ANY($2) ORDER BY "id" DESC LIMIT 10
```

An unknown key or operator throws. The operator table, sorting and paging are described in [Filters, sorting and paging](filters.md).

## 🔐 Security & Projection Control

`allowedColumns` decides which columns a caller may filter on or write. It has no default: every call names its columns, or writes `'*'` out. `columnsToReturn` decides which columns come back.

```typescript
// inside a table class
this.select({
	allowedColumns: ['id', 'name'], // can only filter by these
	options: {
		where: {name: 'John'},
		columnsToReturn: ['id', 'name', 'email'], // but can return these
	},
});
```

Routes that pass request input are covered in [Filters: passing request input safely](request-input.md).

## 🔄 Transaction Builder

Fluent interface for complex transactions. `transaction()` is a protected method, so a transaction is built inside a table class. See [Transactions and chains](transactions-and-chains.md).

```typescript
// inside a table class
const user1 = this.insert({allowedColumns: ['name', 'email'], options: {data: {name: 'Alice', email: 'alice@example.com'}}});
const user2 = this.insert({allowedColumns: ['name', 'email'], options: {data: {name: 'Bob', email: 'bob@example.com'}}});

const transaction = this.transaction().add(user1.query).add(user2.query);

// Inspect the entire transaction
console.log('Queries:', transaction.queries.length);

// Execute all or none
const results = await transaction.execute();
```

## ✏️ Safe Update Operations

An update needs a `where` object. An empty one throws, unless `allowUpdateAll: true` is set. `allowedColumns` names the columns that may be written, and keys of `data` outside it are dropped. A `null` value writes `NULL`. `undefined` is skipped.

```typescript
const updateQuery = users.updateUser({name: 'John Updated', email: 'john.new@example.com'}, {id: 1});

console.log(updateQuery.query.sqlText);
// UPDATE users
// SET "name" = $1, "email" = $2, "lastChangedBy" = $3
// WHERE "id" = $4
// RETURNING "id";
```

Upserts, `returnField` and the `null` rule are described in [Writes: insert, upsert and update](writes.md).

## 📊 Optional Audit Fields

A table whose definition has a column named `lastChangedBy` gets it written on every insert and every update. The value is the `idUser` option, and `'SERVER'` when `idUser` is left out. A table without that column is not affected.

```typescript
// inside a table class
this.update({
	allowedColumns: ['name'],
	options: {data: {name: 'Updated'}, where: {id: 1}, idUser: 'user-456'},
});
// UPDATE users
// SET "name" = $1, "lastChangedBy" = $2
// WHERE "id" = $3;
// values: ['Updated', 'user-456', 1]
```

The details are in [Writes: the lastChangedBy convention](writes.md#the-lastchangedby-convention).

## 🎯 Complex Joins with Type Safety

Filter by joined/aggregated columns that don't exist in your base table:

```typescript
// Define custom schema for joined results
interface UserWithPosts {
	id: number;
	name: string;
	email: string;
	posts: Post[];
}

const userWithPostsSchema = {
	id: {type: 'INTEGER'},
	name: {type: 'TEXT'},
	email: {type: 'TEXT'},
	posts: {type: 'JSONB'},
} as const;

class UsersTable extends TableBase<UsersSchema> {
	selectUsersWithPosts(filters?: any) {
		const sql = `
			SELECT u.id, u.name, u.email, 
				   json_agg(p.*) as posts
			FROM users u
			LEFT JOIN posts p ON u.id = p.user_id
			GROUP BY u.id, u.name, u.email
		`;

		return this.selectWithCustomSchema<UserWithPosts, typeof userWithPostsSchema>({
			allowedColumns: ['id', 'name', 'posts'],
			predefinedSQL: {sqlText: sql},
			options: {where: filters},
		});
	}
}

// The predefined SQL is wrapped as a subquery, so a filter names a column of its result.
// Now you can filter by joined columns!
const activeUsers = await users
	.selectUsersWithPosts({
		'posts.null': false, // Filter by posts (doesn't exist in users table)
		'name.like': 'John%', // Combined with regular columns
	})
	.execute();
```
