// `anaxi init --agent codex|opencode|claude` (@adapters): an agent's project files, committed with the project. Writes
// only what isn't there, and merges into an existing JSON or TOML file without changing its other keys, so a second
// run changes nothing. And what `doctor` says per agent.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HOME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ADAPTERS = path.join(HOME, 'adapters');
const MARK = 'anaxi guard';
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const json = (f) => { const t = read(f); if (t == null) return null; try { return JSON.parse(t); } catch { return undefined; } };
const write = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
const pretty = (o) => `${JSON.stringify(o, null, 2)}\n`;

/** Hook groups merged into an agent's hooks file: an event that already runs `anaxi guard` is left alone. */
function mergeHooks(file, ours, log, rel) {
  const was = json(file);
  if (was === undefined) return log(`skipped  ${rel} (not plain JSON: add the hooks from ${path.join(ADAPTERS, 'codex', 'hooks.json')} by hand)`);
  const next = was ? structuredClone(was) : { description: ours.description };
  next.hooks ||= {};
  let added = 0;
  for (const [event, groups] of Object.entries(ours.hooks)) {
    const have = next.hooks[event] || [];
    for (const g of groups) {
      const cmd = g.hooks[0].command;
      if (have.some((h) => (h.hooks || []).some((x) => String(x.command || '').includes(cmd)))) continue;
      have.push(g); added++;
    }
    next.hooks[event] = have;
  }
  if (!added) return log(`kept     ${rel}`);
  write(file, pretty(next));
  log(`${was ? 'updated ' : 'created '} ${rel}`);
}

/** A file copied from the adapters, or updated when it's ours and older. */
function put(file, from, log, rel) {
  const want = read(from), have = read(file);
  if (have === want) return log(`kept     ${rel}`);
  if (have != null && !have.includes('anaxi init --agent')) return log(`kept     ${rel} (yours; Anaxi's is ${path.relative(process.cwd(), from)})`);
  write(file, want);
  log(`${have == null ? 'created ' : 'updated '} ${rel}`);
}

/** The skill where Codex and OpenCode look (.agents/skills/anaxi): a link to a vendored copy, else a copy. */
function skill(root, log) {
  const dest = path.join(root, '.agents', 'skills', 'anaxi');
  if (fs.existsSync(dest) || fs.lstatSync(dest, { throwIfNoEntry: false })) return log('kept     .agents/skills/anaxi');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (fs.existsSync(path.join(root, 'tools', 'anaxi', 'skills', 'anaxi'))) {
    fs.symlinkSync('../../tools/anaxi/skills/anaxi', dest);
    return log('linked   .agents/skills/anaxi → tools/anaxi/skills/anaxi');
  }
  fs.cpSync(path.join(HOME, 'skills', 'anaxi'), dest, { recursive: true });
  log('copied   .agents/skills/anaxi (the skill finds the method with `anaxi --home`)');
}

/** The AGENTS.md section, between markers, added once. */
function agentsMd(root, log) {
  const file = path.join(root, 'AGENTS.md'), have = read(file), ours = read(path.join(ADAPTERS, 'AGENTS.md'));
  if (have && have.includes('<!-- >>> anaxi')) return log('kept     AGENTS.md (the Anaxi section)');
  write(file, have ? `${have.replace(/\n*$/, '\n\n')}${ours}` : ours);
  log(`${have ? 'added    the Anaxi section to' : 'created '} AGENTS.md`);
}

function codex(root, log) {
  mergeHooks(path.join(root, '.codex', 'hooks.json'), json(path.join(ADAPTERS, 'codex', 'hooks.json')), log, '.codex/hooks.json');
  const toml = path.join(root, '.codex', 'config.toml'), have = read(toml);
  if (have && /^\[mcp_servers\.anaxi\]/m.test(have)) log('kept     .codex/config.toml');
  else {
    write(toml, `${have ? have.replace(/\n*$/, '\n\n') : ''}[mcp_servers.anaxi]\ncommand = "anaxi"\nargs = ["mcp"]\n`);
    log(`${have ? 'updated ' : 'created '} .codex/config.toml (the MCP server)`);
  }
  skill(root, log);
  agentsMd(root, log);
  log('note     Codex loads project hooks once the project is trusted and the hooks are reviewed (/hooks in Codex)');
}

