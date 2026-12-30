// The overseer (@overseer): which built items the code left behind, cut into bounded jobs, one per item. This file is
// the part that needs no model: finding the work, the dry run and the replay. A job is an item whose code changed
// since it was checked, in commits that didn't also change its design (the author followed through) and don't carry
// `Anaxi: no-design-impact`, past the threshold or on a contract: path; shared files are one job each.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { itemsForFile, dependents } from './engine.mjs';
import { globRe } from './config.mjs';
import { drift, bundle, bundleContracts } from './git.mjs';
import { readLedger } from './ledger.mjs';
import { coverage } from './coverage.mjs';

const SHARED = 3; // a file in more built items than this is shared code (as keepup.mjs)
const SHORT = 600; // words in a triage bundle
const ASSUMED = 0.33; // the share of jobs triage sends on, until the log says
const count = (s) => s.split(/\s+/).filter(Boolean).length;
const git = (cfg, args) => execFileSync('git', args, { cwd: cfg.root, encoding: 'utf8', env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 });
const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
const ms = (d) => { const m = String(d ?? '10m').match(/^(\d+)\s*([smhd]?)$/); return m ? +m[1] * { s: 1e3, m: 6e4, h: 36e5, d: 864e5, '': 6e4 }[m[2]] : 6e5; };

