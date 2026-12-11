'use client';

import { str, useLive, useServed, type Row } from '@/components/m360/shared';
import { ArchDiagram } from '@/components/m360/arch-diagram';
import {
  ArrowDown, Bot, Cloud, Database, FileAudio, Fingerprint, GitBranch, KeyRound, Layers, LayoutDashboard,
  Package, Radio, ShieldCheck, Sparkles, Store, Workflow,
} from 'lucide-react';
import { useState } from 'react';

type Icon = typeof Database;
interface Layer {
  id: string; step: string; title: string; plain: string; icon: Icon; color: string;
  objects: { name: string; what: string }[]; why: string;
}

/** Left-to-right data path. Object names are the real ones deployed in MEMBER_360. */
const LAYERS: Layer[] = [
  {
    id: 'sources', step: '1', title: 'Sources', icon: FileAudio, color: 'var(--muted-foreground)',
    plain: 'Everything a health plan knows about a member arrives in different systems and formats.',
    objects: [
      { name: 'Eligibility, claims, pharmacy, labs, auths', what: 'Structured system-of-record feeds (5,004 synthetic members)' },
      { name: 'Hospital ADT stream', what: 'Admit / discharge / ED events as they happen' },
      { name: 'PBM adherence files', what: 'Nightly CSV drops' },
      { name: 'Calls, faxes, PDFs, telehealth video', what: 'Unstructured files on stages (DOCS / AUDIO / VIDEO)' },
      { name: 'CRM + member portal', what: 'Extra identity records with typos, nicknames and moves' },
    ],
    why: 'No single system has the whole member; each has a different ID for the same person.',
  },
  {
    id: 'ingest', step: '2', title: 'Land', icon: Radio, color: 'var(--m-stream)',
    plain: 'Raw data lands as-is in Snowflake, in real time or in batches, without transformation.',
    objects: [
      { name: 'LANDING.* tables', what: 'Raw copies: MED_CLAIM, RX_CLAIM, ADT_EVENT, CARE_NOTE, ...' },
      { name: 'LANDING.BATCH_DROP stage + COPY INTO', what: 'Batch files loaded on arrival' },
      { name: 'CORE.DOCS / AUDIO / VIDEO stages', what: 'Files stay in Snowflake as FILE objects (no export)' },
      { name: 'ADMIN.LIVE_TICK / RUN_SCENARIO', what: 'Demo feeds that push new events (Live mode)' },
      { name: 'Iceberg in place (zero copy)', what: 'Lakehouse Iceberg tables can be linked by catalog integration and queried where they sit, no COPY. Pattern shown; this demo loads its synthetic feeds into LANDING' },
    ],
    why: 'Landing raw keeps a full audit trail and lets every downstream layer rebuild from source.',
  },
  {
    id: 'identity', step: '3', title: 'Master identity', icon: Fingerprint, color: 'var(--accent-blue)',
    plain: 'Records from every source are matched into one golden member ID.',
    objects: [
      { name: 'IDENTITY.SOURCE_PERSON', what: 'Every person record from every source, normalized' },
      { name: 'IDENTITY.MATCH_SCORE', what: 'Jaro-Winkler on name, DOB, ZIP, phone, email within blocks' },
      { name: 'IDENTITY.MATCH_DECISION', what: 'Auto-link, auto-separate, or send to a data steward' },
      { name: 'IDENTITY.GOLDEN_ID_LINK', what: 'Source record -> golden member ID crosswalk' },
    ],
    why: 'Without one ID, a member looks like three different people to care, UM and quality teams.',
  },
  {
    id: 'aieng', step: '4', title: 'AI-powered data engineering', icon: Sparkles, color: 'var(--m-ai)',
    plain: 'Cortex AI functions turn calls, faxes, PDFs and telehealth video into rows, as part of the pipeline.',
    objects: [
      { name: 'AI_TRANSCRIBE', what: 'Call audio and telehealth video to text (CORE.MEDIA_TRANSCRIPT)' },
      { name: 'AI_PARSE_DOCUMENT', what: 'Faxes and PDFs to text with layout (CORE.DOC_TEXT)' },
      { name: 'AI_EXTRACT', what: 'Document fields: request, diagnosis, urgency, author (CORE.DOC_EXTRACT)' },
      { name: 'AI_COMPLETE (JSON schema)', what: 'Risk level, clinical risk, social barriers and next best action per file (CORE.MEMBER_SIGNAL)' },
      { name: 'AI_MULTI_EMBED (TwelveLabs Marengo)', what: 'Native video clip embeddings, 512-d per segment (CORE.VIDEO_SEGMENT)' },
    ],
    why: 'Most of what explains risk (no ride, no scale, lives alone) is only in notes, calls and video. Every AI output carries its source file, model and as-of time.',
  },
  {
    id: 'core', step: '5', title: 'Core data product', icon: Layers, color: 'var(--primary)',
    plain: 'Clean, conformed member data in open Iceberg format, with full history.',
    objects: [
      { name: 'CORE.MEMBER, ENROLLMENT_SPAN, MEMBER_DEMOGRAPHIC, PROVIDER', what: 'Who the member is, coverage, PCP, risk' },
      { name: 'CORE.CLAIM_VERSIONED', what: 'Every claim version kept (bitemporal: when it happened vs when we knew)' },
      { name: 'CORE.MEMBER_ADDRESS_SCD2 / MEMBER_PCP_SCD2', what: 'Address and PCP history over time' },
      { name: 'Snowflake-managed Iceberg dynamic tables', what: '13 tables, 1-minute target lag; open Parquet + Iceberg metadata' },
      { name: 'Horizon Iceberg REST catalog', what: 'Spark, Trino or other engines read the same files in place, with the same policies; no export' },
    ],
    why: 'One governed version of the truth that refreshes itself, and that other tools can read in place.',
  },
  {
    id: 'products', step: '6', title: 'Derived data products', icon: Package, color: 'var(--accent-blue)',
    plain: 'One core Member 360 product, and division products built on it for care, UM and Stars.',
    objects: [
      { name: 'Core product: CORE.SV_MEMBER_360_CORE', what: 'Member, coverage, claims, Rx, labs, gaps, signals: the shared definition everyone uses' },
      { name: 'PRODUCT.CONTRACT / CHANGELOG / QUALITY_SCORECARD', what: 'Versioned contract, release notes and data quality checks for the core product' },
      { name: 'DERIVED_CARE_MGMT', what: 'SV_CARE_MANAGEMENT, CARE_MGMT_AGENT, CARE_MGMT_SF_AGENT, outreach skill' },
      { name: 'DERIVED_UM', what: 'SV_UTILIZATION_MGMT, UM_AGENT, re-review skill' },
      { name: 'DERIVED_QUALITY', what: 'SV_STARS_QUALITY, STARS_AGENT, close-gap skill' },
    ],
    why: 'Divisions build on the core instead of copying it, so a fix in core reaches every team.',
  },
  {
    id: 'context', step: '7', title: 'Context layer', icon: Workflow, color: 'var(--success)',
    plain: 'The business meaning agents and apps reason over: semantics, search and the ontology.',
    objects: [
      { name: 'Semantic views', what: 'CORE.SV_MEMBER_360_CORE + SV_CARE_MANAGEMENT, SV_UTILIZATION_MGMT, SV_STARS_QUALITY' },
      { name: 'Cortex Search', what: 'CS_MEMBER_EVIDENCE (notes, transcripts, documents; filter by member and Part 2) and CS_POLICIES' },
      { name: 'Business ontology (Cortex Sense)', what: 'Member 360 concepts, metrics and relationships in the MEMBER_360.CONTEXT workspace' },
      { name: 'CORE.MEMBER_TIMELINE', what: 'One bitemporal timeline across every lane, the shared view of the member' },
    ],
    why: 'Agents answer correctly only when they share one definition of a member, a gap or a risk, and can search the evidence behind it.',
  },
  {
    id: 'consume', step: '8', title: 'Use it', icon: LayoutDashboard, color: 'var(--warning)',
    plain: 'People, agents and other systems use the same governed product.',
    objects: [
      { name: 'Member 360 app (this app)', what: 'Snowflake App Runtime, Next.js; reads clustered APP.* tables on an interactive warehouse for sub-second panels' },
      { name: 'Cortex Agents', what: 'Care, UM, Stars, Steward and Front Door agents over the context layer (REST, streamed, threads)' },
      { name: 'Salesforce via MCP', what: 'Approved actions become Salesforce Tasks / Cases (CARE_MGMT_SF_AGENT)' },
      { name: 'Internal Marketplace listing', what: 'Data product shared to other teams with a contract' },
    ],
    why: 'Build once; every team and tool gets the same member, governed the same way.',
  },
];

