/**
 * Purpose:
 * `EnhancedTableBase`, a table base class with a registry of related tables for chained inserts and updates.
 *
 * Responsibilities:
 * - Register related tables under a name, and hand them out.
 * - Create the chained builder that reads tables from that registry.
 *
 * Boundaries:
 * - The registry lives in `chained-insert/related-tables-registry.ts`, and the builder in `chained-insert/enhanced-builder.ts`.
 * - Both are exported from here too, for the code that imports them from this path.
 */

import {TableBase} from './table-base';
import {DatabaseOperations} from './database-operations';
import {TableDefinition} from '../types/core-types';
import {RelatedTableConfig, RelatedTablesRegistry, createRelatedTablesHelper} from '../chained-insert/related-tables-registry';
import {EnhancedChainedInsertBuilder} from '../chained-insert/enhanced-builder';

/**
 * Extension methods for TableBase to support common CTE patterns
 *
 * This mixin provides helper methods that make it easier to work with
 * related table operations without having to manually create DatabaseOperations instances.
 */

// The registry and the enhanced builder live in files of their own. They are still exported from here.
export {RelatedTablesRegistry, createRelatedTablesHelper, EnhancedChainedInsertBuilder};
export type {RelatedTableConfig};

/**
 * Enhanced TableBase with CTE support
 *
 * Use this as a base class instead of TableBase to get built-in CTE functionality.
 *
 * @example
 * ```typescript
 * class VenuesTable extends EnhancedTableBase<VenuesSchema> {
 *   constructor() {
 *     super(venuesTable);
 *
 *     // Register related tables
 *     this.registerRelatedTable('venues_contacts', {tableDefinition: venuesContactsTable});
 *     this.registerRelatedTable('venues_contacts_billing', {tableDefinition: venuesContactsBillingTable});
 *   }
 *
 *   public insertVenueWithRelations(data: VenuesData, idContact: number, isBilling = false) {
 *     return this.createChainedInsert()
 *       .insert('venue', this.db, data, {allowedColumns: ['name', 'street']})
 *       .insertIntoTableWithReference('venue_contact', 'venues_contacts', {idContact},
 *         {from: 'venue', field: 'idVenue', to: 'idVenue'}, {allowedColumns: ['idContact']})
 *       .insertIntoTableWithReferenceIf(isBilling, 'billing', 'venues_contacts_billing', {note},
 *         {from: 'venue_contact', field: 'idVenueContact', to: 'idVenueContact'}, {allowedColumns: ['note']})
 *       .selectFrom('venue')
 *       .build();
 *   }
 * }
 * ```
 */
export abstract class EnhancedTableBase<T extends Record<string, {type: any}>> extends TableBase<T> {
	private relatedTables: RelatedTablesRegistry;

	constructor(tableDefinition: TableDefinition<T>) {
		super(tableDefinition);
		this.relatedTables = new RelatedTablesRegistry();
	}

	/**
	 * Register a related table for use in chained operations
	 */
	protected registerRelatedTable<R extends Record<string, {type: any}>>(
		name: string,
		config: RelatedTableConfig<R>
	): void {
		this.relatedTables.register(name, config);
	}

	/**
	 * Get a registered related table
	 */
	protected getRelatedTable<R extends Record<string, {type: any}>>(name: string): DatabaseOperations<R> {
		return this.relatedTables.get(name);
	}

	/**
	 * Create a new chained insert builder with enhanced functionality
	 */
	protected createChainedInsert(): EnhancedChainedInsertBuilder {
		return new EnhancedChainedInsertBuilder(this.relatedTables);
	}

	/**
	 * Quick method for simple chained inserts
	 */
	protected chainedInsert(): EnhancedChainedInsertBuilder {
		return this.createChainedInsert();
	}
}

export default EnhancedTableBase;
