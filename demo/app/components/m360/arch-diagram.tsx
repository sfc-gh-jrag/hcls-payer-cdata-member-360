'use client';

import { useEffect, useState } from 'react';

/**
 * Animated architecture diagram, left to right:
 * sources -> [Snowflake account: Land -> Master identity -> AI-powered data engineering -> Data products (core feeds
 * derived) -> Context layer] -> consumers, with Horizon governance underneath. Iceberg paths are dashed
 * "read in place" links. Packets flow along every connector; Live mode speeds them up. Boxes are buttons
 * that select the matching layer (onSelect). Static under reduced motion.
 */

type Kind = 'source' | 'stage' | 'item' | 'consumer';
type NodeDef = {
  id: string; layer: string; x: number; y: number; w: number; h: number; title: string; sub: string[]; color: string;
  kind: Kind; badge?: string; dashed?: boolean; icon?: string;
};

const C = {
  src: 'var(--muted-foreground)', land: 'var(--m-stream)', id: 'var(--accent-blue)', core: 'var(--primary)',
  prod: 'var(--accent-blue)', ai: 'var(--m-ai)', ctx: 'var(--success)', use: 'var(--warning)', sf: '#0176D3', ice: '#29B5E8',
};

const ROW = (i: number) => 112 + i * 56;

const SOURCES: NodeDef[] = [
  { id: 's1', layer: 'sources', x: 20, y: ROW(0), w: 168, h: 48, title: 'Eligibility & claims', sub: ['5,004 members · versions'], color: C.src, kind: 'source' },
  { id: 's2', layer: 'sources', x: 20, y: ROW(1), w: 168, h: 48, title: 'Pharmacy & labs', sub: ['fills · PBM files · LOINC'], color: C.src, kind: 'source' },
  { id: 's3', layer: 'sources', x: 20, y: ROW(2), w: 168, h: 48, title: 'Hospital ADT stream', sub: ['admit · discharge · ED'], color: C.src, kind: 'source' },
  { id: 's4', layer: 'sources', x: 20, y: ROW(3), w: 168, h: 48, title: 'Calls · faxes · video', sub: ['MP3 · PDF · MP4 on stages'], color: C.src, kind: 'source' },
  { id: 's5', layer: 'sources', x: 20, y: ROW(4), w: 168, h: 48, title: 'CRM & member portal', sub: ['extra identity records'], color: C.src, kind: 'source' },
  { id: 's6', icon: 'iceberg', layer: 'ingest', x: 20, y: ROW(5), w: 168, h: 48, title: 'Lakehouse (Iceberg)', sub: ['S3 / ADLS · open format'], color: C.ice, kind: 'source', badge: 'ICEBERG', dashed: true },
];

const TOP = 140;
const H = 290;

const LAND: NodeDef = { id: 'land', icon: 'stream', layer: 'ingest', x: 244, y: TOP + 50, w: 104, h: 190, title: 'Land', sub: ['LANDING.* · stream', 'COPY INTO', 'file stages', 'Iceberg: read', 'in place'], color: C.land, kind: 'stage', badge: 'ZERO COPY' };
const IDENTITY: NodeDef = { id: 'identity', icon: 'users_composed', layer: 'identity', x: 360, y: TOP + 50, w: 104, h: 190, title: 'Master identity', sub: ['Jaro-Winkler', 'block + score', 'steward queue', 'golden ID'], color: C.id, kind: 'stage' };
// AI functions that turn calls, faxes and video into rows, before the data products
const AIENG: NodeDef = { id: 'aieng', icon: 'snowflake_cortex', layer: 'aieng', x: 476, y: TOP + 30, w: 128, h: 230, title: 'AI-powered\ndata engineering', sub: ['AI_TRANSCRIBE', 'audio + video to text', 'AI_PARSE_DOCUMENT', 'AI_EXTRACT', 'AI_COMPLETE', 'AI_MULTI_EMBED', 'video clips (Marengo)'], color: C.ai, kind: 'stage' };

