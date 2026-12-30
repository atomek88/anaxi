#!/usr/bin/env node
// anaxi overseer (@overseer, experimental): keeps the design up after each commit, for code the coding agent left
// behind. Nothing here runs unless the project's anaxi.json turns it on, except --dry and --setup.
//
//   anaxi overseer --dry [--json]              the jobs a pass would cut now, their sizes, what it skips and why
//   anaxi overseer --dry --replay N [--json]   the last N commits on the followed branch, as if it had been on
//   anaxi overseer --once [--json]             one pass: its changes wait on anaxi/upkeep (holds land directly)
//   anaxi overseer review [@id] [--code]       the waiting changes; one of them, its code change beside its design change
//   anaxi overseer merge @id… | --all | --holds [--said "…"]   onto the current branch
//   anaxi overseer drop @id… [--why "…"]       off anaxi/upkeep, and not redone until new code
//   anaxi overseer prompt @id                  the job as the overseer would give it, for an agent to do in a session with the person
//   anaxi overseer --setup [--agent CMD] [--triage CMD] [--follow BRANCH] [--edit items|all] [--apply approve|auto]
//                          [--ci github] [--no-hook] [--test]
//   anaxi overseer                             the watcher: a pass after the followed branch moves (--install: at login)
//   anaxi overseer --once --wait | --kick      what the post-commit hook runs: wait for the debounce, then a pass
//   anaxi overseer --once --pr                 in CI: then push anaxi/upkeep and the ledger, and open or update a PR
import { loadConfig } from './lib/config.mjs';
import { evaluate } from './lib/engine.mjs';
import { dry, dryText, replay, replayText, settings, findJobs } from './lib/overseer.mjs';
import { agentPrompt } from './lib/pass.mjs';
import { drift, bundle, bundleContracts } from './lib/git.mjs';
import { runPass, BRANCH } from './lib/pass.mjs';
import { review, reviewText, reviewOne, reviewOneText, merge, drop, landHolds } from './lib/review.mjs';
import { setup, kick, debounce, watch, install, uninstall } from './lib/oversee-setup.mjs';
import { lock } from './lib/pass.mjs';
import { REF } from './lib/ledger.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
const sub = argv[0] && !argv[0].startsWith('--') ? argv[0] : null;
const ids = argv.filter((a) => /^@[\w-]+$/.test(a));
const die = (msg, code = 2) => { console.error(`anaxi overseer: ${msg}`); process.exit(code); };

process.env.GIT_OPTIONAL_LOCKS = '0'; // in the background beside someone's commit: never take the index lock just to read
if (flag('kick')) { // the post-commit hook: settings only, no model of the docs, nothing printed
  try { kick(loadConfig(opt('dir') || process.cwd())); } catch {}
  process.exit(0);
}
let model;
try { model = evaluate(loadConfig(opt('dir') || process.cwd())); } catch (e) { die(e.message); }

