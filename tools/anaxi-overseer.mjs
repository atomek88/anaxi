#!/usr/bin/env node
// anaxi overseer (@overseer, experimental): keeps the design up after each commit, for code the coding agent left
// behind. Built so far: the dry run, which needs no model and writes nothing.
//
//   anaxi overseer --dry [--json]              the jobs a pass would cut now, their sizes, what it skips and why
//   anaxi overseer --dry --replay N [--json]   the last N commits on the followed branch, as if it had been on
import { loadConfig } from './lib/config.mjs';
import { evaluate } from './lib/engine.mjs';
import { dry, dryText, replay, replayText } from './lib/overseer.mjs';

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
const die = (msg, code = 2) => { console.error(`anaxi overseer: ${msg}`); process.exit(code); };

let model;
try { model = evaluate(loadConfig(opt('dir') || process.cwd())); } catch (e) { die(e.message); }

if (flag('dry')) {
  const n = opt('replay');
  if (n != null && !(+n > 0)) die('--replay takes a number of commits');
  const r = n != null ? replay(model, +n) : dry(model);
  if (!r) die('not a git repo: nothing to oversee');
  console.log(flag('json') ? JSON.stringify(r, null, 2) : n != null ? replayText(r) : dryText(r));
} else {
  die('only --dry is built so far (experimental): anaxi overseer --dry, or --dry --replay 50');
}
