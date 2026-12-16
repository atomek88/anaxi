// Build plans (@plan): the work for some ready items, in its own markdown files beside the design, never in it.
// A plan is the tracker: slices, tasks and gate breakpoints, ticked as the code lands. This file parses plans for the
// engine (progress per item, N30, N31) and writes a plan's skeleton from the model (`anaxi-check plan new`).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { LV } from './config.mjs';
import { parseFrontMatter } from './parse.mjs';
import { blocks } from './read.mjs';

export const planDir = (cfg) => path.posix.normalize(cfg.plan?.dir || 'plans');

const TASK = /^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/;
const SLICE = /^##\s+Slice\s+[\w.]+\s*·?\s*(.*)$/i;

/** One plan file: { name, file, status, made, items, title, slices: [{ title, item, done, total, gates, work, verify,
 *  openGates }], finish: { openGates }, done, total }. Work tasks are every task but `🛑` gates and `✓ verify` tasks;
 *  `verify` is null when a slice has none (plans made before 0.13). */
export function parsePlan(text, file) {
  const lines = text.split('\n');
  let body = 0, fm = {};
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
    if (end > 0) { fm = parseFrontMatter(lines.slice(1, end)); body = end + 1; }
  }
  const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
  const plan = { name: fm.plan || path.basename(file, '.md'), file, status: fm.status || 'active', made: fm.made || null,
    items: list(fm.items), title: null, slices: [], finish: null, done: 0, total: 0, gates: { done: 0, total: 0 }, open: [] };
  let slice = null, inFence = false, inFinish = false, section = null;
  for (let i = body; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*(```|~~~)/.test(l)) { inFence = !inFence; continue; }
    if (inFence) continue;
    if (!plan.title && /^#\s+/.test(l)) { plan.title = l.replace(/^#\s+/, '').trim(); continue; }
    if (/^##\s/.test(l)) {
      section = l.replace(/^##\s+/, '').trim();
      const m = l.match(SLICE);
      slice = m ? { title: l.replace(/^##\s+/, '').trim(), item: (m[1].match(/@[\w-]+/) || [null])[0], line: i + 1, done: 0, total: 0,
        gates: { done: 0, total: 0 }, work: { done: 0, total: 0 }, verify: null, openGates: [] } : null;
      if (slice) plan.slices.push(slice);
      inFinish = !slice && /^##\s+Finish\b/i.test(l);
      if (inFinish) plan.finish ||= { openGates: [] };
      continue;
    }
    const t = l.match(TASK);
    if (!t) continue;
    const done = t[1] !== ' ', gate = t[2].startsWith('🛑'), verify = /^✓\s*verify\b/i.test(t[2]);
    if (!done) plan.open.push({ text: t[2], line: i + 1, gate, sub: /^\s/.test(l), section, item: slice?.item || null }); // plan --open: what's left, where
    for (const c of [plan, slice].filter(Boolean)) {
      c.total++; if (done) c.done++;
      if (gate) { c.gates.total++; if (done) c.gates.done++; }
    }
    if (slice) {
      if (verify) slice.verify = (slice.verify ?? true) && done;
      else if (!gate) { slice.work.total++; if (done) slice.work.done++; }
      if (gate && !done) slice.openGates.push(t[2]);
    } else if (inFinish && gate && !done) plan.finish.openGates.push(t[2]);
  }
  return plan;
}
/** A slice's work is done once every work task is ticked; it's verified once its verify task is (or, with none, once done). */
export const sliceDone = (s) => s.work.total > 0 && s.work.done === s.work.total;
export const sliceVerified = (s) => (s.verify == null ? sliceDone(s) : s.verify);

/** Every plan in the plans folder, newest file first. */
export function readPlans(cfg) {
  const dir = path.join(cfg.root, planDir(cfg));
  let names;
  try { names = fs.readdirSync(dir).filter((f) => f.endsWith('.md')); } catch { return []; }
  return names.sort().reverse().map((f) => {
    const rel = path.posix.join(planDir(cfg), f);
    return parsePlan(fs.readFileSync(path.join(cfg.root, rel), 'utf8'), rel);
  });
}

/** Per item in a plan that isn't dropped: its slices' ticks, and its build state (@build-state): slices, done,
 *  verified, started. Several plans: the newest active one wins. */
export function itemProgress(plans) {
  const out = new Map();
  for (const p of plans) {
    if (p.status === 'dropped') continue;
    for (const s of p.slices) {
      if (!s.item) continue;
      const cur = out.get(s.item);
      if (cur && cur.name !== p.name) { if (cur.status === 'active' || p.status !== 'active') continue; out.delete(s.item); }
      const e = out.get(s.item) || { name: p.name, file: p.file, status: p.status, done: 0, total: 0, slices: 0, sdone: 0, verified: 0, started: false };
      e.done += s.done; e.total += s.total;
      e.slices++; if (sliceDone(s)) e.sdone++; if (sliceVerified(s)) e.verified++; if (s.done) e.started = true;
      out.set(s.item, e);
    }
  }
  return out;
}
/** The build state an item shows: { plan, slices, done, verified, started }. */
export const buildOf = (e) => ({ plan: e.name, slices: e.slices, done: e.sdone, verified: e.verified, started: e.started });

/** N30 (a finished plan, an item in it not built), N31 (an item's design changed since the plan was made), N38 (a done
 *  slice not verified) and N35 (a gate left unticked where the work is done) (@build-state). */
export function planNudges(model, add) {
  const { cfg } = model;
  const run = (args) => execFileSync('git', args, { cwd: cfg.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  for (const p of model.plans || []) {
    if (p.status === 'dropped') continue;
    const finished = p.status === 'done' || (p.total > 0 && p.done === p.total);
    if (p.status === 'active') {
      p.slices.forEach((s, i) => {
        const it = s.item && model.byId.get(s.item);
        if (!it || it.lifecycle !== 'current' || !sliceDone(s)) return;
        const n = (s.title.match(/^Slice\s+([\w.]+)/i) || [])[1] || String(i + 1);
        if (s.verify === false) add('N38', 'warn', it, `slice ${n} of plan "${p.name}" is done, but not verified: compare the code with the design, then tick "✓ verify", or write what differs under "## As built"`, { plan: p.file });
        for (const g of s.openGates) add('N35', 'info', it, `slice ${n} of plan "${p.name}" is done, but its gate "${g}" isn't ticked: run it, and tick it when it passes`, { plan: p.file });
      });
      const work = p.slices.filter((s) => s.item);
      if (p.finish?.openGates.length && work.length && work.every(sliceDone)) {
        const it = model.byId.get(work[0].item);
        for (const g of p.finish.openGates) if (it) add('N35', 'info', it, `every slice of plan "${p.name}" is done, but its finish gate "${g}" isn't ticked: run it, and tick it when it passes`, { plan: p.file });
      }
    }
    for (const id of new Set([...p.items, ...p.slices.map((s) => s.item).filter(Boolean)])) {
      const it = model.byId.get(id);
      if (!it || it.lifecycle !== 'current') continue;
      if (finished && it.built !== 'yes') add('N30', 'info', it, `plan "${p.name}" is ${p.status === 'done' ? 'done' : 'all ticked'}, but ${id} isn't built: yes. If every slice is verified, run anaxi-check plan close ${p.name}`, { plan: p.file });
      if (p.status !== 'active' || !p.made || !model.clock) continue;
      const files = [it.file, ...(it.parts || []).map((x) => x.file)];
      let n = 0;
      try { n = run(['rev-list', `${p.made}..HEAD`, '--', ...files]).split('\n').filter(Boolean).filter((sha) => !bookkeepingCommit(run, sha, files)).length; } catch { continue; }
      const open = p.slices.some((s) => s.item === id && s.work.done < s.work.total);
      if (n) add('N31', open ? 'warn' : 'info', it, `its design changed in ${n} commit${n > 1 ? 's' : ''} since plan "${p.name}" was made (${p.made}): re-read the plan's open tasks against it, then anaxi-check plan reread ${p.name}`, { plan: p.file });
    }
  }
}

