/**
 * Purpose:
 * The steps of a chain: their options, their shape, and the functions that build one from a table and its data.
 *
 * Responsibilities:
 * - Declare the options of an insert step and of an update step.
 * - Build the query of a step through the table's own insert or update, so that every column check applies.
 * - Write a reference to a previous step as the value of its target column.
 *
 * Boundaries:
 * - A step holds a finished query. `query.ts` gives it its place in the WITH list.
 * - The check of a name that is written into the SQL text lives in `names.ts`.
 *
 * Invariants: a reference target is a column of the table definition.
 */

import {QueryObject, AllowedColumns, OnConflict, StepReference} from '../utils/query-utils';
import {SchemaToData} from '../types/core-types';
import {DatabaseOperations} from '../core/database-operations';
import {plainName} from './names';
import {QueryInputError} from '../utils/query-input-error';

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

/** A column of this step's table that takes its value from a field an earlier step returned. */
export interface StepReferenceInput<T> {
	from: string;
	field: string;
	to: keyof T;
}

/**
 * Represents a single insert step in the chain
 */
export interface InsertStep {
	cteName: string;
	query: QueryObject;
}

/**
 * Represents a single update step in the chain
 */
export interface UpdateStep {
	cteName: string;
	query: QueryObject;
}

/**
 * Puts a reference into the data of a step, as the value of its target column.
 * The caller's own value for that column gives way to it. The target column is always
 * written, so it joins an explicit allow-list.
 */
function withReference<T extends Record<string, {type: any}>>(
	table: DatabaseOperations<T>,
	data: Partial<SchemaToData<T>>,
	reference: StepReferenceInput<T>,
	allowedColumns: AllowedColumns<T>
): {data: Partial<SchemaToData<T>>; allowedColumns: AllowedColumns<T>} {
	const to = reference?.to;
	if (typeof to !== 'string' || !Object.prototype.hasOwnProperty.call(table.schema.columns, to)) {
		throw new QueryInputError(`Invalid reference target: ${String(to)}. Expected a column of the table definition.`);
	}
	const field = plainName(reference.field, 'reference field');
	const from = plainName(reference.from, 'step name');

	// The referenced column goes last, after the step's own columns.
	const own: Record<string, unknown> = {...data};
	delete own[to];
	own[to] = new StepReference(`(SELECT "${field}" FROM ${from})`);

	const listed = Array.isArray(allowedColumns) && !allowedColumns.includes(to);
	return {
		data: own as Partial<SchemaToData<T>>,
		allowedColumns: listed ? [...(allowedColumns as (keyof T)[]), to] : allowedColumns,
	};
}

/** The step of a base insert. */
export function insertStep<T extends Record<string, {type: any}>>(
	cteName: string,
	table: DatabaseOperations<T>,
	data: Partial<SchemaToData<T>>,
	options: InsertStepOptions<T>
): InsertStep {
	const name = plainName(cteName, 'step name');
	const insertQuery = table.insert({
		allowedColumns: options?.allowedColumns,
		options: {
			data,
			returnField: options?.returnField || '*',
			onConflict: options?.onConflict || false,
			idUser: options?.idUser || 'SERVER',
		},
	});

	return {cteName: name, query: insertQuery.query};
}

/** The step of an insert that takes one column from a previous step. */
export function insertWithReferenceStep<T extends Record<string, {type: any}>>(
	cteName: string,
	table: DatabaseOperations<T>,
	data: Partial<SchemaToData<T>>,
	reference: StepReferenceInput<T>,
	options: InsertStepOptions<T>
): InsertStep {
	const name = plainName(cteName, 'step name');
	const written = withReference(table, data, reference, options?.allowedColumns);

	const insertQuery = table.insert({
		allowedColumns: written.allowedColumns,
		options: {
			data: written.data,
			returnField: options?.returnField || '*',
			onConflict: options?.onConflict || false,
			idUser: options?.idUser || 'SERVER',
		},
	});

	return {cteName: name, query: insertQuery.query};
}

/** The step of an update. */
export function updateStep<T extends Record<string, {type: any}>>(
	cteName: string,
	table: DatabaseOperations<T>,
	data: Partial<SchemaToData<T>>,
	where: Partial<SchemaToData<T>>,
	options: UpdateStepOptions<T>
): UpdateStep {
	const name = plainName(cteName, 'step name');
	const updateQuery = table.update({
		allowedColumns: options?.allowedColumns,
		options: {
			data,
			where,
			returnField: options?.returnField || '*',
			idUser: options?.idUser || 'SERVER',
		},
	});

	return {cteName: name, query: updateQuery.query};
}

/** The step of an update that takes one column from a previous step. */
export function updateWithReferenceStep<T extends Record<string, {type: any}>>(
	cteName: string,
	table: DatabaseOperations<T>,
	data: Partial<SchemaToData<T>>,
	where: Partial<SchemaToData<T>>,
	reference: StepReferenceInput<T>,
	options: UpdateStepOptions<T>
): UpdateStep {
	const name = plainName(cteName, 'step name');
	const written = withReference(table, data, reference, options?.allowedColumns);

	const updateQuery = table.update({
		allowedColumns: written.allowedColumns,
		options: {
			data: written.data,
			where,
			returnField: options?.returnField || '*',
			idUser: options?.idUser || 'SERVER',
		},
	});

	return {cteName: name, query: updateQuery.query};
}
