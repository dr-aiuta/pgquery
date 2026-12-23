/**
 * Purpose:
 * The types of a table definition, and the types that a definition gives to the data and the filters of a table.
 *
 * Responsibilities:
 * - Map each column type to its TypeScript type.
 * - Describe a column, a foreign key reference and a table definition.
 * - Derive the row type and the accepted `where` keys from the columns of a table.
 *
 * Boundaries:
 * - Types only. Nothing here runs.
 * - The options of each operation live in `utils/query-types.ts`.
 */

// Type mapping from SQL-like types to TypeScript types

// Type mapping from base types to TypeScript types
export type ColumnTypeMapping = {
	VARCHAR: string;
	TEXT: string;
	UUID: string;
	SMALLINT: number;
	INTEGER: number;
	BIGINT: string | number; // node-postgres returns BIGINT as a string by default to avoid precision loss
	NUMERIC: string | number; // node-postgres returns NUMERIC as a string by default to keep its precision
	REAL: number;
	'DOUBLE PRECISION': number;
	BOOLEAN: boolean;
	JSON: unknown;
	JSONB: unknown;
	DATE: Date | string;
	ENUM: Enumerator | Enumerator[];
	'TIME WITHOUT TIME ZONE': string;
	'TIMESTAMP WITHOUT TIME ZONE': Date | string;
	'TIMESTAMP WITH TIME ZONE': Date | string;
	TIMESTAMPTZ: Date | string; // alias of TIMESTAMP WITH TIME ZONE
};

// Define the base types without parameters
export type BaseColumnType = keyof ColumnTypeMapping;

// Define the enum for possible enumerator values
export type Enumerator = string | number; // ENUM type should support strings and/or numbers

// Referential actions for foreign keys
export type ForeignKeyAction = 'NO ACTION' | 'RESTRICT' | 'CASCADE' | 'SET NULL' | 'SET DEFAULT';

// Foreign key target of a column. `table` may be schema-qualified, e.g. 'auth.users'.
export type ColumnReference = {
	table: string;
	column: string;
	onDelete?: ForeignKeyAction;
	onUpdate?: ForeignKeyAction;
};

// Model definition structure
export type ColumnDefinition<T extends BaseColumnType = any> = {
	type: T;
	primaryKey?: boolean;
	length?: number; // For VARCHAR
	precision?: number; // For NUMERIC
	scale?: number; // For NUMERIC
	enum?: Enumerator | readonly Enumerator[];
	enumTypeName?: string; // PostgreSQL enum type for ENUM columns, may be schema-qualified. Defaults to '<table>_<column>'
	autoIncrement?: boolean;
	unique?: boolean;
	notNull?: boolean;
	// Default value. A string is a literal. Use sqlExpression('now()') for an SQL expression.
	// For compatibility, exactly 'now()', 'CURRENT_TIMESTAMP', 'CURRENT_DATE' and 'gen_random_uuid()',
	// in any case, are still read as expressions. null and undefined both mean no default.
	default?: any;
	references?: ColumnReference; // Foreign key
};

// Helper type to transform the model definition into an instance type
export type SchemaToData<M extends Record<string, ColumnDefinition>> = {
	[K in keyof M]: ColumnTypeMapping[M[K]['type']];
};

// // Utility type to make properties mutable (remove readonly)
export type Mutable<T> = {
	-readonly [P in keyof T]: T[P];
};

export type ConditionSuffixes = 'not' | 'startDate' | 'endDate' | 'like' | 'in' | 'orderBy' | 'null';

export type QueryConditionKeys<T extends Record<string, ColumnDefinition>> =
	| Extract<keyof SchemaToData<T>, string>
	| `${Extract<keyof SchemaToData<T>, string>}.${ConditionSuffixes}`;

// limit and offset are paging keys, not columns. Each takes a non-negative integer,
// as a number or a numeric string.
export type QueryParams<T extends Record<string, ColumnDefinition>> = {
	[key in QueryConditionKeys<T>]?: any;
} & {
	limit?: number | string;
	offset?: number | string;
};

// Table types
export interface ColumnsDefinition {
	[columnName: string]: ColumnDefinition;
}

export interface TableDefinition<T> {
	tableName: string;
	// The highest `limit` a select on this table accepts. A higher limit throws. Without it there is no ceiling.
	maxLimit?: number;
	schema: {
		columns: {
			[K in keyof T]: ColumnDefinition;
		};
		// index
	};
}

// Database types
export type DatabaseSchema<T> = {
	[tableName: string]: TableDefinition<T>;
};
