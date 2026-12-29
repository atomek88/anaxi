// The overseer's ledger (@overseer): refs/anaxi/overseer, a chain of empty commits, one per verdict, each with
// `Anaxi-Overseer: @id <verdict> <sha>` (sha: the head it judged). Not on anaxi/upkeep, so merge and drop, which
// rewrite that branch, never lose a verdict. Pushed and fetched like a branch in CI.
import { execFileSync } from 'node:child_process';

export const REF = 'refs/anaxi/overseer';
export const VERDICTS = ['holds', 'fact', 'behaviour', 'rejected', 'merged', 'dropped'];
const git = (cwd, args, input) => execFileSync('git', args, { cwd, encoding: 'utf8', input, stdio: [input == null ? 'ignore' : 'pipe', 'pipe', 'ignore'] });

/** Map(id → { verdict, sha, at }) of each item's newest verdict, oldest entries overwritten by newer ones. Empty
 *  without the ref or outside git. Shared jobs are keyed `shared:<file>`. */
export function readLedger(cwd) {
  const out = new Map();
  let log = '';
  try { log = git(cwd, ['log', REF, '--format=%ct%x09%(trailers:key=Anaxi-Overseer,valueonly,separator=%x1f)']); } catch { return out; }
  for (const line of log.split('\n').filter(Boolean)) { // newest first: the first verdict per id wins
    const [at, tr = ''] = line.split('\t');
    for (const t of tr.split('\x1f').filter(Boolean)) {
      const [id, verdict, sha] = t.trim().split(/\s+/);
      if (id && VERDICTS.includes(verdict) && !out.has(id)) out.set(id, { verdict, sha: sha || null, at: +at });
    }
  }
  return out;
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
