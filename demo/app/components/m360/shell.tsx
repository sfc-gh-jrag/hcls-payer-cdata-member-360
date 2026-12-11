'use client';

import { ActivateView } from '@/components/m360/activate-view';
import { ArchitectureView } from '@/components/m360/architecture-view';
import { GovernView } from '@/components/m360/govern-view';
import { InsightsView } from '@/components/m360/insights-view';
import { JobsIndicator } from '@/components/m360/jobs-indicator';
import { LiveControl } from '@/components/m360/live-control';
import { useAppState } from '@/components/m360/shared';
import { ThemeToggle } from '@/components/theme-toggle';
import { LOGO_SRC } from '@/lib/constants';
import { PERSONAS, personaById } from '@/lib/personas';

const VIEWS = [
  { id: 'activate', label: 'Activate Data' },
  { id: 'insights', label: 'Enable Insights & Actions' },
  { id: 'govern', label: 'Govern & Transform' },
  { id: 'architecture', label: 'Architecture' },
] as const;

export function Shell() {
  const { persona, view, mode, set } = useAppState();
  const p = personaById(persona);

  return (
    <div className="mx-auto max-w-[90rem] px-4 pb-16 sm:px-6">
      {/* One row on desktop: brand | tabs | controls. Each group keeps its own width (no wrapping, no scroller). */}
      <header className="flex flex-col gap-3 border-b py-3 lg:flex-row lg:items-center lg:gap-4">
        <div className="flex shrink-0 items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={LOGO_SRC} alt="" width={32} height={32} className="h-8 w-8" />
          <div className="leading-tight">
            <p className="whitespace-nowrap font-display text-lg font-semibold leading-none">Member 360</p>
            <p className="whitespace-nowrap text-[11px] text-muted-foreground">Keystone Health Plan · synthetic</p>
          </div>
        </div>
        <nav aria-label="Views" className="flex shrink-0 gap-1 rounded-lg border bg-card p-1">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" aria-current={view === v.id ? 'page' : undefined} onClick={() => set({ view: v.id })}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors ${view === v.id ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'}`}>{v.label}</button>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-2 lg:ml-auto lg:flex-nowrap">
          <JobsIndicator />
          <LiveControl />
          <label htmlFor="persona" className="sr-only">Viewing as</label>
          <select id="persona" value={p.id} disabled={mode === 'caller'} onChange={(e) => set({ persona: e.target.value })}
            title="Viewing as"
            className="h-9 w-[13.5rem] shrink-0 rounded-md border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
            {PERSONAS.map((x) => <option key={x.id} value={x.id}>{x.label} · {x.person}</option>)}
          </select>
          <button type="button" onClick={() => set({ mode: mode === 'caller' ? null : 'caller' })} aria-pressed={mode === 'caller'}
            title="Signed-in user: queries run with caller's rights as you, under your own default role"
            className={`h-9 shrink-0 whitespace-nowrap rounded-md border px-2 text-xs ${mode === 'caller' ? 'border-primary bg-accent' : ''}`}>{mode === 'caller' ? 'Signed-in user' : 'Persona role'}</button>
          <ThemeToggle />
        </div>
      </header>
      <p className="py-2 text-xs text-muted-foreground">
        {mode === 'caller' ? "Signed-in user: every query runs with caller's rights under your own role." : <>Snowflake role <span className="font-semibold text-foreground">{p.role}</span> enforces what this persona sees: {p.sees}.</>}
      </p>
      <main className="pt-4">
        {view === 'insights' ? <InsightsView /> : view === 'govern' ? <GovernView /> : view === 'architecture' ? <ArchitectureView /> : <ActivateView />}
      </main>
    </div>
  );
}
