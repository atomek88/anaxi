// Drift in both directions (@drift-both): for a built item, what changed on each side since it was last checked (the
// commit that last changed its `built:` line), measured from git; and the bounded bundle whoever checks reads. Read-only:
// `verify` (in the CLI) is the only writer, and it rewrites only the `built:` mark.
import fs from 'node:fs';
import path from 'node:path';
import { context, outline } from './read.mjs';
import { execFileSync } from 'node:child_process';
import { globRe } from './config.mjs';

const isGlob = (p) => /[*?]/.test(p);
const spec = (p) => (isGlob(p) ? `:(glob)${p}` : p);
const git = (cfg, args) => execFileSync('git', args, { cwd: cfg.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 });
const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
/** git's repo-relative path → the docs-root-relative path `code:` uses */
const rooted = (cfg) => { const top = real(git(cfg, ['rev-parse', '--show-toplevel']).trim()), root = real(cfg.root); return (f) => path.relative(root, path.join(top, f)).split(path.sep).join('/'); };
const dayOf = (t) => { const d = new Date(t * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** The line of an item's `built:` mark (1-based), in its own file: front matter, or its tag line. */
function builtLine(model, it) {
  let lines; try { lines = fs.readFileSync(path.join(model.cfg.root, it.file), 'utf8').split('\n'); } catch { return null; }
  const from = it.declared === 'front-matter' ? 0 : Math.max(0, (it.line || 1) - 1);
  for (let i = from; i < Math.min(lines.length, from + 40); i++) if (/(^|[\s>|,])built:\s*(yes|partly)\b/.test(lines[i])) return i + 1; // an old partly reads as yes
  return null;
}

/** { commit, day, time, by } the item was last checked at, or null (no day, no commit: no drift). */
export function baseline(model, it) {
  const { cfg } = model;
  if (it.built !== 'yes') return null;
  const n = builtLine(model, it), by = it.builtBy === 'agent' ? 'agent' : 'person';
  if (n) {
    try {
      const out = git(cfg, ['blame', '--porcelain', '-L', `${n},${n}`, '--', it.file]);
      const sha = out.split(' ')[0], t = Number(out.match(/^committer-time (\d+)/m)?.[1]);
      if (sha && !/^0+$/.test(sha) && t) return { commit: sha.slice(0, 12), day: dayOf(t), time: t, by };
    } catch {}
  }
  if (it.builtChecked) { const t = Math.floor(new Date(`${it.builtChecked}T23:59:59`).getTime() / 1000); return { commit: null, day: it.builtChecked, time: t, by }; }
  return null;
}

/** [start, end] of the section whose heading is at `line`, or null. */
function section(cfg, file, line) {
  let lines; try { lines = fs.readFileSync(path.join(cfg.root, file), 'utf8').split('\n'); } catch { return null; }
  const h = lines[line - 1]?.match(/^(#+)\s/); if (!h) return null;
  let inF = false;
  for (let i = line; i < lines.length; i++) { if (/^\s*(```|~~~)/.test(lines[i])) inF = !inF; const m = !inF && lines[i].match(/^(#+)\s/); if (m && m[1].length <= h[1].length) return [line, i]; }
  return [line, lines.length];
}

/** Whether a commit's Anaxi trailers leave it out for this item: `Anaxi: no-design-impact` (every item) or `… @a @b`. */
const leftOut = (trailers, id) => trailers.some((t) => { const m = t.trim().match(/^no-design-impact\b(.*)$/i); if (!m) return false; const ids = m[1].match(/@[\w-]+/g); return !ids || ids.includes(id); });

/** The drift block for a built item: { side, since, design: { commits }, code: { commits, added, removed, files,
 *  contract, skipped }, over }, or null without a baseline or outside git. */
export function drift(model, it) {
  const { cfg } = model, base = baseline(model, it);
  if (!base) return null;
  try { git(cfg, ['rev-parse', '--git-dir']); } catch { return null; }
  const range = base.commit ? [`${base.commit}..HEAD`] : [`--since=@${base.time}`];
  const ign = (cfg.nudges?.drift?.ignore || []).map(globRe);
  const contract = (it.contract || []).map((c) => path.posix.normalize(path.posix.join(path.posix.dirname(it.file), c)));
  const under = (f, p) => (isGlob(p) ? globRe(p).test(f) : f === p || f.startsWith(`${p.replace(/\/$/, '')}/`));
  const code = { commits: 0, added: 0, removed: 0, files: [], contract: [], skipped: [], byCommit: [] }, files = new Map();
  const paths = (it.codePaths || []).map(spec), toRoot = rooted(cfg);
  if (paths.length) {
    let log = '';
    try { log = git(cfg, ['log', ...range, '--no-merges', '--numstat', '--format=@@%h%x09%(trailers:key=Anaxi,valueonly,separator=%x1f)', '--', ...paths]); } catch {}
    for (const block of log.split('@@').filter(Boolean)) {
      const [head, ...rest] = block.split('\n'), [sha, tr = ''] = head.split('\t');
      if (leftOut(tr.split('\x1f').filter(Boolean), it.id)) { code.skipped.push(sha); continue; }
      let counted = false; const one = { sha, added: 0, removed: 0, files: [] };
      for (const l of rest.filter(Boolean)) {
        const [a, d, g] = l.split('\t'); const f = g && toRoot(g); if (!f || ign.some((re) => re.test(f))) continue;
        one.added += +a || 0; one.removed += +d || 0; one.files.push({ file: f, lines: (+a || 0) + (+d || 0) });
        counted = true; code.added += +a || 0; code.removed += +d || 0; files.set(f, (files.get(f) || 0) + (+a || 0) + (+d || 0));
        if (contract.some((p) => under(f, p)) && !code.contract.includes(f)) code.contract.push(f);
      }
      if (counted) { code.commits++; code.byCommit.push(one); }
    }
    let wt = ''; try { wt = git(cfg, ['diff', 'HEAD', '--numstat', '--', ...paths]); } catch {}
    for (const l of wt.split('\n').filter(Boolean)) { // uncommitted: counted, not as a commit
      const [a, d, g] = l.split('\t'); const f = g && toRoot(g); if (!f || ign.some((re) => re.test(f))) continue;
      code.added += +a || 0; code.removed += +d || 0; files.set(f, (files.get(f) || 0) + (+a || 0) + (+d || 0));
      if (contract.some((p) => under(f, p)) && !code.contract.includes(f)) code.contract.push(f);
    }
  }
  code.files = [...files.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([f]) => f);
  // the design side: the item's file and its parts (a part with an anchor only by its own lines)
  let dc = new Set();
  // a commit that only added the file here is a move (the baseline, from blame, is older): not a design change
  // ownShas: commits that changed the item's own page or the section an anchored part points at. A whole-file part
  // (a README the page links to) counts as a design change, but not as the design following its code: a commit that
  // changes the code and the README says nothing about whether the page still holds.
  const ownShas = new Set();
  const own = (file, mine) => { try { for (const c of git(cfg, ['log', ...range, '--format=@@%h', '--name-status', '--', file]).split('@@').filter(Boolean)) { const [sha, ...ls] = c.split('\n'); if (ls.some((l) => /^[MT]/.test(l))) { dc.add(sha); if (mine) ownShas.add(sha); } } } catch {} };
  own(it.file, true);
  for (const p of it.parts || []) { // a part with an anchor counts only by its own section: its heading to the next at its level or above
    const r = p.anchor && section(cfg, p.file, p.line);
    if (!r) { own(p.file, p.file === it.file); continue; }
    try { for (const l of git(cfg, ['log', ...range, '--no-patch', '--format=%h', '-L', `${r[0]},${r[1]}:${p.file}`]).split('\n').filter(Boolean)) { dc.add(l); ownShas.add(l); } } catch {}
  }
  let dirty = false; try { dirty = !!git(cfg, ['diff', 'HEAD', '--name-only', '--', it.file, ...(it.parts || []).map((p) => p.file)]).trim(); } catch {}
  const design = { commits: dc.size, uncommitted: dirty, shas: [...dc], ownShas: [...ownShas] };
  const t = cfg.nudges?.drift || {}, cMax = t.commits ?? 5, lMax = t.lines ?? 200;
  const over = code.commits >= cMax || code.added + code.removed >= lMax || code.contract.length > 0;
  const codeMoved = code.commits > 0 || code.added + code.removed > 0, designMoved = design.commits > 0 || dirty;
  const side = codeMoved && designMoved ? 'both' : codeMoved ? 'code' : designMoved ? 'design' : 'none';
  return { side, since: { commit: base.commit, day: base.day, by: base.by }, design, code, over };
}

/** The lines `drift` prints for one item. */
export function driftText(it, d) {
  if (!d) return `${it.id} — no baseline (built: with no day, or not in git): nothing to measure`;
  const c = d.code, where = c.files.slice(0, 3).join(', ') + (c.files.length > 3 ? ` +${c.files.length - 3}` : '');
  return [`${it.id} — checked ${d.since.day}${d.since.by === 'agent' ? ' (by an agent)' : ''}${d.since.commit ? ` at ${d.since.commit}` : ''} · ${d.side === 'none' ? 'nothing moved' : `${d.side} moved`}${d.over ? ' · ↯ over the threshold' : ''}`,
    `  code:   ${c.commits} commit${c.commits === 1 ? '' : 's'}, +${c.added} −${c.removed}${where ? ` in ${where}` : ''}${c.contract.length ? `, including its contract (${c.contract.join(', ')})` : ''}${c.skipped.length ? ` · ${c.skipped.length} left out (no-design-impact)` : ''}`,
    `  design: ${d.design.commits} commit${d.design.commits === 1 ? '' : 's'}${d.design.uncommitted ? ', and uncommitted changes' : ''}`].join('\n');
}

/** N26's message, or null when the code side isn't over the threshold. */
export function driftMessage(it, d) {
  if (!d?.over || (d.side !== 'code' && d.side !== 'both')) return null;
  const c = d.code, where = c.files.slice(0, 3).join(', ') + (c.files.length > 3 ? ' …' : '');
  const what = `${c.commits} commit${c.commits === 1 ? '' : 's'}, +${c.added} −${c.removed} in ${where || 'its code'}${c.contract.length ? `, including its contract (${c.contract.join(', ')})` : ''}`;
  return d.side === 'both'
    ? `design and code both changed since checked ${d.since.day} (${what}; design ${d.design.commits} commit${d.design.commits === 1 ? '' : 's'}): reconcile them, then anaxi verify ${it.id}`
    : `code moved since checked ${d.since.day}: ${what} → check the design still holds (anaxi verify ${it.id} --bundle), then anaxi verify ${it.id}; or update the design`;
}

const count = (s) => s.split(/\s+/).filter(Boolean).length;

/** What the item must still do, for the bundle: the item in full and, for each item it uses directly, one line per
 *  section (its outline). uses: 'full' gives the whole text of everything it uses, as `context` does. */
export function bundleContracts(model, it, { uses = 'outline', words = Infinity } = {}) {
  const c = context(model, it, { uses });
  const head = (x) => `### ${x.id} — ${x.title} (${x.at})`;
  if (uses === 'full') return [c.item, ...(c.uses || [])].map((x) => `${head(x)}\n\n${x.markdown}`).join('\n\n');
  // an item larger than half the budget comes as its outline and where it is: whoever checks can read the rest
  const own = count(c.item.markdown) <= words / 2 ? c.item.markdown
    : `(${count(c.item.markdown)} words: its outline here; the whole item is ${it.file}${(it.parts || []).length ? `, with parts ${it.parts.map((p) => p.file).join(', ')}` : ''}: read the sections the change touches)\n\n${outline(model, it).filter((e) => !['canvas'].includes(e.level)).map((e) => `- ${e.label} (${e.level}, ${e.file}:${e.line}): ${e.first}`).join('\n')}`;
  return [`${head(c.item)}\n\n${own}`, ...(c.uses || []).filter((x) => x.direct).map((x) => `${head(x)}, what it uses\n\n${(x.outline || []).map((e) => `- ${e.label} (${e.level}): ${e.first}`).join('\n')}`)].join('\n\n');
}

/** The bundle: markdown whoever checks reads in one go. `contracts` is the item's and its uses' text (never cut). */
export function bundle(model, it, d, contracts, { words = 3000 } = {}) {
  const { cfg } = model, out = [`# Verify ${it.id}: ${it.title}`, '', '```', driftText(it, d), '```', ''];
  let from = d?.since.commit || null;
  if (!from && d) try { from = git(cfg, ['rev-list', '-1', `--before=${d.since.day} 23:59:59`, 'HEAD']).trim().slice(0, 12) || null; } catch {}
  const paths = (it.codePaths || []).map(spec);
  let budget = words - count(contracts);
  if (paths.length && d) {
    const args = [from || '4b825dc642cb6eb9a060e54bf8d69288fbee4904']; // no commit before it: from the empty tree
    let stat = '', diff = '';
    try { stat = git(cfg, ['diff', '--stat', ...args, '--', ...paths]); diff = git(cfg, ['diff', '-U2', ...args, '--', ...paths]); } catch {}
    out.push('## The code since it was checked', '', '```', stat.trim() || '(no changes)', '```', '');
    const hunks = diff.split(/\n(?=diff --git )/).filter(Boolean);
    let shown = 0;
    for (const h of hunks) {
      const w = count(h); if (w > budget && shown) break;
      const cut = w > Math.max(budget, 300) ? `${h.trim().split(/(?<=\n)/).reduce((a, l) => (count(a) + count(l) > Math.max(budget, 300) ? a : a + l), '')}… (cut: the rest of this file's diff with git diff)` : h.trim();
      out.push('```diff', cut, '```', ''); budget -= count(cut); shown++;
    }
    if (shown < hunks.length) out.push(`… ${hunks.length - shown} more file${hunks.length - shown > 1 ? 's' : ''} of changes: git diff ${from || '<baseline>'} -- ${it.codePaths.join(' ')}`, '');
    let dd = ''; try { dd = git(cfg, ['diff', '-U1', ...args, '--', it.file]); } catch {}
    const room = Math.max(budget, 300), ddw = dd.trim().split(/(?<=\n)/);
    const ddCut = count(dd) > room ? `${ddw.reduce((a, l) => (count(a) + count(l) > room ? a : a + l), '')}… (cut: git diff ${from || '<baseline>'} -- ${it.file})` : dd.trim();
    out.push('## The design since it was checked', '', dd.trim() ? `\`\`\`diff\n${ddCut}\n\`\`\`` : '(no changes)', '');
  }
  out.push('## What it must still do', '', contracts, '',
    '## Then', '',
    `- They agree: \`anaxi verify ${it.id}\` (an agent: \`--by agent\`).`,
    '- The code is now the truth about a name, path or count: edit the design, marked `→ from code <day>`, then verify.',
    '- Behaviour changed, a decision, or a broken contract: add an unchecked question with `→ proposed: …` to the item, and leave it for the person.');
  return out.join('\n');
}
