# 🏗️ Enhanced TableBase

Simplify complex table relationships with built-in registry:

```typescript
class VenuesTable extends EnhancedTableBase<VenuesSchema> {
	constructor() {
		super(venuesTable);

		// Register related tables
		this.registerRelatedTable('venues_contacts', {tableDefinition: venuesContactsTable});
		this.registerRelatedTable('venues_contacts_billing', {tableDefinition: venuesContactsBillingTable});
	}

	insertVenueWithRelations(data: VenuesData, idContact: number, isBilling = false) {
		return this.createChainedInsert()
			.insert('venue', this.db, data, {allowedColumns: '*'})
			.insertWithReference(
				'venue_contact',
				'venues_contacts',
				{idContact},
				{
					from: 'venue',
					field: 'idVenue',
					to: 'idVenue',
				},
				{allowedColumns: '*'}
			)
			.insertWithReferenceIf(
				isBilling,
				'billing',
				'venues_contacts_billing',
				{},
				{
					from: 'venue_contact',
					field: 'idVenueContact',
					to: 'idVenueContact',
				},
				{allowedColumns: '*'}
			)
			.selectFrom('venue')
			.build();
	}

	// Update operations with registered tables
	updateVenueAndContacts(venueId: number, venueData: Partial<VenuesData>, contactData?: any) {
		return this.createChainedInsert()
			.update('updated_venue', this.db, venueData, {idVenue: venueId}, {allowedColumns: '*', returnField: '*'})
			.updateTableIf(
				!!contactData,
				'updated_contact',
				'venues_contacts',
				contactData || {},
				{idVenue: venueId},
				{allowedColumns: '*', returnField: '*'}
			)
			.selectFrom('updated_venue')
			.build();
	}
}
```
