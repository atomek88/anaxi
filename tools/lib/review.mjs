// Reviewing the overseer's changes (@overseer): the person judges items, not a branch. Each job is one commit on
// anaxi/upkeep; review lists them with the code that moved each one, `review @id` puts that code change beside the
// design change, merge cherry-picks a job onto the current branch, drop removes it and records it so it isn't redone.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { settings } from './overseer.mjs';
import { BRANCH, jobsOn, worktree, lock, unlock } from './pass.mjs';
import { appendLedger, ledgerHistory, readLedger } from './ledger.mjs';

const git = (cwd, args, input) => execFileSync('git', args, { cwd, encoding: 'utf8', input, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }, stdio: [input == null ? 'ignore' : 'pipe', 'pipe', 'pipe'], maxBuffer: 1 << 28 });
const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
const top = (cfg) => real(git(cfg.root, ['rev-parse', '--show-toplevel']).trim());

/** What one job commit says about itself: its reason, the commits that moved it, the head it judged, its files. */
function detail(cwd, sha) {
  const body = git(cwd, ['log', '-1', '--format=%B', sha]);
  const [, ...rest] = body.split('\n\n');
  const from = (body.match(/^From \d+ commits?: (.+)$/m) || [])[1]?.split(/\s+/).filter(Boolean) || [];
  const judged = (body.match(/^Anaxi-Overseer: \S+ \S+ (\S+)/m) || [])[1] || null;
  const reason = rest.find((p) => p.trim() && !/^From \d+ commit/.test(p) && !/^Anaxi-Overseer:/.test(p))?.trim() || '';
  const files = git(cwd, ['show', '--format=', '--name-only', sha]).split('\n').filter(Boolean);
  const stat = git(cwd, ['show', '--format=', '--numstat', sha]).split('\n').filter(Boolean).reduce((n, l) => n + (+l.split('\t')[0] || 0) + (+l.split('\t')[1] || 0), 0);
  return { reason, from, judged, files, lines: stat };
}

/** The waiting jobs: [{ id, verdict, sha, reason, from, judged, files, lines, stale }] (stale: the item's design
 *  changed on the followed branch after the job was cut; merge refuses it, the next pass redoes it). */
export function waiting(cfg) {
  const s = settings(cfg), t = top(cfg);
  let applied; // jobs already merged onto the followed branch (the same change): gone at the next pass's rebase
  try { applied = git(t, ['cherry', s.follow, BRANCH]).split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2)); } catch { return []; }
  const ledger = readLedger(cfg.root); // merged or dropped since the job was cut (a merge with nothing left to change)
  return jobsOn(t, s.follow).filter((j) => !applied.some((a) => a.startsWith(j.sha)) && !(['merged', 'dropped'].includes(ledger.get(j.id)?.verdict) && ledger.get(j.id).at >= j.at)).map((j) => {
    const d = detail(t, j.sha);
    let stale = false;
    if (d.judged && d.files.length) try { stale = !!git(t, ['log', '-1', '--format=%h', `${d.judged}..${s.follow}`, '--', ...d.files]).trim(); } catch {}
    return { ...j, ...d, stale };
  });
}

/** Items dropped twice with no merge between: [{ id, files }], with what would stop it. */
export function dropHints(cfg) {
  const h = ledgerHistory(cfg.root), out = [];
  for (const id of [...new Set(h.map((e) => e.id))]) {
    const mine = h.filter((e) => e.id === id && ['dropped', 'merged'].includes(e.verdict));
    if (mine.length >= 2 && mine[0].verdict === 'dropped' && mine[1].verdict === 'dropped') out.push({ id, hint: `dropped twice: if these changes don't matter for ${id}, add its noisy files to nudges.drift.ignore, give it a contract: narrower than code:, or raise nudges.drift for the project` });
  }
  return out;
}

export function review(cfg) {
  const jobs = waiting(cfg);
  return { format: 'anaxi/1', branch: BRANCH, jobs, hints: dropHints(cfg) };
}

const short = (j) => j.verdict === 'holds' ? 'verify only' : `${j.lines} line${j.lines === 1 ? '' : 's'} in ${j.files.join(', ')}`;

export function reviewText(r) {
  if (!r.jobs.length) return `Nothing waiting on ${r.branch}.${r.hints.length ? `\n${r.hints.map((h) => `  ${h.id}: ${h.hint}`).join('\n')}` : ''}`;
  const out = [`${r.jobs.length} waiting on ${r.branch}:`];
  for (const j of r.jobs) out.push(`  ${j.id.padEnd(16)} ${(j.stale ? 'stale' : j.verdict).padEnd(10)} ${short(j).padEnd(34)} from ${j.from.length} commit${j.from.length === 1 ? '' : 's'}${j.reason ? ` · ${j.reason.split('\n')[0].slice(0, 70)}` : ''}`);
  for (const h of r.hints) out.push(`  ${h.id}: ${h.hint}`);
  out.push('', `anaxi overseer review @id (the code beside the design) · merge @id · drop @id --why "…" · merge --all · merge --holds${r.jobs.some((j) => j.stale) ? ' · a stale job is redone by the next pass' : ''}`);
  return out.join('\n');
}

