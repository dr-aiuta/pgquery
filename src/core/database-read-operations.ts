/**
 * Purpose:
 * The read operations of a table: `select`, and `selectWithCustomSchema` for predefined SQL with its own columns.
 *
 * Responsibilities:
 * - Check the columns a caller may filter on, and build the WHERE, ORDER BY and paging clause.
 * - Build the SELECT, or wrap the predefined SQL, and return the query with its `execute` function.
 *
 * Boundaries:
 * - The column checks it calls live in `database-operations-base.ts`.
 * - The clause itself is built in `query-constructor.ts`. Writes live in `database-operations.ts`.
 */

import * as queryExecutor from '../utils/query-executor';
import * as arrayUtils from '../utils/array-utils';
import {SchemaToData, ColumnTypeMapping} from '../types/core-types';
import {QueryResultRow} from 'pg';
import {
	QueryObject,
	QueryResult,
	BaseOptions,
	SelectOptions,
	CustomBaseOptions,
	CustomSelectOptions,
} from '../utils/query-utils';
import {queryConstructor, SAFE_IDENTIFIER} from './query-constructor';
import {QueryInputError} from '../utils/query-input-error';
import {DatabaseOperationsBase} from './database-operations-base';
import {wrapPredefinedSQL} from './predefined-sql';

/** The read operations of a table. */
export class DatabaseReadOperations<
	T extends Record<string, {type: keyof ColumnTypeMapping}>