const CROSS: { icon: Icon; title: string; text: string }[] = [
  { icon: KeyRound, title: 'Masking by tag', text: 'Columns tagged PHI_CLASS (identifier, quasi-identifier, clinical) are masked per role automatically.' },
  { icon: ShieldCheck, title: '42 CFR Part 2 + LOB row access', text: 'Substance-use records carry IS_PART2 from landing to search; only entitled roles see them.' },
  { icon: Database, title: 'Data contract + quality', text: 'Versioned contract, data metric functions and an 11-check scorecard on the product.' },
  { icon: Bot, title: 'Governed AI', text: 'Agents propose only; humans approve. AI Guardrails (prompt-injection detection) on. Every AI output carries its model and as-of time.' },
  { icon: GitBranch, title: 'Lineage + freshness', text: 'Dynamic tables chain every layer at a 1-minute lag; refresh health is visible.' },
  { icon: Store, title: 'Cost attribution', text: 'Separate warehouses per workload (ELT, AI, live, app, interactive) with a budget.' },
];

/** One event, end to end: what happens when a hospital discharge for James Carter arrives. */
const JOURNEY: { at: string; layer: string; text: string }[] = [
  { at: '0 s', layer: 'Land', text: 'The hospital sends a DISCHARGE event; it is inserted into LANDING.ADT_EVENT.' },
  { at: '≤ 60 s', layer: 'Core', text: 'CORE.ENCOUNTER_EVENT (Iceberg dynamic table) picks it up on its next refresh.' },
  { at: '≤ 60 s', layer: 'Timeline', text: 'CORE.MEMBER_TIMELINE adds it to the HOSPITAL lane with EVENT_TS and KNOWN_FROM_TS.' },
  { at: '≤ 2 min', layer: 'App', text: 'APP.MEMBER_TIMELINE refreshes; the app sees it on its next poll and the mark pulses.' },
  { at: 'On view', layer: 'AI', text: 'The role brief re-reads the governed record and AI_COMPLETE writes a new summary and next best actions.' },
  { at: 'Click', layer: 'Act', text: 'The care manager approves "Expedite home health"; it is logged, then created as a Salesforce Case via MCP.' },
];