function opencode(root, log) {
  put(path.join(root, '.opencode', 'plugins', 'anaxi.js'), path.join(ADAPTERS, 'opencode', 'anaxi.js'), log, '.opencode/plugins/anaxi.js');
  const jsonc = path.join(root, 'opencode.jsonc'), plain = path.join(root, 'opencode.json');
  const file = fs.existsSync(jsonc) ? jsonc : plain, rel = path.basename(file), was = json(file);
  const server = { type: 'local', command: ['anaxi', 'mcp'] };
  if (was === undefined) log(`skipped  ${rel} (has comments: add "mcp": { "servers": { "anaxi": ${JSON.stringify(server)} } } by hand)`);
  else if (was?.mcp?.servers?.anaxi) log(`kept     ${rel}`);
  else {
    const next = was ? structuredClone(was) : { $schema: 'https://opencode.ai/config.json' };
    next.mcp ||= {}; next.mcp.servers ||= {}; next.mcp.servers.anaxi = server;
    write(file, pretty(next));
    log(`${was ? 'updated ' : 'created '} ${rel} (the MCP server)`);
  }
  skill(root, log);
  agentsMd(root, log);
}

/** Is the Claude Code plugin installed on this machine? Then it has the hooks, the skill and the MCP server. */
export function claudePlugin() {
  if (HOME.includes(`${path.sep}.claude${path.sep}`)) return true;
  const t = read(path.join(os.homedir(), '.claude', 'plugins', 'installed_plugins.json'));
  return !!t && /"anaxi@/.test(t);
}

function claude(root, log) {
  if (claudePlugin()) return log('kept     nothing to add for Claude Code: the plugin has the hooks, the skill and the MCP server');
  mergeHooks(path.join(root, '.claude', 'settings.json'), {
    hooks: {
      SessionStart: [{ hooks: [{ type: 'command', command: 'anaxi guard brief --agent claude', timeout: 10 }] }],
      PreToolUse: [
        { matcher: 'Write|Edit|MultiEdit|NotebookEdit', hooks: [{ type: 'command', command: 'anaxi guard edit --agent claude', timeout: 10 }] },
        { matcher: 'Bash', hooks: [{ type: 'command', command: 'anaxi guard bash --agent claude', timeout: 10 }] },
      ],
    },
  }, log, '.claude/settings.json');
  const mcp = path.join(root, '.mcp.json'), was = json(mcp);
  if (was === undefined) log('skipped  .mcp.json (not plain JSON)');
  else if (was?.mcpServers?.anaxi) log('kept     .mcp.json');
  else {
    const next = was ? structuredClone(was) : {};
    next.mcpServers ||= {}; next.mcpServers.anaxi = { command: 'anaxi', args: ['mcp'] };
    write(mcp, pretty(next));
    log(`${was ? 'updated ' : 'created '} .mcp.json (the MCP server)`);
  }
}

const INIT = { codex, opencode, claude };

/** Returns an exit code: 0, or 2 for an agent Anaxi doesn't know. */
export function initAgents(root, agents, { log = console.log } = {}) {
  const bad = agents.filter((a) => !INIT[a]);
  if (bad.length) { console.error(`anaxi init: unknown agent ${bad.join(', ')} (codex, opencode, claude)`); return 2; }
  for (const a of [...new Set(agents)]) { log(`${a}:`); INIT[a](root, (l) => log(`  ${l}`)); }
  if (agents.some((a) => a !== 'claude') && !onPath()) log('note     the hooks run `anaxi`, which isn\'t on the PATH here: npm i -g anaxi');
  return 0;
}

export const onPath = () => { try { execFileSync('anaxi', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } };

/** doctor: one line per agent set up in the repo. Never a warning claimed that isn't there. */
export function agentChecks(root) {
  const out = [], has = (f) => (read(path.join(root, f)) || '').includes(MARK);
  if (fs.existsSync(path.join(root, '.codex'))) {
    const ok = has('.codex/hooks.json');
    out.push({ check: 'codex', level: ok ? 'ok' : 'warn', text: ok ? 'warns before edits (.codex/hooks.json, once the project is trusted and the hooks reviewed in /hooks)' : 'at commit only (no Anaxi hooks in .codex/hooks.json)', fix: ok ? null : 'anaxi init --agent codex' });
  }
  if (fs.existsSync(path.join(root, '.opencode')) || fs.existsSync(path.join(root, 'opencode.json')) || fs.existsSync(path.join(root, 'opencode.jsonc'))) {
    const ok = has('.opencode/plugins/anaxi.js') || has('.opencode/plugin/anaxi.js');
    out.push({ check: 'opencode', level: ok ? 'ok' : 'warn', text: ok ? 'warns before edits (.opencode/plugins/anaxi.js)' : 'at commit only (plugin not loaded)', fix: ok ? null : 'anaxi init --agent opencode' });
  }
  if (out.length && !onPath()) out.push({ check: 'agents', level: 'warn', text: 'their hooks run `anaxi`, which isn\'t on the PATH', fix: 'npm i -g anaxi' });
  return out;
}
