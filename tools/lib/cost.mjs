// What keeping the docs up costs (@change-cost), from git: per change, how many files it touched and how many lines,
// split into the design (items, their parts, plans, settings; the generated index left out), the project's other docs, the code and the
// rest; how often a code change also changed the design; and the newer half of the changes against the older.
// Read-only; one git log.
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { CODE } from './roots.mjs';

const KINDS = ['design', 'docs', 'code', 'other'];
const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };

/** Each commit as { hash, day, subject, files: { design, docs, code, other }, lines: { … } }, newest first. */
function changes(model, last) {
  const { cfg } = model;
  let top;
  try { top = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: cfg.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
  let log;
  try { log = execFileSync('git', ['log', '-n', String(last), '--no-merges', '--numstat', '--format=@@%h%x09%as%x09%s'], { cwd: top, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }); } catch { return []; }
  const root = real(cfg.root), rel = (f) => path.relative(root, path.join(real(top), f)).split(path.sep).join('/');
  const design = new Set(model.all.flatMap((it) => [it.file, ...(it.parts || []).map((p) => p.file)]));
  for (const f of [cfg.questions, cfg.file && path.relative(root, real(cfg.file))]) if (f) design.add(path.posix.normalize(f));
  const index = cfg.index && path.posix.normalize(cfg.index); // generated: no one writes it, so it costs nothing
  const plans = `${path.posix.normalize(cfg.plan?.dir || 'plans')}/`;
  const kind = (f) => {
    const r = rel(f.replace(/\{([^}]*) => ([^}]*)\}/, '$2').replace(/^.* => /, '')); // a rename counts where it went
    if (design.has(r) || r.startsWith(plans)) return 'design';
    if (/\.(md|markdown)$/i.test(r)) return 'docs';
    return CODE.has(path.posix.extname(r).slice(1).toLowerCase()) ? 'code' : 'other';
  };
  const out = [];
  for (const block of log.split('@@').filter(Boolean)) {
    const [head, ...rest] = block.split('\n');
    const [hash, day, subject] = head.split('\t');
    const c = { hash, day, subject, files: { design: 0, docs: 0, code: 0, other: 0 }, lines: { design: 0, docs: 0, code: 0, other: 0 } };
    for (const l of rest.filter(Boolean)) {
      const [a, d, f] = l.split('\t'); if (!f) continue;
      if (index && rel(f) === index) continue;
      const k = kind(f);
      c.files[k]++; c.lines[k] += (+a || 0) + (+d || 0); // a binary file counts as a file, with no lines
    }
    if (KINDS.some((k) => c.files[k])) out.push(c);
  }
  return out;
}

function summary(cs) {
  const n = cs.length || 1, sum = (f) => cs.reduce((s, c) => s + f(c), 0);
  const per = (k, what) => Math.round((10 * sum((c) => c[what][k])) / n) / 10;
  const withCode = cs.filter((c) => c.files.code), inStep = withCode.filter((c) => c.files.design);
  const codeLines = sum((c) => c.lines.code), designLines = sum((c) => c.lines.design);
  return {
    changes: cs.length, from: cs.at(-1)?.day || null, to: cs[0]?.day || null,
    files: Object.fromEntries([...KINDS.map((k) => [k, per(k, 'files')]), ['all', Math.round((10 * sum((c) => KINDS.reduce((s, k) => s + c.files[k], 0))) / n) / 10]]),
    lines: Object.fromEntries(KINDS.map((k) => [k, Math.round(per(k, 'lines'))])),
    designPer100Code: codeLines ? Math.round((100 * designLines) / codeLines) : null,
    codeChanges: withCode.length, inStep: inStep.length,
  };
}

/** { format, last, all: summary, newer, older, changes } or null outside git. */
export function cost(model, { last = 50 } = {}) {
  const cs = changes(model, last);
  if (!cs) return null;
  const half = Math.floor(cs.length / 2);
  return { format: 'anaxi/1', last, all: summary(cs), newer: half >= 5 ? summary(cs.slice(0, half)) : null, older: half >= 5 ? summary(cs.slice(half)) : null,
    changes: cs.map((c) => ({ hash: c.hash, day: c.day, subject: c.subject, files: c.files, lines: c.lines })) };
}

/** One line for the tour. */
export function costLine(c) {
  if (!c?.all.changes) return null;
  const a = c.all;
  return `per change, over the last ${a.changes}: ${a.files.all} files (${a.files.design} design, ${a.files.docs} other docs, ${a.files.code} code)${a.codeChanges ? `; ${a.inStep} of ${a.codeChanges} code changes also changed the design` : ''} (anaxi cost)`;
}

export function costText(c) {
  if (!c) return 'Not a git repo: nothing to measure.';
  const a = c.all;
  if (!a.changes) return 'No commits yet: nothing to measure.';
  const out = [`What each change touched, over the last ${a.changes} (${a.from} → ${a.to}):`,
    `  files:  ${a.files.all} a change: ${a.files.design} design, ${a.files.docs} other docs, ${a.files.code} code, ${a.files.other} other`,
    `  lines:  design ${a.lines.design}, other docs ${a.lines.docs}, code ${a.lines.code} a change${a.designPer100Code != null ? ` (design: ${a.designPer100Code} lines per 100 of code)` : ''}`];
  if (a.codeChanges) out.push(`  in step: ${a.inStep} of ${a.codeChanges} changes to the code also changed the design (${Math.round((100 * a.inStep) / a.codeChanges)}%)`);
  if (c.newer && c.older) {
    const n = c.newer, o = c.older;
    out.push(`  lately: the newer ${n.changes} against the older ${o.changes}: ${n.files.all} files a change against ${o.files.all}, ${n.files.design} design files against ${o.files.design}${n.designPer100Code != null && o.designPer100Code != null ? `, design ${n.designPer100Code} lines per 100 of code against ${o.designPer100Code}` : ''}`);
  }
  out.push('', 'Design: items, their parts, plans and anaxi.json (the generated index isn\'t counted). Other docs: markdown outside the design, which Anaxi doesn\'t keep up to date. --last N for more or fewer changes.');
  return out.join('\n');
}