if (flag('help') || sub === 'help') {
  console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1).filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'));
} else if (flag('dry')) {
  const n = opt('replay');
  if (n != null && !(+n > 0)) die('--replay takes a number of commits');
  const r = n != null ? replay(model, +n) : dry(model);
  if (!r) die('not a git repo: nothing to oversee');
  console.log(flag('json') ? JSON.stringify(r, null, 2) : n != null ? replayText(r) : dryText(r));
} else if (flag('setup')) {
  const r = setup(model.cfg, { agent: opt('agent'), triage: opt('triage'), follow: opt('follow'), ci: opt('ci'), hook: !flag('no-hook'), test: flag('test'), edit: opt('edit'), apply: opt('apply') });
  if (flag('json')) console.log(JSON.stringify({ format: 'anaxi/1', ...r }, null, 2));
  else {
    for (const l of r.lines) console.log(`${l.what.padEnd(8)} ${l.text}`);
    if (r.ok) { console.log('\nWhat it would have done here:'); console.log(replayText(replay(evaluate(loadConfig(opt('dir') || process.cwd())), 20))); console.log('\nanaxi overseer --dry: what it would do now · anaxi doctor: that it is set up right'); }
  }
  process.exitCode = r.ok ? 0 : 1;
} else if (flag('install') || flag('uninstall')) {
  const r = flag('install') ? install(model.cfg) : uninstall(model.cfg);
  console.log(r.ok ? `${flag('install') ? 'installed' : 'removed'} ${r.file}` : `anaxi overseer: ${r.why}`);
  process.exitCode = r.ok ? 0 : 1;
} else if (flag('once')) {
  if (flag('wait') && !(await debounce(model.cfg, lock))) process.exit(0); // another pass is waiting: it sees this commit
  const r = runPass(model.cfg);
  if (r.ok && !flag('pr')) for (const m of landHolds(model.cfg)) { const j = r.jobs.find((x) => x.id === m.id); if (j) j.landed = true; }
  if (r.ok && flag('pr')) r.pr = pullRequest(model.cfg);
  if (flag('json')) console.log(JSON.stringify({ format: 'anaxi/1', ...r }, null, 2));
  else {
    if (r.error) console.log(`anaxi overseer: ${r.error}`);
    for (const m of r.mechanical) console.log(`  ${m}`);
    for (const j of r.jobs) console.log(`  ${j.id.padEnd(16)} ${j.verdict.padEnd(10)} ${j.landed ? 'checked, on the current branch' : j.reason || ''}`);
    const n = r.jobs.filter((j) => j.ok && !j.landed).length + r.mechanical.length, landed = r.jobs.filter((j) => j.landed).length, rej = r.jobs.filter((j) => !j.ok).length;
    if (!r.error) console.log(r.jobs.length || r.mechanical.length ? [n && `${n} change${n === 1 ? '' : 's'} waiting on ${BRANCH} (anaxi overseer review)`, landed && `${landed} checked on the current branch`, rej && `${rej} rejected (logged)`, r.held && `${r.held} held for the next pass`].filter(Boolean).join('; ') : `Nothing to do${r.held ? ` (${r.held} held: the daily cap)` : ''}.`);
  }
  process.exitCode = r.ok ? 0 : 1;
} else if (sub === 'review') {
  const one = ids[0] ? reviewOne(model.cfg, ids[0], { code: flag('code') }) : null;
  if (ids[0] && !one) die(`${ids[0]}: no such change waiting (anaxi overseer review lists them)`, 1);
  const r = one || review(model.cfg);
  console.log(flag('json') ? JSON.stringify(r, null, 2) : one ? reviewOneText(one) : reviewText(r));
} else if (sub === 'prompt') { // the break-fix: the same job, done by the session's agent with the person in the loop
  const f = findJobs(model), j = ids[0] && (f?.jobs.concat(f.held) || []).find((x) => x.id === ids[0]);
  const it = ids[0] && model.byId.get(ids[0]);
  if (!it) die(`${ids[0] || 'prompt'}: give an item, e.g. anaxi overseer prompt @engine (anaxi overseer --dry lists the jobs)`);
  const s = settings(model.cfg), files = [it.file, ...(it.parts || []).map((p) => p.file)].filter((x, i, a) => a.indexOf(x) === i);
  let top = model.cfg.root; try { top = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: model.cfg.root, encoding: 'utf8' }).trim(); } catch {}
  const text = agentPrompt({ id: it.id, bundle: bundle(model, it, drift(model, it), bundleContracts(model, it, { words: s.words }), { words: s.words }) }, files.map((f) => path.relative(fs.realpathSync(top), path.join(fs.realpathSync(model.cfg.root), f)) || f));
  console.log(`${j ? '' : `(${it.id} isn't a job right now: this is its check anyway)\n`}${text.replace(/^End your reply with one line: .*$/m, 'Then tell the person what you changed and why, in a few lines, and commit it with the code or on its own; or, if it holds, run anaxi verify ' + it.id + ' --by agent.')}`);
} else if (sub === 'merge' || sub === 'drop') {
  const which = sub === 'merge' && flag('all') ? 'all' : sub === 'merge' && flag('holds') ? 'holds' : ids;
  if (Array.isArray(which) && !which.length) die(`${sub} takes @id…${sub === 'merge' ? ', --all or --holds' : ''}`);
  const r = sub === 'merge' ? merge(model.cfg, which, { said: opt('said') || null }) : drop(model.cfg, which, { why: opt('why') || '' });
  if (flag('json')) console.log(JSON.stringify({ format: 'anaxi/1', [sub === 'merge' ? 'merged' : 'dropped']: r }, null, 2));
  else for (const x of r) console.log(`  ${x.id.padEnd(16)} ${x.ok ? (sub === 'merge' ? 'merged' : 'dropped') : `not ${sub === 'merge' ? 'merged' : 'dropped'}: ${x.why}`}`);
  process.exitCode = r.every((x) => x.ok) ? 0 : 1;
} else if (!sub && !argv.some((a) => a.startsWith('--') && a !== '--dir')) {
  console.log(`anaxi overseer: watching ${model.cfg.root} (Ctrl-C stops it)`);
  await watch(model.cfg, () => { const r = runPass(model.cfg); if (r.ok) landHolds(model.cfg); });
} else {
  die('anaxi overseer [--dry [--replay N] | --once | --setup | --install | --uninstall | review | merge | drop | prompt @id] (anaxi overseer --help)');
}

/** CI: push anaxi/upkeep and the ledger, then open the pull request, or update its body. */
function pullRequest(cfg) {
  const g = (args) => execFileSync('git', args, { cwd: cfg.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const r = review(cfg);
  if (!r.jobs.length) return { opened: false, why: 'nothing waiting' };
  g(['push', '-f', 'origin', BRANCH]); try { g(['push', '-f', 'origin', REF]); } catch {}
  const body = `The Anaxi overseer's changes to the design, one commit per item. Merge the ones that hold; close the PR or drop items with \`anaxi overseer drop @id\`.\n\n\`\`\`\n${reviewText(r)}\n\`\`\``;
  const base = settings(cfg).follow;
  const view = spawnSync('gh', ['pr', 'view', BRANCH, '--json', 'number,state'], { cwd: cfg.root, encoding: 'utf8' });
  const open = view.status === 0 && JSON.parse(view.stdout).state === 'OPEN';
  const res = spawnSync('gh', open ? ['pr', 'edit', BRANCH, '--body', body] : ['pr', 'create', '--head', BRANCH, '--base', base, '--title', `anaxi overseer: ${r.jobs.length} design change${r.jobs.length > 1 ? 's' : ''}`, '--body', body], { cwd: cfg.root, encoding: 'utf8' });
  return { opened: res.status === 0, updated: open, why: res.status === 0 ? null : (res.stderr || '').trim().split('\n')[0] };
}