// Data products block: core on top, derived under it
const PB = { x: 618, y: TOP, w: 172, h: H };
const CORE: NodeDef = { id: 'pcore', icon: 'iceberg_tables', layer: 'core', x: PB.x + 10, y: PB.y + 32, w: PB.w - 20, h: 82, title: 'Core', sub: ['SV_MEMBER_360_CORE', '13 Iceberg dynamic tables', 'bitemporal · SCD2', 'contract · 12 DQ checks'], color: C.core, kind: 'item', badge: 'ICEBERG' };
const DERIVED: NodeDef[] = [
  { id: 'pcm', layer: 'products', x: PB.x + 30, y: PB.y + 146, w: PB.w - 40, h: 40, title: 'Care management', sub: ['SV_CARE_MANAGEMENT'], color: C.prod, kind: 'item' },
  { id: 'pum', layer: 'products', x: PB.x + 30, y: PB.y + 192, w: PB.w - 40, h: 40, title: 'Utilization mgmt', sub: ['SV_UTILIZATION_MGMT'], color: C.prod, kind: 'item' },
  { id: 'pq', layer: 'products', x: PB.x + 30, y: PB.y + 238, w: PB.w - 40, h: 40, title: 'Stars / quality', sub: ['SV_STARS_QUALITY'], color: C.prod, kind: 'item' },
];

// Context layer: what agents and apps reason over (semantics, search, ontology)
const CTX: NodeDef = { id: 'ctx', icon: 'view', layer: 'context', x: 806, y: TOP + 30, w: 150, h: 230, title: 'Context layer', sub: ['Semantic views', 'core + 3 divisions', 'Cortex Search', 'evidence · policies', 'Business ontology', 'Cortex Sense', 'member timeline'], color: C.ctx, kind: 'stage' };

const CONSUMERS: NodeDef[] = [
  { id: 'c0', icon: 'iceberg', layer: 'core', x: 1012, y: ROW(0), w: 168, h: 48, title: 'Other engines', sub: ['Spark · Trino via Horizon'], color: C.ice, kind: 'consumer', badge: 'ICEBERG', dashed: true },
  { id: 'c1', icon: 'snowflake_native_app', layer: 'consume', x: 1012, y: ROW(1), w: 168, h: 48, title: 'Member 360 app', sub: ['App Runtime · Next.js'], color: C.use, kind: 'consumer' },
  { id: 'c2', icon: 'snowflake_cortex', layer: 'consume', x: 1012, y: ROW(2), w: 168, h: 48, title: 'Cortex Agents', sub: ['care · UM · Stars · steward'], color: C.use, kind: 'consumer' },
  { id: 'c4', icon: '3rd_party_apps', layer: 'consume', x: 1012, y: ROW(3) + 28, w: 168, h: 48, title: 'Salesforce via MCP', sub: ['approved Tasks / Cases'], color: C.sf, kind: 'consumer' },
  { id: 'c5', icon: 'snowflake_marketplace', layer: 'consume', x: 1012, y: ROW(4) + 28, w: 168, h: 48, title: 'Internal Marketplace', sub: ['data product + contract'], color: C.use, kind: 'consumer' },
];

const GOV = ['Tag-based masking', 'Part 2 row access', 'LOB row access', 'Contract + DMFs', 'AI Guardrails', 'Lineage · freshness'];

type P = { x: number; y: number };
const R = (n: NodeDef, dy = n.h / 2): P => ({ x: n.x + n.w, y: n.y + dy });
const L = (n: NodeDef, dy = n.h / 2): P => ({ x: n.x, y: n.y + dy });
const horiz = (a: P, b: P) => { const dx = (b.x - a.x) * 0.5; return `M${a.x},${a.y} C${a.x + dx},${a.y} ${b.x - dx},${b.y} ${b.x},${b.y}`; };

interface Edge { id: string; d: string; color: string; dashed?: boolean; slow?: boolean }

