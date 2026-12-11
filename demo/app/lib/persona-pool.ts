import { ownerConnectionOptions } from '@/lib/snowflake';
import driver, { type Connection } from 'snowflake-sdk';

/**
 * Long-lived read sessions, one per (persona role, warehouse). Each session runs
 * USE SECONDARY ROLES NONE + USE ROLE + USE WAREHOUSE once at open, so a panel read costs one
 * round trip instead of four. Reads only: writes and procedure calls open a fresh session
 * (lib/m360.ts) so a retry can never repeat a write.
 */
type Row = Record<string, unknown>;

const g = globalThis as typeof globalThis & { m360Pool?: Map<string, Promise<Connection>> };
const pool: Map<string, Promise<Connection>> = (g.m360Pool ??= new Map());

function exec(connection: Connection, sqlText: string, binds: unknown[] = []): Promise<Row[]> {
  return new Promise((resolve, reject) => {
    connection.execute({
      sqlText,
      binds: binds as never,
      complete: (err, _stmt, rows) => (err ? reject(err) : resolve((rows ?? []) as Row[])),
    });
  });
}

async function open(role: string, warehouse: string): Promise<Connection> {
  const options: Record<string, unknown> = { ...(ownerConnectionOptions() as Record<string, unknown>), clientSessionKeepAlive: true };
  const connection = driver.createConnection(options as never);
  const isExternalBrowser = String(options.authenticator ?? '').toUpperCase() === 'EXTERNALBROWSER';
  await new Promise<void>((resolve, reject) => {
    const done = (err: unknown) => (err ? reject(err) : resolve());
    if (isExternalBrowser) connection.connectAsync(done as never);
    else connection.connect(done as never);
  });
  await exec(connection, 'USE SECONDARY ROLES NONE');
  await exec(connection, `USE ROLE ${role}`);
  await exec(connection, `USE WAREHOUSE ${warehouse}`);
  return connection;
}

/** Run read-only statements on the pooled session for this role + warehouse. Role and warehouse are allowlisted by the caller. */
export async function pooledRead<T>(role: string, warehouse: string, work: (q: (sql: string, binds?: unknown[]) => Promise<Row[]>) => Promise<T>): Promise<T> {
  const key = `${role}|${warehouse}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    let pending = pool.get(key);
    if (!pending) {
      pending = open(role, warehouse);
      pool.set(key, pending);
    }
    let connection: Connection;
    try {
      connection = await pending;
    } catch (e) {
      pool.delete(key); // never cache a failed open
      if (attempt === 1) throw e;
      continue;
    }
    try {
      return await work((sql, binds) => exec(connection, sql, binds));
    } catch (e) {
      // SQL errors (privileges, bad input) are the answer: surface them and keep the session.
      if (!isSessionError(e)) throw e;
      // Expired token, closed socket or a failed open: drop the session and retry once on a new one.
      pool.delete(key);
      pending.then((c: Connection) => c.destroy(() => undefined)).catch(() => undefined);
      if (attempt === 1) throw e;
    }
  }
  throw new Error('unreachable');
}

function isSessionError(e: unknown): boolean {
  const err = e as { code?: unknown; sqlState?: unknown; message?: unknown };
  const code = String(err.code ?? '');
  if (code.startsWith('390') || code.startsWith('4070') || code === '405501') return true; // auth/session expired, network, connection
  if (err.sqlState) return false;
  return /not connected|terminated|socket|ECONN|ETIMEDOUT|session.*(expired|no longer exists)/i.test(String(err.message ?? ''));
}
