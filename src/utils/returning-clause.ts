import {QueryInputError} from './query-input-error';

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
