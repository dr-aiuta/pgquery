import {EnhancedTableBase} from '../../../src/core/table-base-extensions';
import {TableDefinition, ColumnDefinition} from '../../../src/types/core-types';

// E-commerce scenario table definitions
export type OrdersSchema = {
	id: ColumnDefinition;
	customerId: ColumnDefinition;
	totalAmount: ColumnDefinition;
	status: ColumnDefinition;
	createdAt: ColumnDefinition;
};

export type OrderItemsSchema = {
	id: ColumnDefinition;
	orderId: ColumnDefinition;
	productId: ColumnDefinition;
	quantity: ColumnDefinition;
	price: ColumnDefinition;
};

export type PaymentsSchema = {
	id: ColumnDefinition;
	orderId: ColumnDefinition;
	amount: ColumnDefinition;
	method: ColumnDefinition;
	status: ColumnDefinition;
};

export type ShipmentsSchema = {
	id: ColumnDefinition;
	orderId: ColumnDefinition;
	trackingNumber: ColumnDefinition;
	carrier: ColumnDefinition;
	status: ColumnDefinition;
};

// Define table definitions
export const ordersTableDef: TableDefinition<OrdersSchema> = {
	tableName: 'orders',
	schema: {
		columns: {
			id: {type: 'INTEGER', primaryKey: true, autoIncrement: true},
			customerId: {type: 'INTEGER', notNull: true},
			totalAmount: {type: 'DECIMAL', notNull: true},
			status: {type: 'TEXT', notNull: true, default: 'pending'},
			createdAt: {type: 'TIMESTAMP WITHOUT TIME ZONE', notNull: true, default: 'NOW()'},
		},
	},
};

export const orderItemsTableDef: TableDefinition<OrderItemsSchema> = {
	tableName: 'order_items',
	schema: {
		columns: {
			id: {type: 'INTEGER', primaryKey: true, autoIncrement: true},
			orderId: {type: 'INTEGER', notNull: true},
			productId: {type: 'INTEGER', notNull: true},
			quantity: {type: 'INTEGER', notNull: true},
			price: {type: 'DECIMAL', notNull: true},
		},
	},
};

export const paymentsTableDef: TableDefinition<PaymentsSchema> = {
	tableName: 'payments',
	schema: {
		columns: {
			id: {type: 'INTEGER', primaryKey: true, autoIncrement: true},
			orderId: {type: 'INTEGER', notNull: true},
			amount: {type: 'DECIMAL', notNull: true},
			method: {type: 'TEXT', notNull: true},
			status: {type: 'TEXT', notNull: true, default: 'pending'},
		},
	},
};

export const shipmentsTableDef: TableDefinition<ShipmentsSchema> = {
	tableName: 'shipments',
	schema: {
		columns: {
			id: {type: 'INTEGER', primaryKey: true, autoIncrement: true},
			orderId: {type: 'INTEGER', notNull: true},
			trackingNumber: {type: 'TEXT', notNull: true},
			carrier: {type: 'TEXT', notNull: true},
			status: {type: 'TEXT', notNull: true, default: 'preparing'},
		},
	},
};

// E-commerce service class
export class ECommerceOrderService extends EnhancedTableBase<OrdersSchema> {
	constructor() {
		super(ordersTableDef);
		this.registerRelatedTable('order_items', {tableDefinition: orderItemsTableDef});
		this.registerRelatedTable('payments', {tableDefinition: paymentsTableDef});
		this.registerRelatedTable('shipments', {tableDefinition: shipmentsTableDef});
	}

	/**
	 * Complete order processing with items, payment, and optional shipping
	 */
	public processCompleteOrder(
		customerId: number,
		items: Array<{productId: number; quantity: number; price: number}>,
		paymentData: {amount: number; method: string},
		requiresShipping = true,
		shippingData?: {trackingNumber: string; carrier: string}
	) {
		const orderData = {
			customerId,
			totalAmount: items.reduce((sum, item) => sum + item.price * item.quantity, 0),
			status: 'processing',
		};

		let builder = this.createChainedInsert()
			.insert('new_order', this.db, orderData, {allowedColumns: '*', returnField: '*'})
			.insertWithReference(
				'order_payment',
				this.getRelatedTable('payments'),
				{
					...paymentData,
					status: 'completed',
				},
				{
					from: 'new_order',
					field: 'id',
					to: 'orderId',
				},
				{allowedColumns: '*'}
			);

		// Add order items
		items.forEach((item, index) => {
			builder = builder.insertWithReference(`order_item_${index}`, this.getRelatedTable('order_items'), item, {
				from: 'new_order',
				field: 'id',
				to: 'orderId',
			}, {allowedColumns: '*'});
		});

		// Conditionally add shipping
		if (requiresShipping && shippingData) {
			builder = builder.insertWithReference(
				'order_shipment',
				this.getRelatedTable('shipments'),
				{
					...shippingData,
					status: 'preparing',
				},
				{
					from: 'new_order',
					field: 'id',
					to: 'orderId',
				},
				{allowedColumns: '*'}
			);
		}

		return builder.selectFrom('new_order').build();
	}

	/**
	 * Quick order for digital products (no shipping required)
	 */
	public processDigitalOrder(
		customerId: number,
		items: Array<{productId: number; quantity: number; price: number}>,
		paymentData: {amount: number; method: string}
	) {
		return this.processCompleteOrder(customerId, items, paymentData, false);
	}
}
