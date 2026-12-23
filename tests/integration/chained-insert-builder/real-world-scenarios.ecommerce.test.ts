import {setupTests, dbpg, createMockQueryResult} from '../pg-lightquery/test-setup';
import {ECommerceOrderService} from './real-world-scenarios.ecommerce.setup';
import {LMSCourseService} from './real-world-scenarios.lms.setup';

/**
 * Real-world scenario tests demonstrating complete reusability
 * across different domains and business contexts
 */

describe('Real-World Scenarios - Complete Reusability Demonstration', () => {
	setupTests();

	let ecommerceService: ECommerceOrderService;
	let lmsService: LMSCourseService;

	beforeEach(() => {
		ecommerceService = new ECommerceOrderService();
		lmsService = new LMSCourseService();
	});

	describe('E-Commerce Order Processing', () => {
		it('should process complete order with multiple items, payment, and shipping', async () => {
			const customerId = 123;
			const items = [
				{productId: 1, quantity: 2, price: 29.99},
				{productId: 2, quantity: 1, price: 49.99},
				{productId: 3, quantity: 3, price: 15.99},
			];
			const paymentData = {amount: 157.95, method: 'credit_card'};
			const shippingData = {trackingNumber: 'TRK123456', carrier: 'UPS'};

			const expectedOrder = {
				id: 1,
				customerId,
				totalAmount: 157.95,
				status: 'processing',
				createdAt: new Date(),
			};

			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedOrder]));

			const orderProcess = ecommerceService.processCompleteOrder(customerId, items, paymentData, true, shippingData);

			const sql = orderProcess.queries[0].sqlText;

			// Should contain all expected CTEs
			expect(sql).toContain('WITH new_order AS');
			expect(sql).toContain(',\norder_payment AS');
			expect(sql).toContain(',\norder_item_0 AS');
			expect(sql).toContain(',\norder_item_1 AS');
			expect(sql).toContain(',\norder_item_2 AS');
			expect(sql).toContain(',\norder_shipment AS');

			// Should contain all table inserts
			expect(sql).toContain('INSERT INTO orders');
			expect(sql).toContain('INSERT INTO payments');
			expect(sql).toContain('INSERT INTO order_items');
			expect(sql).toContain('INSERT INTO shipments');

			// Should contain all item data
			expect(orderProcess.queries[0].values).toContain(29.99);
			expect(orderProcess.queries[0].values).toContain(49.99);
			expect(orderProcess.queries[0].values).toContain(15.99);
			expect(orderProcess.queries[0].values).toContain('credit_card');
			expect(orderProcess.queries[0].values).toContain('TRK123456');

			const result = await orderProcess.execute();
			expect(result[0].rows).toEqual([expectedOrder]);
		});

		it('should process digital order without shipping', async () => {
			const customerId = 456;
			const items = [{productId: 100, quantity: 1, price: 9.99}];
			const paymentData = {amount: 9.99, method: 'paypal'};

			const expectedOrder = {
				id: 2,
				customerId,
				totalAmount: 9.99,
				status: 'processing',
				createdAt: new Date(),
			};

			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedOrder]));

			const digitalOrder = ecommerceService.processDigitalOrder(customerId, items, paymentData);
			const sql = digitalOrder.queries[0].sqlText;

			// Should contain order, payment, and item CTEs
			expect(sql).toContain('WITH new_order AS');
			expect(sql).toContain(',\norder_payment AS');
			expect(sql).toContain(',\norder_item_0 AS');

			// Should NOT contain shipping CTE
			expect(sql).not.toContain('order_shipment AS');
			expect(sql).not.toContain('INSERT INTO shipments');

			const result = await digitalOrder.execute();
			expect(result[0].rows).toEqual([expectedOrder]);
		});

		it('should handle large orders with many items efficiently', async () => {
			const customerId = 789;
			const manyItems = Array.from({length: 20}, (_, i) => ({
				productId: i + 1,
				quantity: Math.floor(Math.random() * 5) + 1,
				price: Math.round((Math.random() * 100 + 10) * 100) / 100,
			}));
			const totalAmount = manyItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
			const paymentData = {amount: totalAmount, method: 'credit_card'};

			const expectedOrder = {id: 3, customerId, totalAmount, status: 'processing'};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedOrder]));

			const largeOrder = ecommerceService.processCompleteOrder(customerId, manyItems, paymentData, false);
			const sql = largeOrder.queries[0].sqlText;

			// Should have all 20 order items
			for (let i = 0; i < 20; i++) {
				expect(sql).toContain(`order_item_${i} AS`);
			}

			// Should be a single transaction query
			expect(largeOrder.queries).toHaveLength(1);

			const result = await largeOrder.execute();
			expect(result[0].rows).toEqual([expectedOrder]);
		});
	});
});
