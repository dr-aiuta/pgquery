/**
 * Purpose:
 * Prepares the data of a write, and renumbers placeholders.
 *
 * Responsibilities:
 * - Pick the columns and values of an insert or an update from the data and the allowed columns.
 * - Prepare the assignments of an upsert.
 * - Shift or find the placeholder numbers of an SQL text.
 *
 * Boundaries:
 * - The types of queries and options live in `query-types.ts`, and are exported from here too.
 * - The SQL text of a write is built in `query-builder.ts`.
 */

import {ColumnDefinition} from '../types/core-types';
import {WriteData} from './query-types';
import {UniqueArray} from '../types/utility-types';

/**
 * Extracts column names and values for insert operations and prepares update assignments for conflict handling.
 *
 * @param dataToBeInserted - An object containing key-value pairs where keys are column names and values are the values to insert.
 * @param allowedColumns - An array of allowed column names (quoted) to include in the insert operation.
 * @param tableColumns - An object representing the table's columns and their definitions.
 * @param primaryKeyColumn - An array of column names to exclude from update assignments: the primary key
 *   columns, plus the conflict target columns when the upsert names its own target.
 *
 * @returns An object containing:
 *   - columnsNamesForInsert: Column names to be included in the insert operation.
 *   - columnValuesForInsert: Values to be inserted corresponding to the column names.
 *   - assignmentsForConflictUpdate: Update assignments to handle conflicts for non-primary key columns.
 *   - dataColumnCount: How many columns came from the data. lastChangedBy, which is added here, does not count.
 */
export function extractInsertAndUpdateAssignmentParts<T extends Record<string, ColumnDefinition>>(
	dataToBeInserted: WriteData<T>,
	allowedColumns: UniqueArray<(keyof T)[]>,
	tableColumns: {[K in keyof T]: ColumnDefinition},
	primaryKeyColumns: UniqueArray<(keyof T)[]>,
	idUser: string
): {
	columnsNamesForInsert: string[];
	columnValuesForInsert: any[];
	assignmentsForConflictUpdate: string[];
	dataColumnCount: number;
} {
	const columnsNamesForInsert: string[] = [];
	const columnValuesForInsert: any[] = [];
	const assignmentsForConflictUpdate: string[] = [];

	Object.entries(dataToBeInserted).forEach(([column, value]) => {
		// Only undefined is skipped. null is a value: it writes NULL.
		if (allowedColumns.includes(column as keyof T) && value !== undefined) {
			columnsNamesForInsert.push(column);
			columnValuesForInsert.push(value);
			if (!primaryKeyColumns.includes(column as keyof T)) {
				assignmentsForConflictUpdate.push(`"${column}" = EXCLUDED."${column}"`);
			}
		}
	});

	const dataColumnCount = columnsNamesForInsert.length;

	if ('lastChangedBy' in tableColumns) {
		columnsNamesForInsert.push('lastChangedBy');
		columnValuesForInsert.push(idUser);
	}

	return {columnsNamesForInsert, columnValuesForInsert, assignmentsForConflictUpdate, dataColumnCount};
}

/**
 * Extracts column names and values for update operations.
 *
 * @param dataToBeUpdated - An object containing key-value pairs where keys are column names and values are the values to update.
 * @param allowedColumns - An array of allowed column names to include in the update operation.
 * @param tableColumns - An object representing the table's columns and their definitions.
 * @param idUser - User ID for tracking changes.
 *
 * @returns An object containing:
 *   - columnsNamesForUpdate: Column names to be included in the update operation.
 *   - columnValuesForUpdate: Values to be updated corresponding to the column names.
 *   - dataColumnCount: How many columns came from the data. lastChangedBy, which is added here, does not count.
 */
export function extractUpdateParts<T extends Record<string, ColumnDefinition>>(
	dataToBeUpdated: WriteData<T>,
	allowedColumns: UniqueArray<(keyof T)[]>,
	tableColumns: {[K in keyof T]: ColumnDefinition},
	idUser: string
): {
	columnsNamesForUpdate: string[];
	columnValuesForUpdate: any[];
	dataColumnCount: number;
} {
	const columnsNamesForUpdate: string[] = [];
	const columnValuesForUpdate: any[] = [];

	Object.entries(dataToBeUpdated).forEach(([column, value]) => {
		// Only undefined is skipped. null is a value: it writes NULL.
		if (allowedColumns.includes(column as keyof T) && value !== undefined) {
			columnsNamesForUpdate.push(column);
			columnValuesForUpdate.push(value);
		}
	});

	const dataColumnCount = columnsNamesForUpdate.length;

	// Add lastChangedBy if it exists in the table schema
	if ('lastChangedBy' in tableColumns) {
		columnsNamesForUpdate.push('lastChangedBy');
		columnValuesForUpdate.push(idUser);
	}

	return {columnsNamesForUpdate, columnValuesForUpdate, dataColumnCount};
}

/**
 * A value of a write that is read from an earlier step of a chain, where a bound parameter would stand.
 *
 * Only the chained builder creates one, from names it has checked. The class is not exported
 * from the package, and a value is recognized by `instanceof`, so data that comes from a request
 * can never pass for one.
 */
export class StepReference {
	constructor(public readonly sql: string) {}
}

/**
 * Splits the values of a write into what stands in the statement and what is bound.
 * A value gets the next placeholder. A step reference is written as its subquery and binds nothing.
 */
export function bindValues(values: any[]): {expressions: string[]; bound: any[]} {
	const bound: any[] = [];
	const expressions = values.map((value) => {
		if (value instanceof StepReference) {
			return value.sql;
		}
		bound.push(value);
		return `$${bound.length}`;
	});
	return {expressions, bound};
}

export function adjustPlaceholders(sql: string, offset: number): string {
	return sql.replace(/\$(\d+)/g, (_, num) => {
		const newNum = parseInt(num, 10) + offset;
		return `$${newNum}`;
	});
}

export function findMaxPlaceholder(sqlText: string): number {
	// Find the highest placeholder number in predefinedSQL.sqlText
	const placeholderRegex = /\$(\d+)/g;
	let match;
	let maxPlaceholder = 0;
	while ((match = placeholderRegex.exec(sqlText)) !== null) {
		const placeholderNumber = parseInt(match[1], 10);
		if (placeholderNumber > maxPlaceholder) {
			maxPlaceholder = placeholderNumber;
		}
	}
	return maxPlaceholder;
}

// The shapes of a query, of its result and of the options of each operation live in query-types.ts.
export type {
	QueryObject,
	QueryResult,
	TransactionResult,
	AllowedColumns,
	WriteData,
	OnConflict,
	BaseOptions,
	UpdateBaseOptions,
	InsertOptions,
	SelectOptions,
	UpdateOptions,
	CustomBaseOptions,
	CustomSelectOptions,
} from './query-types';

export default {
	extractInsertAndUpdateAssignmentParts,
	adjustPlaceholders,
};
