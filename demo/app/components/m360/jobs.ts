'use client';

import type { QueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

/**
 * App-wide store for long-running work (action decisions, refinements, Salesforce sends, agent chats).
 * It lives outside React components, so work keeps running and its results survive switching tabs,
 * members or personas, and several jobs can run at once. Components only subscribe to it.
 */

export interface ActionJob { actionId: string; memberId: string; label: string; state: 'running' | 'done' | 'error'; message: string | null; startedAt: number }

export interface AskTurn {
  q: string; answer: string; status: string; steps: string[]; thinking: string; tools: string[]; skills: string[];
  error: string | null; done: boolean; startedAt: number; ms: number | null;
}
export interface ChatState { key: string; agent: string; memberId: string; memberName: string; turns: AskTurn[]; busy: boolean; thread?: { id: number; parent: number } }

interface Store { actions: Record<string, ActionJob>; chats: Record<string, ChatState> }

let store: Store = { actions: {}, chats: {} };
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };
const set = (fn: (s: Store) => Store) => { store = fn(store); emit(); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function useJobs<T>(select: (s: Store) => T): T {
  return useSyncExternalStore(subscribe, () => select(store), () => select(store));
}

/** Everything still running, for the header indicator. */
export function runningJobs(s: Store): { kind: 'action' | 'chat'; label: string; memberId: string }[] {
  return [
    ...Object.values(s.actions).filter((j) => j.state === 'running').map((j) => ({ kind: 'action' as const, label: j.label, memberId: j.memberId })),
    ...Object.values(s.chats).filter((c) => c.busy).map((c) => ({ kind: 'chat' as const, label: `Agent: ${c.memberName || c.memberId}`, memberId: c.memberId })),
  ];
}

/** Start an action request (approve, reject, refine, retry). Runs to completion regardless of what is on screen. */
export function runAction(qc: QueryClient, opts: { url: string; actionId: string; memberId: string; label: string; body: Record<string, unknown> }) {
  if (store.actions[opts.actionId]?.state === 'running') return;
  set((s) => ({ ...s, actions: { ...s.actions, [opts.actionId]: { actionId: opts.actionId, memberId: opts.memberId, label: opts.label, state: 'running', message: null, startedAt: Date.now() } } }));
  void (async () => {
    let state: ActionJob['state'] = 'done';
    let message: string;
    try {
      const r = await fetch(opts.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ actionId: opts.actionId, ...opts.body }) });
      const body = (await r.json().catch(() => ({}))) as { data?: { result?: string }; error?: string };
      if (!r.ok) { state = 'error'; message = body.error ?? `Request failed (${r.status})`; }
      else message = body.data?.result ?? 'Done.';
    } catch (e) {
      state = 'error';
      message = e instanceof Error ? e.message : 'Request failed';
    }
    set((s) => ({ ...s, actions: { ...s.actions, [opts.actionId]: { ...s.actions[opts.actionId], state, message } } }));
    void qc.invalidateQueries({ queryKey: ['member-actions'] });
  })();
}

export function clearActionMessage(actionId: string) {
  set((s) => {
    const { [actionId]: _drop, ...rest } = s.actions;
    void _drop;
    return { ...s, actions: rest };
  });
}

type StreamMsg = { type: string; text?: string; name?: string; message?: string; answer?: string; tools?: string[]; skills?: string[]; thread?: { id: number; parent: number } };

export function resetChat(key: string) {
  set((s) => {
    const { [key]: _drop, ...rest } = s.chats;
    void _drop;
    return { ...s, chats: rest };
  });
}

/** Ask the agent; the stream keeps filling the chat even when its panel is not mounted. */
export function askAgent(qc: QueryClient, opts: { url: string; key: string; agent: string; memberId: string; memberName: string; lob: string; text: string }) {
  const existing = store.chats[opts.key];
  if (existing?.busy || !opts.text.trim()) return;
  const turn: AskTurn = { q: opts.text, answer: '', status: 'Starting', steps: [], thinking: '', tools: [], skills: [], error: null, done: false, startedAt: Date.now(), ms: null };
  set((s) => ({ ...s, chats: { ...s.chats, [opts.key]: { key: opts.key, agent: opts.agent, memberId: opts.memberId, memberName: opts.memberName, turns: [...(existing?.turns ?? []), turn], busy: true, thread: existing?.thread } } }));
  const update = (patch: Partial<AskTurn> | ((t: AskTurn) => Partial<AskTurn>)) =>
    set((s) => {
      const c = s.chats[opts.key];
      if (!c) return s;
      const turns = c.turns.map((t, i) => (i === c.turns.length - 1 ? { ...t, ...(typeof patch === 'function' ? patch(t) : patch) } : t));
      return { ...s, chats: { ...s.chats, [opts.key]: { ...c, turns } } };
    });
  void (async () => {
    try {
      const r = await fetch(opts.url, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question: opts.text, thread: existing?.thread, member: { id: opts.memberId, name: opts.memberName, lob: opts.lob } }),
      });
      if (!r.ok || !r.body) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Request failed (${r.status})`);
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const m = JSON.parse(line) as StreamMsg;
          if (m.type === 'status') update((t) => ({ status: m.text ?? '', steps: m.text && t.steps.at(-1) !== m.text ? [...t.steps, m.text] : t.steps }));
          else if (m.type === 'thinking') update((t) => ({ thinking: t.thinking + (m.text ?? '') }));
          else if (m.type === 'tool') update((t) => ({ tools: t.tools.includes(m.name ?? '') ? t.tools : [...t.tools, m.name ?? ''], status: `Using ${m.name}` }));
          else if (m.type === 'delta') update((t) => ({ answer: t.answer + (m.text ?? '') }));
          else if (m.type === 'error') update({ error: m.message ?? 'Agent error' });
          else if (m.type === 'done') {
            if (m.thread) set((s) => ({ ...s, chats: { ...s.chats, [opts.key]: { ...s.chats[opts.key], thread: m.thread } } }));
            update((t) => ({ done: true, answer: m.answer || t.answer, tools: m.tools?.length ? m.tools : t.tools, skills: m.skills ?? [], status: '', ms: Date.now() - t.startedAt }));
          }
        }
      }
    } catch (e) {
      update({ error: e instanceof Error ? e.message : 'Agent call failed' });
    } finally {
      update((t) => ({ done: true, ms: t.ms ?? Date.now() - t.startedAt }));
      set((s) => (s.chats[opts.key] ? { ...s, chats: { ...s.chats, [opts.key]: { ...s.chats[opts.key], busy: false } } } : s));
      void qc.invalidateQueries({ queryKey: ['member-actions'] });
    }
  })();
}
