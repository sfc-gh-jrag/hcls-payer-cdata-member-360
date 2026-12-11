import { asCaller, snowflake } from '@/lib/snowflake';
import { pooledRead } from '@/lib/persona-pool';
import { callersRightsActive } from '@/lib/run-as';
import { personaById, type Persona } from '@/lib/personas';
import type { Connection } from 'snowflake-sdk';

/**
 * Warehouses by workload. Hot reads go to the interactive warehouse (zero-copy over the clustered
 * dynamic tables in MEMBER_360.APP); writes, procedures and agents go to standard warehouses,
 * because interactive warehouses reject DML and stored procedure calls.
 * HOT_WAREHOUSE can be overridden (e.g. M360_APP_WH in local dev) to avoid resuming the
 * interactive warehouse, which bills a 1-hour minimum.
 */
export const WH = {
  hot: process.env.HOT_WAREHOUSE ?? 'M360_INTERACTIVE_WH',
  app: 'M360_APP_WH',
  ai: 'M360_AI_WH',
  live: 'M360_LIVE_WH',
} as const;

const ALLOWED_WAREHOUSES = new Set<string>(['M360_INTERACTIVE_WH', 'M360_APP_WH', 'M360_AI_WH', 'M360_LIVE_WH']);

/** `persona`: the app assumes the persona's role. `caller`: the signed-in user's own role (caller's rights). */
export type AccessMode = 'persona' | 'caller';

export interface Served<T> {
  data: T;
  servedBy: { role: string; warehouse: string; mode: AccessMode; ms: number };
}

type Row = Record<string, unknown>;

function exec(connection: Connection, sqlText: string, binds: unknown[] = []): Promise<Row[]> {
  return new Promise((resolve, reject) => {
    connection.execute({
      sqlText,
      binds: binds as never,
      complete: (err, _stmt, rows) => (err ? reject(err) : resolve((rows ?? []) as Row[])),
    });
  });
}

/**
 * Run statements as a persona's Snowflake role. Secondary roles are turned off so masking and row
 * access policies (which use IS_ROLE_IN_SESSION) evaluate against that role only.
 * Role and warehouse come from fixed allowlists; user input only ever travels as bind values.
 */
export async function runAs<T>(
  personaId: string | null | undefined,
  warehouse: string,
  work: (q: (sql: string, binds?: unknown[]) => Promise<Row[]>) => Promise<T>,
  mode: AccessMode = 'persona',
  opts: { write?: boolean } = {},
): Promise<Served<T>> {
  if (!ALLOWED_WAREHOUSES.has(warehouse)) throw new Error(`Warehouse not allowed: ${warehouse}`);
  const persona: Persona = personaById(personaId);
  const started = Date.now();

  if (mode === 'caller' && callersRightsActive()) {
    const caller = await asCaller();
    const q = async (sql: string, binds: unknown[] = []) =>
      (await caller.query<Row>(sql, { binds: binds as never, warehouse })).rows;
    const data = await work(q);
    const who = await caller.query<{ R: string }>('SELECT CURRENT_ROLE() AS R', { warehouse });
    return { data, servedBy: { role: who.rows[0]?.R ?? 'caller', warehouse, mode, ms: Date.now() - started } };
  }

  if (!opts.write) {
    const data = await pooledRead(persona.role, warehouse, work);
    return { data, servedBy: { role: persona.role, warehouse, mode: 'persona', ms: Date.now() - started } };
  }

  const data = await snowflake.withConnection(async (connection: Connection) => {
    await exec(connection, 'USE SECONDARY ROLES NONE');
    await exec(connection, `USE ROLE ${persona.role}`);
    await exec(connection, `USE WAREHOUSE ${warehouse}`);
    return work((sql, binds) => exec(connection, sql, binds));
  });
  return { data, servedBy: { role: persona.role, warehouse, mode: 'persona', ms: Date.now() - started } };
}

export function modeFrom(url: URL): AccessMode {
  return url.searchParams.get('mode') === 'caller' ? 'caller' : 'persona';
}

/** Map a Snowflake error to a message that is safe to show; full error goes to the server log. */
export function errorResponse(where: string, e: unknown): Response {
  console.error(new Date().toISOString(), `[m360] ${where} failed`, e);
  const code = (e as { code?: string | number; details?: { errorCode?: string } })?.details?.errorCode
    ?? String((e as { code?: string | number })?.code ?? '');
  const message =
    code === '002003' || code === '2003' ? 'That object does not exist or this role cannot see it.' :
    code === '003001' || code === '3001' ? 'This role is not entitled to that data or action.' :
    code === '000630' ? 'The interactive warehouse timed out; the query was retried on the fallback warehouse.' :
    'The query failed. Check the server log for details.';
  return Response.json({ error: message, code }, { status: 500 });
}
