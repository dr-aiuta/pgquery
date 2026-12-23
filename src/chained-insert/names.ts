/**
 * Purpose:
 * The check of the names of a chain that are written into the SQL text with no table definition to vouch for them.
 *
 * Responsibilities:
 * - Check the name of a step, and the field of a reference to an earlier step.
 * - Check and quote the column list of the final SELECT.
 *
 * Boundaries:
 * - A column of a table is checked against its definition, in `steps.ts` and in `core/database-operations-base.ts`.
 *
 * Invariants: a name that passes is a plain identifier, so it cannot carry SQL, quoted or not.
 */

import {SAFE_IDENTIFIER} from '../core/query-constructor';
import {QueryInputError} from '../utils/query-input-error';

/**
 * Checks a name that no table definition can vouch for, and returns it as it is.
 * A name that passes holds letters, digits and underscores only, so it cannot carry SQL.
 */
export function plainName(name: unknown, kind: string): string {
	if (typeof name !== 'string' || !SAFE_IDENTIFIER.test(name)) {
		throw new QueryInputError(
			`Invalid ${kind}: ${String(name)}. Expected letters, digits and underscores, not starting with a digit.`
		);
	}
	return name;
}

/** The column list of the final SELECT: '*', or checked names in double quotes. */
export function selectColumns(columns: unknown): string {
	if (columns === '*') {
		return '*';
	}
	const names: unknown[] = Array.isArray(columns) ? columns : [columns];
	if (names.length === 0) {
		throw new QueryInputError(`Invalid selectFrom column: an empty list. Expected '*', a name or a list of names.`);
	}
	return names.map((name) => `"${plainName(name, 'selectFrom column')}"`).join(', ');
}
