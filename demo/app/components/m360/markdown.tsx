import { Fragment, type ReactNode } from 'react';

/**
 * Minimal markdown for agent answers: headings, bold/italic/code, bullet and numbered lists, tables, rules,
 * blockquotes and paragraphs. Builds React elements (never raw HTML), so agent text can't inject markup.
 */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**')) out.push(<strong key={`${key}-${i++}`}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('`')) out.push(<code key={`${key}-${i++}`} className="rounded bg-background px-1 font-mono text-[0.85em]">{t.slice(1, -1)}</code>);
    else out.push(<em key={`${key}-${i++}`}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const cells = (row: string) => row.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r/g, '').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let k = 0;
  while (i < lines.length) {
    const line = lines[i];
    const t = line.trim();
    if (!t) { i++; continue; }
    const key = `b${k++}`;
    const h = t.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const size = h[1].length <= 2 ? 'text-base' : 'text-sm';
      blocks.push(<p key={key} className={`mt-3 font-display font-semibold first:mt-0 ${size}`}>{inline(h[2], key)}</p>);
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { blocks.push(<hr key={key} className="my-3 border-border" />); i++; continue; }
    if (t.startsWith('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const head = cells(t);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) { rows.push(cells(lines[i])); i++; }
      blocks.push(
        <div key={key} className="my-2 overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead><tr>{head.map((c, j) => <th key={j} className="border-b px-2 py-1 text-left font-semibold">{inline(c, `${key}h${j}`)}</th>)}</tr></thead>
            <tbody>{rows.map((r, ri) => <tr key={ri} className="border-b border-border/60">{r.map((c, j) => <td key={j} className="px-2 py-1 align-top">{inline(c, `${key}r${ri}${j}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^[-*•]\s+/.test(t) || /^\d+[.)]\s+/.test(t)) {
      const ordered = /^\d+[.)]\s+/.test(t);
      const items: string[] = [];
      while (i < lines.length && (ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*•]\s+/).test(lines[i])) {
        items.push(lines[i].trim().replace(ordered ? /^\d+[.)]\s+/ : /^[-*•]\s+/, ''));
        i++;
      }
      const L = ordered ? 'ol' : 'ul';
      blocks.push(<L key={key} className={`my-1.5 space-y-0.5 pl-5 ${ordered ? 'list-decimal' : 'list-disc'}`}>{items.map((it, j) => <li key={j}>{inline(it, `${key}${j}`)}</li>)}</L>);
      continue;
    }
    if (t.startsWith('>')) {
      blocks.push(<p key={key} className="my-1.5 border-l-2 pl-3 text-muted-foreground">{inline(t.replace(/^>\s?/, ''), key)}</p>);
      i++;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|[-*•]\s|\d+[.)]\s|\||>|-{3,})/.test(lines[i].trim())) { para.push(lines[i].trim()); i++; }
    if (!para.length) { para.push(t); i++; }
    blocks.push(<p key={key} className="my-1.5">{para.map((p, j) => <Fragment key={j}>{j ? <br /> : null}{inline(p, `${key}${j}`)}</Fragment>)}</p>);
  }
  return <>{blocks}</>;
}
