# API Reference

## Core Types

```typescript
// All methods return QueryResult<T>
interface QueryResult<T> {
	query: QueryObject; // Inspect SQL and parameters
	execute(): Promise<T>; // Execute when ready
}

interface QueryObject {
	sqlText: string; // Generated SQL
	values: any[]; // Parameterized values
}

// The data of an insert, an update or a chain step. null is accepted for every column and writes NULL.
type WriteData<T extends Record<string, ColumnDefinition>> = {[K in keyof SchemaToData<T>]?: SchemaToData<T>[K] | null};
```

`QueryObject` and `WriteData` are exported from `pg-lightquery`. See [Writes: WriteData](features/writes.md#writedata).

## Chained Insert & Update Builder

```typescript
// Create a new chained insert builder
const builder = createChainedInsert();

// INSERT operations
builder.insert(cteName, table, data, options);
builder.insertWithReference(cteName, table, data, reference, options);
builder.insertWithReferenceIf(condition, cteName, table, data, reference, options);

// UPDATE operations
builder.update(cteName, table, data, where, options);
builder.updateWithReference(cteName, table, data, where, reference, options);
builder.updateIf(condition, cteName, table, data, where, options);
builder.updateWithReferenceIf(condition, cteName, table, data, where, reference, options);

// Set final SELECT. columns is '*', one column name or an array of names.
builder.selectFrom(cteName, columns);

// Build and execute
const result = builder.build();
const results = await result.execute();
```

`table` is the `db` object of a table. A step name, the `from` and the `field` of a reference and the `selectFrom` columns must be plain identifiers. See [Chained insert and update builder](features/chained-builder.md).

## Enhanced TableBase

```typescript
class MyTable extends EnhancedTableBase<MySchema> {
	constructor() {
		super(tableDefinition);

		// Register related tables
		this.registerRelatedTable('related_table', {tableDefinition: relatedTableDef});
		this.registerRelatedTable('other_table', {tableDefinition: otherTableDef});
	}

	// Use chained inserts with registered tables
	complexInsertOperation() {
		return this.createChainedInsert()
			.insert('main', this.db, data, {allowedColumns: '*'})
			.insertIntoTableWithReference('related', 'related_table', relatedData, reference, {allowedColumns: '*'})
			.selectFrom('main')
			.build();
	}

	// Use chained updates with registered tables
	complexUpdateOperation() {
		return this.createChainedInsert()
			.update('main_update', this.db, data, where, {allowedColumns: '*'})
			.updateTableWithReference('related_update', 'related_table', relatedData, where, reference, {allowedColumns: '*'})
			.updateTableIf(condition, 'conditional_update', 'other_table', data, where, {allowedColumns: '*'})
			.selectFrom('main_update')
			.build();
	}
}
```

## Query Operators

```typescript
// Available keys for WHERE conditions
type QueryOperators = {
	'field.like': string; // LIKE pattern matching
	'field.in': any[] | string; // = ANY(array). A comma-separated string is split.
	'field.not': any; // NOT EQUAL
	'field.startDate': string; // Date >= value
	'field.endDate': string; // Date <= value
	'field.orderBy': 'ASC' | 'DESC'; // ORDER BY
	'field.null': boolean; // true: IS NULL, false: IS NOT NULL
	limit: number; // LIMIT
	offset: number; // OFFSET
	// A JSON column takes an object with at least one key. Each key becomes "jsonField" ->> $n = $m.
	jsonField: {[key: string]: any};
};
```

Any other operator throws `QueryInputError`. See [Filters, sorting and paging](features/filters.md).

## Audit Field Configuration

```typescript
// Optional lastChangedBy field in schema
const schema = {
	// ... other fields
	lastChangedBy: {
		type: 'TEXT',
		notNull: false, // Optional field
	},
};

// Written with the default value 'SERVER'
this.insert({allowedColumns: ['name'], options: {data}});

// Written with a custom value
this.insert({allowedColumns: ['name'], options: {data, idUser: 'custom-user-id'}});
```
