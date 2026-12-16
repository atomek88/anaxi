// Reading an item at a depth (ROADMAP step 3–4): the lines it owns, split into blocks that each carry a level, and
// the bounded context an agent needs before building. Used by `anaxi-check context`, anaxi-watch and anaxi-mcp.
import fs from 'node:fs';
import path from 'node:path';
import { LEVELS, lv, top } from './config.mjs';
import { slug } from './parse.mjs';

// The ladder's own names as paragraph lead-ins ("**Why.**", "**Shape.**") carry levels, like headings do.
// Project level names (anaxi.json `levels`) are added by leadIns().
const LEADIN = { why: 'D0', context: 'D0', what: 'D1', behaviour: 'D1', behavior: 'D1', shape: 'D2', design: 'D2',
  contract: 'D3', contracts: 'D3', interface: 'D3', build: 'D4', steps: 'D4', plan: 'D4' };

function leadIns(cfg) {
  const map = { ...LEADIN };
  for (const [k, v] of Object.entries(cfg?.levels || {})) if (v?.name) map[v.name.toLowerCase()] = k;
  for (const [w, l] of Object.entries(map)) if (lv(l) < 0) map[w] = LEVELS[top()];
  const words = Object.keys(map).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  // not inside inline code: a doc that writes about `**Why.**` isn't levelled by it
  return { map, split: new RegExp(`(?<!\`)(?=\\*\\*(?:${words.join('|')})\\.\\*\\*)`, 'i') };
}

