'use client';

import { ProductView } from '@/components/m360/product-view';
import { ServedTag } from '@/components/m360/served-tag';
import { str, useAppState, useServed, type Row } from '@/components/m360/shared';
import { StewardView } from '@/components/m360/steward-view';
import { Skeleton } from '@/components/ui/skeleton';
import { formatRelative } from '@/lib/format';
import { STORYLINE } from '@/lib/personas';
import { ArrowRight, Bot, EyeOff, Fingerprint, GitBranch, History, KeyRound, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';

interface Lens { persona: string; label: string; role: string; card: Row | null; events: number; lanes: number; error?: string; noTimeline?: boolean }
interface GovData {
  member: string; lenses: Lens[]; policies: Row[]; tags: Row[]; entitlements: Row[]; lineage: Row[];
  quality: Row | null; audit: Row | null;
}

/** The same member through every persona role, side by side: masking, row access and Part 2 in one glance. */
function Lenses({ lenses }: { lenses: Lens[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {lenses.map((l) => {
        const c = l.card;
        const masked = c && /\*/.test(str(c.FIRST_NAME));
        return (
          <div key={l.persona} className={`rounded-md border p-3 ${c ? 'bg-card' : 'bg-muted/50'}`}>
            <p className="text-sm font-semibold">{l.label}</p>
            <p className="mb-2 font-mono text-[10px] text-muted-foreground">{l.role}</p>
            {!c ? (
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><EyeOff className="h-4 w-4" />{l.error ? 'No grant on the member card' : 'Row hidden by row access policy'}</p>
            ) : (
              <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-xs">
                <dt className="text-muted-foreground">Name</dt><dd className={`truncate font-medium ${masked ? 'text-warning' : ''}`}>{str(c.FIRST_NAME)} {str(c.LAST_NAME)}</dd>
                <dt className="text-muted-foreground">Birth date</dt><dd className="tabular">{str(c.DOB) || '—'}</dd>
                <dt className="text-muted-foreground">ZIP</dt><dd className="tabular">{str(c.ZIP) || '—'}</dd>
                <dt className="text-muted-foreground">Clinical risk</dt><dd className="truncate">{str(c.LATEST_CLINICAL_RISK) || '—'}</dd>
                <dt className="text-muted-foreground">Timeline</dt><dd className="tabular">{l.noTimeline ? 'No grant: identity data only' : `${l.events} events · ${l.lanes} lanes`}</dd>
              </dl>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Control({ icon: Icon, title, children }: { icon: typeof Lock; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-md border bg-card p-4">
      <p className="mb-1.5 flex items-center gap-2 font-semibold"><Icon className="h-4 w-4 text-primary" />{title}</p>
      <div className="space-y-1.5 text-sm text-muted-foreground">{children}</div>
    </div>
  );
}

function Controls({ d }: { d: GovData }) {
  const masking = d.policies.filter((p) => str(p.POLICY_KIND) === 'MASKING_POLICY');
  const rap = d.policies.filter((p) => str(p.POLICY_KIND) === 'ROW_ACCESS_POLICY');
  const byClass = d.tags.reduce<Record<string, string[]>>((acc, t) => {
    (acc[str(t.TAG_VALUE)] ??= []).push(str(t.COLUMN_NAME).toLowerCase());
    return acc;
  }, {});
  const dts = d.lineage.reduce((n, r) => n + Number(r.N ?? 0), 0);
  const freshest = d.lineage.map((r) => str(r.FRESHEST)).sort().at(-1);
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      <Control icon={KeyRound} title="Tag-based masking">
        <p>Columns carry an <span className="font-mono text-xs">ADMIN.PHI_CLASS</span> tag; one policy per data type reads the tag and the role&apos;s entitlement. New columns are protected by tagging, not by new policy code.</p>
        {Object.entries(byClass).map(([k, cols]) => (
          <p key={k} className="text-xs"><span className="font-semibold text-foreground">{k.toLowerCase().replaceAll('_', ' ')}</span>: {cols.join(', ')}</p>
        ))}
        <p className="text-xs">{masking.length} masking bindings live on the governed tables.</p>
      </Control>
      <Control icon={ShieldAlert} title="42 CFR Part 2 and line-of-business row access">
        <p>Substance-use records (diagnoses, MAT fills, drug screens, BH notes and counseling video, appeals) carry <span className="font-mono text-xs">IS_PART2</span> from landing to search index; <span className="font-mono text-xs">RAP_PART2</span> hides them from roles without consent-based entitlement.</p>
        <p><span className="font-mono text-xs">RAP_LOB</span> scopes the quality analyst to Medicare Advantage.</p>
        <p className="text-xs">{rap.length} row access bindings: {[...new Set(rap.map((r) => str(r.REF_ENTITY_NAME).toLowerCase()))].join(', ')}.</p>
      </Control>
      <Control icon={Fingerprint} title="Entitlements as data">
        <p>One table drives every policy: change a row, every view changes.</p>
        <ul className="text-xs">
          {d.entitlements.map((e) => (
            <li key={str(e.ROLE_NAME)}><span className="font-mono">{str(e.ROLE_NAME)}</span>: LOB {str(e.LOB)}, Part 2 {e.CAN_SEE_PART2 ? 'yes' : 'no'}, identifiers {e.CAN_SEE_IDENTIFIERS ? 'yes' : 'no'}</li>
          ))}
        </ul>
      </Control>
      <Control icon={History} title="Bitemporal truth and audit">
        <p>Claims keep every version (<span className="font-mono text-xs">KNOWN_FROM_TS</span> / <span className="font-mono text-xs">KNOWN_TO_TS</span>); address and PCP are SCD2. &ldquo;As known at&rdquo; replays what the plan knew on any date, for appeals and audits.</p>
        <p className="text-xs">{str(d.audit?.STEWARD_DECISIONS ?? 0)} steward decisions · {str(d.audit?.ACTIONS_LOGGED ?? 0)} agent/user actions logged · {str(d.audit?.REVIEW_QUEUE ?? 0)} identities in review.</p>
      </Control>
      <Control icon={Bot} title="Governed AI">
        <p>Agents run as the user&apos;s role, so every tool call inherits masking and row access. Actions are propose-only into <span className="font-mono text-xs">CORE.ACTION_LOG</span> with human approval.</p>
        <p>Cortex AI Guardrails: prompt-injection detection enabled in LOG mode. AI outputs carry model version and as-of time.</p>
      </Control>
      <Control icon={GitBranch} title="Lineage, freshness and open format">
        <p>{dts} dynamic tables ({d.lineage.reduce((n, r) => n + Number(r.ICEBERG ?? 0), 0)} of them Snowflake-managed Iceberg) chain landing → identity → core → app at a 1-minute target lag; Iceberg domains are readable by other engines through Horizon.</p>
        <p className="text-xs">{d.lineage.reduce((n, r) => n + Number(r.HEALTHY ?? 0), 0)}/{dts} last refreshes succeeded.</p>
        <p className="text-xs">{d.lineage.map((r) => `${str(r.SCHEMA_NAME).toLowerCase()} ${str(r.N)}`).join(' · ')}{freshest ? ` · freshest ${formatRelative(freshest)}` : ''}</p>
        <p className="text-xs">Quality: {str(d.quality?.PASSING ?? '—')}/{str(d.quality?.CHECKS ?? '—')} checks passing (data metric functions + contract tests).</p>
      </Control>
    </div>
  );
}

/** Enterprise workflows that today keep their own copy of the member, and what they read on this layer instead. */
const RATIONALIZE: { area: string; today: string; layer: string }[] = [
  { area: 'Care management platform', today: 'Nightly member + claims extract, own MDM match, notes in a separate store', layer: 'APP.MEMBER_CARD + timeline, CARE_MGMT_AGENT, governed NBA and approvals' },
  { area: 'Utilization management / prior auth', today: 'Fax queue, manual chart assembly, policy PDFs searched by hand', layer: 'AI_PARSE_DOCUMENT + AI_EXTRACT on packets, CS_POLICIES, UM_AGENT, bitemporal audit' },
  { area: 'Stars / HEDIS engine', today: 'Quarterly vendor file, gap lists emailed to outreach teams', layer: 'SV_STARS_QUALITY, CARE_GAP with closure history, LOB-scoped masking' },
  { area: 'Member services / contact center CRM', today: 'CRM copy of eligibility, no clinical context, separate identity', layer: 'Mastered identity, coverage and PCP history, clinical detail masked by role' },
  { area: 'Risk adjustment and actuarial', today: 'Separate warehouse marts, inconsistent member counts', layer: 'SV_MEMBER_360_CORE, risk score + model on the golden record, one member count' },
  { area: 'Provider network and attribution', today: 'Attribution spreadsheets, PCP changes discovered late', layer: 'PCP SCD2 + provider directory, attribution changes on the timeline' },
  { area: 'Interoperability and regulatory reporting', today: 'Point-to-point extracts per mandate (Patient Access, Part 2 consent)', layer: 'Data contract + internal listing, Part 2 tagging end to end, Iceberg open access' },
  { area: 'Identity resolution / MDM', today: 'Licensed MDM hub syncing to every system', layer: 'IDENTITY dynamic tables, steward queue and STEWARD_AGENT in Snowflake' },
];

/** Govern & Transform: governance built into the data product, then the workflows it lets the enterprise consolidate. */
export function GovernView() {
  const { member, set } = useAppState();
  const q = useServed<GovData>(['governance', member], `/api/governance?member=${member}`, { staleTime: 30_000 });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-4xl font-semibold text-primary">Governed once, trusted everywhere</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">Every control below is a Snowflake object read live from this account, not a slide. They travel with the data into every app, semantic view, agent and share.</p>
      </div>

      <section aria-labelledby="lens-h" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="lens-h" className="font-display text-xl font-semibold">One member, six roles, same query</h2>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Member">
            {STORYLINE.map((s) => (
              <button key={s.id} type="button" aria-pressed={member === s.id} onClick={() => set({ member: s.id })}
                className={`rounded-md px-2 py-1 text-xs ${member === s.id ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'}`}>{s.name}</button>
            ))}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Each card runs <span className="font-mono">SELECT … FROM APP.MEMBER_CARD / APP.MEMBER_TIMELINE WHERE MEMBER_ID = ?</span> under that persona&apos;s own role. Try Robert Nguyen for Part 2.</p>
        {q.isPending ? <Skeleton className="h-48 w-full" /> : q.error ? <p className="text-sm text-destructive">{q.error.message}</p> : <Lenses lenses={q.data.data.lenses} />}
      </section>

      <section aria-labelledby="ctl-h" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="ctl-h" className="flex items-center gap-2 font-display text-xl font-semibold"><ShieldCheck className="h-5 w-5 text-success" /> Governance built into the product</h2>
          {q.data ? <ServedTag servedBy={q.data.servedBy} /> : null}
        </div>
        {q.isPending ? <Skeleton className="h-64 w-full" /> : q.data ? <Controls d={q.data.data} /> : null}
      </section>

      <section aria-label="Identity stewardship" className="space-y-3 border-t pt-6">
        <StewardView />
      </section>

      <section aria-label="The data product" className="space-y-3 border-t pt-6">
        <ProductView />
      </section>

      <section aria-labelledby="rat-h" className="space-y-3 border-t pt-6">
        <h2 id="rat-h" className="font-display text-xl font-semibold">Transform: workflows this layer can rationalize</h2>
        <p className="max-w-3xl text-sm text-muted-foreground">Candidate consolidation targets: applications that each keep their own copy of the member today, and the governed objects in this product they could read instead.</p>
        <ol className="divide-y rounded-md border bg-card">
          {RATIONALIZE.map((r) => (
            <li key={r.area} className="grid gap-2 p-3 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_1.25rem_minmax(0,1fr)] md:items-center">
              <p className="font-semibold">{r.area}</p>
              <p className="text-sm text-muted-foreground"><span className="mr-1 text-[10px] font-semibold uppercase tracking-wider">Today</span>{r.today}</p>
              <ArrowRight className="hidden h-4 w-4 text-primary md:block" />
              <p className="text-sm"><span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-primary">On Member 360</span>{r.layer}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
