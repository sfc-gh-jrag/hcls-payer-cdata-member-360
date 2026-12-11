'use client';

import { ServedTag } from '@/components/m360/served-tag';
import { str, useServed, type Row } from '@/components/m360/shared';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate, formatNumber } from '@/lib/format';

interface ProductData { contract: Row[]; changelog: Row[]; scorecard: Row[] }
interface CostData { summary: Row[]; daily: Row[] }

const STATUS_COLOR: Record<string, string> = { PASS: 'var(--success)', WARN: 'var(--warning)', FAIL: 'var(--destructive)' };

export function ProductView() {
  const q = useServed<ProductData>(['product'], '/api/product', { refetchInterval: 60000 });
  const cost = useServed<CostData>(['cost'], '/api/cost', { staleTime: 300000 });

  const passed = q.data?.data.scorecard.filter((s) => s.STATUS === 'PASS').length ?? 0;
  const total = q.data?.data.scorecard.length ?? 0;
  const latest = q.data?.data.changelog[0];
  const credits = (cost.data?.data.summary ?? []).reduce((a, r) => a + Number(r.CREDITS ?? 0), 0);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-4xl font-semibold text-primary">Member 360 as a data product</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">A published contract, a version history, quality checks anyone can see, and what it costs to run. Consumers build on the semantic views, search services and agents listed here.</p>
      </div>

      {q.isPending ? <Skeleton className="h-40 w-full" /> : q.error ? <p className="text-sm text-destructive">{q.error.message}</p> : (
        <>
          <div className="grid gap-6 md:grid-cols-3">
            <div>
              <p className="text-[11px] text-muted-foreground">Quality checks passing</p>
              <p className="font-display text-5xl font-semibold tabular" style={{ color: passed === total ? 'var(--success)' : 'var(--warning)' }}>{passed}<span className="text-2xl text-muted-foreground">/{total}</span></p>
            </div>
            <div>
              <p className="text-[11px] text-muted-foreground">Current version</p>
              <p className="font-display text-5xl font-semibold tabular">v{str(latest?.VERSION)}</p>
              <p className="text-xs text-muted-foreground">{str(latest?.SUMMARY)}</p>
            </div>
            <div>
              <p className="text-[11px] text-muted-foreground">Credits attributed (ACCOUNT_USAGE, lags up to ~3 h)</p>
              <p className="font-display text-5xl font-semibold tabular">{cost.isPending ? '…' : cost.error ? '—' : credits.toFixed(2)}</p>
            </div>
          </div>

          <section aria-labelledby="sc-h">
            <h2 id="sc-h" className="mb-2 font-display text-xl font-semibold">Quality scorecard</h2>
            <Table bordered>
              <TableHeader><TableRow><TableHead>Dimension</TableHead><TableHead>Check</TableHead><TableHead numeric>Value</TableHead><TableHead numeric>Target</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
              <TableBody>
                {q.data.data.scorecard.map((s) => (
                  <TableRow key={str(s.CHECK_NAME)}>
                    <TableCell>{str(s.DIMENSION)}</TableCell>
                    <TableCell className="whitespace-normal">{str(s.CHECK_NAME)}</TableCell>
                    <TableCell numeric>{formatNumber(str(s.VALUE))} {str(s.UNIT)}</TableCell>
                    <TableCell numeric>{str(s.TARGET)}</TableCell>
                    <TableCell><span className="font-semibold" style={{ color: STATUS_COLOR[str(s.STATUS)] }}>{str(s.STATUS).toLowerCase()}</span></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>

          <section aria-labelledby="ct-h">
            <h2 id="ct-h" className="mb-2 font-display text-xl font-semibold">Contract</h2>
            <Table bordered>
              <TableHeader><TableRow><TableHead>Interface</TableHead><TableHead>Object</TableHead><TableHead>Time pattern</TableHead><TableHead numeric>Freshness SLA</TableHead><TableHead>Classification</TableHead><TableHead>Owner</TableHead></TableRow></TableHeader>
              <TableBody>
                {q.data.data.contract.map((c) => (
                  <TableRow key={str(c.OBJECT_NAME)}>
                    <TableCell>{str(c.OBJECT_TYPE).toLowerCase()}<br /><span className="text-[11px] text-muted-foreground">{str(c.INTERFACE)}</span></TableCell>
                    <TableCell className="whitespace-normal"><span className="break-all font-medium">{str(c.OBJECT_NAME).replace('MEMBER_360.', '')}</span><br /><span className="text-[11px] text-muted-foreground">{str(c.DESCRIPTION)}</span></TableCell>
                    <TableCell>{str(c.TEMPORAL_PATTERN)}</TableCell>
                    <TableCell numeric>{c.FRESHNESS_SLA_MIN ? `${str(c.FRESHNESS_SLA_MIN)} min` : '—'}</TableCell>
                    <TableCell className="whitespace-normal">{str(c.CLASSIFICATION)}</TableCell>
                    <TableCell>{str(c.OWNER)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>

          <section aria-labelledby="cl-h">
            <h2 id="cl-h" className="mb-2 font-display text-xl font-semibold">Version history</h2>
            <ol className="space-y-2 text-sm">
              {q.data.data.changelog.map((c) => (
                <li key={str(c.VERSION)}><span className="font-semibold">v{str(c.VERSION)}</span> <span className="text-muted-foreground">{formatDate(str(c.RELEASED_TS))} · {str(c.CHANGE_TYPE).toLowerCase()}{c.BREAKING ? ' · breaking' : ' · additive'}</span><br />{str(c.SUMMARY)}</li>
              ))}
            </ol>
          </section>
          <ServedTag servedBy={q.data.servedBy} />
        </>
      )}

      <section aria-labelledby="cost-h">
        <h2 id="cost-h" className="mb-2 font-display text-xl font-semibold">What it costs, by workload</h2>
        {cost.isPending ? <Skeleton className="h-24 w-full" /> : cost.error ? <p className="text-sm text-muted-foreground">{cost.error.message}</p> : cost.data.data.summary.length === 0 ? (
          <p className="text-sm text-muted-foreground">No usage recorded yet. ACCOUNT_USAGE can lag by up to three hours.</p>
        ) : (
          <ul className="space-y-2">
            {cost.data.data.summary.map((r) => {
              const v = Number(r.CREDITS ?? 0);
              return (
                <li key={`${str(r.CATEGORY)}-${str(r.WORKLOAD)}`} className="grid grid-cols-[minmax(0,12rem)_minmax(0,1fr)_4rem] items-center gap-3 text-sm">
                  <span className="truncate">{str(r.WORKLOAD)} <span className="text-[11px] text-muted-foreground">{str(r.CATEGORY).toLowerCase().replaceAll('_', ' ')}</span></span>
                  <div className="h-3 overflow-hidden rounded-sm bg-muted"><div className="h-full rounded-sm bg-chart-1 animate-grow-x" style={{ width: `${credits ? (v / credits) * 100 : 0}%` }} /></div>
                  <span className="text-right tabular">{v.toFixed(3)}</span>
                </li>
              );
            })}
          </ul>
        )}
        {cost.data ? <div className="mt-2"><ServedTag servedBy={cost.data.servedBy} /></div> : null}
      </section>
    </div>
  );
}