/** One job, the code change beside the design change. code: the hunks too. */
export function reviewOne(cfg, id, { code = false } = {}) {
  const t = top(cfg), j = waiting(cfg).find((x) => x.id === id);
  if (!j) return null;
  let codeStat = '', hunks = '';
  if (j.from.length) {
    try { codeStat = git(t, ['show', '--format=%h %s', '--stat=100', ...j.from.slice(0, 12)]).trim(); } catch {}
    if (code) try { hunks = git(t, ['show', '--format=%h %s', '-U2', ...j.from.slice(0, 12)]).trim(); } catch {}
  }
  const design = git(t, ['show', '--format=', '-U1', j.sha]).trim();
  return { ...j, codeStat, hunks, design };
}

export function reviewOneText(j) {
  if (!j) return 'No such job waiting (anaxi overseer review lists them).';
  return [`${j.id} · ${j.stale ? 'stale (its design changed since: merge refuses it; the next pass redoes it)' : j.verdict} · job ${j.sha}${j.judged ? ` · judged at ${j.judged}` : ''}`,
    '', `The code that moved it (${j.from.length} commit${j.from.length === 1 ? '' : 's'}):`, j.codeStat || '  (none named)',
    ...(j.hunks ? ['', j.hunks] : ['', `  (the hunks: anaxi overseer review ${j.id} --code)`]),
    '', 'Its change to the design:', j.design || '  (none: it only verifies)',
    '', `Why: ${j.reason || '—'}`, '', `merge ${j.id} · drop ${j.id} --why "…"`].join('\n');
}

/** Merge jobs onto the current branch as one commit (one test round, however many jobs), through the project's own
 *  hooks: [{ id, ok, why }]. which: ids, 'all' or 'holds'. Each job's change is applied without the generated index
 *  (the pre-commit hook writes it). A job that doesn't apply, or a commit the hooks refuse, leaves the tree as it was. */
