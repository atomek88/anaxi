// The tour (@onboard): one reading path through the project for someone new to it, a person or an agent, worked out
// from the model on each call. What it is, how to read the marks, the parts in reading order, how they work together,
// where the code is, how to run it, and what not to rely on yet. Nothing in it is written by hand.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { roleOf, developSection } from './engine.mjs';
import { outline, walks as allWalks } from './read.mjs';
import { coverage } from './coverage.mjs';
import { openDecisions } from './decisions.mjs';
import { CODE } from './roots.mjs';
import { otherSummary } from './others.mjs';
import { cost, costLine } from './cost.mjs';
import { statusLine as overseerLine } from './oversee-setup.mjs';

const STATE = { built: 'built', drifting: 'drifting', building: 'building', ready: 'ready', parked: 'parked', idea: 'designing', designing: 'designing' };
const plain = (t) => t.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*_]/g, '').replace(/\s+/g, ' ').trim();
const cut = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const repoTop = (cwd) => { try { return execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };

/** The first paragraph of a README: not a heading, a badge, an image or an HTML line. */
function firstParagraph(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  text = text.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/<!--[\s\S]*?-->/g, '');
  for (const p of text.split(/\n\s*\n/)) {
    const t = p.trim();
    if (!t || /^(#|!\[|\[!\[|<|```|\||>\s*\[!)/.test(t)) continue;
    return plain(t.split('\n').filter((l) => !/^\s*(#|!\[)/.test(l)).join(' '));
  }
  return null;
}

/** An item's one line: the first sentence of its D1, else its D0, as `anaxi outline` cuts it. */
function lineOf(model, it, read) {
  let entries;
  try { entries = outline(model, it, { read }); } catch { return ''; }
  const at = (l) => entries.find((e) => e.level === l && e.first);
  return (at('D1') || at('D0') || entries.find((e) => e.first) || {}).first || '';
}

/** Reading order: the longest `uses:` chain below an item, among the items shown; a cycle is cut where it's met. */
function ranks(items) {
  const shown = new Set(items), rank = new Map(), busy = new Set();
  const of = (it) => {
    if (rank.has(it)) return rank.get(it);
    if (busy.has(it)) return 0;
    busy.add(it);
    const below = it.uses.map((u) => u.item).filter((x) => x && shown.has(x) && x !== it);
    const r = below.length ? 1 + Math.max(...below.map(of)) : 0;
    busy.delete(it); rank.set(it, r);
    return r;
  };
  items.forEach(of);
  return rank;
}

/** A path relative to the design folder, shown relative to the repository. */
const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } }; // git says /private/var where the folder is /var
const shown = (cfg, top, p) => (top ? path.relative(top, path.resolve(real(cfg.root), p)) : p).split(path.sep).join('/');
const folderOf = (p) => { const parts = p.replace(/\/$/, '').split('/'); return /\.[a-z0-9]+$/i.test(parts.at(-1)) && !parts.at(-1).includes('*') ? parts.slice(0, -1).join('/') || '.' : parts.filter((x) => !x.includes('*')).join('/'); };

export function tour(model, { area = null, read, withCost = false } = {}) {
  const { cfg } = model, top = repoTop(cfg.root);
  const current = model.items.filter((it) => !it.parent && it.lifecycle === 'current');
  const topics = [...new Set(current.map((it) => it.about[0] || 'other'))];
  if (area && !current.some((it) => (it.about || []).includes(area) || (!it.about.length && area === 'other'))) {
    throw Object.assign(new Error(`no item is about "${area}". Topics: ${topics.sort().join(', ')}`), { code: 2 });
  }
  const items = area ? current.filter((it) => it.about.includes(area) || (!it.about.length && area === 'other')) : current;
  const state = (it) => STATE[it.stage] || 'designing';

  // 1. the project, in its own words
  const readmes = [path.join(cfg.root, 'README.md'), top && path.join(top, 'README.md')].filter(Boolean);
  let about = null, from = null;
  for (const f of readmes) { about = firstParagraph(f); if (about) { from = (top ? path.relative(real(top), real(f)) : path.basename(f)).split(path.sep).join('/'); break; } }
  const counts = { items: current.length, built: 0, building: 0, ready: 0, designing: 0, parked: 0, drifting: 0 };
  for (const it of current) counts[state(it)]++;
  const project = { name: path.basename(top || path.dirname(cfg.root)), about: about && cut(about, 600), from, stage: cfg.stage || null, counts };

  // 3. the parts, in reading order
  const rank = ranks(items);
  const groups = new Map();
  for (const it of items) {
    const shared = roleOf(cfg, it) !== 'feature', topic = shared ? 'shared' : it.about[0] || 'other';
    if (!groups.has(topic)) groups.set(topic, { topic, shared, items: [] });
    groups.get(topic).items.push({ id: it.id || it.title, title: it.title, line: lineOf(model, it, read), state: state(it), file: it.file, rank: rank.get(it), it });
  }
  const order = [...groups.values()];
  for (const g of order) g.items.sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title));
  order.sort((a, b) => (b.shared - a.shared) || Math.min(...a.items.map((x) => x.rank)) - Math.min(...b.items.map((x) => x.rank))
    || b.items.length - a.items.length || a.topic.localeCompare(b.topic));

  // 4. how it works together
  const ids = new Set(items.map((it) => it.id));
  const walks = allWalks(model).map((w) => ({ title: w.title, file: w.file, line: w.line, steps: w.steps.length, items: [...new Set(w.steps.flatMap((s) => s.items))] }))
    .filter((w) => !area || w.items.some((id) => ids.has(id)));

  // 5. where the code is
  let c = null;
  try { c = coverage(model); } catch {}
  const roots = c && !c.suggested ? c.roots.map((r) => shown(cfg, top, r)) : [];
  let outside = [];
  if (top && roots.length) {
    try {
      const files = execFileSync('git', ['ls-files'], { cwd: top, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }).split('\n').filter(Boolean);
      const design = shown(cfg, top, '.');
      const dirs = new Set(files.filter((f) => f.includes('/') && CODE.has(path.posix.extname(f).slice(1).toLowerCase())).map((f) => f.split('/')[0]));
      outside = [...dirs].filter((d) => !roots.some((r) => r === '.' || r === d || r.startsWith(`${d}/`) || d.startsWith(`${r}/`)) && !design.startsWith(d)).sort();
    } catch {}
  }
  const code = {
    roots, files: roots.length ? c.total : 0, covered: roots.length ? c.covered : 0,
    uncovered: roots.length ? c.folders.map((f) => shown(cfg, top, f.folder)) : [],
    outside,
    byGroup: Object.fromEntries(order.map((g) => [g.topic, [...new Set(g.items.flatMap((x) => (x.it.codePaths || []).map((p) => folderOf(shown(cfg, top, p)))))].sort()])),
  };

  // 6. how to run it: a shared item's Develop (Run, Test, Setup, Getting started) section
  let develop = null;
  for (const it of current.filter((x) => roleOf(cfg, x) !== 'feature')) {
    let text; try { text = read ? read(it.file) : fs.readFileSync(path.join(cfg.root, it.file), 'utf8'); } catch { continue; }
    const d = developSection(text);
    if (d) { develop = { item: it.id || it.title, heading: d.heading, file: it.file, line: d.line, text: d.text }; break; }
  }

  // 7. don't rely on yet
  const caution = [];
  const pick = (s) => items.filter((it) => it.stage === s);
  for (const it of pick('drifting')) caution.push({ kind: 'drifting', id: it.id, text: `the design changed ${it.drift?.doc?.slice(0, 10) || ''} after its code ${it.drift?.code?.slice(0, 10) || ''}: the code may not do what the doc says` });
  for (const it of pick('building')) { // the plan's own task count for the item, not its slice count: a slice can be ticked with a gate still open
    const p = it.plan;
    caution.push({ kind: 'building', id: it.id, text: !p ? 'being built: part of what the doc says isn\'t there yet'
      : p.done < p.total ? `being built: ${p.done} of ${p.total} of its tasks done in plan ${p.name} (anaxi plan --open); part of what the doc says isn't there yet`
      : `every task done in plan ${p.name}, not closed yet (anaxi plan close ${p.name})` });
  }
  for (const s of ['ready', 'designing', 'idea']) for (const it of pick(s)) caution.push({ kind: 'unbuilt', id: it.id, text: s === 'ready' ? 'designed, not built' : 'still being designed, not built' });
  for (const it of pick('parked')) caution.push({ kind: 'parked', id: it.id, text: 'parked for later' });
  const waiting = openDecisions(model, items).filter((q) => q.decideBy === 'person');
  for (const q of waiting) caution.push({ kind: 'decision', id: q.item, text: `waits on a person: ${cut(plain(q.text || ''), 100)}` });

  // 8. the project's other docs (@other-docs): where else it's explained; Anaxi doesn't keep them up to date
  let others = [];
  try { others = otherSummary(model).map((d) => ({ ...d, file: shown(cfg, top, d.file) })); } catch {}

  // 9. what keeping the docs up costs (@change-cost)
  let upkeepCost = null;
  if (withCost) try { upkeepCost = costLine(cost(model, { last: 50 })); } catch {}

  const missing = [];
  if (!walks.length) missing.push('walks');
  if (!develop) missing.push('develop');
  if (code.uncovered.length) missing.push('coverage');
  return {
    format: 'anaxi/1', area, project, walks, code, develop, caution, missing, others, cost: upkeepCost, overseer: withCost ? overseerLine(model.cfg) : null,
    groups: order.map((g) => ({ topic: g.topic, shared: g.shared, items: g.items.map(({ it, ...x }) => x) })),
  };
}

const MARKS = [
  'Each part of the design is an item, named @id. Its depth says how far it is designed: D0 why, D1 what, D2 shape, D3 contract, D4 build.',
  'Built: yes means the code exists and was checked against the doc; work in progress shows in a build plan (plans/), not in the item.',
  'Ready means designed enough to build: at its target depth, with nothing open. Agents are warned before building what isn\'t ready.',
  '"→ decided: <name> <day>" on a question says who settled it; "(agent)" marks an agent\'s answer.',
  'Canvas sections and decision logs are history and sketches: read them for why, never as what the code does.',
];

/** The tour as text, for a terminal or an agent. */
export function tourText(t) {
  const out = [], p = t.project, n = p.counts;
  out.push(`# ${p.name}${t.area ? ` · ${t.area}` : ''}: a tour`, '');
  if (p.about) out.push(`${p.about}`, `(from ${p.from})`, '');
  out.push(`${n.items} items${p.stage ? ` · stage: ${p.stage}` : ''} · ${n.built} built · ${n.building} being built · ${n.ready} ready · ${n.designing} in design · ${n.parked} parked${n.drifting ? ` · ${n.drifting} drifting` : ''}`, '');
  out.push('## How to read the marks', ...MARKS.map((m) => `- ${m}`), '');
  out.push('## The parts, in reading order (what others use comes first)');
  for (const g of t.groups) {
    out.push('', `### ${g.topic}${g.shared ? ' (shared: used across the project)' : ''}${t.code.byGroup[g.topic]?.length ? ` · code: ${t.code.byGroup[g.topic].join(', ')}` : ''}`);
    for (const x of g.items) out.push(`- ${x.id} ${x.title} [${x.state}]${x.line ? `: ${x.line}` : ''}`);
  }
  out.push('', '## How it works together');
  if (t.walks.length) for (const w of t.walks) out.push(`- ${w.title} (${w.file}:${w.line}, ${w.steps} steps): ${w.items.join(' → ')}`);
  else out.push('- Nothing shows it yet: a mermaid flow in any doc that names the items (@a ->> @b) becomes a walk-through (N41).');
  if (t.walks.length) out.push('  Play them on the reader\'s System page (anaxi watch, then System).');
  out.push('', '## Where the code is');
  if (t.code.roots.length) {
    out.push(`- Roots: ${t.code.roots.join(', ')} · ${t.code.covered} of ${t.code.files} code files described by an item${t.code.files ? ` (${Math.round((100 * t.code.covered) / t.code.files)}%)` : ''}`);
    if (t.code.uncovered.length) out.push(`- No item describes: ${t.code.uncovered.join(', ')} (anaxi coverage; /anaxi:adopt maps them)`);
    if (t.code.outside.length) out.push(`- Outside the roots, so not counted: ${t.code.outside.join(', ')}`);
  } else out.push('- No code roots set, so Anaxi can\'t say which code the design describes (anaxi roots --write).');
  out.push('', '## How to run it');
  if (t.develop) out.push(`From ${t.develop.item}, "${t.develop.heading}" (${t.develop.file}:${t.develop.line}):`, t.develop.text || '(empty)');
  else out.push('- Not in the design: a Develop section in a shared item (shared/stack.md) would say how to run, test and release (N42).');
  out.push('', '## Don\'t rely on yet');
  if (t.caution.length) {
    const by = (k) => t.caution.filter((c) => c.kind === k);
    if (!by('drifting').length) out.push('- Nothing drifting: no built item\'s design changed after its code.');
    for (const c of [...by('drifting'), ...by('building')]) out.push(`- ${c.id}: ${c.text}`);
    for (const [k, label] of [['unbuilt', 'Designed or in design, not built'], ['parked', 'Parked']]) if (by(k).length) out.push(`- ${label}: ${by(k).map((c) => c.id).join(', ')}`);
    const d = by('decision');
    if (d.length) out.push(`- ${d.length} decision${d.length > 1 ? 's wait' : ' waits'} on a person: ${[...new Set(d.map((c) => c.id))].join(', ')} (anaxi decisions)`);
  } else out.push('- Nothing: every item is built and matches its design.');
  if (t.cost) out.push('', '## Keeping it up', `- ${t.cost.replace(/^per change/, 'Per change')}`, `- ${t.overseer || 'After each commit, the overseer (experimental) can keep the design up with code the coding agent left behind: anaxi overseer --dry --replay 50 shows what it would do, with no model'}`);
  if (t.others?.length) {
    out.push('', '## Other docs', 'Also in the repo, and not part of the design: Anaxi reads them to point you there, and doesn\'t keep them up to date.');
    for (const d of t.others.slice(0, 15)) out.push(`- ${d.file}: ${d.title}${d.first && d.first !== d.title ? `. ${cut(d.first, 110)}` : ''}`);
    if (t.others.length > 15) out.push(`- … ${t.others.length - 15} more (anaxi tour --json)`);
    out.push('  anaxi outline FILE gives one a line a section; anaxi where "TEXT" searches them too.');
  }
  out.push('', '## Going deeper',
    '- One item: anaxi outline @id (its sections, one line each), then anaxi context @id --at D1 --uses outline (the item, and what it uses a line a section).',
    '- What a file belongs to: anaxi file PATH. Which file holds a message or name: anaxi where "TEXT". What depends on an item: anaxi uses @id.',
    '- In a browser: anaxi watch (Start here, the System page, the map).');
  return out.join('\n');
}

/** The session brief's orientation: the project, the groups, the code and what not to rely on, in a few lines. */
export function orientation(t) {
  const out = [], n = t.project.counts;
  out.push(`${t.project.name}: ${t.project.about ? cut(t.project.about, 220) : 'no README paragraph'} (${n.items} items, ${n.built} built)`);
  out.push('Parts, in reading order:');
  for (const g of t.groups) out.push(`  ${g.topic}: ${g.items.map((x) => x.id).join(', ')}`);
  if (t.code.roots.length) out.push(`Code: ${t.code.roots.join(', ')} · ${t.code.covered}/${t.code.files} files described${t.code.outside.length ? ` · outside the roots: ${t.code.outside.join(', ')}` : ''}`);
  const by = (k) => t.caution.filter((c) => c.kind === k);
  const warn = [...by('drifting'), ...by('building')].map((c) => `${c.id} ${c.kind}`);
  if (!by('drifting').length) warn.unshift('nothing drifting');
  if (warn.length || by('unbuilt').length) out.push(`Don't rely on yet: ${[...warn, by('unbuilt').length ? `${by('unbuilt').length} not built (${by('unbuilt').map((c) => c.id).join(', ')})` : ''].filter(Boolean).join('; ')}`);
  if (t.others?.length) out.push(`Other docs, not part of the design (Anaxi doesn't keep them up to date): ${t.others.length}, e.g. ${t.others.slice(0, 4).map((d) => d.file).join(', ')} (anaxi tour)`);
  if (t.develop) out.push(`Run it: see ${t.develop.item} "${t.develop.heading}" (${t.develop.file}:${t.develop.line})`);
  return out;
}
