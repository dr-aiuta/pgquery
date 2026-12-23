import {Pool} from 'pg';
import PostgresConnection from '@/connection/postgres-connection';

jest.mock('pg', () => {
	const mClient = {
		query: jest.fn(),
		release: jest.fn(),
	};
	const mPool = {
		connect: jest.fn().mockResolvedValue(mClient),
		query: jest.fn(),
		end: jest.fn(),
	};
	const Pool = jest.fn(() => mPool);
	return {Pool};
});

describe('PostgresConnection', () => {
	const testConfig = {
		host: 'localhost',
		port: 5432,
		user: 'test_user',
		password: 'test_password',
		database: 'test_database',
	};

	afterEach(() => {
		jest.clearAllMocks();
		// Also reset the singleton instance
		(PostgresConnection as any).instance = undefined;
	});

	describe('logger', () => {
		const secret = 'secret@example.com';
		let mockPool: any;
		let defaultConnect: any;
		let client: {query: jest.Mock; release: jest.Mock};
		let failOn: Map<string, Error>;
		let consoleSpies: jest.SpyInstance[];

		// Initializes the connection with a fake client that answers every statement with two rows.
		const connect = (options?: Parameters<typeof PostgresConnection.initialize>[1]) => {
			PostgresConnection.initialize(testConfig, options);
			mockPool = (Pool as unknown as jest.Mock<any, any>).mock.results[0].value;
			defaultConnect = mockPool.connect.getMockImplementation();
			mockPool.connect.mockImplementation(async () => client);
		};

		beforeEach(() => {
			failOn = new Map();
			client = {
				query: jest.fn(async (text: any) => {
					const failure = failOn.get(typeof text === 'string' ? text : text.text);
					if (failure) {
						throw failure;
					}
					return {command: 'SELECT', rowCount: 2, rows: [{id: 1}, {id: 2}]};
				}),
				release: jest.fn(),
			};
			consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
				jest.spyOn(console, method).mockImplementation(() => undefined)
			);
		});

		afterEach(() => {
			mockPool.connect.mockImplementation(defaultConnect);
			jest.restoreAllMocks();
		});

		it('prints nothing without a logger', async () => {
			connect();
			failOn.set('SELECT broken', new Error('syntax error'));

			await PostgresConnection.query('SELECT * FROM users WHERE email = $1', [secret]);
			await expect(PostgresConnection.query('SELECT broken', [secret])).rejects.toThrow('syntax error');
			await PostgresConnection.transaction([{sqlText: 'INSERT 1', values: [secret]}]);
			await expect(PostgresConnection.transaction([{sqlText: 'SELECT broken', values: [secret]}])).rejects.toThrow(
				'syntax error'
			);
			await PostgresConnection.transaction('UPDATE 1', [secret]);

			for (const spy of consoleSpies) {
				expect(spy).not.toHaveBeenCalled();
			}
		});

		it('reports the SQL text, the duration and the row count of a query', async () => {
			const logger = jest.fn();
			connect({logger});

			await PostgresConnection.query('SELECT * FROM users WHERE email = $1', [secret]);

			expect(logger).toHaveBeenCalledTimes(1);
			const [entry] = logger.mock.calls[0];
			expect(entry).toEqual({
				sqlText: 'SELECT * FROM users WHERE email = $1',
				durationMs: expect.any(Number),
				rowCount: 2,
				slow: false,
				failed: false,
			});
			expect(Object.keys(entry).sort()).toEqual(['durationMs', 'failed', 'rowCount', 'slow', 'sqlText']);
			// Bound values never reach the logger.
			expect(JSON.stringify(logger.mock.calls)).not.toContain(secret);
			for (const spy of consoleSpies) {
				expect(spy).not.toHaveBeenCalled();
			}
		});

		it('reports every statement of a transaction, and never the bound values', async () => {
			const logger = jest.fn();
			connect({logger});

			await PostgresConnection.transaction([
				{sqlText: 'INSERT INTO users ("email") VALUES ($1)', values: [secret]},
				{sqlText: 'UPDATE users SET "email" = $1', values: [secret]},
			]);

			expect(logger.mock.calls.map(([entry]) => entry.sqlText)).toEqual([
				'BEGIN',
				'INSERT INTO users ("email") VALUES ($1)',
				'UPDATE users SET "email" = $1',
				'COMMIT',
			]);
			expect(JSON.stringify(logger.mock.calls)).not.toContain(secret);
		});
	});
});
