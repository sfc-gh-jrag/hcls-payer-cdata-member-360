'use client';

import { runningJobs, useJobs } from '@/components/m360/jobs';
import { useAppState } from '@/components/m360/shared';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';

/** Header chip: how many approvals, refinements and agent runs are still in flight, wherever you are in the app. */
export function JobsIndicator() {
  const store = useJobs((s) => s);
  const jobs = runningJobs(store);
  const { set } = useAppState();
  const [open, setOpen] = useState(false);
  if (!jobs.length) return null;
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-primary/40 bg-accent px-2.5 text-xs font-medium">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />{jobs.length} running
      </button>
      {open ? (
        <ul className="absolute right-0 z-30 mt-1 w-72 rounded-md border bg-popover p-1 text-xs shadow-lg">
          {jobs.map((j, i) => (
            <li key={i}>
              <button type="button" className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-accent"
                onClick={() => { set({ view: 'insights', member: j.memberId }); setOpen(false); }}>
                <Loader2 className="h-3 w-3 shrink-0 animate-spin" /><span className="truncate">{j.label}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
