'use client';

import { AskPanel } from '@/components/m360/ask-panel';
import { runAction, useJobs } from '@/components/m360/jobs';
import { MemberPicker, RISK_TONE, useBrief, type BriefAction } from '@/components/m360/member-common';
import { ServedTag } from '@/components/m360/served-tag';
import { api, str, useAppState, useMember, useServed, withScope, type Row } from '@/components/m360/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/lib/format';
import { actorLabel, personaById } from '@/lib/personas';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, Cloud, Loader2, Pencil, Target, X } from 'lucide-react';
import { useMemo, useState } from 'react';


const URGENCY: Record<string, { label: string; color: string }> = {
  NOW: { label: 'Now', color: 'var(--destructive)' },
  THIS_WEEK: { label: 'This week', color: 'var(--warning)' },
  ROUTINE: { label: 'Routine', color: 'var(--success)' },
};
const CAN_PROPOSE = new Set(['care', 'um']);


const SF_BLUE = '#0176D3';

/** Action channels and the Salesforce org URL (CORE.ACTION_CHANNEL + CORE.APP_SETTING); cached app-wide. */
function useChannels() {
  const { persona, mode } = useAppState();
  return useServed<{ channels: Row[]; sfOrgUrl?: string }>(['channels', persona, mode], withScope('/api/actions/channels', persona, mode), { staleTime: 10 * 60_000 });
}

/** Where an approved action goes: Salesforce (via the account's Salesforce MCP connector) or Snowflake only. */
function ChannelBadge({ a }: { a: Row }) {
  if (str(a.CHANNEL) === 'SALESFORCE_MCP') {
    return (
      <span title={`Approving creates a Salesforce ${str(a.SF_OBJECT)} through this account's Salesforce MCP connector`}
        className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold" style={{ color: SF_BLUE, borderColor: SF_BLUE }}>
        <Cloud className="h-3 w-3" />Salesforce MCP · {str(a.SF_OBJECT)}
      </span>
    );
  }
  return <span title="Approving records the decision in CORE.ACTION_LOG; no external system is called" className="rounded border px-1.5 py-0.5 text-[10px] text-muted-foreground">Snowflake only</span>;
}

