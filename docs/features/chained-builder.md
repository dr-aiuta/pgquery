# 🔗 Chained Insert & Update Builder

Build complex multi-table operations with automatic CTE handling, now with full support for updates:

```typescript
import {createChainedInsert} from 'pg-lightquery';

// Simple chained insert
const result = createChainedInsert()
	.insert('new_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
	.insertWithReference('user_post', postsDb, postData, {
		from: 'new_user',
		field: 'id',
		to: 'userId',
	}, {allowedColumns: '*'})
	.selectFrom('new_user')
	.build();

// Conditional inserts
const result = createChainedInsert()
	.insert('new_user', usersDb, userData, {allowedColumns: '*', returnField: '*'})
	.insertWithReferenceIf(hasAddress, 'user_address', addressesDb, addressData, {
		from: 'new_user',
		field: 'id',
		to: 'userId',
	}, {allowedColumns: '*'})
	.selectFrom('new_user')
	.build();

// UPDATE operations in transactions
const updateResult = createChainedInsert()
	.update('updated_user', usersDb, {name: 'Updated Name'}, {id: userId}, {allowedColumns: '*', returnField: '*'})
	.update('updated_post', postsDb, {title: 'Updated Title'}, {id: postId}, {allowedColumns: '*', returnField: '*'})
	.selectFrom('updated_user')
	.build();

// Mixed INSERT and UPDATE operations
const mixedResult = createChainedInsert()
	.insert('new_user', usersDb, newUserData, {allowedColumns: '*', returnField: '*'})
	.updateWithReference(
		'updated_post',
		postsDb,
		{content: 'Post updated by new user'},
		{id: existingPostId},
		{from: 'new_user', field: 'id', to: 'userId'},
		{allowedColumns: '*', returnField: '*'}
	)
	.selectFrom('new_user')
	.build();

// Execute the chained operation
const result = await mixedResult.execute();
```

## 🔄 Advanced Update Scenarios

```typescript
// Update multiple related tables in a transaction
const result = createChainedInsert()
	.update('ticket_update', ticketsDb, {status: 'COMPLETED', amount: 1500}, {idTicket: ticketId}, {allowedColumns: '*', returnField: '*'})
	.updateTable('item_update', 'itemsTable', {status: 'COMPLETED'}, {idItem: itemId}, {allowedColumns: '*', returnField: '*'})
	.updateTable(
		'expense_update',
		'extraExpensesTable',
		{status: 'COMPLETED'},
		{idExpense: expenseId},
		{allowedColumns: '*', returnField: '*'}
	)
	.selectFrom('ticket_update')
	.build();

// Conditional updates based on business logic
const shouldUpdateItem = itemStatus === 'PENDING';
const shouldUpdateExpense = expenseAmount > 0;

const conditionalResult = createChainedInsert()
	.insert('new_ticket', ticketsDb, ticketData, {allowedColumns: '*', returnField: '*'})
	.updateIf(shouldUpdateItem, 'item_update', itemsDb, {status: 'ACTIVE'}, {idItem: itemId}, {allowedColumns: '*'})
	.updateIf(shouldUpdateExpense, 'expense_update', expensesDb, {amount: newAmount}, {idExpense: expenseId}, {allowedColumns: '*'})
	.selectFrom('new_ticket')
	.build();

// Update with references from previous operations
const referenceResult = createChainedInsert()
	.insert('new_entity', entitiesDb, entityData, {allowedColumns: '*', returnField: '*'})
	.updateWithReference(
		'linked_record',
		recordsDb,
		{lastModifiedBy: 'system'},
		{id: recordId},
		{from: 'new_entity', field: 'id', to: 'entityId'},
		{allowedColumns: '*', returnField: '*'}
	)
	.selectFrom('new_entity')
	.build();

// Generated SQL for mixed operations:
// WITH new_entity AS (
//   INSERT INTO entities (...) VALUES (...) RETURNING *
// ),
// linked_record AS (
//   UPDATE records
//   SET "lastModifiedBy" = $1, "entityId" = (SELECT "id" FROM new_entity)
//   WHERE "id" = $2
//   RETURNING *
// )
// SELECT * FROM new_entity;
```
