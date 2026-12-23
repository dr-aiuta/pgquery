/**
 * Purpose:
 * Combines SQL that the caller wrote with the clause and the column list that the library generates.
 *
 * Responsibilities:
 * - Send predefined SQL as it was given when there is nothing to add.
 * - Wrap it as a subquery otherwise, and continue its placeholder numbers in the clause.
 *
 * Boundaries:
 * - The clause and the column list are built and checked by the caller, in `database-read-operations.ts`.
 */

import {QueryObject, adjustPlaceholders} from '../utils/query-utils';

export type PredefinedSQL = {sqlText: string; values?: any[]};

/**
 * Combines predefined SQL with a generated clause and a projection.
 *
 * With nothing to add, the predefined SQL is sent exactly as it was given.
 * Otherwise it becomes a subquery, so the clause works whatever the predefined SQL
 * ends with: its own WHERE, a GROUP BY or an ORDER BY. Filters then name the
 * columns of the predefined query's result.
 */
export function wrapPredefinedSQL(
	predefinedSQL: PredefinedSQL,
	projection: string,
	clause: string,
	clauseValues: any[]
): QueryObject {
	const predefinedValues = predefinedSQL.values || [];
	if (clause === '' && projection === '*') {
		return {sqlText: predefinedSQL.sqlText, values: predefinedValues};
	}

	const innerSql = predefinedSQL.sqlText.trim().replace(/;+$/, '');
	// Placeholders of the clause continue after the values of the predefined SQL. The count of
	// those values is used, not a scan of the text, which would also find a "$5" inside a string.
	const adjustedClause = adjustPlaceholders(clause, predefinedValues.length);
	// The line breaks keep a trailing line comment of the predefined SQL from swallowing the rest.
	const sqlText = `SELECT ${projection} FROM (\n${innerSql}\n) AS q ${adjustedClause}`.trim();
	return {sqlText, values: predefinedValues.concat(clauseValues)};
}
