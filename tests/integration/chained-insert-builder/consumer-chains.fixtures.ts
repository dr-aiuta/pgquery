import {DatabaseOperations} from '../../../src/core/database-operations';
import {EnhancedTableBase} from '../../../src/core/table-base-extensions';
import {createChainedInsert} from '../../../src/utils/chained-insert-builder';
import {ColumnDefinition, TableDefinition} from '../../../src/types/core-types';

/**
 * Four chains, shaped like the ones that applications built on this library run today.
 * Their SQL is pinned in consumer-chains.test.ts, so a change to the builder shows up as a diff.
 *
 * Chain A and B use the name-based methods of a table class with registered tables.
 * Chain C and D use createChainedInsert() with table objects.
 */

type Columns<N extends string> = Record<N, ColumnDefinition>;
const define = <N extends string>(tableName: string, columns: Columns<N>): TableDefinition<Columns<N>> => ({
	tableName,
	schema: {columns},
});

// ---------- Chain A and B: tickets and reservations ----------

const corporateEntities = define('corporate_entities', {
	idOrgInternal: {type: 'TEXT', primaryKey: true},
	entityType: {type: 'TEXT', notNull: true},
	orgExternalId: {type: 'TEXT'},
});
const tickets = define('tickets', {
	idTicket: {type: 'TEXT', primaryKey: true},
	amount: {type: 'NUMERIC', notNull: true},
	lateValue: {type: 'NUMERIC'},
	status: {type: 'TEXT'},
});
const ticketTypes = define('ticket_types', {
	idTicketType: {type: 'INTEGER', primaryKey: true, autoIncrement: true},
	idTicket: {type: 'TEXT', notNull: true},
	type: {type: 'TEXT', notNull: true},
});
const items = define('items', {
	idItem: {type: 'INTEGER', primaryKey: true},
	status: {type: 'TEXT'},
});
const extraExpenses = define('extra_expenses', {
	idExpense: {type: 'TEXT', primaryKey: true},
	status: {type: 'TEXT'},
	amount: {type: 'NUMERIC'},
});
const ticketsRef = define('tickets_ref', {
	idTicketRef: {type: 'INTEGER', primaryKey: true, autoIncrement: true},
	idTicket: {type: 'TEXT', notNull: true},
	idIncludedItem: {type: 'TEXT', notNull: true},
	amount: {type: 'NUMERIC', notNull: true},
});
const reservations = define('reservations', {
	idReservation: {type: 'INTEGER', primaryKey: true, autoIncrement: true},
	entityId: {type: 'TEXT'},
	entityType: {type: 'TEXT'},
	amount: {type: 'NUMERIC', notNull: true},
	status: {type: 'TEXT'},
});
const reservationsRef = define('reservations_ref', {
	idReservationRef: {type: 'INTEGER', primaryKey: true, autoIncrement: true},
	idReservation: {type: 'INTEGER', notNull: true},
	idIncludedItem: {type: 'TEXT', notNull: true},
	amountNet: {type: 'NUMERIC', notNull: true},
});
const fees = define('fees', {
	idFee: {type: 'TEXT', primaryKey: true},
	amount: {type: 'NUMERIC', notNull: true},
	status: {type: 'TEXT'},
});
const corporateFeesRef = define('corporate_fees_ref', {
	idFeeRef: {type: 'INTEGER', primaryKey: true, autoIncrement: true},
	idFee: {type: 'TEXT', notNull: true},
	idOrgInternal: {type: 'INTEGER', notNull: true},
	amountNet: {type: 'NUMERIC', notNull: true},
});

type TicketsSchema = (typeof tickets)['schema']['columns'];
type ReservationsSchema = (typeof reservations)['schema']['columns'];

export interface TicketChainInput {
	ticketData: {idTicket: string; amount: number; status?: string; lateValue?: number};
	corporateEntity?: {entityType?: string; orgExternalId: string};
	ticketType?: string;
	idItemList?: number[];
	idExtraExpenseList?: string[];
	ticketsRef: {idIncludedItem: string; amount: number}[];
	reservation?: {entityId: string; entityType: string; amount: number; status: string};
	reservationRef: {idIncludedItem: string; amountNet: number}[];
	idUser?: string;
}

/** Chain A: a main insert between name-based inserts, updates in the middle, inserts after them. */
export class TicketsTable extends EnhancedTableBase<TicketsSchema> {
	constructor() {
		super(tickets);
		this.registerRelatedTable('corporateEntitiesTable', {tableDefinition: corporateEntities});
		this.registerRelatedTable('ticketTypesTable', {tableDefinition: ticketTypes});
		this.registerRelatedTable('itemsTable', {tableDefinition: items});
		this.registerRelatedTable('extraExpensesTable', {tableDefinition: extraExpenses});
		this.registerRelatedTable('ticketsRefTable', {tableDefinition: ticketsRef});
		this.registerRelatedTable('reservationsTable', {tableDefinition: reservations});
		this.registerRelatedTable('reservationsRefTable', {tableDefinition: reservationsRef});
	}

