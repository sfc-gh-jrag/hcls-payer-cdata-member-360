import { asCaller } from '@/lib/snowflake';

/**
 * Cortex Agents REST (agent:run with threads), run as the signed-in user. The SDK's caller view carries
 * the user's token (locally, the developer's connection), so agents and their tools, including the
 * Salesforce MCP connector, run under that user's own role, not a persona role.
 */

export interface AgentRef { database: string; schema: string; name: string }

export function agentRef(fqn: string): AgentRef {
  const [database, schema, name] = fqn.split('.');
  if (!database || !schema || !name) throw new Error(`Agent name must be fully qualified: ${fqn}`);
  return { database, schema, name };
}

/** One SSE event from agent:run: name plus parsed JSON data (null for [DONE]). */
export interface AgentEvent { event: string; data: Record<string, unknown> | null }

export async function createThread(): Promise<number> {
  const c = await asCaller();
  const r = await c.fetch('/api/v2/cortex/threads', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ origin_application: 'member360' }),
  });
  if (!r.ok) throw new Error(`Could not create agent thread (${r.status}): ${(await r.text()).slice(0, 200)}`);
  const body = (await r.json()) as { thread_id: number };
  return body.thread_id;
}

/**
 * Run an agent and yield its server-sent events as they arrive. With `thread`, the agent keeps the
 * conversation server-side; pass the last assistant message id as `parent` (0 for the first turn).
 */
export async function* runAgent(fqn: string, text: string, thread?: { id: number; parent: number }): AsyncGenerator<AgentEvent> {
  const a = agentRef(fqn);
  const c = await asCaller();
  const body: Record<string, unknown> = { messages: [{ role: 'user', content: [{ type: 'text', text }] }], stream: true };
  if (thread) {
    body.thread_id = thread.id;
    body.parent_message_id = thread.parent;
  }
  const r = await c.fetch(
    `/api/v2/databases/${encodeURIComponent(a.database)}/schemas/${encodeURIComponent(a.schema)}/agents/${encodeURIComponent(a.name)}:run`,
    { method: 'POST', headers: { 'content-type': 'application/json', accept: 'text/event-stream' }, body: JSON.stringify(body), timeoutMs: 10 * 60_000 },
  );
  if (!r.ok || !r.body) throw new Error(`Agent ${a.name} failed (${r.status}): ${(await r.text()).slice(0, 300)}`);

  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let cut: number;
    while ((cut = buffer.indexOf('\n\n')) >= 0) {
      const block = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      let event = 'message';
      const data: string[] = [];
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
      }
      const raw = data.join('\n');
      if (event === 'done' || raw === '[DONE]') {
        yield { event: 'done', data: null };
        continue;
      }
      try {
        yield { event, data: raw ? (JSON.parse(raw) as Record<string, unknown>) : {} };
      } catch {
        // tolerate unknown or partial events
      }
    }
  }
}

/** Final text, tools used and the assistant message id (for the next turn) from a completed run. */
export interface AgentOutcome { text: string; tools: string[]; skills: string[]; assistantMessageId: number | null; error: string | null }

export function outcomeOf(events: AgentEvent[]): AgentOutcome {
  const final = [...events].reverse().find((e) => e.event === 'response')?.data as
    | { content?: Array<{ type?: string; text?: string; tool_use?: { name?: string; input?: Record<string, unknown> } }>; metadata?: { assistant_message_id?: number } }
    | undefined;
  const content = final?.content ?? [];
  const text = content.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('').trim()
    || events.filter((e) => e.event === 'response.text.delta').map((e) => String(e.data?.text ?? '')).join('').trim();
  const uses = content.filter((c) => c.type === 'tool_use');
  const meta = events.find((e) => e.event === 'metadata' && (e.data?.metadata as { role?: string } | undefined)?.role === 'assistant');
  const err = events.find((e) => e.event === 'error');
  return {
    text,
    tools: [...new Set(uses.map((u) => u.tool_use?.name ?? '').filter((n) => n && n !== 'server_skill'))],
    skills: uses.filter((u) => u.tool_use?.name === 'server_skill').map((u) => String(u.tool_use?.input?.skill_name ?? '')).filter(Boolean),
    assistantMessageId: (final?.metadata?.assistant_message_id ?? Number((meta?.data?.metadata as { message_id?: number } | undefined)?.message_id ?? NaN)) || null,
    error: err ? String(err.data?.message ?? 'Agent error') : null,
  };
}

/** Run to completion (no streaming to the browser), keeping the thread if given. */
export async function runAgentToEnd(fqn: string, text: string, thread?: { id: number; parent: number }): Promise<AgentOutcome> {
  const events: AgentEvent[] = [];
  for await (const e of runAgent(fqn, text, thread)) events.push(e);
  return outcomeOf(events);
}