/** After approval: the Salesforce record created, or why not (with retry). */
function SalesforceOutcome({ a, busy, onRetry }: { a: Row; busy: boolean; onRetry: () => void }) {
  const orgUrl = useChannels().data?.data.sfOrgUrl ?? '';
  if (str(a.CHANNEL) !== 'SALESFORCE_MCP' || str(a.STATUS) !== 'APPROVED') return null;
  const st = str(a.EXTERNAL_STATUS);
  if (st === 'SENT') {
    const id = str(a.EXTERNAL_ID);
    return (
      <p className="mt-2 flex items-center gap-1.5 text-xs font-medium" style={{ color: SF_BLUE }}>
        <Cloud className="h-3.5 w-3.5" />Salesforce {str(a.SF_OBJECT)}{' '}
        {orgUrl
          ? <a href={`${orgUrl}/${encodeURIComponent(id)}`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:no-underline">{id}</a>
          : <span>{id}</span>} created
      </p>
    );
  }
  const label = st === 'NOT_CONNECTED' ? 'Salesforce not connected for your user' : st === 'FAILED' ? 'Salesforce step failed' : 'Not sent to Salesforce yet';
  return (
    <div className="mt-2 rounded-md border border-dashed p-2 text-xs">
      <p className="font-medium text-warning">{label}</p>
      {a.EXTERNAL_NOTE ? <p className="text-muted-foreground">{str(a.EXTERNAL_NOTE)}</p> : null}
      {st === 'NOT_CONNECTED' ? <p className="text-muted-foreground">Connect Salesforce once in Snowflake CoWork (Connectors), then retry.</p> : null}
      <Button size="sm" variant="outline" className="mt-1.5" disabled={busy} onClick={onRetry}>
        {busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Cloud className="mr-1 h-3.5 w-3.5" />}Retry in Salesforce
      </Button>
    </div>
  );
}

/** One proposed action: approve, reject, or refine (manual edit, or the agent rewrites it from the reviewer's comment). */
function ActionCard({ a }: { a: Row }) {
  const { persona, mode, member } = useAppState();
  const p = personaById(persona);
  const qc = useQueryClient();
  const [open, setOpen] = useState<null | 'edit' | 'agent'>(null);
  const [details, setDetails] = useState(str(a.DETAILS));
  const [rationale, setRationale] = useState(str(a.RATIONALE));
  const [comment, setComment] = useState('');
  // The request runs in the app-wide jobs store: it keeps going (and keeps its result) when you switch
  // tabs or members, and other cards can be approved or refined at the same time.
  const actionId = str(a.ACTION_ID);
  const job = useJobs((st) => st.actions[actionId]);
  const running = job?.state === 'running';
  const msg = job && job.state !== 'running' ? job.message : null;
  const label = `${str(a.ACTION_TYPE).replaceAll('_', ' ').toLowerCase()} · ${str(a.MEMBER_ID)}`;
  const act = {
    isPending: running,
    mutate: (body: Record<string, unknown>) => {
      runAction(qc, { url: withScope('/api/actions', persona, mode), actionId, memberId: str(a.MEMBER_ID), label, body });
      setOpen(null);
      setComment('');
    },
  };
  const u = URGENCY[str(a.URGENCY)] ?? URGENCY.ROUTINE;
  const pending = str(a.STATUS) === 'PENDING_APPROVAL';
  const rev = Number(a.REVISION ?? 1);
  return (
    <li className={`flex flex-col rounded-md border bg-card p-3 ${pending ? '' : 'opacity-70'}`}>
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-white" style={{ background: u.color }}>{u.label}</span>
        <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{str(a.ACTION_TYPE).replaceAll('_', ' ').toLowerCase()}</span>
        <ChannelBadge a={a} />
        <span className="ml-auto text-[10px] text-muted-foreground">
          {pending ? 'Proposed · awaiting decision' : `${str(a.STATUS).toLowerCase()} by ${actorLabel(str(a.DECIDED_BY))}`}{rev > 1 ? ` · revision ${rev}` : ''}
        </span>
      </div>
      <p className="font-semibold leading-snug">{str(a.DETAILS)}</p>
      <p className="mt-1 text-sm text-muted-foreground">{str(a.RATIONALE)}</p>
      {a.EVIDENCE ? <p className="mt-1 text-[11px] text-muted-foreground">Evidence: {str(a.EVIDENCE)}</p> : null}
      {pending && open === 'edit' ? (
        <div className="mt-2 space-y-2">
          <label className="block text-xs font-medium" htmlFor={`d-${str(a.ACTION_ID)}`}>Action</label>
          <textarea id={`d-${str(a.ACTION_ID)}`} value={details} onChange={(e) => setDetails(e.target.value)} rows={2} className="w-full rounded-md border bg-background p-2 text-sm" />
          <label className="block text-xs font-medium" htmlFor={`r-${str(a.ACTION_ID)}`}>Rationale</label>
          <textarea id={`r-${str(a.ACTION_ID)}`} value={rationale} onChange={(e) => setRationale(e.target.value)} rows={3} className="w-full rounded-md border bg-background p-2 text-sm" />
          <div className="flex gap-2">
            <Button size="sm" disabled={act.isPending || !details.trim()} onClick={() => act.mutate({ refine: { via: 'manual', details, rationale } })}>Save edit</Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(null)}>Cancel</Button>
          </div>
        </div>
      ) : null}
      {pending && open === 'agent' ? (
        <div className="mt-2 space-y-2">
          <label className="block text-xs font-medium" htmlFor={`c-${str(a.ACTION_ID)}`}>What should {p.agent ? (p.agent.split('.').pop() ?? '').replaceAll('_', ' ').toLowerCase() : 'the agent'} change?</label>
          <textarea id={`c-${str(a.ACTION_ID)}`} value={comment} onChange={(e) => setComment(e.target.value)} rows={2}
            placeholder="e.g. She prefers Spanish and mornings; combine with the eye exam ride" className="w-full rounded-md border bg-background p-2 text-sm" />
          <div className="flex items-center gap-2">
            <Button size="sm" disabled={act.isPending || !comment.trim()} onClick={() => act.mutate({ refine: { via: 'agent', comment } })}>
              {act.isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Bot className="mr-1 h-3.5 w-3.5" />}Refine with agent
            </Button>
            <Button size="sm" variant="ghost" disabled={act.isPending} onClick={() => setOpen(null)}>Cancel</Button>
            
          </div>
        </div>
      ) : null}
      <SalesforceOutcome a={a} busy={act.isPending} onRetry={() => act.mutate({ retrySalesforce: true })} />
      {running ? <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground" role="status"><Loader2 className="h-3 w-3 animate-spin" />Working… you can switch tabs or start other actions; this keeps running.</p> : null}
      {msg ? <p className={`mt-2 text-xs ${job?.state === 'error' ? 'text-destructive' : 'text-muted-foreground'}`} role="status">{msg}</p> : null}
      {pending && !open ? (
        <div className="mt-auto flex flex-wrap gap-2 pt-3">
          <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ decision: 'approve' })}>{act.isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Check className="mr-1 h-3.5 w-3.5" />}{str(a.CHANNEL) === 'SALESFORCE_MCP' ? 'Approve & send' : 'Approve'}</Button>
          <div className="flex">
            <Button size="sm" variant="outline" className="rounded-r-none" disabled={act.isPending} onClick={() => setOpen('edit')}><Pencil className="mr-1 h-3.5 w-3.5" />Refine</Button>
            {p.agent ? (
              <Button size="sm" variant="outline" className="-ml-px rounded-l-none" disabled={act.isPending} onClick={() => setOpen('agent')} title="Ask the agent to refine it with your comments">
                <Bot className="h-3.5 w-3.5" /><span className="sr-only">Refine with agent</span>
              </Button>
            ) : null}
          </div>
          <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ decision: 'reject' })}><X className="mr-1 h-3.5 w-3.5" />Reject</Button>
        </div>
      ) : null}
    </li>
  );
}

