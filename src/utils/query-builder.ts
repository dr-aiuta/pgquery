import {ColumnDefinition} from '../types/core-types';
import {UniqueArray} from '../types/utility-types';
import {QueryInputError} from './query-input-error';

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
 * Builds the RETURNING clause for an insert or an update.
 *
 * @param returnField - `'*'`, one column of the table definition, or an array of such columns.
 * `['*']` is read as `'*'`. A missing or falsy value returns nothing.
 * @param columns - The columns of the table definition. Their keys are the accepted names.
 *
 * @returns The clause, or an empty string when nothing is returned.
 *
 * @throws Throws when a name is not a column of the table definition. The name is written
 * into the SQL text inside double quotes, so only known columns are accepted.
 */
export function returningClause(returnField: unknown, columns: Record<string, unknown>): string {
	// Any falsy value means no RETURNING clause, as before 0.4.7. That includes false and 0.
	if (!returnField) {
		return '';
	}
	// A one-element ['*'] is the wildcard too. It produced RETURNING * before 0.4.7.
	if (returnField === '*' || (Array.isArray(returnField) && returnField.length === 1 && returnField[0] === '*')) {
		return 'RETURNING *';
	}

	const fields: unknown[] = Array.isArray(returnField) ? returnField : [returnField];
	if (fields.length === 0) {
		return '';
	}

	fields.forEach((field) => {
		if (typeof field !== 'string' || !Object.prototype.hasOwnProperty.call(columns, field)) {
			throw new QueryInputError(
				`Invalid returnField: ${String(field)}. Expected '*' or a column of the table definition.`
			);
		}
	});

	return `RETURNING ${fields.map((field) => `"${field}"`).join(', ')}`;
}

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
	// Interpolating the values as $1, $2, $3, etc.
	const placeholders = valuesForInsert.map((_, index) => `$${index + 1}`).join(', ');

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
		values: valuesForInsert,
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
	// Create SET assignments like "column" = $1, "column2" = $2
	const setAssignments = columnsForUpdate.map((column, index) => `"${String(column)}" = $${index + 1}`).join(', ');

	// Adjust WHERE clause parameter indices to start after SET parameters
	const adjustedWhereClause = whereClause.replace(/\$(\d+)/g, (match, num) => {
		const newNum = parseInt(num, 10) + valuesForUpdate.length;
		return `$${newNum}`;
	});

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
	const allValues = [...valuesForUpdate, ...whereValues];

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
