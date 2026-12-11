'use client';

import { ServedTag } from '@/components/m360/served-tag';
import { MODALITY, str, useAppState, useServed, withScope, type Row } from '@/components/m360/shared';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate, formatDateTime } from '@/lib/format';
import { ExternalLink, Lock } from 'lucide-react';

interface EventDetail {
  kind: 'claim' | 'record' | 'evidence' | 'restricted' | 'history';
  title: string;
  rows: Row[];
  extract?: Record<string, string> | null;
  text?: string;
  durationSec?: number | null;
  segments?: Row[];
  file?: { modality: string; docType: string; docDate: string; url: string } | null;
}

const LABEL = (k: string) => k.toLowerCase().replaceAll('_', ' ');
const HIDE = new Set(['IS_LATEST']);

function Fields({ row }: { row: Row }) {
  return (
    <dl className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
      {Object.entries(row).filter(([k]) => !HIDE.has(k)).map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{LABEL(k)}</dt>
          <dd className="break-words tabular">{/_TS$/.test(k) ? formatDateTime(str(v)) : str(v) || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

/** SCD2 / span history (coverage, PCP, address): every period, current one highlighted. */
function History({ rows }: { rows: Row[] }) {
  return (
    <ol className="relative space-y-3 border-l-2 pl-4">
      {rows.map((r, i) => {
        const current = r.IS_CURRENT === true || str(r.IS_CURRENT) === 'true';
        return (
          <li key={i} className={`relative rounded-md border p-3 ${current ? 'border-primary bg-accent/40' : 'bg-card'}`}>
            <span className={`absolute -left-[1.42rem] top-4 h-2.5 w-2.5 rounded-full ${current ? 'bg-primary' : 'bg-muted-foreground/50'}`} />
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{current ? 'Current' : 'Previous'}</p>
            <Fields row={Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'IS_CURRENT'))} />
          </li>
        );
      })}
    </ol>
  );
}

/** Bitemporal claim history: each version, when it became known, and what changed. */
function ClaimVersions({ rows }: { rows: Row[] }) {
  return (
    <ol className="relative space-y-4 border-l-2 pl-4">
      {rows.map((v, i) => {
        const prev = rows[i - 1];
        const changed = prev ? ['BILLED_AMT', 'CLAIM_STATUS', 'DX_CODE'].filter((k) => str(prev[k]) !== str(v[k])) : [];
        return (
          <li key={str(v.RECORD_VERSION)} className="relative">
            <span className="absolute -left-[1.4rem] top-1 h-3 w-3 rounded-full border-2 border-card" style={{ background: v.IS_LATEST ? 'var(--accent-blue)' : 'var(--muted-foreground)' }} />
            <p className="text-sm font-semibold">
              Version {str(v.RECORD_VERSION)} {v.IS_LATEST ? <span className="ml-1 rounded bg-accent px-1.5 py-0.5 text-[10px] text-accent-foreground">current</span> : null}
            </p>
            <p className="text-xs text-muted-foreground">
              known {formatDateTime(str(v.KNOWN_FROM_TS))}{v.KNOWN_TO_TS ? ` → superseded ${formatDateTime(str(v.KNOWN_TO_TS))}` : ' → still current'}
            </p>
            {changed.length > 0 ? (
              <p className="mt-1 text-xs text-warning">Changed: {changed.map((k) => `${LABEL(k)} ${str(prev![k])} → ${str(v[k])}`).join(' · ')}</p>
            ) : null}
            <div className="mt-2"><Fields row={v} /></div>
          </li>
        );
      })}
    </ol>
  );
}

function Evidence({ d }: { d: EventDetail }) {
  const s = d.rows[0];
  const modality = str(s?.SOURCE_MODALITY);
  return (
    <div className="space-y-5">
      {s ? (
        <section className="border-l-4 pl-3" style={{ borderColor: MODALITY[modality]?.color }}>
          <p className="text-[11px] text-muted-foreground">AI signal · {str(s.RISK_LEVEL).toLowerCase()} risk · {str(s.MODEL_VERSION)} as of {formatDate(str(s.AS_OF_TS))}</p>
          <p className="font-semibold break-words">{str(s.CLINICAL_RISK)}</p>
          <p className="text-sm break-words">{str(s.NEXT_BEST_ACTION)}</p>
          <p className="mt-1 text-xs text-muted-foreground">Social barriers: {str(s.SDOH_BARRIERS) || 'none'}</p>
        </section>
      ) : null}

      {d.file?.url ? (
        <section>
          <h3 className="mb-2 text-sm font-semibold">Original {d.file.modality.toLowerCase()}</h3>
          {d.file.modality === 'AUDIO' ? <audio controls src={d.file.url} className="w-full" />
            : d.file.modality === 'VIDEO' ? <video controls src={d.file.url} className="w-full rounded-md border" />
            : <iframe title="Source document" src={d.file.url} className="h-[32rem] w-full rounded-md border bg-white" />}
          <a href={d.file.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline">
            Open file <ExternalLink className="h-3 w-3" />
          </a>
          <p className="text-[11px] text-muted-foreground">Streamed from the Snowflake stage through this app, only to roles that can see this record.</p>
        </section>
      ) : null}

      {d.extract ? (
        <section>
          <h3 className="mb-2 text-sm font-semibold">Fields extracted by AI_EXTRACT</h3>
          <Fields row={d.extract} />
        </section>
      ) : null}

      {d.segments && d.segments.length > 0 ? (
        <section>
          <h3 className="mb-2 text-sm font-semibold">Video clips embedded (TwelveLabs Marengo, 512-d)</h3>
          <ul className="space-y-1 text-xs">
            {d.segments.map((g, i) => (
              <li key={i} className="flex justify-between tabular"><span>{Number(g.START_SEC).toFixed(1)}–{Number(g.END_SEC).toFixed(1)} s</span><span className="text-muted-foreground">{str(g.EMBEDDING_OPTION)}</span></li>
            ))}
          </ul>
        </section>
      ) : null}

      {d.text ? (
        <section>
          <h3 className="mb-2 text-sm font-semibold">{d.file?.modality === 'DOCUMENT' ? 'Parsed text (AI_PARSE_DOCUMENT)' : `Transcript (AI_TRANSCRIBE${d.durationSec ? `, ${Math.round(Number(d.durationSec))} s` : ''})`}</h3>
          <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md bg-muted p-3 text-sm leading-relaxed break-words">{d.text}</div>
        </section>
      ) : null}
    </div>
  );
}

/** Side panel for one timeline event. Opened via ?event=TYPE~REF so it can be shared. */
export function EventSheet({ memberId }: { memberId: string }) {
  const { persona, mode, set } = useAppState();
  const ev = useEventParam();
  const q = useServed<EventDetail>(
    ['event', memberId, ev?.type, ev?.ref, persona, mode],
    withScope(`/api/member/${memberId}/event`, persona, mode, { type: ev?.type, ref: ev?.ref }),
    { enabled: !!ev },
  );

  return (
    <Sheet open={!!ev} onOpenChange={(o) => { if (!o) set({ event: null }); }}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle className="font-display text-2xl">{q.data?.data.title ?? (ev ? LABEL(ev.type) : '')}</SheetTitle>
          <SheetDescription>{ev ? `${LABEL(ev.type)} · ${ev.ref} · ${memberId}` : ''}</SheetDescription>
        </SheetHeader>
        <div className="mt-4">
          {q.isPending ? <Skeleton className="h-64 w-full" />
            : q.error ? <p className="text-sm text-destructive">{q.error.message}</p>
            : q.data.data.kind === 'restricted' || q.data.data.rows.length === 0 && q.data.data.kind !== 'evidence' ? (
              <p className="flex items-start gap-2 rounded-md border p-3 text-sm text-muted-foreground"><Lock className="mt-0.5 h-4 w-4 shrink-0" />This record is restricted for your role by Snowflake policy (for example 42 CFR Part 2), so nothing is shown and no file link is issued.</p>
            ) : q.data.data.kind === 'claim' ? <ClaimVersions rows={q.data.data.rows} />
            : q.data.data.kind === 'history' ? <History rows={q.data.data.rows} />
            : q.data.data.kind === 'evidence' ? <Evidence d={q.data.data} />
            : <div className="space-y-4">{q.data.data.rows.map((r, i) => <Fields key={i} row={r} />)}</div>}
        </div>
        {q.data ? <div className="mt-6"><ServedTag servedBy={q.data.servedBy} /></div> : null}
      </SheetContent>
    </Sheet>
  );
}

function useEventParam(): { type: string; ref: string } | null {
  const { event } = useAppState();
  if (!event) return null;
  const i = event.indexOf('~');
  return i > 0 ? { type: event.slice(0, i), ref: event.slice(i + 1) } : null;
}

export function eventParam(row: Row): string {
  return `${str(row.EVENT_TYPE)}~${str(row.SOURCE_REF)}`;
}
