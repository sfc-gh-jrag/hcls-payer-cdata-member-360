'use client';

import { ServedTag } from '@/components/m360/served-tag';
import { api, str, useAppState, useServed, withScope, type Row } from '@/components/m360/shared';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatRelative } from '@/lib/format';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Play } from 'lucide-react';
import { useState } from 'react';

interface LiveData { scenarios: Row[]; lastReset: string | null; feed: Row[] }

const MODE_COLOR: Record<string, string> = { STREAM: 'var(--m-stream)', BATCH: 'var(--m-structured)' };

export function LiveView() {
  const { set } = useAppState();
  const qc = useQueryClient();
  const q = useServed<LiveData>(['live'], '/api/live', { refetchInterval: 10000 });
  const [running, setRunning] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const fire = useMutation({
    mutationFn: (id: string) => api<{ result: string }>('/api/live', { method: 'POST', body: JSON.stringify({ id }) }),
    onMutate: (id) => { setRunning(id); setMessage(null); },
    onSuccess: (r) => setMessage(r.data.result),
    onError: (e) => setMessage(e.message),
    onSettled: () => { setRunning(null); qc.invalidateQueries(); },
  });

  return (
    <section aria-labelledby="live-h" className="space-y-3">
      <div>
        <h2 id="live-h" className="font-display text-xl font-semibold">Storyline scenarios</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Each scenario lands one real event: streamed ADT and portal registrations, a batch pharmacy file, a claim adjustment, or a call, document or video processed by AI. Dynamic tables carry it into every view within about a minute. Live mode in the header keeps a steady feed going.
        </p>
      </div>
      {message ? <p role="status" className="rounded-md border bg-accent px-3 py-2 text-sm text-accent-foreground">{message}</p> : null}
      {q.isPending ? <Skeleton className="h-96 w-full" /> : q.error ? <p className="text-sm text-destructive">{q.error.message}</p> : (
        <>
          <ol className="divide-y rounded-md border bg-card">
            {q.data.data.scenarios.map((s) => {
              const id = str(s.SCENARIO_ID);
              const ran = !!s.LAST_RUN_TS;
              return (
                <li key={id} className="grid gap-3 p-4 md:grid-cols-[3rem_minmax(0,1fr)_auto] md:items-center">
                  <span className="font-display text-2xl font-semibold text-muted-foreground tabular">{id}</span>
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {str(s.TITLE)}
                      <span className="ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold text-white" style={{ background: MODE_COLOR[str(s.INGEST_MODE)] }}>{str(s.INGEST_MODE).toLowerCase()}</span>
                      <span className="ml-1 rounded border px-1.5 py-0.5 text-[10px] text-muted-foreground">{str(s.MODALITY).toLowerCase()}</span>
                    </p>
                    <p className="text-sm text-muted-foreground break-words">{str(s.WHAT_CHANGES)}</p>
                    {ran ? (
                      <p className="mt-1 text-xs text-success">
                        Ran {formatRelative(str(s.LAST_RUN_TS))} · processed in {str(s.PROCESSING_SEC)} s
                        {s.FIRST_NEW_EVIDENCE_TS ? ' · visible in the timeline' : ' · waiting for the next dynamic table refresh'}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex gap-2">
                    <Button variant="ghost" size="sm" onClick={() => { set({ view: 'activate', member: str(s.MEMBER_ID), asOf: null }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{str(s.MEMBER_ID)}</Button>
                    <Button size="sm" disabled={!!running} onClick={() => fire.mutate(id)}>
                      {running === id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Play className="mr-1 h-3.5 w-3.5" />}{ran ? 'Run again' : 'Run'}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
          <ServedTag servedBy={q.data.servedBy} />
        </>
      )}
    </section>
  );
}
