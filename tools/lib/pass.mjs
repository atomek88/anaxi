// One overseer pass (@overseer): in its own worktree at the followed branch's head, the mechanical part (no model),
// then the jobs findJobs cuts, one triage run for all of them, one agent run per job that triage sends on, the
// checks on what the agent wrote, one commit per job on anaxi/upkeep, a verdict per job in the ledger, a line per run
// in the log. The model is whatever command the project set (`overseer.agent`, `overseer.triage`): it reads the
// prompt on stdin and edits files in the folder it runs in.
import fs from 'node:fs';
import os from 'node:os';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.mjs';
import { evaluate, itemsForFile } from './engine.mjs';
import { closeReport, planOpen } from './plan.mjs';
import { outline } from './read.mjs';
import { drift, bundle, bundleContracts } from './git.mjs';
import { findJobs, shortBundle, settings, stateDir, runsToday } from './overseer.mjs';
import { appendLedger } from './ledger.mjs';

export const BRANCH = 'anaxi/upkeep';
const TOOLS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TIMEOUT = 10 * 60 * 1000, STALE = 30 * 60 * 1000;
const count = (s) => String(s || '').split(/\s+/).filter(Boolean).length;
const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
// git exports GIT_DIR, GIT_INDEX_FILE and the like to hooks: a pass the post-commit hook started must not inherit them
const ENV = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_(DIR|INDEX_FILE|WORK_TREE|PREFIX|OBJECT_DIRECTORY|COMMON_DIR)$/.test(k))), ANAXI_OVERSEER: '1', NO_COLOR: '1', GIT_OPTIONAL_LOCKS: '0' }; // never take the index lock just to read (a commit may be running)
const sh = (cwd, args, input) => execFileSync('git', ['-c', 'user.name=anaxi overseer', '-c', 'user.email=overseer@anaxi', ...args], { cwd, encoding: 'utf8', input, env: ENV, stdio: [input == null ? 'ignore' : 'pipe', 'pipe', 'pipe'], maxBuffer: 1 << 28 });
const check = (root, args) => spawnSync('node', [path.join(TOOLS, 'anaxi-check.mjs'), ...args, '--dir', root], { encoding: 'utf8', env: ENV });

// ------------------------------------------------------------------ the lock and the log

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** Take the lock: true, or false when a live pass holds it (a dead or 30-minute-old lock is taken over). */
export function lock(cfg) {
  const s = stateDir(cfg); fs.mkdirSync(s.dir, { recursive: true });
  const file = path.join(s.dir, 'lock');
  try {
    const l = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (l.pid !== process.pid && alive(l.pid) && Date.now() - l.start < STALE) return false;
  } catch {}
  fs.writeFileSync(file, JSON.stringify({ pid: process.pid, start: Date.now() }));
  return true;
}
export function unlock(cfg) { try { fs.rmSync(path.join(stateDir(cfg).dir, 'lock')); } catch {} }