function LayerCard({ l, active, onClick }: { l: Layer; active: boolean; onClick: () => void }) {
  const I = l.icon;
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`flex h-full w-full flex-col items-start rounded-md border bg-card p-3 text-left transition-all hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-ring ${active ? 'ring-2' : ''}`}
      style={{ borderTopWidth: 4, borderTopColor: l.color, ...(active ? { boxShadow: `0 0 0 2px ${l.color}` } : {}) }}>
      <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"><span className="tabular">{l.step}</span><I className="h-3.5 w-3.5" style={{ color: l.color }} /></span>
      <span className="mt-1 font-display text-base font-semibold leading-tight">{l.title}</span>
      <span className="mt-1 text-xs text-muted-foreground">{l.plain}</span>
    </button>
  );
}

/** Architecture: how Member 360 is built, layer by layer, in plain language, with live counts where they exist. */
export function ArchitectureView() {
  const [sel, setSel] = useState<string>('identity');
  const live = useLive();
  const layer = LAYERS.find((l) => l.id === sel) ?? LAYERS[0];
  const gov = useServed<{ lineage: Row[]; policies: Row[]; quality: Row | null }>(['arch-gov'], '/api/governance?member=M-221940', { staleTime: 60_000 });
  const dts = (gov.data?.data.lineage ?? []).reduce((n, r) => n + Number(r.N ?? 0), 0);
  const ice = (gov.data?.data.lineage ?? []).reduce((n, r) => n + Number(r.ICEBERG ?? 0), 0);
  const healthy = (gov.data?.data.lineage ?? []).reduce((n, r) => n + Number(r.HEALTHY ?? 0), 0);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-4xl font-semibold text-primary">How Member 360 works</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Eight steps take scattered member data to a governed product that people, agents and Salesforce use. Everything runs inside one Snowflake account; no data is copied out. Click a step to see the Snowflake objects behind it.
        </p>
        {gov.data ? (
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span><span className="font-semibold text-foreground tabular">{dts}</span> dynamic tables ({ice} Iceberg), {healthy}/{dts} healthy</span>
            <span><span className="font-semibold text-foreground tabular">{gov.data.data.policies.length}</span> masking and row access bindings</span>
            <span><span className="font-semibold text-foreground tabular">{str(gov.data.data.quality?.PASSING ?? '—')}/{str(gov.data.data.quality?.CHECKS ?? '—')}</span> quality checks passing</span>
          </p>
        ) : null}
      </div>

      <section aria-labelledby="flow-h" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="flow-h" className="font-display text-xl font-semibold">The data path</h2>
          <p className="text-xs text-muted-foreground">Dots show data moving through the layers{live ? ' (Live mode: faster feed)' : ''}. Click any box for its Snowflake objects.</p>
        </div>
        <ArchDiagram sel={sel} onSelect={setSel} live={live} />

        <div className="rounded-md border border-dashed p-3">
          <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><ShieldCheck className="h-3.5 w-3.5 text-success" />Built into every step, not bolted on</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
            {CROSS.map((c) => {
              const I = c.icon;
              return (
                <div key={c.title} className="rounded bg-card p-2">
                  <p className="flex items-center gap-1.5 text-xs font-semibold"><I className="h-3.5 w-3.5 text-primary" />{c.title}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{c.text}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section aria-labelledby="detail-h" className="grid gap-4 rounded-md border bg-card p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Step {layer.step}</p>
          <h2 id="detail-h" className="font-display text-2xl font-semibold" style={{ color: layer.color }}>{layer.title}</h2>
          <p className="mt-1 text-sm">{layer.plain}</p>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Why it matters</p>
          <p className="text-sm text-muted-foreground">{layer.why}</p>
        </div>
        <ul className="divide-y">
          {layer.objects.map((o) => (
            <li key={o.name} className="grid gap-1 py-2 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)]">
              <span className="font-mono text-xs font-semibold break-words">{o.name}</span>
              <span className="text-sm text-muted-foreground">{o.what}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="journey-h" className="space-y-3">
        <h2 id="journey-h" className="flex items-center gap-2 font-display text-xl font-semibold"><Workflow className="h-5 w-5 text-primary" />Follow one event: James Carter is discharged</h2>
        <ol className="relative space-y-0 border-l-2 pl-5">
          {JOURNEY.map((j, i) => (
            <li key={i} className="relative pb-4 last:pb-0">
              <span className="absolute -left-[1.72rem] top-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 bg-background text-[10px] font-semibold tabular">{i + 1}</span>
              <p className="text-sm"><span className="mr-2 inline-block min-w-[4.5rem] rounded bg-muted px-1.5 py-0.5 text-center text-[11px] font-semibold tabular">{j.at}</span><span className="mr-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{j.layer}</span>{j.text}</p>
            </li>
          ))}
        </ol>
        <p className="text-xs text-muted-foreground">Turn on <span className="font-semibold">Live</span> in the header to watch this happen: new events pulse on the Activate Data timeline within about a minute.</p>
      </section>

      <section aria-labelledby="who-h" className="space-y-3">
        <h2 id="who-h" className="font-display text-xl font-semibold">Who sees what</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-md border bg-card p-3 text-sm">
            <p className="font-semibold">Data panels and summaries</p>
            <p className="mt-1 text-muted-foreground">Run as the selected persona&apos;s Snowflake role (care manager, UM, quality, member services, steward, product owner). Masking and row access apply to every query.</p>
          </div>
          <div className="rounded-md border bg-card p-3 text-sm">
            <p className="font-semibold">Agents</p>
            <p className="mt-1 text-muted-foreground">Called through the Cortex Agents REST API, streamed with threads, as the signed-in user. The persona chooses which agent; the member on screen is passed as context.</p>
          </div>
          <div className="rounded-md border bg-card p-3 text-sm">
            <p className="flex items-center gap-1.5 font-semibold"><Cloud className="h-4 w-4" style={{ color: '#0176D3' }} />Salesforce</p>
            <p className="mt-1 text-muted-foreground">Only after a human approves. Uses the signed-in user&apos;s own Salesforce sign-in through the account&apos;s MCP connector; the record ID is written back to the action log.</p>
          </div>
        </div>
        <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><ArrowDown className="h-3 w-3" />Source: demo/sql/00–20 in hcls-payer-cdata-member-360; object names above are the deployed ones.</p>
      </section>
    </div>
  );
}
