'use client';

import type { ServedBy } from '@/components/m360/shared';

/** Trust marker on every panel: which Snowflake role and warehouse answered, and how fast. */
export function ServedTag({ servedBy }: { servedBy: ServedBy }) {
  const interactive = servedBy.warehouse === 'M360_INTERACTIVE_WH';
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground tabular"
      title={`Answered by role ${servedBy.role} on ${servedBy.warehouse} (${servedBy.mode === 'caller' ? "caller's rights" : 'persona role'})`}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: interactive ? 'var(--accent-blue)' : 'var(--muted-foreground)' }} />
      {servedBy.role.replace(/^[A-Z0-9]+_/, '').toLowerCase().replaceAll('_', ' ')} · {interactive ? 'interactive' : servedBy.warehouse.replace(/^[A-Z0-9]+_/, '').replace('_WH', '').toLowerCase()} · {servedBy.ms} ms
    </span>
  );
}
