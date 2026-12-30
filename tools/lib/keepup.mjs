// Keeping the design up with the code, at the two moments every agent passes through (@drift-both, @code-map): a
// commit that changes a built item's code without its design, and an agent's first edit of a code file in a session.
// Both only say it; neither blocks or writes.
import path from 'node:path';
import { itemsForFile, fileReport } from './engine.mjs';

const SHARED = 3; // a file in more built items than this is shared code: one line for it, not one per item

/** Built items whose code is staged without their design (their file or a part file): [{ id, title, doc, checked,
 *  files }], plus [{ file, ids }] for shared files. `staged` is docs-root-relative. Off with gate.design: "off". */
export function designBehind(model, staged) {
  if (model.cfg.gate?.design === 'off') return { items: [], shared: [] };
  const set = new Set(staged);
  // the page itself, or a file holding an anchored part's section; a whole-file part (a README it links to) staged with
  // the code says nothing about whether the page still holds
  const docs = (it) => [it.file, ...(it.parts || []).filter((p) => p.anchor).map((p) => p.file)];
  const byItem = new Map(), shared = [];
  for (const f of staged.filter((x) => !/\.(md|markdown)$/i.test(x))) {
    const built = itemsForFile(model, f).filter((it) => it.built === 'yes' && it.lifecycle === 'current');
    const behind = built.filter((it) => !docs(it).some((d) => set.has(d)));
    if (!behind.length) continue;
    if (built.length > SHARED) { shared.push({ file: f, ids: behind.map((it) => it.id || it.title) }); continue; }
    for (const it of behind) {
      if (!byItem.has(it.key)) byItem.set(it.key, { id: it.id || it.title, title: it.title, doc: it.file, checked: it.builtChecked || null, files: [] });
      byItem.get(it.key).files.push(f);
    }
  }
  return { items: [...byItem.values()], shared };
}

/** The commit's lines: one per item, one per shared file. */
export function behindText(b) {
  const out = b.items.map((x) => `anaxi: ${x.files[0]}${x.files.length > 1 ? ` (+${x.files.length - 1})` : ''} changes ${x.id} (built${x.checked ? `, checked ${x.checked}` : ''}) without its design: if the design still holds, add "Anaxi: no-design-impact ${x.id}" to the commit message; else update ${x.doc}`);
  for (const s of b.shared) out.push(`anaxi: ${s.file} is shared code of ${s.ids.slice(0, 3).join(', ')}${s.ids.length > 3 ? ` +${s.ids.length - 3}` : ''}: if this changes what one of them does, update that item's design`);
  return out;
}

/** What an agent hears the first time it edits a code file (the text Claude Code's after-edit hook gives). */
export function codeMapNote(model, rel, cwd, abs) {
  const items = fileReport(model, rel, cwd);
  if (!items.length) return null;
  return [`Anaxi: ${path.relative(cwd, abs)} is part of the design of ${items.map((x) => x.id).join(', ')}.`,
    ...items.map((x) => `- ${x.id} (${x.title}): ${x.shown || 'nothing'} of ${x.target || '—'}${x.built ? `, built ${x.built}` : ''}${x.drift ? ', its design changed after the code' : ''}${x.ready ? '' : x.plans ? ', not ready: it plans changes here, so keep this edit to what the built items need' : ', not ready to build'}; design: ${x.doc}${x.contract.length ? `, contract: ${x.contract.join(', ')}` : ''}`),
    'If this edit changes what one of them does, read it (anaxi_context) and check the change against it; update the design in the same change, or say why not.'].join('\n');
}
