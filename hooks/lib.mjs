// Shared by the plugin hooks. Hooks never fail a session or an edit: any problem means "say nothing".
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function input() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  try { return JSON.parse(raw || '{}'); } catch { return {}; }
}

/** The project's anaxi.json settings, or null when the folder isn't an Anaxi project. */
export async function project(start) {
  const { findRoot, loadConfig } = await import(path.join(PLUGIN_ROOT, 'tools/lib/config.mjs'));
  if (!findRoot(start).file) return null;
  return loadConfig(start);
}

export const quiet = (fn) => fn().catch(() => {}).finally(() => process.exit(0));
