/**
 * Purpose:
 * Assembles the steps of a chain into one WITH query.
 *
 * Responsibilities:
 * - Give each step its own name in the WITH list, inserts first and updates after.
 * - Renumber the placeholders of each step so that all the values form one list.
 * - Add the final SELECT, from the named step or from the first one.
 *
 * Boundaries:
 * - A step arrives with its finished query, references included. `steps.ts` builds it.
 * - It runs nothing. `builder.ts` executes the query.
 */

import {QueryObject, adjustPlaceholders} from '../utils/query-utils';
import {InsertStep, UpdateStep} from './steps';

/**
 * Build the complete CTE query
 */
export function buildCTEQuery(
	insertSteps: InsertStep[],
	updateSteps: UpdateStep[],
	finalSelectStep?: {cteName: string; columns: string}
): QueryObject {
	const cteDefinitions: string[] = [];
	const allValues: any[] = [];

	// Process each insert step, then each update step
	for (const step of [...insertSteps, ...updateSteps]) {
		const processedStep = processStep(step, allValues.length);
		cteDefinitions.push(`${step.cteName} AS (\n  ${processedStep.sql}\n)`);
		allValues.push(...processedStep.values);
	}

	// Build the final SQL
	let sql = `WITH ${cteDefinitions.join(',\n')}`;

	// Add final SELECT
	const defaultCteName = insertSteps.length > 0 ? insertSteps[0].cteName : updateSteps[0].cteName;
	const selectStep = finalSelectStep || {cteName: defaultCteName, columns: '*'};
	sql += `\nSELECT ${selectStep.columns} FROM ${selectStep.cteName};`;

	return {
		sqlText: sql,
		values: allValues,
	};
}

/**
 * Process a single step, handling parameter offsets
 */
function processStep(step: InsertStep | UpdateStep, offset: number): {sql: string; values: any[]} {
	const {sqlText, values} = step.query;

	// Remove trailing semicolon, and adjust parameter numbers for offset
	const sql = adjustPlaceholders(sqlText.trim().replace(/;$/, ''), offset);

	return {sql, values};
}
