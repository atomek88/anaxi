#!/usr/bin/env node
// anaxi-check: structural checks for Anaxi-marked docs. Zero dependencies, Node 18+. Spec: tools/SPEC.md.
//
//   anaxi-check status    [--focus now|next|later] [--about T] [--upkeep] [--json]
//   anaxi-check nudges    [@id | --all] [--diff BASE] [--json]     exit 1 when any nudge blocks
//   anaxi-check gate      @id                                      exit 0 ready · 1 not ready
//   anaxi-check questions @id [--level Dn]  |  --repeated  |  --skips
//   anaxi-check uses      @id
//   anaxi-check index     [--out FILE] [--check | --path]          --check: exit 1 if stale · --path: print where it goes
//   anaxi-check check                                              exit 2 on errors
//   anaxi-check new       NAME [--title T] [--small] [--in DIR]    a new TDD from the template, filled in
//   anaxi-check supersede @old --by @new [--why W]                 mark both sides
//   anaxi-check retire    @id --why W [--date YYYY-MM-DD]          dropped, nothing replaces it
//   anaxi-check archive   @id [--why W]                            move a whole-file item to the archive, fix links
//   anaxi-check restore   @id                                      back to current (and out of the archive)
//   anaxi-check delete    @id [--force]                            remove an archived file; RETIRED.md keeps its id
//   (the five lifecycle commands take --dry-run)
//   anaxi-check context   @id [--at Dn] [--history] [--json]       the item at a depth + what it uses, for building
//   anaxi-check gate-files [--staged | FILE…] [--json]             the gate for files (pre-commit): exit 1 when held
//   anaxi-check decisions [@id] [--who] [--json]                    what waits on whom, or who answered what
//   anaxi-check decide    @id N "answer" | --accept [--as NAME]     record a person's answer (the person runs it)
//   anaxi-check plan      [--all] [--json]                          build plans and their progress (@plan)
//   anaxi-check plan new  @a [@b …] [--name NAME] [--dry-run]       write a plan's skeleton from the design
//   anaxi-check infer     @id [--json]                              what to draft an item's answers from (@infer)
//   anaxi-check round     [--theme T] [--all] [--json]              every proposal on one numbered sheet (@decision-round)
//   anaxi-check heard     (@id SEL | --round SEL) --said "words" [--record] [--dry-run]   the person's reply, onto the questions
//   anaxi-check upkeep    [--write] [--json]                        routine fixes, the agent's list, the person's (@upkeep)
//   anaxi-check coverage  [--since REF] [--json]                    code no item covers, by folder (@adopt)
//   anaxi-check tour      [--area TOPIC] [--json] [--brief]         the project for someone new to it (@onboard)
//   anaxi-check where     "TEXT" [--json]                            the code and design that hold a piece of text (@code-map)
//   anaxi-check why       @id [--json]                              why it's like this: its why, who decided what, its log (@decided)
//   anaxi-check upgrade   [--from X.Y] [--done] [--json]             what to do since the project's Anaxi version, then the new pin (@upgrade)
//   anaxi-check cost      [--last N] [--json]                        what each change touched: design, other docs, code (@change-cost)
//
// Every command takes --dir DIR (default: the current folder); anaxi.json is found by searching upward.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadConfig, globRe, LV, lv, top as topLevel, METHOD_DIR } from './lib/config.mjs';
import { evaluate, gate, dependents, icon, targetText, renderIndex, lifeText, builtText, usesBuilt, fileReport, gateFor, itemsForFile, stageLine, planLine, buildLine, unmapped, underRoot } from './lib/engine.mjs';
import { openDecisions, decidedReport, decide, gitName, pendingAnswers } from './lib/decisions.mjs';
import { transition, setField } from './lib/lifecycle.mjs';
import { context, outline } from './lib/read.mjs';
import { skeleton, planDir, closeReport, planOpen, rereadText } from './lib/plan.mjs';
import { VERSION } from './lib/version.mjs';
import { doctor } from './lib/doctor.mjs';
import { upgrade, upgradeText, upgradeDone } from './lib/upgrade.mjs';
import { findOther, otherOutline, NOTE as OTHER_NOTE } from './lib/others.mjs';
import { cost, costText } from './lib/cost.mjs';
import { designBehind, behindText } from './lib/keepup.mjs';
import { drift as driftOf, driftText, bundle as verifyBundle, bundleContracts } from './lib/git.mjs';
import { suggestRoots } from './lib/roots.mjs';
import { infer, heard, selection } from './lib/infer.mjs';
import { round, saveRound, loadRound, THEMES } from './lib/round.mjs';
import { upkeep, upkeepLine } from './lib/upkeep.mjs';
import { coverage } from './lib/coverage.mjs';
import { statusLine as overseerLine, briefLine as overseerBrief, overseerChecks, suggestion as overseerSuggestion } from './lib/oversee-setup.mjs';
import { tour, tourText, orientation } from './lib/tour.mjs';
import { where, whereText } from './lib/where.mjs';
import { why, whyText } from './lib/why.mjs';
import { questionsOf } from './lib/decisions.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0] && !argv[0].startsWith('--') ? argv.shift() : 'status';
const flag = (n) => argv.includes(`--${n}`);
const opt = (n) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
const positional = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--') && !['--json', '--all', '--check', '--path', '--repeated', '--skips', '--small', '--force', '--dry-run', '--history', '--staged', '--accept', '--who', '--open', '--record', '--write', '--pending', '--if-unset', '--upkeep'].includes(argv[i - 1])));

function die(msg, code = 2) { console.error(`anaxi-check: ${msg}`); process.exit(code); }

let cfg, model;
try {
  cfg = loadConfig(opt('dir') || process.cwd());
  model = evaluate(cfg);
} catch (e) { die(e.message); }

const name = (it) => it.id || `"${it.title}"`;
const find = (q) => {
  if (!q) die(`${cmd} needs an item: @id, a title, or a file`);
  const it = model.byId.get(q.startsWith('@') ? q : `@${q}`)
    || model.all.find((x) => x.title.toLowerCase() === q.toLowerCase())
    || model.all.find((x) => x.file === q && !x.parent);
  if (!it) die(`no item "${q}"`);
  return it;
};
const pad = (s, n) => { s = String(s); const w = [...s].length; return w >= n ? s : s + ' '.repeat(n - w); };
const json = (o) => console.log(JSON.stringify(o, null, 2));
const itemJson = (it) => ({
  id: it.id, title: it.title, file: it.file, line: it.line, declared: it.declared, parent: it.parent?.key || null,
  depth: it.depth, shown: LV(it.depthN), levelWords: it.levelWords, ...(it.unmarked ? { unmarked: true } : {}), target: LV(it.targetN), effective: LV(it.effectiveN), targetFrom: it.targetSrc, status: it.status,
  risk: it.risk, about: it.about, focus: it.focus || 'now', parts: it.parts || [],
  uses: it.uses.map((u) => ({ id: u.item ? u.item.key : null, raw: u.raw, path: u.item?.file || u.path, required: u.level || LV(u.item?.targetN), actual: u.item ? LV(u.item.depthN) : null })),
  open: it.openList, caveats: it.caveats, later: it.later.map((l) => ({ text: l.text, trigger: l.trigger ? { id: l.trigger.id, level: l.trigger.level } : null })),
  skip: it.skip, sections: it.sections, lifecycle: it.lifecycle,
  supersededBy: it.supersededBy, supersedes: it.supersedes, retired: it.retired, successor: it.successor?.key || null,
  ...(it.built ? { built: it.built } : {}), ...(it.builtChecked ? { builtChecked: it.builtChecked } : {}), ...(it.code?.length ? { code: it.codePaths } : {}), ...(it.builtParts ? { builtParts: it.builtParts } : {}), ...(it.drift ? { drift: it.drift } : {}),
  ...(it.stage ? { stage: it.stage, highlights: it.highlights } : {}), ...(it.plan ? { plan: { name: it.plan.name, done: it.plan.done, total: it.plan.total } } : {}), ...(it.build ? { build: it.build } : {}), ...(it.asBuilt?.length ? { asBuilt: it.asBuilt } : {}), ...(it.source ? { source: it.source } : {}),
});
// "D1 (D4?)": the text shows D1 of a claimed D4 (N05)
const depthText = (it) => (!it.depth ? '—' : it.depthN < it.claimedN ? `${it.depthN < 0 ? '—' : LV(it.depthN)} (${it.depth}?)` : it.depth);
const planJson = (p) => ({ name: p.name, file: p.file, status: p.status, made: p.made, items: p.items,
  slices: p.slices.map((s) => ({ title: s.title, item: s.item, done: s.done, total: s.total, gates: s.gates, work: s.work, verify: s.verify })), done: p.done, total: p.total, gates: p.gates, open: p.open });
