import {TicketsTable, ReservationsTable, insertVenue, createCase, TicketChainInput} from './consumer-chains.fixtures';

/**
 * Pins the SQL of four chains shaped like the ones applications run today.
 * A change to the chained builder must leave these strings alone, or change them on purpose.
 */

const ticketInput: TicketChainInput = {
	ticketData: {idTicket: 'tkt_1', amount: 1500, status: 'PENDING'},
	corporateEntity: {orgExternalId: 'ext-1'},
	ticketType: 'WEB',
	idItemList: [10, 11],
	idExtraExpenseList: ['oth_1'],
	ticketsRef: [
		{idIncludedItem: 'item_10', amount: 1000},
		{idIncludedItem: 'item_11', amount: 500},
	],
	reservation: {entityId: 'tkt_1', entityType: 'TICKET', amount: 1500, status: 'PENDING'},
	reservationRef: [{idIncludedItem: 'item_10', amountNet: 1000}],
	idUser: 'user-1',
};

const reservationInput = {
	reservation: {entityId: 'tkt_1', entityType: 'TICKET', amount: 1500, status: 'PAID'},
	reservationRef: {idIncludedItem: 'item_10', amountNet: 1500},
	idFee: 'fee_1',
};

const venueInput = {venueData: {name: 'Home', street: 'Main St'}, idContact: 7, options: {returnField: '*' as const}};

