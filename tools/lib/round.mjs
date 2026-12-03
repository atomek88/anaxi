// Decision rounds (@decision-round): every open question with a proposal on one numbered sheet, the project's choices
// first, so one reply settles them; the numbering is kept in the git folder for `heard --round`.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openDecisions, questionsOf } from './decisions.mjs';

export const THEMES = ['project', 'stack', 'scope', 'experience', 'other'];
const STACK = /\b(stack|language|framework|librar(y|ies)|database|db|datastore|store|storage|queue|cache|host(ing)?|deploy\w*|auth\w*|api|protocol|format|platform|runtime|sdk|server|cloud|postgres|sqlite|redis|swift(ui)?|react|node|python)\b/i;
const SCOPE = /\b(scope|non-goals?|who|users?|mvp|later|include|out of scope|why|worth)\b/i;
const EXPERIENCE = /\b(screens?|ui|ux|copy|pages?|flows?|buttons?|notifications?|shows?|sees?|onboard\w*|reader|view)\b/i;

const isBuilt = (it) => it.built === 'yes' || it.built === 'partly';

/** The theme of an open question, first match wins. */
export function themeOf(model, q) {
  const words = `${q.text} ${q.proposal || ''}`;
  if ((model.cfg.project || []).includes(q.item) || /^per @/i.test(q.proposal || '')) return 'project';
  if (STACK.test(words)) return 'stack';
  if (q.level === 'D0' || q.level === 'D1' || SCOPE.test(words)) return 'scope';
  if (EXPERIENCE.test(words)) return 'experience';
  return 'other';
}

/** The sheet: { entries (numbered, by theme), unproposed, pending }. all: anyone's questions on built items too. */
export function round(model, { all = false, theme = null } = {}) {
  const byKey = new Map(model.items.map((it) => [it.id || it.title, it]));
  const open = openDecisions(model).filter((q) => all || q.decideBy === 'person' || !isBuilt(byKey.get(q.item) || {}));
  const pending = open.filter((q) => q.chat);
  const ready = open.filter((q) => !q.chat && q.proposal).map((q) => ({ ...q, theme: themeOf(model, q) }))
    .filter((q) => !theme || q.theme === theme);
  ready.sort((a, b) => THEMES.indexOf(a.theme) - THEMES.indexOf(b.theme) || (a.decideBy === 'person' ? 0 : 1) - (b.decideBy === 'person' ? 0 : 1) || b.unblocks.length - a.unblocks.length);
  const entries = ready.map((q, i) => ({ n: i + 1, theme: q.theme, item: q.item, q: q.n, level: q.level, decideBy: q.decideBy, text: q.text, proposal: q.proposal, unblocks: q.unblocks }));
  const unproposed = open.filter((q) => !q.chat && !q.proposal).map((q) => ({ item: q.item, q: q.n, level: q.level, decideBy: q.decideBy, text: q.text }));
  return { entries, unproposed, pending: pending.length };
}

/** Where the numbering is kept: beside the git index, never committed. null outside git. */
export function roundFile(cfg) {
  try { return path.resolve(cfg.root, execFileSync('git', ['rev-parse', '--git-path', 'anaxi-round.json'], { cwd: cfg.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()); } catch { return null; }
}

export function saveRound(cfg, r) {
  const file = roundFile(cfg);
  if (!file) return null;
  fs.writeFileSync(file, `${JSON.stringify({ made: new Date().toISOString(), entries: r.entries.map(({ n, item, text }) => ({ n, item, text })) }, null, 2)}\n`);
  return file;
}

/** The saved numbering, matched to the questions as they are now: { numbers, targets: Map(n → { it, n }), gone: [n] }. */
export function loadRound(model) {
  const file = roundFile(model.cfg);
  if (!file || !fs.existsSync(file)) throw Object.assign(new Error('no round to answer: run anaxi-check round first, and show it to the person'), { code: 2 });
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  const targets = new Map(), gone = [];
  for (const e of saved.entries) {
    const it = model.byId.get(e.item) || model.items.find((x) => x.title === e.item);
    const q = it && questionsOf(model, it).find((x) => x.text === e.text && !x.checked && !x.chat);
    if (q) targets.set(e.n, { it, n: q.n }); else gone.push(e.n);
  }
  return { numbers: saved.entries.map((e) => e.n), targets, gone };
}