	public insertTicketWithChainedInsert(input: TicketChainInput) {
		const ticketDataWithId = {...input.ticketData, lateValue: input.ticketData.lateValue || 0};
		const idTicket = input.ticketData.idTicket;

		let chain = this.createChainedInsert();

		if (input.corporateEntity) {
			chain = chain.insertIntoTable(
				'corporate_entity_cte',
				'corporateEntitiesTable',
				{
					idOrgInternal: idTicket,
					entityType: input.corporateEntity.entityType || 'TICKET',
					orgExternalId: input.corporateEntity.orgExternalId,
				},
				{allowedColumns: '*', returnField: '*'}
			);
		}

		chain = chain.insert('ticket_cte', this.db, ticketDataWithId, {
			allowedColumns: '*',
			returnField: '*',
			idUser: input.idUser || 'SERVER',
		});

		if (input.ticketType) {
			chain = chain.insertIntoTableWithReference(
				'ticket_type_cte',
				'ticketTypesTable',
				{type: input.ticketType},
				{from: 'ticket_cte', field: 'idTicket', to: 'idTicket'},
				{allowedColumns: '*', returnField: '*'}
			);
		}

		if (input.idItemList && input.idItemList.length > 0) {
			// The list is spread into the data on purpose. Its keys "0", "1" are not columns and are dropped.
			const itemData = {...input.idItemList, status: input.ticketData.status || 'PENDING'};
			chain = chain.updateTable('item_cte', 'itemsTable', itemData as any, {'idItem.in': input.idItemList} as any, {
				allowedColumns: '*',
				returnField: '*',
			});
		}

		if (input.idExtraExpenseList && input.idExtraExpenseList.length > 0) {
			const extraExpenseData = {...input.idExtraExpenseList, status: input.ticketData.status || 'PENDING'};
			chain = chain.updateTable(
				'extra_expense_cte',
				'extraExpensesTable',
				extraExpenseData as any,
				{'idExpense.in': input.idExtraExpenseList} as any,
				{allowedColumns: '*', returnField: '*'}
			);
		}

		input.ticketsRef.forEach((ticketRef, index) => {
			chain = chain.insertIntoTableWithReference(
				`ticket_ref_item_${index}_cte`,
				'ticketsRefTable',
				{idIncludedItem: ticketRef.idIncludedItem, amount: ticketRef.amount},
				{from: 'ticket_cte', field: 'idTicket', to: 'idTicket'},
				{allowedColumns: '*', returnField: '*'}
			);
		});

		if (input.reservation && input.reservationRef.length > 0) {
			chain = chain.insertIntoTable('reservation_cte', 'reservationsTable', input.reservation, {
				allowedColumns: '*',
				returnField: '*',
			});
			input.reservationRef.forEach((ref, index) => {
				chain = chain.insertIntoTableWithReference(
					`reservation_ref_${index}_cte`,
					'reservationsRefTable',
					ref,
					{from: 'reservation_cte', field: 'idReservation', to: 'idReservation'},
					{allowedColumns: '*', returnField: '*'}
				);
			});
		}

		return chain.selectFrom('ticket_cte').build();
	}
}

export interface ReservationChainInput {
	reservation: {entityId: string; entityType: string; amount: number; status: string};
	reservationRef: {idIncludedItem: string; amountNet: number};
	feeAmount?: number;
	idFee: string;
	idUser?: string;
}

/** Chain B: references to the first step from several later steps, a null value, and a second reference source. */
export class ReservationsTable extends EnhancedTableBase<ReservationsSchema> {
	constructor() {
		super(reservations);
		this.registerRelatedTable('reservationsTable', {tableDefinition: reservations});
		this.registerRelatedTable('reservationsRefTable', {tableDefinition: reservationsRef});
		this.registerRelatedTable('corporateEntitiesTable', {tableDefinition: corporateEntities});
		this.registerRelatedTable('feesTable', {tableDefinition: fees});
		this.registerRelatedTable('corporateFeesRefTable', {tableDefinition: corporateFeesRef});
	}