const header = () => `${cfg.profile} profile · stage: ${cfg.stage} · ${model.items.length} items · ${cfg.file ? path.relative(process.cwd(), cfg.file) || 'anaxi.json' : 'no anaxi.json (defaults)'}`;

/** One row of the status table. */
const statusRow = (it, B) => { const title = `${it.parent ? '↳ ' : ''}${it.id ? it.id + ' ' : ''}${it.title}`; return `${pad(icon(it.status), 3)}${pad(title.slice(0, 33), 34)} ${pad(depthText(it), 8)} ${pad(targetText(it), 12)} ${B ? `${pad(builtText(it) || '—', 6)} ` : ''}${pad(it.openList.length, 5)} ${it.uses.map((u) => (u.item ? name(u.item) : u.raw)).join(' ')}${it.plan && it.plan.status === 'active' ? `  ${buildLine(it)}` : ''}${it.asBuilt?.length ? `  ${it.asBuilt.length} as built` : ''}`; };

// Human output: colour on a terminal (off with NO_COLOR or when piped), wrapped to the window.
const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : s);
const bold = paint(1), dim = paint(2), red = paint(31), yellow = paint(33), green = paint(32), cyan = paint(36);
const SEV = { block: red, warn: yellow, info: dim };
const LABEL = { N05: 'not written', N01: 'go deeper', N02: 'blocked', N03: 'open', N06: 'trim', N22: 'claims less', N10: 'revisit', N13: 'untagged',
  N14: 'no target', N15: 'dangling' };
