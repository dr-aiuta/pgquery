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

		it('reports a failed statement and still rethrows the original error', async () => {
			const logger = jest.fn();
			connect({logger});
			const pgError = Object.assign(new Error('duplicate key value violates unique constraint'), {
				code: '23505',
				detail: `Key (email)=(${secret}) already exists.`,
			});
			failOn.set('INSERT 1', pgError);

			await expect(PostgresConnection.transaction([{sqlText: 'INSERT 1', values: [secret]}])).rejects.toBe(pgError);

			expect(logger.mock.calls.map(([entry]) => [entry.sqlText, entry.failed, entry.rowCount])).toEqual([
				['BEGIN', false, 2],
				['INSERT 1', true, null],
				['ROLLBACK', false, 2],
			]);
			// The error goes to the caller. Its detail can hold values, so the logger never sees it.
			expect(JSON.stringify(logger.mock.calls)).not.toContain(secret);
		});

		it('does not leave an unhandled rejection when an async logger rejects', async () => {
			const unhandled = jest.fn();
			process.on('unhandledRejection', unhandled);
			connect({
				logger: async () => {
					throw new Error('log sink is down');
				},
			});

			const result = await PostgresConnection.query('SELECT 1');
			// Node reports an unhandled rejection after the microtasks of the turn have run.
			await new Promise((resolve) => setImmediate(resolve));
			process.off('unhandledRejection', unhandled);

			expect(result.rowCount).toBe(2);
			expect(unhandled).not.toHaveBeenCalled();
		});

		it('marks a statement as slow from slowQueryMs, which defaults to 2000', async () => {
			const clock = jest.spyOn(Date, 'now');

			const withDefault = jest.fn();
			connect({logger: withDefault});
			clock.mockReturnValueOnce(1000).mockReturnValueOnce(2999);
			await PostgresConnection.query('SELECT 1');
			clock.mockReturnValueOnce(1000).mockReturnValueOnce(3000);
			await PostgresConnection.query('SELECT 2');
			expect(withDefault.mock.calls.map(([entry]) => [entry.durationMs, entry.slow])).toEqual([
				[1999, false],
				[2000, true],
			]);

			await PostgresConnection.end();
			const withThreshold = jest.fn();
			connect({logger: withThreshold, slowQueryMs: 50});
			clock.mockReturnValueOnce(1000).mockReturnValueOnce(1049);
			await PostgresConnection.query('SELECT 3');
			clock.mockReturnValueOnce(1000).mockReturnValueOnce(1050);
			await PostgresConnection.query('SELECT 4');
			expect(withThreshold.mock.calls.map(([entry]) => [entry.durationMs, entry.slow])).toEqual([
				[49, false],
				[50, true],
			]);
		});

		it('reads the SQL text of a query config object and leaves its values out', async () => {
			const logger = jest.fn();
			connect({logger});

			await PostgresConnection.query({text: 'SELECT * FROM users WHERE email = $1', values: [secret]});

			expect(logger.mock.calls[0][0].sqlText).toBe('SELECT * FROM users WHERE email = $1');
			expect(JSON.stringify(logger.mock.calls)).not.toContain(secret);
		});

		it('keeps a query working when the logger throws', async () => {
			connect({
				logger: () => {
					throw new Error('logger is broken');
				},
			});

			const result = await PostgresConnection.query('SELECT 1');

			expect(result.rowCount).toBe(2);
		});
	});
});
