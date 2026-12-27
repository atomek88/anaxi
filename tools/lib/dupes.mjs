// One place per fact (@one-place): an item's contract (D3 and deeper) restating a reference doc the design owns (a part
// file, e.g. SPEC.md or NUDGES.md). The design keeps a contract once and points to it. The project's other docs
// (@other-docs) are never compared: Anaxi doesn't keep them up to date, so a copy there is theirs to keep.
import fs from 'node:fs';
import path from 'node:path';
import { lv } from './config.mjs';
import { blocks } from './read.mjs';
import { slug } from './parse.mjs';

const MIN = 15;      // content words in a paragraph before it's compared
const SAME = 0.3;    // shared content words over all of both (Jaccard): past this, the two say the same thing
const STOP = new Set(('that this with from when what which they them their there then than into each only also does doesn have been were '
  + 'will would should could about after before every other some more most such like just over under same item items says said none your '
  + 'here where while once ones gets give gives make makes made used uses using none').split(' '));

const words = (t) => new Set(t.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').toLowerCase().split(/[^\p{L}\p{N}@-]+/u).filter((w) => w.length >= 4 && !STOP.has(w)));

/** A doc's units: paragraphs, and each list item and table row on its own. [{ line, text }] */
function units(text, from = 0) {
  const out = []; let cur = [], start = 0, inF = false;
  const push = () => { if (cur.length) out.push({ line: from + start + 1, text: cur.join(' ') }); cur = []; };
  text.split('\n').forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) { push(); inF = !inF; return; }
    if (!l.trim() || (!inF && /^#/.test(l))) { push(); return; }
    if (!inF && /^\s*([-*+]|\d+\.|\|)\s/.test(l)) push();
    if (!cur.length) start = i;
    cur.push(l);
  });
  push();
  return out;
}

/** [{ item, id, file, passages: [{ line, at, anchor, same }] }]: an item's contract paragraphs that a reference doc says too
 *  (line: in the item's file, at: in the reference doc). `read(rel)` reads a docs-root path. */
export function dupes(model, read = (rel) => fs.readFileSync(path.join(model.cfg.root, rel), 'utf8')) {
  const current = model.items.filter((it) => it.lifecycle === 'current');
  const itemFiles = new Set(current.map((it) => it.file));
  const refs = [...new Set(current.flatMap((it) => (it.parts || []).map((p) => p.file)))].filter((f) => !itemFiles.has(f));
  const ref = [], inv = new Map();
  for (const f of refs) {
    let text; try { text = read(f); } catch { continue; }
    const heads = []; let inF = false; // each line's section, for the part link
    text.split('\n').forEach((l, i) => { if (/^\s*(```|~~~)/.test(l)) inF = !inF; const h = !inF && l.match(/^#{1,6}\s+(.+?)\s*$/); if (h) heads.push({ line: i + 1, anchor: slug(h[1].replace(/`/g, '')) }); });
    for (const u of units(text)) {
      const w = words(u.text); if (w.size < 8) continue;
      const k = ref.push({ file: f, line: u.line, w, anchor: heads.filter((h) => h.line <= u.line).at(-1)?.anchor || '' }) - 1;
      for (const x of w) { if (!inv.has(x)) inv.set(x, []); inv.get(x).push(k); }
    }
  }
  if (!ref.length) return [];
  const deep = lv('D3'), out = [];
  for (const it of current) {
    let bs; try { bs = blocks(model, it, read); } catch { continue; }
    const byFile = new Map();
    for (const b of bs) {
      if (b.file !== it.file || !b.level || lv(b.level) < deep || !['para', 'list', 'table', 'code'].includes(b.kind)) continue;
      for (const u of units(b.text.join('\n'), b.line - 1)) {
        const w = words(u.text); if (w.size < MIN) continue;
        const hits = new Map();
        for (const x of w) for (const k of inv.get(x) || []) hits.set(k, (hits.get(k) || 0) + 1);
        let best = null;
        for (const [k, n] of hits) { const s = n / (w.size + ref[k].w.size - n); if (!best || s > best.s) best = { k, s }; }
        if (!best || best.s < SAME) continue;
        const r = ref[best.k];
        if (!byFile.has(r.file)) byFile.set(r.file, []);
        byFile.get(r.file).push({ line: u.line, at: r.line, anchor: r.anchor, same: Math.round(best.s * 100) / 100 });
      }
    }
    for (const [file, passages] of byFile) out.push({ item: it.key, id: it.id || it.title, file, passages });
  }
  return out;
}
