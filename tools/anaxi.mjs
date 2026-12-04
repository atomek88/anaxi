#!/usr/bin/env node
// anaxi: the one command (@core). A dispatcher, not a second engine: watch, mcp and init run their own scripts, and
// every other command goes to anaxi-check unchanged (tools/SPEC.md). `anaxi-check` stays an alias until 2027-12.
//
//   anaxi <command> [args]     the anaxi-check commands: status, nudges, gate, plan, round, upkeep, doctor, …
//   anaxi watch [args]         the reader (anaxi-watch)
//   anaxi mcp [args]           the MCP server (anaxi-mcp)
//   anaxi init [args]          set up a project (anaxi-init.sh)
//   anaxi --version | --home | help
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { VERSION, HOME } from './lib/version.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [cmd, ...rest] = process.argv.slice(2);
const SCRIPTS = { watch: 'anaxi-watch.mjs', mcp: 'anaxi-mcp.mjs' };

if (cmd === '--version' || cmd === '-v' || cmd === 'version') console.log(VERSION);
else if (cmd === '--home') console.log(HOME); // where the method is: for a skill copied into a project (@adapters)
else if (cmd === 'init') {
  const r = spawnSync('bash', [path.join(HERE, 'anaxi-init.sh'), ...rest], { stdio: 'inherit' });
  process.exitCode = r.status ?? 1;
} else if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
  console.log(`anaxi ${VERSION}: depth-aware design docs\n\n` +
    'Usage: anaxi <command> [--dir DIR] [args]\n' +
    '  status, nudges, gate, context, outline, plan, round, heard, upkeep, coverage, doctor, index, check, …\n' +
    '      the checker (tools/SPEC.md has every command)\n' +
    '  watch     the reader in a browser\n  mcp       the MCP server, for agents\n  init      set up a project\n' +
    '  --version, --home\n\n' +
    '`anaxi-check <command>` is the same checker, kept as an alias until 2027-12.');
} else {
  process.argv = [process.argv[0], path.join(HERE, SCRIPTS[cmd] || 'anaxi-check.mjs'), ...(SCRIPTS[cmd] ? rest : [cmd, ...rest])];
  await import(pathToFileURL(process.argv[1]).href);
}
