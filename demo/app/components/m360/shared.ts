'use client';

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

export interface ServedBy { role: string; warehouse: string; mode: 'persona' | 'caller'; ms: number }
export interface Served<T> { data: T; servedBy: ServedBy }
export type Row = Record<string, string | number | boolean | null>;

/** URL is the source of truth for persona, view, member and access mode (shareable, Back works). */
export function useAppState() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const state = {
    persona: params.get('persona') ?? 'care',
    view: params.get('view') ?? 'activate',
    member: params.get('member') ?? 'M-221940',
    mode: (params.get('mode') === 'caller' ? 'caller' : 'persona') as 'persona' | 'caller',
    asOf: params.get('asOf'),
    event: params.get('event'),
    live: params.get('live'),
  };
  const set = useCallback(
    (patch: Partial<Record<keyof typeof state, string | null>>) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === undefined || v === '') next.delete(k);
        else next.set(k, v);
      }
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [params, pathname, router],
  );
  return { ...state, set };
}

export async function api<T>(path: string, init?: RequestInit): Promise<Served<T>> {
  const r = await fetch(path, { ...init, headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((body as { error?: string }).error ?? `Request failed (${r.status})`);
  return body as Served<T>;
}

export function withScope(path: string, persona: string, mode: string, extra: Record<string, string | null | undefined> = {}) {
  const u = new URLSearchParams({ persona, mode });
  for (const [k, v] of Object.entries(extra)) if (v) u.set(k, v);
  return `${path}${path.includes('?') ? '&' : '?'}${u.toString()}`;
}

export function useServed<T>(key: unknown[], path: string, opts: Partial<UseQueryOptions<Served<T>>> = {}) {
  return useQuery<Served<T>>({ queryKey: key, queryFn: () => api<T>(path), ...opts });
}

export const MODALITY: Record<string, { label: string; color: string }> = {
  STRUCTURED: { label: 'Claims, Rx, labs, auths', color: 'var(--m-structured)' },
  STREAM: { label: 'Real-time ADT', color: 'var(--m-stream)' },
  FILE: { label: 'Batch files', color: 'var(--m-structured)' },
  TEXT: { label: 'Care notes', color: 'var(--m-text)' },
  AUDIO: { label: 'Call audio', color: 'var(--m-audio)' },
  VIDEO: { label: 'Telehealth video', color: 'var(--m-video)' },
  DOCUMENT: { label: 'Documents', color: 'var(--m-document)' },
};

export function modalityOf(row: Row): string {
  const m = String(row.MODALITY ?? '');
  if (row.EVENT_TYPE === 'AI_SIGNAL') return m || 'DOCUMENT';
  return m;
}

export function str(v: unknown): string {
  return v === null || v === undefined ? '' : String(v);
}

/** Timeline lanes: one per way a payer looks at a member. `span` lanes draw periods (coverage, PCP, address). */
export interface Lane { id: string; label: string; group: string; color: string; span?: boolean }
export const LANES: Lane[] = [
  { id: 'COVERAGE', label: 'Coverage', group: 'Member & coverage', color: 'var(--primary)', span: true },
  { id: 'PCP', label: 'PCP attribution', group: 'Member & coverage', color: 'var(--accent-blue)', span: true },
  { id: 'ADDRESS', label: 'Address', group: 'Member & coverage', color: 'var(--muted-foreground)', span: true },
  { id: 'MEDICAL_CLAIMS', label: 'Medical claims', group: 'Utilization', color: 'var(--m-structured)' },
  { id: 'HOSPITAL', label: 'Hospital (ADT)', group: 'Utilization', color: 'var(--m-stream)' },
  { id: 'PRIOR_AUTH', label: 'Prior auth', group: 'Utilization', color: 'var(--warning)' },
  { id: 'PHARMACY', label: 'Pharmacy', group: 'Utilization', color: 'var(--success)' },
  { id: 'LABS', label: 'Labs', group: 'Utilization', color: 'var(--accent-blue)' },
  { id: 'CARE_GAPS', label: 'Care gaps', group: 'Quality', color: 'var(--destructive)' },
  { id: 'NOTES', label: 'Care notes', group: 'Engagement & evidence', color: 'var(--m-text)' },
  { id: 'CALLS', label: 'Calls (audio)', group: 'Engagement & evidence', color: 'var(--m-audio)' },
  { id: 'VIDEO', label: 'Telehealth video', group: 'Engagement & evidence', color: 'var(--m-video)' },
  { id: 'DOCUMENTS', label: 'Documents', group: 'Engagement & evidence', color: 'var(--m-document)' },
];

export interface MemberData { card: Row | null; identity: Row[]; signals: Row[]; timeline: Row[]; hiddenByAsOf: number }

/** One query per member + persona + as-of, shared by every tab (react-query dedupes). Refreshes faster in live mode. */
export function useMember() {
  const { persona, mode, member, asOf } = useAppState();
  const live = useLive();
  return useServed<MemberData>(['member', member, persona, mode, asOf], withScope(`/api/member/${member}`, persona, mode, { asOf }), {
    refetchInterval: live ? 8000 : 30000,
    // Keep the previous data while refetching the same member (live updates, persona switch), never across members.
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[1] === member ? prev : undefined),
  });
}

export const eventKey = (r: Row) => `${str(r.SOURCE_REF)}|${str(r.EVENT_TYPE)}`;

/** Keys of events that arrived after this member was first shown (what live mode just pushed). */
export function useFreshEvents(member: string, rows: Row[] | undefined): Set<string> {
  const seen = useRef<{ member: string; keys: Set<string> } | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!rows) return;
    const keys = new Set(rows.map(eventKey));
    if (!seen.current || seen.current.member !== member) {
      seen.current = { member, keys };
      setFresh(new Set());
      return;
    }
    const added = [...keys].filter((k) => !seen.current!.keys.has(k));
    if (added.length) setFresh((prev) => new Set([...prev, ...added]));
    for (const k of added) seen.current.keys.add(k);
  }, [member, rows]);
  return fresh;
}

/** Live mode is in the URL (?live=1) so a refresh keeps it on. */
export function useLive(): boolean {
  return useSearchParams().get('live') === '1';
}