/** The overseer's settings, with defaults. */
export function settings(cfg) {
  const o = cfg.overseer || {};
  let follow = o.follow;
  if (!follow) {
    try { follow = git(cfg, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']).trim().replace(/^origin\//, ''); } catch {}
    if (!follow) for (const b of ['main', 'master']) { try { git(cfg, ['rev-parse', '--verify', '-q', `refs/heads/${b}`]); follow = b; break; } catch {} }
  }
  return { enabled: o.enabled === true, agent: o.agent || null, triage: o.triage || o.agent || null, follow: follow || 'main',
    apply: o.apply || 'approve', edit: o.edit === 'all' ? 'all' : 'items', debounce: ms(o.debounce), maxJobs: o.maxJobs ?? 6, maxRuns: o.maxRuns ?? 20, words: o.words ?? 3000 };
}

/** Where the overseer keeps its state, in the repo's .git (shared by its worktrees): { dir, log }, or null outside git. */
export function stateDir(cfg) {
  try { const d = path.join(path.resolve(cfg.root, git(cfg, ['rev-parse', '--git-common-dir']).trim()), 'anaxi-overseer'); return { dir: d, log: `${d}.log` }; } catch { return null; }
}

/** The log's JSON lines, oldest first ([] with none). */
export function readLog(cfg) {
  const s = stateDir(cfg);
  if (!s || !fs.existsSync(s.log)) return [];
  return fs.readFileSync(s.log, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
}

/** The share of triaged jobs sent on to the agent, from the log: { rate, known }. */
export function escalation(cfg) {
  const t = readLog(cfg).filter((r) => r.tier === 'triage' && r.verdict);
  return t.length >= 5 ? { rate: t.filter((r) => r.verdict !== 'holds').length / t.length, known: true } : { rate: ASSUMED, known: false };
}

/** The local day of a time (the log's `at` is UTC; the cap is per local day). */
export const localDay = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** Model runs logged today, by the local clock. */
export function runsToday(cfg) { const t = localDay(); return readLog(cfg).filter((r) => r.tier && r.wordsIn != null && r.at && localDay(r.at) === t).length; }


/** Triage's short bundle: the drift line, the diff stat, the first hunks, the headings of the item's sections. */
export function shortBundle(model, it, d, words = SHORT) {
  const heads = (it.sections || []).filter((s) => s.heading).map((s) => `${s.heading}${s.level ? ` (${s.level})` : ''}`);
  const full = bundle(model, it, d, `Sections: ${heads.join(' · ') || '—'}`, { words });
  const cut = full.split('## What it must still do')[0], w = cut.split(/\s+/);
  return `${w.length > words ? `${w.slice(0, words).join(' ')} …` : cut.trim()}\n\nSections of ${it.id}: ${heads.join(' · ') || '—'}`;
}

/** Commits since `sha` on HEAD, as abbreviated shas (all of HEAD's when sha is gone or null). */
function since(cfg, sha) {
  if (!sha) return null;
  try { return new Set(git(cfg, ['rev-list', '--abbrev-commit', `${sha}..HEAD`]).split('\n').filter(Boolean)); } catch { return null; }
}

/**
 * The work a pass would do now, with no model: { head, branch, follow, jobs, held, skipped, settings }. Each job:
 * { id, kind: item | shared, why, commits, code: { commits, added, removed, files }, words: { triage, agent } } (a
 * shared job has file and ids). skipped: [{ id, why }]. Ordered (over the threshold and contracts first, then by how
 * many items use it) and cut at maxJobs; the rest are held.
 */
export function findJobs(model, { words = true } = {}) {
  const { cfg } = model, s = settings(cfg), ledger = readLedger(cfg.root);
  let head = null, branch = null;
  try { head = git(cfg, ['rev-parse', '--short', 'HEAD']).trim(); branch = git(cfg, ['rev-parse', '--abbrev-ref', 'HEAD']).trim(); } catch { return null; }
  const t = cfg.nudges?.drift || {}, cMax = t.commits ?? 5, lMax = t.lines ?? 200;
  const builtCount = new Map(), sharedFile = (f) => {
    if (!builtCount.has(f)) builtCount.set(f, itemsForFile(model, f).filter((x) => x.built === 'yes' && x.lifecycle === 'current').length);
    return builtCount.get(f) > SHARED;
  };
  const builtItems = model.items.filter((x) => x.built === 'yes' && x.lifecycle === 'current');
  const named = (x, f) => (x.codePaths || []).some((p) => path.posix.normalize(p) === f);
  const elsewhere = new Map(), byNameElsewhere = (it, f) => { // only through a folder here, and by name in another item
    const k = `${it.key}\0${f}`;
    if (!elsewhere.has(k)) elsewhere.set(k, !named(it, f) && builtItems.some((x) => x !== it && named(x, f)));
    return elsewhere.get(k);
  };
  const jobs = [], skipped = [], shared = new Map();
  for (const it of model.items.filter((x) => x.built === 'yes' && x.lifecycle === 'current')) {
    const id = it.id || it.title, d = drift(model, it);
    if (!d) { skipped.push({ id, why: 'no baseline (built: with no day, or not committed)' }); continue; }
    if (d.side === 'none') continue;
    if (d.side === 'design') { skipped.push({ id, why: 'design changed after the code (N23): the coding agent\'s' }); continue; }
    const contract = (it.contract || []).map((c) => path.posix.normalize(path.posix.join(path.posix.dirname(it.file), c)));
    const inContract = (f) => contract.some((p) => f === p || f.startsWith(`${p.replace(/\/$/, '')}/`) || (/[*?]/.test(p) && globRe(p).test(f)));
    const seen = ledger.get(id)?.verdict === 'stale' ? null : ledger.get(id), after = since(cfg, seen?.sha);
    const designShas = new Set(d.design.ownShas || d.design.shas); // the page itself, or an anchored part's section: not a README it links to
    let followed = 0, ledgered = 0;
    const behind = d.code.byCommit.filter((c) => {
      if (designShas.has(c.sha)) { followed++; return false; }
      if (after && !after.has(c.sha)) { ledgered++; return false; }
      return true;
    });
    const own = { commits: 0, added: 0, removed: 0, files: new Map(), contract: new Set(), shas: [] };
    for (const c of behind) {
      let counted = false;
      for (const f of c.files) {
        if (byNameElsewhere(it, f.file) && !inContract(f.file)) continue; // the item that names it follows it
        if (inContract(f.file)) own.contract.add(f.file);
        else if (sharedFile(f.file)) {
          if (!shared.has(f.file)) shared.set(f.file, { ids: new Set(), commits: new Set(), lines: 0 });
          const sh = shared.get(f.file); sh.ids.add(id); if (!sh.commits.has(c.sha)) sh.lines += f.lines; sh.commits.add(c.sha); continue;
        }
        counted = true; own.files.set(f.file, (own.files.get(f.file) || 0) + f.lines); own.added += f.lines;
      }
      if (counted) { own.commits++; own.shas.push(c.sha); }
    }
    const lines = own.added, over = own.commits >= cMax || lines >= lMax, hit = own.contract.size > 0;
    if (!behind.length) {
      skipped.push({ id, why: ledgered ? `already judged at ${seen.sha} (${seen.verdict})`
        : followed ? `code and design changed together (${followed} commit${followed > 1 ? 's' : ''}): followed through` : d.code.skipped.length ? `Anaxi: no-design-impact (${d.code.skipped.length} commit${d.code.skipped.length > 1 ? 's' : ''})` : 'only uncommitted changes' });
      continue;
    }
    if (!own.commits && !hit) continue; // only shared files: the shared job covers it
    if (!over && !hit) { skipped.push({ id, why: `${own.commits} commit${own.commits === 1 ? '' : 's'}, ${lines} lines: under the threshold (${cMax} commits, ${lMax} lines)` }); continue; }
    const files = [...own.files.entries()].sort((a, b) => b[1] - a[1]).map(([f]) => f);
    jobs.push({ id, kind: 'item', why: hit ? 'contract' : 'over', contract: [...own.contract], commits: own.shas,
      code: { commits: own.commits, lines, files: files.slice(0, 10) }, users: dependents(model, it).length, it, d });
  }
  const sharedAfter = since(cfg, ledger.get('shared')?.sha); // commits the last shared job already looked at are left out
  if (sharedAfter) for (const [f, sh] of shared) { sh.commits = new Set([...sh.commits].filter((c) => sharedAfter.has(c))); if (!sh.commits.size) shared.delete(f); }
  if (shared.size) { // one shared job a pass: every shared file that moved, and the items each may touch
    const files = [...shared.entries()].sort((a, b) => b[1].lines - a[1].lines);
    const ids = [...new Set(files.flatMap(([, sh]) => [...sh.ids]))], commits = [...new Set(files.flatMap(([, sh]) => [...sh.commits]))];
    jobs.push({ kind: 'shared', id: 'shared', why: 'shared', ids, commits, files: files.map(([file, sh]) => ({ file, ids: [...sh.ids], lines: sh.lines })),
      code: { commits: commits.length, lines: files.reduce((n, [, sh]) => n + sh.lines, 0), files: files.map(([f]) => f).slice(0, 10) }, users: -1 });
  }
  // new code no item covers, since the last coverage pass (or the last 20 commits): one job a folder, an item drafted
  // from the code as /anaxi:adopt does. Straight to the agent: there's nothing to triage.
  if ((cfg.code?.roots || []).length) {
    let base = ledger.get('coverage')?.sha || null;
    if (!base || !since(cfg, base)) { try { base = git(cfg, ['rev-list', '--max-count=1', '--skip=20', 'HEAD']).trim() || null; } catch {} }
    if (!base) try { base = git(cfg, ['rev-list', '--max-parents=0', 'HEAD']).trim().split('\n').at(-1); } catch {}
    let cov = null; try { cov = base ? coverage(model, { since: base }) : null; } catch {}
    for (const f of cov?.folders || []) jobs.push({ kind: 'coverage', id: `coverage:${f.folder}`, why: 'uncovered', folder: f.folder, files: f.files, nearest: f.nearest, since: base, commits: [], code: { commits: 0, lines: f.lines, files: f.files.slice(0, 10) }, users: -2 });
  }
  const rank = (j) => (j.why === 'contract' ? 0 : j.why === 'over' ? 1 : j.why === 'uncovered' ? 2 : 3);
  jobs.sort((a, b) => rank(a) - rank(b) || b.users - a.users || b.code.lines - a.code.lines);
  for (const j of jobs) {
    if (!words) { j.words = null; continue; }
    if (j.kind === 'coverage') { j.words = { triage: 0, agent: Math.min(s.words, 300 + j.files.reduce((n, f) => { try { return n + count(fs.readFileSync(path.join(cfg.root, f), 'utf8')); } catch { return n; } }, 0)) }; continue; }
    if (j.kind === 'shared') { // each file's stat and first hunks, with the titles of the items it may touch, cut at twice a short bundle
      let diff = ''; try { diff = git(cfg, ['diff', '-U1', `${j.commits.at(-1)}~1`, head, '--', ...j.files.map((f) => f.file)]); } catch {}
      const heads = j.ids.map((x) => model.byId.get(x)).filter(Boolean).map((x) => `${x.id} ${x.title}`).join('\n');
      j.words = { triage: Math.min(SHORT * 2, count(diff) + count(heads) + 40), agent: 0 };
    } else j.words = { triage: count(shortBundle(model, j.it, j.d)), agent: count(bundle(model, j.it, j.d, bundleContracts(model, j.it, { words: s.words }), { words: s.words })) };
  }
  for (const j of jobs) { delete j.it; delete j.d; }
  let top = null; try { top = real(git(cfg, ['rev-parse', '--show-toplevel']).trim()); } catch {}
  return { format: 'anaxi/1', head, branch, follow: s.follow, top, rootAbs: real(cfg.root), jobs: jobs.slice(0, s.maxJobs), held: jobs.slice(s.maxJobs), skipped, settings: s };
}

/** --dry: the jobs, their sizes, the runs it would take, and today's use of the cap. */
export function dry(model) {
  const f = findJobs(model);
  if (!f) return null;
  const e = escalation(model.cfg), items = f.jobs.filter((j) => j.kind === 'item'), drafts = f.jobs.filter((j) => j.kind === 'coverage');
  const triageWords = f.jobs.reduce((n, j) => n + (j.words?.triage || 0), 0);
  const itemMax = items.reduce((n, j) => n + (j.words?.agent || 0), 0), draftWords = drafts.reduce((n, j) => n + (j.words?.agent || 0), 0);
  const likely = Math.round(items.length * e.rate);
  return { ...f, runs: { triage: f.jobs.some((j) => j.kind !== 'coverage') ? 1 : 0, agentMax: items.length + drafts.length, agentLikely: likely + drafts.length, today: runsToday(model.cfg), cap: f.settings.maxRuns },
    words: { triage: triageWords, agentMax: itemMax + draftWords, agentLikely: (items.length ? Math.round((itemMax / items.length) * likely) : 0) + draftWords }, escalation: e };
}

/** A docs-root path as the person sees it: from the repo's top. */
const shown = (r, f) => (r.top ? path.relative(r.top, path.join(r.rootAbs, f)).split(path.sep).join('/') : f);
const tok = (w) => Math.round(w * 1.3).toLocaleString('en');
const n = (x, one, many = `${one}s`) => `${x} ${x === 1 ? one : many}`;

export function dryText(r) {
  if (!r) return 'Not a git repo: nothing to oversee.';
  const out = [`anaxi overseer --dry   (from ${r.head} on ${r.branch}${r.branch !== r.follow ? `; a pass follows ${r.follow}, so this is what it would see after a merge` : ''})`];
  if (!r.jobs.length) out.push('Nothing to do: no model run. Every built item is in step, followed through, left out, or under the threshold.');
  else {
    out.push(`Would run: ${r.runs.triage ? `1 triage run (${n(r.jobs.filter((j) => j.kind !== 'coverage').length, 'job')}, ${r.words.triage.toLocaleString('en')} words in ≈ ${tok(r.words.triage)} tokens), then` : 'no triage run,'} up to ${n(r.runs.agentMax, 'agent run')} (${r.words.agentMax.toLocaleString('en')} words in)`);
    if (r.runs.agentMax) out.push(`  likely ${n(r.runs.agentLikely, 'agent run')}, ≈ ${tok(r.words.agentLikely)} tokens (${r.escalation.known ? `from the log: ${Math.round(r.escalation.rate * 100)}% go on from triage` : `${Math.round(r.escalation.rate * 100)}% assumed until there is a log`})`);
    out.push('', 'Jobs, in order:');
    r.jobs.forEach((j, i) => out.push(`  ${String(i + 1).padStart(2)} ${j.id.padEnd(16)} ${j.kind === 'coverage'
      ? `${n(j.files.length, 'new file')} no item covers (${j.files.slice(0, 2).map((f) => shown(r, f)).join(', ')}${j.files.length > 2 ? ` +${j.files.length - 2}` : ''})${j.nearest.length ? `, nearest ${j.nearest.join(' ')}` : ''}: draft an item   agent ${j.words.agent} w`
      : j.kind === 'shared'
      ? `${n(j.files.length, 'shared file')} (${j.files.slice(0, 2).map((f) => shown(r, f.file)).join(', ')}${j.files.length > 2 ? ` +${j.files.length - 2}` : ''}; ${n(j.code.commits, 'commit')}, ${j.code.lines} lines): triage names which of ${n(j.ids.length, 'item')} changed   triage ${j.words.triage} w`
      : `${n(j.code.commits, 'commit')}, ${j.code.lines} lines in ${j.code.files.slice(0, 2).map((f) => shown(r, f)).join(', ')}${j.code.files.length > 2 ? ` +${j.code.files.length - 2}` : ''}${j.contract.length ? `; contract ${j.contract.map((f) => shown(r, f)).join(', ')}` : ''}   ${j.why === 'contract' ? 'contract' : 'over threshold'}   triage ${j.words.triage} w · agent ${j.words.agent} w`}`));
  }
  if (r.held.length) out.push(`Held for the next pass (maxJobs ${r.settings.maxJobs}): ${r.held.map((j) => j.id).join(', ')}`);
  if (r.skipped.length) { out.push('', 'Skipped (no model run):'); for (const s of r.skipped) out.push(`  ${s.id.padEnd(16)} ${s.why}`); }
  out.push('', `Today: ${r.runs.today} of ${r.runs.cap} runs used.${r.settings.enabled ? '' : ' Not enabled: anaxi overseer --setup turns it on.'}${r.settings.agent ? '' : ' No model command set.'}`);
  return out.join('\n');
}

/**
 * --replay N: the last N commits on `follow`, oldest first, grouped into passes by the debounce, as if the overseer
 * had run after each; uses the items as they are now. { commits, from, to, passes, withWork, jobs, sharedJobs,
 * triageRuns, agentRuns, words, skipped: { followed, trailer, under }, cappedDays, escalation }.
 */
export function replay(model, last = 50) {
  const { cfg } = model, s = settings(cfg), e = escalation(cfg);
  let top, log;
  try { top = real(git(cfg, ['rev-parse', '--show-toplevel']).trim()); } catch { return null; }
  const ref = (() => { try { git(cfg, ['rev-parse', '--verify', '-q', s.follow]); return s.follow; } catch { return 'HEAD'; } })();
  try { log = git(cfg, ['log', ref, '-n', String(last), '--first-parent', '--no-merges', '--numstat', '--format=@@%h%x09%ct%x09%(trailers:key=Anaxi,valueonly,separator=%x1f)']); } catch { return null; }
  const root = real(cfg.root), rel = (f) => path.relative(root, path.join(top, f.replace(/\{([^}]*) => ([^}]*)\}/, '$2').replace(/^.* => /, ''))).split(path.sep).join('/');
  const commits = log.split('@@').filter(Boolean).map((b) => {
    const [head, ...rest] = b.split('\n'), [sha, ct, tr = ''] = head.split('\t');
    return { sha, at: +ct * 1000, trailers: tr.split('\x1f').filter(Boolean), files: rest.filter(Boolean).map((l) => { const [a, d, f] = l.split('\t'); return { file: rel(f), lines: (+a || 0) + (+d || 0) }; }).filter((f) => f.file) };
  }).reverse();
  const t = cfg.nudges?.drift || {}, cMax = t.commits ?? 5, lMax = t.lines ?? 200;
  const built = model.items.filter((x) => x.built === 'yes' && x.lifecycle === 'current');
  const docsOf = new Map(built.map((it) => [it.key, new Set([it.file])])); // the page itself: a whole-file part (a README) changing too says nothing
  const forFile = new Map(), itemsOf = (f) => { if (!forFile.has(f)) forFile.set(f, itemsForFile(model, f).filter((x) => built.includes(x))); return forFile.get(f); };
  const left = (trs, id) => trs.some((x) => { const m = x.trim().match(/^no-design-impact\b(.*)$/i); if (!m) return false; const ids = m[1].match(/@[\w-]+/g); return !ids || ids.includes(id); });
  const acc = new Map(), r = { commits: commits.length, from: null, to: null, passes: 0, withWork: 0, jobs: 0, sharedJobs: 0, triageRuns: 0, agentRuns: 0, words: 0, skipped: { followed: 0, trailer: 0, under: 0 }, cappedDays: [], escalation: e, follow: ref };
  const day = (ms2) => localDay(ms2), runsByDay = new Map();
  let pending = [], sharedPass = new Set();
  const endPass = (at) => {
    r.passes++;
    const due = [...acc.entries()].filter(([, a]) => a.commits >= cMax || a.lines >= lMax || a.contract).map(([k]) => k);
    const jobs = [...due, ...(sharedPass.size ? ['shared:'] : [])];
    sharedPass = new Set();
    const taken = jobs.slice(0, s.maxJobs);
    for (const k of taken) acc.delete(k);
    if (!taken.length) return;
    r.withWork++; r.triageRuns++;
    const items = taken.filter((k) => !k.startsWith('shared:')).length, agent = Math.round(items * e.rate);
    r.jobs += items; r.sharedJobs += taken.length - items; r.agentRuns += agent;
    r.words += taken.length * SHORT + agent * s.words;
    const d = day(at); runsByDay.set(d, (runsByDay.get(d) || 0) + 1 + agent);
  };
  for (let i = 0; i < commits.length; i++) {
    const c = commits[i];
    for (const it of built) {
      const docs = docsOf.get(it.key), codeFiles = c.files.filter((f) => itemsOf(f.file).includes(it));
      if (!codeFiles.length) continue;
      if (c.files.some((f) => docs.has(f.file))) { r.skipped.followed++; acc.delete(it.key); continue; }
      if (left(c.trailers, it.id)) { r.skipped.trailer++; continue; }
      const contract = (it.contract || []).map((p) => path.posix.normalize(path.posix.join(path.posix.dirname(it.file), p)));
      const a = acc.get(it.key) || { commits: 0, lines: 0, contract: false };
      let counted = false;
      for (const f of codeFiles) {
        if (!(it.codePaths || []).some((p) => path.posix.normalize(p) === f.file) && built.some((x) => x !== it && (x.codePaths || []).some((p) => path.posix.normalize(p) === f.file))) continue; // named by another item
        if (contract.some((p) => f.file === p || f.file.startsWith(`${p.replace(/\/$/, '')}/`))) { a.contract = true; continue; }
        if (itemsOf(f.file).length > SHARED) { sharedPass.add(f.file); continue; }
        a.lines += f.lines; counted = true;
      }
      if (counted) a.commits++;
      if (counted || a.contract) acc.set(it.key, a);
    }
    const next = commits[i + 1];
    if (!next || next.at - c.at > s.debounce) endPass(c.at);
  }
  r.skipped.under = acc.size;
  r.from = commits[0] ? day(commits[0].at) : null; r.to = commits.at(-1) ? day(commits.at(-1).at) : null;
  r.cappedDays = [...runsByDay.entries()].filter(([, x]) => x > s.maxRuns).map(([d]) => d);
  return { format: 'anaxi/1', ...r };
}

export function replayText(r) {
  if (!r) return 'Not a git repo: nothing to replay.';
  if (!r.commits) return 'No commits to replay.';
  return [`Over the last ${n(r.commits, 'commit')} on ${r.follow} (${r.from} → ${r.to}), with the items as they are now, it would have:`,
    `  run ${n(r.passes, 'pass', 'passes')}: ${r.passes - r.withWork} with no model run, ${r.withWork} with work`,
    `  cut ${n(r.jobs, 'item job')} and ${n(r.sharedJobs, 'shared job')}`,
    `  used ${n(r.triageRuns, 'triage run')} + about ${n(r.agentRuns, 'agent run')} (≈ ${tok(r.words)} tokens in, at most)`,
    `  needed no model for ${r.skipped.followed} item-changes followed through in the same commit and ${r.skipped.trailer} left out by the trailer; ${n(r.skipped.under, 'item')} still under the threshold at the end`,
    r.cappedDays.length ? `  hit the daily cap on ${r.cappedDays.join(', ')}` : '  stayed under the daily cap',
    `  (agent runs from ${r.escalation.known ? 'the log\'s' : 'an assumed'} ${Math.round(r.escalation.rate * 100)}% of jobs going on from triage; a replay can't know the verdicts)`].join('\n');
}
