import { createThread, outcomeOf, runAgent, type AgentEvent } from '@/lib/agent-rest';
import { personaById } from '@/lib/personas';

export const dynamic = 'force-dynamic';

/**
 * Ask the persona's team agent through the Cortex Agents REST API, streamed. Runs as the signed-in
 * user (their own role decides what the agent's tools can read). The browser keeps one thread per
 * member + agent and sends `thread` back, so follow-ups reuse the conversation server-side.
 *
 * Response: newline-delimited JSON. {type:"status",text} | {type:"tool",name} | {type:"delta",text}
 * | {type:"done",answer,tools,skills,thread:{id,parent}} | {type:"error",message}
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const persona = personaById(url.searchParams.get('persona'));
  const body = (await request.json().catch(() => ({}))) as { question?: string; thread?: { id?: number; parent?: number }; member?: { id?: string; name?: string; lob?: string } };
  const question = (body.question ?? '').trim().slice(0, 1200);
  if (!question) return Response.json({ error: 'Ask a question first.' }, { status: 400 });
  if (!persona.agent) return Response.json({ error: `${persona.label} has no agent assigned.` }, { status: 403 });
  const agent = persona.agent;
  // Context the agent always gets: the member on screen and the reviewer's role, so it never has to ask "which member?"
  const m = body.member && /^M-\d{6}$/.test(body.member.id ?? '') ? body.member : null;
  const context = [
    m ? `[Context] Member on screen: ${m.id}${m.name ? ` (${m.name.slice(0, 60)}` : ''}${m.lob ? `, ${m.lob.slice(0, 20)}` : ''}${m.name ? ')' : ''}. When the user says "this member", "the member", "he", "she" or asks without naming a member, they mean ${m.id}; call tools for ${m.id} directly and do not ask which member.` : '',
    `[Context] Reviewer role: ${persona.label}. Today: ${new Date().toISOString().slice(0, 10)}.`,
  ].filter(Boolean).join('\n');
  const prompt = `${context}\n\n${question}`;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const enc = new TextEncoder();
      const send = (o: unknown) => controller.enqueue(enc.encode(`${JSON.stringify(o)}\n`));
      try {
        const id = Number.isInteger(body.thread?.id) ? Number(body.thread!.id) : await createThread();
        const parent = Number.isInteger(body.thread?.parent) ? Number(body.thread!.parent) : 0;
        const events: AgentEvent[] = [];
        for await (const e of runAgent(agent, prompt, { id, parent })) {
          events.push(e);
          if (e.event === 'response.status') send({ type: 'status', text: String(e.data?.message ?? e.data?.status ?? '') });
          else if (e.event === 'response.tool_use' && e.data?.name !== 'server_skill') send({ type: 'tool', name: String(e.data?.name ?? '') });
          else if (e.event === 'response.text.delta') send({ type: 'delta', text: String(e.data?.text ?? '') });
          else if (e.event === 'response.thinking.delta') send({ type: 'thinking', text: String(e.data?.text ?? '') });
          else if (e.event === 'response.tool_result.status') send({ type: 'status', text: String(e.data?.message ?? e.data?.status ?? '') });
          else if (e.event === 'error') send({ type: 'error', message: String(e.data?.message ?? 'Agent error') });
        }
        const out = outcomeOf(events);
        send({ type: 'done', answer: out.text, tools: out.tools, skills: out.skills, thread: { id, parent: out.assistantMessageId ?? parent } });
      } catch (e) {
        send({ type: 'error', message: e instanceof Error ? e.message.slice(0, 400) : 'Agent call failed' });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' } });
}
