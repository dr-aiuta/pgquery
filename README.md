# pg-lightquery

A modern, type-safe PostgreSQL query builder for Node.js with TypeScript support.

## Why Choose pg-lightquery?

**🎯 Better Developer Experience**

- **Query Inspection**: See generated SQL and parameters before execution
- **Type Safety**: Full TypeScript support with auto-completion
- **Zero Learning Curve**: Intuitive API that mirrors your mental model
- **Chained Operations**: Fluent CTE-based multi-table inserts and updates
- **Related Tables Registry**: Simplified management of table relationships

**🚀 Superior Architecture**

- **Deferred Execution**: Build queries separately, execute when ready
- **Composition Over Inheritance**: Clean, testable code structure
- **Security First**: Separate concerns for column validation and data projection
- **Enhanced TableBase**: Built-in support for complex table relationships

**⚡ Advanced Features**

- **Smart Operators**: Built-in support for `LIKE`, `IN`, date ranges, JSON queries
- **Complex Joins**: Filter by joined/aggregated columns with full type safety
- **Transaction Builder**: Fluent interface for multi-query transactions
- **Chained Insert/Update Builder**: Type-safe CTE operations for complex multi-table operations
- **Optional Audit Fields**: Automatic `lastChangedBy` tracking with configurable defaults
- **Minimal Dependencies**: Only 3 dependencies: `pg`, `mocklogs` and `uuid`

## Installation

```bash
npm install pg-lightquery
```

## Documentation

Feature pages:

- [Filters, sorting and paging](docs/features/filters.md)
- [Writes: insert, upsert and update](docs/features/writes.md)
- [Transactions and chains](docs/features/transactions-and-chains.md)
- [Connection](docs/features/connection.md)
- [Schema: column types, drift check and migration drafts](docs/features/schema.md)
- [Predefined SQL](docs/features/predefined-sql.md)
- [Passing request input safely](docs/features/request-input.md)

Upgrade guides:

| You are on | You want | Read |
| ---------- | -------- | ---------------------------------------------------- |
| 0.4.x      | 0.4.7    | [docs/upgrading/to-0.4.7.md](docs/upgrading/to-0.4.7.md) |
| 0.4.x      | 0.5.0    | [docs/upgrading/to-0.5.0.md](docs/upgrading/to-0.5.0.md) |
| 0.0.x      | 0.5.0    | [docs/upgrading/from-0.0.x.md](docs/upgrading/from-0.0.x.md) |

## Quick Start

```typescript
import {PostgresConnection, TableBase, ColumnDefinition, TableDefinition} from 'pg-lightquery';

PostgresConnection.initialize({host: 'localhost', user: 'your_user', password: 'your_password', database: 'your_db'});

const usersColumns = {
	id: {type: 'INTEGER', primaryKey: true, autoIncrement: true},
	name: {type: 'TEXT', notNull: true},
	email: {type: 'TEXT', unique: true},
} as const;
type UsersSchema = {[K in keyof typeof usersColumns]: ColumnDefinition};
const usersTable: TableDefinition<UsersSchema> = {tableName: 'users', schema: {columns: usersColumns}};

class UsersTable extends TableBase<UsersSchema> {
	constructor() {
		super(usersTable);
	}

	// allowedColumns names the columns that a call may write or filter on.
	insertUser(data: {name: string; email: string}) {
		return this.insert({allowedColumns: ['name', 'email'], options: {data, returnField: 'id'}});
	}

	selectUsers(where?: {name?: string; email?: string}) {
		return this.select({allowedColumns: ['name', 'email'], options: {where, columnsToReturn: ['id', 'name']}});
	}
}

const users = new UsersTable();

// Every call returns its query before it runs.
const insert = users.insertUser({name: 'John', email: 'john@example.com'});
console.log(insert.query.sqlText, insert.query.values);

const created = await insert.execute();
const johns = await users.selectUsers({name: 'John'}).execute();
```

The same steps in full, with updates and chained inserts across tables, are in [Quick start](docs/quick-start.md).

