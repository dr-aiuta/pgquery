import {DatabaseOperations} from './database-operations';
import {TableDefinition} from '../types/core-types';

/**
 * Configuration for related table operations
 */
export interface RelatedTableConfig<T extends Record<string, {type: any}>> {
	tableDefinition: TableDefinition<T>;
	db?: DatabaseOperations<T>; // Optional pre-created instance
}

/**
 * Registry for related tables that can be used in chained operations
 */
export class RelatedTablesRegistry {
	private tables = new Map<string, DatabaseOperations<any>>();

	public register<T extends Record<string, {type: any}>>(name: string, config: RelatedTableConfig<T>): void {
		if (config.db) {
			this.tables.set(name, config.db);
		} else {
			this.tables.set(name, new DatabaseOperations(config.tableDefinition));
		}
	}

	public get<T extends Record<string, {type: any}>>(name: string): DatabaseOperations<T> {
		const table = this.tables.get(name);
		if (!table) {
			throw new Error(`Related table '${name}' is not registered. Call registerRelatedTable() first.`);
		}
		return table;
	}

	public has(name: string): boolean {
		return this.tables.has(name);
	}
}

/**
 * Simple utility function for tables that don't want to extend EnhancedTableBase
 */
export function createRelatedTablesHelper(): RelatedTablesRegistry {
	return new RelatedTablesRegistry();
}
