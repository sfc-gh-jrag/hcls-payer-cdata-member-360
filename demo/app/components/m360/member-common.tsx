'use client';

import { ServedTag } from '@/components/m360/served-tag';
import { api, eventKey, str, useAppState, useServed, withScope, type MemberData, type Row } from '@/components/m360/shared';
import { eventParam } from '@/components/m360/event-sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/lib/format';
import { personaById, STORYLINE } from '@/lib/personas';
import { useQueryClient } from '@tanstack/react-query';
import { Search, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';

export const RISK_TONE: Record<string, string> = { HIGH: 'var(--destructive)', MEDIUM: 'var(--warning)', LOW: 'var(--success)' };

export interface BriefAction { action_type: string; title: string; why: string; evidence: string; urgency: string }
export interface BriefData { brief: { headline: string; summary: string; actions: BriefAction[] } | null; cached: boolean }

/** Role-contextual brief (summary + next best actions), one AI call per persona + member, cached server-side. */
export function useBrief() {
  const { persona, mode, member } = useAppState();
  return useServed<BriefData>(['brief', member, persona, mode], withScope(`/api/member/${member}/brief`, persona, mode), {
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
}

/** Storyline chips + search. Storyline members are prefetched for the current persona so switching is instant. */
export function MemberPicker() {
  const { persona, mode, member, set } = useAppState();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    for (const s of STORYLINE) {
      if (s.id === member) continue;
      void qc.prefetchQuery({
        queryKey: ['member', s.id, persona, mode, null],
        queryFn: () => api<MemberData>(withScope(`/api/member/${s.id}`, persona, mode)),
        staleTime: 20_000,
      });
    }
  }, [persona, mode, member, qc]);
  const results = useServed<Row[]>(['members', persona, mode, debounced], withScope('/api/members', persona, mode, { q: debounced }), { enabled: debounced.length >= 2 });

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Storyline members">
        {STORYLINE.map((s) => (
          <button key={s.id} type="button" onClick={() => set({ member: s.id, asOf: null, event: null })} aria-pressed={member === s.id}
            className={`rounded-md border px-3 py-1.5 text-left transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-ring ${member === s.id ? 'border-primary bg-accent' : 'bg-card'}`}>
            <span className="block text-sm font-semibold leading-tight">{s.name}</span>
            <span className="block text-[11px] text-muted-foreground">{s.hook}</span>
          </button>
        ))}
      </div>
      <div className="relative lg:ml-auto lg:w-72">
        <label htmlFor="member-search" className="sr-only">Find a member by name or ID</label>
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <input id="member-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find any of 5,004 members"
          className="h-9 w-full rounded-md border bg-card pl-8 pr-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        {debounced.length >= 2 && (
          <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border bg-popover shadow-lg">
            {results.isPending ? <p className="p-3 text-sm text-muted-foreground">Searching…</p>
              : results.error ? <p className="p-3 text-sm text-destructive">{results.error.message}</p>
              : (results.data?.data.length ?? 0) === 0 ? <p className="p-3 text-sm text-muted-foreground">No members visible to this persona match “{debounced}”.</p>
              : results.data!.data.map((r) => (
                <button key={str(r.MEMBER_ID)} type="button" onClick={() => { set({ member: str(r.MEMBER_ID), asOf: null, event: null }); setQ(''); }}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-accent focus-visible:bg-accent">
                  <span className="min-w-0 truncate">{str(r.FIRST_NAME)} {str(r.LAST_NAME)}</span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular">{str(r.MEMBER_ID)} · {str(r.LOB)}</span>
                </button>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function MemberHeader({ card }: { card: Row }) {
  const risk = str(card.LATEST_RISK_LEVEL);
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{str(card.MEMBER_ID)} · {str(card.LOB)} · golden record</p>
        <h1 className="font-display text-4xl font-semibold leading-tight text-primary md:text-5xl break-words">{str(card.FIRST_NAME)} {str(card.LAST_NAME)}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {str(card.AGE)} yrs · {str(card.GENDER)} · born {str(card.DOB)} · {str(card.ADDRESS_LINE1)}, {str(card.CITY)} {str(card.ZIP)}
        </p>
      </div>
      <div className="flex shrink-0 gap-6">
        <Kpi label="Linked source records" value={str(card.LINKED_SOURCE_RECORDS)} />
        <Kpi label="Open gaps" value={str(card.OPEN_GAPS)} />
        <Kpi label={`Risk score (${str(card.RISK_MODEL) || 'n/a'})`} value={card.RISK_SCORE == null ? '—' : Number(card.RISK_SCORE).toFixed(2)} />
        <div>
          <p className="text-[11px] text-muted-foreground">Latest AI risk</p>
          <p className="font-display text-3xl font-semibold" style={{ color: RISK_TONE[risk] ?? 'var(--muted-foreground)' }}>{risk ? risk.toLowerCase() : '—'}</p>
        </div>
      </div>
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="font-display text-3xl font-semibold tabular">{value}</p>
    </div>
  );
}

/** The payer's view of who this member is: plan, coverage history, PCP, demographics, programs. */
export function PayerProfile({ card }: { card: Row }) {
  const yes = (v: unknown) => (v === true || str(v) === 'true' ? 'Yes' : v == null ? '—' : 'No');
  const groups: { title: string; items: [string, string][] }[] = [
    { title: 'Enrollment', items: [
      ['Plan', str(card.PLAN_NAME) || '—'], ['Plan ID', str(card.PLAN_ID) || '—'],
      ['Current span since', formatDate(str(card.PLAN_EFF_DT))], ['Enrollment spans', str(card.ENROLLMENT_SPANS) || '1'],
    ] },
    { title: 'Attribution', items: [
      ['PCP', str(card.PCP_NAME) || str(card.PCP_NPI) || '—'], ['Group', str(card.PCP_GROUP) || '—'],
      ['Attributed since', formatDate(str(card.PCP_SINCE))], ['Care program', str(card.CARE_PROGRAM) || 'None'],
    ] },
    { title: 'Demographics & SDOH', items: [
      ['Language', str(card.PREFERRED_LANGUAGE) || '—'], ['Contact by', str(card.CONTACT_PREFERENCE) || '—'],
      ['Living situation', str(card.LIVING_SITUATION) || '—'], ['SDOH index', str(card.SDOH_INDEX) || '—'],
    ] },
    { title: 'Eligibility flags', items: [
      ['Dual eligible', yes(card.DUAL_ELIGIBLE)], ['Low-income subsidy', yes(card.LOW_INCOME_SUBSIDY)],
      ['Address since', formatDate(str(card.ADDRESS_SINCE))], ['Open gaps', str(card.GAP_LIST) || 'None'],
    ] },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {groups.map((g) => (
        <div key={g.title} className="rounded-md border bg-card p-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{g.title}</p>
          <dl className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] gap-x-2 gap-y-1 text-sm">
            {g.items.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="break-words font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

/** Summary of this member written for the selected role, from only what that role can see. */
export function RoleBrief() {
  const { persona } = useAppState();
  const p = personaById(persona);
  const q = useBrief();
  return (
    <section aria-labelledby="brief-h" className="rounded-md border border-l-4 bg-card p-4" style={{ borderLeftColor: 'var(--m-ai)' }}>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 id="brief-h" className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-m-ai" /> For the {p.label.toLowerCase()}</h2>
        {q.data ? <ServedTag servedBy={q.data.servedBy} /> : null}
      </div>
      {q.isPending ? <div className="space-y-2"><Skeleton className="h-5 w-2/3" /><Skeleton className="h-12 w-full" /></div>
        : q.error ? <p className="text-sm text-muted-foreground">Summary unavailable: {q.error.message}</p>
        : !q.data.data.brief ? <p className="text-sm text-muted-foreground">This member is not visible to this role.</p>
        : (
          <>
            <p className="font-display text-lg font-semibold leading-snug">{q.data.data.brief.headline}</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{q.data.data.brief.summary}</p>
            <p className="mt-2 text-[11px] text-muted-foreground">AI_COMPLETE over the governed member record as {p.role}; masked and Part 2 data never reaches the model{q.data.data.cached ? ' · cached' : ''}.</p>
          </>
        )}
    </section>
  );
}

export function Identity({ rows }: { rows: Row[] }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {rows.map((r) => (
        <li key={`${str(r.SOURCE_SYSTEM)}-${str(r.SOURCE_RECORD_ID)}`} className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate"><span className="font-medium">{str(r.SOURCE_SYSTEM)}</span> <span className="text-muted-foreground">{str(r.SOURCE_RECORD_ID)}</span></span>
          <span className="shrink-0 text-[11px] text-muted-foreground tabular">{str(r.LINK_TYPE).replaceAll('_', ' ').toLowerCase()} · {Number(r.MATCH_SCORE).toFixed(2)}</span>
        </li>
      ))}
    </ul>
  );
}

export function LatestEvents({ rows, fresh }: { rows: Row[]; fresh?: Set<string> }) {
  const { set } = useAppState();
  const sorted = [...rows].sort((a, b) => str(b.KNOWN_FROM_TS).localeCompare(str(a.KNOWN_FROM_TS))).slice(0, 8);
  return (
    <ul className="space-y-2 text-sm">
      {sorted.map((r, i) => {
        const isNew = fresh?.has(eventKey(r)) ?? false;
        return (
          <li key={`${str(r.SOURCE_REF)}-${i}`} className="min-w-0">
            <button type="button" onClick={() => set({ event: eventParam(r) })}
              className={`w-full rounded-md px-1 py-0.5 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring ${isNew ? 'bg-accent/60' : ''}`}>
              <span className="text-[11px] text-muted-foreground tabular">
                {isNew ? <span className="mr-1 font-semibold text-m-stream">NEW</span> : null}
                {formatDate(str(r.EVENT_TS))} · {str(r.LANE).replaceAll('_', ' ').toLowerCase()} · {str(r.EVENT_TYPE).replaceAll('_', ' ').toLowerCase()}
              </span>
              <span className="block break-words">{str(r.SUMMARY)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