export function merge(cfg, which, { said = null } = {}) {
  const t = top(cfg), jobs = waiting(cfg), out = [];
  const pick = which === 'all' ? jobs : which === 'holds' ? jobs.filter((j) => j.verdict === 'holds') : jobs.filter((j) => which.includes(j.id));
  for (const id of Array.isArray(which) ? which : []) if (!jobs.some((j) => j.id === id)) out.push({ id, ok: false, why: 'no such job waiting' });
  if (git(t, ['diff', '--cached', '--name-only']).trim()) return [...out, ...pick.map((j) => ({ id: j.id, ok: false, why: 'staged changes: commit or unstage them first' }))];
  let head = null; try { head = git(t, ['rev-parse', '--short', 'HEAD']).trim(); } catch {}
  const index = cfg.index ? path.relative(t, path.resolve(cfg.root, cfg.index)).split(path.sep).join('/') : null;
  const applied = [], bodies = [];
  const dirtyAtStart = new Set(git(t, ['status', '--porcelain']).split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, ''))); // before anything is applied
  for (const j of pick) {
    if (j.stale) { out.push({ id: j.id, ok: false, why: 'stale: its design changed since; the next pass redoes it' }); continue; }
    const files = j.files.filter((f) => f !== index);
    if (!files.length) { appendLedger(cfg.root, [{ id: j.id, verdict: 'merged', sha: head || j.judged }]); out.push({ id: j.id, ok: true, empty: true }); continue; } // changes nothing
    if (!applied.some((x) => x.id === j.id) && files.some((f) => dirtyAtStart.has(f))) { out.push({ id: j.id, ok: false, why: `uncommitted changes to ${files.filter((f) => dirtyAtStart.has(f)).join(', ')}` }); continue; }
    const patch = git(t, ['diff', `${j.sha}~1`, j.sha, '--', ...files]);
    try { git(t, ['apply', '--index', '--3way', '-'], patch); }
    catch (e) {
      try { git(t, ['checkout', 'HEAD', '--', ...files]); git(t, ['reset', '-q', 'HEAD', '--', ...files]); } catch {}
      appendLedger(cfg.root, [{ id: j.id, verdict: 'stale', sha: j.judged }]);
      out.push({ id: j.id, ok: false, why: `doesn't apply here any more: left as it was; the next pass redoes it (${String(e.stderr || e.message).trim().split('\n')[0]})` }); continue;
    }
    if (!git(t, ['diff', '--cached', '--name-only', '--', ...files]).trim()) { appendLedger(cfg.root, [{ id: j.id, verdict: 'merged', sha: head || j.judged }]); out.push({ id: j.id, ok: true, empty: true }); continue; } // already true here
    applied.push(j); bodies.push(git(t, ['log', '-1', '--format=%B', j.sha]).trimEnd());
  }
  if (!applied.length) return out;
  const reasons = bodies.map((b, i) => `- ${applied[i].id}: ${(b.split('\n\n')[1] || '').trim().split('\n')[0]}`);
  const subject = applied.length === 1 ? bodies[0].split('\n')[0] : `anaxi overseer: ${applied.length} design updates (${applied.map((j) => j.id).slice(0, 4).join(' ')}${applied.length > 4 ? ' …' : ''})`;
  const msg = `${subject}\n\n${applied.length === 1 ? (bodies[0].split('\n\n')[1] || '').trim() : reasons.join('\n')}${said ? `\n\nMerged on the person's word: "${said}"` : ''}\n\n${applied.map((j) => `Anaxi-Overseer: ${j.id} merged ${j.judged}`).join('\n')}\n`;
    try {
    execFileSync('git', ['commit', '-q', '-F', '-'], { cwd: t, input: msg, encoding: 'utf8', env: { ...process.env, ANAXI_OVERSEER: '1', GIT_OPTIONAL_LOCKS: '0' }, stdio: ['pipe', 'pipe', 'pipe'] }); // the project's hooks run; its own commit starts no pass
  } catch (e) { // the hooks refused it (a secret scan, a check): nothing lands, the jobs stay waiting
    const all = applied.flatMap((j) => j.files.filter((f) => f !== index));
    try { git(t, ['reset', '-q', 'HEAD', '--', ...all]); git(t, ['checkout', '--', ...all]); } catch {}
    const why = `your pre-commit hook refused the merge, so nothing landed: ${String(e.stderr || e.stdout || e.message).trim().split('\n').filter(Boolean).slice(-1)[0]?.slice(0, 120)}`;
    return [...out, ...applied.map((j) => ({ id: j.id, ok: false, why }))];
  }
  appendLedger(cfg.root, applied.map((j) => ({ id: j.id, verdict: 'merged', sha: head || j.judged })));
  return [...out, ...applied.map((j) => ({ id: j.id, ok: true }))];
}

/** Drop jobs from anaxi/upkeep and record it: [{ id, ok, why }]. */
export function drop(cfg, ids, { why = '' } = {}) {
  const s = settings(cfg), jobs = waiting(cfg), out = [];
  const gone = jobs.filter((j) => ids.includes(j.id));
  for (const id of ids) if (!gone.some((j) => j.id === id)) out.push({ id, ok: false, why: 'no such job waiting' });
  if (!gone.length) return out;
  if (!lock(cfg)) return [...out, ...gone.map((j) => ({ id: j.id, ok: false, why: 'a pass is running: try again when it ends' }))];
  try {
    const w = worktree(cfg, s.follow), keep = jobsOn(w.wt, w.head).filter((j) => !ids.includes(j.id));
    git(w.wt, ['reset', '-q', '--hard', w.head]);
    for (const j of keep) git(w.wt, ['-c', 'user.name=anaxi overseer', '-c', 'user.email=overseer@anaxi', 'cherry-pick', '--allow-empty', '--keep-redundant-commits', j.sha]);
    for (const j of gone) { appendLedger(cfg.root, [{ id: j.id, verdict: 'dropped', sha: j.judged }], `anaxi overseer: dropped ${j.id}${why ? `: ${why}` : ''}`); out.push({ id: j.id, ok: true }); }
  } finally { unlock(cfg); }
  return out;
}

/** After a pass, only with "apply": "auto": holds land on the followed branch, as one commit, when it's checked out
 *  in the main tree, nothing is staged and the item's files are clean; otherwise (and by default) they wait for
 *  review like any job. Never in CI. */
export function landHolds(cfg) {
  const s = settings(cfg);
  if (process.env.CI || s.apply !== 'auto') return [];
  const t = top(cfg);
  let branch = null; try { branch = git(t, ['rev-parse', '--abbrev-ref', 'HEAD']).trim(); } catch {}
  if (branch !== s.follow) return [];
  const idx = path.resolve(t, git(t, ['rev-parse', '--git-path', 'index.lock']).trim());
  if (fs.existsSync(idx)) return []; // git is busy here (a commit, a rebase): the holds wait for the next pass
  return merge(cfg, 'holds').filter((r) => r.ok);
}

