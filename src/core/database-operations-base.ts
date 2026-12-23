/**
 * Purpose:
 * What the read and the write operations of a table share: the table definition and the checks on column lists.
 *
 * Responsibilities:
 * - Hold the table name, the columns, the primary key and the limit ceiling.
 * - Check and expand `allowedColumns`, and build the column list of a SELECT.
 * - Wrap predefined SQL as a subquery, and resolve the conflict target of an upsert.
 * - Collect statements into a transaction.
 *
 * Boundaries:
 * - It builds no statement of its own. `database-read-operations.ts` and `database-operations.ts` do.
 */

import * as queryExecutor from '../utils/query-executor';
import * as arrayUtils from '../utils/array-utils';
import * as classUtils from '../utils/class-utils';
import {TableDefinition} from '../types/core-types';
import {ColumnDefinition, ColumnTypeMapping} from '../types/core-types';
import {QueryArrayResult} from 'pg';
import {QueryObject, adjustPlaceholders, findMaxPlaceholder, TransactionResult, OnConflict} from '../utils/query-utils';
import {QueryInputError} from '../utils/query-input-error';

export type PredefinedSQL = {sqlText: string; values?: any[]};

/** What the read and the write operations of a table share. */
export class DatabaseOperationsBase<T extends Record<string, {type: keyof ColumnTypeMapping}>> {
	public readonly tableName: string;
	public readonly schema: {
		columns: {
			[K in keyof T]: ColumnDefinition;
		};
		primaryKeys: (keyof T)[];
	};
	/** The highest limit a select accepts, from the table definition. Undefined means no ceiling. */
	public readonly maxLimit?: number;

	constructor(tableDefinition: TableDefinition<T>) {
		this.tableName = tableDefinition.tableName;
		this.schema = {
			columns: tableDefinition.schema.columns,
			primaryKeys: this.filterPrimaryKeys(tableDefinition.schema.columns),
		};
		const {maxLimit} = tableDefinition;
		if (maxLimit !== undefined && (!Number.isInteger(maxLimit) || maxLimit < 0)) {
			throw new Error(`Invalid maxLimit for table ${this.tableName}: ${String(maxLimit)}. Expected a non-negative integer.`);
		}
		this.maxLimit = maxLimit;
	}

	private filterPrimaryKeys(columns: Record<keyof T, ColumnDefinition>): (keyof T)[] {
		const primaryKeys: (keyof T)[] = Object.keys(columns).filter((column) => {
			const columnDefinition = columns[column as keyof T];
			return columnDefinition.primaryKey === true;
		}) as (keyof T)[];
		return primaryKeys;
	}

	/**
	 * allowedColumns has no default. Every call names its columns, or writes '*' out.
	 */
	protected requireAllowedColumns(method: string, allowedColumns: unknown): void {
		if (allowedColumns === '*' || Array.isArray(allowedColumns)) {
			return;
		}
		throw new QueryInputError(
			`allowedColumns is required for ${method}. Pass a list of columns, or '*' to allow every column.`
		);
	}

	protected treatAllowedColumns(
		allowedColumns: (keyof T)[] | '*',
		allowedColumnsOptions?: ('limit' | 'offset')[],
		schemaColumns?: Record<string, ColumnDefinition>
	): Array<keyof T | 'limit' | 'offset'> {
		let treated: Array<keyof T | 'limit' | 'offset'>;
		if (allowedColumns === '*') {
			treated = Object.keys(schemaColumns || this.schema.columns) as (keyof T)[];
		} else {
			arrayUtils.checkArrayUniqueness(allowedColumns);
			const schemaKeys = new Set(Object.keys(schemaColumns || this.schema.columns));

			// Filter out pagination parameters before schema validation
			const paginationParams = new Set(['limit', 'offset']);
			const columnsToValidate = allowedColumns.filter((column) => !paginationParams.has(column as string));

			columnsToValidate.forEach((column) => {
				if (!schemaKeys.has(column as string)) {
					throw new QueryInputError(`Column ${column.toString()} is not in the provided schema`);
				}
			});
			// A copy, so the caller's array is never changed.
			treated = [...allowedColumns];
		}
		// Handle additional options
		if (allowedColumnsOptions) {
			for (const pagingKey of allowedColumnsOptions) {
				if (!treated.includes(pagingKey)) {
					treated.push(pagingKey);
				}
			}
		}

		return treated;
	}

	/** The quoted column list of a SELECT, or '*'. Paging keys are not columns. */
	protected projection(columns: (keyof T)[] | '*', schemaColumns?: Record<string, ColumnDefinition>): string {
		if (columns === '*') {
			return '*';
		}
		return this.treatAllowedColumns(columns, [], schemaColumns)
			.filter((col) => col !== 'limit' && col !== 'offset')
			.map((col) => `"${col.toString()}"`)
			.join(', ');
	}

	/**
	 * Combines predefined SQL with a generated clause and a projection.
	 *
	 * With nothing to add, the predefined SQL is sent exactly as it was given.
	 * Otherwise it becomes a subquery, so the clause works whatever the predefined SQL
	 * ends with: its own WHERE, a GROUP BY or an ORDER BY. Filters then name the
	 * columns of the predefined query's result.
	 */
	protected wrapPredefinedSQL(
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
		// Placeholders of the clause continue after the highest one of the predefined SQL.
		const adjustedClause = adjustPlaceholders(clause, findMaxPlaceholder(innerSql));
		// The line breaks keep a trailing line comment of the predefined SQL from swallowing the rest.
		const sqlText = `SELECT ${projection} FROM (\n${innerSql}\n) AS q ${adjustedClause}`.trim();
		return {sqlText, values: predefinedValues.concat(clauseValues)};
	}

	/** The columns of the conflict target of an upsert. Empty when the insert has no ON CONFLICT clause. */
	protected conflictTarget(onConflict: OnConflict<T> | undefined): (keyof T)[] {
		if (!onConflict) {
			return [];
		}
		if (typeof onConflict !== 'object') {
			// true targets the primary key
			return this.schema.primaryKeys;
		}
		const target = (onConflict as {target?: unknown}).target;
		if (!Array.isArray(target) || target.length === 0) {
			throw new QueryInputError('Invalid onConflict: target must be a non-empty array of columns.');
		}
		arrayUtils.checkArrayUniqueness(target);
		for (const column of target) {
			if (typeof column !== 'string' || !Object.prototype.hasOwnProperty.call(this.schema.columns, column)) {
				throw new QueryInputError(
					`Invalid onConflict target: ${String(column)}. Expected a column of the table definition.`
				);
			}
		}
		return target as (keyof T)[];
	}

	public generatePrimaryKey(prefix: string): string {
		return classUtils.generatePrimaryKey(prefix);
	}

	/**
	 * Transaction builder with new standardized interface
	 * Available to table implementers through composition
	 */
	public transaction(): TransactionResult<QueryArrayResult<any>[]> {
		const queries: QueryObject[] = [];

		const transactionResult: TransactionResult<QueryArrayResult<any>[]> = {
			queries,
			execute: async (): Promise<QueryArrayResult<any>[]> => {
				return queryExecutor.executeTransactionQuery(queries);
			},
			add: (query: QueryObject): TransactionResult<QueryArrayResult<any>[]> => {
				queries.push(query);
				return transactionResult;
			},
		};

		return transactionResult;
	}
}