export function log(cfg, entry) {
  const s = stateDir(cfg);
  fs.mkdirSync(path.dirname(s.log), { recursive: true });
  fs.appendFileSync(s.log, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
}

// ------------------------------------------------------------------ the worktree

/** Where the pass's worktree lives: outside .git, because agent CLIs refuse to write there (Claude Code does). In the
 *  user's cache, one per repo: $XDG_CACHE_HOME or ~/.cache, then anaxi/overseer/<repo name>-<hash>/. */
export function worktreeDir(top) {
  const base = process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache');
  return path.join(base, 'anaxi', 'overseer', `${path.basename(top)}-${createHash('sha1').update(top).digest('hex').slice(0, 8)}`);
}

/** The worktree on anaxi/upkeep, rebased on `follow`'s head: { wt, root (the docs root in it), rebuilt, lost }. */
export function worktree(cfg, follow) {
  const top = real(sh(cfg.root, ['rev-parse', '--show-toplevel']).trim()), wt = worktreeDir(top);
  const head = sh(top, ['rev-parse', follow]).trim();
  let exists = true; try { sh(top, ['rev-parse', '--verify', '-q', `refs/heads/${BRANCH}`]); } catch { exists = false; }
  if (!fs.existsSync(path.join(wt, '.git'))) {
    try { sh(top, ['worktree', 'prune']); } catch {}
    sh(top, ['worktree', 'add', '-q', '-f', wt, ...(exists ? [BRANCH] : ['-b', BRANCH, head])]);
  }
  sh(wt, ['checkout', '-q', '-f', BRANCH]); sh(wt, ['reset', '-q', '--hard']); sh(wt, ['clean', '-qfd']); // a pass that died may have left it detached
  let rebuilt = false, lost = [];
  if (exists) {
    try { sh(wt, ['rebase', '-q', head]); } catch { // the waiting jobs no longer apply: start again from the head
      try { sh(wt, ['rebase', '--abort']); } catch {}
      lost = jobsOn(wt, head); sh(wt, ['reset', '-q', '--hard', head]); rebuilt = true;
    }
  }
  return { wt, top, head: head.slice(0, 12), root: path.join(wt, path.relative(top, real(cfg.root))), rebuilt, lost };
}

/** The job commits waiting on the branch: [{ sha, at, id, verdict, subject }], oldest first. */
export function jobsOn(cwd, base) {
  let out = ''; try { out = sh(cwd, ['log', '--reverse', '--format=%h%x09%ct%x09%s%x09%(trailers:key=Anaxi-Overseer,valueonly,separator=%x1f)', `${base}..${BRANCH}`]); } catch {}
  return out.split('\n').filter(Boolean).map((l) => { const [sha, ct, subject, tr = ''] = l.split('\t'); const [id, verdict] = (tr.split('\x1f')[0] || '').trim().split(/\s+/); return { sha, at: +ct, subject, id, verdict }; }).filter((j) => j.id);
}

// ------------------------------------------------------------------ the prompts

export function triagePrompt(jobs) {
  return ['You check whether this project\'s design docs still describe its code, for Anaxi. For each job below, the code',
    'changed since the item\'s design was last checked, and the change didn\'t touch the design. Read each one and answer',
    'with exactly one line per job and nothing else:',
    '  @id holds        the design still describes what the code does',
    '  @id fact         a name, path, count or similar the design states is now wrong',
    '  @id behaviour    what the code does changed in a way the design should say, or a decision is involved',
    '  @id unsure       you can\'t tell from this',
    'For the shared job: `shared @a @b` naming the items whose design the change may alter, or `shared none`.', '',
    ...jobs.map((j) => `---\n## Job ${j.id}\n\n${j.prompt}`)].join('\n');
}

export function agentPrompt(j, files, readOnly = []) {
  return [`You keep this project's design docs in step with its code, for Anaxi. The item ${j.id} is built, and its code`,
    'changed since its design was last checked. Below is everything you need: what changed in the code, the design as it',
    'is, and what it must still do. Change the design only as these rules allow, then stop:',
    `- Edit only: ${files.join(', ')}.`,
    ...(readOnly.length ? [`- Read, never edit: ${readOnly.join(', ')} (the project's own docs this item points at). If a line there is now wrong, say which in a proposed question on the item.`] : []),
    '- Never write a key, token, password or other secret, real or made up, nor an example that looks like one: write <redacted>.',
    '- The shape, contracts, build notes and as-built notes (D2 and deeper): bring them in line with what the code does',
    '  now, as close as you can tell from the code. Mark a line you changed with `→ from code <today\'s date>` where it fits.',
    '- A choice someone should make (not just what the code does): add an unchecked question to the item\'s open questions,',
    '  `- [ ] D2 · <the question>? → proposed: <your proposal>`. Never change the why or the what (D0, D1): if they no',
    '  longer fit, propose the change as a question.',
    '- Only when a person already gave the answer, and you can quote their exact words from a commit message or a doc',
    '  in this repo: `→ decided: <their name> <date> (<where>, recorded by the overseer): "<their exact words>"`.',
    '- Never change depth, target, risk, code, uses or built marks, or a question already decided.',
    '- If the design still holds after all, change nothing.',
    'End your reply with one line: `REASON: <one sentence on what you changed and why>`.', '', j.bundle].join('\n');
}

const TRIAGE = /^\s*[-*]?\s*`?(@[\w-]+)`?\s*[:\-–]?\s*(holds|fact|behaviou?r|unsure)\b/i;

/** The verdicts in triage's answer: Map(id → verdict), and the items the shared job names. Lines that don't parse are
 *  left out, so those jobs count as unsure. */
export function parseTriage(text) {
  const verdicts = new Map(); let shared = null;
  for (const l of String(text || '').split('\n')) {
    const m = l.match(TRIAGE);
    if (m) { if (!verdicts.has(m[1])) verdicts.set(m[1], m[2].toLowerCase().replace('behavior', 'behaviour')); continue; }
    const s = l.match(/^\s*[-*]?\s*`?shared(?::\S*)?`?\s*[:\-–]?\s*(.*)$/i);
    if (s && shared == null) shared = /^none\b/i.test(s[1].trim()) ? [] : s[1].match(/@[\w-]+/g) || [];
  }
  return { verdicts, shared };
}

// ------------------------------------------------------------------ the checks on what the agent wrote

// anything that looks like a credential, real or made up: never committed (the project's own hook may not catch it).
// Prefixes match only at the start of a word: `task-agent-…` in a link is not an `sk-` key.
export const SECRET = /((?<![A-Za-z0-9_-])sk-(ant-)?[A-Za-z0-9_-]{20,}|(?<![A-Za-z0-9])AKIA[0-9A-Z]{16}|(?<![A-Za-z0-9])gh[pousr]_[A-Za-z0-9]{30,}|(?<![A-Za-z0-9])github_pat_[A-Za-z0-9_]{30,}|(?<![A-Za-z0-9])xox[abprs]-[A-Za-z0-9-]{10,}|(?<![A-Za-z0-9])AIza[0-9A-Za-z_-]{35}|-----BEGIN [A-Z ]*PRIVATE KEY-----|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|\b(api[_-]?key|secret|token|passw(or)?d|client[_-]?secret)\b\s*["']?\s*[:=]\s*["']?[A-Za-z0-9_\-\/+=]{16,})/i;
/** The first added line in the tree's changes that looks like a secret, or null. */
export function secretIn(wt) {
  let d = ''; try { d = sh(wt, ['diff', '-U0', 'HEAD']); } catch {}
  let untracked = []; try { untracked = sh(wt, ['ls-files', '--others', '--exclude-standard']).split('\n').filter(Boolean); } catch {}
  const lines = [...d.split('\n').filter((l) => /^\+[^+]/.test(l)).map((l) => l.slice(1)), ...untracked.flatMap((f) => { try { return fs.readFileSync(path.join(wt, f), 'utf8').split('\n'); } catch { return []; } })];
  return lines.find((l) => SECRET.test(l)) || null;
}

const FIELDS = ['depth', 'target', 'risk', 'built'];
const marks = (it) => JSON.stringify({ ...Object.fromEntries(FIELDS.map((f) => [f, it?.fm?.[f] ?? it?.[f] ?? null])), code: it?.codePaths || [], uses: (it?.uses || []).map((u) => u.raw || u.item?.id) });

/** null when the agent's edit may be committed, else why not. `before`: the model before the run. */
export function checkEdit(before, wtRoot, wt, j, files) {
  const changed = sh(wt, ['status', '--porcelain']).split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, ''));
  const rel = (f) => path.relative(wt, path.join(wtRoot, f)).split(path.sep).join('/');
  const allowed = new Set(files.map(rel));
  const outside = changed.filter((f) => !allowed.has(f));
  if (outside.length) return `edited outside the item: ${outside.slice(0, 3).join(', ')}`;
  if (!changed.length) return null;
  const secret = secretIn(wt); if (secret) return `wrote something that looks like a secret (never committed): ${secret.trim().slice(0, 24)}…`;
  const after = evaluate(loadConfig(wtRoot));
  const newErrors = after.errors.filter((e) => !before.errors.includes(e));
  if (newErrors.length) return `anaxi check: ${newErrors[0]}`;
  const a = after.byId.get(j.id), b = before.byId.get(j.id);
  if (!a) return 'the item no longer parses';
  if (marks(a) !== marks(b)) return 'changed a mark it may not (depth, target, risk, built, code or uses)';
  const diff = sh(wt, ['diff', '-U0', '--', ...files.map(rel)]);
  const removed = diff.split('\n').filter((l) => /^-[^-]/.test(l) && (/→ decided:/.test(l) || /^-\s*- \[x\]/i.test(l)));
  if (removed.length) return 'changed a question already decided';
  // each added line with where it landed, so the section it's in decides what it may be
  const added = [];
  let file = null, at = 0;
  for (const l of diff.split('\n')) {
    if (l.startsWith('+++ ')) { file = l.slice(6); continue; }
    const h = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)/); if (h) { at = +h[1]; continue; }
    if (/^\+/.test(l) && !l.startsWith('+++')) { if (l.slice(1).trim()) added.push({ text: l.slice(1), file, line: at }); at++; }
    else if (/^ /.test(l)) at++;
  }
  const sections = outline(after, a).map((e) => ({ ...e, path: path.relative(wt, path.join(wtRoot, e.file)).split(path.sep).join('/') }));
  const texts = new Map(), linesOf = (f) => { if (!texts.has(f)) { try { texts.set(f, fs.readFileSync(path.join(wt, f), 'utf8').split('\n')); } catch { texts.set(f, []); } } return texts.get(f); };
  const levelAt = (x) => { // the nearest lead-in (**Shape.**) or heading at or above the line; lead-ins can share a paragraph
    const mine = sections.filter((e) => e.path === x.file), ls = linesOf(x.file);
    for (let i = x.line - 1; i >= 0; i--) {
      const m = ls[i]?.match(/^\s*(?:#{1,6}\s+(.+?)\s*$|\*\*([^*]+?)\.?\*\*)/); if (!m) continue;
      const label = (m[1] || m[2] || '').replace(/[.:]$/, '').trim().toLowerCase();
      const e = mine.find((y) => String(y.label || '').toLowerCase() === label); if (e) return e.level;
    }
    const s = mine.filter((e) => e.line <= x.line).at(-1); return s ? s.level : 'D0';
  };
  for (const x of added) {
    const l = x.text, lv = levelAt(x);
    if (/→ decided:/.test(l)) {
      if (/\(agent\)/.test(l) && !/decide: person/.test(l)) continue;
      const q = l.match(/recorded by the overseer\):\s*"([^"]{8,})"/);
      if (!q) return `records an answer without a quote: ${l.trim().slice(0, 80)}`;
      if (!quoted(wt, q[1])) return `records an answer whose words aren't in a commit message or a doc: "${q[1].slice(0, 60)}"`;
      continue;
    }
    if (/^\s*- \[ \] .*→ proposed:/.test(l)) continue;
    if (/^\s*(#{1,6}\s*|\*\*)Open questions\.?(\*\*)?\s*$/i.test(l)) continue; // the heading for its first question
    if (/→ from code \d{4}-\d\d-\d\d/.test(l)) continue;
    if (!/^D[01]$/.test(lv)) continue; // the shape, contracts, build notes and the rest: the code is the evidence, edits are fine
    return `changed the ${lv === 'D0' ? 'why' : 'what'} (${lv}), which is a person's: propose it as a question instead (${l.trim().slice(0, 60)})`;
  }
  return null;
}

/** Whether a person's words appear verbatim in a commit message on HEAD or in a markdown file outside the design. */
function quoted(wt, words) {
  const w = words.replace(/\s+/g, ' ').trim();
  try { if (sh(wt, ['log', '--format=%B', '-F', `--grep=${w}`, '-n', '1']).trim()) return true; } catch {}
  try { return !!sh(wt, ['grep', '-l', '-F', w, '--', '*.md']).trim(); } catch { return false; }
}

// ------------------------------------------------------------------ coverage jobs: an item drafted for new code

/** The files' text for the prompt, cut at `words` in all. */
function sourcesOf(root, files, words) {
  const out = []; let left = words;
  for (const f of files) {
    let t = ''; try { t = fs.readFileSync(path.join(root, f), 'utf8'); } catch { continue; }
    const w = t.split(/\s+/);
    if (left <= 0) { out.push(`### ${f}\n(not shown: over the word budget)`); continue; }
    out.push(`### ${f}\n\n\`\`\`\n${w.length > left ? `${w.slice(0, left).join(' ')} …` : t.trim()}\n\`\`\``); left -= w.length;
  }
  return out.join('\n\n');
}

export function draftPrompt(j, rel, id, nearest) {
  return [`You keep this project's design docs in step with its code, for Anaxi. New code that no design item covers:`,
    ...j.files.map((f) => `- ${f}`), '',
    `An item skeleton for it is at ${rel} (${id}). Draft it from the code only, as /anaxi:adopt does, then stop:`,
    `- Edit only: ${rel}${nearest.length ? `, and, if these files belong to one of them instead, the \`code:\` mark of ${nearest.map((n) => `${n.id} (${n.file})`).join(', ')}` : ''}.`,
    '- On the tag line, add `source: code`, `built: yes (<today\'s date>)` and `code: [<the paths, relative to the item\'s file>]`, set `depth:`',
    '  to the deepest level you actually wrote, and score `risk:`.',
    '- Write what the code does (behaviour, shape, contracts) under **What.**, **Shape.** and **Contract.**, from the code.',
    '- The why, who it is for and the non-goals are a person\'s: write them as unchecked questions with proposals,',
    '  `- [ ] D0 · Why does this exist? → proposed: …`, never as settled text. Leave **Why.** saying it was drafted from code.',
    '- Never write `→ decided:`.',
    'End your reply with one line: `REASON: <one sentence on what you drafted>`.', '', '## The code', '', j.sources].join('\n');
}

const slugOf = (folder) => path.posix.basename(folder).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'module';

/** Draft one item for a coverage job: { ok, verdict: drafted | rejected, reason, newId, rel, wordsIn, wordsOut }. */
function draft(model, w, j, s, runAgent) {
  const nearest = j.nearest.map((id) => model.byId.get(id)).filter(Boolean);
  let slug = slugOf(j.folder); for (let i = 2; model.byId.has(`@${slug}`); i++) slug = `${slugOf(j.folder)}-${i}`;
  const docsDir = nearest[0] ? path.posix.dirname(nearest[0].file) : String((model.cfg.docs || [])[0] || '').split(/[*{]/)[0].replace(/\/$/, '') || '.';
  const made = check(w.root, ['new', slug, '--small', '--in', docsDir]);
  const rel = path.posix.join(docsDir, `${slug}.md`), id = `@${slug}`;
  if (made.status !== 0) return { ok: false, verdict: 'rejected', reason: `couldn't start ${rel}: ${(made.stderr || made.stdout).trim().split('\n')[0]}`, wordsIn: 0, wordsOut: 0 };
  const before = evaluate(loadConfig(w.root)), skel = fs.readFileSync(path.join(w.root, rel), 'utf8');
  const wtRel = (f) => path.relative(w.wt, path.join(w.root, f)).split(path.sep).join('/');
  const ap = draftPrompt(j, wtRel(rel), id, nearest.map((n) => ({ id: n.id, file: wtRel(n.file) }))), a = runAgent(ap);
  const reason = (a.out.match(/^REASON:\s*(.+)$/m) || [])[1]?.trim() || null;
  let untouched = false; try { untouched = fs.readFileSync(path.join(w.root, rel), 'utf8') === skel; } catch { untouched = true; }
  if (untouched) fs.rmSync(path.join(w.root, rel), { force: true }); // nothing drafted there: the files went to an existing item, or nowhere
  const why = a.ok ? checkDraft(before, w, j, untouched ? null : rel, id, nearest) : `agent: ${a.error}`;
  return { ok: !why, verdict: why ? 'rejected' : 'drafted', reason: why || reason, newId: untouched ? nearest.map((n) => n.id).join(' ') : id, rel: untouched ? 'code: of an existing item' : rel, wordsIn: count(ap), wordsOut: count(a.out) };
}

/** null when the draft may be committed, else why not. */
function checkDraft(before, w, j, rel, id, nearest) {
  const wtRel = (f) => path.relative(w.wt, path.join(w.root, f)).split(path.sep).join('/');
  const changed = sh(w.wt, ['status', '--porcelain', '-uall']).split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, ''));
  if (!rel && !changed.length) return 'drafted nothing';
  const allowed = new Set([...(rel ? [wtRel(rel)] : []), ...nearest.map((n) => wtRel(n.file))]);
  const outside = changed.filter((f) => !allowed.has(f));
  if (outside.length) return `edited outside the draft: ${outside.slice(0, 3).join(', ')}`;
  const secret = secretIn(w.wt); if (secret) return `wrote something that looks like a secret (never committed): ${secret.trim().slice(0, 24)}…`;
  const after = evaluate(loadConfig(w.root));
  const errs = after.errors.filter((e) => !before.errors.includes(e));
  if (errs.length) return `anaxi check: ${errs[0]}`;
  const it = after.byId.get(id);
  for (const n of nearest) { // only their code: may grow
    const a = after.byId.get(n.id);
    if (!a || marks({ ...a, codePaths: [] }) !== marks({ ...n, codePaths: [] })) return `changed more than the code: mark of ${n.id}`;
    if (!(n.codePaths || []).every((p) => (a.codePaths || []).includes(p))) return `removed a code: path from ${n.id}`;
    const d = sh(w.wt, ['diff', '-U0', '--', wtRel(n.file)]).split('\n').filter((l) => /^[+-][^+-]/.test(l));
    if (d.some((l) => !/code:/.test(l))) return `edited ${n.id} beyond its code: mark`;
  }
  const uncovered = j.files.filter((f) => !itemsForFile(after, f).length);
  if (uncovered.length) return `still covered by no item: ${uncovered.slice(0, 3).join(', ')}`;
  if (rel) {
    if (!it) return `${rel} no longer parses as ${id}`;
    if (it.source !== 'code') return `${id} doesn't say source: code`;
    if (it.built !== 'yes') return `${id} isn't marked built: yes`;
    const text = fs.readFileSync(path.join(w.root, rel), 'utf8');
    if (/→ decided:/.test(text)) return `${id} records a decision; a draft only proposes`;
  }
  return null;
}