/** Which action types reach Salesforce through MCP, read from CORE.ACTION_CHANNEL. */
function ChannelLegend() {
  const q = useChannels();
  const sf = (q.data?.data.channels ?? []).filter((r) => str(r.CHANNEL) === 'SALESFORCE_MCP');
  if (!sf.length) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
      <span className="inline-flex items-center gap-1 font-semibold" style={{ color: SF_BLUE }}><Cloud className="h-3 w-3" />Salesforce MCP connected:</span>
      {sf.map((r) => <span key={str(r.ACTION_TYPE)}>{str(r.ACTION_TYPE).replaceAll('_', ' ').toLowerCase()} → {str(r.SF_OBJECT)}</span>)}
      <span>· other types are recorded in Snowflake only</span>
    </p>
  );
}

/**
 * Next best actions for the selected role. For care and UM they arrive already proposed in CORE.ACTION_LOG
 * (from the role brief and from agents), so the reviewer approves, refines or rejects in place.
 * Other roles see the recommendations only.
 */
function NextBestActions() {
  const { persona, mode, member } = useAppState();
  const p = personaById(persona);
  const brief = useBrief();
  const proposer = CAN_PROPOSE.has(p.id);
  const actions = useServed<{ actions: Row[] }>(['member-actions', member, persona, mode, brief.dataUpdatedAt],
    withScope('/api/actions', persona, mode, { member }), { enabled: proposer && !brief.isPending });

  return (
    <section aria-labelledby="nba-h" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="nba-h" className="flex items-center gap-2 font-display text-xl font-semibold"><Target className="h-5 w-5 text-primary" /> Next best actions for the {p.label.toLowerCase()}</h2>
        {brief.data ? <ServedTag servedBy={brief.data.servedBy} /> : null}
      </div>
      <p className="text-xs text-muted-foreground">
        {proposer
          ? 'Proposed automatically from the governed member record and logged in CORE.ACTION_LOG. Nothing happens until you approve; every refinement is versioned.'
          : `${p.label} roles see recommendations; care and UM roles own proposing and approving actions.`}
      </p>
      {proposer ? <ChannelLegend /> : null}
      {brief.isPending || (proposer && actions.isPending) ? <div className="grid gap-3 md:grid-cols-2"><Skeleton className="h-36" /><Skeleton className="h-36" /></div>
        : brief.error ? <p className="text-sm text-muted-foreground">Actions unavailable: {brief.error.message}</p>
        : !brief.data.data.brief ? <p className="text-sm text-muted-foreground">This member is not visible to this role.</p>
        : proposer ? (
          actions.error ? <p className="text-sm text-muted-foreground">{actions.error.message}</p>
            : (actions.data?.data.actions.length ?? 0) === 0 ? <p className="text-sm text-muted-foreground">No actions for this member yet.</p>
            : <ol className="grid gap-3 md:grid-cols-2">{actions.data!.data.actions.map((a) => <ActionCard key={str(a.ACTION_ID)} a={a} />)}</ol>
        ) : (
          <ol className="grid gap-3 md:grid-cols-2">
            {brief.data.data.brief.actions.map((a: BriefAction, i: number) => {
              const u = URGENCY[a.urgency] ?? URGENCY.ROUTINE;
              return (
                <li key={`${a.title}-${i}`} className="rounded-md border bg-card p-3">
                  <div className="mb-1 flex items-center gap-2">
                    <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-white" style={{ background: u.color }}>{u.label}</span>
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{a.action_type.replaceAll('_', ' ').toLowerCase()}</span>
                  </div>
                  <p className="font-semibold leading-snug">{a.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{a.why}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">Evidence: {a.evidence}</p>
                </li>
              );
            })}
          </ol>
        )}
    </section>
  );
}

/** Enable Insights & Actions: evidence-backed signals, role next best actions, the role's agent, and human approval. */
export function InsightsView() {
  const { member, persona } = useAppState();
  const q = useMember();
  const card = q.data?.data.card;
  return (
    <div className="space-y-6">
      <MemberPicker />
      {q.isPending ? <Skeleton className="h-64 w-full" />
        : q.error ? <p role="alert" className="text-sm text-destructive">{q.error.message}</p>
        : !card ? <p className="rounded-md border bg-card p-4 text-sm text-muted-foreground">{member} is not visible to {personaById(persona).label.toLowerCase()}.</p>
        : (
          <>
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{str(card.MEMBER_ID)} · {str(card.LOB)} · <span className="font-display text-base normal-case tracking-normal text-primary">{str(card.FIRST_NAME)} {str(card.LAST_NAME)}</span></p>
            <NextBestActions />
            <AskPanel memberId={member} name={`${str(card.FIRST_NAME)} ${str(card.LAST_NAME)}`} lob={str(card.LOB)} />
          </>
        )}
    </div>
  );
}