function buildEdges(): Edge[] {
  const e: Edge[] = [];
  SOURCES.slice(0, 5).forEach((s, i) => e.push({ id: `e-s${i}`, d: horiz(R(s), L(LAND, 20 + i * 28)), color: C.land }));
  e.push({ id: 'e-ice-in', d: horiz(R(SOURCES[5]), L(LAND, 172)), color: C.ice, dashed: true, slow: true });
  e.push({ id: 'e-p0', d: horiz(R(LAND), L(IDENTITY)), color: C.id });
  e.push({ id: 'e-p1', d: horiz(R(IDENTITY), L(AIENG)), color: C.ai });
  e.push({ id: 'e-p2', d: horiz(R(AIENG, 70), L(CORE, 40)), color: C.core });
  // Core feeds each derived product
  DERIVED.forEach((d, i) => e.push({ id: `e-d${i}`, d: `M${CORE.x + 18},${CORE.y + CORE.h} L${CORE.x + 18},${d.y + d.h / 2} L${d.x},${d.y + d.h / 2}`, color: C.prod }));
  // Core and derived both feed the context layer
  e.push({ id: 'e-a0', d: horiz(R(CORE, 40), L(CTX, 54)), color: C.ctx });
  DERIVED.forEach((d, i) => e.push({ id: `e-a${i + 1}`, d: horiz(R(d), L(CTX, 120 + i * 28)), color: C.ctx }));
  [CONSUMERS[1], CONSUMERS[2], CONSUMERS[4]].forEach((c, i) => e.push({ id: `e-c${i}`, d: horiz(R(CTX, 60 + i * 55), L(c)), color: C.use }));
  // Other engines read the same Iceberg files in place
  const eng = CONSUMERS[0];
  e.push({ id: 'e-ice-out', d: `M${CORE.x + CORE.w / 2},${CORE.y} C${CORE.x + CORE.w / 2},${PB.y - 46} ${eng.x - 160},${eng.y + 24} ${eng.x},${eng.y + 24}`, color: C.ice, dashed: true, slow: true });
  // Agents act in Salesforce only after a human approves
  const ag = CONSUMERS[2];
  const sf = CONSUMERS[3];
  e.push({ id: 'e-sf', d: `M${ag.x + ag.w - 18},${ag.y + ag.h} C${ag.x + ag.w + 20},${ag.y + ag.h + 56} ${sf.x + sf.w + 20},${sf.y - 56} ${sf.x + sf.w - 18},${sf.y}`, color: C.sf, dashed: true });
  return e;
}
const EDGES = buildEdges();

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(m.matches);
    const on = () => setReduced(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return reduced;
}

function Badge({ x, y, text, color }: { x: number; y: number; text: string; color: string }) {
  const w = text.length * 6 + 12;
  return (
    <g>
      <rect x={x - w} y={y} width={w} height={14} rx={7} style={{ fill: color }} />
      <text x={x - w / 2} y={y + 10} textAnchor="middle" style={{ fill: 'white', fontSize: 8.5, fontWeight: 700, letterSpacing: 0.6 }}>{text}</text>
    </g>
  );
}

function Box({ n, active, onSelect }: { n: NodeDef; active: boolean; onSelect: (layer: string) => void }) {
  const stage = n.kind === 'stage';
  const centered = stage || n.kind === 'item';
  const iconLeft = !!n.icon && !centered;
  const tx = n.x + (centered ? n.w / 2 : iconLeft ? 36 : 14);
  const anchor = centered ? 'middle' : 'start';
  const small = n.kind === 'item' && n.h < 46;
  const titleLines = n.title.split('\n');
  const extra = (titleLines.length - 1) * 16;
  const titleY = n.y + (stage ? 50 : n.kind === 'item' ? (small ? 17 : 20) : 20);
  const subY = (i: number) => extra + n.y + (stage ? 70 + i * 18 : n.kind === 'item' ? (small ? 31 : 37) + i * 13 : 35 + i * 14);
  return (
    <g role="button" tabIndex={0} aria-pressed={active} aria-label={`${n.title}: ${n.sub.join(', ')}`} className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-[3]"
      onClick={() => onSelect(n.layer)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(n.layer); } }}>
      <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={stage ? 10 : 8} style={{ fill: 'var(--card)', stroke: n.color }} strokeWidth={active ? 3 : 1.4}
        strokeDasharray={n.dashed ? '5 3' : undefined} className="transition-[stroke-width]" />
      {stage ? <rect x={n.x} y={n.y} width={n.w} height={6} rx={3} style={{ fill: n.color }} /> : <rect x={n.x} y={n.y + 6} width={4} height={n.h - 12} rx={2} style={{ fill: n.color }} />}
      <text x={tx} y={titleY} textAnchor={anchor} className="font-display" style={{ fill: 'var(--foreground)', fontSize: stage ? 14 : 12, fontWeight: 600 }}>
        {titleLines.map((t, i) => <tspan key={t} x={tx} dy={i ? 16 : 0}>{t}</tspan>)}
      </text>
      {n.sub.map((s, i) => (
        <text key={`${s}-${i}`} x={tx} y={subY(i)} textAnchor={anchor} style={{ fill: 'var(--muted-foreground)', fontSize: stage ? 10.5 : 10 }}>{s}</text>
      ))}
      {/* Official Snowflake product icons (public/icons, from the Snowflake brand icon set) */}
      {n.icon && stage ? <image href={`/icons/${n.icon}.png`} x={n.x + n.w / 2 - 12} y={n.y + 12} width={24} height={24} aria-hidden /> : null}
      {n.icon && iconLeft ? <image href={`/icons/${n.icon}.png`} x={n.x + 12} y={n.y + n.h / 2 - 10} width={20} height={20} aria-hidden /> : null}
      {n.icon && n.kind === 'item' ? <image href={`/icons/${n.icon}.png`} x={n.x + 8} y={n.y + 8} width={16} height={16} aria-hidden /> : null}
      {n.badge ? <Badge x={n.x + n.w - 6} y={stage ? n.y + n.h - 22 : n.y - 7} text={n.badge} color={C.ice} /> : null}
      {active ? <circle cx={n.x + n.w - 10} cy={n.y + 14} r={4} style={{ fill: n.color }}><animate attributeName="r" values="3;6;3" dur="1.6s" repeatCount="indefinite" /></circle> : null}
    </g>
  );
}