// ------------------------------------------------------------------ the pass

function run(cmd, cwd, input) {
  const r = spawnSync('sh', ['-c', cmd], { cwd, input, encoding: 'utf8', env: ENV, timeout: TIMEOUT, maxBuffer: 1 << 26 });
  return { ok: r.status === 0 && !r.error, out: r.stdout || '', error: r.error ? r.error.message : r.status ? (r.stderr || '').trim().split('\n')[0] || `exit ${r.status}` : null };
}

/** Commit a job on anaxi/upkeep with the project's own hooks (its secret scan, its checks): null, or why the hook
 *  refused it, with the tree reset. Never --no-verify: what the overseer writes passes the same checks as a person's. */
function commitJob(wt, j, verdict, reason, head, extra = '') {
  sh(wt, ['add', '-A']);
  const from = j.commits.length ? `\n\nFrom ${j.commits.length} commit${j.commits.length === 1 ? '' : 's'}: ${j.commits.slice(0, 12).join(' ')}` : '';
  const body = `anaxi overseer: ${j.id} ${verdict}\n\n${reason || ''}${from}${extra}\n\nAnaxi-Overseer: ${j.id} ${verdict} ${head}\n`;
  try { sh(wt, ['commit', '-q', '-F', '-'], body); return null; } catch (e) {
    try { sh(wt, ['reset', '-q', '--hard']); sh(wt, ['clean', '-qfd']); } catch {}
    return `the project's pre-commit hook refused it: ${String(e.stderr || e.stdout || e.message).trim().split('\n').filter(Boolean).slice(-1)[0]?.slice(0, 120) || 'no reason given'}`;
  }
}

