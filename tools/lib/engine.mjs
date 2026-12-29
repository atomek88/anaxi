// Structural rules (tools/SPEC.md §4): targets, effective targets, open questions, structural nudges, the index.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { lv, LV, top, docFiles, itemSettings, factorNames, retiredFile, globRe, whoDecides } from './config.mjs';
import { parseFile, SECTION_NAMES, slug, sectionByName } from './parse.mjs';
import { questionSet, questionsFor } from './questions.mjs';
import { blocks } from './read.mjs';
import { readPlans, itemProgress, planNudges, buildOf, bookkeeping, bookkeepingCommit } from './plan.mjs';
import { VERSION, satisfies, pinFor, pinned } from './version.mjs';
import { chatAnswer } from './decisions.mjs'; // a cycle, used only at call time
import { walks } from './read.mjs'; // the same
import { dupes } from './dupes.mjs';
import { drift as twoWay, driftMessage as twoWayMessage } from './git.mjs';

const ICON = { blocked: '⛔', later: '⏸️', trim: '✂️', gap: '⬇️', open: '❓', enough: '🎯', none: '❓',
  superseded: '↪️', retired: '⏹️', archived: '🗄️' };
const ORDER = ['N39', 'N43', 'N26', 'N09', 'N02', 'N18', 'N15', 'N19', 'N21', 'N23', 'N24', 'N25', 'N40', 'N03', 'N05', 'N22', 'N01', 'N08', 'N07', 'N06', 'N14', 'N12', 'N10',
  'N11', 'N13', 'N16', 'N17', 'N20', 'N29', 'N38', 'N35', 'N30', 'N31', 'N33', 'N28', 'N41', 'N42', 'N44'];

/**
 * Read and evaluate a project. `read(rel)` returns a file's text (default: from disk), so the same code can run
 * on another git revision for `--diff`.
 */
