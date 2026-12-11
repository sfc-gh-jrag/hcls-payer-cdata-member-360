'use client';

import { ServedTag } from '@/components/m360/served-tag';
import { api, str, useAppState, useServed, withScope, type Row } from '@/components/m360/shared';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatRelative } from '@/lib/format';
import { actorLabel } from '@/lib/personas';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Split } from 'lucide-react';

interface StewardData { pending: Row[]; total: number; decided: Row[] }

const ATTRS = ['first', 'last', 'dob', 'zip', 'phone'] as const;

function EvidenceBar({ json }: { json: string }) {
  let ev: Record<string, number> = {};
  try { ev = JSON.parse(json); } catch { /* shown as empty */ }
  return (
    <div className="flex gap-1" role="img" aria-label={ATTRS.map((a) => `${a} ${Math.round((ev[a] ?? 0) * 100)}%`).join(', ')}>
      {ATTRS.map((a) => {
        const v = Number(ev[a] ?? 0);
        return (
          <div key={a} className="flex w-12 flex-col items-center gap-0.5">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full" style={{ width: `${v * 100}%`, background: v >= 0.95 ? 'var(--success)' : v >= 0.5 ? 'var(--warning)' : 'var(--destructive)' }} />
            </div>
            <span className="text-[10px] text-muted-foreground">{a}</span>
          </div>
        );
      })}
    </div>
  );
}

export function StewardView() {
  const [showAll, setShowAll] = useState(false);
  const { persona, mode, set } = useAppState();
  const qc = useQueryClient();
  const q = useServed<StewardData>(['steward', persona, mode], withScope('/api/steward', persona, mode), { refetchInterval: 15000 });
  const decide = useMutation({
    mutationFn: (v: { sourceKey: string; decision: 'approve' | 'reject' }) => api(withScope('/api/steward', persona, mode), { method: 'POST', body: JSON.stringify(v) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['steward'] }),
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-4xl font-semibold text-primary">Who is who</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Records from eligibility, CRM, pharmacy and the member portal are scored against the golden member. Strong matches link automatically; the uncertain middle comes here. A decision re-links the record within about a minute.
        </p>
      </div>
      {q.isPending ? <Skeleton className="h-72 w-full" /> : q.error ? <p className="text-sm text-destructive">{q.error.message}</p> : (
        <>
          <p className="text-sm"><span className="font-display text-3xl font-semibold tabular">{q.data.data.total}</span> <span className="text-muted-foreground">records awaiting a steward</span></p>
          <ul className="divide-y rounded-md border bg-card">
            {q.data.data.pending.slice(0, showAll ? undefined : 6).map((r) => (
              <li key={str(r.SOURCE_KEY)} className="grid gap-3 p-4 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-center">
                <div className="min-w-0">
                  <p className="font-semibold break-words">{str(r.FIRST_NAME)} {str(r.LAST_NAME)} <span className="font-normal text-muted-foreground">· {str(r.SOURCE_KEY)}</span></p>
                  <p className="text-xs text-muted-foreground">
                    DOB {str(r.DOB) || 'missing'} · ZIP {str(r.ZIP)} · {str(r.PHONE)} → candidate{' '}
                    <button type="button" className="text-primary hover:underline" onClick={() => set({ view: 'activate', member: str(r.CANDIDATE_GOLDEN_ID) })}>{str(r.CANDIDATE_GOLDEN_ID)}</button>{' '}
                    · score <span className="tabular">{Number(r.MATCH_SCORE).toFixed(3)}</span>
                  </p>
                </div>
                <EvidenceBar json={str(r.EVIDENCE_JSON)} />
                <div className="flex gap-2">
                  <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ sourceKey: str(r.SOURCE_KEY), decision: 'approve' })}><Check className="mr-1 h-3.5 w-3.5" />Link</Button>
                  <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ sourceKey: str(r.SOURCE_KEY), decision: 'reject' })}><Split className="mr-1 h-3.5 w-3.5" />Keep separate</Button>
                </div>
              </li>
            ))}
          </ul>
          {q.data.data.pending.length > 6 ? (
            <button type="button" onClick={() => setShowAll((v) => !v)} className="text-sm text-primary hover:underline">
              {showAll ? 'Show fewer' : `Show the top ${q.data.data.pending.length} of ${q.data.data.total}`}
            </button>
          ) : null}
          {decide.error ? <p role="alert" className="text-sm text-destructive">{decide.error.message}</p> : null}
          {q.data.data.decided.length > 0 ? (
            <section>
              <h2 className="mb-2 font-display text-lg font-semibold">Recent decisions</h2>
              <ul className="space-y-1 text-sm">
                {q.data.data.decided.map((d) => (
                  <li key={str(d.SOURCE_KEY)}>{str(d.SOURCE_KEY)} → {str(d.CANDIDATE_GOLDEN_ID)} · <span className="font-medium">{str(d.DECISION).replace('STEWARD_', '').toLowerCase()}</span> <span className="text-muted-foreground">by {actorLabel(str(d.STEWARD))} {formatRelative(str(d.DECIDED_TS))}: {str(d.REASON)}</span></li>
                ))}
              </ul>
            </section>
          ) : null}
          <ServedTag servedBy={q.data.servedBy} />
        </>
      )}
    </div>
  );
}
