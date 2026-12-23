/**
 * Purpose:
 * The operations of one table that the table classes and the chained builder call. This file adds the writes.
 *
 * Responsibilities:
 * - Build an INSERT, with its conflict target and its RETURNING clause.
 * - Build an UPDATE, which needs a WHERE clause unless `allowUpdateAll` is set.
 *
 * Boundaries:
 * - Reads live in `database-read-operations.ts`, which this class extends.
 * - The SQL text of a write is assembled in `utils/query-builder.ts`.
 *
 * Invariants: a key of `data` outside `allowedColumns` never reaches the SQL text.
 */

import * as queryUtils from '../utils/query-utils';
import * as queryBuilder from '../utils/query-builder';
import * as queryExecutor from '../utils/query-executor';
import {SchemaToData, ColumnTypeMapping} from '../types/core-types';
import {
	QueryObject,
	QueryResult,
	BaseOptions,
	UpdateBaseOptions,
	InsertOptions,
	UpdateOptions,
	extractUpdateParts,
} from '../utils/query-utils';
import {queryConstructor} from './query-constructor';
import {QueryInputError} from '../utils/query-input-error';
import {DatabaseReadOperations} from './database-read-operations';

/**
 * Internal database operations class - not exposed to end users
 * Contains all low-level database operations that table classes can use
 * through composition rather than inheritance
 */
export class DatabaseOperations<
	T extends Record<string, {type: keyof ColumnTypeMapping}>
> extends DatabaseReadOperations<T> {
	/**
	 * Low-level insert operation with new standardized interface
	 * Available to table implementers through composition
	 *
	 * allowedColumns names the columns that may be written. Keys of `data` outside it are dropped.
	 * A null value writes NULL. Only undefined is skipped.
	 */
	public insert(input: BaseOptions<T> & {options: InsertOptions<T>}): QueryResult<Partial<SchemaToData<T>>[]> {
		const {allowedColumns, options} = input ?? ({} as typeof input);
		this.requireAllowedColumns('insert', allowedColumns);
		const {data, returnField, onConflict = false, idUser = 'SERVER'} = options ?? ({} as typeof options);
		this.requireData('insert', data);

		const treatedAllowedColumns = this.treatAllowedColumns(allowedColumns);

		// On conflict, the key columns and the target columns are never rewritten.
		const conflictTarget = this.conflictTarget(onConflict);
		const keptOnConflict = [...new Set([...this.schema.primaryKeys, ...conflictTarget])];

		const {columnsNamesForInsert, columnValuesForInsert, assignmentsForConflictUpdate, dataColumnCount} =
			queryUtils.extractInsertAndUpdateAssignmentParts(
				data,
				treatedAllowedColumns,
				this.schema.columns,
				keptOnConflict,
				idUser
			);

		// Empty data asks for a row of defaults. Data whose keys were all dropped is a caller error,
		// and must not become a row of defaults. lastChangedBy is written by the library, so it does not count.
		if (dataColumnCount === 0 && Object.keys(data).length > 0) {
			throw new QueryInputError('No valid columns provided for insert operation.');
		}

		const {sqlText, values} = queryBuilder.buildInsertSqlQuery(
			this.tableName,
			columnsNamesForInsert,
			columnValuesForInsert,
			conflictTarget.length > 0,
			conflictTarget,
			assignmentsForConflictUpdate,
			returnField,
			this.schema.columns
		);

		const queryObject: QueryObject = {
			sqlText,
			values,
		};

		return {
			query: queryObject,
			execute: async (): Promise<Partial<SchemaToData<T>>[]> => {
				const result = await queryExecutor.executeInsertQuery<Partial<SchemaToData<T>>>(sqlText, values);
				return result;
			},
		};
	}

	/**
	 * Low-level update operation with new standardized interface
	 * Available to table implementers through composition
	 *
	 * allowedColumns names the columns that may be written. Keys of `data` outside it are dropped.
	 * A null value writes NULL. Only undefined is skipped.
	 */
	public update(input: UpdateBaseOptions<T> & {options: UpdateOptions<T>}): QueryResult<Partial<SchemaToData<T>>[]> {
		const {allowedColumns, options} = input ?? ({} as typeof input);
		if ((input as {predefinedSQL?: unknown} | undefined)?.predefinedSQL !== undefined) {
			throw new QueryInputError(
				'update does not take predefinedSQL. Run the update on its own, or send the whole statement through PostgresConnection.query.'
			);
		}
		this.requireAllowedColumns('update', allowedColumns);
		const {data, where, returnField, idUser = 'SERVER', allowUpdateAll = false} = options ?? ({} as typeof options);
		this.requireData('update', data);

		// Safety check: WHERE clause is required for updates to prevent accidental mass updates
		const hasWhereClause = where && Object.keys(where).length > 0;
		if (!hasWhereClause && !allowUpdateAll) {
			throw new QueryInputError(
				'WHERE clause is required for UPDATE operations. Set allowUpdateAll: true if you intentionally want to update all rows.'
			);
		}

		// Validate and process allowed columns
		const treatedAllowedColumns = this.treatAllowedColumns(allowedColumns);

		// Extract update data parts
		const {columnsNamesForUpdate, columnValuesForUpdate, dataColumnCount} = extractUpdateParts(
			data,
			treatedAllowedColumns,
			this.schema.columns,
			idUser
		);

		// Validate that there's data to update. lastChangedBy is written by the library, so it does not count.
		if (dataColumnCount === 0) {
			throw new QueryInputError('No valid columns provided for update operation.');
		}

		// Build WHERE clause using queryConstructor (only if WHERE conditions exist)
		let whereClause = '';
		let whereValues: any[] = [];

		if (hasWhereClause) {
			// An UPDATE cannot sort. A sort key would put ORDER BY where PostgreSQL expects WHERE.
			const sortKey = Object.keys(where!).find((key) => key.endsWith('.orderBy'));
			if (sortKey) {
				throw new QueryInputError(`Invalid where key for update: ${sortKey}. An update takes filters, not a sort key.`);
			}

			// allowedColumns only governs which columns may be written. Any column of the table
			// schema may be used to select the rows. A key outside the schema throws.
			const whereResult = queryConstructor(
				this.treatAllowedColumns('*').map((col) => `"${col.toString()}"`),
				where!
			);
			whereClause = whereResult.sqlQuery;
			whereValues = whereResult.urlQueryValuesArray;

			// Ensure WHERE clause was generated when expected
			if (!whereClause.trim()) {
				throw new QueryInputError('Failed to generate WHERE clause for update operation.');
			}
		}

		const {sqlText, values} = queryBuilder.buildUpdateSqlQuery(
			this.tableName,
			columnsNamesForUpdate,
			columnValuesForUpdate,
			whereClause,
			whereValues,
			returnField,
			this.schema.columns
		);

		const queryObject: QueryObject = {
			sqlText,
			values,
		};

		return {
			query: queryObject,
			execute: async (): Promise<Partial<SchemaToData<T>>[]> => {
				const result = await queryExecutor.executeUpdateQuery<Partial<SchemaToData<T>>>(sqlText, values);
				return result;
			},
		};
	}
}
