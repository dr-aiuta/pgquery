/**
 * Purpose:
 * The steps of a chain: their options, their shape, and the functions that build one from a table and its data.
 *
 * Responsibilities:
 * - Declare the options of an insert step and of an update step.
 * - Build the query of a step through the table's own insert or update, so that every column check applies.
 * - Record the reference of a step that takes one column from a previous step.
 *
 * Boundaries:
 * - A step holds a finished query. The reference is written into the SQL later, in `chained-insert-references.ts`.
 */

import {QueryObject, AllowedColumns, OnConflict} from './query-utils';
import {SchemaToData} from '../types/core-types';
import {DatabaseOperations} from '../core/database-operations';

/**
 * Options of an insert step. allowedColumns is required: every write names its columns.
 * Keys of the step's data outside allowedColumns are dropped.
 */
export interface InsertStepOptions<T> {
	allowedColumns: AllowedColumns<T>;
	returnField?: keyof T | (keyof T)[] | '*';
	onConflict?: OnConflict<T>;
	idUser?: string;
}

/** Options of an update step. allowedColumns is required: every write names its columns. */
export interface UpdateStepOptions<T> {
	allowedColumns: AllowedColumns<T>;
	returnField?: keyof T | (keyof T)[] | '*';
	idUser?: string;
}

/**
 * Represents a single insert step in the chain
 */
export interface InsertStep {
	cteName: string;
	query: QueryObject;
	reference: {from: string; field: string; to: string} | null;
}

/**
 * Represents a single update step in the chain
 */
export interface UpdateStep {
	cteName: string;
	query: QueryObject;
	reference: {from: string; field: string; to: string} | null;
}

/** The step of a base insert. */
export function insertStep<T extends Record<string, {type: any}>>(
	cteName: string,
	table: DatabaseOperations<T>,
	data: Partial<SchemaToData<T>>,
	options: InsertStepOptions<T>
): InsertStep {
	const insertQuery = table.insert({
		allowedColumns: options?.allowedColumns,
		options: {
			data,
			returnField: options?.returnField || '*',
			onConflict: options?.onConflict || false,
			idUser: options?.idUser || 'SERVER',
		},
	});

	return {
		cteName,
		query: insertQuery.query,
		reference: null,
	};
}

/** The step of an insert that takes one column from a previous step. */
export function insertWithReferenceStep<T extends Record<string, {type: any}>>(
	cteName: string,
	table: DatabaseOperations<T>,
	data: Partial<SchemaToData<T>>,
	reference: {from: string; field: string; to: keyof T},
	options: InsertStepOptions<T>
): InsertStep {
	// Create the insert query without the referenced field
	const dataWithoutRef = {...data};
	delete dataWithoutRef[reference.to];

	const insertQuery = table.insert({
		allowedColumns: options?.allowedColumns,
		options: {
			data: dataWithoutRef,
			returnField: options?.returnField || '*',
			onConflict: options?.onConflict || false,
			idUser: options?.idUser || 'SERVER',
		},
	});

	return {
		cteName,
		query: insertQuery.query,
		reference: reference
			? {
					from: reference.from,
					field: reference.field,
					to: reference.to as string,
			  }
			: null,
	};
}

/** The step of an update. */
export function updateStep<T extends Record<string, {type: any}>>(
	cteName: string,
	table: DatabaseOperations<T>,
	data: Partial<SchemaToData<T>>,
	where: Partial<SchemaToData<T>>,
	options: UpdateStepOptions<T>
): UpdateStep {
	const updateQuery = table.update({
		allowedColumns: options?.allowedColumns,
		options: {
			data,
			where,
			returnField: options?.returnField || '*',
			idUser: options?.idUser || 'SERVER',
		},
	});

	return {
		cteName,
		query: updateQuery.query,
		reference: null,
	};
}

/** The step of an update that takes one column from a previous step. */
export function updateWithReferenceStep<T extends Record<string, {type: any}>>(
	cteName: string,
	table: DatabaseOperations<T>,
	data: Partial<SchemaToData<T>>,
	where: Partial<SchemaToData<T>>,
	reference: {from: string; field: string; to: keyof T},
	options: UpdateStepOptions<T>
): UpdateStep {
	// Create the update query with the referenced field
	const dataWithRef = {
		...data,
		// The reference will be injected later
	};

	const updateQuery = table.update({
		allowedColumns: options?.allowedColumns,
		options: {
			data: dataWithRef,
			where,
			returnField: options?.returnField || '*',
			idUser: options?.idUser || 'SERVER',
		},
	});

	return {
		cteName,
		query: updateQuery.query,
		reference: reference
			? {
					from: reference.from,
					field: reference.field,
					to: reference.to as string,
			  }
			: null,
	};
}
