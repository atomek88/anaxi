// Draft the answers, then ask once (@infer): the bundle an agent drafts an item's proposals from, and `heard`, which
// writes the person's one reply onto every question it settles and, with record, records them (@chat-answers).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { itemsForFile } from './engine.mjs';
import { questionsOf, answerLine } from './decisions.mjs';
import { context } from './read.mjs';

const today = () => new Date().toLocaleDateString('sv');
const TESTS = /(^|\/)(tests?|__tests__|specs?|e2e|[^/]+Tests)\/|[._-](test|spec)\.[^/]+$|_test\.[^/]+$/;
const COMMENT = /^\s*(?:\/\/+|#(?!!)|\/\*+|\*|--|"""|''')\s*(.*?)\s*(?:\*\/)?$/;

/** The project's decision items (`"project"`, default ["@stack"]) that exist, with their decided answers. */
export function projectDecisions(model) {
  return (model.cfg.project || []).map((id) => model.byId.get(id)).filter(Boolean).map((it) => ({
    id: it.id, title: it.title, file: it.file,
    answers: it.checklist.map((q, i) => ({ n: i + 1, q })).filter(({ q }) => q.checked && (q.decided?.text || q.answer))
      .map(({ n, q }) => ({ n, text: q.text, answer: q.decided?.text || q.answer })),
    text: context(model, it).item.markdown.split(/\s+/).slice(0, 250).join(' '),
  }));
}

let gitFiles = null;
const filesOf = (model) => {
  if (gitFiles?.root === model.cfg.root) return gitFiles.files;
  let files = [];
  try { // the whole repo, relative to the docs' root: code: often points above it (../../src)
    const run = (args) => execFileSync('git', args, { cwd: model.cfg.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 });
    const top = run(['rev-parse', '--show-toplevel']).trim(), root = fs.realpathSync(model.cfg.root);
    files = run(['-C', top, 'ls-files', '--cached', '--others', '--exclude-standard']).split('\n').filter(Boolean).map((f) => path.relative(root, path.join(top, f)).split(path.sep).join('/'));
  } catch {}
  gitFiles = { root: model.cfg.root, files };
  return files;
};

/** A file's size in lines and its first comment line: what it is, without reading it. */
function describe(root, rel) {
  let text = '';
  try { text = fs.readFileSync(path.join(root, rel), 'utf8'); } catch { return { path: rel, lines: 0, about: null }; }
  const lines = text.split('\n'), first = lines.slice(0, 15).map((l) => l.match(COMMENT)?.[1]).find((c) => c && c.length > 8);
  return { path: rel, lines: lines.length, about: first ? first.slice(0, 140) : null };
}

/** The bundle (@infer): the item, its open questions, the project's decisions, and the evidence to draft from. */
export function infer(model, it) {
  const files = filesOf(model), root = model.cfg.root;
  const code = files.filter((f) => !/\.(md|markdown)$/i.test(f) && itemsForFile(model, f).includes(it));
  const dirs = new Set(code.map((f) => path.posix.dirname(f)));
  const tests = files.filter((f) => TESTS.test(f) && !code.includes(f) && [...dirs].some((d) => f.startsWith(`${d}/`) || path.posix.dirname(f).startsWith(d.split('/')[0])))
    .filter((f) => { const b = path.posix.basename(f).replace(/[._-](test|spec)\..*$|_test\..*$|\..*$/, ''); return code.some((c) => path.posix.basename(c).startsWith(b)) || /Tests\//.test(f); });
  const readme = files.filter((f) => /(^|\/)readme(\.md)?$/i.test(f) && /^(\.\.\/)*readme/i.test(f)).sort((a, b) => b.length - a.length)[0]; // the repo's own
  return {
    format: 'anaxi/1',
    item: { id: it.id, title: it.title, file: it.file, depth: it.depth, target: it.target ?? null, source: it.source || null },
    open: questionsOf(model, it).filter((q) => !q.checked).map(({ n, level, text, decideBy, proposal, chat }) => ({ n, level, text, decideBy, proposal, ...(chat ? { chat } : {}) })),
    project: projectDecisions(model).filter((p) => p.id !== it.id),
    evidence: {
      code: code.map((f) => describe(root, f)).sort((a, b) => b.lines - a.lines).slice(0, 20),
      more: Math.max(0, code.length - 20),
      tests: tests.slice(0, 10),
      readme: readme || null,
    },
  };
}

/** `all`, `1,3-5`, `all,-3` → the numbers chosen from `have`, in order. Throws on anything else. */
export function selection(sel, have) {
  const want = new Set(), drop = new Set();
  for (const raw of String(sel).split(/[,\s]+/).filter(Boolean)) {
    const neg = raw.startsWith('-') || raw.startsWith('!'), t = neg ? raw.slice(1) : raw;
    let nums;
    if (/^all$/i.test(t)) nums = have;
    else if (/^\d+$/.test(t)) nums = [Number(t)];
    else if (/^\d+-\d+$/.test(t)) { const [a, b] = t.split('-').map(Number); nums = have.filter((n) => n >= a && n <= b); }
    else throw Object.assign(new Error(`can't read "${raw}" in the selection: use all, 1,3-5 or all,-3`), { code: 2 });
    for (const n of nums) (neg ? drop : want).add(n);
  }
  return have.filter((n) => want.has(n) && !drop.has(n));
}

/**
 * The person's reply, written onto each chosen question (@infer, @decision-round): `→ answered in chat: who day:
 * "words"` after its proposal, and with record, recorded as `decide --pending --accept` does. targets: [{ it, n }].
 * Returns [{ item, n, file, line, before, after }]; writes unless dryRun.
 */
export function heard(model, targets, { said, who, record = false, dryRun = false }) {
  const words = String(said ?? '').replace(/\s+/g, ' ').trim();
  if (!words) throw Object.assign(new Error('heard needs the person\'s words: --said "what they said"'), { code: 2 });
  if (!who) throw Object.assign(new Error('no name to record: set git config user.name'), { code: 2 });
  const plan = targets.map(({ it, n }) => {
    const q = questionsOf(model, it).find((x) => x.n === Number(n));
    if (!q) throw Object.assign(new Error(`${it.id || it.title} has no question ${n}`), { code: 1 });
    if (q.checked) throw Object.assign(new Error(`${it.id || it.title} #${n} is already answered`), { code: 1 });
    if (!q.proposal) throw Object.assign(new Error(`${it.id || it.title} #${n} has no proposal: propose first (→ proposed: …), then ask`), { code: 2 });
    return q;
  });
  const files = new Map(), out = [];
  for (const q of plan) {
    const abs = path.join(model.cfg.root, q.file);
    if (!files.has(abs)) files.set(abs, fs.readFileSync(abs, 'utf8').split('\n'));
    const lines = files.get(abs), before = lines[q.line - 1];
    const noted = q.chat ? before : `${before.replace(/\s+$/, '')} → answered in chat: ${who} ${today()}: "${words.replace(/"/g, '\'')}"`;
    const after = record ? answerLine(noted, q.proposal, who) : noted;
    lines[q.line - 1] = after;
    out.push({ item: q.item, n: q.n, file: q.file, line: q.line, before, after });
  }
  if (!dryRun) for (const [abs, lines] of files) fs.writeFileSync(abs, lines.join('\n'));
  return out;
}