const fence = (l) => /^\s*(```|~~~)/.test(l);
const MARK = /^>\s*(@|depth:|part-of:|open:|superseded-by:|supersedes:|retired:)|^<!--\s*anaxi:/;

/** The lines an item owns: a whole file after its front matter, or its heading down to the next heading of the same
 *  or a higher level (outside code fences). Then each part's heading and what's under it. */
export function regions(model, it, read) {
  read ||= (rel) => fs.readFileSync(path.join(model.cfg.root, rel), 'utf8');
  const cut = (file, line, whole) => {
    const lines = read(file).split('\n');
    let start = line - 1, end = lines.length;
    if (whole) start = lines[0]?.trim() === '---' ? lines.findIndex((l, i) => i > 0 && l.trim() === '---') + 1 : 0;
    else {
      const h = (lines[start]?.match(/^(#+)\s/) || ['', '#'])[1].length;
      let inF = false;
      for (let i = start + 1; i < lines.length; i++) {
        if (fence(lines[i])) inF = !inF;
        const m = !inF && lines[i].match(/^(#+)\s/);
        if (m && m[1].length <= h) { end = i; break; }
      }
    }
    return { file, from: start, lines: lines.slice(start, end) };
  };
  return [cut(it.file, it.line, it.declared === 'front-matter'),
    ...(it.parts || []).map((p) => ({ ...cut(p.file, p.line, !p.anchor), part: p.title }))];
}

/**
 * An item's content as blocks: { kind: title|heading|para|list|table|code|mark, level, text, file, line, depth?, lead? }.
 * A heading's level is the checker's section level (by line); a lead-in paragraph sets its own level (a paragraph with
 * several lead-ins is split at each); other blocks inherit the level above them. Levels: D0…Dn, canvas, history,
 * questions, or null (before any level: always shown).
 */
export function blocks(model, it, read) {
  const { map, split } = leadIns(model.cfg);
  const out = [];
  for (const r of regions(model, it, read)) {
    const secs = (it.sections || []).filter((s) => (s.file || it.file) === r.file);
    let level = null, cur = null, inF = false;
    const flush = () => {
      if (!cur) return;
      if (cur.kind === 'para') {
        for (const c of cur.text.join(' ').split(split).filter((x) => x.trim())) {
          const m = c.match(/^\*\*([^*.]+)\.\*\*/);
          const l = m && map[m[1].toLowerCase()];
          if (l) level = l;
          out.push({ ...cur, level, text: [c.trim()], lead: !!l });
        }
      } else out.push(cur);
      cur = null;
    };
    r.lines.forEach((line, k) => {
      const n = r.from + k + 1;
      if (fence(line)) {
        if (!inF) { flush(); cur = { kind: 'code', level, text: [line], file: r.file, line: n }; inF = true; }
        else { cur.text.push(line); inF = false; flush(); }
        return;
      }
      if (inF) { cur.text.push(line); return; }
      const hm = line.match(/^(#{1,6})\s+(.*)$/);
      if (hm) {
        flush();
        const sec = secs.find((s) => s.line === n);
        if (sec) level = sec.level;
        const title = k === 0 && !r.part && it.declared !== 'front-matter';
        out.push({ kind: title ? 'title' : 'heading', depth: hm[1].length, level: title ? null : level, text: [hm[2]], file: r.file, line: n, ...(r.part ? { part: r.part } : {}) });
        return;
      }
      const cm = line.trim().match(/^<!--\s*(.*?)\s*-->$/);
      if (cm && !/^anaxi:/.test(cm[1])) { // a note: `<!-- D3 -->` or `<!-- canvas -->` sets the level below it (FORMAT.md §4, §6)
        flush();
        const l = LEVELS.find((x) => x.toLowerCase() === cm[1].toLowerCase()) || (/^canvas$/i.test(cm[1]) ? 'canvas' : null);
        if (l) level = l;
        out.push({ kind: 'mark', level: null, text: [line], file: r.file, line: n });
        return;
      }
      const last = out[out.length - 1];
      if (MARK.test(line) || (!cur && /^>/.test(line) && last?.kind === 'mark' && last.line + last.text.length === n)) { // a tag, or its wrapped next line
        flush();
        if (last?.kind === 'mark' && last.line + last.text.length === n) last.text.push(line); else out.push({ kind: 'mark', level: null, text: [line], file: r.file, line: n });
        return;
      }
      if (!line.trim()) { flush(); return; }
      const kind = /^\s*\|/.test(line) ? 'table' : /^\s*([-*+]|\d+\.)\s/.test(line) ? 'list' : 'para';
      if (kind === 'para' && cur?.kind === 'list') { cur.text[cur.text.length - 1] += ` ${line.trim()}`; return; } // a wrapped list item
      if (cur && cur.kind === kind) cur.text.push(line);
      else { flush(); cur = { kind, level, text: [line], file: r.file, line: n }; }
    });
    flush();
  }
  return out;
}

/**
 * Where each answer is (@outline): one entry per heading and per lead-in, in order, up to depth `at` (default: all,
 * canvas and decision logs included and labelled), each with its level, label, file, line, anchor (the heading's, or
 * the heading above a lead-in), its words up to the next entry, and its first sentence. Built on blocks(), so it
 * can't disagree with what the reader shows.
 */
export function outline(model, it, { at, read } = {}) {
  const bs = blocks(model, it, read), out = [];
  const lim = at == null ? Infinity : typeof at === 'string' ? lv(at) : at;
  let anchor = it.anchor || '', cur = null;
  const first = (t) => { const s = t.replace(/^\*\*[^*]+\.\*\*\s*/, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*]/g, '').replace(/\s+/g, ' ').trim();
    const m = s.match(/^(.{20,}?[.!?])(\s|$)/); const f = m ? m[1] : s; return f.length > 160 ? `${f.slice(0, 157)}…` : f; };
  for (const b of bs) {
    if (b.kind === 'mark' || b.kind === 'title') { if (b.kind === 'title') anchor = slug(b.text[0]); continue; }
    if (b.kind === 'heading') anchor = slug(b.text[0]);
    if (b.kind === 'heading' || b.lead) {
      const label = b.kind === 'heading' ? b.text[0].replace(/`(@[\w-]+|D\d[^`]*)`/g, '').replace(/\s*\(?\[([^\]]*)\]\([^)]*\)\)?/g, '').replace(/`/g, '').replace(/\s+/g, ' ').trim() : b.text[0].match(/^\*\*([^*]+)\.\*\*/)[1];
      cur = { level: b.level, label, file: b.file, line: b.line, anchor: b.file === it.file && !anchor ? '' : anchor, words: 0, first: b.lead ? first(b.text.join(' ')) : '', ...(b.part ? { part: b.part } : {}) };
      out.push(cur);
      if (b.kind === 'heading') continue;
    } else if (!cur) { cur = { level: b.level, label: '(before the first heading)', file: b.file, line: b.line, anchor: '', words: 0, first: '' }; out.push(cur); }
    cur.words += b.text.join(' ').replace(/^\*\*[^*]+\.\*\*/, '').split(/\s+/).filter(Boolean).length;
    if (!cur.first && (b.kind === 'para' || b.kind === 'list')) cur.first = first(b.text.join(' ').replace(/^\s*([-*+]|\d+\.)\s+/, ''));
  }
  // a whole-file item's own title, with nothing under it before the first level, says nothing the item doesn't
  if (out[0] && it.declared === 'front-matter' && out[0].file === it.file && out[0].level == null && !out[0].words) out.shift();
  return out.filter((e) => e.level == null || lv(e.level) < 0 || lv(e.level) <= lim)
    .map((e) => ({ ...e, link: `${e.file}${e.anchor ? `#${e.anchor}` : ''}` }));
}

/** What shows at depth `at` (a number): levels ≤ at; the canvas and history only when asked; unlevelled always. */
export function visible(b, at, { canvas = false, history = false } = {}) {
  if (b.kind === 'mark') return false;
  if (b.level === 'canvas') return canvas;
  if (b.level === 'history') return history;
  if (b.level == null || b.level === 'questions' || lv(b.level) < 0) return true;
  return lv(b.level) <= at;
}

export const words = (bs) => bs.reduce((s, b) => s + (b.kind === 'mark' ? 0 : b.text.join(' ').split(/\s+/).filter(Boolean).length), 0);
const asMarkdown = (bs) => bs.map((b) => (b.kind === 'heading' ? `${'#'.repeat(b.depth)} ${b.text[0]}` : b.text.join('\n'))).join('\n\n');

/**
 * The bounded context for building or reviewing an item: the item at depth `at` (default: its target), plus each
 * item it uses, transitively and once each, at the level asked for (`uses: @x (D3)`) or the used item's target.
 * A superseded or retired item is replaced by its successor unless `history` is asked for. `uses: 'outline'` gives each
 * used item as its outline at that level (one line a section) instead of its text, and only the item's direct uses
 * get one: what they use in turn is listed (`direct: false`, no outline). For getting to know an item, not building it.
 */
// A used item's outline for getting to know it: its own sections, and each part as one line (its sections counted),
// so a part that is a whole reference doc (the skill's SKILL.md) doesn't outweigh the item itself.
const brief = (entries, id) => {
  const out = [];
  for (const e of entries) {
    if (!e.part) { out.push(e); continue; }
    const p = out.find((x) => x.partOf === e.part);
    if (p) { p.sections++; p.words += e.words; continue; }
    out.push({ level: e.level, label: `${e.part} (part)`, file: e.file, line: e.line, link: e.link, words: e.words, first: '', partOf: e.part, sections: 1 });
  }
  return out.map(({ partOf, sections, ...e }) => (partOf ? { ...e, first: `${sections} section${sections === 1 ? '' : 's'}, ${e.words} words: anaxi outline ${id} lists them` } : e));
};
export function context(model, start, { at, history = false, read, uses: usesAs = 'full' } = {}) {
  let it = start, note = null;
  if (!history && it.lifecycle && it.lifecycle !== 'current') {
    note = `${it.id || it.title} is ${it.lifecycle}${it.successor ? `; showing its successor ${it.successor.id || it.successor.title}` : ' and has no successor'}`;
    if (it.successor) it = it.successor;
  }
  const level = at != null ? (typeof at === 'string' ? lv(at) : at) : it.targetN ?? it.claimedN ?? top();
  const take = (x, l) => {
    const bs = blocks(model, x, read).filter((b) => b.kind !== 'title' && visible(b, l, { history }));
    return { id: x.id, title: x.title, file: x.file, line: x.line, depth: x.depth, shown: LEVELS[x.depthN] ?? null, target: LEVELS[x.targetN] ?? null,
      status: x.status, at: LEVELS[Math.min(l, top())], words: words(bs), markdown: asMarkdown(bs) };
  };
  const main = take(it, level);
  const seen = new Set([it]), uses = [];
  const mine = new Set((it.uses || []).map((u) => u.item && (u.item.lifecycle && u.item.lifecycle !== 'current' && !history && u.item.successor ? u.item.successor : u.item)).filter(Boolean));
  const walk = (x) => {
    for (const u of x.uses || []) {
      const d = u.item && (u.item.lifecycle && u.item.lifecycle !== 'current' && !history && u.item.successor ? u.item.successor : u.item);
      if (!d || seen.has(d)) continue;
      seen.add(d);
      const l = u.level ? lv(u.level) : d.targetN ?? d.claimedN ?? 0, t = take(d, l);
      const direct = mine.has(d); // in the item's own uses:, however the walk reached it
      if (usesAs === 'outline') { delete t.markdown; if (direct) t.outline = brief(outline(model, d, { at: l, read }).filter((e) => !['canvas', 'questions'].includes(e.level) && (history || e.level !== 'history')), d.id || d.title); }
      uses.push({ ...t, direct, via: direct ? it.id || it.title : x.id || x.title, ...(d !== u.item ? { replaces: u.item.id } : {}) });
      walk(d);
    }
  };
  walk(it);
  return { format: 'anaxi/1', note, item: main, uses, gate: null };
}

// ------------------------------------------------------------------ walk-throughs (@system-view)

const idsIn = (t = '') => [...String(t).matchAll(/(?<![\w@./`-])@([A-Za-z][\w-]*)/g)].map((m) => `@${m[1]}`);
const uniq = (a) => [...new Set(a)];
const ARROW = /\s*((?:-->|-\.->|==>|---|-\.-|===|--x|--o)(?:\|[^|]*\|)?)\s*/;