export function evaluate(cfg, { read, files } = {}) {
  const git = !read;
  read ||= (rel) => fs.readFileSync(path.join(cfg.root, rel), 'utf8');
  files ||= docFiles(cfg);
  const names = { ...SECTION_NAMES };
  for (const [k, v] of Object.entries(cfg.sections || {})) names[k] = [...(names[k] || []), ...v.map((x) => x.toLowerCase())];
  for (const k of Object.keys(names)) { // a ladder without D4: its headings count at the top level
    if (/^D\d$/.test(k) && lv(k) < 0) { names[LV(top())] = [...names[LV(top())], ...names[k]]; delete names[k]; }
  }

  const items = [], untagged = [], errors = [], warnings = [];
  for (const f of files) {
    const r = parseFile(read(f), f, names);
    items.push(...r.items); untagged.push(...r.untagged); errors.push(...r.errors); warnings.push(...r.warnings);
  }
  const qs = questionSet(cfg);
  errors.push(...qs.errors);
  const ladder = `${LV(0)}–${LV(top())}`;
  for (const it of items) {
    for (const l of [it.depth, it.arrow, it.target?.level, ...it.uses.map((u) => u.level)]) {
      if (l && lv(l) < 0) errors.push(`${it.file}:${it.line}: can't read depth "${l}": this project's levels are ${ladder}`);
    }
    if (lv(it.depth) < 0) it.depth = null;
    if (lv(it.arrow) < 0) it.arrow = null;
    if (lv(it.target?.level) < 0) it.target = null;
  }

  // parts (`part-of: @id`): content kept in another file or an appendix, counted as the host item's own
  const parts = items.filter((it) => it.partOf);
  for (const p of parts) items.splice(items.indexOf(p), 1);

  // ids and references
  const byId = new Map();
  for (const it of items) {
    it.key = it.id || `${it.file}#${it.anchor || ''}`;
    if (!it.id) continue;
    if (byId.has(it.id)) errors.push(`${it.file}:${it.line}: ${it.id} is also declared in ${byId.get(it.id).file}:${byId.get(it.id).line}`);
    else byId.set(it.id, it);
  }
  for (const p of parts) {
    const host = byId.get(p.partOf);
    if (!host) { errors.push(`${p.file}:${p.line}: part-of ${p.partOf}, which doesn't exist (N15)`); continue; }
    (host.parts ||= []).push({ file: p.file, line: p.line, anchor: p.declared === 'front-matter' ? '' : p.anchor, title: p.title });
    host.sections.push(...p.sections.map((s) => ({ ...s, file: p.file })));
    host.checklist.push(...p.checklist.map((q) => ({ ...q, file: p.file })));
    host.open.push(...p.open);
    host.uses.push(...p.uses.filter((u) => !host.uses.some((h) => h.raw === u.raw)));
    for (const m of p.mentions) host.mentions.add(m);
    for (const m of p.historyMentions) host.historyMentions.add(m);
    for (const c of p.children) { c.parent = host; host.children.push(c); }
  }
  // parts listed from the item's side (`parts: path#anchor (D3)`): detail kept in a file that carries no Anaxi marks,
  // even outside the design folder; the path is relative to the item's file, like a link
  for (const it of items) for (const ref of it.partRefs || []) {
    const where = `${it.file}:${it.line}`;
    const file = path.posix.normalize(path.posix.join(path.posix.dirname(it.file), ref.path));
    let lines;
    try { lines = read(file).split('\n'); } catch { errors.push(`${where}: part ${ref.raw}: no file ${file}`); continue; }
    let from = 0, end = lines.length, inF = false, h = 0;
    if (ref.anchor) {
      from = lines.findIndex((l, i) => { if (/^\s*(```|~~~)/.test(l)) inF = !inF; const m = !inF && l.match(/^(#+)\s+(.*)$/); return m && slug(m[2]) === ref.anchor && (h = m[1].length); });
      if (from < 0) { errors.push(`${where}: part ${ref.raw}: no heading #${ref.anchor} in ${file}`); continue; }
      inF = false;
      for (let i = from + 1; i < lines.length; i++) { if (/^\s*(```|~~~)/.test(lines[i])) inF = !inF; const m = !inF && lines[i].match(/^(#+)\s/); if (m && m[1].length <= h) { end = i; break; } }
    } else if (lines[0]?.trim() === '---') from = lines.findIndex((l, i) => i > 0 && l.trim() === '---') + 1;
    const title = (lines[from]?.match(/^#+\s+(.*)$/)?.[1] || path.posix.basename(file)).replace(/`/g, '');
    (it.parts ||= []).push({ file, line: from + 1, anchor: ref.anchor, title, listed: true });
    // every heading in it is a section at the level given (or named), so the part is read and measured as a whole
    inF = false; let sec = null;
    for (let i = from; i < end; i++) {
      if (/^\s*(```|~~~)/.test(lines[i])) { inF = !inF; continue; }
      const m = !inF && lines[i].match(/^(#+)\s+(.*)$/);
      if (m) { const t = m[2].replace(/`[^`]*`/g, '').trim(); sec = { heading: t, level: ref.level || sectionByName(t, names), by: ref.level ? 'part' : 'name', line: i + 1, words: 0, file }; it.sections.push(sec); }
      else if (sec) sec.words += lines[i].split(/\s+/).filter(Boolean).length;
    }
  }
  // lifecycle (FORMAT.md §10): superseded, retired or archived items stay readable but stop counting
  const archiveDir = cfg.archive ? `${path.posix.normalize(cfg.archive)}/` : null;
  for (const it of items) {
    it.lifecycle = archiveDir && it.file.startsWith(archiveDir) ? 'archived'
      : it.supersededBy ? 'superseded' : it.retired ? 'retired' : 'current';
  }
  for (const it of items) { // a section item inside a superseded doc goes with it
    for (let p = it.parent; p && it.lifecycle === 'current'; p = p.parent) if (p.lifecycle !== 'current') it.lifecycle = p.lifecycle;
  }
  const retired = readRetired(cfg, read);
  const resolve = (ref, from) => {
    if (ref.id) return byId.get(ref.id) || null;
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(from.file), ref.path));
    const inFile = items.filter((x) => x.file === target);
    if (ref.anchor) return inFile.find((x) => x.anchor === ref.anchor) || null;
    return inFile.find((x) => x.declared === 'front-matter') || inFile.find((x) => !x.parent) || null;
  };
  for (const it of items) {
    for (const u of it.uses) {
      u.item = resolve(u, it);
      if (!u.item) errors.push(`${it.file}:${it.line}: uses ${u.raw}, which ${u.id ? "doesn't exist" : 'is not a tagged item'} (N15)`);
    }
    for (const l of it.later) if (l.trigger) l.trigger.item = byId.get(l.trigger.id) || null;
  }

  // targets (SPEC §4)
  for (const it of items) {
    const c = itemSettings(cfg, it.profile);
    it.cfg = c;
    let t = null, src = null;
    if (it.target) { t = lv(it.target.level); src = 'target'; }
    let fromRisk = null;
    if (it.risk) {
      const fac = factorNames(c);
      if (it.risk.length !== fac.length) warnings.push(`${it.file}:${it.line}: risk has ${it.risk.length} scores; this project scores ${fac.length} (${fac.join('·')})`);
      const sum = it.risk.reduce((s, n, i) => s + Math.max(n, c.rubric.floors?.[fac[i]] ?? 0), 0);
      for (const [lvl, [lo, hi]] of Object.entries(c.rubric.thresholds)) if (sum >= lo && sum <= hi) fromRisk = lv(lvl) < 0 ? top() : lv(lvl); // a dropped level → the top one
      if (fromRisk == null) warnings.push(`${it.file}:${it.line}: risk total ${sum} is outside the thresholds`);
    }
    const written = it.arrow ? lv(it.arrow) : it.enough ? lv(it.depth) : null;
    if (t == null && fromRisk != null) { t = fromRisk; src = 'risk'; }
    if (t == null && written != null) { t = written; src = 'depth'; }
    if (src !== 'target' && fromRisk != null && written != null && fromRisk !== written) {
      warnings.push(`${it.file}:${it.line}: "${it.title}" risk gives ${LV(fromRisk)}, but the depth says ${LV(written)}. Re-score, or add target: Dn (reason)`);
    }
    if (t != null) {
      if (c.targets.min) t = Math.max(t, lv(c.targets.min));
      for (const r of c.targets.rules || []) if (it.about.includes(r.about) && r.min) t = Math.max(t, lv(r.min));
      if (c.targets.max && lv(c.targets.max) >= 0) t = Math.min(t, lv(c.targets.max));
    }
    it.targetN = t;
    it.targetSrc = src;
  }
  // raised by `uses: @this (Dn)`
  for (const it of items) for (const u of it.uses) if (u.item && u.level && u.item.targetN != null) u.item.targetN = Math.max(u.item.targetN, lv(u.level));

  // what the text shows (SPEC §4.1): levels are cumulative, so only the highest level reached without a gap counts
  for (const it of items) evidence(cfg, it, read);
  for (const it of items) { // a sub-item leans on its parent's levels
    if (!it.parent?.levelWords || !it.minWords || it.depth == null) continue;
    const min = it.minWords, own = it.levelWords || it.parent.levelWords.map(() => 0);
    it.levelWords = own.map((w, i) => (w >= min ? w : Math.max(w, it.parent.levelWords[i])));
    Object.assign(it, reach(it.levelWords, min));
  }
  for (const it of items) {
    const c = it.cfg;
    it.claimedN = lv(it.depth);
    it.depthN = it.shownN == null || it.claimedN == null ? it.claimedN : Math.min(it.claimedN, it.shownN);
    const caps = [it.targetN, lv(c.caps.focus?.[it.focus || 'now']), lv(c.caps.stage?.[c.stage])].filter((x) => x != null && x >= 0);
    it.effectiveN = it.targetN == null ? null : Math.min(...caps);
    if (it.enough && it.targetN != null && it.depthN < it.targetN) {
      warnings.push(`${it.file}:${it.line}: "${it.title}" says enough at ${it.depth}, but its target is ${LV(it.targetN)}`);
    }
    // open: `open:` entries, plus unchecked boxes at or below the effective target (no level: always)
    it.openList = [
      ...it.open.map((text) => ({ text, level: null, source: 'open' })),
      ...it.checklist.filter((q) => !q.checked && (q.level == null || it.effectiveN == null || lv(q.level) <= it.effectiveN))
        .map((q) => ({ text: q.text, level: q.level, source: 'checklist', line: q.line, decideBy: whoDecides(c, q) })),
    ];
    it.allOpen = [...it.open, ...it.checklist.filter((q) => !q.checked)];
    it.questions = questionsFor(it, qs);
    // template text left in place (templates/TDD.md, item.md)
    it.placeholders = [
      it.id === '@your-id' && 'the @id',
      ['Title', 'Item title'].includes(it.title) && 'the title',
      it.checklist.some((q) => /^(Open question )?…$/.test(q.text)) && 'the "…" question',
    ].filter(Boolean);
    if (it.placeholders.length && it.risk?.every((n) => n === 0)) it.placeholders.push('the risk scores');
  }

  const successor = (it) => { // follow superseded-by to the current item, if there is one
    const seen = new Set();
    let x = it;
    while (x?.supersededBy && !seen.has(x)) { seen.add(x); x = byId.get(x.supersededBy.id); }
    return x && x !== it && x.lifecycle === 'current' ? x : null;
  };
  for (const it of items) it.successor = it.lifecycle === 'current' ? null : successor(it);
  const active = items.filter((it) => it.lifecycle === 'current');
  const inactive = items.filter((it) => it.lifecycle !== 'current');
  // what's built (FORMAT.md §2): the code paths, relative to the item's file, and the roll-up over marked sub-items
  for (const it of items) {
    it.codePaths = (it.code || []).map((c) => path.posix.normalize(path.posix.join(path.posix.dirname(it.file), c)));
    for (const c of it.contract || []) { // @drift-both: contract: is a subset of code:
      const p = path.posix.normalize(path.posix.join(path.posix.dirname(it.file), c));
      if (!it.codePaths.some((x) => p === x || p.startsWith(`${x.replace(/\/$/, '')}/`))) warnings.push(`${it.file}:${it.line}: contract: ${c} isn't in its code: (a contract path must equal or sit under a code: entry)`);
    }
    const marked = it.children.filter((c) => c.built);
    if (marked.length) it.builtParts = { yes: marked.filter((c) => c.built === 'yes').length, no: marked.filter((c) => c.built === 'no').length };
  }
  const model = { cfg, items: active, inactive, all: items, byId, retired, untagged, errors, warnings, questions: qs, clock: git ? gitClock(cfg) : null };
  model.plans = git ? readPlans(cfg) : []; // build plans (@plan); a historical read has none
  const progress = itemProgress(model.plans);
  for (const it of items) if (it.id && progress.has(it.id)) { it.plan = progress.get(it.id); it.build = buildOf(it.plan); }
  model.nudges = nudges(model);
  for (const it of active) it.status = statusOf(it, model);
  for (const it of inactive) it.status = it.lifecycle;
  for (const it of items) { it.stage = stageOf(model, it); it.highlights = highlightsOf(it); }
  model.stages = stages(model);
  const s = model.stages;
  if (s.runway === 0 && s.counts.designing > 0 && !(cfg.nudges.off || []).includes('N28')) {
    model.nudges.push({ code: 'N28', severity: cfg.nudges.severity?.N28 || 'info', item: null, title: 'Runway', message: `runway 0: nothing is ready to build while ${s.counts.designing} item${s.counts.designing > 1 ? 's are' : ' is'} designing` });
  }
  onboardNudges(model, files, read);
  onePlaceNudges(model, read);
  return model;
}

/** N44 (@one-place): an item's contract restates a reference doc the design owns; keep it in one place. */
function onePlaceNudges(model, read) {
  const { cfg } = model;
  if ((cfg.nudges.off || []).includes('N44')) return;
  let found = [];
  try { found = dupes(model, read); } catch { return; }
  for (const d of found) {
    const it = model.items.find((x) => x.key === d.item), p = d.passages;
    const lines = p.slice(0, 3).map((x) => `${x.line} ↔ ${path.posix.basename(d.file)}:${x.at}`).join(', ');
    model.nudges.push({ code: 'N44', severity: cfg.nudges.severity?.N44 || 'info', item: it.key, title: it.title, file: it.file, line: p[0].line,
      message: `its contract says again what ${d.file} says (${p.length} passage${p.length > 1 ? 's' : ''}: ${lines}${p.length > 3 ? ' …' : ''}): keep it in one place, the reference doc, and point to it (parts: [${d.file}${p[0].anchor ? `#${p[0].anchor}` : ''}]), or cut it from one side`,
      ref: d.file, passages: p });
  }
}

/** What a newcomer's tour can't show (@onboard): N41 no walk-through, N42 nothing says how to run the project. */
export const DEVELOP = /^(develop(ing|ment)?|run(ning)?( it)?|tests?|testing|setup|set ?up|getting started|how to run)\b/i;
/** A doc's section on how to run the project: a heading, or a bold lead-in (**Develop.**), that DEVELOP matches, and
 * its text up to the next heading or lead-in (at most 15 lines), not empty and not a (placeholder). { heading, line,
 * text } or null. */
export function developSection(t) {
  const lines = String(t).split('\n');
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(/^#{1,6}\s+(.*)$/), b = !h && lines[i].match(/^\*\*([^*]+?)\.?\*\*\s*(.*)$/);
    const m = h || b;
    if (!m || !DEVELOP.test(m[1].replace(/`/g, '').trim())) continue;
    const body = b && b[2] ? [b[2]] : [];
    for (let j = i + 1; j < lines.length && body.length < 15; j++) {
      if (/^#{1,6}\s/.test(lines[j]) || /^\*\*[^*]+\.\*\*/.test(lines[j])) break;
      body.push(lines[j]);
    }
    const text = body.join('\n').trim();
    if (!text || /^\([^)]*\)$/.test(text)) continue; // empty, or init's placeholder: still to write
    return { heading: m[1].replace(/[`.]/g, '').trim(), line: i + 1, text };
  }
  return null;
}
function onboardNudges(model, files, read) {
  const { cfg } = model, off = cfg.nudges.off || [];
  const add = (code, message) => { if (!off.includes(code)) model.nudges.push({ code, severity: cfg.nudges.severity?.[code] || 'info', item: null, title: 'Onboarding', message }); };
  const text = (f) => { try { return read(f); } catch { return ''; } };
  const built = model.items.filter((it) => it.lifecycle === 'current' && it.code?.length).length;
  if (built >= 5 && !off.includes('N41')) {
    const some = files.some((f) => /```\s*mermaid/.test(text(f)));
    let none = !some;
    if (some) { try { none = !walks(model).length; } catch { none = false; } }
    if (none) add('N41', 'nothing shows how the parts work together: a mermaid flow in any doc that names the items (@a ->> @b: …) becomes a walk-through, in the tour and on the System page');
  }
  const shared = cfg.shared ? `${path.posix.normalize(cfg.shared).replace(/\/$/, '')}/` : null;
  if (model.items.length && !files.some((f) => shared && f.startsWith(shared) && developSection(text(f)))) {
    add('N42', `nothing in the design says how to run, test and release the project: a Develop section in a shared item (${shared || 'shared/'}stack.md) puts it in the tour`);
  }
}

function nudges(model) {
  const { cfg, items, untagged } = model;
  const out = [];
  const add = (code, sev, it, message, extra = {}) => {
    const c = it?.cfg || cfg;
    if ((c.nudges.off || []).includes(code) && code !== 'N09') return;
    out.push({ code, severity: c.nudges.severity?.[code] || sev, item: it ? it.key : null, title: it?.title,
      file: it?.file, line: it?.line, message, ...extra });
  };
  const waiters = new Map();

  for (const it of items) {
    for (const u of it.uses) {
      if (!u.item) { add('N15', 'warn', it, `uses ${u.raw}, which ${u.id ? "doesn't exist" : 'is not a tagged item'}`); continue; }
      if (u.item.lifecycle !== 'current') {
        add('N18', 'warn', it, `uses ${name(u.item)}, which is ${lifeText(u.item)}${u.item.successor ? `: point it at ${name(u.item.successor)}` : ''}`, { uses: u.item.key });
        continue;
      }
      const need = u.level ? lv(u.level) : u.item.targetN;
      if (need == null || u.item.depthN >= need) continue;
      const late = it.focus === 'later';
      add('N02', late ? 'info' : 'block', it, `uses ${name(u.item)}, which is at ${at(u.item)} of ${u.level ? 'the ' + u.level + ' asked for' : 'its target ' + LV(need)}`, { uses: u.item.key });
      if (!waiters.has(u.item)) waiters.set(u.item, []);
      const w = `${name(it)} (${it.focus || 'now'})`;
      if (!waiters.get(u.item).includes(w)) waiters.get(u.item).push(w);
    }
    for (const l of it.later) {
      if (!l.trigger) continue;
      if (!l.trigger.item) add('N15', 'warn', it, `later: names ${l.trigger.id}, which doesn't exist`);
      else if (l.trigger.item.depthN >= lv(l.trigger.level)) add('N10', 'info', it, `${l.trigger.id} reached ${l.trigger.level}: "${l.text}" is due`);
    }
    if (it.openList.length) {
      add('N03', 'warn', it, `${it.openList.length} open: ${it.openList.map((q) => (q.level ? `${q.text} (${q.level})` : q.text)).join(' · ')}`,
        { details: it.openList.map((q) => `${q.level ? q.level + ' · ' : ''}${q.text}`) });
    }
    if (it.depthN < it.claimedN && it.unmarked && !(it.parent?.levelWords || []).some((w) => w >= it.minWords)) {
      add('N05', 'warn', it, `claims ${it.depth}, but none of its text says which level it answers, so it shows nothing yet. Mark it: level headings (\`## Shape\`, a \`D2\` badge), lead-ins (\`**Why.**\`), or your template's heading names in anaxi.json "sections"`,
        { claimed: it.depth, shown: null, missing: it.levelWords.slice(0, it.claimedN + 1).map((_, i) => LV(i)), unmarked: true });
    } else if (it.depthN < it.claimedN) {
      const missing = it.levelWords.slice(0, it.claimedN + 1).map((w, i) => (w < it.minWords ? LV(i) : null)).filter(Boolean);
      const list = missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)} have` : `${missing[0]} has`;
      const enough = it.effectiveN != null && it.shownN >= it.effectiveN;
      add('N05', 'warn', it, `claims ${it.depth}, but ${list} nothing written: it shows ${it.shownN < 0 ? 'no level yet' : LV(it.shownN)}. ${enough ? `Lower the claim to ${LV(it.shownN)}: that's all it needs` : `Write ${missing[0]}, or lower the claim`}`,
        { claimed: it.depth, shown: LV(it.shownN), missing, lower: enough });
    } else if (it.shownN > it.claimedN) {
      add('N22', 'info', it, `has content through ${LV(it.shownN)} but claims ${it.depth}: raise its depth if those questions are answered`);
    }
    if (it.built || it.codePaths.length) builtNudges(model, it, add);
    if (cfg.drift === true && it.built === 'yes' && model.clock) { // @drift-both, opt-in: the code side since it was checked
      it.changes = twoWay(model, it);
      const msg = twoWayMessage(it, it.changes);
      if (msg) {
        if (it.changes.side === 'both') for (let i = out.length - 1; i >= 0; i--) if (out[i].code === 'N23' && out[i].item === it.key) out.splice(i, 1); // one warning: reconcile
        add('N26', 'warn', it, msg, { changes: it.changes });
        it.drift ||= { code: 'moved' };
      }
    }
    for (const q of it.checklist) if (q.checked && q.decided?.agent && whoDecides(it.cfg, q) === 'person') {
      add('N29', 'info', it, `"${q.text}" (${q.level}) is a person's to decide, but ${q.decided.by} answered it: a person should confirm it (anaxi-check decisions --who)`);
    }
    if (it.targetN == null) { add('N14', 'warn', it, 'has no target. Score its risk, or write depth: Dn → Dt'); continue; }
    const capped = it.effectiveN < it.targetN;
    const d0 = it.sections.filter((s) => s.level === 'D0');
    if (it.claimedN === 0 && d0.length && d0.every((s) => s.words === 0)) {
      const qs = it.questions.filter((q) => q.level === 'D0' && !q.skipped);
      add('N05', 'warn', it, `claims D0, but its ${d0.map((s) => `"${s.heading}"`).join(' and ')} section${d0.length > 1 ? 's are' : ' is'} empty`,
        { next: 'D0', empty: true, details: qs.map((q) => `${q.id} · ${q.text}`) });
    } else if (it.depthN < it.effectiveN) {
      const next = LV(it.depthN + 1);
      const ids = it.questions.filter((q) => q.level === next && !q.skipped && !q.optional).map((q) => q.id);
      const own = it.checklist.filter((q) => !q.checked && q.level === next).length;
      const qs = it.questions.filter((q) => q.level === next && !q.skipped && !q.optional);
      add('N01', 'warn', it, `${at(it)} → ${LV(it.effectiveN)}${capped ? ` (full target ${LV(it.targetN)})` : ''}. ${ids.length || own ? `Questions for ${next}: ${ids.join(', ') || '—'}` : `No questions for ${next} yet${it.cfg.levels[next]?.done ? `; it's reached when ${it.cfg.levels[next].done}` : ''}`}${own ? ` + ${own} of its own` : ''}`,
        { next, details: qs.map((q) => `${q.id} · ${q.text}`) });
    } else if (Math.max(it.depthN, it.deepestN ?? -1) > it.effectiveN) {
      const why = !capped ? `risk ${it.risk ? it.risk.join('·') : '—'} gives target ${LV(it.targetN)}`
        : it.focus && it.focus !== 'now' && lv(it.cfg.caps.focus[it.focus]) === it.effectiveN ? `focus: ${it.focus} caps it at ${LV(it.effectiveN)} for now`
          : `stage ${it.cfg.stage} caps it at ${LV(it.effectiveN)} for now`;
      add('N06', 'warn', it, `${it.deepestN > it.depthN ? `has ${LV(it.deepestN)} content` : `at ${it.depth}`}, but ${why}: over-documented`);
    }
  }
  for (const [it, who] of waiters) {
    const n = out.find((x) => x.code === 'N01' && x.item === it.key);
    if (n) n.message += ` · ${who.length} item${who.length > 1 ? 's' : ''} wait on it: ${who.join(', ')}`;
    else add('N02', 'info', it, `waited on by ${who.join(', ')}`);
  }
  // enough (depth at its effective target, nothing open) is the item's status, not a nudge
  lifecycleNudges(model, add);
  planNudges(model, add);
  const chat = items.reduce((n, it) => n + it.checklist.filter((q) => !q.checked && chatAnswer(q.answer)).length, 0); // @chat-answers
  if (chat) add('N37', 'info', null, `${chat} answer${chat > 1 ? 's' : ''} given in the chat wait${chat > 1 ? '' : 's'} to be recorded: run anaxi-check decide --pending --accept (the agent does), then commit`);
  if (cfg.anaxi != null) { // @version-pin
    const ok = satisfies(VERSION, cfg.anaxi);
    if (!ok) add('N39', 'warn', null, ok === null ? `anaxi.json's "anaxi": "${cfg.anaxi}" isn't a version range Anaxi reads: use ">=X.Y" or an exact "X.Y.Z"`
      : `this project expects Anaxi ${cfg.anaxi}, and this is ${VERSION}: update it (/plugin marketplace update anaxi, then restart Claude Code; or replace tools/anaxi)`, { range: cfg.anaxi, version: VERSION });
    const at = pinned(cfg.anaxi); // @upgrade: a newer Anaxi than the project was brought up to
    if (ok && at && pinFor() !== `>=${at}` && satisfies(VERSION, `>=${at}`)) add('N43', 'info', null, `this project is pinned to Anaxi >=${at} and this is ${VERSION}: anaxi upgrade lists what to do since, then anaxi upgrade --done`, { from: at, version: VERSION });
  }
  const un = unmapped(model); // @code-roots
  if (un.length) add('N33', cfg.code?.unmapped === 'block' ? 'block' : 'warn', null, `${un.length} file${un.length > 1 ? 's' : ''} under the code roots belong${un.length > 1 ? '' : 's'} to no item: ${un.slice(0, 3).join(', ')}${un.length > 3 ? ' …' : ''}; add them to the code: of the item they implement, or to code.ignore`, { files: un });
  const words = cfg.nudges.untaggedWords ?? 80;
  const archived = (f) => cfg.archive && `${f}/`.startsWith(`${path.posix.normalize(cfg.archive)}/`); // old notes there aren't designs to tag
  for (const u of untagged) {
    if (u.words > words && !archived(u.file)) add('N13', 'info', null, `"${u.heading}" (${u.file}:${u.line}) has ${u.words} words and no tag`, { file: u.file, line: u.line, title: u.heading });
  }
  const pos = new Map([...items, ...model.inactive].map((it, i) => [it.key, i]));
  // project-level nudges sort last, but an old copy (N39) is said first
  const rank = (n) => (n.code === 'N39' ? -1 : pos.get(n.item) ?? 1e9);
  return out.sort((a, b) => rank(a) - rank(b) || ORDER.indexOf(a.code) - ORDER.indexOf(b.code));
}

const name = (it) => it.id || `"${it.title}"`;
/** "D1", or "D1 (claims D4)" when the text doesn't back the claim. */
export const at = (it) => (it.depthN == null ? '—' : it.depthN < 0 ? `nothing (claims ${it.depth})`
  : it.depthN < it.claimedN ? `${LV(it.depthN)} (claims ${it.depth})` : LV(it.depthN));

/**
 * Words written at each level (headings, lead-ins; parts count for their host), and the levels they reach:
 * shownN, the highest level with every level up to it written (≥ nudges.levelWords words; -1: not even D0), and
 * deepestN, the deepest level with any. No levelled text at all counts as nothing written (`unmarked`): a claim is
 * never taken on trust. levelWords 0 turns the check off: null (nothing measured).
 */
function evidence(cfg, it, read) {
  const min = it.cfg.nudges.levelWords ?? 10;
  it.minWords = min;
  it.levelWords = null; it.shownN = null; it.deepestN = null;
  if (!min || it.depth == null) return;
  let bs;
  try { bs = blocks({ cfg }, it, read); } catch { return; }
  const w = Array(top() + 1).fill(0);
  let any = false;
  for (const b of bs) {
    if (b.kind === 'title' || b.kind === 'heading' || b.kind === 'mark' || b.level == null || lv(b.level) < 0) continue;
    any = true;
    w[lv(b.level)] += b.text.join(' ').replace(/\*\*[^*]+\.\*\*/, '').split(/\s+/).filter(Boolean).length;
  }
  it.unmarked = !any;
  it.levelWords = w;
  Object.assign(it, reach(w, min));
}
const reach = (w, min) => {
  let shownN = -1;
  while (shownN + 1 < w.length && w[shownN + 1] >= min) shownN++;
  return { shownN, deepestN: w.reduce((d, x, i) => (x >= min ? i : d), -1) };
};

/** N23–N25: a built item whose design changed after its code, one built ahead of its design, a code path that's gone. */
function builtNudges(model, it, add) {
  // a started item (a ticked task in its plan, @build-state) has code to check, though built: isn't set until plan close
  const root = model.cfg.root, built = it.built === 'yes', done = built || !!it.build?.started;
  let missing = it.codePaths.filter((p) => (isGlob(p) ? !globMatches(root, p) : !fs.existsSync(path.join(root, p))));
  if (!built && missing.length) { // started only: a path gone since the plan was made, not one a later slice creates
    const made = (model.plans || []).find((p) => p.name === it.build?.plan)?.made;
    const spec = (p) => (isGlob(p) ? p.split(/[*?]/)[0].replace(/[^/]*$/, '') || '.' : p); // a glob: its fixed folder
    const existed = (p) => { try { return !!execFileSync('git', ['ls-tree', '-r', '--name-only', made, '--', spec(p)], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return false; } };
    missing = made ? missing.filter(existed) : [];
  }
  if (missing.length && done) add('N25', 'warn', it, `code: ${missing.join(', ')} ${missing.length > 1 ? "match" : "matches"} nothing: fix the path, or remove it`);
  if (built && it.targetN != null && it.depthN < it.targetN) add('N24', 'warn', it, `built ${it.built}, but designed only to ${at(it)} of ${LV(it.targetN)}: built ahead of its design. Write the missing levels from the code, or lower the target`);
  if (it.legacyPartly) add('N40', 'warn', it, `built: partly doesn't say which part is built: split it, so each item (or sub-item) is built yes or no, and say the rest isn't built`);
  const code = it.codePaths.filter((p) => !missing.includes(p));
  if (!done || !code.length || !model.clock) return;
  // the design side: whole files, but only its own section of a file shared with other items (a part's heading range)
  const codeT = model.clock(code.map((p) => (isGlob(p) ? `:(glob)${p}` : p)));
  // a section changed no later than its file: when the file is older than the code, the slow line-range log isn't needed
  const sectionOf = (file, line) => (model.clock.range ? sectionRange(root, file, line) : null);
  const docOf = (file, line, own) => { const ft = model.clock([file]), r = own && sectionOf(file, line); return r && ft != null && codeT != null && ft > codeT ? model.clock.range(file, ...r) : ft; };
  const docTs = [docOf(it.file, it.line, it.declared !== 'front-matter' && it.anchor), ...(it.parts || []).map((p) => docOf(p.file, p.line, p.anchor))];
  const docKnown = docTs.filter((t) => t != null), docT = docKnown.length ? Math.max(...docKnown) : null;
  const day = (t) => { const d = new Date(t * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }; // local, as people write dates
  // `built: yes (2026-10-30)`: the code was checked against the design that day, so only later design changes count
  if (docT == null || codeT == null || docT <= codeT || (it.builtChecked && day(docT) <= it.builtChecked)) return;
  if (it.asBuilt?.length && designTime(model, [it.file, ...(it.parts || []).map((p) => p.file)]) <= codeT) return; // only notes and marks changed (@as-built)
  it.drift = { doc: new Date(docT * 1000).toISOString(), code: new Date(codeT * 1000).toISOString() };
  if (!built) { add('N23', 'warn', it, `building from plan "${it.build.plan}", but its design changed after the code (design ${day(docT)}${docT === model.clock.now ? ', not committed' : ''}, code ${day(codeT)}): check the code still matches, then verify the slice again, or write what differs under "## As built"`, { drift: it.drift }); return; }
  add('N23', 'warn', it, `built, but its design changed after the code (design ${day(docT)}${docT === model.clock.now ? ', not committed' : ''}, code ${day(codeT)}): check the code still matches, then write the day you checked (built: ${it.built} (${day(model.clock.now)}))`, { drift: it.drift });
}

/** When the design in `files` last changed, leaving out bookkeeping (as-built notes, `code:`/`built:` lines): an
 *  uncommitted design change is now; else the newest commit that isn't bookkeeping. Null when none is found. */
function designTime(model, files) {
  const run = (args) => execFileSync('git', args, { cwd: model.cfg.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    const top = run(['rev-parse', '--show-toplevel']).trim(), wt = run(['diff', '-U0', 'HEAD', '--', ...files]);
    const text = (rev, p) => { try { return rev ? run(['show', `${rev}:${p}`]) : fs.readFileSync(path.join(top, p), 'utf8'); } catch { return ''; } };
    if (wt.trim() && !bookkeeping(wt, (p, side) => text(side === '-' ? 'HEAD' : null, p))) return model.clock.now;
    for (const l of run(['log', '-n', '50', '--format=%H %ct', '--', ...files]).split('\n').filter(Boolean)) {
      const [sha, t] = l.split(' ');
      if (!bookkeepingCommit(run, sha, files)) return Number(t);
    }
  } catch { /* outside git */ }
  return null;
}

/** Each `code:` path of an item and whether it matches something now: [{ path, exists }] (@reader-visuals). */
export const codeExists = (model, it) => (it.codePaths || []).map((p) => ({ path: p, exists: isGlob(p) ? globMatches(model.cfg.root, p) : fs.existsSync(path.join(model.cfg.root, p)) }));

const isGlob = (p) => /[*?]/.test(p);
/** Whether a `code:` glob matches any file (paths relative to the project root, may start with ../); stops at the first. */
function globMatches(root, glob) {
  const re = globRe(glob), base = glob.slice(0, glob.search(/[*?]/)).replace(/[^/]*$/, '').replace(/\/$/, '') || '.';
  const walk = (rel) => { let es; try { es = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { return false; }
    return es.some((e) => e.name !== '.git' && e.name !== 'node_modules' && (e.isDirectory() ? walk(path.posix.join(rel, e.name)) : re.test(path.posix.join(rel, e.name)))); };
  return walk(base);
}

/**
 * The code map (@code-map): the items whose `code:` covers a file, as an exact path, a folder or a glob. `file` is
 * relative to the project root (it may start with ../ for code outside the design folder). Current items only.
 */
export function itemsForFile(model, file) {
  const f = path.posix.normalize(file);
  return model.items.filter((it) => (it.codePaths || []).some((p) => {
    const c = p.replace(/\/$/, '');
    return isGlob(c) ? globRe(c).test(f) : f === c || f.startsWith(`${c}/`);
  }));
}

/**
 * Files under the code roots that no item's `code:` covers (@code-roots), minus `code.ignore`: tracked and new files
 * git knows (so git-ignored output stays out), or a walk outside git. Paths relative to the project root. [] without roots.
 */
export function unmapped(model) {
  if (model.unmapped) return model.unmapped;
  const { cfg } = model, roots = (cfg.code?.roots || []).map((r) => path.posix.normalize(r).replace(/\/$/, ''));
  if (!roots.length) return (model.unmapped = []);
  let files;
  try { files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', ...roots], { cwd: cfg.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean); }
  catch {
    files = [];
    const walk = (rel) => { let es; try { es = fs.readdirSync(path.join(cfg.root, rel), { withFileTypes: true }); } catch { return; }
      for (const e of es) if (!e.name.startsWith('.') && e.name !== 'node_modules') (e.isDirectory() ? walk : (r) => files.push(r))(path.posix.join(rel, e.name)); };
    roots.forEach(walk);
  }
  const ignore = (cfg.code?.ignore || []).map(globRe);
  return (model.unmapped = files.map((f) => path.posix.normalize(f)).filter((f) => !ignore.some((re) => re.test(f)) && !itemsForFile(model, f).length).sort());
}
/** Whether a file is under a code root, and not in `code.ignore`. */
export const underRoot = (cfg, file) => (cfg.code?.roots || []).some((r) => { const c = path.posix.normalize(r).replace(/\/$/, ''); return file === c || file.startsWith(`${c}/`); })
  && !(cfg.code?.ignore || []).some((g) => globRe(g).test(file));
/** Items whose `code:` sits nearest a file's folder (the longest shared folder prefix): candidates for its owner. */
export function nearbyItems(model, file) {
  const parts = path.posix.dirname(file).split('/');
  let best = 0, out = [];
  for (const it of model.items) for (const p of it.codePaths || []) {
    const q = p.replace(/\/$/, '').split('/'); let n = 0;
    while (n < parts.length && n < q.length && parts[n] === q[n] && !/[*?]/.test(q[n])) n++;
    if (n > best) { best = n; out = [it]; } else if (n === best && n > 0 && !out.includes(it)) out.push(it);
  }
  return best ? out : [];
}

const isBuilt = (it) => it.built === 'yes';
const isShared = (model, file, items, exists) => items.some(isBuilt) && (exists ? exists(file) : fs.existsSync(path.join(model.cfg.root, file)));

/** The hard gate (@hard-gate): the items that refuse an edit to `file` (relative to the project root): current
 *  items that map it in `code:`, aren't built (`built:` no or unmarked) and whose gate isn't ready. A file a built
 *  item also maps, and that exists, is shared code that keeps moving: nothing holds it, and `fileReport` notes the
 *  plans instead. A new file stays held even inside a built item's folder: the gate holds what an item creates. A
 *  file that a ready item plans is open too: that item may build there, even while others planning it aren't ready. */
export function gateFor(model, file, { exists } = {}) { // exists(file): whether it existed before this change (default: on disk)
  const items = itemsForFile(model, file);
  if (items.some((it) => !isBuilt(it) && gate(model, it).ready) || isShared(model, file, items, exists)) return [];
  return items.filter((it) => !isBuilt(it))
    .map((it) => ({ it, g: gate(model, it) })).filter(({ g }) => !g.ready)
    .map(({ it, g }) => ({ id: it.id || it.title, title: it.title, file: it.file, depth: at(it), target: LV(it.targetN), why: g.why }));
}

/** What a file belongs to, for people and agents: each item with its depth, built state, drift and contract links
 *  (relative to `base`, the folder the reader works in; default the project root). */
export function fileReport(model, file, base = model.cfg.root) {
  const at = (p) => path.relative(base, path.resolve(model.cfg.root, p)).split(path.sep).join('/');
  const items = itemsForFile(model, file), open = !gateFor(model, file).length; // shared, or a ready item plans it
  return items.map((it) => ({ id: it.id || it.title, title: it.title, file: it.file, depth: it.depth, shown: LV(it.depthN),
    target: LV(it.targetN), status: it.status, ...(it.built ? { built: it.built } : {}), ...(it.drift ? { drift: it.drift } : {}),
    ...(!isBuilt(it) && !gate(model, it).ready ? (open ? { plans: true } : { blocks: true }) : {}),
    doc: at(it.file), ready: gate(model, it).ready, contract: (it.parts || []).map((p) => `${at(p.file)}${p.anchor ? `#${p.anchor}` : ''}`) }));
}

/** When paths last changed, from git: an uncommitted change is now, else the last commit's time. Null outside git. */
function gitClock(cfg) {
  const run = (args) => execFileSync('git', args, { cwd: cfg.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try { run(['rev-parse', '--git-dir']); } catch { return null; }
  const now = Math.floor(Date.now() / 1000), cache = new Map();
  // one `git status` and one `git log` walk for the whole project, read once: a call per item took 10 s on 30 items
  const prefix = run(['rev-parse', '--show-prefix']).trim(), toRepo = (p) => path.posix.normalize(path.posix.join(prefix, p));
  let dirty, history;
  const changed = () => {
    if (!dirty) {
      dirty = new Map();
      // a file only moved (staged as a rename, content the same, R100) hasn't changed: moving the docs isn't designing
      const moved = new Set();
      try { const d = run(['diff', '--cached', '-M', '--name-status', '-z']).split('\0'); for (let i = 0; i < d.length; i++) if (/^R/.test(d[i])) { if (d[i] === 'R100') moved.add(d[i + 2]); i += 2; } } catch {}
      const f = run(['status', '--porcelain=v1', '-z', '--untracked-files=all']).split('\0');
      for (let i = 0; i < f.length; i++) {
        if (!f[i]) continue;
        const st = f[i].slice(0, 2), name = f[i].slice(3);
        if (/^[RC]/.test(st)) i++; // the old name follows
        if (st === 'R ' && moved.has(name)) continue;
        dirty.set(name, st);
      }
    }
    return dirty;
  };
  const DEPTH = 3000;
  // each commit's files under their current names: a pure rename (R100) isn't a change, and the commits before it
  // count for the file where it is now
  const commits = () => {
    if (history) return history;
    const now = new Map(); // an old name → the file's name today
    history = run(['log', '-n', String(DEPTH), '--format=%x01%ct', '--name-status', '-M', '--cc']).split('\x01').filter(Boolean).map((c) => {
      const [t, ...ls] = c.split('\n'), files = [];
      for (const l of ls.filter(Boolean)) {
        const [st, a, b] = l.split('\t');
        if (/^R/.test(st) && b) { const cur = now.get(b) || b; now.set(a, cur); if (st !== 'R100') files.push(cur); }
        else if (a) files.push(now.get(a) || a);
      }
      return { t: Number(t), files };
    });
    return history;
  };
  const matcher = (p) => { // git's pathspecs: plain (a file, a folder, or * across folders) or :(glob) (* within one, ** across)
    const glob = p.startsWith(':(glob)'), r = toRepo(glob ? p.slice(7) : p);
    if (/[*?[]/.test(r)) {
      const re = new RegExp(`^${r.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*\*\/?|\*/g, (m) => (glob && m === '*' ? '[^/]*' : '.*')).replace(/\?/g, '[^/]')}$`);
      return (f) => re.test(f);
    }
    const d = r === '.' ? '' : `${r.replace(/\/$/, '')}/`;
    return (f) => f === r || f.startsWith(d);
  };
  const clock = (paths) => {
    const k = paths.join('\0');
    if (!cache.has(k)) {
      try {
        const ms = paths.map(matcher), hit = (f) => ms.some((m) => m(f));
        let t = [...changed().keys()].some(hit) ? now : commits().find((c) => c.files.some(hit))?.t ?? null;
        if (t == null && commits().length >= DEPTH) t = Number(run(['log', '-1', '--format=%ct', '--', ...paths]).trim()) || null; // older than the walk
        cache.set(k, t);
      } catch { cache.set(k, null); }
    }
    return cache.get(k);
  };
  clock.now = now;
  // when lines start…end of a file last changed: an uncommitted change touching them is now, else the last commit's time
  clock.range = (file, start, end) => {
    const k = `${file}\0${start}\0${end}`;
    if (!cache.has(k)) {
      try {
        const st = changed().get(toRepo(file)) || '';
        let t = null;
        if (st === '??') t = now;
        else if (st) {
          for (const h of run(['diff', '-U0', 'HEAD', '--', file]).matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)) {
            const a = Number(h[1]), b = a + Math.max(Number(h[2] ?? 1), 1) - 1;
            if (a <= end && b >= start) { t = now; break; }
          }
        }
        if (t == null) t = Number(run(['log', '-1', '--no-patch', '--format=%ct', '-L', `${start},${end}:${file}`]).trim()) || null;
        cache.set(k, t);
      } catch { cache.set(k, null); }
    }
    return cache.get(k);
  };
  return clock;
}

/** Lines [start, end] of the section whose heading is at `line` (1-based): up to the next heading at its level or above. */
function sectionRange(root, file, line) {
  let lines; try { lines = fs.readFileSync(path.join(root, file), 'utf8').split('\n'); } catch { return null; }
  const h = lines[line - 1]?.match(/^(#+)\s/);
  if (!h) return null;
  let inF = false;
  for (let i = line; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) inF = !inF;
    const m = !inF && lines[i].match(/^(#+)\s/);
    if (m && m[1].length <= h[1].length) return [line, i];
  }
  return [line, lines.length];
}

/** The lifecycle stage (@stages), derived from the marks, never set by hand. */
export function stageOf(model, it) {
  if (it.lifecycle && it.lifecycle !== 'current') return it.supersededBy ? 'superseded' : 'retired';
  if (it.built === 'yes') return it.drift ? 'drifting' : 'built';
  if (it.build?.started) return 'building';
  if (it.focus === 'later' && (it.targetN == null || it.depthN < it.targetN)) return 'parked';
  if (it.depthN == null || it.depthN < 1) return 'idea';
  return gate(model, it).ready ? 'ready' : 'designing';
}
export const STAGES = ['idea', 'designing', 'ready', 'building', 'built', 'drifting', 'parked', 'superseded', 'retired'];
/** What needs attention on an item: decisions waiting on a person, complexity (risk 6+ or the top target), drift. */
function highlightsOf(it) {
  const person = it.openList.filter((q) => q.decideBy === 'person').length;
  const complex = (it.risk && it.risk.reduce((a, b) => a + b, 0) >= 6) || (it.targetN != null && it.targetN >= top());
  return [person && 'person', complex && 'complex', it.drift && 'drift'].filter(Boolean);
}
/** Counts per stage, the runway (ready, not built), design debt (built ahead of the design, N24), and the call-outs. */
export function stages(model) {
  const counts = Object.fromEntries(STAGES.map((s) => [s, 0]));
  for (const it of model.items) counts[it.stage]++;
  return { counts, runway: counts.ready, debt: model.nudges.filter((n) => n.code === 'N24').length,
    person: model.items.reduce((s, it) => s + it.openList.filter((q) => q.decideBy === 'person').length, 0),
    complex: model.items.filter((it) => it.highlights.includes('complex')).length };
}
/** "2 designing · 1 ready · 9 built · runway 1 · ⚑ 6 for a person · ◆ 2 complex" */
export function stageLine(model) {
  const s = model.stages;
  return [...STAGES.filter((k) => s.counts[k]).map((k) => `${s.counts[k]} ${k}`), `runway ${s.runway}`,
    ...(s.debt ? [`${s.debt} built ahead of the design`] : []), ...(s.person ? [`⚑ ${s.person} for a person`] : []), ...(s.complex ? [`◆ ${s.complex} complex`] : [])].join(' · ');
}

/** "▤ slices 1/2 done, 0 verified · tasks 7/9" for an item building from a plan (@build-state), or "". Units named:
 * slices, verified slices and the item's tasks are three counts a newcomer otherwise mixes up. */
export const buildLine = (it) => (it.build ? `▤ slices ${it.build.done}/${it.build.slices} done, ${it.build.verified} verified${it.plan ? ` · tasks ${it.plan.done}/${it.plan.total}` : ''}` : '');

/** "▤ 1 plan active: recurring 7 of 12" (@plan), or "" with none. */
export function planLine(model) {
  const a = (model.plans || []).filter((p) => p.status === 'active');
  return a.length ? `▤ ${a.length} plan${a.length > 1 ? 's' : ''} active: ${a.map((p) => `${p.name} ${p.done} of ${p.total} tasks`).join(', ')}` : '';
}

/** "superseded by @new", "retired 2026-11-02 (why)", "archived". */
export function lifeText(it) {
  if (it.supersededBy) return `superseded by ${it.supersededBy.id}${it.supersededBy.reason ? ` (${it.supersededBy.reason})` : ''}${it.lifecycle === 'archived' ? ', archived' : ''}`;
  if (it.retired) return `retired${it.retired.date ? ` ${it.retired.date}` : ''}${it.retired.reason ? ` (${it.retired.reason})` : ''}${it.lifecycle === 'archived' ? ', archived' : ''}`;
  return it.lifecycle === 'archived' ? 'archived' : it.lifecycle;
}

/** `<archive>/RETIRED.md`: one table row per deleted id. Returns Map id → { date, why, successor, commit }. */
function readRetired(cfg, read) {
  const out = new Map(), file = retiredFile(cfg);
  let text = '';
  try { text = file ? read(file) : ''; } catch { return out; }
  for (const line of text.split('\n')) {
    const c = line.split('|').map((x) => x.trim());
    if (/^@[A-Za-z][\w-]*$/.test(c[1] || '')) out.set(c[1], { date: c[2] || null, why: c[3] || null, successor: c[4] && c[4] !== '—' ? c[4] : null, commit: c[5] || null });
  }
  return out;
}

/** N15, N19, N20, N21: the lifecycle marks agree with each other, and nothing deleted comes back. */
function lifecycleNudges(model, add) {
  const { all, byId, retired } = model;
  for (const it of all) {
    const s = it.supersededBy;
    if (s) {
      const to = byId.get(s.id);
      if (!to) add(retired.has(s.id) ? 'N19' : 'N15', 'warn', it, `superseded-by ${s.id}, which ${retired.has(s.id) ? 'was deleted (RETIRED.md)' : "doesn't exist"}`);
      else if (!to.supersedes.includes(it.id)) add('N19', 'warn', it, `says superseded-by ${s.id}, but ${s.id} doesn't say supersedes: ${name(it)}`);
      else if (to === it) add('N19', 'warn', it, 'supersedes itself');
    }
    for (const old of it.supersedes) {
      const o = byId.get(old);
      if (!o) { if (!retired.has(old)) add('N15', 'warn', it, `supersedes ${old}, which doesn't exist`); continue; }
      if (o.supersededBy?.id !== it.id) add('N19', 'warn', it, `says supersedes: ${old}, but ${old} doesn't say superseded-by: ${name(it)}`);
    }
    if (it.lifecycle === 'archived' && !it.supersededBy && !it.retired) add('N21', 'warn', it, 'is in the archive but says neither superseded-by nor retired: say why it was archived');
    if (it.id && retired.has(it.id)) add('N21', 'warn', it, `${it.id} was deleted (RETIRED.md, ${retired.get(it.id).date || 'no date'}): pick a new id, so old references don't point here`);
    if (it.lifecycle !== 'current' && it.allOpen.length) {
      add('N20', 'info', it, `is ${lifeText(it)} but still has ${it.allOpen.length} open question${it.allOpen.length > 1 ? 's' : ''}: move them to ${it.successor ? name(it.successor) : 'the item that took over'}, or close them`);
    }
  }
}

function statusOf(it, model) {
  const mine = model.nudges.filter((n) => n.item === it.key);
  if (it.targetN == null) return 'none';
  if (mine.some((n) => n.code === 'N02' && n.severity === 'block')) return 'blocked';
  if (it.focus === 'later') return 'later';
  if (mine.some((n) => n.code === 'N06')) return 'trim';
  if (mine.some((n) => n.code === 'N01' || (n.code === 'N05' && n.empty))) return 'gap';
  if (it.openList.length) return 'open';
  return 'enough';
}

/** N09: ready only at the full target, nothing open (any level), uses deep enough, no block nudges. */
export function gate(model, it) {
  const why = [];
  if (it.lifecycle && it.lifecycle !== 'current') return { ready: false, why: [`${lifeText(it)}${it.successor ? `: gate ${name(it.successor)} instead` : ''}`] };
  if (it.targetN == null) why.push('no target');
  else if (it.depthN < it.targetN) why.push(`${at(it)} → ${LV(it.targetN)}${it.effectiveN < it.targetN ? ' (the full target applies to the gate)' : ''}`);
  if (it.allOpen.length) why.push(`${it.allOpen.length} open`);
  for (const u of it.uses) {
    if (!u.item) why.push(`${u.raw} doesn't resolve`);
    else if (u.item.lifecycle !== 'current') why.push(`uses ${name(u.item)}, which is ${lifeText(u.item)}`);
    else {
      const need = u.level ? lv(u.level) : u.item.targetN;
      if (need != null && u.item.depthN < need) why.push(`${name(u.item)} at ${at(u.item)} of ${LV(need)}`);
    }
  }
  for (const n of model.nudges) if (n.item === it.key && n.severity === 'block' && n.code !== 'N02') why.push(`${n.code}: ${n.message}`);
  return { ready: why.length === 0, why };
}

/**
 * What each item is connected to, both ways (ROADMAP §4, @related): Map item → [{ key, kind, level?, blocked? }].
 * Kinds: uses / used-by (dependencies, with the level needed and whether it blocks), mentions / mentioned-by (an @id in
 * the committed text that isn't already a use, a parent or a child), changed-with (an @id in a decision log: the changes
 * went together; same both ways), supersedes / superseded-by, and inside / contains (sub-items).
 */
export function related(model) {
  const rel = new Map(model.all.map((it) => [it, []]));
  const link = (a, b, kind, back, extra = {}) => { if (!a || !b || a === b) return;
    if (!rel.get(a).some((r) => r.key === b.key && r.kind === kind)) rel.get(a).push({ key: b.key, kind, ...extra });
    if (back && !rel.get(b).some((r) => r.key === a.key && r.kind === back)) rel.get(b).push({ key: a.key, kind: back, ...extra }); };
  for (const it of model.all) {
    for (const u of it.uses) link(it, u.item, 'uses', 'used-by', { level: u.level || LV(u.item?.targetN), blocked: !!u.item && u.item.lifecycle === 'current' && (u.level ? lv(u.level) : u.item.targetN ?? -1) > u.item.depthN });
    for (const m of it.mentions) { const x = model.byId.get(m); if (x && !it.uses.some((u) => u.item === x) && !x.uses.some((u) => u.item === it) && x !== it.parent && x.parent !== it) link(it, x, 'mentions', 'mentioned-by'); }
    for (const m of it.historyMentions || []) link(it, model.byId.get(m), 'changed-with', 'changed-with');
    if (it.supersededBy) link(it, model.byId.get(it.supersededBy.id), 'superseded-by', 'supersedes');
    if (it.parent) link(it, it.parent, 'inside', 'contains');
  }
  return rel;
}

/** An item's role: `shared` when it lives in anaxi.json's `shared` folder, `foundation` when shared and using nothing
 *  current (a stack, a platform), else `feature`. */
export function roleOf(cfg, it) {
  const dir = cfg.shared ? `${path.posix.normalize(cfg.shared).replace(/\/$/, '')}/` : null;
  return !dir || !it.file.startsWith(dir) ? 'feature' : it.uses.some((u) => u.item && u.item.lifecycle === 'current') ? 'shared' : 'foundation';
}

/** Who depends on `it`, transitively. */
export function dependents(model, it) {
  const seen = new Set(), out = [];
  const visit = (x, hop) => {
    for (const other of model.items) {
      if (seen.has(other) || !other.uses.some((u) => u.item === x)) continue;
      seen.add(other); out.push({ item: other, hop }); visit(other, hop + 1);
    }
  };
  visit(it, 1);
  return out;
}

export const icon = (status) => ICON[status];
export const targetText = (it) => (it.targetN == null ? '—'
  : it.effectiveN < it.targetN ? `${LV(it.targetN)} (now ${LV(it.effectiveN)})` : LV(it.targetN));

/** INDEX.md (TOOLING.md §4.2). Deterministic: no dates, so CI can compare it. */
/** "✓", "·", "2/3" (a host's marked sub-items), or "" when unmarked (FORMAT.md §2). */
export function builtText(it) {
  const own = { yes: '✓', no: '·' }[it.built] || '';
  const p = it.builtParts, roll = p ? `${p.yes}/${p.yes + p.no}` : '';
  const b = it.build && it.built !== 'yes' ? `▤ ${it.build.done}/${it.build.slices}` : ''; // building, from its plan (@build-state)
  const c = it.changes?.code, moved = c?.commits ? `Δ${c.commits}c${it.changes.over ? '↯' : ''}` : ''; // @drift-both, when opted in
  return [b ? '' : own, roll, b, moved].filter(Boolean).join(' ');
}
export const usesBuilt = (items) => items.some((it) => it.built || it.code?.length);

export function renderIndex(model, indexPath) {
  const { cfg, items } = model;
  const B = usesBuilt(model.all);
  const dir = path.posix.dirname(indexPath);
  const link = (it) => {
    const rel = path.posix.relative(dir, it.file) + (it.anchor ? `#${it.anchor}` : '');
    return `[${it.title.replace(/[[\]|]/g, '')}](${rel})`;
  };
  const shared = (it) => cfg.shared && (it.file === cfg.shared || it.file.startsWith(`${cfg.shared.replace(/\/$/, '')}/`));
  const order = [...items].sort((a, b) => Number(shared(a)) - Number(shared(b)) || items.indexOf(a) - items.indexOf(b));
  const usedBy = (it) => items.filter((o) => o.uses.some((u) => u.item === it)).map(name);
  const rows = order.map((it) => {
    const uses = it.uses.map((u) => (u.item ? `[${name(u.item)}](${path.posix.relative(dir, u.item.file)}${u.item.anchor ? '#' + u.item.anchor : ''})` : u.raw));
    const parts = (it.parts || []).map((p) => `[${p.title.replace(/[[\]|]/g, '')}](${path.posix.relative(dir, p.file)}${p.anchor ? '#' + p.anchor : ''})`);
    return `| ${icon(it.status)} | ${it.parent ? '↳ ' : ''}${link(it)}${it.id ? ` \`${it.id}\`` : ''}${parts.length ? ` · parts: ${parts.join(', ')}` : ''} | ${it.depth ? at(it) : '—'} | ${targetText(it)} |${B ? ` ${builtText(it) || '—'} |` : ''} ${uses.join(', ') || '—'} | ${usedBy(it).join(', ') || '—'} | ${it.openList.length} |`;
  });
  const NI = { N02: '⛔', N15: '⛔', N03: '❓', N01: '⬇️', N05: '⚠️', N06: '✂️', N14: '❓', N10: '⏸️', N13: 'ℹ️', N23: '⚠️', N24: '⚠️', N25: '⚠️', N40: '✂️', N28: 'ℹ️', N41: 'ℹ️', N42: 'ℹ️', N44: '✂️', N26: '↯', N29: '⚑', N30: '▤', N31: '▤', N35: '▤', N38: '▤', N33: '⚠️', N39: '⚠️' };
  const nud = model.nudges.filter((n) => !(n.code === 'N02' && n.severity === 'info'))
    .map((n) => `- ${NI[n.code] || 'ℹ️'} **${n.title}** ${n.message}`);
  const later = items.flatMap((it) => it.later.map((l) => `- **${it.title}**: ${l.text}`));
  const past = (model.inactive || []).filter((it) => !it.parent || it.parent.lifecycle === 'current').map((it) => {
    const to = it.successor ? ` → [${name(it.successor)}](${path.posix.relative(dir, it.successor.file)}${it.successor.anchor ? '#' + it.successor.anchor : ''})` : '';
    return `- ${icon(it.lifecycle)} ${link(it)}${it.id ? ` \`${it.id}\`` : ''}: ${lifeText(it)}${to}`;
  });
  const gone = [...(model.retired || new Map())].map(([id, r]) => `${id}${r.successor ? ` → ${r.successor}` : ''}`);
  return [
    `# Design index · ${cfg.profile} profile · stage: ${cfg.stage}`,
    '',
    `**${stageLine(model)}**`,
    '',
    ...(planLine(model) ? [`${planLine(model)} · ${(model.plans || []).filter((p) => p.status === 'active').map((p) => `[${p.name}](${path.posix.relative(dir, p.file)})`).join(', ')}`, ''] : []),
    '<!-- Generated by `anaxi-check index`. Don\'t edit: change the docs and regenerate. -->',
    '',
    `| | Item | Depth | Target |${B ? ' Built |' : ''} Uses | Used by | Open |`,
    `|---|---|---|---|${B ? '---|' : ''}---|---|---|`,
    ...rows,
    '',
    '## Nudges',
    '',
    ...(nud.length ? nud : ['None.']),
    '',
    '## Later',
    '',
    ...(later.length ? later : ['None.']),
    '',
    ...(past.length || gone.length ? ['## Superseded and retired', '', ...past,
      ...(gone.length ? [`- Deleted (in git history, listed in ${path.posix.relative(dir, retiredFile(cfg))}): ${gone.join(', ')}`] : []), ''] : []),
    `<sub>${icon('enough')} enough · ${icon('gap')} go deeper · ${icon('blocked')} blocked · ${icon('open')} open · ${icon('trim')} over-documented · ${icon('later')} later${B ? ' · built ✓ yes, · no, k/n of its parts' : ''}${(model.inactive || []).length ? ` · ${icon('superseded')} superseded · ${icon('retired')} retired · ${icon('archived')} archived` : ''}. Structural nudges only; the skill and reviewers add the ones that need reading (N05, N07, N08, N12, N16, N17).</sub>`,
    '',
  ].join('\n');
}

export { slug };
