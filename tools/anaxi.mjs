#!/usr/bin/env node
// anaxi: the one command (@core). A dispatcher, not a second engine: watch, mcp and init run their own scripts, and
// every other command goes to anaxi-check unchanged (tools/SPEC.md). `anaxi-check` stays an alias until 2027-12.
//
//   anaxi <command> [args]     the anaxi-check commands: status, nudges, gate, plan, round, upkeep, doctor, …
//   anaxi watch [args]         the reader (anaxi-watch)
//   anaxi mcp [args]           the MCP server (anaxi-mcp)
//   anaxi init [args] [--agent codex|opencode|claude]   set up a project (anaxi-init.sh), and an agent's files
//   anaxi guard edit|bash|brief [--agent A]          an agent's hook: its event on stdin, its answer on stdout
//   anaxi --version | --home | help
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { VERSION, HOME } from './lib/version.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [cmd, ...rest] = process.argv.slice(2);
const SCRIPTS = { watch: 'anaxi-watch.mjs', mcp: 'anaxi-mcp.mjs', overseer: 'anaxi-overseer.mjs' };

if (cmd === '--version' || cmd === '-v' || cmd === 'version') console.log(VERSION);
else if (cmd === '--home') console.log(HOME); // where the method is: for a skill copied into a project (@adapters)
else if (cmd === 'guard') {
  const { runGuard } = await import('./lib/guard.mjs');
  const a = rest.indexOf('--agent');
  await runGuard(rest[0], a >= 0 ? rest[a + 1] : 'claude');
} else if (cmd === 'init') {
  // --agent (repeatable, or a comma list) is ours; the rest goes to anaxi-init.sh
  const agents = [], args = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--agent') agents.push(...String(rest[++i] || '').split(',').filter(Boolean));
    else args.push(rest[i]);
  }
  const r = spawnSync('bash', [path.join(HERE, 'anaxi-init.sh'), ...args], { stdio: 'inherit', env: { ...process.env, ANAXI_CMD: process.env.ANAXI_CMD || 'anaxi' } });
  process.exitCode = r.status ?? 1;
  if (!r.status && agents.length) {
    const { initAgents } = await import('./lib/agents.mjs');
    const target = args.find((x, i) => !x.startsWith('-') && !['--profile', '--stage', '--docs'].includes(args[i - 1])) || '.';
    process.exitCode = initAgents(path.resolve(target), agents, { log: (l) => console.log(`  ${l}`) });
  }
} else if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
  console.log(`anaxi ${VERSION}: depth-aware design docs\n\n` +
    'Usage: anaxi <command> [--dir DIR] [args]\n' +
    '  tour      new here? the project in reading order: its parts, how they connect, the code, what not to trust yet\n' +
    '  status    every item: depth, target, built, open questions, uses\n' +
    '  outline @id · context @id [--at D1] [--uses outline]   an item\'s sections, one line each · the item and what it uses\n' +
    '  where "TEXT"   which code file holds a message or name, its items, and the design that quotes it\n' +
    '  why @id        why it\'s like this: its why, each decision with who, when and their words, its decision log\n' +
    '  cost           what each change touched: design, other docs, code; and how often code changes kept the design in step\n' +
    '  upgrade        after updating Anaxi: what each release since the project\'s version asks of it; --done records it\n' +
    '  plan --open    what\'s left in the build plans, task by task, with file:line\n' +
    '  uses @id · file PATH · coverage · decisions [--who]   what depends on it · what a file belongs to · code no item covers · who decided what\n' +
    '  nudges, gate, plan, round, heard, upkeep, doctor, index, check, …   the rest (tools/SPEC.md has every command)\n' +
    '  overseer --dry [--replay N]   experimental: what keeping the design up after each commit would do and cost (no model)\n' +
    '  watch     the reader in a browser\n  mcp       the MCP server, for agents\n  init      set up a project; --agent codex|opencode|claude adds that agent\'s files\n' +
    '  guard     edit|bash|brief [--agent claude|codex|opencode]: an agent\'s hook (event on stdin)\n' +
    '  --version, --home\n\n' +
    '`anaxi-check <command>` is the same checker, kept as an alias until 2027-12.');
} else {
  process.argv = [process.argv[0], path.join(HERE, SCRIPTS[cmd] || 'anaxi-check.mjs'), ...(SCRIPTS[cmd] ? rest : [cmd, ...rest])];
  await import(pathToFileURL(process.argv[1]).href);
}
