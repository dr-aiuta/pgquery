import {setupTests, dbpg} from '../pg-lightquery/test-setup';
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

	describe('Cross-Domain Pattern Verification', () => {
		it('should demonstrate identical patterns work across different domains', () => {
			// Both services use the same underlying patterns but for different business logic

			// E-commerce: Order -> Items + Payment + Shipping
			const ecommercePattern = ecommerceService.processCompleteOrder(
				1,
				[{productId: 1, quantity: 1, price: 10}],
				{amount: 10, method: 'card'},
				true,
				{trackingNumber: 'TRK1', carrier: 'FedEx'}
			);

			// LMS: Course -> Enrollment + Assignments
			const lmsPattern = lmsService.createCourseWithSetup(
				{title: 'Test Course', instructorId: 1},
				[{title: 'Assignment 1', maxPoints: 100}],
				true
			);

			// Both should use the same CTE pattern structure
			const ecommerceSql = ecommercePattern.queries[0].sqlText;
			const lmsSql = lmsPattern.queries[0].sqlText;

			// Both should start with WITH and use comma-separated CTEs
			expect(ecommerceSql).toMatch(/^WITH \w+ AS/);
			expect(lmsSql).toMatch(/^WITH \w+ AS/);

			// Both should have multiple CTEs separated by commas
			expect(ecommerceSql.split(',\n').length).toBeGreaterThan(2);
			expect(lmsSql.split(',\n').length).toBeGreaterThan(2);

			// Both should end with a SELECT statement
			expect(ecommerceSql).toMatch(/SELECT .+ FROM \w+;$/);
			expect(lmsSql).toMatch(/SELECT .+ FROM \w+;$/);

			// Both should be single-query transactions
			expect(ecommercePattern.queries).toHaveLength(1);
			expect(lmsPattern.queries).toHaveLength(1);
		});

		it('should handle different data types and constraints across domains', () => {
			// E-commerce with decimal prices and integer quantities
			const ecommerceOrder = ecommerceService.processDigitalOrder(999, [{productId: 1, quantity: 5, price: 19.99}], {
				amount: 99.95,
				method: 'stripe',
			});

			// LMS with text titles and date constraints
			const lmsCourse = lmsService.createCourseWithSetup(
				{title: 'Data Types Course', instructorId: 999, description: 'Learning about data types'},
				[{title: 'Data Type Assignment', dueDate: new Date('2024-12-31'), maxPoints: 75}]
			);

			// Both should handle their respective data types properly
			expect(ecommerceOrder.queries[0].values).toContain(19.99); // decimal
			expect(ecommerceOrder.queries[0].values).toContain(5); // integer
			expect(ecommerceOrder.queries[0].values).toContain('stripe'); // string

			expect(lmsCourse.queries[0].values).toContain('Data Types Course'); // string
			expect(lmsCourse.queries[0].values).toContain(999); // integer
			expect(lmsCourse.queries[0].values).toContain(75); // integer
		});
	});

	describe('Error Handling Across Domains', () => {
		it('should handle database errors consistently across all domains', async () => {
			const dbError = new Error('Connection timeout');
			(dbpg.query as jest.Mock).mockRejectedValue(dbError);

			const ecommercePromise = ecommerceService
				.processDigitalOrder(1, [{productId: 1, quantity: 1, price: 10}], {amount: 10, method: 'card'})
				.execute();

			const lmsPromise = lmsService.createCourseWithSetup({title: 'Error Course', instructorId: 1}).execute();

			// Both should reject with the same error
			await expect(ecommercePromise).rejects.toThrow('Connection timeout');
			await expect(lmsPromise).rejects.toThrow('Connection timeout');
		});
	});
});
