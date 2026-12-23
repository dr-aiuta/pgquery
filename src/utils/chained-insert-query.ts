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
 * - Writing a reference into a statement lives in `chained-insert-references.ts`.
 * - It runs nothing. `chained-insert-builder.ts` executes the query.
 */

import {QueryObject} from './query-utils';
import {InsertStep, UpdateStep} from './chained-insert-steps';
import {injectReference, injectUpdateReference} from './chained-insert-references';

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
	let parameterOffset = 0;

	// Process each insert step
	for (const step of insertSteps) {
		const processedStep = processInsertStep(step, parameterOffset);
		cteDefinitions.push(`${step.cteName} AS (\n  ${processedStep.sql}\n)`);
		allValues.push(...processedStep.values);
		parameterOffset += processedStep.values.length;
	}

	// Process each update step
	for (const step of updateSteps) {
		const processedStep = processUpdateStep(step, parameterOffset);
		cteDefinitions.push(`${step.cteName} AS (\n  ${processedStep.sql}\n)`);
		allValues.push(...processedStep.values);
		parameterOffset += processedStep.values.length;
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
 * Process a single insert step, handling parameter offsets and references
 */
function processInsertStep(step: InsertStep, offset: number): {sql: string; values: any[]} {
	let {sqlText, values} = step.query;

	// Remove trailing semicolon
	sqlText = sqlText.trim().replace(/;$/, '');

	// Adjust parameter numbers for offset
	if (offset > 0) {
		sqlText = sqlText.replace(/\$(\d+)/g, (match, num) => {
			const newNum = parseInt(num, 10) + offset;
			return `$${newNum}`;
		});
	}

	// Handle reference injection
	if (step.reference) {
		const {modifiedSQL, newValues} = injectReference(sqlText, values, step.reference);
		sqlText = modifiedSQL;
		values = newValues;
	}

	return {sql: sqlText, values};
}

/**
 * Process a single update step, handling parameter offsets and references
 */
function processUpdateStep(step: UpdateStep, offset: number): {sql: string; values: any[]} {
	let {sqlText, values} = step.query;

	// Remove trailing semicolon
	sqlText = sqlText.trim().replace(/;$/, '');

	// Adjust parameter numbers for offset
	if (offset > 0) {
		sqlText = sqlText.replace(/\$(\d+)/g, (match, num) => {
			const newNum = parseInt(num, 10) + offset;
			return `$${newNum}`;
		});
	}

	// Handle reference injection for updates
	if (step.reference) {
		const {modifiedSQL, newValues} = injectUpdateReference(sqlText, values, step.reference);
		sqlText = modifiedSQL;
		values = newValues;
	}

	return {sql: sqlText, values};
}