	public insertReservationWithReservationRef(input: ReservationChainInput) {
		let chain = this.createChainedInsert();

		chain = chain.insert('reservation_cte', this.db, input.reservation, {
			allowedColumns: '*',
			returnField: '*',
			idUser: input.idUser || 'SERVER',
		});

		chain = chain.insertIntoTableWithReference(
			'reservation_ref_cte',
			'reservationsRefTable',
			input.reservationRef,
			{from: 'reservation_cte', field: 'idReservation', to: 'idReservation'},
			{allowedColumns: '*', returnField: '*'}
		);

		if (input.feeAmount && input.feeAmount > 0) {
			chain = chain.insertIntoTable(
				'fee_entity_1_cte',
				'corporateEntitiesTable',
				{idOrgInternal: input.idFee, entityType: 'CORPORATE_FEE', orgExternalId: null},
				{allowedColumns: '*', returnField: '*'}
			);

			chain = chain.insertIntoTableWithReference(
				'fee_entity_2_cte',
				'corporateEntitiesTable',
				{entityType: 'PAYMENT_RESERVATION', orgExternalId: input.reservation.entityId},
				{from: 'reservation_cte', field: 'idReservation', to: 'idOrgInternal'},
				{allowedColumns: '*', returnField: '*'}
			);

			chain = chain.insertIntoTable(
				'fee_cte',
				'feesTable',
				{idFee: input.idFee, amount: input.feeAmount, status: input.reservation.status},
				{allowedColumns: '*', returnField: '*'}
			);

			chain = chain.insertIntoTableWithReference(
				'fee_ref_cte',
				'corporateFeesRefTable',
				{idFee: input.idFee, amountNet: input.feeAmount},
				{from: 'reservation_cte', field: 'idReservation', to: 'idOrgInternal'},
				{allowedColumns: '*', returnField: '*'}
			);

			chain = chain.insertIntoTable(
				'fee_reservation_cte',
				'reservationsTable',
				{
					entityId: input.idFee,
					entityType: 'CORPORATE_FEE',
					amount: input.feeAmount,
					status: input.reservation.status,
				},
				{allowedColumns: '*', returnField: '*'}
			);

			chain = chain.insertIntoTableWithReference(
				'fee_reservation_ref_cte',
				'reservationsRefTable',
				{idIncludedItem: input.idFee, amountNet: input.feeAmount},
				{from: 'fee_reservation_cte', field: 'idReservation', to: 'idReservation'},
				{allowedColumns: '*', returnField: '*'}
			);
		}

		return chain.selectFrom('reservation_cte', '*').build();
	}
}

// ---------- Chain C: venues ----------

const venues = define('venues', {
	idVenue: {type: 'INTEGER', primaryKey: true, autoIncrement: true},
	name: {type: 'TEXT', notNull: true},
	street: {type: 'TEXT'},
});
const venuesContacts = define('venues_contacts', {
	idVenueContact: {type: 'INTEGER', primaryKey: true, autoIncrement: true},
	idVenue: {type: 'INTEGER', notNull: true},
	idContact: {type: 'INTEGER', notNull: true},
});
const venuesContactsBilling = define('venues_contacts_billing', {
	idVenueContact: {type: 'INTEGER', primaryKey: true},
});

export const venuesDb = new DatabaseOperations(venues);
export const venuesContactsDb = new DatabaseOperations(venuesContacts);
export const venuesContactsBillingDb = new DatabaseOperations(venuesContactsBilling);

/** Chain C: table objects, one option set on every step, and a conditional step with empty data. */
export function insertVenue(input: {
	venueData: {name: string; street?: string};
	idContact: number;
	isBillingVenue: boolean;
	options: {returnField: 'idVenue' | '*'; onConflict?: boolean; idUser?: string};
}) {
	return createChainedInsert()
		.insert('inserted_venue', venuesDb, input.venueData, {
			allowedColumns: '*',
			returnField: input.options.returnField,
			onConflict: input.options.onConflict,
			idUser: input.options.idUser,
		})
		.insertWithReference(
			'inserted_venue_contact',
			venuesContactsDb,
			{idContact: input.idContact},
			{from: 'inserted_venue', field: 'idVenue', to: 'idVenue'},
			{allowedColumns: '*', returnField: '*', onConflict: input.options.onConflict, idUser: input.options.idUser}
		)
		.insertWithReferenceIf(
			input.isBillingVenue,
			'inserted_billing',
			venuesContactsBillingDb,
			{},
			{from: 'inserted_venue_contact', field: 'idVenueContact', to: 'idVenueContact'},
			{allowedColumns: '*', returnField: '*', onConflict: input.options.onConflict, idUser: input.options.idUser}
		)
		.selectFrom('inserted_venue')
		.build();
}

// ---------- Chain D: requests ----------

const buildingRequest = define('building_request', {
	idRequest: {type: 'INTEGER', primaryKey: true, autoIncrement: true},
	status: {type: 'TEXT'},
	lastChangedBy: {type: 'TEXT'},
});
const requestContacts = define('request_contacts', {
	idRequestContact: {type: 'INTEGER', primaryKey: true, autoIncrement: true},
	idRequest: {type: 'INTEGER', notNull: true},
	idAgent: {type: 'INTEGER', notNull: true},
	lastChangedBy: {type: 'TEXT'},
});

export const buildingRequestDb = new DatabaseOperations(buildingRequest);
export const requestContactsDb = new DatabaseOperations(requestContacts);

/** Chain D: a first insert with empty data, and a final select on the last step. The caller reads results[0].rows[0]. */
export function createCase(input: {idContact: number}, idUser: string) {
	return createChainedInsert()
		.insert('inserted_request', buildingRequestDb, {}, {allowedColumns: '*', returnField: 'idRequest', idUser})
		.insertWithReference(
			'inserted_request_contact',
			requestContactsDb,
			{idAgent: input.idContact},
			{from: 'inserted_request', field: 'idRequest', to: 'idRequest'},
			{allowedColumns: '*', returnField: 'idRequest', idUser}
		)
		.selectFrom('inserted_request_contact')
		.build();
}