> extends DatabaseOperationsBase<T> {
	/**
	 * Custom select operation for predefined SQL with custom schema types
	 * Allows filtering and column selection based on joined result schema
	 * Available to table implementers through composition
	 *
	 * The predefined SQL is wrapped as a subquery when a filter, a sort key, a paging key
	 * or a column list is added. Filters therefore name the columns of its result.
	 */
	public selectWithCustomSchema<U extends QueryResultRow, CustomSchema extends Record<string, any>>(
		input: CustomBaseOptions<CustomSchema> & {options?: CustomSelectOptions<CustomSchema>}
	): QueryResult<Partial<U>[]> {
		const {allowedColumns, predefinedSQL, options = {}} = input ?? ({} as typeof input);
		this.requireAllowedColumns('selectWithCustomSchema', allowedColumns);
		if (!predefinedSQL) {
			throw new QueryInputError('predefinedSQL is required when using selectWithCustomSchema');
		}
		const {where = {}, ignoreUnknownKeys = false, includeMetadata = false, schemaColumns, columnsToReturn} = options;

		// For custom schema, we'll treat columns differently since we're not bound to the table schema.
		// With '*', use the provided schemaColumns as the allow-list when available. Without one,
		// queryConstructor still restricts wildcard fields to plain identifiers.
		// limit and offset are paging keys, not columns. They are allowed next to an explicit list,
		// as select does. The bare wildcard already accepts them.
		const pagingKeys = ['"limit"', '"offset"'];
		const treatedAllowedColumns: string[] = Array.isArray(allowedColumns)
			? allowedColumns.map((col) => `"${col.toString()}"`).concat(pagingKeys)
			: schemaColumns
				? Object.keys(schemaColumns)
						.map((col) => `"${col}"`)
						.concat(pagingKeys)
				: ['*'];

		const {sqlQuery: clause, urlQueryValuesArray: clauseValues} = queryConstructor(treatedAllowedColumns, where, {
			ignoreUnknownKeys,
			maxLimit: this.maxLimit,
		});

		// The columns to return are written into the SQL text, so each one is checked first:
		// against schemaColumns when given, and as a plain identifier otherwise.
		let projection = '*';
		if (columnsToReturn !== undefined && columnsToReturn !== '*') {
			if (!Array.isArray(columnsToReturn)) {
				throw new QueryInputError(`Invalid columnsToReturn. Expected '*' or an array of column names.`);
			}
			if (columnsToReturn.length === 0) {
				throw new QueryInputError(`No column to return: the list is empty. Pass '*' or at least one column.`);
			}
			arrayUtils.checkArrayUniqueness(columnsToReturn);
			for (const column of columnsToReturn) {
				const name = String(column);
				const known = schemaColumns
					? Object.prototype.hasOwnProperty.call(schemaColumns, name)
					: SAFE_IDENTIFIER.test(name);
				if (!known) {
					throw new QueryInputError(`Column ${name} is not in the provided schema`);
				}
			}
			projection = columnsToReturn.map((column) => `"${String(column)}"`).join(', ');
		}

		const queryObject = wrapPredefinedSQL(predefinedSQL, projection, clause, clauseValues);

		return {
			query: queryObject,
			execute: async (): Promise<Partial<U>[]> => {
				const result = await queryExecutor.executeSelectQuery(queryObject.sqlText, queryObject.values);
				return result as Partial<U>[];
			},
		};
	}

	/**
	 * Low-level select operation with new standardized interface
	 * Available to table implementers through composition
	 *
	 * @param input - Configuration object containing:
	 *   - allowedColumns: Controls which columns can be used in WHERE clauses (security/validation).
	 *     It has no default. A where key outside it throws, unless ignoreUnknownKeys is set.
	 *   - predefinedSQL: Optional pre-written SQL query. It is wrapped as a subquery when a clause
	 *     or a column list is added.
	 *   - options: Additional query options including:
	 *     - columnsToReturn: Controls which columns are returned in the SELECT statement (projection)
	 *     - where: Query conditions
	 *     - ignoreUnknownKeys: Drop where keys outside allowedColumns, where the default is to throw
	 *
	 * @example
	 * // Security: Only allow filtering by 'id' and 'name', but return all columns
	 * select({
	 *   allowedColumns: ['id', 'name'],
	 *   options: {
	 *     where: { id: 123 },
	 *     columnsToReturn: '*'
	 *   }
	 * })
	 *
	 * @example
	 * // Projection: Allow all WHERE conditions, but only return specific columns
	 * select({
	 *   allowedColumns: '*',
	 *   options: {
	 *     where: { status: 'active' },
	 *     columnsToReturn: ['id', 'name', 'email']
	 *   }
	 * })
	 */
	public select<U extends QueryResultRow = SchemaToData<T>>(
		input: BaseOptions<T> & {options?: SelectOptions<T>}
	): QueryResult<Partial<U>[]> {
		// allowedColumns: which columns can be used in WHERE clauses (security/validation)
		// predefinedSQL: optional pre-written SQL query to extend
		// options: additional query options like where conditions, columns to return, etc.
		const {allowedColumns, predefinedSQL, options = {}} = input ?? ({} as typeof input);
		this.requireAllowedColumns('select', allowedColumns);
		const {where = {}, ignoreUnknownKeys = false, includeMetadata = false, schemaColumns, columnsToReturn} = options;

		// Process and validate the allowed columns for WHERE clause validation
		// This ensures only valid columns are used in WHERE conditions and adds pagination support
		const treatedAllowedColumns = this.treatAllowedColumns(allowedColumns, ['limit', 'offset'], schemaColumns);

		// Build the WHERE clause and extract parameter values
		// The queryConstructor creates parameterized queries to prevent SQL injection
		// It returns both the WHERE clause SQL and an array of parameter values
		const {sqlQuery: whereClause, urlQueryValuesArray} = queryConstructor(
			treatedAllowedColumns.map((col) => `"${col.toString()}"`), // Quote column names for SQL safety
			where,
			{ignoreUnknownKeys, maxLimit: this.maxLimit}
		);

		let queryObject: QueryObject;

		if (predefinedSQL) {
			// Branch 1: predefined SQL. Its own column list stands unless columnsToReturn narrows it.
			const projection = columnsToReturn === undefined ? '*' : this.projection(columnsToReturn, schemaColumns);
			queryObject = wrapPredefinedSQL(predefinedSQL, projection, whereClause, urlQueryValuesArray);
		} else {
			// Branch 2: Build a standard SELECT query from scratch
			// If columnsToReturn is not specified, fall back to allowedColumns for backward compatibility
			const returnColumns = columnsToReturn !== undefined ? columnsToReturn : allowedColumns;
			const columnsToSelect = this.projection(returnColumns, schemaColumns);

			queryObject = {
				sqlText: `SELECT ${columnsToSelect} FROM ${this.tableName} ${whereClause}`,
				values: urlQueryValuesArray,
			};
		}

		// Return a QueryResult object with the query and an execute function
		return {
			query: queryObject, // The SQL query and parameters for inspection/logging
			execute: async (): Promise<Partial<U>[]> => {
				const result = await queryExecutor.executeSelectQuery(queryObject.sqlText, queryObject.values);
				return result as Partial<U>[];
			},
		};
	}
}
