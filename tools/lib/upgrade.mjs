// Upgrading a project to a newer Anaxi (@upgrade): the changelog's For your project lists for every release since the
// project's pin, each old mark checked against the project, then the setup doctor finds. --done writes the new pin.
import fs from 'node:fs';
import path from 'node:path';
import { HOME, VERSION, pinFor, pinned } from './version.mjs';
import { doctor } from './doctor.mjs';

const minor = (v) => v.split('.').slice(0, 2).map(Number);
const newer = (a, b) => { const [x, y] = minor(a), [p, q] = minor(b); return x - p || y - q; };

/** [{ version, lines: [{ kind, text, code }] }], newest first, from CHANGELOG.md's `## X.Y · date` sections. */
export function releases(text) {
  const out = [];
  let rel = null, inList = false;
  for (const l of text.split('\n')) {
    const h = l.match(/^## (\d+\.\d+(?:\.\d+)?)\b/);
    if (h) { rel = { version: h[1], lines: [] }; out.push(rel); inList = false; continue; }
    if (/^## /.test(l)) { rel = null; continue; }
    if (/^### /.test(l)) { inList = !!rel && /^### for your project/i.test(l); continue; }
    if (!inList) continue;
    const m = l.match(/^- (do|old|optional):\s*(.+)$/i);
    if (m) rel.lines.push({ kind: m[1].toLowerCase(), text: m[2].trim(), code: m[2].match(/\((N\d\d)\)\s*$/)?.[1] || null });
    else if (/^\s+\S/.test(l) && rel.lines.length) rel.lines.at(-1).text += ` ${l.trim()}`; // a wrapped line
  }
  return out;
}

/** { from, to, releases (oldest first, each line with found: [{ item, file, line }]), setup, pending } */
export function upgrade(model, { from = null, changelog = path.join(HOME, 'CHANGELOG.md') } = {}) {
  const pin = pinned(model.cfg.anaxi);
  const start = from || pin;
  let text = ''; try { text = fs.readFileSync(changelog, 'utf8'); } catch {}
  const all = releases(text).filter((r) => newer(r.version, VERSION) <= 0);
  const picked = (start ? all.filter((r) => newer(r.version, start) > 0) : all.slice(0, 1)).reverse();
  const at = (n) => ({ item: n.item, file: n.file, line: n.line });
  for (const r of picked) for (const l of r.lines) l.found = l.code ? model.nudges.filter((n) => n.code === l.code).map(at) : [];
  const setup = doctor(model.cfg, model).filter((d) => d.level !== 'ok' && d.check !== 'pin');
  const pending = picked.flatMap((r) => r.lines.filter((l) => l.found.length).map((l) => ({ code: l.code, found: l.found })));
  return { format: 'anaxi/1', from: start, pinned: !!pin, to: VERSION, releases: picked, setup, pending };
}

const setupLine = (d) => `  ${d.level === 'fail' ? '✗' : '!'} ${d.check}: ${d.text}${d.fix ? ` → ${d.fix}` : ''}`;

/** The text form: the tasks, release by release, then the setup. */
export function upgradeText(u) {
  const out = [];
  if (!u.from) out.push(`This project's anaxi.json has no "anaxi" pin, so the version it was set up with isn't known: below is ${u.releases[0]?.version || 'the latest release'} only. Pass --from X.Y for the version it was set up with.`, '');
  else if (!u.releases.some((r) => r.lines.length)) {
    const up = `Up to date: ${u.pinned ? `pinned to >=${u.from}` : `from ${u.from}`}, this is ${u.to}. Nothing for the project since.`;
    return u.setup.length ? [up, '', 'The setup (doctor):', ...u.setup.map(setupLine)].join('\n') : up;
  } else out.push(`Upgrading from ${u.from} to ${u.to}: what each release asks of the project, oldest first.`, '');
  for (const r of u.releases) {
    out.push(`## ${r.version}`);
    if (!r.lines.length) { out.push('  nothing for projects', ''); continue; }
    for (const l of r.lines) {
      out.push(`- ${l.kind}: ${l.text}`);
      if (l.code) out.push(l.found.length ? `  found: ${l.found.slice(0, 8).map((f) => `${f.item || 'the project'} (${f.file}${f.line ? `:${f.line}` : ''})`).join(', ')}${l.found.length > 8 ? ` +${l.found.length - 8}` : ''}` : '  ✓ none here');
    }
    out.push('');
  }
  if (u.setup.length) out.push('The setup (doctor):', ...u.setup.map(setupLine), '');
  out.push(`When done: anaxi upgrade --done (writes "anaxi": "${pinFor()}" to anaxi.json).`);
  return out.join('\n');
}

/** Write the running version's pin; returns { before, after, still }. Only the "anaxi" key changes. */
export function upgradeDone(model, u) {
  const file = model.cfg.file;
  if (!file) throw Object.assign(new Error('no anaxi.json here: anaxi init first'), { code: 2 });
  const raw = fs.readFileSync(file, 'utf8'), after = pinFor(), before = model.cfg.anaxi ?? null;
  const key = /("anaxi"\s*:\s*)"[^"]*"/;
  const next = key.test(raw) ? raw.replace(key, `$1"${after}"`) : `${JSON.stringify({ anaxi: after, ...JSON.parse(raw) }, null, 2)}\n`;
  if (next !== raw) fs.writeFileSync(file, next);
  return { before, after, still: u.pending };
}
