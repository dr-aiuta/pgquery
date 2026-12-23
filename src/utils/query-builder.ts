/**
 * Purpose:
 * Builds the SQL text of an INSERT and of an UPDATE from column names and values that were already checked.
 *
 * Responsibilities:
 * - Write the INSERT, with DEFAULT VALUES for an empty column list and the ON CONFLICT clause of an upsert.
 * - Write the UPDATE, and renumber the placeholders of its WHERE clause after those of SET.
 *
 * Boundaries:
 * - The RETURNING clause lives in `returning-clause.ts`, and is exported from here too.
 * - Column checks happen before this file is called, in `core/database-operations.ts`.
 */

import {ColumnDefinition} from '../types/core-types';
import {UniqueArray} from '../types/utility-types';
import {returningClause} from './returning-clause';
import {adjustPlaceholders, bindValues} from './query-utils';

export {returningClause};

// Function to construct a SQL condition based on key, index, alias, and rangeField
const constructCondition = (key: string, idx: number, alias: string, rangeField?: string): string => {
	const and = idx === 0 ? '' : 'AND';
	const field = key.split('.')[0];
	const operator = key.split('.')[1] === 'not' ? '<>' : '=';
	const queryValue = `$${idx + 1}`;

	if (field === 'startDate' && rangeField) {
		return ` ${and} ${rangeField} >= ${queryValue}`;
	} else if (field === 'endDate' && rangeField) {
		return ` ${and} ${rangeField} <= ${queryValue}`;
	} else {
		return ` ${and} ${alias}"${field}" ${operator} ${queryValue}`;
	}
};

// Function to build a WHERE clause for SQL queries
const buildWhere = (urlQueryKeysArray: string[], alias: string, rangeField?: string): string => {
	return 'WHERE' + urlQueryKeysArray.map((key, idx) => constructCondition(key, idx, alias, rangeField)).join('');
};

// Function to build a NULL condition in a SQL query
const buildNull = (urlQueryKeysArray: string[], nullKeysArray: string[], alias: string): string => {
	return nullKeysArray
		.map((val, idx) => {
			const and = idx === 0 && urlQueryKeysArray.length === 0 ? '' : 'AND';
			return ` ${and} ${alias}"${val}" IS NULL`;
		})
		.join('');
};

// Function to build an ORDER BY clause for SQL queries
const buildOrderBy = (orderByValuesArray: string[], alias: string): string => {
	return ` ORDER BY ${alias}"${orderByValuesArray[0]}"`; // Assuming one orderBy field for simplicity
};

/**
 * Constructs an SQL INSERT query with optional conflict resolution and returning clause.
 *
 * @param tableName - The name of the table into which the data will be inserted.
 * @param columnsForInsert - Array of column names to be inserted.
 * @param valuesForInsert - Array of values corresponding to the columns to be inserted.
 * @param onConflict - A flag indicating whether to include an ON CONFLICT clause.
 * @param primaryKeyColumns - The conflict target of the ON CONFLICT clause: the primary key column(s),
 *   or the columns of the unique constraint the caller named.
 * @param conflictUpdateAssignments - The SQL assignments for updating columns on conflict.
 * @param returnField - The field(s) to be returned after the insert operation.
 * @param schemaColumns - The columns of the table definition, used to validate returnField.
 *
 * @returns Object The constructed SQL INSERT query string and an array of values.
 */
export function buildInsertSqlQuery<T extends Record<string, ColumnDefinition>>(
	tableName: string,
	columnsForInsert: UniqueArray<(keyof T)[]>,
	valuesForInsert: any[],
	onConflict: boolean,
	primaryKeyColumns: UniqueArray<(keyof T)[]>,
	conflictUpdateAssignments: string[],
	returnField: keyof T | (keyof T)[] | '*' | undefined,
	schemaColumns: Record<string, unknown>
): {sqlText: string; values: any[]} {
	// Interpolating the values as $1, $2, $3, etc. A step reference of a chain is written as its subquery.
	const {expressions, bound} = bindValues(valuesForInsert);
	const placeholders = expressions.join(', ');

	const returning = returningClause(returnField, schemaColumns);

	// With no column to insert, Postgres needs DEFAULT VALUES. An empty column list is a syntax error.
	const insertPart =
		columnsForInsert.length > 0
			? `INSERT INTO ${tableName} ("${columnsForInsert.join('", "')}")
VALUES (${placeholders})`
			: `INSERT INTO ${tableName} DEFAULT VALUES`;

	// Each key column is quoted on its own. With nothing to update, DO UPDATE SET would be empty.
	let conflictPart = '';
	if (onConflict && primaryKeyColumns.length > 0) {
		const conflictTarget = `("${primaryKeyColumns.join('", "')}")`;
		conflictPart =
			conflictUpdateAssignments.length > 0
				? ` ON CONFLICT ${conflictTarget} DO UPDATE SET ${conflictUpdateAssignments.join(', ')}`
				: ` ON CONFLICT ${conflictTarget} DO NOTHING`;
	}

	// Building the SQL text
	const sqlText = `
${insertPart}${conflictPart}
${returning};
	`;

	return {
		sqlText: sqlText.trim(),
		values: bound,
	};
}

/**
 * Constructs an SQL UPDATE query with WHERE clause and optional returning clause.
 *
 * @param tableName - The name of the table to update.
 * @param columnsForUpdate - Array of column names to be updated.
 * @param valuesForUpdate - Array of values corresponding to the columns to be updated.
 * @param whereClause - The WHERE clause (without the WHERE keyword).
 * @param whereValues - Array of values for the WHERE clause parameters.
 * @param returnField - The field(s) to be returned after the update operation.
 * @param schemaColumns - The columns of the table definition, used to validate returnField.
 *
 * @returns Object The constructed SQL UPDATE query string and an array of values.
 */
export function buildUpdateSqlQuery<T extends Record<string, ColumnDefinition>>(
	tableName: string,
	columnsForUpdate: UniqueArray<(keyof T)[]>,
	valuesForUpdate: any[],
	whereClause: string,
	whereValues: any[],
	returnField: keyof T | (keyof T)[] | '*' | undefined,
	schemaColumns: Record<string, unknown>
): {sqlText: string; values: any[]} {
	// Create SET assignments like "column" = $1, "column2" = $2. A step reference of a chain is written as its subquery.
	const {expressions, bound} = bindValues(valuesForUpdate);
	const setAssignments = columnsForUpdate
		.map((column, index) => `"${String(column)}" = ${expressions[index]}`)
		.join(', ');

	// Adjust WHERE clause parameter indices to start after SET parameters
	const adjustedWhereClause = adjustPlaceholders(whereClause, bound.length);

	const returning = returningClause(returnField, schemaColumns);

	// Building the SQL text
	const sqlText = `
UPDATE ${tableName}
SET ${setAssignments}
${adjustedWhereClause}${
		returning
			? `
${returning}`
			: ''
	};
	`.trim();

	// Combine values: SET values first, then WHERE values
	const allValues = [...bound, ...whereValues];

	return {
		sqlText,
		values: allValues,
	};
}

export default {
	buildInsertSqlQuery,
	buildUpdateSqlQuery,
	returningClause,
};