export function ArchDiagram({ sel, onSelect, live }: { sel: string; onSelect: (layer: string) => void; live: boolean }) {
  const reduced = usePrefersReducedMotion();
  const speed = live ? 0.45 : 1;
  return (
    <div className="overflow-x-auto rounded-md border bg-card p-2">
      <svg viewBox="0 0 1200 600" className="min-w-[860px] w-full" role="img" aria-label="Member 360 architecture: sources and lakehouse Iceberg tables land in a Snowflake account and are matched into one member identity; AI-powered data engineering (AI_TRANSCRIBE, AI_PARSE_DOCUMENT, AI_EXTRACT, AI_COMPLETE, AI_MULTI_EMBED) turns calls, faxes and video into rows; a core data product feeds three derived division products; both feed a context layer of semantic views, Cortex Search and the business ontology; Horizon governs every layer; other engines, the app, agents, Salesforce and the Marketplace consume it.">
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" style={{ fill: 'var(--muted-foreground)' }} />
          </marker>
          <linearGradient id="acct" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#29B5E8" stopOpacity="0.10" />
            <stop offset="1" stopColor="#29B5E8" stopOpacity="0.03" />
          </linearGradient>
        </defs>

        <text x={104} y={96} textAnchor="middle" style={{ fill: 'var(--muted-foreground)', fontSize: 11, fontWeight: 600, letterSpacing: 1.2 }}>SOURCES</text>
        <text x={1096} y={96} textAnchor="middle" style={{ fill: 'var(--muted-foreground)', fontSize: 11, fontWeight: 600, letterSpacing: 1.2 }}>CONSUMERS</text>

        {/* Snowflake account boundary */}
        <rect x={226} y={22} width={768} height={566} rx={16} style={{ fill: 'url(#acct)', stroke: '#29B5E8' }} strokeWidth={1.5} strokeDasharray="6 5" />
        <g transform="translate(244,38)">
          {/* Official Snowflake logo (public/brand/snowflake.png); never redraw it */}
          <image href="/brand/snowflake.png" x={-1} y={-1} width={21} height={19} aria-label="Snowflake" />
          <text x={26} y={13} style={{ fill: 'var(--foreground)', fontSize: 13, fontWeight: 600 }}>Snowflake account · MEMBER_360</text>
          <text x={26} y={30} style={{ fill: 'var(--muted-foreground)', fontSize: 10.5 }}>one copy of the data · Iceberg files are read in place, never exported</text>
        </g>
        <text x={302} y={TOP + 36} textAnchor="middle" style={{ fill: 'var(--muted-foreground)', fontSize: 10, letterSpacing: 1 }}>DYNAMIC TABLES · 1-MINUTE LAG</text>

        {/* Data products block */}
        <rect x={PB.x} y={PB.y} width={PB.w} height={PB.h} rx={12} style={{ fill: 'var(--background)', stroke: C.prod }} strokeWidth={1.4} />
        <rect x={PB.x} y={PB.y} width={PB.w} height={6} rx={3} style={{ fill: C.prod }} />
        <text x={PB.x + PB.w / 2} y={PB.y + 23} textAnchor="middle" className="font-display" style={{ fill: 'var(--foreground)', fontSize: 14, fontWeight: 600 }}>Data products</text>
        <text x={PB.x + PB.w / 2 + 10} y={PB.y + 136} textAnchor="middle" style={{ fill: 'var(--muted-foreground)', fontSize: 9.5, fontWeight: 600, letterSpacing: 0.8 }}>DERIVED · built on core</text>

        {/* Connectors */}
        {EDGES.map((e) => (
          <path key={e.id} id={e.id} d={e.d} fill="none" style={{ stroke: e.color }} strokeOpacity={e.dashed ? 0.8 : 0.45} strokeWidth={e.dashed ? 1.8 : 1.6}
            strokeDasharray={e.dashed ? '5 4' : undefined} markerEnd="url(#arrow)" />
        ))}

        {/* Flowing data packets; Iceberg links show a hollow "reference" packet rather than copied data */}
        {!reduced ? EDGES.map((e, i) => (
          [0, 1].map((k) => (
            <circle key={`${e.id}-${k}`} r={3.4} style={e.slow ? { fill: 'var(--card)', stroke: e.color } : { fill: e.color }} strokeWidth={1.6} opacity={0.95}>
              <animateMotion dur={`${((e.id.startsWith('e-p') ? 2.2 : e.slow ? 4.2 : 3) + (i % 3) * 0.4) * speed}s`} begin={`${(i * 0.37 + k * 1.5) % 3}s`} repeatCount="indefinite" rotate="auto">
                <mpath href={`#${e.id}`} />
              </animateMotion>
            </circle>
          ))
        )) : null}

        <text x={104} y={ROW(5) + 64} textAnchor="middle" style={{ fill: C.ice, fontSize: 9.5, fontWeight: 600 }}>catalog-linked · no COPY</text>
        <text x={840} y={104} textAnchor="middle" style={{ fill: C.ice, fontSize: 9.5, fontWeight: 600 }}>same Iceberg files, read in place</text>

        {/* Boxes */}
        {[...SOURCES, LAND, IDENTITY, AIENG, CORE, ...DERIVED, CTX, ...CONSUMERS].map((n) => <Box key={n.id} n={n} active={n.layer === sel} onSelect={onSelect} />)}

        {/* Approval gate on the agent -> Salesforce path */}
        <g transform={`translate(1168,${ROW(3) - 2})`}>
          <rect x={-46} y={-10} width={58} height={20} rx={10} style={{ fill: 'var(--card)', stroke: C.sf }} />
          <text x={-17} y={4} textAnchor="middle" style={{ fill: C.sf, fontSize: 9.5, fontWeight: 600 }}>approve</text>
        </g>

        {/* Governance band (Horizon) */}
        <g>
          <rect x={244} y={448} width={730} height={70} rx={12} style={{ fill: 'var(--background)', stroke: 'var(--success)' }} strokeWidth={1.2} />
          <image href="/icons/snowflake_horizon.png" x={258} y={455} width={18} height={18} aria-hidden />
          <text x={282} y={468} style={{ fill: 'var(--foreground)', fontSize: 12.5, fontWeight: 600 }}>Horizon governance · applied in every layer, every product, every engine</text>
          {GOV.map((g, i) => {
            const x = 260 + i * 118;
            return (
              <g key={g}>
                <rect x={x} y={480} width={112} height={26} rx={13} style={{ fill: 'var(--card)', stroke: 'var(--border)' }} />
                <circle cx={x + 11} cy={493} r={3.5} style={{ fill: 'var(--success)' }} />
                <text x={x + 20} y={496} style={{ fill: 'var(--foreground)', fontSize: 9 }}>{g}</text>
              </g>
            );
          })}
        </g>

        {/* Live feed + security strip */}
        <g transform="translate(244,526)">
          <rect width={357} height={52} rx={10} style={{ fill: 'var(--card)', stroke: C.land }} strokeWidth={1.2} />
          <circle cx={18} cy={19} r={5} style={{ fill: C.land }}>{!reduced ? <animate attributeName="opacity" values="1;0.25;1" dur={`${1.4 * speed}s`} repeatCount="indefinite" /> : null}</circle>
          <text x={32} y={23} style={{ fill: 'var(--foreground)', fontSize: 12, fontWeight: 600 }}>{live ? 'Live mode ON · events every 20 s' : 'Live mode · ADMIN.LIVE_TICK'}</text>
          <text x={32} y={40} style={{ fill: 'var(--muted-foreground)', fontSize: 10.5 }}>new ADT, labs, fills and notes land and reach the app in ~1 min</text>
        </g>
        <g transform="translate(617,526)">
          <rect width={357} height={52} rx={10} style={{ fill: 'var(--card)', stroke: C.ai }} strokeWidth={1.2} />
          <text x={16} y={23} style={{ fill: 'var(--foreground)', fontSize: 12, fontWeight: 600 }}>Who runs as whom</text>
          <text x={16} y={40} style={{ fill: 'var(--muted-foreground)', fontSize: 10.5 }}>panels: persona role · agents: you (REST) · Salesforce: your OAuth</text>
        </g>
      </svg>
    </div>
  );
}
