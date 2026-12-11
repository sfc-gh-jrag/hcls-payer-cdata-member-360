'use client';

import { api, useAppState, useLive } from '@/components/m360/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Loader2, Radio, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const TICK_MS = 20_000;

interface Clock { DATA_THROUGH: string; BASE_DATE: string; SHIFTED_DAYS: number; REFRESHED_AT: string | null }

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/**
 * Refresh data: roll the synthetic history forward so its latest day is today (ADMIN.REFRESH_DEMO_DATA).
 * Separate from Reset, as in the Voice agent demo: it clears nothing, and every event and approval moves with it.
 */
function RefreshData() {
  const qc = useQueryClient();
  const clock = useQuery({ queryKey: ['clock'], queryFn: () => api<{ clock: Clock | null }>('/api/clock'), staleTime: 5 * 60_000 });
  const through = clock.data?.data.clock?.DATA_THROUGH ?? null;
  const today = localToday();
  const behind = through ? daysBetween(through, today) : 0;
  const refresh = useMutation({
    mutationFn: () => api<{ result: { status: string; message?: string } }>('/api/clock', { method: 'POST', body: JSON.stringify({ date: today }) }),
    onError: (e) => alert(`Refresh failed: ${e.message}`),
    onSettled: () => { void qc.invalidateQueries(); },
  });
  const status = through ? (behind > 0 ? `Data through ${longDate(through)}: ${behind} day${behind === 1 ? '' : 's'} behind today` : `Data through ${longDate(through)}: current`) : 'Demo clock unavailable';
  const ask = () => {
    const text = behind > 0
      ? `Refresh data?\n\nMoves every date in the demo data forward ${behind} day${behind === 1 ? '' : 's'}, so the latest day is ${longDate(today)}. All members, events, approvals and stories stay the same; nothing is cleared (use Reset for that). Takes about a minute.`
      : 'The data already runs through today. Refreshing again changes nothing.';
    if (behind > 0 ? confirm(text) : (alert(text), false)) refresh.mutate();
  };
  return (
    <button type="button" disabled={refresh.isPending || !through} onClick={ask} title={`${status}. Refresh data moves the history forward to today.`}
      className={`flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-xs hover:bg-accent disabled:opacity-50 ${behind > 0 ? 'border-warning/60' : ''}`}>
      {refresh.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarClock className="h-3.5 w-3.5" />}
      {refresh.isPending ? 'Refreshing' : 'Refresh'}
      {behind > 0 && !refresh.isPending ? <span className="rounded bg-warning/20 px-1 tabular text-[10px] font-semibold">{behind}d</span> : null}
      <span className="sr-only">{status}</span>
    </button>
  );
}

/**
 * Header controls for the show: Live mode pushes a burst of new events every 20 s (ADMIN.LIVE_TICK:
 * fills, labs, ED visits, notes and claims for a storyline member plus background members), and every
 * view refetches faster while it is on. Refresh data moves the history forward to today; Reset clears scenario and
 * live events and approvals. The two are separate.
 */
export function LiveControl() {
  const live = useLive();
  const { set } = useAppState();
  const qc = useQueryClient();
  const [last, setLast] = useState<string | null>(null);
  const [ticks, setTicks] = useState(0);
  const busy = useRef(false);

  const tick = useMutation({
    mutationFn: () => api<{ result: string }>('/api/live', { method: 'POST', body: JSON.stringify({ id: 'TICK' }) }),
    onSuccess: (r) => { setLast(r.data.result); setTicks((n) => n + 1); },
    onError: (e) => setLast(e.message),
    onSettled: () => { busy.current = false; },
  });
  const reset = useMutation({
    mutationFn: () => api<{ result: string }>('/api/live', { method: 'POST', body: JSON.stringify({ id: 'RESET' }) }),
    onSuccess: (r) => { setLast(r.data.result); setTicks(0); },
    onError: (e) => setLast(e.message),
    onSettled: () => { void qc.invalidateQueries(); },
  });

  useEffect(() => {
    if (!live) return;
    const fire = () => {
      if (busy.current || document.hidden) return;
      busy.current = true;
      tick.mutate();
    };
    fire();
    const t = setInterval(fire, TICK_MS);
    return () => clearInterval(t);
    // tick.mutate is stable; restarting on its identity would double-fire
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  return (
    <div className="flex items-center gap-2">
      <button type="button" role="switch" aria-checked={live} onClick={() => set({ live: live ? null : '1' })}
        title="Live mode: push new events every 20 seconds"
        className={`flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-md border px-2.5 text-xs font-semibold transition-colors ${live ? 'border-[var(--m-stream)] bg-[var(--m-stream)] text-white' : 'hover:bg-accent'}`}>
        {tick.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radio className={`h-3.5 w-3.5 ${live ? 'animate-pulse' : ''}`} />}
        Live {live ? 'on' : 'off'}
        <span className={`rounded px-1 text-center tabular ${live ? 'min-w-[1.75rem] bg-white/25' : 'hidden'}`}>{ticks}</span>
      </button>
      <button type="button" disabled={reset.isPending}
        onClick={() => { if (confirm('Reset the demo? This removes every scenario and live-mode event and clears approvals.')) { set({ live: null, asOf: null, event: null }); reset.mutate(); } }}
        title="Reset: remove scenario and live-mode events and approvals (dates are not changed; use Refresh for that)"
        className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-xs hover:bg-accent disabled:opacity-50">
        {reset.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}Reset
      </button>
      <RefreshData />
      <span className="sr-only" aria-live="polite">{last ?? ''}</span>
    </div>
  );
}
