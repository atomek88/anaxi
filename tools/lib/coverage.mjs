// Coverage (@adopt): the code files no item's `code:` covers, by folder and size, with the item nearest each folder,
// and the built items whose `code:` matches nothing. What an agent maps a project in from.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { globRe } from './config.mjs';
import { itemsForFile, nearbyItems } from './engine.mjs';
import { CODE, suggestRoots } from './roots.mjs';

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }).split('\n').filter(Boolean);
const lines = (abs) => { try { return fs.readFileSync(abs, 'utf8').split('\n').length; } catch { return 0; } };

/** The code files under the code roots (suggested when none are set), relative to the docs root: { roots, suggested, files }. */
export function codeFiles(cfg) {
  let roots = (cfg.code?.roots || []).map((r) => path.posix.normalize(r).replace(/\/$/, '')), suggested = false, ignore = cfg.code?.ignore || [];
  if (!roots.length) { const s = suggestRoots(cfg); roots = s.roots; ignore = s.ignore; suggested = true; }
  let files = [];
  try { if (roots.length) files = git(cfg.root, ['ls-files', '--cached', '--others', '--exclude-standard', '--', ...roots]); } catch {}
  const res = ignore.map(globRe);
  files = files.map((f) => path.posix.normalize(f)).filter((f) => CODE.has(path.posix.extname(f).slice(1).toLowerCase()) && !res.some((re) => re.test(f)));
  return { roots, suggested, files };
}

/** { roots, suggested, total, covered, folders: [{ folder, files, lines, nearest }], stale: [{ item, message }] }. */
export function coverage(model, { since = null } = {}) {
  const { cfg } = model;
  let { roots, suggested, files } = codeFiles(cfg);
  if (since) {
    let added;
    try { added = new Set(git(cfg.root, ['diff', '--name-only', '--diff-filter=A', '--relative', since, '--', '.'])); } catch { throw Object.assign(new Error(`--since ${since}: not a commit git knows`), { code: 2 }); }
    files = files.filter((f) => added.has(f));
  }
  const groups = new Map();
  let covered = 0;
  for (const f of files) {
    if (itemsForFile(model, f).length) { covered++; continue; }
    const root = roots.find((r) => r === '.' || f === r || f.startsWith(`${r}/`)) || '.';
    const below = (root === '.' ? f : f.slice(root.length + 1)).split('/').slice(0, -1).slice(0, 2);
    const folder = [root === '.' ? null : root, ...below].filter(Boolean).join('/') || '.';
    if (!groups.has(folder)) groups.set(folder, { folder, files: [], lines: 0 });
    const g = groups.get(folder); g.files.push(f); g.lines += lines(path.join(cfg.root, f));
  }
  const folders = [...groups.values()].sort((a, b) => b.lines - a.lines).map((g) => ({ ...g, nearest: nearbyItems(model, g.files[0]).map((it) => it.id || it.title).slice(0, 3) }));
  const stale = model.nudges.filter((n) => n.code === 'N25').map((n) => ({ item: model.all.find((x) => x.key === n.item)?.id || n.item, message: n.message }));
  return { format: 'anaxi/1', roots, suggested, total: files.length, covered, folders, stale };
}
