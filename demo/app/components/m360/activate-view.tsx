'use client';

import { EventSheet } from '@/components/m360/event-sheet';
import { Identity, LatestEvents, MemberHeader, MemberPicker, PayerProfile, RoleBrief } from '@/components/m360/member-common';
import { useAppState, useFreshEvents, useMember } from '@/components/m360/shared';
import { TimelineLanes } from '@/components/m360/timeline-lanes';
import { Skeleton } from '@/components/ui/skeleton';
import { personaById } from '@/lib/personas';

/** As-of replay points relative to today (the data is kept current by ADMIN.REFRESH_DEMO_DATA). */
function asOfSteps(): { label: string; value: string | null }[] {
  const now = new Date();
  const point = (monthsBack: number) => {
    const d = new Date(now.getFullYear(), now.getMonth() - monthsBack, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01 00:00:00`;
    const label = `1 ${d.toLocaleString('en-US', { month: 'short' })} ${d.getFullYear()}`;
    return { label, value };
  };
  return [{ label: 'Now', value: null }, point(0), point(1), point(3), point(6)];
}
const AS_OF_STEPS = asOfSteps();

/** Activate Data: the mastered, governed member record, assembled from every source and modality. */
export function ActivateView() {
  const { persona, member, asOf, set } = useAppState();
  const q = useMember();
  const fresh = useFreshEvents(member, q.data?.data.timeline);
  const asOfLabel = AS_OF_STEPS.find((s) => s.value === asOf)?.label ?? '';

  return (
    <div className="space-y-6">
      <MemberPicker />
      {q.isPending ? (
        <div className="space-y-3"><Skeleton className="h-16 w-2/3" /><Skeleton className="h-24 w-full" /><Skeleton className="h-80 w-full" /></div>
      ) : q.error ? (
        <p role="alert" className="rounded-md border border-destructive/40 bg-card p-4 text-sm text-destructive">{q.error.message}</p>
      ) : !q.data.data.card ? (
        <p className="rounded-md border bg-card p-4 text-sm text-muted-foreground">{member} is not visible to {personaById(persona).label.toLowerCase()} ({personaById(persona).sees}). Row access policy at work; switch persona to see them.</p>
      ) : (
        <>
          <div className="animate-rise"><MemberHeader card={q.data.data.card} /></div>
          <div className="animate-rise" style={{ animationDelay: '40ms' }}><RoleBrief /></div>
          <div className="animate-rise" style={{ animationDelay: '60ms' }}><PayerProfile card={q.data.data.card} /></div>
          <section aria-labelledby="tl-h" className="animate-rise" style={{ animationDelay: '80ms' }}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 id="tl-h" className="font-display text-xl font-semibold">One timeline, every view of the member</h2>
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="As known at">
                <span className="mr-1 text-xs text-muted-foreground">As known at</span>
                {AS_OF_STEPS.map((s) => (
                  <button key={s.label} type="button" aria-pressed={asOf === s.value} onClick={() => set({ asOf: s.value })}
                    className={`rounded-md px-2 py-1 text-xs transition-colors ${asOf === s.value ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'}`}>{s.label}</button>
                ))}
              </div>
            </div>
            <TimelineLanes rows={q.data.data.timeline} servedBy={q.data.servedBy} hidden={q.data.data.hiddenByAsOf} asOfLabel={asOfLabel === 'Now' ? '' : asOfLabel} fresh={fresh} />
          </section>
          <div className="grid gap-6 lg:grid-cols-2">
            <section aria-labelledby="ev-h" className="min-w-0">
              <h2 id="ev-h" className="mb-2 font-display text-lg font-semibold">Latest events</h2>
              <LatestEvents rows={q.data.data.timeline} fresh={fresh} />
            </section>
            <section aria-labelledby="id-h" className="min-w-0">
              <h2 id="id-h" className="mb-2 font-display text-lg font-semibold">Mastered identity</h2>
              <p className="mb-2 text-xs text-muted-foreground">Source records linked to this golden ID by deterministic and probabilistic matching, with steward overrides.</p>
              <Identity rows={q.data.data.identity} />
            </section>
          </div>
          <EventSheet memberId={member} />
        </>
      )}
    </div>
  );
}
