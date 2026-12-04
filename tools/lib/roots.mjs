// Suggest code.roots and code.ignore from the files git knows (@init-existing).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const CODE = new Set('ts tsx mts cts js jsx mjs cjs py go rs swift kt kts java scala rb php cs fs c cc cpp cxx h hh hpp m mm dart vue svelte astro ex exs erl clj lua r jl zig sql sh bash zsh ps1 tf proto graphql'.split(' '));
const TEST = /^(tests?|__tests__|specs?|e2e|.+Tests|.+_test)$/;
const SKIP = /^(node_modules|vendor|third_party|Pods|Carthage|build|dist|out|target|archive|docs?|documentation|examples?|explore|prototypes?|samples?)$/; // not the project's own source
const glob = (t) => (/.+Tests$/.test(t) ? '**/*Tests/**' : /.+_test$/.test(t) ? '**/*_test/**' : `**/${t}/**`);

/** { roots, ignore, counts } for the project at cfg.root; roots empty outside git or with no code. */
export function suggestRoots(cfg) {
  // the whole repo, not only the design folder anaxi.json sits in; roots are written relative to that folder
  let files, top;
  try {
    top = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: cfg.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: top, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }).split('\n').filter(Boolean);
  } catch { return { roots: [], ignore: [], counts: {} }; }
  const here = fs.realpathSync(cfg.root), fromRoot = (d) => path.relative(here, path.join(top, d)).split(path.sep).join('/') || '.';
  const tests = new Set(), tree = new Map(); // folder → { own: n, kids: Set }
  const node = (d) => { if (!tree.has(d)) tree.set(d, { own: 0, kids: new Set() }); return tree.get(d); };
  for (const f of files) {
    const segs = f.split('/'), ext = path.posix.extname(f).slice(1).toLowerCase();
    if (!CODE.has(ext) || segs.slice(0, -1).some((s) => s.startsWith('.') || SKIP.test(s)) || f.startsWith('tools/anaxi/')) continue;
    const t = segs.slice(0, -1).find((s) => TEST.test(s));
    if (t) { tests.add(t); continue; }
    let d = '.';
    node(d);
    for (const s of segs.slice(0, -1)) { const c = d === '.' ? s : `${d}/${s}`; node(d).kids.add(c); node(c); d = c; }
    node(d).own++;
  }
  const total = (d) => node(d).own + [...node(d).kids].reduce((n, k) => n + total(k), 0);
  if (!tree.size) return { roots: [], ignore: [], counts: {} };
  let roots;
  if (node('.').own) roots = ['.'];
  else roots = [...node('.').kids].map((d) => { while (!node(d).own && node(d).kids.size === 1) [d] = node(d).kids; return d; });
  roots.sort();
  return { roots: roots.map(fromRoot), ignore: [...new Set([...tests].map(glob))].sort(), counts: Object.fromEntries(roots.map((r) => [fromRoot(r), total(r)])) };
}
