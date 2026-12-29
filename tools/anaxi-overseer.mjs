#!/usr/bin/env node
// anaxi overseer (@overseer, experimental): keeps the design up after each commit, for code the coding agent left
// behind. Built so far: the dry run, and one pass.
//
//   anaxi overseer --dry [--json]              the jobs a pass would cut now, their sizes, what it skips and why
//   anaxi overseer --dry --replay N [--json]   the last N commits on the followed branch, as if it had been on
//   anaxi overseer --once [--json]             one pass: its changes wait on anaxi/upkeep (holds land directly)
//   anaxi overseer review [@id] [--code]       the waiting changes; one of them, its code change beside its design change
//   anaxi overseer merge @id… | --all | --holds [--said "…"]   onto the current branch
//   anaxi overseer drop @id… [--why "…"]       off anaxi/upkeep, and not redone until new code
import { loadConfig } from './lib/config.mjs';
import { evaluate } from './lib/engine.mjs';
import { dry, dryText, replay, replayText } from './lib/overseer.mjs';
import { runPass, BRANCH } from './lib/pass.mjs';
import { review, reviewText, reviewOne, reviewOneText, merge, drop, landHolds } from './lib/review.mjs';

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
const sub = argv[0] && !argv[0].startsWith('--') ? argv[0] : null;
const ids = argv.filter((a) => /^@[\w-]+$/.test(a));
const die = (msg, code = 2) => { console.error(`anaxi overseer: ${msg}`); process.exit(code); };

let model;
try { model = evaluate(loadConfig(opt('dir') || process.cwd())); } catch (e) { die(e.message); }

if (flag('dry')) {
  const n = opt('replay');
  if (n != null && !(+n > 0)) die('--replay takes a number of commits');
  const r = n != null ? replay(model, +n) : dry(model);
  if (!r) die('not a git repo: nothing to oversee');
  console.log(flag('json') ? JSON.stringify(r, null, 2) : n != null ? replayText(r) : dryText(r));
} else if (flag('once')) {
  const r = runPass(model.cfg);
  if (r.ok) for (const m of landHolds(model.cfg)) { const j = r.jobs.find((x) => x.id === m.id); if (j) j.landed = true; }
  if (flag('json')) console.log(JSON.stringify({ format: 'anaxi/1', ...r }, null, 2));
  else {
    if (r.error) console.log(`anaxi overseer: ${r.error}`);
    for (const m of r.mechanical) console.log(`  ${m}`);
    for (const j of r.jobs) console.log(`  ${j.id.padEnd(16)} ${j.verdict.padEnd(10)} ${j.landed ? 'checked, on the current branch' : j.reason || ''}`);
    if (!r.error) console.log(r.jobs.length || r.mechanical.length ? `${r.jobs.length + r.mechanical.length} change${r.jobs.length + r.mechanical.length === 1 ? '' : 's'} on ${BRANCH}${r.held ? `; ${r.held} held for the next pass` : ''}` : `Nothing to do${r.held ? ` (${r.held} held: the daily cap)` : ''}.`);
  }
  process.exitCode = r.ok ? 0 : 1;
} else if (sub === 'review') {
  const one = ids[0] ? reviewOne(model.cfg, ids[0], { code: flag('code') }) : null;
  if (ids[0] && !one) die(`${ids[0]}: no such change waiting (anaxi overseer review lists them)`, 1);
  const r = one || review(model.cfg);
  console.log(flag('json') ? JSON.stringify(r, null, 2) : one ? reviewOneText(one) : reviewText(r));
} else if (sub === 'merge' || sub === 'drop') {
  const which = sub === 'merge' && flag('all') ? 'all' : sub === 'merge' && flag('holds') ? 'holds' : ids;
  if (Array.isArray(which) && !which.length) die(`${sub} takes @id…${sub === 'merge' ? ', --all or --holds' : ''}`);
  const r = sub === 'merge' ? merge(model.cfg, which, { said: opt('said') || null }) : drop(model.cfg, which, { why: opt('why') || '' });
  if (flag('json')) console.log(JSON.stringify({ format: 'anaxi/1', [sub === 'merge' ? 'merged' : 'dropped']: r }, null, 2));
  else for (const x of r) console.log(`  ${x.id.padEnd(16)} ${x.ok ? (sub === 'merge' ? 'merged' : 'dropped') : `not ${sub === 'merge' ? 'merged' : 'dropped'}: ${x.why}`}`);
  process.exitCode = r.every((x) => x.ok) ? 0 : 1;
} else {
  die('built so far (experimental): --dry [--replay N], --once, review, merge, drop');
}