/** Done slices whose verify task isn't ticked, in active plans: [{ plan, file, n, line, item }] (@build-state). */
export function unverifiedSlices(model, file = null) {
  return (model.plans || []).filter((p) => p.status === 'active' && (!file || p.file === file)).flatMap((p) => p.slices
    .map((s, i) => ({ s, n: (s.title.match(/^Slice\s+([\w.]+)/i) || [])[1] || String(i + 1) }))
    .filter(({ s }) => s.item && sliceDone(s) && s.verify === false)
    .map(({ s, n }) => ({ plan: p.name, file: p.file, n, line: s.line, item: s.item })));
}

/**
 * Whether a diff (`git show -U0` or `git diff -U0`) changes only bookkeeping, not the design (@build-state, @as-built):
 * `code:`, `built:` or `made:` lines, blank lines, and anything under an `## As built` heading in that version of the
 * file. `textAt(path, side)` gives a file's text before ('-') or after ('+') the change, from the repo root.
 */
export function bookkeeping(diff, textAt) {
  const BOOK = /^(code|built|made):|^\s*$/i;
  const under = (lines, n) => { for (let i = n - 1; i >= 0; i--) if (/^#{1,6}\s/.test(lines[i] || '')) return /^#{1,6}\s+As built\s*$/i.test(lines[i]); return false; };
  let before = [], after = [], nb = 0, na = 0;
  for (const l of diff.split('\n')) {
    if (l.startsWith('--- ')) { before = l === '--- /dev/null' ? [] : textAt(l.slice(4).replace(/^a\//, ''), '-').split('\n'); continue; }
    if (l.startsWith('+++ ')) { after = l === '+++ /dev/null' ? [] : textAt(l.slice(4).replace(/^b\//, ''), '+').split('\n'); continue; }
    const h = l.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/);
    if (h) { nb = Number(h[1]); na = Number(h[2]); continue; }
    if (l.startsWith('+')) { if (!BOOK.test(l.slice(1)) && !under(after, na)) return false; na++; }
    else if (l.startsWith('-')) { if (!BOOK.test(l.slice(1)) && !under(before, nb)) return false; nb++; }
  }
  return true;
}
/** Whether commit `sha` changes only bookkeeping in `files` (paths from the project root). */
export function bookkeepingCommit(run, sha, files) {
  const text = (rev, p) => { try { return run(['show', `${rev}:${p}`]); } catch { return ''; } };
  return bookkeeping(run(['show', '-U0', '--format=', sha, '--', ...files]), (p, side) => text(side === '-' ? `${sha}^` : sha, p));
}

/** `plan reread` (@build-state): `made:` moves to `sha`, and a dated line goes under `## Found on the way`. */
export function rereadText(text, sha, day, note) {
  const line = `- ${day} · design re-read at ${sha}: ${note || 'open tasks still fit'}`;
  let t = /^made:.*$/m.test(text) ? text.replace(/^made:.*$/m, `made: ${sha}`) : text.replace(/^---\n/, `---\nmade: ${sha}\n`);
  const L = t.split('\n'), at = L.findIndex((l) => /^##\s+Found on the way/i.test(l));
  if (at < 0) return `${t.replace(/\n*$/, '')}\n\n## Found on the way\n\n${line}\n`;
  let end = L.findIndex((l, i) => i > at && /^##\s/.test(l)); if (end < 0) end = L.length;
  while (end > at + 1 && L[end - 1].trim() === '') end--;
  L.splice(end, 0, line);
  return L.join('\n');
}

/** What `plan close` would do (@build-state): per item of the plan, close it (every slice verified, every slice gate
 *  ticked) or why not. */
export function closeReport(model, p) {
  return [...new Set([...p.items, ...p.slices.map((s) => s.item).filter(Boolean)])].map((id) => {
    const it = model.byId.get(id), mine = p.slices.filter((s) => s.item === id);
    const why = !it ? 'not an item' : it.built === 'yes' ? 'already built: yes' : !mine.length ? 'no slice'
      : !mine.every(sliceVerified) ? `not verified (${mine.filter(sliceVerified).length}/${mine.length} slices)`
      : mine.some((s) => s.openGates.length) ? `gate not ticked: ${mine.flatMap((s) => s.openGates).join('; ')}` : null;
    return { id, it, close: !why, why };
  });
}

/** Why a plan can't be set done yet, or null: an item left open, or a Finish gate not ticked. */
export function planOpen(p, report) {
  const left = report.filter((r) => r.it && !r.close && r.why !== 'already built: yes');
  if (left.length) return `${left.map((r) => r.id).join(', ')} not closed`;
  if (p.finish?.openGates.length) return `finish gate not ticked: ${p.finish.openGates.join('; ')}`;
  return null;
}

// ------------------------------------------------------------------ the skeleton (anaxi-check plan new)

const BADGE = ['①', '①', '②', '②', '③', '③', '④', '⑤', '⑤'];
/** Difficulty from the risk factors (0–2 each): ① routine … ⑤ expert. */
export const difficulty = (it) => (it.risk ? BADGE[Math.min(8, it.risk.reduce((a, b) => a + b, 0))] : '');
const MITIGATE = { // a step per risk factor scored 2
  blast: 'Contain the blast radius: a flag or a staged rollout, and a way to turn it off',
  reversibility: 'Make it reversible: a down migration or a kill switch, written before the change',
  novelty: 'Spike first, time-boxed: prove the unfamiliar part before building on it',
  certainty: 'Check the assumption it rests on before building on it',
};

/** An item's acceptance criteria: its D1 bullets (not the ones that only name an item it uses), and its "Acceptance:"
 *  and "Done when …" sentences, wherever they are. */
export function criteria(model, it) {
  let bs; try { bs = blocks(model, it); } catch { return []; }
  const parse = (t) => {
    const id = (t.match(/\{#([\w-]+)\}/) || [])[1] || null, checks = (t.match(/→\s*checks:\s*(\S+)/) || [])[1] || null;
    return { text: t.replace(/\{#[\w-]+\}/, '').replace(/→\s*checks:.*$/, '').replace(/^(Acceptance|Done when)[,:]?\s*/i, '').replace(/\s+/g, ' ').trim().replace(/\.$/, ''), id, checks };
  };
  const bullets = bs.filter((b) => b.level === 'D1' && b.kind === 'list')
    .flatMap((b) => b.text.map((l) => l.replace(/^\s*([-*+]|\d+\.)\s+(\[[ xX]\]\s+)?/, '')))
    .filter((t) => !/^\[?`?@[\w-]+/.test(t));
  const sentences = bs.filter((b) => b.kind === 'para')
    .flatMap((b) => b.text.join(' ').match(/(?:Acceptance:|Done when[,:]?)\s(?:[^.]|\.(?!\s|$))*(?:\.(?=\s|$)|$)/g) || []);
  return [...bullets, ...sentences].map(parse).filter((c) => c.text);
}

/** The chosen items in build order: waves of items whose uses (within the plan) come earlier, and the critical path. */
export function order(items) {
  const set = new Set(items), dep = (it) => it.uses.map((u) => u.item).filter((d) => set.has(d));
  const depth = new Map(), via = new Map();
  const visit = (it, seen = new Set()) => {
    if (depth.has(it)) return depth.get(it);
    if (seen.has(it)) return 0; // a cycle: stop
    seen.add(it);
    let d = 0, from = null;
    for (const x of dep(it)) { const v = visit(x, seen) + 1; if (v > d) { d = v; from = x; } }
    depth.set(it, d); via.set(it, from);
    return d;
  };
  items.forEach((it) => visit(it));
  const waves = [];
  for (const it of items) (waves[depth.get(it)] ||= []).push(it);
  let end = items.reduce((a, b) => (depth.get(b) > depth.get(a) ? b : a), items[0]);
  const path_ = [];
  while (end) { path_.unshift(end); end = via.get(end); }
  return { waves: waves.filter(Boolean), critical: path_, dep };
}

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** The skeleton's markdown and its path. `ready(it)` → { ready, why } (the gate). */
export function skeleton(model, items, { name, title, gate, date = today() } = {}) {
  const { cfg } = model;
  const run = (args) => execFileSync('git', args, { cwd: cfg.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  let made = null, top = null;
  try { made = run(['rev-parse', '--short', 'HEAD']); top = run(['rev-parse', '--show-toplevel']); } catch { /* no git, or no commits */ }
  const repoPath = (p) => (top ? path.relative(top, path.join(cfg.root, p)).split(path.sep).join('/') : p);
  const id = (it) => it.id || `"${it.title}"`;
  name ||= (items[0].id || items[0].title).replace(/^@/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const gates = cfg.plan?.gates || {};
  const { waves, critical, dep } = order(items);
  const shared = (it) => cfg.shared && (it.file === cfg.shared || it.file.startsWith(`${cfg.shared.replace(/\/$/, '')}/`));
  const ordered = waves.flat(), foundation = ordered.filter(shared), rest = ordered.filter((it) => !shared(it));
  const factors = cfg.rubric?.factors?.base ? [...cfg.rubric.factors.base, ...(cfg.rubric.factors.add || [])] : [];
  const L = [];
  L.push('---', `plan: "${name}"`, `items: [${ordered.map((it) => `"${id(it)}"`).join(', ')}]`, 'status: active', `made: ${made || ''}`, '---');
  title ||= ordered.length > 2 ? `${ordered[0].title} and ${ordered.length - 1} more` : ordered.map((it) => it.title).join(', ');
  L.push(`# Plan: ${title}`, '');
  L.push('**Outcome.** <one sentence: what is true for the user when this plan is done>', '');
  L.push('## Order', '');
  L.push(waves.map((w) => w.map(id).join(' + ')).join(' → '));
  if (critical.length > 1) L.push('', `Critical path: ${critical.map(id).join(' → ')}${waves.some((w) => w.length > 1) ? ` · parallel lanes: ${Math.max(...waves.map((w) => w.length))}` : ''}`);
  const slice = (n, it) => {
    const g = gate(it), c = criteria(model, it), d = difficulty(it);
    L.push('', `## Slice ${n} · ${id(it)} ${it.title}${d ? ` · ${d}` : ''}`, '');
    const meta = [c.some((x) => x.id) && `criteria: ${c.filter((x) => x.id).map((x) => `#${x.id}`).join(', ')}`,
      it.codePaths?.length && `files: ${it.codePaths.map((p) => `\`${repoPath(p)}\``).join(', ')}`,
      `design: ${path.posix.relative(planDir(cfg), it.file)} (${LV(it.depthN) || '—'})`].filter(Boolean);
    L.push(`> ${meta.join(' · ')}`);
    if (!g.ready) L.push('', `⏳ not ready: ${g.why.join(' · ')}`);
    L.push('');
    (it.risk || []).forEach((v, i) => { if (v >= 2 && MITIGATE[factors[i]]) L.push(`- [ ] ${MITIGATE[factors[i]]}`); });
    for (const d2 of dep(it)) L.push(`- [ ] Build against ${id(d2)}'s contract (D3), not its internals`);
    for (const x of c) L.push(`- [ ] Write test: ${x.text}${x.id ? ` (#${x.id})` : ''}${x.checks ? ` \`${x.checks}\`` : ''}`);
    if (!c.length) L.push('- [ ] Write test: <the first acceptance criterion>');
    L.push(`- [ ] Implement: <break this down from ${id(it)}'s contract and build notes>`);
    const checks = [...new Set(c.map((x) => x.checks).filter(Boolean))];
    L.push(gates.unit ? `- [ ] 🛑 gate unit: \`${gates.unit}\`` : checks.length ? `- [ ] 🛑 gate test: ${checks.map((x) => `\`${x}\``).join(', ')} pass`
      : `- [ ] 🛑 gate: <how to verify ${id(it)}'s criteria>`);
    L.push(`- [ ] ✓ verify ${id(it)}: the code matches the design, and code: is where the code is`);
  };
  L.push('', '## Slice 0 · Foundation', '');
  if (foundation.length) { L.push('Shared items the others need, first.'); foundation.forEach((it, i) => slice(`0.${i + 1}`, it)); }
  else L.push('<what the slices need first (from @stack and shared code), or "nothing"; delete this note when settled>');
  rest.forEach((it, i) => slice(i + 1, it));
  const finish = Object.entries(gates).filter(([k]) => k !== 'unit');
  L.push('', '## Finish', '');
  for (const [k, v] of finish) L.push(`- [ ] 🛑 gate ${k}: \`${v}\``);
  if (!finish.length) L.push('- [ ] 🛑 gate: <the end-to-end check: e2e in a browser, a device run, a staging deploy>');
  L.push('', `Then \`anaxi-check plan close ${name}\` sets built: yes on every verified item whose gates are ticked.`);
  L.push('', '## Found on the way', '', '<!-- ↩ design @id: what changes the design (proposed on the item\'s own unchecked line) -->', '');
  return { name, made, rel: path.posix.join(planDir(cfg), `${date}-${name}.md`), text: L.join('\n') };
}