## Core Features

- [Core features](docs/features/core-features.md): query inspection, query operators, projection control, the transaction builder, safe updates, audit fields and joins.
- [Chained insert and update builder](docs/features/chained-builder.md): several inserts and updates in one statement.
- [Enhanced TableBase](docs/features/enhanced-table-base.md): a registry of related tables for chained operations.

## Migrations & Schema Drift

pg-lightquery does not run migrations. Pair it with a dedicated migration tool, such as [node-pg-migrate](https://github.com/salsita/node-pg-migrate). Your table definitions still drive the work. `generateMigration` compares them with a database and drafts the migration. `checkSchemaDrift` fails fast when a database and the definitions disagree. Both are imported from `pg-lightquery/schema`. The column types, default expressions with `sqlExpression`, foreign keys, both tools and their limits are described in [Schema: column types, drift check and migration drafts](docs/features/schema.md).

## Testing Made Easy

```typescript
describe('User Operations', () => {
	it('generates correct SQL', () => {
		const query = users.selectUsers({name: 'John'});

		expect(query.query.sqlText).toContain('SELECT');
		expect(query.query.sqlText).toContain('WHERE "name" = $1');
		expect(query.query.values).toEqual(['John']);
	});

	it('executes and returns data', async () => {
		const result = await users.selectUsers({email: 'john@example.com'}).execute();
		expect(result).toHaveLength(1);
	});

	it('handles chained inserts correctly', async () => {
		// usersDb and postsDb are the db objects of two table classes: this.db inside each class
		const chainedInsert = createChainedInsert()
			.insert('new_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
			.insertWithReference('user_post', postsDb, postData, {
				from: 'new_user',
				field: 'id',
				to: 'userId',
			}, {allowedColumns: '*'})
			.selectFrom('new_user')
			.build();

		expect(chainedInsert.queries[0].sqlText).toContain('WITH new_user AS');
		expect(chainedInsert.queries[0].sqlText).toContain('INSERT INTO users');
		expect(chainedInsert.queries[0].sqlText).toContain('INSERT INTO posts');
	});
});
```

## Performance & Dependencies

- **Minimal footprint**: Only 3 dependencies (`pg`, `mocklogs`, `uuid`)
- **Parameterized queries**: Built-in SQL injection protection
- **Efficient execution**: Deferred execution prevents unnecessary queries
- **TypeScript optimized**: Full type inference and checking
- **CTE optimization**: Efficient multi-table operations with proper parameter handling

## Compared to Other Libraries

| Feature              | pg-lightquery     | Prisma     | TypeORM    | Raw SQL   |
| -------------------- | ----------------- | ---------- | ---------- | --------- |
| **Type Safety**      | ✅ Full           | ✅ Full    | ⚠️ Partial | ❌ None   |
| **Query Inspection** | ✅ Built-in       | ❌ No      | ❌ No      | ✅ Manual |
| **Chained Inserts**  | ✅ Type-safe      | ❌ No      | ❌ No      | ⚠️ Manual |
| **Bundle Size**      | ✅ Small          | ❌ Large   | ❌ Large   | ✅ None   |
| **Complex Joins**    | ✅ Type-safe      | ⚠️ Limited | ⚠️ Limited | ✅ Manual |
| **Update Safety**    | ✅ Required WHERE | ⚠️ Manual  | ⚠️ Manual  | ⚠️ Manual |
| **Audit Fields**     | ✅ Automatic      | ❌ Manual  | ❌ Manual  | ⚠️ Manual |
| **Learning Curve**   | ✅ Minimal        | ❌ Steep   | ❌ Steep   | ✅ None   |
| **Flexibility**      | ✅ High           | ⚠️ Medium  | ⚠️ Medium  | ✅ Full   |

## API Reference

The core types, the chained builder, the enhanced table base, the query operators and the audit fields are in [API reference](docs/api-reference.md).

## Contributing

Contributions are welcome! Please check out our [GitHub repository](https://github.com/dr-aiuta/pgquery).

## License

ISC License
