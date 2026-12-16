// Why an item is the way it is (@decided): its own why (D0), each answered question with who answered it, when and the
// person's words, its decision log, what it replaces or was replaced by, and what it leaves for later. One call for
// "why did we choose X?", read from the item, never from a separate file. Read-only.
import { blocks } from './read.mjs';
import { questionsOf, decidedReport } from './decisions.mjs';

const flat = (t) => t.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** { item, title, stage, built, why, decided: [{ n, level, text, answer, by, day, inChat, said, flags }],
 *  open: [{ n, level, text, decideBy, proposal }], log: [lines], supersedes, supersededBy, retired, later, caveats }. */
export function why(model, it, { read, git = true } = {}) {
  const bs = blocks(model, it, read);
  const d0 = bs.find((b) => b.level === 'D0' && b.kind === 'para');
  const log = [];
  let inLog = false;
  for (const b of bs) {
    if (b.kind === 'heading' || b.kind === 'title') { inLog = /decision log|^history$/i.test(b.text[0].replace(/`[^`]*`/g, '').trim()); continue; }
    if (inLog && (b.kind === 'list' || b.kind === 'para')) log.push(...(b.kind === 'list' ? b.text.map((l) => flat(l.replace(/^\s*([-*+]|\d+\.)\s+/, ''))) : [flat(b.text.join(' '))]));
  }
  // who answered, from the decided: line, and from git only when that line doesn't say (the flags need blame)
  const report = git ? new Map(decidedReport(model, [it]).map((q) => [q.n, q])) : new Map();
  const qs = questionsOf(model, it);
  const decided = qs.filter((q) => q.checked).map((q) => {
    const d = q.decided, r = report.get(q.n);
    const [answer, said] = (d?.text || '').split(/;\s*said:\s*/);
    return { n: q.n, level: q.level, text: q.text, answer: d ? answer.trim() : it.checklist[q.n - 1]?.answer?.replace(/^(proposed|decided):\s*/i, '') || null, by: d?.by || r?.by || null, day: d?.day || null,
      inChat: d?.note === 'in chat', said: said?.trim() || null, flags: r?.flags || [] };
  });
  const open = qs.filter((q) => !q.checked).map((q) => ({ n: q.n, level: q.level, text: q.text, decideBy: q.decideBy, proposal: q.proposal }));
  return { format: 'anaxi/1', item: it.id || it.title, title: it.title, file: it.file, stage: it.stage || null, built: it.built || null,
    builtChecked: it.builtChecked || null, why: d0 ? cut(flat(d0.text.join(' ').replace(/^\*\*[^*]+\.\*\*\s*/, '')), 600) : null,
    decided, open, log, supersedes: it.supersedes || [], supersededBy: it.supersededBy?.id || null, retired: it.retired ? [it.retired.date, it.retired.reason].filter(Boolean).join(': ') : null,
    later: (it.later || []).map((l) => l.text), caveats: it.caveats || null };
}

/** The text form: what a person or an agent reads to answer "why is it like this?". */
export function whyText(w) {
  const out = [`${w.item} — ${w.title}${w.stage ? ` · ${w.stage}${w.built === 'yes' && w.builtChecked ? ` ${w.builtChecked}` : ''}` : ''} · ${w.file}`];
  if (w.why) out.push('', `Why: ${w.why}`);
  if (w.decided.length) {
    out.push('', `Decided (${w.decided.length}):`);
    for (const q of w.decided) {
      out.push(`  #${q.n}${q.level ? ` ${q.level}` : ''} ${q.text}`);
      out.push(`     → ${q.answer || '(ticked, no answer written)'}`);
      out.push(`     ${q.by ? `by ${q.by}` : 'by ?'}${q.day ? ` ${q.day}` : ''}${q.inChat ? ' (in chat)' : ''}${q.flags.length ? ` · ${q.flags.join(', ')}` : ''}`);
      if (q.said) out.push(`     said: ${q.said}`);
    }
  }
  if (w.log.length) out.push('', 'Decision log:', ...w.log.map((l) => `  - ${l}`));
  if (w.supersedes.length || w.supersededBy || w.retired) out.push('', [w.supersedes.length && `Replaces ${w.supersedes.join(', ')}.`, w.supersededBy && `Replaced by ${w.supersededBy}.`, w.retired && `Retired: ${w.retired}.`].filter(Boolean).join(' '));
  if (w.later.length) out.push('', 'Left for later:', ...w.later.map((l) => `  - ${l}`));
  if (w.caveats) out.push('', `Caveats: ${w.caveats}`);
  if (w.open.length) out.push('', `Still open (${w.open.length}):`, ...w.open.map((q) => `  #${q.n}${q.level ? ` ${q.level}` : ''} ${q.text}${q.decideBy === 'person' ? ' (a person decides)' : ''}${q.proposal ? `\n     → proposed: ${q.proposal}` : ''}`));
  if (!w.why && !w.decided.length && !w.log.length && !w.supersedes.length && !w.later.length) out.push('', 'Nothing recorded on why: no D0, no answered questions, no decision log.');
  return out.join('\n');
}
