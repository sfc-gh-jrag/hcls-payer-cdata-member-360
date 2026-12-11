'use client';

import { askAgent, resetChat, useJobs, type AskTurn } from '@/components/m360/jobs';
import { Markdown } from '@/components/m360/markdown';
import { useAppState, withScope } from '@/components/m360/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { personaById } from '@/lib/personas';
import { useQueryClient } from '@tanstack/react-query';
import { Bot, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';


const EMPTY: AskTurn[] = [];

/** One question and its live run: step trail with a running clock, streamed thinking (collapsible), tools, then the answer as it types. */
function Turn({ t }: { t: AskTurn }) {
  const [now, setNow] = useState(() => Date.now());
  const [showThinking, setShowThinking] = useState(true);
  useEffect(() => {
    if (t.done) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [t.done]);
  const secs = ((t.ms ?? now - t.startedAt) / 1000).toFixed(t.done ? 1 : 0);
  return (
    <div className="space-y-2">
      <p className="rounded-md bg-primary/10 px-3 py-2 text-sm font-medium">{t.q}</p>
      <div className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-medium">
            {t.done ? <span className="text-success">Done</span> : <Loader2 className="h-3 w-3 animate-spin" />}
            {t.done ? `in ${secs}s` : `${t.status || 'Working'} · ${secs}s`}
          </span>
          {t.thinking ? (
            <button type="button" className="hover:underline" onClick={() => setShowThinking((v) => !v)}>{showThinking ? 'Hide thinking' : 'Show thinking'}</button>
          ) : null}
        </div>
        {t.steps.length ? (
          <ol className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5">
            {t.steps.map((s, i) => <li key={i} className={i === t.steps.length - 1 && !t.done ? 'text-foreground' : ''}>{i ? '→ ' : ''}{s}</li>)}
          </ol>
        ) : null}
        {t.tools.length || t.skills.length ? (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {t.skills.map((s) => <Badge key={s} variant="secondary">skill: {s}</Badge>)}
            {t.tools.map((x) => <Badge key={x} variant="outline">{x}</Badge>)}
          </div>
        ) : null}
        {t.thinking && showThinking ? (
          <p className="mt-1.5 max-h-40 overflow-y-auto whitespace-pre-wrap border-l-2 pl-2 italic leading-relaxed">{t.done ? t.thinking.trim() : `…${t.thinking.slice(-900)}`}</p>
        ) : null}
      </div>
      {t.answer ? (
        <div className="rounded-md bg-muted p-3 text-sm leading-relaxed break-words">
          <Markdown text={t.answer} />{t.done ? null : <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-foreground/60 align-middle" />}
        </div>
      ) : null}
      {t.error ? <p className="text-sm text-destructive">{t.error}</p> : null}
    </div>
  );
}

/**
 * The persona's Cortex Agent over the Agents REST API, streamed: status and tool steps show as they happen
 * and the answer types out. The member on screen is sent with every question, and one thread per member +
 * agent keeps follow-ups in context. Runs under the signed-in user's Snowflake role.
 */
export function AskPanel({ memberId, name, lob }: { memberId: string; name: string; lob: string }) {
  const { persona, mode } = useAppState();
  const p = personaById(persona);
  const qc = useQueryClient();
  const suggestions = useMemo(() => {
    if (p.id === 'um') return ['Summarize the open requests and appeals against policy'];
    if (p.id === 'quality') return ['How many members have A1c over 9 percent by line of business?'];
    if (p.id === 'steward') return ['Should PORTAL:P-77120 be linked to an existing member?'];
    if (p.id === 'admin') return ['What do we know about this member across every source?'];
    return ['Prepare me for an outreach call. Keep it short.', 'What changed in the last 7 days?'];
  }, [p.id]);
  const [question, setQuestion] = useState('');
  const threadKey = `${p.agent}|${memberId}`;
  // Conversation and any in-flight stream live in the app-wide jobs store: switching tabs, members or
  // personas never cancels a run, and coming back shows it where it is.
  const chat = useJobs((st) => st.chats[threadKey]);
  const turns = chat?.turns ?? EMPTY;
  const busy = chat?.busy ?? false;
  // Keep the newest streamed text in view while the pane grows (up to 75% of the screen, then it scrolls).
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight }); }, [turns]);

  function ask(text: string) {
    if (!p.agent || !text.trim() || busy) return;
    setQuestion('');
    askAgent(qc, { url: withScope('/api/ask', persona, mode), key: threadKey, agent: p.agent, memberId, memberName: name, lob, text });
  }

  return (
    <section aria-labelledby="ask-h" className="rounded-md border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 id="ask-h" className="flex items-center gap-2 font-display text-xl font-semibold"><Bot className="h-5 w-5 text-accent-blue" /> Ask {p.agent ? (p.agent.split('.').pop() ?? p.agent).replaceAll('_', ' ').toLowerCase() : 'an agent'}</h2>
        {turns.length ? <button type="button" className="text-xs text-muted-foreground hover:underline" disabled={busy} onClick={() => resetChat(threadKey)}>New conversation</button> : null}
      </div>
      {p.agent ? (
        <p className="mt-1 text-xs text-muted-foreground">
          Asking about <span className="font-semibold text-foreground">{name} ({memberId})</span>. Cortex Agent <span className="font-mono">{p.agent}</span> via the Agents REST API, streamed, one thread per member, under your signed-in Snowflake role.
        </p>
      ) : null}
      {!p.agent ? (
        <p className="mt-2 text-sm text-muted-foreground">{p.label} has no agent in this build. Switch persona to try an agent.</p>
      ) : (
        <>
          <div ref={scroller} className="mt-3 max-h-[min(75vh,56rem)] space-y-4 overflow-y-auto pr-1" aria-live="polite">
            {turns.map((t, i) => <Turn key={i} t={t} />)}
          </div>
          {turns.length === 0 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button key={s} type="button" disabled={busy} onClick={() => ask(s)}
                  className="rounded-full border px-3 py-1 text-xs hover:border-primary disabled:opacity-50">{s}</button>
              ))}
            </div>
          ) : null}
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(question.trim()); }}>
            <label htmlFor="ask" className="sr-only">Question for the agent</label>
            <input id="ask" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={turns.length ? 'Ask a follow-up' : 'Ask about this member or the population'}
              className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            <Button type="submit" disabled={busy || !question.trim()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Ask'}</Button>
          </form>
        </>
      )}
    </section>
  );
}
