// The overseer's ledger (@overseer): refs/anaxi/overseer, a chain of empty commits, one per verdict, each with
// `Anaxi-Overseer: @id <verdict> <sha>` (sha: the head it judged). Not on anaxi/upkeep, so merge and drop, which
// rewrite that branch, never lose a verdict. Pushed and fetched like a branch in CI.
import { execFileSync } from 'node:child_process';

export const REF = 'refs/anaxi/overseer';
export const VERDICTS = ['holds', 'fact', 'behaviour', 'drafted', 'rejected', 'merged', 'dropped', 'stale']; // stale: redo it; drafted: an item for uncovered code
const git = (cwd, args, input) => execFileSync('git', args, { cwd, encoding: 'utf8', input, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }, stdio: [input == null ? 'ignore' : 'pipe', 'pipe', 'ignore'] });

/** Map(id → { verdict, sha, at }) of each item's newest verdict (the shared job is `shared`). Empty without the ref
 *  or outside git. */
export function readLedger(cwd) {
  const out = new Map();
  for (const e of ledgerHistory(cwd)) if (e.id && !out.has(e.id)) out.set(e.id, e);
  return out;
}

/** Every verdict, newest first: [{ id, verdict, sha, at }]. */
export function ledgerHistory(cwd) {
  let log = '';
  try { log = git(cwd, ['log', REF, '--format=%ct%x09%(trailers:key=Anaxi-Overseer,valueonly,separator=%x1f)']); } catch { return []; }
  return log.split('\n').filter(Boolean).flatMap((line) => { const [at, tr = ''] = line.split('\t'); return tr.split('\x1f').filter(Boolean).map((t) => { const [id, verdict, sha] = t.trim().split(/\s+/); return { id, verdict, sha: sha || null, at: +at }; }); }).filter((e) => VERDICTS.includes(e.verdict));
}

/** Append verdicts ([{ id, verdict, sha }]) as one empty commit on the ledger ref. Returns the new commit. */
export function appendLedger(cwd, entries, message = 'anaxi overseer') {
  if (!entries.length) return null;
  let parent = null; try { parent = git(cwd, ['rev-parse', '--verify', '-q', REF]).trim(); } catch {}
  const tree = git(cwd, ['hash-object', '-t', 'tree', '-w', '--stdin'], '').trim(); // the empty tree
  const body = `${message}\n\n${entries.map((e) => `Anaxi-Overseer: ${e.id} ${e.verdict} ${e.sha}`).join('\n')}\n`;
  const env = { ...process.env, GIT_AUTHOR_NAME: process.env.GIT_AUTHOR_NAME || 'anaxi overseer', GIT_AUTHOR_EMAIL: process.env.GIT_AUTHOR_EMAIL || 'overseer@anaxi', GIT_COMMITTER_NAME: process.env.GIT_COMMITTER_NAME || 'anaxi overseer', GIT_COMMITTER_EMAIL: process.env.GIT_COMMITTER_EMAIL || 'overseer@anaxi' };
  const sha = execFileSync('git', ['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-F', '-'], { cwd, encoding: 'utf8', input: body, env, stdio: ['pipe', 'pipe', 'ignore'] }).trim();
  git(cwd, ['update-ref', REF, sha]);
  return sha;
}
