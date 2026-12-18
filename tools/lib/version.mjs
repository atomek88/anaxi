// Which Anaxi this is, and whether it meets a project's pin (@version-pin).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** The version of a copy of Anaxi (its folder), from .claude-plugin/plugin.json, else package.json (@core); null if neither. */
export function versionAt(home) {
  for (const f of [['.claude-plugin', 'plugin.json'], ['package.json']]) {
    try { const v = JSON.parse(fs.readFileSync(path.join(home, ...f), 'utf8')).version; if (v) return v; } catch {}
  }
  return null;
}

/** This copy's folder and version. A vendored copy carries .claude-plugin too. */
export const HOME = path.resolve(HERE, '..', '..');
export const VERSION = versionAt(HOME) || '0.0.0';

const parts = (v) => v.split('.').map(Number);
const cmp = (a, b) => { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; };

/** Does `version` meet `range` (`>=X.Y[.Z]` or an exact `X.Y.Z`)? null when the range can't be read. */
export function satisfies(version, range) {
  const m = String(range).trim().match(/^(>=)?\s*(\d+\.\d+(?:\.\d+)?)$/);
  if (!m) return null;
  if (m[1]) return cmp(version, m[2]) >= 0;
  return m[2].split('.').length === 3 && cmp(version, m[2]) === 0;
}

/** The X.Y a `>=X.Y[.Z]` pin brings the project up to (@upgrade); null for an exact pin or none. */
export const pinned = (range) => String(range ?? '').trim().match(/^>=\s*(\d+\.\d+)/)?.[1] || null;

/** The pin a new project gets: >= this major.minor. */
export const pinFor = (v = VERSION) => `>=${v.split('.').slice(0, 2).join('.')}`;