describe('consumer chains', () => {
	describe('chain A: a main insert between name-based inserts and updates', () => {
		it('builds the full chain', () => {
			const {queries} = new TicketsTable().insertTicketWithChainedInsert(ticketInput);

			expect(queries).toHaveLength(1);
			expect(queries[0].sqlText).toBe(
				[
					'WITH corporate_entity_cte AS (',
					'  INSERT INTO corporate_entities ("idOrgInternal", "entityType", "orgExternalId")',
					'VALUES ($1, $2, $3)',
					'RETURNING *',
					'),',
					'ticket_cte AS (',
					'  INSERT INTO tickets ("idTicket", "amount", "status", "lateValue")',
					'VALUES ($4, $5, $6, $7)',
					'RETURNING *',
					'),',
					'ticket_type_cte AS (',
					'  INSERT INTO ticket_types ("type", "idTicket") VALUES ($8, (SELECT "idTicket" FROM ticket_cte)) RETURNING *',
					'),',
					// The two updates now stand where they were called, ahead of the later inserts.
					'item_cte AS (',
					'  UPDATE items',
					'SET "status" = $9',
					'WHERE "idItem" = ANY($10)',
					'RETURNING *',
					'),',
					'extra_expense_cte AS (',
					'  UPDATE extra_expenses',
					'SET "status" = $11',
					'WHERE "idExpense" = ANY($12)',
					'RETURNING *',
					'),',
					'ticket_ref_item_0_cte AS (',
					'  INSERT INTO tickets_ref ("idIncludedItem", "amount", "idTicket") VALUES ($13, $14, (SELECT "idTicket" FROM ticket_cte)) RETURNING *',
					'),',
					'ticket_ref_item_1_cte AS (',
					'  INSERT INTO tickets_ref ("idIncludedItem", "amount", "idTicket") VALUES ($15, $16, (SELECT "idTicket" FROM ticket_cte)) RETURNING *',
					'),',
					'reservation_cte AS (',
					'  INSERT INTO reservations ("entityId", "entityType", "amount", "status")',
					'VALUES ($17, $18, $19, $20)',
					'RETURNING *',
					'),',
					'reservation_ref_0_cte AS (',
					'  INSERT INTO reservations_ref ("idIncludedItem", "amountNet", "idReservation") VALUES ($21, $22, (SELECT "idReservation" FROM reservation_cte)) RETURNING *',
					')',
					'SELECT * FROM ticket_cte;',
				].join('\n')
			);
			expect(queries[0].values).toEqual([
				'tkt_1',
				'TICKET',
				'ext-1',
				'tkt_1',
				1500,
				'PENDING',
				0,
				'WEB',
				'PENDING',
				[10, 11],
				'PENDING',
				['oth_1'],
				'item_10',
				1000,
				'item_11',
				500,
				'tkt_1',
				'TICKET',
				1500,
				'PENDING',
				'item_10',
				1000,
			]);
		});

		it('builds the smallest chain', () => {
			const {queries} = new TicketsTable().insertTicketWithChainedInsert({
				ticketData: {idTicket: 'tkt_2', amount: 10},
				ticketsRef: [{idIncludedItem: 'item_1', amount: 10}],
				reservationRef: [],
			});

			expect(queries[0].sqlText).toBe(
				[
					'WITH ticket_cte AS (',
					'  INSERT INTO tickets ("idTicket", "amount", "lateValue")',
					'VALUES ($1, $2, $3)',
					'RETURNING *',
					'),',
					'ticket_ref_item_0_cte AS (',
					'  INSERT INTO tickets_ref ("idIncludedItem", "amount", "idTicket") VALUES ($4, $5, (SELECT "idTicket" FROM ticket_cte)) RETURNING *',
					')',
					'SELECT * FROM ticket_cte;',
				].join('\n')
			);
			expect(queries[0].values).toEqual(['tkt_2', 10, 0, 'item_1', 10]);
		});
	});

	describe('chain B: several steps reference the first one', () => {
		it('builds the chain without a fee', () => {
			const {queries} = new ReservationsTable().insertReservationWithReservationRef(reservationInput);

			expect(queries[0].sqlText).toBe(
				[
					'WITH reservation_cte AS (',
					'  INSERT INTO reservations ("entityId", "entityType", "amount", "status")',
					'VALUES ($1, $2, $3, $4)',
					'RETURNING *',
					'),',
					'reservation_ref_cte AS (',
					'  INSERT INTO reservations_ref ("idIncludedItem", "amountNet", "idReservation") VALUES ($5, $6, (SELECT "idReservation" FROM reservation_cte)) RETURNING *',
					')',
					'SELECT * FROM reservation_cte;',
				].join('\n')
			);
			expect(queries[0].values).toEqual(['tkt_1', 'TICKET', 1500, 'PAID', 'item_10', 1500]);
		});

		it('builds the chain with a fee', () => {
			const {queries} = new ReservationsTable().insertReservationWithReservationRef({
				...reservationInput,
				feeAmount: 3.5,
			});

			expect(queries[0].sqlText).toBe(
				[
					'WITH reservation_cte AS (',
					'  INSERT INTO reservations ("entityId", "entityType", "amount", "status")',
					'VALUES ($1, $2, $3, $4)',
					'RETURNING *',
					'),',
					'reservation_ref_cte AS (',
					'  INSERT INTO reservations_ref ("idIncludedItem", "amountNet", "idReservation") VALUES ($5, $6, (SELECT "idReservation" FROM reservation_cte)) RETURNING *',
					'),',
					'fee_entity_1_cte AS (',
					'  INSERT INTO corporate_entities ("idOrgInternal", "entityType", "orgExternalId")',
					'VALUES ($7, $8, $9)',
					'RETURNING *',
					'),',
					'fee_entity_2_cte AS (',
					'  INSERT INTO corporate_entities ("entityType", "orgExternalId", "idOrgInternal") VALUES ($10, $11, (SELECT "idReservation" FROM reservation_cte)) RETURNING *',
					'),',
					'fee_cte AS (',
					'  INSERT INTO fees ("idFee", "amount", "status")',
					'VALUES ($12, $13, $14)',
					'RETURNING *',
					'),',
					'fee_ref_cte AS (',
					'  INSERT INTO corporate_fees_ref ("idFee", "amountNet", "idOrgInternal") VALUES ($15, $16, (SELECT "idReservation" FROM reservation_cte)) RETURNING *',
					'),',
					'fee_reservation_cte AS (',
					'  INSERT INTO reservations ("entityId", "entityType", "amount", "status")',
					'VALUES ($17, $18, $19, $20)',
					'RETURNING *',
					'),',
					'fee_reservation_ref_cte AS (',
					'  INSERT INTO reservations_ref ("idIncludedItem", "amountNet", "idReservation") VALUES ($21, $22, (SELECT "idReservation" FROM fee_reservation_cte)) RETURNING *',
					')',
					'SELECT * FROM reservation_cte;',
				].join('\n')
			);
			expect(queries[0].values).toEqual([
				'tkt_1',
				'TICKET',
				1500,
				'PAID',
				'item_10',
				1500,
				'fee_1',
				'CORPORATE_FEE',
				null,
				'PAYMENT_RESERVATION',
				'tkt_1',
				'fee_1',
				3.5,
				'PAID',
				'fee_1',
				3.5,
				'fee_1',
				'CORPORATE_FEE',
				3.5,
				'PAID',
				'fee_1',
				3.5,
			]);
		});
	});

	describe('chain C: table objects and a conditional step', () => {
		it('builds the chain without the conditional step', () => {
			const {queries} = insertVenue({...venueInput, isBillingVenue: false});

			expect(queries[0].sqlText).toBe(
				[
					'WITH inserted_venue AS (',
					'  INSERT INTO venues ("name", "street")',
					'VALUES ($1, $2)',
					'RETURNING *',
					'),',
					'inserted_venue_contact AS (',
					'  INSERT INTO venues_contacts ("idContact", "idVenue") VALUES ($3, (SELECT "idVenue" FROM inserted_venue)) RETURNING *',
					')',
					'SELECT * FROM inserted_venue;',
				].join('\n')
			);
			expect(queries[0].values).toEqual(['Home', 'Main St', 7]);
		});

		it('builds the conditional step, whose data is empty', () => {
			// The reference is the only column of the step.
			const {queries} = insertVenue({...venueInput, isBillingVenue: true});

			expect(queries[0].sqlText).toBe(
				[
					'WITH inserted_venue AS (',
					'  INSERT INTO venues ("name", "street")',
					'VALUES ($1, $2)',
					'RETURNING *',
					'),',
					'inserted_venue_contact AS (',
					'  INSERT INTO venues_contacts ("idContact", "idVenue") VALUES ($3, (SELECT "idVenue" FROM inserted_venue)) RETURNING *',
					'),',
					'inserted_billing AS (',
					'  INSERT INTO venues_contacts_billing ("idVenueContact") VALUES ((SELECT "idVenueContact" FROM inserted_venue_contact)) RETURNING *',
					')',
					'SELECT * FROM inserted_venue;',
				].join('\n')
			);
			expect(queries[0].values).toEqual(['Home', 'Main St', 7]);
		});

		it('keeps ON CONFLICT on the referenced step', () => {
			const {queries} = insertVenue({
				...venueInput,
				isBillingVenue: false,
				options: {returnField: 'idVenue', onConflict: true, idUser: 'user-1'},
			});

			expect(queries[0].sqlText).toBe(
				[
					'WITH inserted_venue AS (',
					'  INSERT INTO venues ("name", "street")',
					'VALUES ($1, $2) ON CONFLICT ("idVenue") DO UPDATE SET "name" = EXCLUDED."name", "street" = EXCLUDED."street"',
					'RETURNING "idVenue"',
					'),',
					'inserted_venue_contact AS (',
					'  INSERT INTO venues_contacts ("idContact", "idVenue") VALUES ($3, (SELECT "idVenue" FROM inserted_venue)) ON CONFLICT ("idVenueContact") DO UPDATE SET "idContact" = EXCLUDED."idContact", "idVenue" = EXCLUDED."idVenue" RETURNING *',
					')',
					'SELECT * FROM inserted_venue;',
				].join('\n')
			);
		});
	});

	describe('chain D: a first insert with empty data', () => {
		it('builds the chain', () => {
			const {queries} = createCase({idContact: 42}, 'user-9');

			expect(queries[0].sqlText).toBe(
				[
					'WITH inserted_request AS (',
					'  INSERT INTO building_request ("lastChangedBy")',
					'VALUES ($1)',
					'RETURNING "idRequest"',
					'),',
					'inserted_request_contact AS (',
					'  INSERT INTO request_contacts ("idAgent", "lastChangedBy", "idRequest") VALUES ($2, $3, (SELECT "idRequest" FROM inserted_request)) RETURNING "idRequest"',
					')',
					'SELECT * FROM inserted_request_contact;',
				].join('\n')
			);
			expect(queries[0].values).toEqual(['user-9', 42, 'user-9']);
		});
	});
});
