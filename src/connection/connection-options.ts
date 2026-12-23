/**
 * Purpose:
 * The shapes of the connection options and of what the logger is told about a statement.
 *
 * Responsibilities:
 * - Declare the options of `PostgresConnection.initialize`: the logger and the slow statement threshold.
 * - Declare the entry that the logger receives for each statement.
 *
 * Boundaries:
 * - Types only. `postgres-connection.ts` reads the options and calls the logger, and exports these types too.
 */

/** What the logger is told about one statement. It never holds bound values. */
export interface QueryLogEntry {
	/** The SQL text of the statement */
	sqlText: string;
	/** How long the statement took, in milliseconds */
	durationMs: number;
	/** The row count PostgreSQL reported. null when the statement failed or reports none. */
	rowCount: number | null;
	/** true when durationMs reached slowQueryMs */
	slow: boolean;
	/** true when the statement failed. The error itself goes to the caller, not to the logger. */
	failed: boolean;
}

export type QueryLogger = (entry: QueryLogEntry) => void;

export interface ConnectionOptions {
	/** Called once for every statement the library sends. Without it only a failed statement is logged, by mocklogs. */
	logger?: QueryLogger;
	/** A statement that takes this long, in milliseconds, is reported with slow: true. Defaults to 2000. */
	slowQueryMs?: number;
}