/**
 * A mermaid diagram as steps: a sequence diagram's messages, or a flowchart's edges (a chain `A --> B --> C` is two),
 * in the order written, each { n, text, items: the @ids it names, through participant aliases and node labels }.
 * { kind: 'sequence' | 'flowchart', steps }, or null for another kind of diagram or one that names no item.
 */
export function walkSteps(src) {
  const lines = String(src).split('\n').map((l) => l.replace(/%%.*$/, '')).filter((l) => l.trim());
  const head = (lines[0] || '').trim(), steps = [];
  let kind;
  if (/^sequenceDiagram\b/.test(head)) {
    kind = 'sequence';
    const alias = new Map();
    for (const l of lines.slice(1)) {
      const p = l.match(/^\s*(?:participant|actor)\s+(\S+)(?:\s+as\s+(.*))?$/);
      if (p) { alias.set(p[1], p[2] || p[1]); continue; }
      const m = l.match(/^\s*([^\s:]+?)\s*(?:<<)?-{1,2}(?:>>|>|x|\))\s*[+-]?\s*([^\s:]+?)\s*:\s*(.*)$/);
      if (m) steps.push({ n: steps.length + 1, text: m[3].trim(), items: uniq([...idsIn(alias.get(m[1]) || m[1]), ...idsIn(alias.get(m[2]) || m[2]), ...idsIn(m[3])]) });
    }
  } else if (/^(flowchart|graph)\b/.test(head)) {
    kind = 'flowchart';
    const label = new Map(), id = (s) => (s.trim().match(/^([A-Za-z_]\w*)/) || [])[1];
    for (const l of lines.slice(1)) for (const m of l.matchAll(/([A-Za-z_]\w*)\s*(?:\[\[|\[\(|\(\(|\[|\(|\{\{|\{|>)([^\]\)\}]*)[\]\)\}]+/g)) label.set(m[1], m[2]);
    for (const l of lines.slice(1)) {
      if (/^\s*(subgraph|end|style|classDef|class|click|linkStyle)\b/.test(l)) continue;
      const parts = l.split(ARROW);
      for (let i = 1; i + 1 < parts.length; i += 2) {
        const a = id(parts[i - 1]), b = id(parts[i + 1]);
        if (!a || !b) continue;
        const text = ((parts[i].match(/\|([^|]*)\|/) || [])[1] || '').trim();
        steps.push({ n: steps.length + 1, text, items: uniq([...idsIn(label.get(a) || a), ...idsIn(label.get(b) || b), ...idsIn(text)]) });
      }
    }
  } else return null;
  return steps.some((s) => s.items.length) ? { kind, steps } : null;
}

/** Every walk-through in the design: [{ item, file, line, title (the heading above it), kind, source, steps }]. */
export function walks(model) {
  const out = [], seen = new Set();
  for (const it of model.items) {
    let title = it.title;
    for (const b of blocks(model, it)) {
      if (b.kind === 'heading') { title = b.text[0].replace(/^#+\s*/, '').replace(/`[^`]*`/g, '').trim(); continue; }
      if (b.kind !== 'code' || b.level === 'canvas' || b.level === 'history' || !/^\s*(```|~~~)\s*mermaid\b/.test(b.text[0]) || seen.has(`${b.file}:${b.line}`)) continue; // never from a sketch
      seen.add(`${b.file}:${b.line}`);
      const source = b.text.slice(1, -1).join('\n'), w = walkSteps(source);
      if (w) out.push({ item: it.id || it.title, file: b.file, line: b.line, title, kind: w.kind, source, steps: w.steps });
    }
  }
  return out;
}
