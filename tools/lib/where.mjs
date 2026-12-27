// Where a piece of text lives (@code-map): the code files under the roots that contain it, each with the items whose
// `code:` holds it, and the design sections that quote or describe it. Answers "which file do I edit, and which design
// changes with it?" without reading the code. Read-only; a literal, case-insensitive match, through escaped quotes.
import fs from 'node:fs';
import path from 'node:path';
import { itemsForFile } from './engine.mjs';
import { outline } from './read.mjs';
import { codeFiles } from './coverage.mjs';
import { otherFiles, otherOutline, NOTE } from './others.mjs';

const MAX = 20; // hits per side: past that, the text is too common to point anywhere
const snip = (l, at, n) => { const s = Math.max(0, at - 40); return `${s ? '…' : ''}${l.slice(s, at + n + 60).trim()}${at + n + 60 < l.length ? '…' : ''}`; };

function grep(root, files, needle) {
  const hits = [];
  for (const f of files) {
    let text; try { text = fs.readFileSync(path.join(root, f), 'utf8'); } catch { continue; }
    text = text.replace(/\\(['"`])/g, '$1'); // a quote escaped in a string literal still matches the text as people read it
    if (!text.toLowerCase().includes(needle)) continue;
    text.split('\n').forEach((l, i) => { const at = l.toLowerCase().indexOf(needle); if (at >= 0) hits.push({ file: f, line: i + 1, snippet: snip(l, at, needle.length) }); });
  }
  return hits;
}

/** { text, code: [{ file, lines, snippets, items }] (one per file), design: [{ item, title, section, level, file, line, snippet }],
 *  describes: [ids with a design hit], more: { code, design } }. Paths are relative to the docs root, like code:. */
export function where(model, text) {
  const needle = String(text || '').toLowerCase();
  if (!needle.trim()) throw Object.assign(new Error('where needs some text: anaxi where "Anaxi\'s gate:"'), { code: 2 });
  const { cfg } = model;
  const current = model.items.filter((it) => !it.lifecycle || it.lifecycle === 'current');

  // the design: each item's own file and its parts, each hit placed in the section of the item it falls under
  const docFiles = [...new Set(current.flatMap((it) => [it.file, ...(it.parts || []).map((p) => p.file)]))];
  const entries = current.flatMap((it) => outline(model, it).map((e) => ({ it, e })));
  const design = grep(cfg.root, docFiles, needle).map((h) => {
    const at = entries.filter(({ e }) => e.file === h.file && e.line <= h.line).sort((a, b) => b.e.line - a.e.line)[0];
    return at ? { item: at.it.id || at.it.title, title: at.it.title, section: at.e.label, level: at.e.level || null, ...h } : null;
  }).filter(Boolean);

  // the code: owners that describe the text first, so the item to update comes before the others that share the file
  const describes = new Set(design.map((d) => d.item));
  const byFile = new Map();
  for (const h of grep(cfg.root, codeFiles(cfg).files, needle)) {
    if (!byFile.has(h.file)) byFile.set(h.file, { file: h.file, lines: [], snippets: [],
      items: itemsForFile(model, h.file).map((it) => it.id || it.title).sort((a, b) => describes.has(b) - describes.has(a)) });
    const f = byFile.get(h.file); f.lines.push(h.line); if (f.snippets.length < 2) f.snippets.push(h.snippet);
  }
  const code = [...byFile.values()];

  // the project's other docs (@other-docs): where it's also explained, which Anaxi doesn't keep up to date
  const outlines = new Map();
  const other = grep(cfg.root, otherFiles(model), needle).map((h) => {
    if (!outlines.has(h.file)) outlines.set(h.file, otherOutline(model, h.file) || []);
    const sec = outlines.get(h.file).filter((e) => e.line <= h.line).at(-1);
    return { ...h, section: sec?.depth ? sec.label : null };
  });
  return { format: 'anaxi/1', text, code: code.slice(0, MAX), design: design.slice(0, MAX), other: other.slice(0, MAX), describes: [...describes],
    more: { code: Math.max(0, code.length - MAX), design: Math.max(0, design.length - MAX), other: Math.max(0, other.length - MAX) } };
}

/** The text form; `at(file)` turns a docs-root path into one the reader can open (the CLI: relative to the cwd). */
export function whereText(w, at = (f) => f) {
  const n = w.code.reduce((s, h) => s + h.lines.length, 0);
  const nOther = (w.other?.length || 0) + (w.more.other || 0);
  const out = [`"${w.text}": ${n} in the code (${w.code.length + w.more.code} file${w.code.length + w.more.code === 1 ? '' : 's'}), ${w.design.length + w.more.design} in the design${nOther ? `, ${nOther} in other docs` : ''}`];
  if (w.code.length) {
    out.push('', 'In the code (edit here):');
    for (const h of w.code) {
      const [first, ...rest] = h.items;
      out.push(`  ${at(h.file)}:${h.lines[0]}${h.lines.length > 1 ? ` (lines ${h.lines.slice(0, 8).join(', ')}${h.lines.length > 8 ? ' …' : ''})` : ''}${h.items.length ? `  · ${w.describes.includes(first) ? `described by ${first}` : first}${rest.length ? `; also in the code: of ${rest.slice(0, 3).join(', ')}${rest.length > 3 ? ` +${rest.length - 3}` : ''}` : ''}` : '  · no item lists it in code:'}`, ...h.snippets.map((s) => `      ${s}`));
    }
    if (w.more.code) out.push(`  … ${w.more.code} more files: the text is common; search for more of it`);
  }
  if (w.design.length) {
    out.push('', 'In the design (keep it in step):');
    for (const d of w.design) out.push(`  ${d.item} · ${d.section}${d.level ? ` (${d.level})` : ''}  ${at(d.file)}:${d.line}`, `      ${d.snippet}`);
    if (w.more.design) out.push(`  … ${w.more.design} more`);
  }
  if (w.other?.length) {
    out.push('', `In other docs (${NOTE}):`);
    for (const d of w.other) out.push(`  ${at(d.file)}:${d.line}${d.section ? ` · ${d.section}` : ''}`, `      ${d.snippet}`);
    if (w.more.other) out.push(`  … ${w.more.other} more`);
  }
  if (!w.code.length && !w.design.length && !w.other?.length) out.push('Nowhere under the code roots, in the design or in the other docs.');
  return out.join('\n');
}
