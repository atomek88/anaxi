// Is Anaxi set up right on this machine, for this project? (@doctor) Read-only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadConfig } from './config.mjs';
import { evaluate, unmapped } from './engine.mjs';
import { VERSION, HOME, versionAt, satisfies } from './version.mjs';
import { agentChecks } from './agents.mjs';

const run = (cmd, args, cwd) => { try { return execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
const real = (p) => { try { return fs.realpathSync(p); } catch { return null; } };
const NETWORK = /^(smbfs|afpfs|nfs\d?|cifs|smb3?|webdav|davfs|fuse\.sshfs)$/;

/** The filesystem type the folder is on, or null. */
function fsType(dir) {
  const mp = (run('df', ['-P', dir]) || '').split('\n').at(-1)?.split(/\s+/).slice(5).join(' ');
  if (!mp) return null;
  if (process.platform === 'darwin') {
    const line = (run('mount', []) || '').split('\n').find((l) => l.includes(` on ${mp} (`));
    return line ? line.slice(line.indexOf(` on ${mp} (`) + mp.length + 6).split(/[,)]/)[0] : null;
  }
  try { return fs.readFileSync('/proc/mounts', 'utf8').split('\n').map((l) => l.split(' ')).find((f) => f[1] === mp)?.[2] || null; } catch { return null; }
}

/** Every copy of Anaxi the hook or CI could use, in the hook's order: $ANAXI_HOME, a vendored tools/anaxi, ~/.anaxi/home,
 * then the npm package (@core). */
function copies(root) {
  const home = path.join(os.homedir(), '.anaxi', 'home'), npm = run('npm', ['root', '-g']);
  const found = [
    ['$ANAXI_HOME', process.env.ANAXI_HOME],
    ['tools/anaxi', path.join(root, 'tools', 'anaxi')],
    ['~/.anaxi/home', fs.existsSync(home) ? fs.readFileSync(home, 'utf8').trim() : null],
    ['npm package', npm ? path.join(npm, 'anaxi') : null],
  ];
  return found.filter(([, p]) => p && fs.existsSync(path.join(p, 'tools', 'anaxi-check.mjs'))).map(([where, p]) => ({ where, path: p, version: versionAt(p) }));
}

export function doctor(cfg, model) {
  const out = [], add = (check, level, text, fix) => out.push({ check, level, text, ...(fix ? { fix } : {}) });
  const root = cfg.root, rel = (p) => path.relative(root, p) || '.';

  const major = +process.versions.node.split('.')[0];
  add('node', major >= 18 ? 'ok' : 'fail', process.versions.node, major >= 18 ? null : 'install Node 18 or newer');

  const others = copies(root).filter((c) => real(c.path) !== real(HOME));
  const differ = others.filter((c) => c.version !== VERSION);
  add('anaxi', differ.length ? 'warn' : 'ok', `${VERSION} at ${HOME}${others.length ? `; also ${others.map((c) => `${c.version || '?'} at ${c.where}`).join(', ')}` : ''}`,
    differ.length ? `make them the same version: update ${differ.map((c) => c.where).join(' and ')}` : null);

  if (cfg.anaxi == null) add('pin', 'warn', 'anaxi.json says no version', `add "anaxi": ">=${VERSION.split('.').slice(0, 2).join('.')}" to anaxi.json`);
  else {
    const ok = satisfies(VERSION, cfg.anaxi);
    add('pin', ok ? 'ok' : 'fail', `the project needs ${cfg.anaxi}${ok === null ? ', which Anaxi can\'t read' : `, this is ${VERSION}`}`,
      ok === null ? 'write ">=X.Y" or an exact "X.Y.Z"' : ok ? null : '/plugin marketplace update anaxi, then restart Claude Code; or replace tools/anaxi');
  }

  add('settings', cfg.file ? 'ok' : 'warn', cfg.file ? `${rel(cfg.file)}, ${model.items.length} items` : 'no anaxi.json', cfg.file ? null : 'anaxi-init.sh . --plugin (or /anaxi:init)');

  const git = run('git', ['rev-parse', '--show-toplevel'], root);
  if (!git) add('hook', 'warn', 'not a git repo', 'git init, then anaxi-init.sh . --plugin');
  else {
    const dir = run('git', ['config', 'core.hooksPath'], root) || run('git', ['rev-parse', '--git-path', 'hooks'], root);
    const hook = path.resolve(git, dir, 'pre-commit'), text = fs.existsSync(hook) ? fs.readFileSync(hook, 'utf8') : '';
    let exec = true; try { fs.accessSync(hook, fs.constants.X_OK); } catch { exec = false; }
    if (!/anaxi-(check|ci)/.test(text)) add('hook', 'warn', `no Anaxi pre-commit hook (${path.relative(git, hook)})`, 'anaxi-init.sh . --plugin (or /anaxi:init)');
    else if (!/truth/.test(text)) add('hook', 'warn', `${path.relative(git, hook)} doesn't check the docs against the code`, 'add Anaxi\'s truth --staged line (anaxi-init.sh . --plugin says how)');
    else if (!exec) add('hook', 'warn', `${path.relative(git, hook)} isn't executable`, `chmod +x ${path.relative(git, hook)}`);
    else if (!copies(root).length) add('hook', 'warn', `${path.relative(git, hook)} can't find Anaxi on this machine, so it skips itself`, 'start Claude Code once with the plugin, or set ANAXI_HOME');
    else add('hook', 'ok', path.relative(git, hook));
  }

  out.push(...agentChecks(git || root)); // per agent set up in the repo (@adapters)

  if (!cfg.code?.roots?.length) add('code roots', 'warn', 'code.roots is not set, so files no item owns go unnoticed', 'anaxi-check roots');
  else { const un = unmapped(model).length; add('code roots', un ? 'warn' : 'ok', `${cfg.code.roots.join(', ')}${un ? `; ${un} file${un > 1 ? 's' : ''} belong to no item (N33)` : ''}`, un ? 'anaxi-check truth lists them' : null); }

  const t0 = Date.now(); evaluate(loadConfig(root)); const ms = Date.now() - t0;
  add('speed', ms > 5000 ? 'warn' : 'ok', `${(ms / 1000).toFixed(1)} s to read the project`, ms > 5000 ? 'hooks give up at 10 s: keep the working copy on local disk, and add folders Anaxi needn\'t read to "ignore"' : null);

  const type = fsType(root);
  if (type && NETWORK.test(type)) add('disk', 'warn', `on a network share (${type})`, 'keep the working copy on local disk, and use the share as the git remote');
  else add('disk', 'ok', type ? `local (${type})` : 'local');
  return out;
}
