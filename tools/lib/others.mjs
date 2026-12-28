// The project's other docs (@other-docs): markdown in the repo that isn't part of the design (a README, API docs, ADRs,
// guides). Anaxi reads them so `where`, `outline` and the tour can say "this is also explained in X", and never keeps
// them up to date: they're the project's, not the design's. Read-only.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { globRe } from './config.mjs';
import { slug } from './parse.mjs';

export const NOTE = "not part of the design: Anaxi reads it to point you there, and doesn't keep it up to date";
const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
const top = (cwd) => { try { return execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };

/** The other docs, relative to the docs root like every other path: [file]. Off with `"other": false` in anaxi.json;
 *  `"other": { "ignore": [globs] }` leaves some out (globs relative to the repo's root). */
export function otherFiles(model) {
  if (model._other) return model._other;
  const { cfg } = model, set = cfg.other;
  if (set === false) return (model._other = []);
  const repo = top(cfg.root);
  if (!repo) return (model._other = []);
  let files = [];
  try { files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', '*.md', '*.markdown'], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }).split('\n').filter(Boolean); } catch {}
  const rootAbs = real(cfg.root), rel = (f) => path.relative(rootAbs, path.join(real(repo), f)).split(path.sep).join('/');
  const design = new Set(model.all.flatMap((it) => [it.file, ...(it.parts || []).map((p) => p.file)]));
  const own = new Set([cfg.index, cfg.questions].filter(Boolean).map((p) => path.posix.normalize(p)));
  const under = (f, dir) => dir && `${f}/`.startsWith(`${path.posix.normalize(dir).replace(/\/$/, '')}/`);
  const ign = (set?.ignore || []).map(globRe);
  const projects = new Map(); // a folder with its own anaxi.json is another project's docs; a copy of Anaxi (init's
  // tools/anaxi, or any folder holding tools/anaxi-check.mjs) is Anaxi's manual, not the project's
  const otherProject = (f) => {
    for (let d = path.posix.dirname(f); d !== '.' && d !== '/'; d = path.posix.dirname(d)) {
      if (!projects.has(d)) { const j = path.join(repo, d, 'anaxi.json'); projects.set(d, (fs.existsSync(j) && real(j) !== real(cfg.file || '')) || fs.existsSync(path.join(repo, d, 'tools', 'anaxi-check.mjs'))); }
      if (projects.get(d)) return true;
    }
    return false;
  };
  model._other = files.filter((f) => !/(^|\/)node_modules\//.test(f) && !ign.some((re) => re.test(f)) && !otherProject(f))
    .map(rel).filter((f) => !design.has(f) && !own.has(f) && !under(f, cfg.plan?.dir || 'plans') && !under(f, cfg.archive) && !f.startsWith(`${cfg.out}/`))
    .sort();
  return model._other;
}

const first = (t) => { const s = t.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*_]/g, '').replace(/\s+/g, ' ').trim();
  const m = s.match(/^(.{20,}?[.!?])(\s|$)/); const f = m ? m[1] : s; return f.length > 160 ? `${f.slice(0, 157)}…` : f; };

/** A doc's headings, like an item's outline: [{ label, depth, file, line, anchor, link, words, first }]. */
export function otherOutline(model, file) {
  let text; try { text = fs.readFileSync(path.join(model.cfg.root, file), 'utf8'); } catch { return null; }
  const lines = text.split('\n'), out = [];
  let cur = null, inF = false, para = [];
  const flushPara = () => { if (cur && !cur.first && para.length) cur.first = first(para.join(' ')); para = []; };
  let i0 = lines[0]?.trim() === '---' ? lines.findIndex((l, i) => i > 0 && l.trim() === '---') + 1 : 0;
  for (let i = i0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*(```|~~~)/.test(l)) inF = !inF;
    const h = !inF && l.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (h) { flushPara(); cur = { label: h[2].replace(/`/g, ''), depth: h[1].length, file, line: i + 1, anchor: slug(h[2].replace(/`/g, '')), words: 0, first: '' }; out.push(cur); continue; }
    if (!cur) { cur = { label: '(before the first heading)', depth: 0, file, line: i + 1, anchor: '', words: 0, first: '' }; out.push(cur); }
    cur.words += l.split(/\s+/).filter(Boolean).length;
    if (inF || /^\s*(\||<|!\[|>)/.test(l) || !l.trim()) flushPara(); else para.push(l.replace(/^\s*([-*+]|\d+\.)\s+/, ''));
  }
  flushPara();
  return out.filter((e) => e.words || e.depth).map((e) => ({ ...e, link: `${e.file}${e.anchor ? `#${e.anchor}` : ''}` }));
}

/** An other doc named by a path (from `cwd`, or from the docs root), as the docs-root path otherFiles uses; else null. */
export function findOther(model, q, cwd = process.cwd()) {
  if (!q || !/\.(md|markdown)$/i.test(q)) return null;
  const list = otherFiles(model), root = real(model.cfg.root);
  for (const abs of [path.resolve(cwd, q), path.resolve(model.cfg.root, q)]) {
    const r = path.relative(root, real(abs)).split(path.sep).join('/');
    if (list.includes(r)) return r;
  }
  return null;
}

/** One line per doc for the tour: { file, title, first, words }. */
export function otherSummary(model) {
  return otherFiles(model).map((f) => {
    const o = otherOutline(model, f) || [];
    const title = o.find((e) => e.depth)?.label || path.posix.basename(f);
    return { file: f, title, first: o.find((e) => e.first)?.first || '', words: o.reduce((n, e) => n + e.words, 0) };
  });
}
