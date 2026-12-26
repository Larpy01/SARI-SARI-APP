export type Row = Record<string, unknown>

export interface Statement {
  text: string
  params?: unknown[]
}

/**
 * The only way server code talks to Postgres. Production uses Neon, tests use an
 * in-process Postgres, so every account rule is tested against real SQL.
 */
export interface Db {
  /** Runs one statement with $1, $2 ... parameters and returns its rows. */
  query(text: string, params?: unknown[]): Promise<Row[]>
  /** Runs all statements in one transaction. All succeed or none do. One row list per statement. */
  batch(statements: Statement[]): Promise<Row[][]>
}

/** SQL that returns a timestamp column as an ISO text, the same on every driver. */
export const iso = (column: string): string => `(to_json(${column}) #>> '{}')`
