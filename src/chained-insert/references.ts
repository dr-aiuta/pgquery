/**
 * Purpose:
 * Writes a reference to a previous step into the INSERT or UPDATE of a chain step.
 *
 * Responsibilities:
 * - Add the referenced column to an INSERT, with a subquery on the previous step as its value.
 * - Add the referenced column to the SET clause of an UPDATE in the same way.
 *
 * Boundaries:
 * - It parses the SQL text that the library built for the step. It is not a general SQL parser.
 * - The values of the statement are left as they are. A reference adds no placeholder.
 */

/**
 * Inject a CTE reference into the UPDATE statement
 */
export function injectUpdateReference(
	sql: string,
	values: any[],
	reference: {from: string; field: string; to: string}
): {modifiedSQL: string; newValues: any[]} {
	// Parse the UPDATE statement to add the referenced field
	const updateMatch = sql.match(/UPDATE\s+(\w+)\s+SET\s+(.+?)\s+WHERE/i);

	if (!updateMatch) {
		throw new Error('Unable to parse UPDATE statement for reference injection');
	}

	const [fullMatch, tableName, setPart] = updateMatch;

	// Add the referenced column to the SET clause
	const cteReference = `(SELECT "${reference.field}" FROM ${reference.from})`;
	const newSetPart = `${setPart}, "${reference.to}" = ${cteReference}`;

	// Reconstruct the UPDATE with WHERE and RETURNING clauses
	const remainingSQL = sql.substring(fullMatch.length);
	const modifiedSQL = `UPDATE ${tableName} SET ${newSetPart} WHERE${remainingSQL}`;

	return {
		modifiedSQL,
		newValues: values, // Values array stays the same since we're using a subquery
	};
}

/**
 * Inject a CTE reference into the INSERT statement
 */
export function injectReference(
	sql: string,
	values: any[],
	reference: {from: string; field: string; to: string}
): {modifiedSQL: string; newValues: any[]} {
	const cteReference = `(SELECT "${reference.field}" FROM ${reference.from})`;
	const returningMatch = sql.match(/RETURNING (.+)$/i);
	const returningClause = returningMatch ? ` RETURNING ${returningMatch[1]}` : '';

	// An insert with no column of its own is INSERT INTO t DEFAULT VALUES.
	// The referenced column is then the only one.
	const defaultValuesMatch = sql.match(/^INSERT INTO (\w+) DEFAULT VALUES/i);
	if (defaultValuesMatch) {
		const table = defaultValuesMatch[1];
		return {
			modifiedSQL: `INSERT INTO ${table} ("${reference.to}") VALUES (${cteReference})${returningClause}`,
			newValues: values,
		};
	}

	// Parse the INSERT statement to add the referenced field
	const insertMatch = sql.match(/INSERT INTO (\w+) \(([^)]+)\)\s*VALUES \(([^)]+)\)/i);

	if (!insertMatch) {
		throw new Error('Unable to parse INSERT statement for reference injection');
	}

	const [, tableName, columnsPart, valuesPart] = insertMatch;

	// Add the referenced column
	const columns = columnsPart + `, "${reference.to}"`;

	// Add the CTE reference to values
	const newValues = valuesPart + `, ${cteReference}`;

	// Reconstruct the INSERT with RETURNING clause
	const modifiedSQL = `INSERT INTO ${tableName} (${columns}) VALUES (${newValues})${returningClause}`;

	return {
		modifiedSQL,
		newValues: values, // Values array stays the same since we're using a subquery
	};
}
