'use client';

import { ServedTag } from '@/components/m360/served-tag';
import { eventParam } from '@/components/m360/event-sheet';
import { eventKey, LANES, str, useAppState, type Lane, type Row, type ServedBy } from '@/components/m360/shared';
import { formatDate } from '@/lib/format';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';

const HISTORY_MONTHS = 36;
const PRESETS = [3, 6, 12, 24, 36] as const;
const DAY = 86_400_000;

const ts = (v: unknown) => Date.parse(str(v).replace(' ', 'T'));
const monthsBack = (base: number, n: number) => {
  const d = new Date(base);
  d.setMonth(d.getMonth() - n);
  return d.getTime();
};

/** A period on a span lane (coverage span, PCP attribution, address), from one start event to the next or to its end event. */
interface Segment { from: number; to: number; row: Row; ended: boolean }

function segmentsFor(lane: Lane, rows: Row[], now: number): Segment[] {
  const sorted = rows.filter((r) => r.LANE === lane.id).sort((a, b) => ts(a.EVENT_TS) - ts(b.EVENT_TS));
  if (lane.id === 'COVERAGE') {
    const ends = new Map(sorted.filter((r) => r.EVENT_TYPE === 'ENROLLMENT_END').map((r) => [str(r.SOURCE_REF), ts(r.EVENT_TS)]));
    return sorted.filter((r) => r.EVENT_TYPE === 'ENROLLMENT_START').map((r) => {
      const end = ends.get(str(r.SOURCE_REF));
      return { from: ts(r.EVENT_TS), to: end ?? now, row: r, ended: end !== undefined };
    });
  }
  return sorted.map((r, i) => ({ from: ts(r.EVENT_TS), to: i + 1 < sorted.length ? ts(sorted[i + 1].EVENT_TS) : now, row: r, ended: i + 1 < sorted.length }));
}

/**
 * The focal element. One lane per payer view of the member, grouped (member & coverage, utilization,
 * quality, engagement & evidence). The time window is client-side over 36 months of loaded history,
 * so presets, the step buttons and the slider respond instantly. Every mark and period opens the
 * source record (drill-through). Marks that arrived after the view loaded (live mode) pulse.
 */
