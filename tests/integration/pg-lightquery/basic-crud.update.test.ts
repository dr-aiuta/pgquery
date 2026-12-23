import {setupTests, dbpg, usersTable} from './test-setup';

describe('Table Operations - Basic CRUD Operations', () => {
	setupTests();

	// Test case: update a user
	it('updates a user with WHERE clause', async () => {
		const updateData = {name: 'John Updated', email: 'john.updated@example.com'};
		const expectedResult = [{id: 1, ...updateData}];

		// Mock the query method
		(dbpg.query as jest.Mock).mockResolvedValue({rows: expectedResult});

		// NEW STANDARDIZED PATTERN:
		const updateResult = usersTable.updateUser(['name', 'email'], {
			data: updateData,
			where: {id: 1},
			returnField: 'id',
			idUser: 'TEST_USER',
		});

		// Test query inspection capability
		expect(updateResult.query.sqlText).toContain('UPDATE users');
		expect(updateResult.query.sqlText).toContain('SET');
		expect(updateResult.query.sqlText).toContain('WHERE');
		expect(updateResult.query.values).toContain(updateData.name);
		expect(updateResult.query.values).toContain(updateData.email);
		expect(updateResult.query.values).toContain(1); // WHERE id parameter

		// Execute and test result
		const result = await updateResult.execute();
		expect(result).toEqual(expectedResult);
	});

	// Test case: update with RETURNING clause
	it('updates a user and returns specified field', async () => {
		const updateData = {name: 'Jane Updated'};
		const expectedResult = [{id: 2}];

		(dbpg.query as jest.Mock).mockResolvedValue({rows: expectedResult});

		const updateResult = usersTable.updateUser('*', {
			data: updateData,
			where: {email: 'jane@example.com'},
			returnField: 'id',
		});

		// Test RETURNING clause in SQL
		expect(updateResult.query.sqlText).toContain('RETURNING "id"');

		const result = await updateResult.execute();
		expect(result).toEqual(expectedResult);
	});

	// Test case: update safety - missing WHERE clause should throw error
	it('throws error when updating without WHERE clause', async () => {
		const updateData = {name: 'New Name'};

		expect(() => {
			usersTable.updateUser(['name'], {
				data: updateData,
				where: {}, // Empty WHERE clause
			});
		}).toThrow('WHERE clause is required for UPDATE operations');
	});

	// Test case: update with allowUpdateAll flag
	it('allows mass update when allowUpdateAll is true', async () => {
		const updateData = {name: 'Mass Update Name'};
		const expectedResult = [{id: 1}, {id: 2}];

		(dbpg.query as jest.Mock).mockResolvedValue({rows: expectedResult});

		const updateResult = usersTable.updateUser(['name'], {
			data: updateData,
			where: {}, // Empty WHERE clause
			allowUpdateAll: true, // Explicitly allow mass update
		});

		// Should not contain WHERE clause for mass update
		expect(updateResult.query.sqlText).toContain('UPDATE users');
		expect(updateResult.query.sqlText).toContain('SET');
		expect(updateResult.query.sqlText).not.toContain('WHERE');

		const result = await updateResult.execute();
		expect(result).toEqual(expectedResult);
	});

	// Test case: update query inspection
	it('allows update query inspection before execution', async () => {
		const updateData = {name: 'Test Update', email: 'test.update@example.com'};

		const updateResult = usersTable.updateUser(['name', 'email'], {
			data: updateData,
			where: {id: 1},
		});

		// Test that we can inspect the query without executing
		expect(updateResult.query.sqlText).toMatch(/UPDATE users/);
		expect(updateResult.query.sqlText).toMatch(/SET.*=.*\$1.*=.*\$2/);
		expect(updateResult.query.sqlText).toMatch(/WHERE.*"id".*=.*\$4/);
		expect(updateResult.query.values).toEqual([
			updateData.name,
			updateData.email,
			'SERVER', // lastChangedBy value (default)
			1, // WHERE id value
		]);

		// Test that execute function exists
		expect(typeof updateResult.execute).toBe('function');
	});
});
