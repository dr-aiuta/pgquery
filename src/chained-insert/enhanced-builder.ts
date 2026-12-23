/**
 * Purpose:
 * The chained builder that `EnhancedTableBase` creates. A step can name a registered table in place of an instance.
 *
 * Responsibilities:
 * - Add insert and update steps for a table looked up by name in the registry.
 *
 * Boundaries:
 * - Building a step and assembling the SQL live in `builder.ts` and the files beside it.
 * - The steps that take a table instance are inherited. Each returns `this`, so a chain keeps the methods of this class.
 * - The registry lives in `related-tables-registry.ts`.
 */

import {SchemaToData} from '../types/core-types';
import {ChainedInsertBuilder, InsertStepOptions, UpdateStepOptions} from './builder';
import {RelatedTablesRegistry} from './related-tables-registry';

/**
 * Enhanced ChainedInsertBuilder that works with the RelatedTablesRegistry
 */
export class EnhancedChainedInsertBuilder extends ChainedInsertBuilder {
	constructor(private registry: RelatedTablesRegistry) {
		super();
	}

	/**
	 * Insert using a registered related table name instead of DatabaseOperations instance
	 */
	public insertIntoTable<T extends Record<string, {type: any}>>(
		cteName: string,
		tableName: string,
		data: Partial<SchemaToData<T>>,
		options: InsertStepOptions<T>
	): this {
		const table = this.registry.get<T>(tableName);
		return this.insert(cteName, table, data, options);
	}

	/**
	 * Insert with reference using registered table name
	 */
	public insertIntoTableWithReference<T extends Record<string, {type: any}>>(
		cteName: string,
		tableName: string,
		data: Partial<SchemaToData<T>>,
		reference: {from: string; field: string; to: keyof T},
		options: InsertStepOptions<T>
	): this {
		const table = this.registry.get<T>(tableName);
		return this.insertWithReference(cteName, table, data, reference, options);
	}

	/**
	 * Conditional insert with reference using registered table name
	 */
	public insertIntoTableWithReferenceIf<T extends Record<string, {type: any}>>(
		condition: boolean,
		cteName: string,
		tableName: string,
		data: Partial<SchemaToData<T>>,
		reference: {from: string; field: string; to: keyof T},
		options: InsertStepOptions<T>
	): this {
		if (condition) {
			return this.insertIntoTableWithReference(cteName, tableName, data, reference, options);
		}
		return this;
	}

	/**
	 * Update a table using a registered table name
	 */
	public updateTable<T extends Record<string, {type: any}>>(
		cteName: string,
		tableName: string,
		data: Partial<SchemaToData<T>>,
		where: Partial<SchemaToData<T>>,
		options: UpdateStepOptions<T>
	): this {
		const table = this.registry.get<T>(tableName);
		return this.update(cteName, table, data, where, options);
	}

	/**
	 * Update a table with reference to a previous CTE using registered table name
	 */
	public updateTableWithReference<T extends Record<string, {type: any}>>(
		cteName: string,
		tableName: string,
		data: Partial<SchemaToData<T>>,
		where: Partial<SchemaToData<T>>,
		reference: {from: string; field: string; to: keyof T},
		options: UpdateStepOptions<T>
	): this {
		const table = this.registry.get<T>(tableName);
		return this.updateWithReference(cteName, table, data, where, reference, options);
	}

	/**
	 * Conditionally update a table using registered table name
	 */
	public updateTableIf<T extends Record<string, {type: any}>>(
		condition: boolean,
		cteName: string,
		tableName: string,
		data: Partial<SchemaToData<T>>,
		where: Partial<SchemaToData<T>>,
		options: UpdateStepOptions<T>
	): this {
		if (condition) {
			return this.updateTable(cteName, tableName, data, where, options);
		}
		return this;
	}
}
