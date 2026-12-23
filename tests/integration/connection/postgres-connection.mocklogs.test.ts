import {Pool} from 'pg';
import PostgresConnection from '@/connection/postgres-connection';
import {loggerMock} from 'mocklogs';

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

	describe('failed statements and mocklogs', () => {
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

		it('logs a failed query through mocklogs: the message always, the stack in development only', async () => {
			const mocklog = jest.spyOn(loggerMock, 'log');
			connect();
			const failure = new Error('syntax error');
			failOn.set('SELECT broken', failure);

			await expect(PostgresConnection.query('SELECT broken', [secret])).rejects.toBe(failure);

			expect(mocklog.mock.calls).toEqual([
				[{forceLog: true, message: ['databases.postgres.queries.query', 'Error: %s', 'syntax error']}],
				[{forceLog: false, message: ['databases.postgres.queries.query', 'Error: %s', failure.stack]}],
			]);
			// Jest does not run as development, so only the forced line reaches the console.
			expect(console.log).toHaveBeenCalledTimes(1);
			expect(JSON.stringify((console.log as jest.Mock).mock.calls)).not.toContain(secret);
		});

		it('logs a failed transaction through mocklogs once, and rethrows the original error', async () => {
			const mocklog = jest.spyOn(loggerMock, 'log');
			connect();
			const failure = new Error('syntax error');
			failOn.set('SELECT broken', failure);

			const run = PostgresConnection.transaction([
				{sqlText: 'INSERT 1', values: [secret]},
				{sqlText: 'SELECT broken', values: [secret]},
			]);
			await expect(run).rejects.toBe(failure);

			expect(mocklog.mock.calls).toEqual([
				[{forceLog: true, message: ['databases.postgres.queries.query', 'error: %s', 'syntax error']}],
				[{forceLog: false, message: ['databases.postgres.queries.query', 'error: %s', failure.stack]}],
			]);
			expect(JSON.stringify((console.log as jest.Mock).mock.calls)).not.toContain(secret);
		});

		it('logs "Unknown error" through mocklogs when what was thrown is not an Error', async () => {
			const mocklog = jest.spyOn(loggerMock, 'log');
			connect();
			client.query.mockRejectedValueOnce('boom');

			await expect(PostgresConnection.query('SELECT 1')).rejects.toBe('boom');

			expect(mocklog.mock.calls).toEqual([
				[{forceLog: true, message: ['databases.postgres.queries.query', 'Error: Unknown error']}],
			]);
		});

		it('logs nothing through mocklogs when every statement succeeds', async () => {
			const mocklog = jest.spyOn(loggerMock, 'log');
			connect();

			await PostgresConnection.query('SELECT 1', [secret]);
			await PostgresConnection.transaction([{sqlText: 'INSERT 1', values: [secret]}]);
			await PostgresConnection.transaction('UPDATE 1', [secret]);

			expect(mocklog).not.toHaveBeenCalled();
		});

		it('still tells the logger that the statement failed, without the error', async () => {
			const logger = jest.fn();
			connect({logger});
			failOn.set('SELECT broken', new Error('syntax error'));

			await expect(PostgresConnection.query('SELECT broken', [secret])).rejects.toThrow('syntax error');

			expect(logger).toHaveBeenCalledTimes(1);
			expect(logger.mock.calls[0][0]).toMatchObject({sqlText: 'SELECT broken', rowCount: null, failed: true});
			expect(JSON.stringify(logger.mock.calls)).not.toContain('syntax error');
		});
	});
});