/**
 * One pass. { ok, head, mechanical, jobs: [{ id, verdict, ok, reason }], held, error }. Without `agent` it does the
 * mechanical part, and fails (logged) when there are jobs.
 */
export function runPass(cfg, { pass = Date.now().toString(36) } = {}) {
  const s = settings(cfg), out = { ok: true, pass, mechanical: [], jobs: [], held: 0, error: null };
  if (!lock(cfg)) return { ...out, ok: false, error: 'another pass is running' };
  try {
    let w;
    try { w = worktree(cfg, s.follow); } catch (e) { throw new Error(`worktree: ${(e.stderr || e.message).toString().trim().split('\n')[0]}`); }
    out.head = w.head;
    if (w.rebuilt) appendLedger(cfg.root, w.lost.map((j) => ({ id: j.id, verdict: 'rejected', sha: w.head })), 'anaxi overseer: the waiting jobs no longer applied');
    // 1. mechanical, no model: plans whose last box is ticked are closed (the index is left to the pre-commit hook)
    let model = evaluate(loadConfig(w.root));
    for (const p of model.plans.filter((x) => x.status === 'active' && x.total && x.done === x.total)) {
      if (planOpen(p, closeReport(model, p))) continue;
      const r = check(w.root, ['plan', 'close', p.name]);
      if (r.status === 0) { if (model.cfg.index) try { sh(w.wt, ['checkout', '--', path.relative(w.wt, path.join(w.root, model.cfg.index))]); } catch {}
        sh(w.wt, ['add', '-A']); try { sh(w.wt, ['commit', '-q', '-m', `anaxi overseer: plan ${p.name} closed\n\nAnaxi-Overseer: plan:${p.name} merged ${w.head}`]); out.mechanical.push(`plan ${p.name} closed`); } catch {} }
    }
    // 2–4. the work, cut, ordered and capped, from the followed branch's own head: on anaxi/upkeep the waiting jobs'
    // checks would sit after the newer code and hide it. The ledger says what was judged already.
    sh(w.wt, ['checkout', '-q', '--detach', w.head]);
    model = evaluate(loadConfig(w.root));
    const f = findJobs(model);
    out.held = f.held.length;
    const back = () => sh(w.wt, ['checkout', '-q', BRANCH]);
    if (!f.jobs.length) { back(); log(cfg, { pass, head: w.head, jobs: 0, held: 0, ok: true }); return out; }
    if (!s.agent) { back(); throw new Error('no model command: set overseer.agent (anaxi overseer --setup)'); }
    let left = s.maxRuns - runsToday(cfg);
    if (left <= 0) { back(); out.held += f.jobs.length; log(cfg, { pass, head: w.head, jobs: 0, held: out.held, ok: true, note: 'daily cap reached' }); return out; }
    // 5. one triage run over every job's short bundle (coverage jobs go straight to the agent: nothing to sort)
    const drafts = f.jobs.filter((j) => j.kind === 'coverage').map((j) => ({ ...j, sources: sourcesOf(w.root, j.files, s.words) }));
    const prompts = f.jobs.filter((j) => j.kind !== 'coverage').map((j) => {
      if (j.kind === 'shared') {
        let diff = ''; try { diff = sh(w.wt, ['diff', '-U1', `${j.commits.at(-1)}~1`, w.head, '--', ...j.files.map((x) => path.relative(w.wt, path.join(w.root, x.file)))]); } catch {}
        const list = j.ids.map((x) => model.byId.get(x)).filter(Boolean).map((x) => `- ${x.id} ${x.title}: ${(x.sections || []).filter((y) => y.heading).map((y) => y.heading).join(' · ')}`).join('\n');
        return { ...j, prompt: `Shared files changed, used by many items. Which of these items' design does it change?\n${list}\n\n\`\`\`diff\n${diff.split(/\s+/).slice(0, 900).join(' ')}\n\`\`\`` };
      }
      const it = model.byId.get(j.id); return { ...j, prompt: shortBundle(model, it, drift(model, it)) };
    });
    const tp = prompts.length ? triagePrompt(prompts) : null, t = tp ? run(s.triage, w.wt, tp) : { ok: true, out: '' }; if (tp) left--;
    const bundles = new Map(f.jobs.filter((j) => j.kind === 'item').map((j) => { const it = model.byId.get(j.id); return [j.id, bundle(model, it, drift(model, it), bundleContracts(model, it, { words: s.words }), { words: s.words })]; }));
    const fullFor = (id) => { if (!bundles.has(id)) { const it = model.byId.get(id); bundles.set(id, bundle(model, it, drift(model, it), bundleContracts(model, it, { words: s.words }), { words: s.words })); } return bundles.get(id); };
    const parsed = parseTriage(t.out);
    if (tp) log(cfg, { pass, id: '*', tier: 'triage', wordsIn: count(tp), wordsOut: count(t.out), ok: t.ok, error: t.error, verdict: null });
    if (!t.ok) { back(); throw new Error(`triage: ${t.error}`); }
    const todo = [];
    for (const j of f.jobs) {
      if (j.kind === 'coverage') continue;
      if (j.kind === 'shared') {
        const named = (parsed.shared || []).filter((id) => j.ids.includes(id) && !f.jobs.some((x) => x.id === id));
        for (const id of named) todo.push({ id, kind: 'item', why: 'shared', commits: j.commits, verdict: 'unsure' });
        appendLedger(cfg.root, [{ id: 'shared', verdict: 'holds', sha: w.head }]);
        log(cfg, { pass, id: 'shared', tier: 'triage', verdict: named.length ? `names ${named.join(' ')}` : 'holds', ok: true });
        continue;
      }
      const v = parsed.verdicts.get(j.id) || 'unsure';
      log(cfg, { pass, id: j.id, tier: 'triage', verdict: v, ok: true });
      todo.push({ ...j, verdict: v });
    }
    for (const j of todo) fullFor(j.id);
    // 6–8. on anaxi/upkeep: holds verify; the rest get one agent run each, checked, then committed
    back();
    model = evaluate(loadConfig(w.root));
    let draftsHeld = false;
    for (const j of drafts) { // an item drafted from new code no item covers, as /anaxi:adopt does
      if (left <= 0) { out.held++; draftsHeld = true; continue; }
      const d = draft(model, w, j, s, ap => { left--; return run(s.agent, w.wt, ap); });
      log(cfg, { pass, id: j.id, tier: 'agent', wordsIn: d.wordsIn, wordsOut: d.wordsOut, verdict: d.verdict, ok: d.ok, error: d.ok ? null : d.reason });
      if (d.ok) { const refused = commitJob(w.wt, { ...j, id: j.id, commits: [] }, 'drafted', `${d.reason || ''}\n\nDrafted ${d.newId} (${d.rel}) for ${j.files.length} file${j.files.length > 1 ? 's' : ''} no item covered: ${j.files.slice(0, 8).join(', ')}`.trim(), w.head); if (refused) Object.assign(d, { ok: false, verdict: 'rejected', reason: refused }); }
      else { sh(w.wt, ['reset', '-q', '--hard']); sh(w.wt, ['clean', '-qfd']); }
      appendLedger(cfg.root, [{ id: j.id, verdict: d.verdict, sha: w.head }]);
      out.jobs.push({ id: j.id, verdict: d.verdict, ok: d.ok, reason: d.ok ? `drafted ${d.newId}: ${d.reason || ''}`.trim() : d.reason });
      model = evaluate(loadConfig(w.root));
    }
    if (drafts.length && !draftsHeld) appendLedger(cfg.root, [{ id: 'coverage', verdict: 'holds', sha: w.head }]); // new code is counted from here next time
    for (const j of todo) {
      const it = model.byId.get(j.id); if (!it) continue;
      const files = [it.file, ...(it.parts || []).map((p) => p.file)].filter((x, i, a) => a.indexOf(x) === i);
      const verify = () => check(w.root, ['verify', j.id, '--by', 'agent']);
      if (j.verdict === 'holds') {
        const v = verify();
        const refused = v.status === 0 ? commitJob(w.wt, j, 'holds', 'The design still describes the code (triage).', w.head) : null; // else the mark can't take a day (an old built: partly): nothing to commit
        appendLedger(cfg.root, [{ id: j.id, verdict: refused ? 'rejected' : 'holds', sha: w.head }]); out.jobs.push({ id: j.id, verdict: refused ? 'rejected' : 'holds', ok: !refused, ...(refused ? { reason: refused } : v.status === 0 ? {} : { reason: `holds; its built: mark can't be checked (${(v.stderr || '').trim().split('\n')[0].replace(/^anaxi-check: /, '')}): anaxi upgrade` }) }); continue;
      }
      if (left <= 0) { out.held++; continue; }
      const editable = s.edit === 'all' ? files : [it.file]; // by default only the item's own page; the docs it points at are read
      const ap = agentPrompt({ ...j, bundle: fullFor(j.id) }, editable.map((x) => path.relative(w.wt, path.join(w.root, x))), files.filter((x) => !editable.includes(x)).map((x) => path.relative(w.wt, path.join(w.root, x)))), a = run(s.agent, w.wt, ap); left--;
      const reason = (a.out.match(/^REASON:\s*(.+)$/m) || [])[1]?.trim() || null;
      let why = a.ok ? checkEdit(model, w.root, w.wt, j, editable) : `agent: ${a.error}`;
      const changed = !why && sh(w.wt, ['status', '--porcelain']).trim().length > 0;
      // it says it edited, but nothing changed: it couldn't write here (a CLI that asks before editing, or a refused path)
      if (!why && !changed && reason && /\b(add(ed)?|edit(ed)?|updat(ed)?|chang(ed)?|wr(o|i)te|propos(ed)?)\b/i.test(reason) && !/\b(no change|nothing|still holds|holds)\b/i.test(reason)) why = `the agent says it changed the design, but no file changed (can it edit without asking? ${reason.slice(0, 80)})`;
      // named by what it wrote: a proposal for the person is behaviour; the design brought up to the code is fact
      const proposed = changed && /^\+.*→ proposed:/m.test(sh(w.wt, ['diff', '-U0']));
      const verdict = why ? 'rejected' : !changed ? 'holds' : proposed ? 'behaviour' : 'fact';
      log(cfg, { pass, id: j.id, tier: 'agent', wordsIn: count(ap), wordsOut: count(a.out), verdict, ok: !why, error: why });
      if (why) { sh(w.wt, ['reset', '-q', '--hard']); sh(w.wt, ['clean', '-qfd']); }
      else {
        if (verdict !== 'behaviour') verify(); // the design holds, or its facts were brought up to the code: checked
        const refused = sh(w.wt, ['status', '--porcelain']).trim() ? commitJob(w.wt, j, verdict, reason || (verdict === 'holds' ? 'The design still describes the code.' : ''), w.head) : null;
        if (refused) why = refused;
      }
      const final = why ? 'rejected' : verdict;
      if (why && verdict !== 'rejected') log(cfg, { pass, id: j.id, tier: 'commit', verdict: 'rejected', ok: false, error: why });
      appendLedger(cfg.root, [{ id: j.id, verdict: final, sha: w.head }]);
      out.jobs.push({ id: j.id, verdict: final, ok: !why, reason: why || reason });
    }
    log(cfg, { pass, head: w.head, jobs: out.jobs.length, held: out.held, ok: true });
    return out;
  } catch (e) {
    log(cfg, { pass, ok: false, error: e.message });
    return { ...out, ok: false, error: e.message };
  } finally { unlock(cfg); }
}