const WIDTH = Math.min(process.stdout.columns || 100, 110);
function wrap(text, indent, first = indent) {
  const words = String(text).split(' '), lines = [];
  let cur = '';
  for (const w of words) {
    const lead = lines.length ? indent : first;
    if (cur && lead + [...cur].length + 1 + [...w].length > WIDTH) { lines.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
  }
  lines.push(cur);
  return lines.map((l, i) => ' '.repeat(i ? indent : first) + l).join('\n');
}

function nextStep(it, mine) {
  const has = (c, sev) => mine.find((n) => n.code === c && (!sev || n.severity === sev));
  const steps = [];
  if (it.placeholders?.length) steps.push(`fill in the template: ${it.placeholders.join(', ')}`);
  if (mine.some((n) => n.empty)) steps.push(`write the why and the non-goals${it.risk?.every((x) => x === 0) ? ', and score the risk factors' : ''}`);
  if (has('N14')) steps.push('score its risk so it gets a target, or write depth: Dn → Dt');
  if (has('N15')) steps.push('fix the reference, or create the shared item at D0');
  const ns = mine.find((n) => n.code === 'N05' && n.missing);
  if (ns) steps.push(ns.lower ? `lower the claim to depth: ${ns.shown}` : `write ${ns.missing[0]}, or lower the claim to ${ns.shown || 'D0'}`);
  const b = has('N02', 'block');
  if (b) steps.push(`wait for ${b.uses}, or help take it deeper`);
  if (has('N03')) steps.push('answer the open questions, or move them to later: with a trigger');
  const g = has('N01');
  if (g) steps.push(`write the ${g.next} answers under your own headings, then set depth: ${g.next}`);
  if (has('N06')) steps.push('stop writing; trim back to the target, or re-score if the risk is higher');
  return steps.slice(0, 2).join('; then ');
}

function printNudges(list) {
  const groups = [];
  for (const n of list) {
    const g = groups.at(-1);
    if (g && g.key === n.item) g.list.push(n); else groups.push({ key: n.item, list: [n] });
  }
  for (const g of groups) {
    const it = model.all.find((x) => x.key === g.key);
    if (it) {
      console.log(`\n${icon(it.status)}  ${bold(name(it))}  ${it.title}`);
      console.log(dim(`    ${it.file}:${it.line} · depth ${depthText(it)} · target ${targetText(it)}${it.risk ? ` · risk ${it.risk.join('·')}` : ''}${it.parts ? ` · parts in ${[...new Set(it.parts.map((p) => p.file))].join(', ')}` : ''}`));
    } else console.log(`\n${bold(g.list.every((n) => n.code === 'N13') ? 'Untagged headings' : 'The project')}`);
    for (const n of g.list) {
      const word = n.code === 'N02' && n.severity === 'info' ? (n.uses ? 'waits on' : 'waited on') : LABEL[n.code] || n.code;
      const label = (SEV[n.severity] || dim)(pad(word, 11));
      const text = !n.details?.length ? `${n.message} ${dim(`(${n.code})`)}`
        : n.code === 'N03' ? `${n.details.length} to answer ${dim('(N03)')}:`
          : n.empty ? `${n.message}. Answer these first ${dim('(N05)')}:`
          : `${n.message.split('. ')[0]}. Answer these for ${n.next} ${dim('(N01)')}:`;
      console.log(`    ${label} ${wrap(text, 16, 16).slice(16)}`);
      for (const d of n.details || []) console.log(wrap(`• ${d}`, 18, 16));
    }
    if (it) { const s = nextStep(it, g.list); if (s) console.log(wrap(cyan(`→ Next: ${s}.`), 6, 4)); }
  }
}

function nudgesAt(base) {
  const prefix = execFileSync('git', ['-C', cfg.root, 'rev-parse', '--show-prefix'], { encoding: 'utf8' }).trim();
  const res = (Array.isArray(cfg.docs) ? cfg.docs : [cfg.docs]).map(globRe);
  const files = execFileSync('git', ['-C', cfg.root, 'ls-tree', '-r', '--name-only', base, '--', '.'], { encoding: 'utf8' })
    .split('\n').filter((f) => f.endsWith('.md') && res.some((r) => r.test(f)) && f !== cfg.index && f !== cfg.questions && !f.startsWith(`${planDir(cfg)}/`));
  const read = (rel) => execFileSync('git', ['-C', cfg.root, 'show', `${base}:${prefix}${rel}`], { encoding: 'utf8' });
  return evaluate(cfg, { read, files }).nudges;
}

switch (cmd) {
  case 'status': {
    let items = model.items;
    if (opt('focus')) items = items.filter((it) => (it.focus || 'now') === opt('focus'));
    if (opt('about')) items = items.filter((it) => it.about.includes(opt('about')));
    if (flag('json')) {
      json({ format: 'anaxi/1', settings: { profile: cfg.profile, stage: cfg.stage }, stages: model.stages, plans: model.plans.map(planJson), items: items.map(itemJson), nudges: model.nudges,
        inactive: model.inactive.map(itemJson), deleted: [...model.retired].map(([id, r]) => ({ id, ...r })) });
      break;
    }
    console.log(header());
    for (const n of model.nudges.filter((x) => x.code === 'N39')) console.log(yellow(`⚠️ ${n.message} (N39)`)); // @version-pin
    for (const n of model.nudges.filter((x) => x.code === 'N43')) console.log(`⤴ ${n.message} (N43)`); // @upgrade
    console.log(stageLine(model));
    if (planLine(model)) console.log(planLine(model));
    { const o = overseerLine(cfg); if (o) console.log(o); } // @overseer, when it's on
    if (flag('upkeep')) { // the session-start hook, near the top so it isn't cut (@decision-round, @upkeep): what's ready to settle, and the routine work
      const u = upkeep(model), ready = u.person.find((x) => x.code === 'round');
      if (ready) console.log(`⚑ round: ${ready.text.replace(/: anaxi-check round$/, '')} (anaxi-check round)`);
      const l = upkeepLine(u); if (l) console.log(l);
    }
    const B = usesBuilt(model.all);
    console.log(`\n   ${pad('Item', 34)} ${pad('Depth', 8)} ${pad('Target', 12)} ${B ? `${pad('Built', 6)} ` : ''}${pad('Open', 5)} Uses`);
    for (const it of items) console.log(statusRow(it, B));

    if (items.some((it) => it.depthN < it.claimedN)) console.log(dim('\nD1 (D4?): the text shows D1 of the D4 it claims; levels count only up to the first one with nothing written (N05)'));
    if (items.some((it) => it.unmarked && it.depthN < it.claimedN)) console.log(dim('— (D3?): no text in it is marked with a level, so nothing counts yet (N05)'));
    const past = model.inactive.filter((it) => !it.parent || it.parent.lifecycle === 'current');
    if (past.length && flag('all')) {
      console.log('');
      for (const it of past) console.log(`${pad(icon(it.lifecycle), 3)}${pad(`${it.id ? it.id + ' ' : ''}${it.title}`.slice(0, 33), 34)} ${lifeText(it)}${it.successor ? ` → ${name(it.successor)}` : ''}`);
    } else if (past.length) console.log(dim(`\n${past.length} superseded, retired or archived (not counted): ${past.map(name).join(', ')} · --all lists them`));
    const skipped = model.questions.list.filter((q) => q.skippedAll);
    for (const q of skipped) console.log(`\nskip-all ${q.id}: ${q.skippedAll}`);
    const waiting = openDecisions(model).filter((q) => q.decideBy === 'person');
    if (waiting.length) console.log(`\n⚑ ${waiting.length} decision${waiting.length > 1 ? 's wait' : ' waits'} on a person; first ${waiting[0].item} #${waiting[0].n}${waiting[0].unblocks.length ? ` (unblocks ${waiting[0].unblocks.length})` : ''} · anaxi-check decisions`);
    const runway = model.nudges.find((n) => n.code === 'N28');
    if (runway) console.log(dim(`ℹ️ ${runway.message}`));
    if (model.errors.length) console.log(`\n${model.errors.length} error(s): run \`anaxi-check check\``);
    break;
  }

  case 'nudges': {
    const target = positional[0];
    let list = target && !flag('all') ? model.nudges.filter((n) => n.item === find(target).key) : model.nudges;
    if (opt('diff')) {
      let before;
      try { before = nudgesAt(opt('diff')); } catch (e) { die(`--diff: ${e.message.split('\n')[0]}`); }
      const seen = new Set(before.map((n) => `${n.code}|${n.item}|${n.message}`));
      list = list.filter((n) => !seen.has(`${n.code}|${n.item}|${n.message}`));
    }
    if (flag('json')) json({ format: 'anaxi/1', nudges: list });
    else if (!list.length) { // one item with nothing to do: say whether that's because it's designed enough
      const it = target && !flag('all') ? find(target) : null;
      console.log(opt('diff') ? 'No new nudges.' : it?.status === 'enough' ? `${name(it)} ${it.depth} 🎯 enough${it.effectiveN < it.targetN ? ` for now (full target ${LV(it.targetN)})` : ''}: nothing to do, stop.${it.caveats ? ` Caveats: ${it.caveats}` : ''}` : 'No nudges: nothing to do.');
    }
    else printNudges(list);
    process.exitCode = list.some((n) => n.severity === 'block') ? 1 : 0;
    break;
  }

  case 'gate': {
    const it = find(positional[0]);
    const g = gate(model, it);
    if (flag('json')) json({ format: 'anaxi/1', item: it.key, ready: g.ready, why: g.why });
    else console.log(g.ready ? `N09 READY    ${name(it)} — ${LV(it.depthN)} 🎯, nothing open, every use deep enough`
      : `N09 BLOCKED  ${name(it)} — ${g.why.join(' · ')}`);
    process.exitCode = g.ready ? 0 : 1;
    break;
  }

  case 'questions': {
    if (flag('repeated') || flag('skips')) {
      const groups = new Map();
      for (const it of model.items) {
        const keys = flag('repeated')
          ? it.checklist.map((q) => [q.text.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').trim(), q.text])
          : it.skip.map((s) => [`${s.id} (${(s.reason || '').toLowerCase()})`, `${s.id} (${s.reason})`]);
        for (const [k, label] of keys) { if (!groups.has(k)) groups.set(k, { label, items: [] }); groups.get(k).items.push(name(it)); }
      }
      const hits = [...groups.values()].filter((g) => g.items.length > 1);
      if (!hits.length) console.log(flag('repeated') ? 'No question repeats across items.' : 'No skip repeats across items.');
      for (const g of hits) console.log(`${g.items.length}× ${g.label}\n   ${g.items.join(', ')}`);
      break;
    }
    const it = find(positional[0]);
    const only = opt('level');
    const top = Math.max(it.targetN ?? topLevel(), it.depthN ?? 0);
    console.log(`${name(it)} — ${it.title} · depth ${it.depth} · target ${targetText(it)}`);
    for (let n = 0; n <= top; n++) {
      const L = LV(n);
      if (only && only !== L) continue;
      const qs = it.questions.filter((q) => q.level === L);
      const own = it.checklist.filter((q) => q.level === L || (q.level == null && n === Math.min((it.depthN ?? -1) + 1, topLevel())));
      if (!qs.length && !own.length) continue;
      const def = cfg.levels[L] || {};
      console.log(`\n${L}${def.name ? ` ${def.name}` : ''}${n <= (it.depthN ?? -1) ? ' (claimed)' : n <= (it.effectiveN ?? -1) ? ' (needed now)' : ''}${def.done ? dim(` · done when ${def.done}`) : ''}`);
      for (const q of qs) console.log(`  ${pad(q.id, 18)} ${q.skipped ? `[skipped: ${q.skipped}] ` : ''}${q.optional ? '[opt] ' : ''}${q.text}${q.source === 'project' ? '  · project' : ''}`);
      for (const q of own) console.log(`  ${pad(q.checked ? '[x] item' : '[ ] item', 18)} ${q.text}${q.answer ? ` → ${q.answer}` : ''}`);
    }
    const skipped = model.questions.list.filter((q) => q.skippedAll);
    if (skipped.length) console.log(`\nskipped project-wide: ${skipped.map((q) => q.id).join(', ')}`);
    console.log('\nWhether each one is answered needs reading: ask the skill (procedure 4), or a reviewer.');
    break;
  }

  case 'file': { // the code map: which items a code or config file belongs to (@code-map)
    if (!positional[0]) { console.error('usage: anaxi-check file <path>'); process.exitCode = 2; break; }
    const real = (p) => { try { return fs.realpathSync(p); } catch { return path.join(real(path.dirname(p)), path.basename(p)); } }; // /var vs /private/var
    const rel = path.relative(real(cfg.root), real(path.resolve(positional[0]))).split(path.sep).join('/');
    const r = fileReport(model, rel, process.cwd());
    if (flag('json')) { json({ file: positional[0], items: r }); break; }
    if (!r.length) { console.log(`${positional[0]}: no item lists it in code:${underRoot(cfg, rel) ? ' no item (under a code root)' : ''}`); break; }
    console.log(`${positional[0]} belongs to:`);
    for (const x of r) console.log(`  ${icon(x.status)} ${x.id} ${x.title} · ${x.shown || '—'} of ${x.target || '—'}${x.built ? ` · built ${x.built}` : ''}${x.drift ? ' · design changed after the code (N23)' : ''}${x.ready ? '' : ' · not ready'}\n      design: ${x.doc}${x.contract.length ? ` · contract: ${x.contract.join(', ')}` : ''}`);
    break;
  }

  case 'outline': {
    const doc = !model.byId.has(positional[0]) && !model.all.some((x) => x.file === positional[0]) && findOther(model, positional[0]);
    if (doc) { // @other-docs: a doc outside the design, outlined the same way
      const o = otherOutline(model, doc);
      if (flag('json')) { json({ doc, other: true, note: OTHER_NOTE, outline: o }); break; }
      console.log(`${path.relative(process.cwd(), path.join(cfg.root, doc))} · ${OTHER_NOTE}`);
      for (const e of o) console.log(`  ${pad('#'.repeat(e.depth) || '·', 8)} ${pad(e.label.slice(0, 34), 35)} ${pad(`${e.words}w`, 6)} ${dim(`:${e.line}`)}${e.first ? `\n${' '.repeat(11)}${dim(e.first)}` : ''}`);
      break;
    }
    const it = find(positional[0]);
    const o = outline(model, it, { at: opt('at') });
    if (flag('json')) { json({ item: it.id || it.title, outline: o }); break; }
    console.log(`${name(it)} — ${it.title} · ${depthText(it)} of ${targetText(it)}`);
    for (const e of o) console.log(`  ${pad(e.level || '·', 8)} ${pad(e.label.slice(0, 34), 35)} ${pad(`${e.words}w`, 6)} ${dim(`${e.file}:${e.line}`)}${e.first ? `\n${' '.repeat(11)}${dim(e.first)}` : ''}`);
    break;
  }

  case 'uses': {
    const it = find(positional[0]);
    console.log(`${name(it)} uses: ${it.uses.map((u) => (u.item ? `${name(u.item)} (${u.item.depth})` : u.raw)).join(', ') || 'nothing'}`);
    const deps = dependents(model, it);
    const direct = model.items.filter((x) => x.uses.some((u) => u.item === it));
    if (direct.length) console.log(`used directly by: ${direct.map(name).join(', ')}`);
    console.log(deps.length ? `used by ${deps.length} in all: ${direct.length} directly, the rest through them (each item once, under the first path that reaches it)` : 'used by: nobody');
    for (const d of deps) console.log(`  ${'  '.repeat(d.hop - 1)}${name(d.item)} — ${d.item.title} (${d.item.depth}${d.item.focus && d.item.focus !== 'now' ? `, focus ${d.item.focus}` : ''})`);
    break;
  }

  case 'index': {
    const out = opt('out') || cfg.index;
    const file = path.resolve(cfg.root, out);
    if (flag('path')) { console.log(file); break; }
    const text = renderIndex(model, path.posix.normalize(path.relative(cfg.root, file).split(path.sep).join('/')));
    if (flag('check')) {
      const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      if (current === text) console.log(`${out} is up to date.`);
      else { console.error(`${out} is stale. Run: anaxi-check index`); process.exitCode = 1; }
      break;
    }
    fs.writeFileSync(file, text);
    console.log(`wrote ${path.relative(process.cwd(), file)} (${model.items.length} items, ${model.nudges.length} nudges)`);
    break;
  }

  case 'roots': { // @init-existing: suggest code.roots from git's files; --write puts them in anaxi.json if it has none
    const set = cfg.code?.roots?.length, sug = set ? null : suggestRoots(cfg);
    if (flag('json')) { json({ format: 'anaxi/1', set: set ? cfg.code.roots : null, ...(sug || {}) }); break; }
    if (set) { if (!flag('if-unset')) console.log(`code.roots is set: ${cfg.code.roots.join(', ')}; nothing suggested`); break; }
    if (!sug.roots.length) { console.log('no code found to suggest roots from (code.roots lists the folders your source is in)'); break; }
    const code = { roots: sug.roots, ...(sug.ignore.length ? { ignore: sug.ignore } : {}) };
    console.log(`code.roots: ${JSON.stringify(sug.roots)} (${sug.roots.map((r) => sug.counts[r]).join(', ')} files)${sug.ignore.length ? ` · code.ignore: ${JSON.stringify(sug.ignore)}` : ''}`);
    if (flag('write')) {
      if (!cfg.file) die('no anaxi.json to write to (anaxi-init.sh makes one)', 1);
      const j = JSON.parse(fs.readFileSync(cfg.file, 'utf8'));
      j.code = { ...(j.code || {}), ...code };
      fs.writeFileSync(cfg.file, `${JSON.stringify(j, null, 2)}\n`);
      console.log(`wrote them to ${path.relative(process.cwd(), cfg.file) || 'anaxi.json'}; anaxi-check truth now lists files no item owns`);
    } else console.log(dim(`anaxi-check roots --write puts them in anaxi.json: "code": ${JSON.stringify(code)}`));
    break;
  }

  case 'cost': { // @change-cost: what each change touched, design against code, from git
    const last = opt('last') ? +opt('last') : 50;
    if (!Number.isInteger(last) || last < 1) die('--last takes a number of changes, e.g. --last 100');
    const c = cost(model, { last });
    if (flag('json')) { json(c); break; }
    console.log(costText(c));
    break;
  }
  case 'upgrade': { // @upgrade: what each release since the project's pin asks of it, then --done writes the new pin
    const from = opt('from');
    if (from && !/^\d+\.\d+$/.test(from)) die('--from takes a version as X.Y, e.g. --from 0.14');
    const u = upgrade(model, { from });
    if (flag('done')) {
      let d; try { d = upgradeDone(model, u); } catch (e) { die(e.message, e.code ?? 2); }
      console.log(`${path.relative(process.cwd(), model.cfg.file) || 'anaxi.json'}: "anaxi": ${d.before ? `"${d.before}"` : '(none)'} → "${d.after}"`);
      for (const p of d.still) console.log(`still old: ${p.code} on ${p.found.map((f) => f.item || 'the project').join(', ')}: they stay in nudges until fixed`);
      break;
    }
    if (flag('json')) { json(u); break; }
    console.log(upgradeText(u));
    break;
  }
  case 'doctor': { // @doctor: is Anaxi set up right here? Read-only; exit 1 when something is broken
    const checks = [...doctor(cfg, model), ...overseerChecks(cfg), ...[overseerSuggestion(model)].filter(Boolean)];
    if (flag('json')) json({ format: 'anaxi/1', checks });
    else {
      const mark = { ok: green('✓'), warn: yellow('!'), fail: red('✗') };
      for (const c of checks) console.log(`${mark[c.level]} ${pad(c.check, 11)} ${c.text}${c.fix ? dim(` → ${c.fix}`) : ''}`);
      const n = (l) => checks.filter((c) => c.level === l).length;
      console.log(`\ndoctor: ${n('ok')} ok, ${n('warn')} to fix, ${n('fail')} broken`);
    }
    process.exitCode = checks.some((c) => c.level === 'fail') ? 1 : 0;
    break;
  }

  case 'check': {
    if (flag('json')) { json({ format: 'anaxi/1', version: VERSION, errors: model.errors, warnings: model.warnings, unmapped: unmapped(model), pin: model.nudges.find((n) => n.code === 'N39') || null }); process.exitCode = model.errors.length ? 2 : 0; break; }
    for (const e of model.errors) console.log(`error   ${e}`);
    const old = model.nudges.filter((n) => n.code === 'N39'); // @version-pin
    for (const w of [...old.map((n) => `${n.message} (N39)`), ...model.warnings]) console.log(`warning ${w}`);
    for (const it of model.items) if (it.depth && lv(it.depth) < 0) console.log(`error   ${it.file}:${it.line}: bad depth`);
    if (!model.errors.length && !model.warnings.length && !old.length) console.log(`ok · ${header()}`);
    process.exitCode = model.errors.length ? 2 : 0;
    break;
  }

  case 'new': {
    const slugName = positional[0];
    if (!slugName || !/^[a-z0-9][a-z0-9-]*$/.test(slugName)) die('new needs a name in lower-case-with-dashes, e.g. anaxi-check new recurring-tasks');
    if (model.byId.has(`@${slugName}`)) die(`@${slugName} already exists in ${model.byId.get(`@${slugName}`).file}`);
    const title = opt('title') || slugName.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
    const dir = opt('in') || path.posix.join(path.posix.dirname(cfg.questions || 'docs/x'), 'features');
    const rel = path.posix.join(dir, `${slugName}.md`);
    const file = path.join(cfg.root, rel);
    if (fs.existsSync(file)) die(`${rel} already exists`);
    let text = fs.readFileSync(path.join(METHOD_DIR, 'templates', flag('small') ? 'item.md' : 'TDD.md'), 'utf8')
      .replace(/"@your-id"/g, `"@${slugName}"`).replace(/@your-id/g, `@${slugName}`)
      .replace(/^# Title$/m, `# ${title}`).replace(/^## Item title$/m, `## ${title}`)
      .replace(/^- \[ \] D1 · (Open question )?…$/m, '<!-- - [ ] D3 · a question you can\'t answer yet -->');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    console.log(`created ${rel} (@${slugName})`);
    console.log(`\nNext:\n  1. Write the why (Context and goals, Non-goals) and score the four risk factors in the front matter.\n  2. Run: anaxi-check nudges @${slugName}   (or ask Claude: "assess ${rel} with anaxi")`);
    break;
  }

  case 'context': {
    const it = find(positional[0]);
    if (opt('at') && lv(opt('at')) < 0) die(`--at ${opt('at')}: this project's levels are ${LV(0)}–${LV(topLevel())}`);
    const usesAs = opt('uses') || 'full';
    if (!['full', 'outline'].includes(usesAs)) die(`--uses ${usesAs}: full (the default) or outline`);
    const c = context(model, it, { at: opt('at'), history: flag('history'), uses: usesAs });
    c.gate = gate(model, it.successor && !flag('history') && it.lifecycle !== 'current' ? it.successor : it);
    if (flag('json')) { json(c); break; }
    const head = (x) => `# ${x.id || x.title} · ${x.title} · read at ${x.at} (depth ${x.shown && x.shown !== x.depth ? `${x.shown}, claims ${x.depth}` : x.depth || '—'}, target ${x.target || '—'}) · ${x.file}:${x.line}`;
    if (c.note) console.log(`> ${c.note}\n`);
    console.log(`${head(c.item)}\n\n${c.item.markdown}`);
    const further = c.uses.filter((u) => usesAs === 'outline' && !u.direct);
    for (const u of c.uses.filter((x) => !further.includes(x))) {
      console.log(`\n---\n\n${head(u)} · used by ${u.via}${u.replaces ? ` (replaces ${u.replaces})` : ''}\n`);
      if (u.outline) for (const e of u.outline) console.log(`  ${pad(e.level || '·', 8)} ${e.label}${e.first ? ` · ${e.first}` : ''} ${dim(`${e.file}:${e.line}`)}`);
      else console.log(u.markdown);
    }
    if (further.length) console.log(`\n---\n\nWhat those use in turn (${further.length}), not outlined:\n${further.map((u) => `  ${u.id || u.title} — ${u.title} (via ${u.via})`).join('\n')}`);
    if (usesAs === 'outline' && c.uses.length) console.log(dim(`\nEach use as its outline. To read one: anaxi outline @id, or context @id --at Dn; to build, context ${name(it)} without --uses.`));
    console.log(`\n---\n${c.gate.ready ? 'N09 READY' : `N09 BLOCKED: ${c.gate.why.join(' · ')}`}`);
    break;
  }

  case 'supersede': case 'retire': case 'archive': case 'restore': case 'delete': {
    try {
      const r = transition(model, cmd, { item: find(positional[0]), by: opt('by') && find(opt('by')), why: opt('why'),
        date: opt('date'), force: flag('force'), dryRun: flag('dry-run') });
      for (const line of r.log) console.log(line);
      if (!flag('dry-run')) console.log(dim('\nRegenerate the index: anaxi-check index (the pre-commit hook does it too)'));
    } catch (e) { die(e.message); }
    break;
  }

  case 'gate-files': { // the gate at commit (@gate-everywhere): the same rule as the edit hook, for every tool
    if (!cfg.file) break; // not an Anaxi project: nothing to say
    const git = (args) => execFileSync('git', args, { cwd: cfg.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const staged = flag('staged'), mode = staged ? cfg.gate?.commit || 'warn' : 'block';
    if (mode === 'off') break;
    let m = model, files, exists, top = null;
    try { top = git(['rev-parse', '--show-toplevel']).trim(); } catch { if (staged) break; }
    let skipped = null;
    if (staged) {
      let branch = ''; try { branch = git(['rev-parse', '--abbrev-ref', 'HEAD']).trim(); } catch { /* no commits yet */ }
      if ((cfg.gate?.spikeBranches || []).some((g) => globRe(g).test(branch))) skipped = 'spike';
      const added = new Set();
      files = git(['diff', '--cached', '--name-status', '--diff-filter=ACMR']).split('\n').filter(Boolean).map((l) => {
        const [st, ...ps] = l.split('\t'), abs = path.join(top, ps.at(-1));
        const rel = path.relative(cfg.root, abs).split(path.sep).join('/');
        if (/^[ACR]/.test(st)) added.add(rel);
        return abs;
      });
      exists = (rel) => !added.has(rel);
      // the design as it will be committed: a doc with unstaged changes is read from the index, so an unstaged
      // design edit can't pass a commit; the rest are the same on disk (one git call, not one per doc)
      const unstaged = new Set(git(['diff', '--name-only']).split('\n').filter(Boolean).map((p) => path.join(top, p)));
      const read = (rel) => { const abs = path.join(cfg.root, rel);
        if (unstaged.has(abs)) { try { return git(['show', `:${path.relative(top, abs).split(path.sep).join('/')}`]); } catch { /* not in the index */ } }
        return fs.readFileSync(abs, 'utf8'); };
      if (!skipped && files.some((f) => !/\.(md|markdown)$/i.test(f))) m = unstaged.size ? evaluate(cfg, { read }) : model;
    } else files = positional.map((p) => path.resolve(p));
    const held = [], notes = [];
    if (!skipped) for (const abs of files) {
      const rel = path.relative(cfg.root, abs).split(path.sep).join('/');
      if (/\.(md|markdown)$/i.test(rel) || path.basename(rel) === 'anaxi.json') continue;
      const h = gateFor(m, rel, { exists });
      if (h.length) { held.push({ file: path.relative(process.cwd(), abs), items: h }); continue; }
      const plans = itemsForFile(m, rel).filter((it) => it.built !== 'yes' && !gate(m, it).ready);
      if (plans.length) notes.push({ file: path.relative(process.cwd(), abs), items: plans.map((it) => it.id || it.title) });
    }
    if (flag('json')) json({ format: 'anaxi/1', mode, held, notes, skipped });
    else {
      if (skipped) console.log(`anaxi: spike branch, the gate isn't checked`);
      if (held.length) {
        console.error(`anaxi: ${held.length} file${held.length > 1 ? 's are' : ' is'} held by the gate`);
        for (const h of held) for (const b of h.items) console.error(`  ${h.file} → ${b.id} (${b.title}, ${b.file}): ${b.depth} of ${b.target || '—'}; ${b.why.join('; ')}`);
      }
      for (const n of notes) console.error(`note: ${n.file} is shared code; ${n.items.join(', ')} (not ready) plans changes here`);
      if (held.length) console.error(`→ Design it first (answer its questions, write its levels), or explore on a spike/ branch.${
        mode === 'warn' ? '\n  (warning only: gate.commit is "warn" in anaxi.json, so the commit goes ahead)' : staged ? '\n  bypass: git commit --no-verify' : ''}`);
    }
    process.exitCode = held.length && mode === 'block' ? 1 : 0;
    break;
  }

  case 'decisions': { // what waits on whom (@decided), or who answered what (--who)
    const items = positional[0] && !flag('all') ? [find(positional[0])] : model.items;
    if (flag('who')) {
      const r = decidedReport(model, items);
      if (flag('json')) { json({ format: 'anaxi/1', decided: r, flags: r.filter((q) => q.flags.length) }); break; }
      if (!r.length) { console.log('Nothing answered yet.'); break; }
      // an audit: only the answers to check, unless asked for all (or for one item); the answers themselves: why @id
      const all = flag('all') || !!positional[0], shown = all ? r : r.filter((q) => q.flags.length), flagged = r.filter((q) => q.flags.length);
      const count = (f) => flagged.filter((q) => q.flags.includes(f)).length;
      const kinds = [['agent-ticked', 'a person\'s question answered by an agent'], ['agent-recorded', 'a person\'s name written in an agent\'s commit: did they say it?'], ['unrecorded', 'no name on the answer']].filter(([f]) => count(f));
      console.log(flagged.length ? `${flagged.length} of ${r.length} answers to check: ${kinds.map(([f, why]) => `${count(f)} ${f} (${why})`).join(', ')}` : `${r.length === 1 ? 'The answer has' : `All ${r.length} answers have`} a name, and none needs checking.`);
      if (shown.length) console.log('');
      for (const q of shown) console.log(`${q.flags[0] ? yellow(pad(q.flags[0], 14)) : dim(pad('ok', 14))} ${pad(`${q.item} #${q.n}`, 20)} ${q.text.length > 56 ? `${q.text.slice(0, 55)}…` : q.text} ${dim(`· ${q.by || '?'}${q.day ? ` ${q.day}` : ''}${q.commit && q.flags.length ? ` · commit ${q.commit.sha}` : ''}`)}`);
      console.log(dim(`\nThe answer and the person's words: anaxi why @id.${all ? '' : ` Every answer: decisions --who --all (${r.length}).`}`));
      break;
    }
    if (flag('pending')) { // @chat-answers
      const p = pendingAnswers(model, items).map(({ it, ...q }) => q);
      if (flag('json')) { json({ format: 'anaxi/1', pending: p }); break; }
      if (!p.length) { console.log('No answers from the chat wait to be recorded.'); break; }
      console.log(`${p.length} answer${p.length > 1 ? 's' : ''} given in the chat wait to be recorded:`);
      for (const q of p) console.log(`\n${q.decideBy === 'person' ? '⚑' : '·'} ${bold(`${q.item} #${q.n}`)} ${q.level || ''} ${q.text}\n    ${dim(`→ proposed: ${q.proposal || '—'}`)}\n    ${dim(`${q.chat.by} ${q.chat.day}: ${q.chat.quote}`)}`);
      console.log(cyan(`\n→ Record them all: anaxi-check decide --pending --accept${process.env.CLAUDECODE ? ' (in Claude Code, type it after ! so it runs as you)' : ''}.`));
      break;
    }
    const open = openDecisions(model, items);
    if (flag('json')) { json({ format: 'anaxi/1', open }); break; }
    if (!open.length) { console.log('Nothing open.'); break; }
    const person = open.filter((q) => q.decideBy === 'person');
    console.log(`⚑ ${person.length} for a person · ${open.length - person.length} anyone's`);
    for (const q of open) console.log(`\n${q.decideBy === 'person' ? '⚑' : '·'} ${bold(`${q.item} #${q.n}`)} ${q.level || ''} ${q.text}${q.proposal ? `\n    ${dim(`→ proposed: ${q.proposal}`)}` : ''}${q.unblocks.length ? `\n    ${dim(`unblocks ${q.unblocks.join(', ')}`)}` : ''}`);
    if (person.length) console.log(cyan(`\n→ Answer: anaxi-check decide @id N "your answer" (or --accept the proposal)${process.env.CLAUDECODE ? '; in Claude Code, type it after ! so it runs as you' : ''}.`));
    break;
  }

  case 'decide': { // the person's command: the edit hook refuses it from an agent (@decided)
    if (flag('pending')) { // every answer given in the chat, recorded as given (@chat-answers)
      if (!flag('accept') && !flag('dry-run')) die('decide --pending records the proposals as answered in the chat: pass --accept, or --dry-run to see them first', 2);
      const p = pendingAnswers(model);
      if (!p.length) { console.log('No answers from the chat wait to be recorded.'); break; }
      try {
        for (const q of p) {
          const r = decide(model, q.it, q.n, { accept: true, who: opt('as') || gitName(cfg.root), dryRun: flag('dry-run') });
          console.log(`${r.file}:${r.line}\n- ${r.before.trim()}\n+ ${r.after.trim()}\n`);
        }
      } catch (e) { die(e.message, e.code ?? 2); }
      console.log(flag('dry-run') ? dim(`(dry run) ${p.length} to record`) : `${p.length} recorded. ${dim('Regenerate the index: anaxi-check index (the pre-commit hook does it too)')}`);
      break;
    }
    const it = find(positional[0]);
    try {
      const r = decide(model, it, positional[1], { answer: positional[2] || null, accept: flag('accept'), who: opt('as') || gitName(cfg.root), dryRun: flag('dry-run') });
      console.log(`${r.file}:${r.line}\n- ${r.before.trim()}\n+ ${r.after.trim()}`);
      if (!flag('dry-run')) console.log(dim('\nRegenerate the index: anaxi-check index (the pre-commit hook does it too)'));
    } catch (e) { die(e.message, e.code ?? 2); }
    break;
  }

  case 'plan': { // build plans (@plan): the work beside the design
    if (positional[0] === 'new') {
      const ids = positional.slice(1);
      if (!ids.length) die('plan new needs items: anaxi-check plan new @a [@b …]');
      const items = [...new Set(ids.map((q) => { const it = model.byId.get(q.startsWith('@') ? q : `@${q}`) || model.all.find((x) => x.title.toLowerCase() === q.toLowerCase());
        if (!it) die(`no item "${q}"`, 1); return it; }))];
      if (opt('name') && !/^[a-z0-9][a-z0-9-]*$/.test(opt('name'))) die('--name: lower-case-with-dashes');
      const sk = skeleton(model, items, { name: opt('name'), title: opt('title'), gate: (it) => gate(model, it) });
      const file = path.join(cfg.root, sk.rel);
      if (flag('dry-run')) { console.log(`${sk.rel} (dry run)\n\n${sk.text}`); break; }
      if (fs.existsSync(file)) die(`${sk.rel} already exists; pass --name to make another`, 1);
      try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, sk.text); } catch (e) { die(`can't write ${sk.rel}: ${e.message}`); }
      const waiting = items.filter((it) => !gate(model, it).ready);
      console.log(`created ${path.relative(process.cwd(), file)} (${items.length} item${items.length > 1 ? 's' : ''}${sk.made ? `, design at ${sk.made}` : ''})`);
      if (waiting.length) console.log(yellow(`not ready yet: ${waiting.map(name).join(', ')} (marked ⏳ in the plan; the gate still holds their code)`));
      console.log(dim('\nNext: break each slice into tasks from the item\'s contract (/anaxi:plan does it), then tick tasks in the same commit as their code.'));
      break;
    }
    if (positional[0] === 'close') { // @build-state: built: yes on every verified item, and the plan done
      const p = model.plans.find((x) => x.name === positional[1]);
      if (!p) die(`no plan "${positional[1] || ''}" (anaxi-check plan --all lists them)`, 1);
      const day = new Date().toLocaleDateString('sv'), dry = flag('dry-run');
      let since = ''; try { since = execFileSync('git', ['log', '-1', '--format=%cs', p.made], { cwd: cfg.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch {}
      const report = closeReport(model, p), open = planOpen(p, report);
      for (const r of report) {
        if (r.close && !dry) setField(cfg, r.it, 'built', `yes (${day})`);
        console.log(r.close ? `${green('✓')} ${r.id}: built: yes (${day})` : `${dim('·')} ${r.id}: left as it is, ${r.why}`);
        for (const n of (r.it?.asBuilt || []).filter((x) => !x.day || x.day >= since)) { const at = [n.day, n.where].filter(Boolean).join(' · '); console.log(dim(`    as built: ${at ? `${at}: ` : ''}${n.text}`)); }
      }
      if (open) { console.log(`plan "${p.name}": stays ${p.status}, ${open}`); break; }
      const abs = path.join(cfg.root, p.file), text = fs.readFileSync(abs, 'utf8');
      if (!dry) fs.writeFileSync(abs, /^status:.*$/m.test(text) ? text.replace(/^status:.*$/m, 'status: done') : text.replace(/^---\n/, '---\nstatus: done\n'));
      console.log(`${dry ? dim('(dry run) ') : ''}plan "${p.name}": status: done${dry ? '' : '. Regenerate the index: anaxi-check index'}`);
      break;
    }
    if (positional[0] === 'reread') { // @build-state: the plan was re-read against the design as it is now
      const p = model.plans.find((x) => x.name === positional[1]);
      if (!p) die(`no plan "${positional[1] || ''}" (anaxi-check plan --all lists them)`, 1);
      let sha; try { sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: cfg.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { die('plan reread needs git', 2); }
      const abs = path.join(cfg.root, p.file);
      fs.writeFileSync(abs, rereadText(fs.readFileSync(abs, 'utf8'), sha, new Date().toLocaleDateString('sv'), opt('note')));
      console.log(`plan "${p.name}": made: ${sha}, noted under Found on the way`);
      break;
    }
    const named = positional[0], showOpen = flag('open') || !!named; // a plan by name, or --open: what's left in it, task by task
    if (named && !model.plans.some((p) => p.name === named)) die(`no plan "${named}" (anaxi-check plan --all lists them)`, 1);
    const list = model.plans.filter((p) => (named ? p.name === named : flag('all') || p.status === 'active'));
    if (flag('json')) { json({ format: 'anaxi/1', plans: list.map(planJson) }); break; }
    if (!list.length) { console.log(model.plans.length ? `No active plans (${model.plans.length} in ${planDir(cfg)}/; --all lists them).` : `No plans yet. Make one: anaxi-check plan new @a @b (or /anaxi:plan).`); break; }
    for (const p of list) {
      console.log(`▤ ${bold(p.name)} · ${p.status} · ${p.done} of ${p.total} tasks · gates ${p.gates.done}/${p.gates.total} ${dim(`· ${p.file}${p.made ? ` · design at ${p.made}` : ''}`)}`);
      for (const s of p.slices.filter((x) => x.total)) console.log(`    ${pad(s.title.slice(0, 50), 51)} ${pad(`${s.done}/${s.total}`, 6)}${s.gates.total ? dim(` gates ${s.gates.done}/${s.gates.total}`) : ''}`);
      if (!showOpen) continue;
      if (!p.open.length) { console.log(green('  Nothing open: every task and gate is ticked.')); continue; }
      console.log(`  Open (${p.open.length}):`);
      let sec;
      for (const t of p.open) {
        if (t.section !== sec) {
          sec = t.section; console.log(`    ${bold(sec || '(before the first heading)')}`);
          const it = t.item && model.byId.get(t.item); // what the open work holds back: the item's mark, or only the plan
          if (it) console.log(dim(`      ${it.built === 'yes' ? `${t.item} is marked built${it.builtChecked ? ` (${it.builtChecked})` : ''}: this doesn't hold its code or the gate, only closing plan ${p.name}`
            : `${t.item} isn't built yet: it stays ${it.stage || 'building'} until these are ticked, then set built: yes`}`));
        }
        console.log(`${wrap(`${t.sub ? '  ' : ''}- [ ] ${t.text}`, 12, 6)}\n${' '.repeat(12)}${dim(`${p.file}:${t.line}`)}`);
      }
    }
    if (!showOpen && list.some((p) => p.open.length)) console.log(dim('\nanaxi plan --open (or plan NAME) lists the open tasks, with file:line.'));
    break;
  }

  case 'drift': { // @drift-both: what changed on each side of built items since they were checked
    const list = positional[0] ? [find(positional[0])] : model.items.filter((it) => it.built === 'yes' && it.lifecycle === 'current');
    const rows = list.map((it) => ({ it, d: it.changes || driftOf(model, it) }));
    const shown = positional[0] || flag('all') ? rows : rows.filter((r) => r.d && r.d.side !== 'none');
    if (flag('json')) json({ format: 'anaxi/1', items: shown.map((r) => ({ id: r.it.id, title: r.it.title, drift: r.d })) });
    else if (!shown.length) console.log(`Nothing moved on ${rows.length} built item${rows.length === 1 ? '' : 's'} since they were checked.`);
    else console.log(shown.map((r) => driftText(r.it, r.d)).join('\n\n'));
    process.exitCode = flag('fail') && rows.some((r) => r.d?.over && r.d.side !== 'design') ? 1 : 0;
    break;
  }

  case 'verify': { // @drift-both: the one writer; --bundle reads what whoever checks needs, in one go
    const it = find(positional[0]);
    if (it.built !== 'yes') die(`${name(it)} isn't built (built: ${it.built || 'not set'}): nothing to verify`, 2);
    const d = it.changes || driftOf(model, it);
    if (flag('bundle')) {
      const words = opt('words') ? +opt('words') : 3000;
      console.log(verifyBundle(model, it, d, bundleContracts(model, it, { uses: opt('uses') === 'full' ? 'full' : 'outline', words }), { words }));
      break;
    }
    const file = path.join(cfg.root, it.file), src = fs.readFileSync(file, 'utf8').split('\n');
    const from = it.declared === 'front-matter' ? 0 : Math.max(0, it.line - 1);
    const n = src.findIndex((l, i) => i >= from && /(^|[\s>|,])built:\s*(yes|partly)\b/.test(l)); // an old partly keeps its word (N40 asks for the split); only the day changes
    if (n < 0) die(`can't find ${name(it)}'s built: mark in ${it.file}`, 2);
    const today = (() => { const x = new Date(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; })();
    const word = /built:\s*partly/.test(src[n]) ? 'partly' : 'yes';
    const before = src[n].match(/built:\s*(yes|partly)(\s*\([^)]*\))?/)[0], after = `built: ${word} (${today}${opt('by') === 'agent' ? ', agent' : ''})`;
    if (!flag('dry-run')) { src[n] = src[n].replace(before, after); fs.writeFileSync(file, src.join('\n')); }
    if (flag('json')) { json({ format: 'anaxi/1', item: it.id, before, after, written: !flag('dry-run'), cleared: d }); break; }
    console.log(`${it.file}: ${before} → ${after}${flag('dry-run') ? ' (dry run: nothing written)' : ''}`);
    if (d && d.side !== 'none') console.log(dim(driftText(it, d)));
    break;
  }

  case 'truth': { // do the docs still describe the code? N25, N33, N38 (@shared-hook); warns unless gate.truth is block
    const TRUTH = ['N25', 'N33', 'N38'];
    let list = model.nudges.filter((n) => TRUTH.includes(n.code)), behind = { items: [], shared: [] };
    if (flag('staged')) {
      const git = (args) => execFileSync('git', args, { cwd: cfg.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      let staged = [];
      try { const top = git(['rev-parse', '--show-toplevel']).trim(); const root = fs.realpathSync(cfg.root); staged = git(['diff', '--cached', '--name-only']).split('\n').filter(Boolean).map((f) => path.relative(root, path.join(top, f)).split(path.sep).join('/')); } catch {}
      const set = new Set(staged), touched = new Set(model.items.filter((it) => set.has(it.file) || staged.some((f) => itemsForFile(model, f).includes(it))).map((it) => it.key));
      for (const p of model.plans) if (set.has(p.file)) for (const s of p.slices) if (s.item) touched.add(model.byId.get(s.item)?.key);
      list = list.flatMap((n) => {
        if (n.code !== 'N33') return touched.has(n.item) ? [n] : [];
        const files = n.files.filter((f) => set.has(f));
        return files.length ? [{ ...n, files, message: `${files.length} staged file${files.length > 1 ? 's' : ''} belong${files.length > 1 ? '' : 's'} to no item: ${files.slice(0, 3).join(', ')}${files.length > 3 ? ' …' : ''}; add them to the code: of the item they implement, or to code.ignore` }] : [];
      });
      behind = designBehind(model, staged); // @drift-both: a built item's code changes, its design doesn't (only warns)
    }
    const block = cfg.gate?.truth === 'block';
    if (flag('json')) json({ format: 'anaxi/1', mode: block ? 'block' : 'warn', nudges: list, behind });
    else {
      for (const n of list) console.log(`${n.code} ${n.item ? `${model.items.find((it) => it.key === n.item)?.id || n.title} ` : ''}${n.message}`);
      for (const l of behindText(behind)) console.log(l);
    }
    if (list.length && !flag('json')) console.log(dim(block ? '\nThe docs no longer describe the code (gate.truth: block); bypass: git commit --no-verify' : '\nThe docs no longer describe the code: fix them in this commit, or soon ("gate": { "truth": "block" } makes this stop a commit)'));
    process.exitCode = block && list.length ? 1 : 0;
    break;
  }

  case 'infer': { // @infer: the bundle an agent drafts an item's proposals from
    const it = find(positional[0]), b = infer(model, it);
    if (flag('json')) { json(b); break; }
    console.log(`${bold(name(it))} ${it.title} · ${b.item.file} · depth ${b.item.depth || '—'} of ${b.item.target || targetText(it)}${b.item.source ? ` · source: ${b.item.source}` : ''}`);
    console.log(`\n${bold(`Open questions (${b.open.length})`)}`);
    if (!b.open.length) console.log('  none');
    for (const q of b.open) console.log(`  ${pad(`#${q.n}`, 4)} ${pad(q.level || '·', 3)} ${q.decideBy === 'person' ? '⚑ person' : '· anyone'}  ${q.text}${q.proposal ? `\n${' '.repeat(10)}${dim(`→ proposed: ${q.proposal}`)}` : ''}${q.chat ? `\n${' '.repeat(10)}${dim(`answered in chat: ${q.chat.quote}`)}` : ''}`);
    console.log(`\n${bold('Project decisions')} ${dim(`("project" in anaxi.json: ${(cfg.project || []).join(', ') || 'none'})`)}`);
    if (!b.project.length) console.log('  none yet');
    for (const p of b.project) {
      console.log(`  ${p.id} ${p.title} · ${p.file}`);
      for (const a of p.answers) console.log(dim(`    #${a.n} ${a.text} → ${a.answer}`));
      console.log(wrap(dim(p.text), 4));
    }
    console.log(`\n${bold('Evidence')}`);
    for (const f of b.evidence.code) console.log(`  ${pad(f.path, 44)} ${pad(`${f.lines}`, 5)} ${dim(f.about || '')}`);
    if (b.evidence.more) console.log(dim(`  … ${b.evidence.more} more files in its code:`));
    if (!b.evidence.code.length) console.log(dim('  no code yet (code: lists none that git knows)'));
    if (b.evidence.tests.length) console.log(`  tests: ${b.evidence.tests.join(', ')}`);
    if (b.evidence.readme) console.log(`  readme: ${b.evidence.readme}`);
    console.log(cyan(`\n→ Next: write each answer as → proposed: <answer> (from <path or @id>) on its question, answering from the project decisions as "per @stack: …";
  show the person one scenario that carries them; record their reply: anaxi-check heard ${name(it)} all --said "<their words>" --record`));
    break;
  }

  case 'round': { // @decision-round: one numbered sheet, the project's choices first
    const th = opt('theme');
    if (th && !THEMES.includes(th)) die(`--theme: one of ${THEMES.join(', ')}`);
    const r = round(model, { all: flag('all'), theme: th });
    const file = saveRound(cfg, r);
    if (flag('json')) { json({ format: 'anaxi/1', saved: file ? path.relative(cfg.root, file) : null, ...r }); break; }
    if (!r.entries.length) console.log(r.unproposed.length ? 'Nothing ready to settle: no open question has a proposal yet.' : 'Nothing open.');
    let last = null;
    for (const e of r.entries) {
      if (e.theme !== last) { console.log(`\n${bold(e.theme[0].toUpperCase() + e.theme.slice(1))}`); last = e.theme; }
      console.log(`${pad(`${e.n}.`, 4)} ${e.decideBy === 'person' ? '⚑' : '·'} ${e.item} #${e.q} ${dim(e.level || '')} ${e.text}\n${wrap(`→ ${e.proposal}`, 7)}${e.unblocks.length ? `\n       ${dim(`unblocks ${e.unblocks.join(', ')}`)}` : ''}`);
    }
    if (r.unproposed.length) {
      console.log(`\n${bold('Needs a proposal first')} ${dim('(the agent drafts these: anaxi-check infer @id)')}`);
      const by = new Map(); for (const q of r.unproposed) by.set(q.item, [...(by.get(q.item) || []), q]);
      for (const [item, qs] of by) console.log(`  ${item}: ${qs.map((q) => `#${q.q}${q.decideBy === 'person' ? '⚑' : ''}`).join(' ')}`);
    }
    if (r.pending) console.log(dim(`\n${r.pending} answered in the chat, waiting to be recorded: anaxi-check upkeep --write`));
    const proj = r.entries.filter((e) => e.theme === 'project');
    if (r.entries.length) console.log(cyan(`\n→ Reply: "accept all", or "all except 3 and 7; 3: <your answer>".${proj.length && proj.length < r.entries.length ? ` Settle 1–${proj.length} first: the others lean on them.` : ''}
  The agent records it: anaxi-check heard --round "<numbers>" --said "<your words>" --record`));
    if (!file && r.entries.length) console.log(yellow('not a git repo: the numbering isn\'t kept, so heard --round can\'t be used; use heard @id SEL'));
    break;
  }

  case 'heard': { // @infer, @decision-round: the person's one reply, written onto each question it settles
    try {
      let targets;
      if (opt('round') != null) {
        const r = loadRound(model), pick = selection(opt('round'), r.numbers);
        const gone = pick.filter((n) => !r.targets.has(n));
        if (gone.length) console.log(yellow(`skipped ${gone.join(', ')}: answered or gone since the round was shown`));
        targets = pick.filter((n) => r.targets.has(n)).map((n) => r.targets.get(n));
      } else {
        const it = find(positional[0]);
        const have = questionsOf(model, it).filter((q) => !q.checked && !q.chat && q.proposal).map((q) => q.n);
        if (!positional[1]) die('heard needs which questions: all, 1,3-5 or all,-3');
        const explicit = /^\d/.test(positional[1]) ? questionsOf(model, it).filter((q) => !q.checked).map((q) => q.n) : have;
        targets = selection(positional[1], explicit).map((n) => ({ it, n }));
      }
      if (!targets.length) { console.log('Nothing selected to record.'); break; }
      const out = heard(model, targets, { said: opt('said'), who: gitName(cfg.root), record: flag('record'), dryRun: flag('dry-run') });
      for (const r of out) console.log(`${r.file}:${r.line} (${r.item} #${r.n})\n- ${r.before.trim()}\n+ ${r.after.trim()}\n`);
      console.log(flag('dry-run') ? dim(`(dry run) ${out.length} to write`) : `${out.length} ${flag('record') ? 'recorded' : 'noted (record them: anaxi-check decide --pending --accept)'}. ${dim('Regenerate the index: anaxi-check index (upkeep --write does it)')}`);
    } catch (e) { die(e.message, e.code ?? 2); }
    break;
  }

  case 'upkeep': { // @upkeep: what the tool fixes, what the agent does without asking, what waits on the person
    const u = upkeep(model, { write: flag('write') });
    if (flag('json')) { json(u); break; }
    const line = (x) => `  ${pad(x.code, 6)} ${x.item ? `${x.item} ` : ''}${x.text}`;
    console.log(bold(`Fixed${flag('write') ? '' : ' (with --write)'}`)); console.log(u.fixed.length ? u.fixed.map(line).join('\n') : dim('  nothing to fix'));
    console.log(bold('\nFor the agent, without asking')); console.log(u.agent.length ? u.agent.map((x) => wrap(line(x).trim(), 9, 2)).join('\n') : dim('  nothing'));
    console.log(bold('\nFor the person')); console.log(u.person.length ? u.person.map(line).join('\n') : dim('  nothing waits on a person'));
    break;
  }

  case 'where': { // @code-map: which code and which design hold a piece of text
    let w; try { w = where(model, positional.join(' ')); } catch (e) { die(e.message, e.code || 2); }
    if (flag('json')) json(w); else console.log(whereText(w, (f) => path.relative(process.cwd(), path.join(cfg.root, f)) || f));
    process.exitCode = w.code.length || w.design.length ? 0 : 1;
    break;
  }

  case 'why': { // @decided: why an item is the way it is, in one call
    if (!positional[0]) die('usage: anaxi-check why @id [--json]', 2);
    const w = why(model, find(positional[0]));
    if (flag('json')) json(w); else console.log(whyText(w));
    break;
  }

  case 'coverage': { // @adopt: the code no item covers
    let c;
    try { c = coverage(model, { since: opt('since') }); } catch (e) { die(e.message, e.code ?? 2); }
    if (flag('json')) { json(c); break; }
    if (!c.roots.length) { console.log('No code found (no code.roots, and none to suggest).'); break; }
    console.log(`roots: ${c.roots.join(', ')}${c.suggested ? dim(' (suggested: code.roots isn\'t set; anaxi-check roots --write keeps them)') : ''}`);
    console.log(`covered: ${c.covered} of ${c.total} code files${c.total ? ` (${Math.round((100 * c.covered) / c.total)}%)` : ''}${opt('since') ? ` added since ${opt('since')}` : ''}`);
    for (const g of c.folders) console.log(`  ${pad(g.folder, 34)} ${pad(`${g.files.length} files`, 9)} ${pad(`${g.lines} lines`, 12)} ${g.nearest.length ? `near ${g.nearest.join(', ')}` : dim('new item?')}`);
    if (c.stale.length) { console.log('\ncode: that matches nothing'); for (const s of c.stale) console.log(`  ${s.item}: ${s.message}`); }
    if (c.folders.length) console.log(cyan('\n→ Next: /anaxi:adopt maps them in: files to an existing item\'s code:, or a new item drafted from the code (source: code).'));
    break;
  }

  case 'tour': { // @onboard: the project for someone new to it, a person or an agent
    let t;
    try { t = tour(model, { area: opt('area'), withCost: !flag('brief') }); } catch (e) { die(e.message, e.code ?? 2); }
    if (flag('json')) { json(t); break; }
    if (!flag('brief')) { console.log(tourText(t)); break; }
    // the session brief (@onboard): the orientation, then the status head and only the items that aren't built
    const out = [header(), ...model.nudges.filter((x) => x.code === 'N39').map((n) => `⚠️ ${n.message} (N39)`), ...model.nudges.filter((x) => x.code === 'N43').map((n) => `⤴ ${n.message} (N43)`), stageLine(model)];
    if (planLine(model)) out.push(planLine(model));
    const u = upkeep(model), ready = u.person.find((x) => x.code === 'round');
    if (ready) out.push(`⚑ round: ${ready.text.replace(/: anaxi-check round$/, '')} (anaxi-check round)`);
    const l = upkeepLine(u); if (l) out.push(l);
    { const o = overseerBrief(cfg); if (o) out.push(o); } // @overseer: one line, only when there's something to act on
    out.push('', ...orientation(t), 'New here? anaxi tour: the whole project in reading order, a line per part. anaxi status: every item.');
    const open = model.items.filter((it) => it.lifecycle === 'current' && it.stage !== 'built');
    const B = usesBuilt(model.all);
    if (open.length) out.push('', `Not built, or not matching its design (${open.length} of ${model.items.length}):`, `   ${pad('Item', 34)} ${pad('Depth', 8)} ${pad('Target', 12)} ${B ? `${pad('Built', 6)} ` : ''}${pad('Open', 5)} Uses`, ...open.map((it) => statusRow(it, B)));
    console.log(out.join('\n'));
    break;
  }

  default:
    die(`unknown command "${cmd}". Commands: status, nudges, gate, questions, uses, index, check, new, context, file, outline, gate-files, decisions, decide, plan, truth, roots, doctor, infer, round, heard, upkeep, coverage, supersede, retire, archive, restore, delete`);
}
