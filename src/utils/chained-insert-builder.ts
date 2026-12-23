/**
 * Purpose:
 * The public builder of a chain: several inserts and updates sent as one statement.
 *
 * Responsibilities:
 * - Collect the steps of a chain in order, and the final select.
 * - Return the combined query with its `execute` function.
 *
 * Boundaries:
 * - A step is built in `chained-insert-steps.ts`. The SQL is assembled in `chained-insert-query.ts`.
 */

import {QueryObject} from './query-utils';
import {SchemaToData} from '../types/core-types';
import {DatabaseOperations} from '../core/database-operations';
import {QueryArrayResult} from 'pg';
import {executeTransactionQuery} from './query-executor';
import {buildCTEQuery} from './chained-insert-query';
import {InsertStep, InsertStepOptions, UpdateStep, UpdateStepOptions} from './chained-insert-steps';
import {insertStep, insertWithReferenceStep, updateStep, updateWithReferenceStep} from './chained-insert-steps';

export type {InsertStepOptions, UpdateStepOptions};

/**
 * Simplified builder for chained inserts with CTE support
 *
 * This addresses the specific use case of inserting into multiple related tables
 * where each subsequent insert depends on the previous one's generated ID.
 *
 * @example
 * ```typescript
 * const result = new ChainedInsertBuilder()
 *   .insert('inserted_venue', venuesDb, venueData, {allowedColumns: ['name', 'street'], returnField: '*'})
 *   .insertWithReference('inserted_venue_contact', venuesContactsDb,
 *     {idContact},
 *     {from: 'inserted_venue', field: 'idVenue', to: 'idVenue'},
 *     {allowedColumns: ['idContact']}
 *   )
 *   .insertWithReferenceIf(isBillingVenue, 'inserted_billing', billingDb,
 *     {note},
 *     {from: 'inserted_venue_contact', field: 'idVenueContact', to: 'idVenueContact'},
 *     {allowedColumns: ['note']}
 *   )
 *   .selectFrom('inserted_venue')
 *   .build();
 * ```
 */
export class ChainedInsertBuilder {
	private insertSteps: InsertStep[] = [];
	private updateSteps: UpdateStep[] = [];
	private finalSelectStep?: {cteName: string; columns: string};

	/**
	 * Add a base insert operation (typically the first in the chain)
	 */
	public insert<T extends Record<string, {type: any}>>(
		cteName: string,
		table: DatabaseOperations<T>,
		data: Partial<SchemaToData<T>>,
		options: InsertStepOptions<T>
	): ChainedInsertBuilder {
		this.insertSteps.push(insertStep(cteName, table, data, options));
		return this;
	}

	/**
	 * Add an insert that references a field from a previous CTE
	 */
	public insertWithReference<T extends Record<string, {type: any}>>(
		cteName: string,
		table: DatabaseOperations<T>,
		data: Partial<SchemaToData<T>>,
		reference: {from: string; field: string; to: keyof T},
		options: InsertStepOptions<T>
	): ChainedInsertBuilder {
		this.insertSteps.push(insertWithReferenceStep(cteName, table, data, reference, options));
		return this;
	}

	/**
	 * Conditionally add an insert with reference
	 */
	public insertWithReferenceIf<T extends Record<string, {type: any}>>(
		condition: boolean,
		cteName: string,
		table: DatabaseOperations<T>,
		data: Partial<SchemaToData<T>>,
		reference: {from: string; field: string; to: keyof T},
		options: InsertStepOptions<T>
	): ChainedInsertBuilder {
		if (condition) {
			return this.insertWithReference(cteName, table, data, reference, options);
		}
		return this;
	}

	/**
	 * Add an update operation to the chain
	 */
	public update<T extends Record<string, {type: any}>>(
		cteName: string,
		table: DatabaseOperations<T>,
		data: Partial<SchemaToData<T>>,
		where: Partial<SchemaToData<T>>,
		options: UpdateStepOptions<T>
	): ChainedInsertBuilder {
		this.updateSteps.push(updateStep(cteName, table, data, where, options));
		return this;
	}

	/**
	 * Add an update that references a field from a previous CTE
	 */
	public updateWithReference<T extends Record<string, {type: any}>>(
		cteName: string,
		table: DatabaseOperations<T>,
		data: Partial<SchemaToData<T>>,
		where: Partial<SchemaToData<T>>,
		reference: {from: string; field: string; to: keyof T},
		options: UpdateStepOptions<T>
	): ChainedInsertBuilder {
		this.updateSteps.push(updateWithReferenceStep(cteName, table, data, where, reference, options));
		return this;
	}

	/**
	 * Conditionally add an update operation
	 */
	public updateIf<T extends Record<string, {type: any}>>(
		condition: boolean,
		cteName: string,
		table: DatabaseOperations<T>,
		data: Partial<SchemaToData<T>>,
		where: Partial<SchemaToData<T>>,
		options: UpdateStepOptions<T>
	): ChainedInsertBuilder {
		if (condition) {
			return this.update(cteName, table, data, where, options);
		}
		return this;
	}

	/**
	 * Conditionally add an update with reference
	 */
	public updateWithReferenceIf<T extends Record<string, {type: any}>>(
		condition: boolean,
		cteName: string,
		table: DatabaseOperations<T>,
		data: Partial<SchemaToData<T>>,
		where: Partial<SchemaToData<T>>,
		reference: {from: string; field: string; to: keyof T},
		options: UpdateStepOptions<T>
	): ChainedInsertBuilder {
		if (condition) {
			return this.updateWithReference(cteName, table, data, where, reference, options);
		}
		return this;
	}

	/**
	 * Set which CTE to select from in the final result
	 */
	public selectFrom(cteName: string, columns: string = '*'): ChainedInsertBuilder {
		this.finalSelectStep = {cteName, columns};
		return this;
	}

	/**
	 * Build the final query with CTE structure
	 */
	public build(): {
		queries: QueryObject[];
		execute: () => Promise<QueryArrayResult<any>[]>;
	} {
		if (this.insertSteps.length === 0 && this.updateSteps.length === 0) {
			throw new Error('No insert or update steps defined');
		}

		const combinedQuery = buildCTEQuery(this.insertSteps, this.updateSteps, this.finalSelectStep);

		return {
			queries: [combinedQuery],
			execute: async (): Promise<QueryArrayResult<any>[]> => {
				return executeTransactionQuery([combinedQuery]);
			},
		};
	}
}

/**
 * Factory function to create a new chained insert builder
 */
export function createChainedInsert(): ChainedInsertBuilder {
	return new ChainedInsertBuilder();
}