export function TimelineLanes({ rows, servedBy, hidden, asOfLabel, fresh }: {
  rows: Row[]; servedBy?: ServedBy; hidden: number; asOfLabel: string; fresh?: Set<string>;
}) {
  const { set } = useAppState();
  const [hover, setHover] = useState<Row | null>(null);
  const [windowMonths, setWindowMonths] = useState<number>(12);
  const [offset, setOffset] = useState(0); // months the window's end sits before today
  const now = useMemo(() => Date.now() + DAY, []);
  const maxOffset = Math.max(0, HISTORY_MONTHS - windowMonths);
  const off = Math.min(offset, maxOffset);
  const end = monthsBack(now, off);
  const start = monthsBack(end, windowMonths);
  const x = (t: number) => Math.min(100, Math.max(0, ((t - start) / (end - start)) * 100));

  const ticks = useMemo(() => {
    const out: { label: string; left: number; year: boolean }[] = [];
    const step = windowMonths <= 6 ? 1 : windowMonths <= 12 ? 1 : windowMonths <= 24 ? 2 : 3;
    const d = new Date(start);
    d.setDate(1);
    d.setMonth(d.getMonth() + 1);
    while (d.getTime() < end) {
      if (d.getMonth() % step === 0) {
        out.push({
          label: d.getMonth() === 0 ? String(d.getFullYear()) : d.toLocaleString('en-US', { month: 'short' }),
          left: ((d.getTime() - start) / (end - start)) * 100,
          year: d.getMonth() === 0,
        });
      }
      d.setMonth(d.getMonth() + 1);
    }
    return out;
  }, [start, end, windowMonths]);

  const pointRows = rows.filter((r) => {
    const t = ts(r.EVENT_TS);
    return t >= start && t <= end;
  });
  const visibleLanes = LANES.filter((l) => rows.some((r) => r.LANE === l.id));
  const groups = [...new Set(visibleLanes.map((l) => l.group))];
  const pointCount = pointRows.filter((r) => !LANES.find((l) => l.id === r.LANE)?.span).length;
  const rangeLabel = `${new Date(start).toLocaleString('en-US', { month: 'short', year: 'numeric' })} – ${off === 0 ? 'today' : new Date(end).toLocaleString('en-US', { month: 'short', year: 'numeric' })}`;

  return (
    <div className="relative">
      <div className="mb-3 flex flex-col gap-2 rounded-md border bg-card px-3 py-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Time window</span>
          <div className="flex rounded-md border p-0.5" role="group" aria-label="Window length">
            {PRESETS.map((m) => (
              <button key={m} type="button" aria-pressed={windowMonths === m} onClick={() => setWindowMonths(m)}
                className={`rounded px-2 py-0.5 text-xs tabular transition-colors ${windowMonths === m ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'}`}>
                {m === 36 ? '3Y' : `${m}M`}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Earlier" disabled={off >= maxOffset} onClick={() => setOffset(Math.min(maxOffset, off + Math.max(1, Math.round(windowMonths / 2))))}
              className="rounded-md border p-1 hover:bg-accent disabled:opacity-40"><ChevronLeft className="h-3.5 w-3.5" /></button>
            <span className="min-w-[10.5rem] text-center text-xs font-semibold tabular">{rangeLabel}</span>
            <button type="button" aria-label="Later" disabled={off === 0} onClick={() => setOffset(Math.max(0, off - Math.max(1, Math.round(windowMonths / 2))))}
              className="rounded-md border p-1 hover:bg-accent disabled:opacity-40"><ChevronRight className="h-3.5 w-3.5" /></button>
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-2 lg:w-80">
          <label htmlFor="tl-pan" className="shrink-0 text-xs text-muted-foreground">Move</label>
          <input id="tl-pan" type="range" min={0} max={maxOffset} step={1} value={maxOffset - off} disabled={maxOffset === 0}
            onChange={(e) => setOffset(maxOffset - Number(e.target.value))} className="w-full accent-[var(--primary)]"
            aria-valuetext={rangeLabel} />
        </div>
      </div>

      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          <span className="font-semibold text-foreground tabular">{pointCount}</span> events across{' '}
          <span className="font-semibold text-foreground">{new Set(pointRows.map((r) => r.LANE)).size}</span> lanes in view
          {asOfLabel ? <>, as the plan knew it on <span className="font-semibold text-foreground">{asOfLabel}</span></> : null}
          {hidden > 0 ? <> · <span className="font-medium text-warning">{hidden} later-known events hidden</span></> : null}
        </p>
        {servedBy ? <ServedTag servedBy={servedBy} /> : null}
      </div>

      <div className="ledger rounded-md border bg-card px-3 pb-6 pt-1" role="img" aria-label={`Timeline: ${pointCount} events, ${rangeLabel}`}>
        {groups.map((group) => (
          <div key={group} className="border-b border-dashed py-1 last:border-b-0">
            <p className="pl-0.5 pt-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">{group}</p>
            {visibleLanes.filter((l) => l.group === group).map((lane) => (
              <div key={lane.id} className="flex h-7 items-center gap-3">
                <div className="flex w-28 shrink-0 items-center gap-1.5 truncate text-[11px] font-medium text-muted-foreground sm:w-36">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: lane.color }} />{lane.label}
                </div>
                <div className="relative h-full min-w-0 flex-1">
                  <div className="absolute inset-x-0 top-1/2 h-px bg-border" />
                  {ticks.map((t) => <div key={`g-${t.left}`} className="absolute inset-y-1 w-px bg-border/50" style={{ left: `${t.left}%` }} />)}
                  {lane.span
                    ? segmentsFor(lane, rows, now).filter((s) => s.to >= start && s.from <= end).map((s, i) => {
                        const left = x(s.from);
                        const width = Math.max(0.8, x(s.to) - left);
                        return (
                          <button key={`${str(s.row.SOURCE_REF)}-${i}`} type="button"
                            aria-label={`${lane.label}: ${str(s.row.SUMMARY)} from ${formatDate(str(s.row.EVENT_TS))}`}
                            onMouseEnter={() => setHover(s.row)} onFocus={() => setHover(s.row)} onMouseLeave={() => setHover(null)}
                            onClick={() => set({ event: eventParam(s.row) })}
                            className="absolute top-1/2 h-3.5 -translate-y-1/2 overflow-hidden rounded-sm px-1 text-left text-[9px] font-medium leading-[0.875rem] text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring"
                            style={{ left: `${left}%`, width: `${width}%`, background: lane.color, opacity: i % 2 ? 0.75 : 0.95 }}>
                            <span className="block truncate">{str(s.row.SUMMARY).replace(/^[^:]+: /, '')}</span>
                          </button>
                        );
                      })
                    : pointRows.filter((r) => r.LANE === lane.id).map((r, i) => {
                        const ai = r.EVENT_TYPE === 'AI_SIGNAL';
                        const isNew = fresh?.has(eventKey(r)) ?? false;
                        const closed = r.EVENT_TYPE === 'GAP_CLOSED';
                        return (
                          <button key={`${str(r.SOURCE_REF)}-${str(r.EVENT_TYPE)}-${i}`} type="button"
                            aria-label={`${str(r.EVENT_TYPE)} ${formatDate(str(r.EVENT_TS))}: ${str(r.SUMMARY)}`}
                            onMouseEnter={() => setHover(r)} onFocus={() => setHover(r)} onMouseLeave={() => setHover(null)}
                            onClick={() => set({ event: eventParam(r) })}
                            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform hover:scale-150 focus-visible:scale-150 focus-visible:outline-2 focus-visible:outline-ring ${isNew ? 'animate-pulse ring-2 ring-[var(--m-stream)] ring-offset-1 ring-offset-card' : ''}`}
                            style={{
                              left: `${x(ts(r.EVENT_TS))}%`,
                              width: ai ? 13 : 9, height: ai ? 13 : 9,
                              background: ai || closed ? 'var(--card)' : lane.color,
                              border: ai ? '3px solid var(--m-ai)' : closed ? `2px solid ${lane.color}` : 'none',
                            }} />
                        );
                      })}
                </div>
              </div>
            ))}
          </div>
        ))}
        <div className="relative ml-[7.75rem] h-4 sm:ml-[9.75rem]">
          {ticks.map((t) => (
            <span key={`${t.label}-${t.left}`} className={`absolute top-1 -translate-x-1/2 text-[10px] ${t.year ? 'font-semibold text-foreground' : 'text-muted-foreground'}`} style={{ left: `${t.left}%` }}>
              {t.label}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-2 min-h-[2.5rem] text-sm" aria-live="polite">
        {hover ? (
          <p>
            <span className="font-semibold">{str(hover.EVENT_TYPE).replaceAll('_', ' ').toLowerCase()}</span>{' '}
            <span className="text-muted-foreground">{formatDate(str(hover.EVENT_TS))} · known {formatDate(str(hover.KNOWN_FROM_TS))}</span>
            <br />
            <span className="break-words">{str(hover.SUMMARY)}</span> <span className="text-xs text-primary">Click for detail</span>
          </p>
        ) : (
          <p className="text-muted-foreground">Point at a mark to read it; click for the source record. Ringed marks are AI signals from calls, documents and video; hollow gap marks are closed gaps; bars are coverage, PCP and address periods.</p>
        )}
      </div>
    </div>
  );
}
