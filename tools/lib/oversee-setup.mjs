// Turning the overseer on, and keeping it from failing quietly (@overseer): the post-commit hook, the debounce, the
// watcher and its login service, `--setup`, and doctor's checks. None of it runs a model except `--test`.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { settings, stateDir, readLog, runsToday } from './overseer.mjs';
import { waiting } from './review.mjs';
import { cost } from './cost.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), SCRIPT = path.join(HERE, '..', 'anaxi-overseer.mjs');
const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const tryGit = (cwd, args) => { try { return git(cwd, args); } catch { return null; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const on = (bin) => spawnSync('sh', ['-c', `command -v ${bin}`], { encoding: 'utf8' }).status === 0;

// ------------------------------------------------------------------ the hook, the debounce, the watcher

export const HOOK_START = '# >>> anaxi overseer', HOOK_END = '# <<< anaxi overseer';
const stampFile = (cfg) => path.join(stateDir(cfg).dir, 'stamp');

/** What the post-commit hook calls: { started, why }. Never prints, never runs a model in the commit. */
export function kick(cfg) {
  const s = settings(cfg);
  if (!s.enabled) return { started: false, why: 'not enabled' };
  if (process.env.ANAXI_OVERSEER) return { started: false, why: 'the overseer\'s own commit' };
  const branch = tryGit(cfg.root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (branch !== s.follow) return { started: false, why: `on ${branch}, it follows ${s.follow}` };
  const st = stateDir(cfg); fs.mkdirSync(st.dir, { recursive: true });
  fs.writeFileSync(stampFile(cfg), String(Date.now()));
  try {
    const l = JSON.parse(fs.readFileSync(path.join(st.dir, 'lock'), 'utf8'));
    if (Date.now() - l.start < 30 * 60 * 1000) { process.kill(l.pid, 0); return { started: false, why: 'a pass is waiting or running: it sees the new commit' }; }
  } catch {}
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_') && k !== 'ANAXI_OVERSEER')); // not the hook's git state
  const p = spawn(process.execPath, [SCRIPT, '--once', '--wait', '--dir', cfg.root], { detached: true, stdio: 'ignore', env });
  p.unref();
  return { started: true };
}

/** Wait until no commit has come for the debounce (a newer stamp restarts it). Holds the lock while it waits. */
export async function debounce(cfg, lock) {
  const s = settings(cfg);
  if (!lock(cfg)) return false;
  for (;;) {
    let t = 0; try { t = +fs.readFileSync(stampFile(cfg), 'utf8'); } catch {}
    const left = t + s.debounce - Date.now();
    if (left <= 0) return true;
    await sleep(Math.min(left, 60 * 1000));
  }
}

/** The watcher: a pass after the followed branch moves and the debounce passes. Runs until stopped. */
export async function watch(cfg, pass, { every = 30 * 1000 } = {}) {
  const s = settings(cfg);
  let last = tryGit(cfg.root, ['rev-parse', s.follow]);
  for (;;) {
    await sleep(every);
    const now = tryGit(cfg.root, ['rev-parse', s.follow]);
    if (!now || now === last) continue;
    last = now; fs.mkdirSync(stateDir(cfg).dir, { recursive: true }); fs.writeFileSync(stampFile(cfg), String(Date.now()));
    for (;;) { let t = 0; try { t = +fs.readFileSync(stampFile(cfg), 'utf8'); } catch {} if (Date.now() - t >= s.debounce) break; await sleep(Math.min(s.debounce, every)); const n = tryGit(cfg.root, ['rev-parse', s.follow]); if (n !== last) { last = n; fs.writeFileSync(stampFile(cfg), String(Date.now())); } }
    pass();
  }
}

/** The hooks folder git uses here (core.hooksPath, or .git/hooks). */
function hooksDir(top) {
  const hp = tryGit(top, ['config', 'core.hooksPath']);
  return hp ? path.resolve(top, hp) : path.resolve(top, git(top, ['rev-parse', '--git-path', 'hooks']));
}

/** Write Anaxi's overseer block into the post-commit hook: right after the shebang, in a subshell, so an `exit` in
 *  the project's own lines can't skip it and its own `exit`s can't skip the project's lines. A block already there
 *  (anywhere, even after an `exit 0`, where older versions put it) is moved. */
export function installHook(cfg) {
  const top = git(cfg.root, ['rev-parse', '--show-toplevel']), dir = hooksDir(top), file = path.join(dir, 'post-commit');
  const body = fs.readFileSync(path.join(HERE, '..', 'hooks', 'post-commit'), 'utf8').split('\n').filter((l) => !l.startsWith('#!')).join('\n').trim();
  const block = `${HOOK_START} (written by anaxi overseer --setup; it starts a pass in the background and never stops the rest)\n(\n${body}\n) || true\n${HOOK_END}`;
  fs.mkdirSync(dir, { recursive: true });
  const had = fs.existsSync(file);
  let text = had ? fs.readFileSync(file, 'utf8') : '#!/bin/sh\n';
  const moved = text.includes(HOOK_START);
  text = text.replace(new RegExp(`\\n?${HOOK_START}[\\s\\S]*?${HOOK_END}\\n?`), '\n');
  const lines = text.split('\n'), at = lines[0].startsWith('#!') ? 1 : 0;
  if (!at) lines.unshift('#!/bin/sh');
  lines.splice(at || 1, 0, block);
  fs.writeFileSync(file, `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`); fs.chmodSync(file, 0o755);
  return { file: path.relative(top, file), what: moved ? 'updated' : had ? 'added to' : 'created' };
}

/** 'ok', 'unreachable' (after a line that exits the hook first: re-run --setup) or null when it isn't installed. */
export function hookState(cfg) {
  const top = tryGit(cfg.root, ['rev-parse', '--show-toplevel']); if (!top) return null;
  const f = path.join(hooksDir(top), 'post-commit');
  if (!fs.existsSync(f)) return null;
  const lines = fs.readFileSync(f, 'utf8').split('\n'), start = lines.findIndex((l) => l.startsWith(HOOK_START));
  if (start < 0) return null;
  return lines.slice(0, start).some((l) => /^\s*exit\b/.test(l)) ? 'unreachable' : 'ok';
}
export function hookInstalled(cfg) { return hookState(cfg) === 'ok'; }

// ------------------------------------------------------------------ the login service (the watcher, always on)

const label = (cfg) => `dev.anaxi.overseer.${Buffer.from(path.resolve(cfg.root)).toString('base64url').slice(-16)}`;
export function serviceFile(cfg) {
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'LaunchAgents', `${label(cfg)}.plist`);
  if (process.platform === 'linux') return path.join(os.homedir(), '.config', 'systemd', 'user', `${label(cfg)}.service`);
  return null;
}

export function install(cfg) {
  const f = serviceFile(cfg); if (!f) return { ok: false, why: `no login service on ${process.platform}: run anaxi overseer in a terminal, or use the post-commit hook` };
  const log = stateDir(cfg).log.replace(/\.log$/, '.service.log');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  if (process.platform === 'darwin') {
    fs.writeFileSync(f, `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>\n<key>Label</key><string>${label(cfg)}</string>\n<key>ProgramArguments</key><array><string>${process.execPath}</string><string>${SCRIPT}</string><string>--dir</string><string>${path.resolve(cfg.root)}</string></array>\n<key>EnvironmentVariables</key><dict><key>PATH</key><string>${process.env.PATH}</string></dict>\n<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>\n<key>StandardErrorPath</key><string>${log}</string>\n</dict></plist>\n`);
    spawnSync('launchctl', ['load', '-w', f]);
  } else {
    fs.writeFileSync(f, `[Unit]\nDescription=anaxi overseer for ${cfg.root}\n\n[Service]\nExecStart=${process.execPath} ${SCRIPT} --dir ${path.resolve(cfg.root)}\nEnvironment=PATH=${process.env.PATH}\nRestart=always\n\n[Install]\nWantedBy=default.target\n`);
    spawnSync('systemctl', ['--user', 'enable', '--now', path.basename(f)]);
  }
  return { ok: true, file: f };
}

export function uninstall(cfg) {
  const f = serviceFile(cfg); if (!f || !fs.existsSync(f)) return { ok: false, why: 'no service installed' };
  if (process.platform === 'darwin') spawnSync('launchctl', ['unload', '-w', f]); else spawnSync('systemctl', ['--user', 'disable', '--now', path.basename(f)]);
  fs.rmSync(f); return { ok: true, file: f };
}

// ------------------------------------------------------------------ setup

export const CLIS = {
  claude: { agent: 'claude -p --model sonnet --permission-mode acceptEdits', triage: 'claude -p --model haiku', login: null, logout: 'claude, then /login' },
  codex: { agent: 'codex exec --full-auto', triage: 'codex exec', login: ['codex', 'login', 'status'], logout: 'codex login' },
  opencode: { agent: 'opencode run', triage: 'opencode run', login: null, logout: 'opencode auth login' },
};

/** Whether the CLI is logged in: true, false, or null when it can't say. */
export function loggedIn(bin) {
  const c = CLIS[bin]; if (!c?.login) return null;
  return spawnSync(c.login[0], c.login.slice(1), { encoding: 'utf8', timeout: 15000 }).status === 0;
}

const WORKFLOW = (follow) => `# The Anaxi overseer (experimental): after each push to ${follow}, one pass, its changes in a pull request.
# Needs the model CLI's key as a secret (ANTHROPIC_API_KEY for claude), and the default GITHUB_TOKEN.
name: anaxi overseer
on:
  push:
    branches: [${follow}]
permissions:
  contents: write
  pull-requests: write
concurrency: anaxi-overseer
jobs:
  pass:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - run: git fetch origin '+refs/anaxi/*:refs/anaxi/*' 'anaxi/upkeep:anaxi/upkeep' || true
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm i -g anaxi @anthropic-ai/claude-code
      - run: anaxi overseer --once --pr
        env:
          ANTHROPIC_API_KEY: \${{ secrets.ANTHROPIC_API_KEY }}
          GH_TOKEN: \${{ github.token }}
`;

/**
 * --setup: [{ what, text }] lines, and the settings written. Flags only (any shell, CI, an agent): agent, triage,
 * follow, ci ('github'), hook (false: --no-hook), test (spend one tiny run per command).
 */
export function setup(cfg, { agent, triage, follow, ci, hook = true, test = false, edit, apply } = {}) {
  const out = [], say = (what, text) => out.push({ what, text });
  const found = Object.keys(CLIS).filter(on);
  say(found.length ? 'found' : 'missing', found.length ? `model CLIs: ${found.map((b) => { const l = loggedIn(b); return `${b}${l === true ? ' (logged in)' : l === false ? ' (logged out)' : ''}`; }).join(', ')}` : 'no model CLI on PATH (claude, codex or opencode): --agent "…" names another');
  const pickBin = agent ? null : found.find((b) => loggedIn(b) !== false) || found[0];
  const a = agent || (pickBin && CLIS[pickBin].agent) || null, tr = triage || (agent ? null : pickBin && CLIS[pickBin].triage) || null;
  if (!cfg.file) { say('missing', 'no anaxi.json: anaxi init first'); return { lines: out, ok: false }; }
  const json = JSON.parse(fs.readFileSync(cfg.file, 'utf8'));
  const prev = json.overseer || {};
  json.overseer = { ...prev, enabled: true, ...(a ? { agent: a } : {}), ...(tr ? { triage: tr } : {}), ...(follow ? { follow } : {}), ...(edit ? { edit } : {}), ...(apply ? { apply } : {}) };
  fs.writeFileSync(cfg.file, `${JSON.stringify(json, null, 2)}\n`);
  say(prev.enabled ? 'updated' : 'enabled', `overseer in ${path.basename(cfg.file)}: ${a ? `agent "${a}"` : 'no agent command yet (--agent "…")'}${tr && tr !== a ? `, triage "${tr}"` : ''}`);
  say('note', `it edits ${json.overseer.edit === 'all' ? 'items and the project\'s own docs they point at (edit: "all")' : 'only the items\' own pages; the project\'s own docs they point at are read, never edited ("edit": "all" allows it)'}; every change, holds included, waits for anaxi overseer review${json.overseer.apply === 'auto' ? ' (apply: "auto": holds land by themselves)' : ''}, and lands through your hooks`);
  if (a && !CLIS[a.split(/\s+/)[0]]) say('note', `"${a.split(/\s+/)[0]}" isn't a CLI Anaxi knows: it must read the prompt on stdin and edit files in the folder it runs in`);
  if (hook) { const h = installHook({ ...cfg }); say(h.what, `${h.file} (the overseer's block: starts a pass after a commit on ${settings({ ...cfg, overseer: json.overseer }).follow}, prints nothing)`); }
  else say('skipped', 'the post-commit hook (--no-hook): run anaxi overseer, or --install, or CI');
  if (ci === 'github') {
    const top = git(cfg.root, ['rev-parse', '--show-toplevel']), wf = path.join(top, '.github', 'workflows', 'anaxi-overseer.yml');
    if (fs.existsSync(wf)) say('kept', path.relative(top, wf));
    else { fs.mkdirSync(path.dirname(wf), { recursive: true }); fs.writeFileSync(wf, WORKFLOW(settings({ ...cfg, overseer: json.overseer }).follow)); say('created', `${path.relative(top, wf)}: add the secret ANTHROPIC_API_KEY (Settings → Secrets → Actions); Anaxi never writes a key`); }
  } else if (ci) say('note', `--ci ${ci}: only github is known`);
  if (test) for (const [tier, cmd] of [['agent', a], ['triage', tr && tr !== a ? tr : null]].filter(([, c]) => c)) {
    const r = spawnSync('sh', ['-c', cmd], { input: 'Reply with the single word ok. Change no files.', encoding: 'utf8', timeout: 120000, cwd: os.tmpdir() });
    say(r.status === 0 ? 'tested' : 'failed', `${tier}: ${cmd}${r.status === 0 ? '' : ` → ${(r.stderr || r.error?.message || `exit ${r.status}`).trim().split('\n')[0]}`}`);
  }
  return { lines: out, ok: true, settings: json.overseer };
}

// ------------------------------------------------------------------ doctor, the status line, the brief

/** Doctor's lines for the overseer: [{ check, level, text, fix }]. */
export function overseerChecks(cfg) {
  const s = settings(cfg), out = [], add = (level, text, fix) => out.push({ check: 'overseer', level, text, ...(fix ? { fix } : {}) });
  if (!s.enabled) return out; // the suggestion to turn it on is suggestion(), which needs the model
  const top = tryGit(cfg.root, ['rev-parse', '--show-toplevel']);
  const wf = top && fs.existsSync(path.join(top, '.github', 'workflows', 'anaxi-overseer.yml')), svc = serviceFile(cfg) && fs.existsSync(serviceFile(cfg));
  if (hookState(cfg) === 'unreachable') add('warn', 'the post-commit hook exits before the overseer\'s block, so commits never start it', 'anaxi overseer --setup (moves the block to the top)');
  else if (!hookInstalled(cfg) && !wf && !svc) add('warn', 'enabled, but nothing starts it: no post-commit hook, no login service, no CI workflow', 'anaxi overseer --setup');
  for (const [tier, cmd] of [['agent', s.agent], ['triage', s.triage]]) {
    if (!cmd) { if (tier === 'agent') add('fail', 'no model command (overseer.agent)', 'anaxi overseer --setup --agent "claude -p"'); continue; }
    const bin = cmd.split(/\s+/)[0];
    if (!on(bin)) { add('fail', `${tier} command "${bin}" isn't on PATH`, `install it, or anaxi overseer --setup --${tier} "…"`); continue; }
    const l = loggedIn(bin);
    if (l === false) add('fail', `${bin} is logged out`, CLIS[bin].logout);
  }
  const log = readLog(cfg), last = [...log].reverse().find((l) => l.pass && !l.tier && (l.jobs != null || l.error));
  if (last && !last.ok) add('fail', `the last pass failed (${String(last.at).slice(0, 16).replace('T', ' ')}): ${last.error}`, /model command/.test(last.error) ? 'anaxi overseer --setup --agent "…"' : 'anaxi overseer --once, to see it again');
  try { const l = JSON.parse(fs.readFileSync(path.join(stateDir(cfg).dir, 'lock'), 'utf8')); let dead = false; try { process.kill(l.pid, 0); } catch { dead = true; } if (dead || Date.now() - l.start > 30 * 60 * 1000) add('warn', 'a pass left its lock behind', 'the next pass takes it over; nothing to do'); } catch {}
  if (runsToday(cfg) >= s.maxRuns) add('info', `today's cap of ${s.maxRuns} model runs is reached: the rest wait for tomorrow`, 'overseer.maxRuns');
  let w = []; try { w = waiting(cfg); } catch {}
  const old = w.filter((j) => Date.now() / 1000 - j.at > 7 * 86400);
  if (old.length) add('info', `${old.length} change${old.length > 1 ? 's' : ''} waiting more than 7 days`, 'anaxi overseer review');
  if (!out.length) add('ok', `on, following ${s.follow}${w.length ? `; ${w.length} waiting` : ''}`);
  return out;
}

/** When the overseer is off but the design often falls behind the code: one info line for doctor, or null. */
export function suggestion(model) {
  if (settings(model.cfg).enabled) return null;
  let c; try { c = cost(model, { last: 50 }); } catch { return null; }
  const a = c?.all; if (!a || a.codeChanges < 10) return null;
  const pct = Math.round((100 * a.inStep) / a.codeChanges);
  return pct < 70 ? { check: 'overseer', level: 'info', text: `${pct}% of the last ${a.codeChanges} code changes also changed the design`, fix: 'anaxi overseer --setup, after anaxi overseer --dry --replay 50 shows what it would do' } : null;
}

/** One line for status and the tour, or null when it's off. */
export function statusLine(cfg) {
  const s = settings(cfg); if (!s.enabled) return null;
  let w = []; try { w = waiting(cfg); } catch {}
  const log = readLog(cfg), last = [...log].reverse().find((l) => l.pass && !l.tier && (l.jobs != null || l.error));
  const time = last ? new Date(last.at).toTimeString().slice(0, 5) : null;
  return `overseer: ${w.length} waiting · ${runsToday(cfg)} of ${s.maxRuns} runs today · ${last ? `last pass ${time} ${last.ok ? 'ok' : 'failed'}` : 'no pass yet'}${last?.held ? ` · ${last.held} held by the cap` : ''}`;
}

/** One line for the session brief, only when there's something to act on; else null. */
export function briefLine(cfg) {
  const s = settings(cfg); if (!s.enabled) return null;
  const log = readLog(cfg), last = [...log].reverse().find((l) => l.pass && !l.tier && (l.jobs != null || l.error));
  if (last && !last.ok) return `overseer: the last pass failed (${last.error}): anaxi doctor`;
  let w = []; try { w = waiting(cfg); } catch {}
  return w.length ? `overseer: ${w.length} change${w.length > 1 ? 's' : ''} to the design waiting for review: anaxi overseer review` : null;
}
