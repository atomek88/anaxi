#!/usr/bin/env node
// Self-test: the example project gives the expected statuses, and a broken project trips the checks.
//   node tools/selftest.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, lv, findRoot } from './lib/config.mjs';
import { evaluate, builtText, itemsForFile, gate, gateFor, fileReport, stageLine, unmapped } from './lib/engine.mjs';
import { decidedReport, openDecisions, answerLine, chatAnswer } from './lib/decisions.mjs';
import { skeleton, criteria, order, parsePlan } from './lib/plan.mjs';
import { transition } from './lib/lifecycle.mjs';
import { VERSION, satisfies } from './lib/version.mjs';
import { blocks, visible, words, context, outline, walkSteps } from './lib/read.mjs';
import { spawn, spawnSync, execFileSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let fails = 0;
const CACHE = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-cache-')); process.env.XDG_CACHE_HOME = CACHE; // the overseer's worktrees
const ok = (cond, msg) => { if (!cond) { fails++; console.log(`FAIL ${msg}`); } };

// 1. the example
const ex = evaluate(loadConfig(path.join(HERE, '..', 'example')));
const st = Object.fromEntries(ex.items.map((it) => [it.key, it.status]));
const expect = { '@recurring': 'blocked', '@settings': 'trim', '@multi-calendar': 'later', '@scheduler': 'gap',
  '@task-api': 'enough', '@stack': 'enough' };
for (const [id, s] of Object.entries(expect)) ok(st[id] === s, `example ${id}: expected ${s}, got ${st[id]}`);
ok(ex.errors.length === 0, `example has no errors (${ex.errors.join('; ')})`);
ok(gate(ex, ex.byId.get('@task-api')).ready, 'gate @task-api is ready');
ok(!gate(ex, ex.byId.get('@recurring')).ready, 'gate @recurring is blocked');
ok(!gate(ex, ex.byId.get('@multi-calendar')).ready, 'gate @multi-calendar uses the full target');
ok(ex.byId.get('@recurring').openList.length === 2, '@recurring has 2 open (checklist; canvas ignored)');
ok(ex.byId.get('@recurring').sections.find((s) => s.heading === 'Appendix: sketches')?.level === 'canvas', 'appendix is canvas');
ok(ex.byId.get('@recurring').sections.find((s) => s.heading === 'Rule grammar')?.level === 'D2', 'Rule grammar inherits D2');
ok(ex.items.some((it) => it.parent && it.title === 'Upgrade policy'), 'badge sub-item found');
ok(!ex.nudges.some((n) => n.code === 'N04') && !ex.nudges.some((n) => n.item === '@task-api'), 'enough is a status, not a nudge');
{ const exDir = path.join(HERE, '..', 'example'), run = (a) => { try { return execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), ...a, '--dir', exDir], { encoding: 'utf8' }); } catch (e) { return e.stdout; } }; // a block nudge exits 1
  ok(/@task-api D\d 🎯 enough.*nothing to do, stop/.test(run(['nudges', '@task-api'])), 'nudges @id says enough when an item has nothing to do');
  ok(!/enough/.test(run(['nudges'])), 'nudges for the project leaves designed-enough items out');
  const r = JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi-mcp.mjs'), '--dir', exDir], { encoding: 'utf8', input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'anaxi_nudges', arguments: { id: '@task-api' } } })}\n` }));
  const body = JSON.parse(r.result.content[0].text); ok(body.status === 'enough' && body.nudges.length === 0, 'anaxi_nudges with an id gives its status'); }

// 2. a broken project
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
fs.writeFileSync(path.join(dir, 'anaxi.json'), '{ "stage": "shaping", "nudges": { "levelWords": 0 } }');
fs.writeFileSync(path.join(dir, 'anaxi-questions.md'), '## Changes to core\n- skip-all: D2.decisions\n- reword: D1.nope → x\n');
fs.writeFileSync(path.join(dir, 'a.md'), [
  '## A', '> @a · depth: D1 → D3 · risk: 0·0·0·0 · uses: @missing, @b (D3) · skip: D1.touches · later: x (when @b reaches D1)',
  '## B', '> @b · depth: D2 · risk: 1·1·1·1',
  '## C', '> @a · depth: D7',
  '## D', '> @d · depth: D1',
  '## Loose', 'word '.repeat(100),
].join('\n'));
const br = evaluate(loadConfig(dir));
const has = (re) => br.errors.some((e) => re.test(e));
ok(has(/@a is also declared/), 'duplicate id');
ok(has(/can't read depth/), 'bad depth');
ok(has(/@missing.*doesn't exist/), 'dangling uses');
ok(has(/skip D1.touches needs a reason/), 'skip without reason');
ok(has(/skip-all: D2.decisions needs a reason/), 'skip-all without reason');
ok(has(/D1.nope.*not a core question/), 'reword of unknown question');
ok(br.warnings.some((w) => /risk gives D1, but the depth says D3/.test(w)), 'risk vs written target');
const codes = (key) => br.nudges.filter((n) => n.item === key).map((n) => n.code);
ok(codes('@b').includes('N06') === false && br.byId.get('@b').targetN === 3, '@b raised to D3 by uses (D3)');
ok(br.byId.get('@b').effectiveN === 2, 'stage shaping caps @b at D2');
ok(codes('@a').includes('N02'), '@a blocked by @b');
ok(codes('@a').includes('N10'), 'later trigger met');
ok(codes('@d').includes('N14'), 'no target');
ok(br.nudges.some((n) => n.code === 'N13'), 'untagged heading');
fs.writeFileSync(path.join(dir, 'b.md'), '---\nanaxi: "@e"\ndepth: D0\nrisk: 1·1·1·1\n---\n# E\n## Context and goals\n<!-- D0: notes -->\n## Non-goals\n');
ok(evaluate(loadConfig(dir)).nudges.some((n) => n.item === '@e' && n.code === 'N05' && n.empty), 'empty D0 sections → N05');
// 3. a project's own ladder: rename D2, drop D4, risk totals that gave D4 now give the top level
const own = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
fs.writeFileSync(path.join(own, 'anaxi.json'), JSON.stringify({ levels: { D2: { name: 'Design' }, D4: null } }));
fs.writeFileSync(path.join(own, 'a.md'), '## Big\n> @big · depth: D1 · risk: 2·2·1·1\n## Odd\n> @odd · depth: D4\n');
const om = evaluate(loadConfig(own));
ok(om.cfg.levels.D2.name === 'Design' && om.cfg.levels.D2.done && !om.cfg.levels.D4, 'own ladder: rename keeps done-when, D4 dropped');
ok(om.byId.get('@big').targetN === 3, 'own ladder: risk 6 → top level D3');
ok(!om.questions.list.some((q) => q.level === 'D4'), 'own ladder: D4 questions gone');
ok(om.errors.some((e) => /"D4": this project's levels are D0–D3/.test(e)), 'own ladder: D4 is an error');
ok(evaluate(loadConfig(dir)).cfg.levels.D4, 'default ladder restored for the next project');
fs.rmSync(own, { recursive: true });

// 4. parts: detail kept in another file or an appendix counts as the host item's own
const pd = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
fs.writeFileSync(path.join(pd, 'anaxi.json'), '{}');
fs.writeFileSync(path.join(pd, 'tdd.md'), '---\nanaxi: "@pay"\ndepth: D3\nrisk: 2·2·0·0\n---\n# Pay\n## Context\nWhy text.\n## Requirements\nWhat text.\n## Design\nShape text.\n');
fs.writeFileSync(path.join(pd, 'APPENDIX.md'), '# Appendix\n\n## Pay: API `D3`\n> part-of: @pay\n\nContract text.\n- [ ] D3 · Which currency rounding?\n### Errors\nFailure text.\n\n## Ghost\n> part-of: @nobody\n');
const pm = evaluate(loadConfig(pd));
const pay = pm.byId.get('@pay');
ok(pay.parts?.length === 1 && pay.parts[0].file === 'APPENDIX.md' && pay.parts[0].anchor === 'pay-api-d3', 'part listed on its host');
ok(pay.sections.some((s) => s.heading === 'Pay: API' && s.level === 'D3' && s.file === 'APPENDIX.md')
  && pay.sections.some((s) => s.heading === 'Errors' && s.level === 'D3'), 'part sections count for the host');
ok(pay.openList.some((q) => /currency rounding/.test(q.text)), 'part checklist counts for the host');
ok(pm.errors.some((e) => /part-of @nobody, which doesn't exist/.test(e)), 'part of a missing item');
ok(!pm.items.some((it) => it.partOf), 'parts are not items');
fs.rmSync(pd, { recursive: true });

// ignore globs, and a folder with its own anaxi.json is a separate project
const ig = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
fs.writeFileSync(path.join(ig, 'anaxi.json'), '{ "ignore": ["templates/**"] }');
for (const d of ['templates', 'sub']) fs.mkdirSync(path.join(ig, d));
fs.writeFileSync(path.join(ig, 'templates', 't.md'), '---\nanaxi: "@tpl"\ndepth: D0\n---\n# T\n');
fs.writeFileSync(path.join(ig, 'sub', 'anaxi.json'), '{}');
fs.writeFileSync(path.join(ig, 'sub', 's.md'), '---\nanaxi: "@sub"\ndepth: D0\n---\n# S\n');
fs.writeFileSync(path.join(ig, 'a.md'), '---\nanaxi: "@a"\ndepth: D0\n---\n# A\n');
const igm = evaluate(loadConfig(ig));
ok(igm.byId.has('@a') && !igm.byId.has('@tpl'), 'ignore skips matching files');
ok(!igm.byId.has('@sub') && evaluate(loadConfig(path.join(ig, 'sub'))).byId.has('@sub'), 'a nested anaxi.json is its own project');
fs.rmSync(ig, { recursive: true });

// levels are cumulative: a claim counts only up to the first level with nothing written (N05), content past it is N06
const ev = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
const ten = 'one two three four five six seven eight nine ten';
fs.writeFileSync(path.join(ev, 'anaxi.json'), '{}');
fs.writeFileSync(path.join(ev, 'gap.md'), `---\nanaxi: "@gap"\ndepth: D3\nrisk: 1·1·1·1\n---\n# Gap\n**Why.** ${ten}\n\n**What.** ${ten}\n\n**Contract.** ${ten}\n`);
fs.writeFileSync(path.join(ev, 'full.md'), `---\nanaxi: "@full"\ndepth: D1\nrisk: 0·0·1·0\n---\n# Full\n**Why.** ${ten}\n\n**What.** ${ten}\n\n**Shape.** ${ten}\n`);
fs.writeFileSync(path.join(ev, 'thin.md'), `---\nanaxi: "@thin"\ndepth: D1\nrisk: 0·0·1·0\n---\n# Thin\n**Why.** too short\n\n**What.** ${ten}\n`);
fs.writeFileSync(path.join(ev, 'meta.md'), `---\nanaxi: "@meta"\ndepth: D2\nrisk: 1·1·1·1\n---\n# Meta\nA paragraph that starts with \`**Why.**\`, \`**What.**\` or \`**Shape.**\` sets its level; ${ten}\n`);
fs.writeFileSync(path.join(ev, 'note.md'), `---\nanaxi: "@note"\ndepth: D1\nrisk: 0·0·1·0\n---\n# Note\n<!-- D0 -->\n${ten}\n\n<!-- D1 -->\n${ten}\n\n<!-- canvas -->\n${ten}\n`);
fs.writeFileSync(path.join(ev, 'host.md'), `---\nanaxi: "@host"\ndepth: D3\nrisk: 2·1·1·0\n---\n# The \`host\` tool \`D3\`\n**Why.** ${ten}\n\n**What.** ${ten}\n\n**Shape.** ${ten}\n`);
fs.writeFileSync(path.join(ev, 'ref.md'), `# Reference\n<!-- anaxi: part-of: @host -->\n<!-- D3 -->\n\n## 1. One\n${ten}\n\n### 1.1 Deeper\n${ten}\n`);
fs.writeFileSync(path.join(ev, 'plain.md'), `---\nanaxi: "@plain"\ndepth: D2\nrisk: 1·1·1·1\n---\n# Plain\n${ten}\n`);
let evm = evaluate(loadConfig(ev));
const gp = evm.byId.get('@gap'), ncodes = (id) => evm.nudges.filter((n) => n.item === id).map((n) => n.code);
ok(gp.claimedN === 3 && gp.depthN === 1 && gp.deepestN === 3, `evidence: D3 claimed with D2 empty counts as D1 (${gp.depthN})`);
ok(evm.nudges.some((n) => n.item === '@gap' && n.code === 'N05' && /D2 has nothing written: it shows D1/.test(n.message)), 'evidence: N05 names the empty level');
ok(!gate(evm, gp).ready && /D1 \(claims D3\)/.test(gate(evm, gp).why.join(' ')), 'evidence: the gate uses what the text shows');
ok(evm.byId.get('@thin').depthN === -1 && ncodes('@thin').includes('N05'), 'evidence: a D0 under the minimum shows nothing');
ok(ncodes('@full').includes('N22') && ncodes('@full').includes('N06'), 'evidence: content past the claim is a hint (N22), and past the target over-documented (N06)');
ok(String(evm.byId.get('@note').levelWords) === '10,10,0,0,0', `evidence: <!-- Dn --> comments set levels, <!-- canvas --> counts for nothing (${evm.byId.get('@note').levelWords})`);
ok(evm.byId.get('@host').shownN === 3 && evm.byId.get('@host').levelWords[3] === 20, `evidence: a level comment under a part's heading covers its subsections (${evm.byId.get('@host').levelWords})`);
ok(evm.byId.get('@host').title === 'The host tool', `parse: inline code stays in a title, badges go (${evm.byId.get('@host').title})`);
ok(evm.byId.get('@meta').unmarked, 'evidence: lead-ins quoted in inline code set no level');
ok(evm.byId.get('@plain').depthN === -1 && evm.byId.get('@plain').unmarked && evm.nudges.some((n) => n.item === '@plain' && n.code === 'N05' && n.unmarked) && !gate(evm, evm.byId.get('@plain')).ready, 'evidence: a doc with no level markers shows nothing, says how to mark it (N05), and is not ready');
fs.writeFileSync(path.join(ev, 'anaxi.json'), '{ "nudges": { "levelWords": 0 } }');
evm = evaluate(loadConfig(ev));
ok(evm.byId.get('@gap').depthN === 3 && !ncodes('@gap').includes('N05'), 'evidence: levelWords 0 turns the check off');
fs.rmSync(ev, { recursive: true });
// one design folder: anaxi.json in docs/design is found from the repo root; parts are listed from the item's side
const iso = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
fs.mkdirSync(path.join(iso, 'docs', 'design'), { recursive: true }); fs.mkdirSync(path.join(iso, 'src'));
fs.writeFileSync(path.join(iso, 'docs', 'design', 'anaxi.json'), '{ "docs": ["**/*.md"] }');
fs.writeFileSync(path.join(iso, 'src', 'SPEC.md'), `# Spec\n## 1. Wire format\n${ten}\n### 1.1 Errors\n${ten}\n## 6. Canvas of ideas\n${ten}\n`);
fs.writeFileSync(path.join(iso, 'docs', 'design', 'api.md'), `---\nanaxi: "@api"\ndepth: D3\nrisk: 2·1·1·0\nparts: ["../../src/SPEC.md#1-wire-format (D3)", "[the spec](../../src/SPEC.md#9-nothing)"]\n---\n# API\n**Why.** ${ten}\n\n**What.** ${ten}\n\n**Shape.** ${ten}\n`);
const isoCfg = loadConfig(iso), isoM = evaluate(isoCfg), api1 = isoM.byId.get('@api');
ok(isoCfg.file === path.join(iso, 'docs', 'design', 'anaxi.json'), 'config: anaxi.json in docs/design is found from the repo root');
ok(api1.levelWords[3] === 20 && api1.parts.length === 1 && api1.parts[0].file === '../../src/SPEC.md', `parts: listed from the item's side, outside the design folder, at the level given, subsections too (${api1.levelWords})`);
ok(isoM.errors.some((e) => /no heading #9-nothing/.test(e)), 'parts: a listed part whose heading is gone is an error');
ok(fs.readFileSync(path.join(iso, 'src', 'SPEC.md'), 'utf8').indexOf('anaxi') < 0, 'parts: the referenced file carries no marks');
fs.rmSync(iso, { recursive: true });
// what's built (FORMAT.md §2): built:, code:, the roll-up, and drift from git (N23–N25)
const bt = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
const g = (args, date) => execFileSync('git', args, { cwd: bt, env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
  ...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}) }, stdio: 'ignore' });
fs.mkdirSync(path.join(bt, 'docs', 'design'), { recursive: true }); fs.mkdirSync(path.join(bt, 'src'));
fs.writeFileSync(path.join(bt, 'docs', 'design', 'anaxi.json'), '{ "docs": ["**/*.md"] }');
const bdoc = (extra = '') => `---\nanaxi: "@b"\ndepth: D1\nrisk: 0·0·1·0\nbuilt: yes\ncode: [../../src/b.js]\n---\n# B\n**Why.** ${ten}\n\n**What.** ${ten}${extra}\n`;
fs.writeFileSync(path.join(bt, 'docs', 'design', 'b.md'), bdoc());
fs.writeFileSync(path.join(bt, 'docs', 'design', 'c.md'), `---\nanaxi: "@c"\ndepth: D1\nrisk: 2·2·1·1\nbuilt: partly\ncode: [../../src/gone.js]\n---\n# C\n**Why.** ${ten}\n\n**What.** ${ten}\n\n## Login \`@c-login\` \`D1 🎯\`\n> built: yes\n\n## Logout \`@c-logout\` \`D1 🎯\`\n> built: no\n`);
fs.writeFileSync(path.join(bt, 'src', 'b.js'), 'export {};\n');
g(['init', '-q']); g(['add', '-A']); g(['commit', '-qm', 'one'], '2026-10-01T10:00:00Z');
let bm = evaluate(loadConfig(bt)); const bcodes = (id) => bm.nudges.filter((n) => n.item === id).map((n) => n.code);
ok(bm.byId.get('@b').built === 'yes' && !bcodes('@b').includes('N23'), 'built: design and code committed together is no drift');
ok(bcodes('@c').includes('N24') && bcodes('@c').includes('N25'), 'built: built ahead of its design (N24), a code path that is gone (N25)');
ok(bcodes('@c').includes('N40') && !bcodes('@b').includes('N40'), 'built: an old partly reads as yes and is a nudge to split the item (N40)');
ok(String(Object.values(bm.byId.get('@c').builtParts)) === '1,1' && builtText(bm.byId.get('@c')) === '✓ 1/2' && bm.byId.get('@c').built === 'yes', `built: a host rolls up its marked sub-items (${builtText(bm.byId.get('@c'))})`);
fs.writeFileSync(path.join(bt, 'docs', 'design', 'b.md'), bdoc('\n\nA new rule.'));
bm = evaluate(loadConfig(bt));
ok(bcodes('@b').includes('N23') && /not committed/.test(bm.nudges.find((n) => n.code === 'N23').message), 'built: an uncommitted design change after the code is drift (N23)');
g(['add', '-A']); g(['commit', '-qm', 'two'], '2026-10-05T10:00:00Z');
bm = evaluate(loadConfig(bt));
ok(bcodes('@b').includes('N23') && bm.byId.get('@b').drift.code.startsWith('2026-10-01'), 'built: a committed design change newer than the code is drift');
fs.writeFileSync(path.join(bt, 'src', 'b.js'), 'export const b = 1;\n'); g(['add', '-A']); g(['commit', '-qm', 'three'], '2026-10-06T10:00:00Z');
bm = evaluate(loadConfig(bt));
ok(!bcodes('@b').includes('N23'), 'built: updating the code clears the drift');
fs.writeFileSync(path.join(bt, 'docs', 'design', 'b.md'), bdoc('\n\nAnother rule.').replace('built: yes', 'built: yes (2026-10-08)')); g(['add', '-A']); g(['commit', '-qm', 'four'], '2026-10-08T10:00:00Z');
bm = evaluate(loadConfig(bt));
ok(!bcodes('@b').includes('N23') && bm.byId.get('@b').builtChecked === '2026-10-08', 'built: a checked date covers design changes up to that day');
fs.writeFileSync(path.join(bt, 'docs', 'design', 'b.md'), bdoc('\n\nA third rule.').replace('built: yes', 'built: yes (2026-10-08)')); g(['add', '-A']); g(['commit', '-qm', 'five'], '2026-10-09T10:00:00Z');
bm = evaluate(loadConfig(bt));
ok(bcodes('@b').includes('N23'), 'built: a design change after the checked day is drift again');
const bst = execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), 'status', '--dir', bt], { encoding: 'utf8' });
ok(/Built/.test(bst) && /✓/.test(bst), 'built: status shows a Built column when the project uses built:');
const nb = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-')); fs.writeFileSync(path.join(nb, 'anaxi.json'), '{}'); fs.writeFileSync(path.join(nb, 'n.md'), `---\nanaxi: "@n"\ndepth: D0\nrisk: 0·0·0·0\n---\n# N\n**Why.** ${ten}\n`);
ok(!/Built/.test(execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), 'status', '--dir', nb], { encoding: 'utf8' })), 'built: no Built column for a project that never marks it');
fs.rmSync(nb, { recursive: true });
// the code map (@code-map): code: paths, folders and globs, read backwards from a file; cross-cutting files have several
fs.mkdirSync(path.join(bt, 'src', 'msg'), { recursive: true }); fs.writeFileSync(path.join(bt, 'src', 'msg', 'send.ts'), '');
fs.writeFileSync(path.join(bt, 'src', 'log.ts'), '');
fs.writeFileSync(path.join(bt, 'docs', 'design', 'msg.md'), `---\nanaxi: "@msg"\ndepth: D1\nrisk: 0·0·1·0\ncode: [../../src/msg/, ../../src/log.ts]\n---\n# Messaging\n**Why.** ${ten}\n\n**What.** ${ten}\n`);
fs.writeFileSync(path.join(bt, 'docs', 'design', 'log.md'), `---\nanaxi: "@log"\ndepth: D1\nrisk: 0·0·1·0\nbuilt: partly\ncode: ["../../src/**/*.ts", "../../src/**/*.py"]\n---\n# Logging\n**Why.** ${ten}\n\n**What.** ${ten}\n`);
bm = evaluate(loadConfig(bt));
const forF = (f) => itemsForFile(bm, f).map((it) => it.id).sort().join();
ok(forF('../../src/msg/send.ts') === '@log,@msg' && forF('../../src/log.ts') === '@log,@msg' && forF('../../src/b.js') === '@b', `code map: a folder, an exact path and a glob; a file in several items (${forF('../../src/msg/send.ts')})`);
ok(bm.nudges.some((n) => n.item === '@log' && n.code === 'N25' && /\*\.py/.test(n.message)) && !bm.nudges.some((n) => n.item === '@msg' && n.code === 'N25'), 'code map: a glob that matches nothing is N25');
const ff = JSON.parse(JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi-mcp.mjs'), '--dir', bt], { encoding: 'utf8', input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'anaxi_for_file', arguments: { path: 'src/msg/send.ts' } } })}\n` })).result.content[0].text);
ok(ff.items.map((x) => x.id).sort().join() === '@log,@msg' && ff.items.every((x) => x.doc.startsWith('docs/design/')), 'mcp: anaxi_for_file names the items and their docs, from the repo root');
const hook = (f) => execFileSync('node', [path.join(HERE, '..', 'hooks', 'after-edit.mjs')], { encoding: 'utf8', input: JSON.stringify({ cwd: bt, session_id: `selftest-${process.pid}`, tool_input: { file_path: f } }) });
const h1 = hook('src/msg/send.ts'), h2 = hook('src/msg/send.ts');
ok(/@msg/.test(h1) && /@log/.test(h1) && h2 === '' && hook('README.txt') === '', 'hook: an edited code file names its items once per session; an unmapped file says nothing');
try { fs.rmSync(path.join(os.tmpdir(), `anaxi-codemap-selftest-${process.pid}.txt`)); } catch {}
fs.rmSync(bt, { recursive: true });
// the hard gate (@hard-gate): a PreToolUse hook refuses edits to the planned code of an unbuilt item that isn't ready
const hg = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
fs.cpSync(path.join(HERE, '..', 'example'), hg, { recursive: true });
fs.writeFileSync(path.join(hg, 'shared', 'task-api.md'), fs.readFileSync(path.join(hg, 'shared', 'task-api.md'), 'utf8').replace('> caveats: no batch submit', '> built: no · code: ../api/\n> caveats: no batch submit'));
const warned = (s) => /"additionalContext":"Anaxi/.test(s) && !/permissionDecision/.test(s); // the gate warns, never refuses (2026-12-04)
const pre = (f, tool = 'Write') => execFileSync('node', [path.join(HERE, '..', 'hooks', 'before-edit.mjs')], { encoding: 'utf8', input: JSON.stringify({ cwd: hg, tool_name: tool, tool_input: { file_path: f } }) });
const denied = pre('src/recurring/series.ts');
ok(warned(denied) && /@recurring/.test(denied) && /going ahead of its design/.test(denied) && !/permissionDecision/.test(denied) && !/gate\\?": ?false/.test(denied), 'hard gate: writing the planned code of an unready, unbuilt item warns (never refuses), with why, and without naming the off switch');
ok(warned(pre('ios/Recurring/Picker.swift', 'Edit')), 'hard gate: edits warn too, in every mapped folder');
ok(pre('src/elsewhere.ts') === '' && pre('features/recurring-tasks.md') === '', 'hard gate: unmapped code and design docs are never blocked');
ok(pre('api/handler.ts') === '', 'hard gate: a ready item\'s planned code is writable');
// the shared-file freeze: an unready item that plans changes to a file a built item maps doesn't lock it
const tpa = path.join(hg, 'shared', 'task-api.md'), rct = path.join(hg, 'features', 'recurring-tasks.md'), tpa0 = fs.readFileSync(tpa, 'utf8'), rct0 = fs.readFileSync(rct, 'utf8');
fs.writeFileSync(tpa, tpa0.replace('built: no', 'built: yes'));
fs.mkdirSync(path.join(hg, 'api'), { recursive: true }); fs.writeFileSync(path.join(hg, 'api', 'handler.ts'), '');
fs.writeFileSync(rct, rct0.replace('code: [../src/recurring/, ../ios/Recurring/]', 'code: [../src/recurring/, ../ios/Recurring/, ../api/handler.ts]'));
const shr = fileReport(evaluate(loadConfig(hg)), 'api/handler.ts');
ok(pre('api/handler.ts') === '' && warned(pre('src/recurring/series.ts')), 'hard gate: shared code a built item maps stays writable; the new item\'s own paths stay held');
ok(shr.some((x) => x.id === '@recurring' && x.plans && !x.blocks) && gateFor(evaluate(loadConfig(hg)), 'api/handler.ts').length === 0, 'code map: an unready item\'s plans on shared code are a note, not a block');
fs.writeFileSync(rct, rct0.replace('code: [../src/recurring/, ../ios/Recurring/]', 'code: [../src/recurring/, ../ios/Recurring/, ../api/series.ts]'));
ok(warned(pre('api/series.ts')), 'hard gate: a new file inside a built item\'s folder is held, if an unready item plans it');
fs.writeFileSync(rct, rct0);
fs.writeFileSync(tpa, tpa0.replace('built: no · code: ../api/', 'built: no · code: [../api/, ../src/recurring/series.ts]'));
ok(evaluate(loadConfig(hg)).byId.get('@task-api').codePaths.join() === 'api/,src/recurring/series.ts', 'tag line: a bracketed list reads like a bare one');
ok(pre('src/recurring/series.ts') === '' && warned(pre('src/recurring/other.ts')), 'hard gate: a path a ready item plans is open to it, even while another item planning it isn\'t ready');
ok(fileReport(evaluate(loadConfig(hg)), 'src/recurring/series.ts').some((x) => x.id === '@recurring' && x.plans && !x.blocks), 'code map: where a ready item opens a path, the unready one there is a note, as the gate says');
fs.writeFileSync(tpa, tpa0); fs.writeFileSync(rct, rct0);
const preE = (f, old_string, new_string) => execFileSync('node', [path.join(HERE, '..', 'hooks', 'before-edit.mjs')], { encoding: 'utf8', input: JSON.stringify({ cwd: hg, tool_name: 'Edit', tool_input: { file_path: f, old_string, new_string } }) });
ok(warned(preE('anaxi.json', '"index": "INDEX.md"', '"index": "INDEX.md", "hooks": { "gate": false }')), 'hard gate: switching it off from inside a session warns');
ok(warned(preE('features/recurring-tasks.md', 'built: no', 'built: partly')), 'hard gate: marking a held item built to open the gate warns');
ok(warned(preE('features/recurring-tasks.md', 'code: [../src/recurring/, ../ios/Recurring/]', 'code: [../ios/Recurring/]')), 'hard gate: dropping a held item\'s planned code: warns');
ok(preE('features/recurring-tasks.md', '## Non-goals', 'A paused series makes no occurrences.\n\n## Non-goals') === '' && preE('anaxi.json', '"stage": "pre-build"', '"stage": "building"') === '', 'hard gate: designing the item, and settings that open nothing, stay allowed');
fs.writeFileSync(path.join(hg, 'features', 'recurring-tasks.md'), fs.readFileSync(path.join(hg, 'features', 'recurring-tasks.md'), 'utf8').replace('built: no', 'built: partly'));
ok(pre('src/recurring/series.ts') === '', 'hard gate: a built (or partly built) item is never blocked; drift covers it');
fs.writeFileSync(path.join(hg, 'features', 'recurring-tasks.md'), fs.readFileSync(path.join(hg, 'features', 'recurring-tasks.md'), 'utf8').replace('built: partly', 'built: no'));
fs.writeFileSync(path.join(hg, 'anaxi.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(hg, 'anaxi.json'), 'utf8')), hooks: { gate: false } }));
ok(pre('src/recurring/series.ts') === '', 'hard gate: "hooks": { "gate": false } turns it off');
const mg = (id) => JSON.parse(JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi-mcp.mjs'), '--dir', hg], { encoding: 'utf8', input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'anaxi_context', arguments: { id } } })}\n` })).result.content[0].text);
ok(/^NOT READY: don't implement @recurring/.test(mg('@recurring').notice) && Object.keys(mg('@recurring'))[0] === 'notice' && !mg('@task-api').notice, 'mcp: a closed gate leads the answer (NOT READY), an open one says nothing');
fs.rmSync(hg, { recursive: true });
const ar = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
fs.writeFileSync(path.join(ar, 'anaxi.json'), '{ "docs": ["docs/**/*.md"] }');
fs.mkdirSync(path.join(ar, 'archive')); fs.mkdirSync(path.join(ar, 'docs'));
fs.writeFileSync(path.join(ar, 'archive', 'old.md'), `# Old notes\n${'word '.repeat(120)}\n`);
fs.writeFileSync(path.join(ar, 'docs', 'new.md'), `# New notes\n${'word '.repeat(120)}\n`);
const arn = evaluate(loadConfig(ar)).nudges.filter((n) => n.code === 'N13').map((n) => n.message.match(/\((.*?):/)[1]);
ok(arn.join() === 'docs/new.md', `untagged: old notes in the archive are not nudged (${arn})`);
fs.rmSync(ar, { recursive: true });
ok(ex.byId.get('@settings').depthN === 1 && ex.byId.get('@settings').status === 'trim', 'example: @settings claims D4 but shows D1, and is still over-documented');

// lifecycle: the example's archived item, and the marks, nudges and transitions (FORMAT.md §10)
const old = ex.byId.get('@polling-sync');
ok(old?.lifecycle === 'archived' && old.successor?.id === '@scheduler' && !ex.items.includes(old), 'example: archived item, not counted, successor found');
ok(ex.retired.has('@email-digest'), 'example: RETIRED.md read');
ok(ex.byId.get('@task-api').sections.some((s) => s.heading === 'Decision log' && s.level === 'history'), 'example: a decision log section is history');
ok(!gate(ex, old).ready && /gate @scheduler instead/.test(gate(ex, old).why[0]), 'gate on a superseded item points to its successor');
const lc = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
fs.writeFileSync(path.join(lc, 'anaxi.json'), '{}');
fs.mkdirSync(path.join(lc, 'f'));
const A = '---\nanaxi: "@a"\ndepth: D1\nrisk: 0·0·0·0\n---\n# A\n## Context\nSee [b](b.md).\n';
const B = '# B\n\n## B item\n> @b · depth: D1 · risk: 0·0·0·0\n\nWhy. Uses [a](a.md).\n';
const U = '## User\n<!-- anaxi: @u · depth: D1 · risk: 0·0·0·0 · uses: @a -->\n\nText.\n';
const put = () => { fs.writeFileSync(path.join(lc, 'f', 'a.md'), A); fs.writeFileSync(path.join(lc, 'f', 'b.md'), B); fs.writeFileSync(path.join(lc, 'u.md'), U); };
const read = (f) => fs.readFileSync(path.join(lc, f), 'utf8');
const m = () => evaluate(loadConfig(lc));
put();
transition(m(), 'supersede', { item: m().byId.get('@a'), by: m().byId.get('@b'), why: 'b is simpler' });
let lm = m();
ok(lm.byId.get('@a').lifecycle === 'superseded' && lm.byId.get('@b').supersedes.includes('@a'), 'supersede marks both sides');
ok(lm.nudges.some((n) => n.code === 'N18' && n.item === '@u' && /point it at @b/.test(n.message)), 'N18: using a superseded item');
ok(!gate(lm, lm.byId.get('@u')).ready, 'gate: using a superseded item blocks');
transition(lm, 'archive', { item: lm.byId.get('@a') });
ok(fs.existsSync(path.join(lc, 'archive', 'a.md')) && /\]\(\.\.\/archive\/a\.md\)/.test(read('f/b.md')) && /\]\(\.\.\/f\/b\.md\)/.test(read('archive/a.md')), 'archive moves the file and fixes links both ways');
transition(m(), 'restore', { item: m().byId.get('@a') });
ok(read('f/a.md') === A && read('f/b.md') === B && read('u.md') === U, 'restore undoes supersede and archive exactly');
transition(m(), 'retire', { item: m().byId.get('@u'), why: 'cut', date: '2026-01-02' });
ok(m().byId.get('@u').lifecycle === 'retired' && /retired: 2026-01-02 \(cut\)/.test(read('u.md')), 'retire marks a comment-declared item');
transition(m(), 'restore', { item: m().byId.get('@u') });
ok(read('u.md') === U, 'restore undoes retire');
fs.writeFileSync(path.join(lc, 'f', 'b.md'), B.replace('· risk', '· superseded-by: @a · risk'));
ok(m().nudges.some((n) => n.code === 'N19' && n.item === '@b'), "N19: one side says superseded-by, the other doesn't say supersedes");
put();
transition(m(), 'archive', { item: m().byId.get('@a'), why: 'cut' });
transition(m(), 'delete', { item: m().byId.get('@a'), force: true });
lm = m();
ok(!fs.existsSync(path.join(lc, 'archive', 'a.md')) && lm.retired.has('@a'), 'delete removes the file and keeps the id in RETIRED.md');
fs.writeFileSync(path.join(lc, 'f', 'a.md'), A);
ok(m().nudges.some((n) => n.code === 'N21' && n.item === '@a'), 'N21: a deleted id used again');
fs.rmSync(lc, { recursive: true });
fs.rmSync(dir, { recursive: true });

// reading at a depth (tools/lib/read.mjs): levels from headings and lead-ins, deeper never shows less, nothing lost
for (const it of ex.all) {
  const bs = blocks(ex, it), w = [0, 1, 2, 3, 4].map((d) => words(bs.filter((b) => visible(b, d))));
  ok(w.every((x, i) => !i || x >= w[i - 1]), `read: ${it.id || it.title} shows more at each depth (${w.join('/')})`);
  ok(words(bs.filter((b) => visible(b, 4, { canvas: true, history: true }))) === words(bs.filter((b) => b.kind !== 'mark')), `read: ${it.id || it.title} loses no text`);
}
const settings = blocks(ex, ex.byId.get('@settings'));
ok(settings.some((b) => b.level === 'D0' && /^\*\*Why/.test(b.text[0])) && settings.some((b) => b.level === 'D1' && /^\*\*What/.test(b.text[0])), 'read: a paragraph with two lead-ins is split into two levels');
ok(!blocks(ex, ex.byId.get('@recurring')).some((b) => b.kind === 'para' && /^day; deleting/.test(b.text[0])), 'read: a wrapped list item stays in its item');
ok(blocks(ex, ex.byId.get('@recurring')).some((b) => b.file === 'features/APPENDIX.md' && b.level === 'D3'), 'read: parts are read inline, at their level');
const ol = outline(ex, ex.byId.get('@recurring'));
ok(ol.length > 4 && ol.every((e) => e.link && e.line && typeof e.words === 'number') && ol.some((e) => e.file === 'features/APPENDIX.md'), 'outline: every section and lead-in with a link, line and words, parts included');
ok(ol.reduce((n, e) => n + e.words, 0) === words(blocks(ex, ex.byId.get('@recurring')).filter((b) => b.kind !== 'mark' && b.kind !== 'title' && b.kind !== 'heading')), 'outline: its words add up to the item\'s');
ok(outline(ex, ex.byId.get('@recurring'), { at: 'D1' }).every((e) => e.level == null || ['D0', 'D1', 'questions'].includes(e.level) || lv(e.level) < 0), 'outline: up to a depth');
ok(outline(ex, ex.byId.get('@settings')).some((e) => e.label === 'Why' && /\w/.test(e.first)), 'outline: a lead-in is an entry with its first sentence');
const cx = context(ex, ex.byId.get('@polling-sync'));
ok(cx.item.id === '@scheduler' && /successor/.test(cx.note), 'context: a superseded item is replaced by its successor');
{ const ro = context(ex, ex.byId.get('@recurring'), { uses: 'outline' });
  const own = new Set(ex.byId.get('@recurring').uses.map((u) => u.item?.id));
  ok(ro.uses.length && ro.uses.every((u) => u.markdown === undefined && u.direct === own.has(u.id) && (u.direct ? Array.isArray(u.outline) : !u.outline)) && ro.item.markdown, 'context --uses outline: the item whole, its direct uses as outlines, the rest named only');
  const px = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-')), d10 = 'Words enough to count as an answer for this level of the item.';
  fs.writeFileSync(path.join(px, 'anaxi.json'), '{}');
  fs.writeFileSync(path.join(px, 'a.md'), `---\nanaxi: "@a"\ndepth: D1\nrisk: 0·0·0·0\nuses: ["@b"]\n---\n# A\n**Why.** ${d10}\n\n**What.** ${d10}\n`);
  fs.writeFileSync(path.join(px, 'b.md'), `---\nanaxi: "@b"\ndepth: D1\nrisk: 0·0·0·0\nparts:\n  - "REF.md (D1)"\n---\n# B\n**Why.** ${d10}\n\n**What.** ${d10}\n\n## Open questions\n\n- [x] D1 · Which? → this one\n`);
  fs.writeFileSync(path.join(px, 'REF.md'), `# Ref\n\n## One\n\n${d10}\n\n## Two\n\n${d10}\n`);
  const pmx = evaluate(loadConfig(px)), rec = context(pmx, pmx.byId.get('@a'), { uses: 'outline' }).uses.find((u) => u.id === '@b'), pe = rec?.outline?.filter((e) => /\(part\)$/.test(e.label)) || [];
  ok(pe.length === 1 && /^\d+ sections?, \d+ words: anaxi outline @b lists them$/.test(pe[0].first) && !rec.outline.some((e) => e.level === 'questions'), `context --uses outline: a used item's part is one line, its questions left out (${JSON.stringify(rec?.outline)})`);
  fs.rmSync(px, { recursive: true }); }
{ const wy = JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), 'why', '@recurring', '--json', '--dir', path.join(HERE, '..', 'example')], { encoding: 'utf8' }));
  ok(/re-enter/.test(wy.why) && wy.decided[0]?.answer.startsWith('all future ones') && wy.open.length === 2 && wy.later.length === 1, `why: the item's why, its answered questions with the answer, what's open and what's later (${JSON.stringify(wy)})`);
  const wt = execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), 'why', '@task-api', '--dir', path.join(HERE, '..', 'example')], { encoding: 'utf8' });
  ok(/^Decision log:\n  - Before 2026-09: the server generated task IDs/m.test(wt), `why: the item's decision log, one line an entry (${wt})`);
  const mw = JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi-mcp.mjs'), '--dir', path.join(HERE, '..', 'example')], { encoding: 'utf8', input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'anaxi_why', arguments: { id: '@recurring' } } })}\n` }));
  ok(/^Decided \(1\):/m.test(mw.result.content[0].text), 'why: anaxi_why over MCP, as text'); }
{ const u = execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), 'uses', '@stack', '--dir', path.join(HERE, '..', 'example')], { encoding: 'utf8' });
  ok(/used by \d+ in all: \d+ directly/.test(u) && !/focus now/.test(u), 'uses: a count, and focus only when it is not now'); }
ok(context(ex, ex.byId.get('@polling-sync'), { history: true }).item.id === '@polling-sync', 'context: history reads the old item itself');
const rc = context(ex, ex.byId.get('@recurring'), { at: 'D1' });
ok(rc.item.at === 'D1' && rc.uses.map((u) => u.id).sort().join() === '@scheduler,@stack,@task-api' && rc.item.words < context(ex, ex.byId.get('@recurring')).item.words, 'context: the item at a depth, plus each use once');

// the MCP server answers over stdio, and the reader serves the model (both from the example)
const mcp = execFileSync('node', [path.join(HERE, 'anaxi-mcp.mjs'), '--dir', path.join(HERE, '..', 'example')], { encoding: 'utf8', input: [
  { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, { jsonrpc: '2.0', method: 'notifications/initialized' },
  { jsonrpc: '2.0', id: 2, method: 'tools/list' }, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'anaxi_gate', arguments: { id: '@recurring' } } },
  { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'anaxi_gate', arguments: { id: '@nope' } } }].map((m) => JSON.stringify(m)).join('\n') + '\n' })
  .trim().split('\n').map((l) => JSON.parse(l));
ok(mcp.length === 4 && mcp[0].result.serverInfo.name === 'anaxi', 'mcp: initialize (and no reply to a notification)');
ok(mcp[1].result.tools.some((t) => t.name === 'anaxi_context'), 'mcp: tools/list has anaxi_context');
ok(JSON.parse(mcp[2].result.content[0].text).ready === false, 'mcp: anaxi_gate answers');
ok(mcp[3].result.isError && /no item/.test(mcp[3].result.content[0].text), 'mcp: a bad id is a tool error, not a crash');
const mx = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
fs.cpSync(path.join(HERE, '..', 'example'), mx, { recursive: true });
const good = fs.readFileSync(path.join(mx, 'INDEX.md'), 'utf8');
fs.writeFileSync(path.join(mx, 'INDEX.md'), 'edited by hand\n');
const mcall = (args) => JSON.parse(JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi-mcp.mjs'), '--dir', mx], { encoding: 'utf8', input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'anaxi_index', arguments: args } })}\n` })).result.content[0].text);
ok(mcall({ check: true }).stale && !mcall({ check: true }).wrote && fs.readFileSync(path.join(mx, 'INDEX.md'), 'utf8') !== good, 'mcp: anaxi_index check reports a stale index and writes nothing');
ok(mcall({}).wrote && fs.readFileSync(path.join(mx, 'INDEX.md'), 'utf8') === good && !mcall({}).stale, 'mcp: anaxi_index regenerates the index');
fs.rmSync(mx, { recursive: true });
const rl = JSON.parse(JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi-mcp.mjs'), '--dir', path.join(HERE, '..', 'example')], { encoding: 'utf8', input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'anaxi_related', arguments: { id: '@task-api' } } })}\n` })).result.content[0].text);
ok(rl.role === 'shared' && rl.related.some((r) => r.kind === 'used-by' && r.id === '@recurring') && rl.related.some((r) => r.kind === 'changed-with' && r.id === '@recurring'), 'mcp: anaxi_related lists used-by and changed-with (a decision-log mention)');
ok(!rl.related.some((r) => r.kind === 'mentions' && r.id === '@recurring'), 'related: a decision-log mention is not an ordinary mention');
const mo = JSON.parse(JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi-mcp.mjs'), '--dir', path.join(HERE, '..', 'example')], { encoding: 'utf8', input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'anaxi_outline', arguments: { id: '@recurring', at: 'D2' } } })}\n` })).result.content[0].text);
ok(mo.outline.length > 2 && mo.outline.every((e) => e.link) && mo.questions.some((q) => !q.answered), 'mcp: anaxi_outline gives the sections with links, and the open questions');
const watch = spawn('node', [path.join(HERE, 'anaxi-watch.mjs'), '--dir', path.join(HERE, '..', 'example'), '--port', '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
const url = await new Promise((res) => { let out = ''; watch.stdout.on('data', (d) => { out += d; const m = out.match(/http:\/\/[^\s]+/); if (m) res(m[0]); }); setTimeout(() => res(null), 5000); });
const api = url && await fetch(`${url}api/model`).then((r) => r.json()).catch(() => null);
ok(api?.items?.length === ex.items.length && api.items.every((i) => Array.isArray(i.blocks)) && api.inactive.some((i) => i.id === '@polling-sync'), 'watch: /api/model serves the items with their blocks');
ok(url && (await fetch(url).then((r) => r.text())).includes('/app.js'), 'watch: serves the reader page');
const rel = (k) => api.items.concat(api.inactive).find((i) => i.key === k).related;
ok(rel('@scheduler').some((r) => r.key === '@recurring' && r.kind === 'used-by' && r.blocked) && rel('@recurring').some((r) => r.key === '@scheduler' && r.kind === 'uses' && r.level === 'D3'), 'watch: uses and used-by, both ways, with the level needed and whether it blocks');
ok(rel('@multi-calendar').some((r) => r.key === '@settings' && r.kind === 'mentions') && rel('@settings').some((r) => r.key === '@multi-calendar' && r.kind === 'mentioned-by'), 'watch: an @id in the text is a mention, both ways');
ok(rel('@polling-sync').some((r) => r.key === '@scheduler' && r.kind === 'superseded-by'), 'watch: superseded-by is a relation');
ok(rel('@recurring').some((r) => r.key === '@task-api' && r.kind === 'changed-with'), 'watch: changed-with goes both ways');
ok(api.files.includes('features/APPENDIX.md'), 'watch: the file list includes part files');
const apiRec = api.items.find((i) => i.id === '@recurring'), apiTask = api.items.find((i) => i.id === '@task-api');
ok(apiRec?.decisions && apiRec.decisions.open >= 1 && typeof apiRec.decisions.person === 'number' && typeof apiRec.decisions.pending === 'number' && Array.isArray(apiRec.codeExists) && apiTask?.build?.plan === 'recurring' && Array.isArray(apiRec.asBuilt) && api.settings.diagrams === true, `reader-visuals: /api/model items carry build, asBuilt, codeExists and decisions (${JSON.stringify({ d: apiRec?.decisions, c: apiRec?.codeExists, b: apiTask?.build })})`);
ok(apiRec.blocks.some((b) => b.kind === 'code' && b.text[0].trim() === '```mermaid' && b.text.some((l) => l.includes('participant A as @task-api'))), 'reader-visuals: a mermaid block is served unchanged, as a code block');
const ws = walkSteps('sequenceDiagram\n  participant J as Daily job (@recurring)\n  participant A as @task-api\n  J->>A: submit (@stack)\n  A-->>J: 201 created');
ok(ws?.kind === 'sequence' && ws.steps.length === 2 && JSON.stringify(ws.steps[0].items) === '["@recurring","@task-api","@stack"]' && ws.steps[1].text === '201 created', `system-view: a sequence diagram's messages are steps, each with the items it names (${JSON.stringify(ws)})`);
const wf = walkSteps('flowchart LR\n  A[@x signs up] --> B{@y checks} -->|ok| C[@z]\n  A -.-> C');
ok(wf?.kind === 'flowchart' && wf.steps.length === 3 && JSON.stringify(wf.steps.map((x) => x.items)) === '[["@x","@y"],["@y","@z"],["@x","@z"]]' && wf.steps[1].text === 'ok', `system-view: a flowchart's edges are steps, in order, chains split (${JSON.stringify(wf?.steps)})`);
ok(walkSteps('flowchart LR\n  A --> B') === null && walkSteps('pie\n  "a": 1') === null, 'system-view: a diagram that names no item, or another kind, is not a walk-through');
const apiWalk = (api.walks || []).find((w) => w.item === '@recurring');
ok(!(api.walks || []).some((w) => /sketch/i.test(w.title)), 'system-view: a diagram in the canvas is not a walk-through');
ok(apiWalk && apiWalk.kind === 'sequence' && apiWalk.steps.length === 4 && apiWalk.title === 'Proposed design' && /^features\/recurring-tasks\.md$/.test(apiWalk.file) && apiWalk.steps[0].items.includes('@task-api'), `system-view: /api/model has the walk-throughs (${JSON.stringify(api.walks?.map((w) => [w.file, w.line, w.title, w.steps.length]))})`);
ok(url && (await fetch(`${url}system.js`).then((r) => r.ok)), 'system-view: the reader serves system.js');
ok(url && (await fetch(`${url}vendor/mermaid.min.js`).then((r) => r.ok)) && (await fetch(`${url}diagrams.js`).then((r) => r.ok)), 'reader-visuals: the reader serves diagrams.js and the vendored Mermaid');
const role = (k) => api.items.find((i) => i.key === k).role;
ok(role('@stack') === 'foundation' && role('@task-api') === 'shared' && role('@recurring') === 'feature', 'watch: roles from the shared folder: foundation (uses nothing), shared, feature');
watch.kill();

// phase 2 (docs/design/phase-2): stages, the gate at commit, who decides, drift per part
ok(ex.byId.get('@recurring').stage === 'designing' && ex.byId.get('@task-api').stage === 'building' && ex.byId.get('@multi-calendar').stage === 'parked'
  && /3 ready · 1 building/.test(stageLine(ex)) && /runway 3/.test(stageLine(ex)), `stages: derived from the marks (${stageLine(ex)})`);
ok(fs.readFileSync(path.join(HERE, '..', 'example', 'INDEX.md'), 'utf8').includes(`**${stageLine(ex)}**`), 'stages: INDEX.md leads with the stage line');
const rw = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-')); fs.writeFileSync(path.join(rw, 'anaxi.json'), '{}');
fs.writeFileSync(path.join(rw, 'a.md'), `---\nanaxi: "@a"\ndepth: D1\nrisk: 2·1·1·1\n---\n# A\n**Why.** ${ten}\n\n**What.** ${ten}\n`);
const rwm = evaluate(loadConfig(rw));
ok(rwm.byId.get('@a').stage === 'designing' && rwm.nudges.some((n) => n.code === 'N28'), 'stages: runway 0 while an item is designing is one nudge (N28)');
fs.rmSync(rw, { recursive: true });
const p2 = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
fs.cpSync(path.join(HERE, '..', 'example'), p2, { recursive: true });
const rec = path.join(p2, 'features', 'recurring-tasks.md');
fs.writeFileSync(rec, fs.readFileSync(rec, 'utf8').replace('- [ ] D2 · Do paused', '- [ ] D1 · Does a paused series keep its history? → proposed: yes\n- [ ] D2 · Do paused'));
const g2 = (args, o = {}) => execFileSync('git', args, { cwd: p2, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', ANAXI_HOME: path.join(HERE, '..') }, stdio: ['ignore', 'pipe', 'pipe'], ...o });
g2(['init', '-q', '-b', 'main']); g2(['add', '-A']); g2(['commit', '-qm', 'start']);
const gf = (...a) => { try { return { code: 0, out: execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), 'gate-files', ...a], { cwd: p2, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; } };
fs.mkdirSync(path.join(p2, 'src', 'recurring'), { recursive: true }); fs.writeFileSync(path.join(p2, 'src', 'recurring', 'series.ts'), 'x');
fs.writeFileSync(path.join(p2, 'notes.txt'), 'x'); g2(['add', 'notes.txt']);
ok(gf('--staged').code === 0 && gf('--staged').out === '', 'gate at commit: a staged file no item plans says nothing');
g2(['add', '-A']);
const w = JSON.parse(gf('--staged', '--json').out);
ok(w.mode === 'warn' && w.held[0]?.items[0].id === '@recurring' && gf('--staged').code === 0, 'gate at commit: by default a held file is a warning, and the commit goes ahead');
const p2cfg = path.join(p2, 'anaxi.json'), p2cfg0 = fs.readFileSync(p2cfg, 'utf8');
fs.writeFileSync(p2cfg, JSON.stringify({ ...JSON.parse(p2cfg0), gate: { commit: 'block' } }));
ok(gf('--staged').code === 1 && /bypass: git commit --no-verify/.test(gf('--staged').out) && gf('src/recurring/series.ts').code === 1, 'gate at commit: "block" stops it, with the same reasons as the edit hook');
fs.copyFileSync(path.join(HERE, 'hooks', 'pre-commit'), path.join(p2, '.git', 'hooks', 'pre-commit')); fs.chmodSync(path.join(p2, '.git', 'hooks', 'pre-commit'), 0o755);
let blocked = false; try { g2(['commit', '-qm', 'held']); } catch { blocked = true; }
ok(blocked, 'gate at commit: the pre-commit hook runs it on a code-only commit');
g2(['checkout', '-qb', 'spike/try']);
ok(gf('--staged').code === 0 && /spike branch/.test(gf('--staged').out), 'gate at commit: spike branches are not checked');
g2(['checkout', '-q', 'main']);
fs.writeFileSync(p2cfg, p2cfg0);
let went = true; try { g2(['commit', '-qm', 'warned']); } catch { went = false; }
ok(went, 'gate at commit: in "warn" mode the commit goes through');
// who decides (@decided)
const preP = (tool_input, tool_name = 'Edit') => execFileSync('node', [path.join(HERE, '..', 'hooks', tool_name === 'Bash' ? 'before-bash.mjs' : 'before-edit.mjs')], { encoding: 'utf8', input: JSON.stringify({ cwd: p2, tool_name, tool_input }) });
const recE = (o, n) => preP({ file_path: 'features/recurring-tasks.md', old_string: o, new_string: n });
ok(warned(recE('- [ ] D1 · Does a paused', '- [x] D1 · Does a paused')) && /proposed/.test(recE('- [ ] D1 · Does a paused', '- [x] D1 · Does a paused')), 'decided: an agent ticking a person\'s question on a held item warns, and points to a proposal');
ok(recE('- [ ] D2 · Do paused', '- [x] D2 · Do paused') === '', 'decided: a question anyone decides (D2) can be ticked');
ok(warned(recE('- [ ] D1 · Does a paused', '- [ ] D1 · (decide: anyone) Does a paused')), 'decided: handing a person\'s question to anyone warns');
ok(warned(recE('## Open questions', '## Open questions\n\n- [x] D0 · Is it worth it? → yes')), 'decided: adding a person\'s question already answered warns');
ok(recE('- [ ] D1 · Does a paused series keep its history? → proposed: yes', '- [ ] D1 · Does a paused series keep its history? → proposed: yes, for a year') === '', 'decided: editing the proposal stays allowed');
ok(warned(preP({ file_path: 'anaxi.json', old_string: '"index": "INDEX.md"', new_string: '"index": "INDEX.md", "decideBy": { "D1": "anyone" }' })), 'decided: making held person decisions anyone\'s through settings warns');
ok(warned(preP({ command: 'node tools/anaxi-check.mjs decide @recurring 2 "yes"' }, 'Bash')) && preP({ command: 'node tools/anaxi-check.mjs decisions' }, 'Bash') === '', 'decided: an agent running anaxi-check decide is warned; decisions (the list) is fine');
const dec = (...a) => { try { return { code: 0, out: execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), 'decide', ...a], { cwd: p2, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; } };
const d1 = dec('@recurring', '2', '--accept', '--as', 'Tess');
ok(d1.code === 0 && /- \[x\] D1 · Does a paused series keep its history\? → decided: Tess \d{4}-\d{2}-\d{2}: yes$/m.test(fs.readFileSync(rec, 'utf8')), `decided: decide --accept records the proposal with who and when (${d1.out.trim().split('\n').pop()})`);
ok(answerLine('- [ ] D1 · Keep it? → proposed: yes, a year → answered in chat: Tess 2026-11-24: "yes (a year)" (to record)', 'yes, a year', 'Tess', '2026-11-30')
  === '- [x] D1 · Keep it? → decided: Tess 2026-11-24 (in chat): yes, a year; said: "yes (a year)"', 'decided: an answer given in the chat is recorded once, with its day and the person\'s words');
ok(chatAnswer('proposed: yes → answered in chat: Tess 2026-11-24: "ok"')?.rest === 'proposed: yes' && chatAnswer('proposed: yes') === null, 'decided: the proposal is read without the chat answer');
ok(dec('@recurring', '2', 'no', '--as', 'Tess').code === 1 && dec('@recurring', '9', 'no', '--as', 'Tess').code === 1, 'decided: an answered or missing question exits 1');
const d2 = dec('@recurring', '3', 'No, paused series are left out', '--as', 'Claude (agent)');
const pq = evaluate(loadConfig(p2));
ok(d2.code === 0 && !pq.nudges.some((n) => n.code === 'N29'), 'decided: an agent answering a question anyone decides is not called out');
fs.writeFileSync(rec, fs.readFileSync(rec, 'utf8').replace('decided: Tess', 'decided: Claude (agent)'));
const pm2 = evaluate(loadConfig(p2));
ok(pm2.nudges.some((n) => n.code === 'N29' && n.item === '@recurring') && decidedReport(pm2, [pm2.byId.get('@recurring')]).some((q) => q.flags.includes('agent-ticked')), 'decided: a person\'s question answered by an agent is called out (N29, agent-ticked), not blocked');
ok(decidedReport(pm2, [pm2.byId.get('@recurring')]).find((q) => q.n === 1)?.flags.includes('unrecorded'), 'decided: a ticked question with no name is "unrecorded"');
{ const wh = (...a) => execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), 'decisions', '--who', ...a, '--dir', pm2.cfg.root], { encoding: 'utf8' });
  const au = wh(), every = wh('--all');
  ok(/^\d+ of \d+ answers to check: .*unrecorded/.test(au) && au.split('\n').filter((l) => /#\d/.test(l)).every((l) => /^\S*(agent-ticked|agent-recorded|unrecorded)/.test(l.replace(/\x1b\[[0-9;]*m/g, ''))) && every.split('\n').filter((l) => /#\d/.test(l)).length >= au.split('\n').filter((l) => /#\d/.test(l)).length, `decisions --who: only the answers to check, one line each; --all lists every one (${au})`); }
fs.rmSync(p2, { recursive: true });
// the gate at commit is quick enough for every commit: 200 items, one staged file
const sp = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
fs.writeFileSync(path.join(sp, 'anaxi.json'), '{}');
for (let i = 0; i < 200; i++) fs.writeFileSync(path.join(sp, `i${i}.md`), `---\nanaxi: "@i${i}"\ndepth: D1\nrisk: 1·1·1·1\nbuilt: no\ncode: [src/i${i}/]\n---\n# Item ${i}\n**Why.** ${ten}\n\n**What.** ${ten}\n\n- [ ] D1 · Question ${i}? → proposed: yes\n`);
const gs = (args) => execFileSync('git', args, { cwd: sp, stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
gs(['init', '-q']); gs(['add', '-A']); gs(['commit', '-qm', 'x']);
fs.mkdirSync(path.join(sp, 'src', 'i7'), { recursive: true }); fs.writeFileSync(path.join(sp, 'src', 'i7', 'a.ts'), 'x'); gs(['add', '-A']);
const t0 = Date.now(); execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), 'gate-files', '--staged'], { cwd: sp, stdio: 'ignore' }); const ms = Date.now() - t0;
ok(ms < 1500, `gate at commit: 200 items in ${ms} ms (budget about 300 ms; this fails only past 1.5 s)`);
fs.rmSync(sp, { recursive: true });
// drift per part: a change elsewhere in a shared file doesn't count for an item whose part is one section of it
const pdir = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
const gd = (args, date) => execFileSync('git', args, { cwd: pdir, env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }, stdio: 'ignore' });
fs.writeFileSync(path.join(pdir, 'anaxi.json'), '{ "docs": ["items/*.md"] }'); fs.mkdirSync(path.join(pdir, 'items'));
fs.writeFileSync(path.join(pdir, 'items', 'p.md'), `---\nanaxi: "@p"\ndepth: D1\nrisk: 0·0·1·0\nbuilt: yes\ncode: [../p.js]\nparts: ["../SPEC.md#alpha (D1)"]\n---\n# P\n**Why.** ${ten}\n\n**What.** ${ten}\n`);
const spec = (a, b) => `# Spec\n\n## Alpha\n${a}\n\n## Beta\n${b}\n`;
fs.writeFileSync(path.join(pdir, 'SPEC.md'), spec('one', 'two')); fs.writeFileSync(path.join(pdir, 'p.js'), '1');
gd(['init', '-q']); gd(['add', '-A']); gd(['commit', '-qm', 'a'], '2026-10-01T10:00:00Z');
fs.writeFileSync(path.join(pdir, 'SPEC.md'), spec('one', 'two, changed')); gd(['add', '-A']); gd(['commit', '-qm', 'b'], '2026-10-03T10:00:00Z');
const pdN = () => evaluate(loadConfig(pdir)).nudges.filter((n) => n.item === '@p' && n.code === 'N23').length;
ok(pdN() === 0, 'drift: a change to another section of a shared file is not drift for this part');
fs.writeFileSync(path.join(pdir, 'SPEC.md'), spec('one, changed', 'two, changed'));
ok(pdN() === 1, 'drift: an uncommitted change to the part\'s own section is');
gd(['add', '-A']); gd(['commit', '-qm', 'c'], '2026-10-04T10:00:00Z');
ok(pdN() === 1, 'drift: and so is a committed one');
fs.rmSync(pdir, { recursive: true });

// build plans (@plan): beside the design, never read as design; progress per item; N30, N31
ok(ex.plans.length === 1 && ex.plans[0].name === 'recurring', 'plan: the example has its plan');
ok(!ex.all.some((it) => it.file.startsWith('plans/')) && !ex.untagged.some((u) => u.file.startsWith('plans/')), 'plan: plans are not read as design');
ok(ex.byId.get('@task-api').plan?.done === 6 && ex.byId.get('@task-api').plan?.total === 8, `plan: @task-api shows its slice's ticks (${JSON.stringify(ex.byId.get('@task-api').plan)})`);
const exo = order(['@recurring', '@scheduler', '@task-api'].map((i) => ex.byId.get(i)));
ok(exo.waves.map((w) => w.map((it) => it.id).join('+')).join(' → ') === '@task-api → @scheduler → @recurring' && exo.critical.length === 3, 'plan: the order follows uses:, with the critical path');
ok(criteria(ex, ex.byId.get('@recurring')).some((c) => c.text.startsWith('a weekly series created on Monday')) && !criteria(ex, ex.byId.get('@recurring')).some((c) => /^\[?@/.test(c.text)), 'plan: criteria are the acceptance lines, not the uses bullets');
const own0 = evaluate(loadConfig(path.join(HERE, '..')));
ok(criteria(own0, own0.byId.get('@build-state')).some((c) => c.text.startsWith('in a fixture plan')) && criteria(own0, own0.byId.get('@shared-hook')).some((c) => c.text.startsWith('a fresh clone')), 'plan: "Done when," and "Done when:" are criteria too');
const three = ['@task-api', '@scheduler', '@recurring'].map((i) => ex.byId.get(i));
ok(/^# Plan: \S.* and 2 more$/m.test(skeleton(ex, three, { gate: (it) => gate(ex, it) }).text) && /^# Plan: Mine$/m.test(skeleton(ex, three, { title: 'Mine', gate: (it) => gate(ex, it) }).text), 'plan: a plan over three items is titled by the first and a count, or --title');
const exs = skeleton(ex, [ex.byId.get('@recurring')], { gate: (it) => gate(ex, it), date: '2026-01-01' });
ok(exs.rel === 'plans/2026-01-01-recurring.md' && exs.text.includes('⏳ not ready') && /- \[ \] 🛑 gate/.test(exs.text), 'plan: the skeleton marks an unready item and ends its slice with a gate');
const pp = parsePlan('---\nplan: "x"\nstatus: active\n---\n# Plan\n## Slice 1 · @a A\n- [x] one\n  - [ ] sub\n```\n- [ ] in a fence\n```\n- [x] 🛑 gate unit: `t`\n## Notes\n- [ ] loose\n', 'plans/x.md');
ok(pp.open.map((t) => `${t.section}|${t.line}|${t.sub}`).join() === 'Slice 1 · @a A|8|true,Notes|14|false', `plan: open tasks keep their section and line (${JSON.stringify(pp.open)})`);
ok(pp.total === 4 && pp.done === 2 && pp.slices[0].total === 3 && pp.slices[0].gates.done === 1, `plan: tasks at any indent count, fenced ones don't (${pp.done}/${pp.total})`);
const pl = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
const pg = (args) => execFileSync('git', args, { cwd: pl, env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }, stdio: 'ignore' });
const pcli = (...a) => { try { return { code: 0, out: execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), ...a, '--dir', pl], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; } };
fs.writeFileSync(path.join(pl, 'anaxi.json'), '{ "plan": { "gates": { "unit": "npm test", "e2e": "npx playwright test" } } }');
const xdoc = (extra = '') => `---\nanaxi: "@x"\ndepth: D1\nrisk: 0·0·1·0\nbuilt: no\n---\n# X\n**Why.** ${ten}\n\n**What.** ${ten} Done when a user sees four occurrences.${extra}\n`;
fs.writeFileSync(path.join(pl, 'x.md'), xdoc());
pg(['init', '-q']); pg(['add', '-A']); pg(['commit', '-qm', 'a']);
const made = pcli('plan', 'new', '@x', '--name', 'xp');
const pf = fs.readdirSync(path.join(pl, 'plans'))[0];
ok(made.code === 0 && /^\d{4}-\d\d-\d\d-xp\.md$/.test(pf || ''), `plan new: writes plans/<day>-xp.md (${made.out})`);
const ptext = fs.readFileSync(path.join(pl, 'plans', pf), 'utf8');
ok(ptext.includes('- [ ] Write test: a user sees four occurrences') && ptext.includes('🛑 gate unit: `npm test`') && ptext.includes('🛑 gate e2e: `npx playwright test`'), 'plan new: criteria become test-first tasks; configured gates become breakpoints');
ok(pcli('plan', 'new', '@x', '--name', 'xp').code === 1, 'plan new: never overwrites a plan');
ok(!evaluate(loadConfig(pl)).untagged.some((u) => u.file.startsWith('plans/')) && !pcli('check').out.includes('plans/'), 'plan: with docs **/*.md, the plans folder is still not design');
ok(pcli('plan', 'new', '@nope').code === 1, 'plan new: an unknown item exits 1');
{ const o = pcli('plan', '--open').out, n = pcli('plan', 'xp').out, first = ptext.split('\n').findIndex((l) => /- \[ \]/.test(l)) + 1;
  ok(o.includes('Open (') && o.includes(`plans/${pf}:${first}`) && n.includes(`plans/${pf}:${first}`), 'plan --open and plan NAME list each open task with file:line');
  ok(o.includes("@x isn't built yet: it stays"), `plan --open: says what a slice's open tasks hold back (${o})`);
  ok(!pcli('plan').out.includes(`plans/${pf}:`) && pcli('plan', 'nope').code === 1, 'plan alone keeps the counts; an unknown plan name exits 1'); }
ok(!evaluate(loadConfig(pl)).nudges.some((n) => n.code === 'N30' || n.code === 'N31'), 'plan: a fresh plan has no nudges');
fs.writeFileSync(path.join(pl, 'plans', pf), ptext.replace(/- \[ \]/g, '- [x]'));
const pm3 = evaluate(loadConfig(pl));
ok(pm3.nudges.some((n) => n.code === 'N30' && n.item === '@x') && JSON.parse(pcli('plan', '--json').out).plans[0].done === JSON.parse(pcli('plan', '--json').out).plans[0].total, 'plan: all ticked while the item is not built is N30');
fs.writeFileSync(path.join(pl, 'x.md'), xdoc(' Changed.')); pg(['add', 'x.md']); pg(['commit', '-qm', 'b']);
ok(evaluate(loadConfig(pl)).nudges.some((n) => n.code === 'N31' && n.item === '@x'), 'plan: a design commit after the plan was made is N31');
fs.writeFileSync(path.join(pl, 'plans', pf), ptext.replace('status: active', 'status: dropped'));
ok(!evaluate(loadConfig(pl)).nudges.some((n) => n.code === 'N30' || n.code === 'N31') && !evaluate(loadConfig(pl)).byId.get('@x').plan, 'plan: a dropped plan says nothing');
fs.rmSync(pl, { recursive: true });
// build state from the plan (@build-state): derived, a verify task per slice, N38, N35, N25 while building, plan close
const bs = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
const bg = (args) => execFileSync('git', args, { cwd: bs, env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const bcli = (...a) => { try { return { code: 0, out: execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), ...a, '--dir', bs], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; } };
fs.writeFileSync(path.join(bs, 'anaxi.json'), '{}');
fs.writeFileSync(path.join(bs, 'x.md'), `---\nanaxi: "@x"\ndepth: D1\nrisk: 0·0·1·0\nbuilt: no\ncode: [src/x/]\n---\n# X\n**Why.** ${ten}\n\n**What.** ${ten}\n`);
fs.mkdirSync(path.join(bs, 'src', 'x'), { recursive: true }); fs.writeFileSync(path.join(bs, 'src', 'x', 'a.ts'), 'x\n');
bg(['init', '-q']); bg(['add', '-A']); bg(['commit', '-qm', 'a']);
const bsha = bg(['rev-parse', '--short', 'HEAD']).trim();
const bplan = path.join(bs, 'plans', '2026-01-01-bp.md');
const bp = (ticks) => { let n = 0; fs.writeFileSync(bplan, `---\nplan: "bp"\nitems: ["@x"]\nstatus: active\nmade: ${bsha}\n---\n# Plan: X\n## Slice 1 · @x One\n- [ ] a\n- [ ] b\n- [ ] 🛑 gate unit: \`t\`\n- [ ] ✓ verify @x: the code matches the design\n## Slice 2 · @x Two\n- [ ] c\n- [ ] ✓ verify @x: the code matches the design\n## Finish\n- [ ] 🛑 gate e2e: \`e\`\n`.replace(/- \[ \] (.*)/g, (m, t) => (ticks.includes(n++) ? `- [x] ${t}` : m))); };
fs.mkdirSync(path.dirname(bplan)); bp([0, 1]);
const bm1 = evaluate(loadConfig(bs)), bx = bm1.byId.get('@x');
ok(JSON.stringify(bx.build) === JSON.stringify({ plan: 'bp', slices: 2, done: 1, verified: 0, started: true }), `build-state: derived from the plan's ticks (${JSON.stringify(bx.build)})`);
ok(/▤ slices 1\/2 done, 0 verified · tasks \d+\/\d+/.test(bcli('status').out), 'build-state: status shows slices, verified and tasks, each named');
ok(bm1.nudges.some((n) => n.code === 'N38' && n.item === '@x' && /slice 1/.test(n.message)) && bm1.nudges.some((n) => n.code === 'N35' && /gate unit/.test(n.message)), 'build-state: a done slice not verified is N38; its unticked gate is N35');
fs.rmSync(path.join(bs, 'src', 'x'), { recursive: true });
ok(evaluate(loadConfig(bs)).nudges.some((n) => n.code === 'N25' && n.item === '@x'), 'build-state: a started item whose code is gone is N25, before built: is set');
fs.writeFileSync(path.join(bs, 'x.md'), fs.readFileSync(path.join(bs, 'x.md'), 'utf8').replace('code: [src/x/]', 'code: [src/x/, src/later/]'));
ok(!evaluate(loadConfig(bs)).nudges.some((n) => n.code === 'N25' && /later/.test(n.message)), 'build-state: a path a later slice creates (absent when the plan was made) is not N25');
fs.writeFileSync(path.join(bs, 'x.md'), fs.readFileSync(path.join(bs, 'x.md'), 'utf8').replace('code: [src/x/, src/later/]', 'code: [src/x/]'));
fs.mkdirSync(path.join(bs, 'src', 'x')); fs.writeFileSync(path.join(bs, 'src', 'x', 'a.ts'), 'x\n');
bp([0, 1, 2, 3]);
ok(!evaluate(loadConfig(bs)).nudges.some((n) => n.code === 'N38' || n.code === 'N35'), 'build-state: ticking the gate and verify clears N35 and N38');
const bdry = bcli('plan', 'close', 'bp', '--dry-run');
ok(bdry.code === 0 && /@x.*not verified/.test(bdry.out) && /built: no/.test(fs.readFileSync(path.join(bs, 'x.md'), 'utf8')), `build-state: plan close --dry-run says why an item is left, and writes nothing (${bdry.out.trim()})`);
bp([0, 1, 3, 4, 5]);
const bgate = bcli('plan', 'close', 'bp', '--dry-run').out;
ok(/@x.*gate not ticked: 🛑 gate unit/.test(bgate), `build-state: plan close leaves an item whose slice gate is not ticked, verified or not (${bgate.trim()})`);
bp([0, 1, 2, 3, 4, 5]);
ok(evaluate(loadConfig(bs)).nudges.some((n) => n.code === 'N35' && /e2e/.test(n.message)), 'build-state: the Finish gate is N35 once every slice is done');
const bopen = bcli('plan', 'close', 'bp', '--dry-run');
ok(/✓ @x/.test(bopen.out) && /stays active, finish gate not ticked/.test(bopen.out), `build-state: an open Finish gate keeps the plan active (${bopen.out.trim()})`);
bp([0, 1, 2, 3, 4, 5, 6]);
const bclose = bcli('plan', 'close', 'bp');
const bxdoc = fs.readFileSync(path.join(bs, 'x.md'), 'utf8');
ok(bclose.code === 0 && /^built: "?yes \(\d{4}-\d\d-\d\d\)"?$/m.test(bxdoc) && /^status: done$/m.test(fs.readFileSync(bplan, 'utf8')) && evaluate(loadConfig(bs)).byId.get('@x').built === 'yes', `build-state: plan close writes built: yes and status: done (${bclose.out.trim()})`);
ok(bcli('plan', 'close', 'nope').code === 1, 'build-state: plan close on an unknown plan exits 1');
const bsk = skeleton(ex, [ex.byId.get('@recurring')], { gate: (it) => gate(ex, it) }).text;
ok(/- \[ \] 🛑 gate[^\n]*\n- \[ \] ✓ verify @recurring: /.test(bsk), 'build-state: plan new ends each slice with a verify task, after its gate');
fs.rmSync(bs, { recursive: true });
// @build-state, drift and reminders: N31 ignores bookkeeping, plan reread, the slice-done reminder, the Stop hook
const dr = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
const dg = (args) => execFileSync('git', args, { cwd: dr, env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const dcli = (...a) => { try { return { code: 0, out: execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), ...a, '--dir', dr], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; } };
const dx = path.join(dr, 'x.md'), dplan = path.join(dr, 'plans', '2026-01-01-dp.md');
fs.writeFileSync(path.join(dr, 'anaxi.json'), '{ "hooks": { "stop": true } }');
fs.writeFileSync(dx, `---\nanaxi: "@x"\ndepth: D1\nrisk: 0·0·1·0\nbuilt: no\ncode: [src/x/]\n---\n# X\n**Why.** ${ten}\n\n**What.** ${ten}\n`);
dg(['init', '-q']); dg(['add', '-A']); dg(['commit', '-qm', 'a']);
const dmade = dg(['rev-parse', '--short', 'HEAD']).trim();
fs.mkdirSync(path.dirname(dplan));
fs.writeFileSync(dplan, `---\nplan: "dp"\nitems: ["@x"]\nstatus: active\nmade: ${dmade}\n---\n# Plan: X\n## Slice 1 · @x One\n- [ ] a\n- [ ] ✓ verify @x: the code matches the design\n## Found on the way\n`);
dg(['add', '-A']); dg(['commit', '-qm', 'plan']);
fs.writeFileSync(dx, fs.readFileSync(dx, 'utf8').replace('code: [src/x/]', 'code: [src/y/]').replace('built: no', 'built: no\nmade: x')); dg(['commit', '-qam', 'bookkeeping']);
ok(!evaluate(loadConfig(dr)).nudges.some((n) => n.code === 'N31'), 'build-state: a commit that only changes code:/built:/made: lines is not N31');
fs.writeFileSync(dx, `${fs.readFileSync(dx, 'utf8')}\n## As built\n- 2026-01-02 · abc1234 · slice 1: kept in y. Why: z\n`); dg(['commit', '-qam', 'as built']);
ok(!evaluate(loadConfig(dr)).nudges.some((n) => n.code === 'N31'), 'build-state: a commit that only adds an as-built note is not N31');
fs.writeFileSync(dx, fs.readFileSync(dx, 'utf8').replace('**What.** ', '**What.** Changed. ')); dg(['commit', '-qam', 'design']);
const d31 = evaluate(loadConfig(dr)).nudges.find((n) => n.code === 'N31');
ok(d31?.severity === 'warn' && /1 commit/.test(d31.message) && /plan reread dp/.test(d31.message), `build-state: a design commit is N31, warn while work is open, and says how to clear it (${d31?.message})`);
const drr = dcli('plan', 'reread', 'dp', '--note', 'open tasks still fit');
const dpt = fs.readFileSync(dplan, 'utf8');
ok(drr.code === 0 && new RegExp(`^made: ${dg(['rev-parse', '--short', 'HEAD']).trim()}$`, 'm').test(dpt) && /^- \d{4}-\d\d-\d\d · design re-read at \w+: open tasks still fit$/m.test(dpt) && !evaluate(loadConfig(dr)).nudges.some((n) => n.code === 'N31'), `build-state: plan reread moves made: to HEAD and notes it (${drr.out.trim()})`);
const dsid = `selftest-dr-${process.pid}`;
const dhook = (name, extra = {}) => execFileSync('node', [path.join(HERE, '..', 'hooks', name)], { encoding: 'utf8', input: JSON.stringify({ cwd: dr, session_id: dsid, tool_input: { file_path: dplan }, ...extra }) });
ok(dhook('after-edit.mjs') === '', 'build-state: no reminder while the slice has work open');
fs.writeFileSync(dplan, fs.readFileSync(dplan, 'utf8').replace('- [ ] a', '- [x] a'));
const drem = dhook('after-edit.mjs');
ok(/verify @x/.test(drem) && /anaxi_context @x/.test(drem) && dhook('after-edit.mjs') === '', `build-state: the slice-done reminder says verify once (${drem.trim().slice(0, 80)})`);
const dstop = dhook('stop.mjs');
ok(/"systemMessage"/.test(dstop) && /not verified/.test(dstop) && !/"decision"/.test(dstop) && dhook('stop.mjs') === '', `build-state: the Stop hook shows the person one line, once, and never blocks (${dstop.trim()})`);
fs.writeFileSync(path.join(dr, 'anaxi.json'), '{}');
ok(execFileSync('node', [path.join(HERE, '..', 'hooks', 'stop.mjs')], { encoding: 'utf8', input: JSON.stringify({ cwd: dr, session_id: `${dsid}-2` }) }) === '', 'build-state: the Stop hook is off unless hooks.stop is true');
ok(dcli('plan', 'reread', 'nope').code === 1, 'build-state: plan reread on an unknown plan exits 1');
for (const f of fs.readdirSync(os.tmpdir()).filter((f) => f.includes(dsid))) fs.rmSync(path.join(os.tmpdir(), f));
fs.rmSync(dr, { recursive: true });
// code roots (@code-roots): every file under a root has an owner (N33); an unowned file and a move are called out
const cr = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
const cg = (args) => execFileSync('git', args, { cwd: cr, env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const ccli = (...a) => { try { return { code: 0, out: execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), ...a, '--dir', cr], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: cr }) }; } catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; } };
fs.writeFileSync(path.join(cr, 'x.md'), `---\nanaxi: "@x"\ndepth: D1\nrisk: 0·0·1·0\nbuilt: yes\ncode: [src/x/]\n---\n# X\n**Why.** ${ten}\n\n**What.** ${ten}\n`);
for (const f of ['src/x/a.ts', 'src/y/new.ts', 'src/vendor/lib.ts', 'src/gen/out.ts']) { fs.mkdirSync(path.join(cr, path.dirname(f)), { recursive: true }); fs.writeFileSync(path.join(cr, f), 'x\n'); }
fs.writeFileSync(path.join(cr, '.gitignore'), 'src/gen/\n');
fs.writeFileSync(path.join(cr, 'anaxi.json'), '{}');
cg(['init', '-q']); cg(['add', '-A']); cg(['commit', '-qm', 'a']);
ok(!evaluate(loadConfig(cr)).nudges.some((n) => n.code === 'N33'), 'code-roots: with no roots, nothing changes');
fs.writeFileSync(path.join(cr, 'anaxi.json'), '{ "code": { "roots": ["src/"], "ignore": ["src/vendor/**"] } }');
const crm = evaluate(loadConfig(cr)), c33 = crm.nudges.filter((n) => n.code === 'N33');
ok(JSON.stringify(unmapped(crm)) === '["src/y/new.ts"]' && c33.length === 1 && /1 file/.test(c33[0].message) && c33[0].severity === 'warn', `code-roots: one N33 for the files under a root no item owns, minus code.ignore and git-ignored files (${JSON.stringify(unmapped(crm))})`);
ok(JSON.parse(ccli('check', '--json').out).unmapped?.[0] === 'src/y/new.ts' && /no item \(under a code root\)/.test(ccli('file', 'src/y/new.ts').out), 'code-roots: check --json lists them; file says no item');
const csid = `selftest-cr-${process.pid}`;
const chook = (name, ti) => execFileSync('node', [path.join(HERE, '..', 'hooks', name)], { encoding: 'utf8', input: JSON.stringify({ cwd: cr, session_id: csid, tool_name: name === 'before-bash.mjs' ? 'Bash' : 'Edit', tool_input: ti }) });
const cun = chook('after-edit.mjs', { file_path: path.join(cr, 'src/y/new.ts') });
ok(/belongs to no item/.test(cun) && /@x/.test(cun) && chook('after-edit.mjs', { file_path: path.join(cr, 'src/y/new.ts') }) === '' && chook('after-edit.mjs', { file_path: path.join(cr, 'src/vendor/lib.ts') }) === '', `code-roots: the edit hook says an unowned file belongs to no item, once, with nearby items (${cun.trim().slice(0, 90)})`);
const cmv = chook('before-bash.mjs', { command: 'git mv src/x src/feature/x' });
ok(/@x/.test(cmv) && /src\/feature\/x/.test(cmv) && !/"deny"/.test(cmv) && /@x/.test(chook('before-bash.mjs', { command: 'mv -f src/x/a.ts src/z.ts' })) && chook('before-bash.mjs', { command: 'mv src/y/new.ts src/z.ts' }) === '', 'code-roots: a move of a mapped path names its items, and never denies');
fs.writeFileSync(path.join(cr, 'anaxi.json'), '{ "code": { "roots": ["src/"], "ignore": ["src/vendor/**"], "unmapped": "block" } }');
ok(evaluate(loadConfig(cr)).nudges.find((n) => n.code === 'N33')?.severity === 'block', 'code-roots: code.unmapped sets the severity');
for (const f of fs.readdirSync(os.tmpdir()).filter((f) => f.includes(csid))) fs.rmSync(path.join(os.tmpdir(), f));
fs.rmSync(cr, { recursive: true });
// unblocks lists each item once, even through a uses: cycle
const cy = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
fs.writeFileSync(path.join(cy, 'anaxi.json'), '{}');
fs.writeFileSync(path.join(cy, 'c.md'), '## A\n> @a · depth: D0 → D1 · uses: @b\n\n- [ ] D1 · (decide: person) q?\n\n## B\n> @b · depth: D0 → D1 · uses: @a\n');
const cyo = openDecisions(evaluate(loadConfig(cy)));
ok(cyo.length && cyo.every((q) => new Set(q.unblocks).size === q.unblocks.length), `decisions: unblocks has no repeats through a cycle (${cyo.map((q) => q.unblocks.join(',')).join(' | ')})`);
fs.rmSync(cy, { recursive: true });
// answers given in the chat (@chat-answers): written by an agent, listed, recorded by the person in one command, N37
const ca = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
const cacli = (...a) => { try { return { code: 0, out: execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), ...a, '--dir', ca], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; } };
fs.writeFileSync(path.join(ca, 'anaxi.json'), '{}');
const caq = '- [ ] D1 · (decide: person) Keep a year? → proposed: yes, a year';
fs.writeFileSync(path.join(ca, 'x.md'), `---\nanaxi: "@x"\ndepth: D1\nrisk: 0·0·1·0\nbuilt: no\ncode: [src/x/]\n---\n# X\n**Why.** ${ten}\n\n**What.** ${ten}\n\n## Open questions\n\n${caq}\n- [ ] D1 · (decide: person) Weekly? → proposed: no\n- [ ] D2 · Where? → proposed: here → answered in chat: Tess 2026-11-24: "here"\n`);
const caE = execFileSync('node', [path.join(HERE, '..', 'hooks', 'before-edit.mjs')], { encoding: 'utf8', input: JSON.stringify({ cwd: ca, tool_name: 'Edit', tool_input: { file_path: 'x.md', old_string: caq, new_string: `${caq} → answered in chat: Tess 2026-11-24: "yes, a year"` } }) });
ok(!warned(caE), 'chat-answers: the edit hook lets an agent write a chat answer on a person\'s question of a held item');
// the agent records a person's answer given in the chat, with their words
const caHook = (name, ti) => execFileSync('node', [path.join(HERE, '..', 'hooks', name)], { encoding: 'utf8', input: JSON.stringify({ cwd: ca, tool_name: name === 'before-bash.mjs' ? 'Bash' : 'Edit', tool_input: ti }) });
const caTick = (said) => caHook('before-edit.mjs', { file_path: 'x.md', old_string: caq, new_string: `- [x] D1 · (decide: person) Keep a year? → decided: Tess 2026-11-24 (in chat): yes, a year${said}` });
const caRun = (cmd) => caHook('before-bash.mjs', { command: ['node tools/anaxi-check.mjs', cmd].join(' ') });
ok(!warned(caTick('; said: "yes, a year"')) && warned(caTick('')), 'chat-answers: an agent may record a person\'s answer from the chat, with their words; without the words it warns');
ok(!warned(caRun('decide --pending --accept')) && warned(caRun('decide @x 1 --accept')), 'chat-answers: an agent may run decide --pending --accept, and is warned on decide on one question');
fs.writeFileSync(path.join(ca, 'anaxi.json'), '{}');
fs.writeFileSync(path.join(ca, 'x.md'), fs.readFileSync(path.join(ca, 'x.md'), 'utf8').replace(caq, `${caq} → answered in chat: Tess 2026-11-24: "yes, a year"`));
const ca37 = evaluate(loadConfig(ca)).nudges.find((n) => n.code === 'N37');
ok(/^2 answers given in the chat wait to be recorded/.test(ca37?.message || ''), `chat-answers: N37 counts the waiting answers (${ca37?.message})`);
const capj = JSON.parse(cacli('decisions', '--pending', '--json').out);
ok(capj.pending.length === 2 && capj.pending[0].chat.quote === '"yes, a year"' && /2 answers/.test(cacli('decisions', '--pending').out), 'chat-answers: decisions --pending lists only chat answers, with the words');
const cadry = cacli('decide', '--pending', '--dry-run', '--as', 'Tess');
ok(cadry.code === 0 && /\(in chat\)/.test(cadry.out) && /answered in chat/.test(fs.readFileSync(path.join(ca, 'x.md'), 'utf8')), 'chat-answers: decide --pending --dry-run shows each line and writes nothing');
ok(cacli('decide', '--pending', '--as', 'Tess').code === 2, 'chat-answers: decide --pending needs --accept or --dry-run');
const caacc = cacli('decide', '--pending', '--accept', '--as', 'Tess'), caxt = fs.readFileSync(path.join(ca, 'x.md'), 'utf8');
ok(caacc.code === 0 && (caxt.match(/\(in chat\)/g) || []).length === 2 && /- \[ \] D1 · \(decide: person\) Weekly\?/.test(caxt) && !evaluate(loadConfig(ca)).nudges.some((n) => n.code === 'N37'), `chat-answers: decide --pending --accept records them all and N37 clears (${caacc.out.trim().split('\n').pop()})`);
const caB = execFileSync('node', [path.join(HERE, '..', 'hooks', 'before-bash.mjs')], { encoding: 'utf8', input: JSON.stringify({ cwd: ca, tool_name: 'Bash', tool_input: { command: ['node tools/anaxi-check.mjs', 'decide --pending --accept'].join(' ') } }) });
ok(!warned(caB), 'chat-answers: by default an agent runs decide --pending --accept itself');
fs.rmSync(ca, { recursive: true });
// as built (@as-built): notes where the build left the design, a record that isn't design
const ab = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
const abg = (args) => execFileSync('git', args, { cwd: ab, env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', ...(process.env.ABD ? { GIT_COMMITTER_DATE: process.env.ABD, GIT_AUTHOR_DATE: process.env.ABD } : {}) }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const abcli = (...a) => { try { return { code: 0, out: execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), ...a, '--dir', ab], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; } };
const abx = path.join(ab, 'x.md');
fs.writeFileSync(path.join(ab, 'anaxi.json'), '{}');
fs.writeFileSync(abx, `---\nanaxi: "@x"\ndepth: D1\nrisk: 0·0·1·0\nbuilt: no\ncode: [src/x/]\n---\n# X\n**Why.** ${ten}\n\n**What.** ${ten}\n`);
fs.mkdirSync(path.join(ab, 'src', 'x'), { recursive: true }); fs.writeFileSync(path.join(ab, 'src', 'x', 'a.ts'), 'x\n');
process.env.ABD = '2026-01-01T00:00:00'; abg(['init', '-q']); abg(['add', '-A']); abg(['commit', '-qm', 'a']);
const abmade = abg(['rev-parse', '--short', 'HEAD']).trim();
fs.mkdirSync(path.join(ab, 'plans'));
fs.writeFileSync(path.join(ab, 'plans', '2026-01-01-ap.md'), `---\nplan: "ap"\nitems: ["@x"]\nstatus: active\nmade: ${abmade}\n---\n# Plan: X\n## Slice 1 · @x One\n- [x] a\n- [x] ✓ verify @x: the code matches the design\n`);
abg(['add', '-A']); abg(['commit', '-qm', 'plan']);
const ab0 = evaluate(loadConfig(ab)).byId.get('@x');
fs.writeFileSync(abx, `${fs.readFileSync(abx, 'utf8')}\n## As built\n\n- 2026-11-30 · a1b2c3d · slice 1: tokens in the Keychain, not the settings file. Why: the extension reads them\n- a note with no day\n`);
process.env.ABD = '2026-01-02T00:00:00'; abg(['commit', '-qam', 'as built']); delete process.env.ABD;
const abm = evaluate(loadConfig(ab)), ab1 = abm.byId.get('@x');
ok(ab1.depthN === ab0.depthN && ab1.checklist.length === ab0.checklist.length && !abm.nudges.some((n) => ['N31', 'N23', 'N13', 'N05'].includes(n.code) && n.item === '@x'), `as-built: a note leaves depth, questions and drift unchanged (${abm.nudges.filter((n) => n.item === '@x').map((n) => n.code)})`);
ok(JSON.stringify(ab1.asBuilt[0]) === JSON.stringify({ day: '2026-11-30', sha: 'a1b2c3d', where: 'slice 1', text: 'tokens in the Keychain, not the settings file. Why: the extension reads them', line: ab1.asBuilt[0]?.line }) && ab1.asBuilt[1]?.day === null && ab1.asBuilt[1]?.text === 'a note with no day', `as-built: notes are parsed, and a line without a day is kept (${JSON.stringify(ab1.asBuilt)})`);
ok(/2 as built/.test(abcli('status').out) && JSON.parse(abcli('status', '--json').out).items[0].asBuilt.length === 2, 'as-built: status and JSON show the notes');
ok(/as built: 2026-11-30 · slice 1: tokens in the Keychain/.test(abcli('plan', 'close', 'ap', '--dry-run').out), 'as-built: plan close --dry-run lists the item\'s notes');
fs.rmSync(ab, { recursive: true });
// a pre-commit hook every clone shares (@shared-hook): anaxi-check truth, init writes the hook into the project
const sh = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
const shenv = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', ANAXI_HOME: path.join(HERE, '..') };
const shg = (args, dir = sh) => execFileSync('git', args, { cwd: dir, env: shenv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const shcli = (...a) => { try { return { code: 0, out: execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), ...a, '--dir', sh], { cwd: sh, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; } };
shg(['init', '-q', '-b', 'main']);
const shinit = execFileSync('bash', [path.join(HERE, 'anaxi-init.sh'), sh, '--no-vendor', '--no-skill', '--docs', '.'], { encoding: 'utf8', env: shenv });
const shhook = path.join(sh, 'tools', 'hooks', 'pre-commit');
ok(fs.existsSync(shhook) && shg(['config', 'core.hooksPath']).trim() === 'tools/hooks' && /git config core\.hooksPath tools\/hooks/.test(shinit), `shared-hook: init writes tools/hooks/pre-commit, sets core.hooksPath, and prints the line for other clones (${shinit.split('\n').find((l) => /hook/i.test(l))?.trim()})`);
fs.writeFileSync(path.join(sh, 'x.md'), `---\nanaxi: "@x"\ndepth: D1\nrisk: 0·0·1·0\nbuilt: yes\ncode: [src/x/]\n---\n# X\n**Why.** ${ten}\n\n**What.** ${ten}\n`);
fs.mkdirSync(path.join(sh, 'src', 'x'), { recursive: true }); fs.writeFileSync(path.join(sh, 'src', 'x', 'a.ts'), 'x\n');
fs.writeFileSync(path.join(sh, 'anaxi.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(sh, 'anaxi.json'), 'utf8')), code: { roots: ['src/'] } }));
shg(['add', '-A']); shg(['commit', '-qm', 'a']);
ok(shcli('truth').code === 0 && shcli('truth').out.trim() === '', 'shared-hook: truth says nothing when the docs describe the code');
fs.writeFileSync(path.join(sh, 'src', 'y.ts'), 'y\n');
fs.writeFileSync(path.join(sh, 'x.md'), fs.readFileSync(path.join(sh, 'x.md'), 'utf8').replace('code: [src/x/]', 'code: [src/x/, src/gone/]'));
const sht = shcli('truth');
ok(sht.code === 0 && /N25/.test(sht.out) && /N33/.test(sht.out), `shared-hook: truth reports a missing code path (N25) and an unowned file (N33), and warns by default (${sht.out.trim().replace(/\n/g, ' | ')})`);
shg(['add', 'src/y.ts']);
const shs = shcli('truth', '--staged');
ok(/N33/.test(shs.out) && !/N25/.test(shs.out), `shared-hook: --staged keeps to what is staged (${shs.out.trim()})`);
shg(['add', '-A']);
let shwent = true; try { shg(['commit', '-qm', 'warned']); } catch { shwent = false; }
ok(shwent, 'shared-hook: the hook warns, and the commit goes through');
fs.writeFileSync(path.join(sh, 'anaxi.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(sh, 'anaxi.json'), 'utf8')), gate: { truth: 'block' } }));
ok(shcli('truth').code === 1, 'shared-hook: gate.truth "block" makes truth exit 1');
fs.writeFileSync(path.join(sh, 'src', 'z.ts'), 'z\n'); shg(['add', '-A']);
let shblocked = false; try { shg(['commit', '-qm', 'blocked']); } catch { shblocked = true; }
ok(shblocked, 'shared-hook: with gate.truth "block", the shared hook refuses the commit');
const sh2 = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
shg(['init', '-q', '-b', 'main'], sh2); fs.mkdirSync(path.join(sh2, '.hooks')); fs.writeFileSync(path.join(sh2, '.hooks', 'pre-commit'), '#!/bin/sh\necho mine\n'); shg(['config', 'core.hooksPath', '.hooks'], sh2);
execFileSync('bash', [path.join(HERE, 'anaxi-init.sh'), sh2, '--no-vendor', '--no-skill', '--docs', '.'], { encoding: 'utf8', env: shenv });
execFileSync('bash', [path.join(HERE, 'anaxi-init.sh'), sh2, '--no-vendor', '--no-skill', '--docs', '.'], { encoding: 'utf8', env: shenv });
const sh2h = fs.readFileSync(path.join(sh2, '.hooks', 'pre-commit'), 'utf8');
ok(/^#!\/bin\/sh\necho mine\n/.test(sh2h) && (sh2h.match(/# >>> anaxi/g) || []).length === 1 && shg(['config', 'core.hooksPath'], sh2).trim() === '.hooks', 'shared-hook: a project\'s own hook keeps its lines, and gets one marked Anaxi block, even when init runs twice');
fs.rmSync(sh, { recursive: true }); fs.rmSync(sh2, { recursive: true });

// version pin (@version-pin): N39 when the running copy doesn't meet anaxi.json's range; init writes the pin
ok(satisfies('0.14.2', '>=0.14') && !satisfies('0.13.9', '>=0.14') && satisfies('0.14.0', '0.14.0') && !satisfies('0.14.1', '0.14') && satisfies('1.0.0', '>=0.14.3') && satisfies('1.0.0', 'x') === null, 'version-pin: >=X.Y[.Z] and exact X.Y.Z; anything else is unreadable');
const vp = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
const vcli = (...a) => { try { return execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), ...a, '--dir', vp], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return `${e.stdout}${e.stderr}`; } };
fs.writeFileSync(path.join(vp, 'a.md'), `---\nanaxi: "@a"\ndepth: D0\nrisk: 0·0·0·0\n---\n# A\n**Why.** ${ten}\n`);
fs.writeFileSync(path.join(vp, 'anaxi.json'), '{ "anaxi": ">=99.0" }');
const vm = evaluate(loadConfig(vp)), v39 = vm.nudges.find((n) => n.code === 'N39');
ok(v39 && vm.nudges[0] === v39 && v39.message.includes('>=99.0') && v39.message.includes(VERSION) && /marketplace update/.test(v39.message), `version-pin: an unmet pin is N39, first, naming both versions and how to update (${v39?.message})`);
ok(/warning this project expects Anaxi >=99\.0/.test(vcli('check')) && /N39/.test(vcli('nudges')) && /⚠️ this project expects/.test(vcli('status')), 'version-pin: check, nudges and status all say it');
fs.writeFileSync(path.join(vp, 'anaxi.json'), '{ "anaxi": ">=0.1" }');
ok(!evaluate(loadConfig(vp)).nudges.some((n) => n.code === 'N39'), 'version-pin: a met pin says nothing');
const vi = path.join(vp, 'new');
execFileSync('bash', [path.join(HERE, 'anaxi-init.sh'), vi, '--no-vendor', '--no-skill', '--no-hook'], { encoding: 'utf8' });
ok(JSON.parse(fs.readFileSync(path.join(vi, 'docs', 'design', 'anaxi.json'), 'utf8')).anaxi === `>=${VERSION.split('.').slice(0, 2).join('.')}`, 'version-pin: init writes >=major.minor of the copy that set it up');
fs.rmSync(vp, { recursive: true });

// doctor (@doctor): ! for no hook and no roots, ✗ and exit 1 for an unmet pin, all ✓ once set up
const doc0 = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
const docenv = { ...process.env, ANAXI_HOME: path.join(HERE, '..'), GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const docrun = (...a) => { try { return { code: 0, out: execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), 'doctor', ...a, '--dir', doc0], { encoding: 'utf8', env: docenv, stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; } };
execFileSync('git', ['init', '-q'], { cwd: doc0 });
fs.writeFileSync(path.join(doc0, 'anaxi.json'), '{ "anaxi": ">=99.0" }');
fs.writeFileSync(path.join(doc0, 'a.md'), `---\nanaxi: "@a"\ndepth: D0\nrisk: 0·0·0·0\ncode: [src/]\n---\n# A\n**Why.** ${ten}\n`);
fs.mkdirSync(path.join(doc0, 'src')); fs.writeFileSync(path.join(doc0, 'src', 'a.ts'), 'a\n');
const doc1 = docrun();
ok(doc1.code === 1 && /✗ pin/.test(doc1.out) && /! hook .*→ anaxi-init/.test(doc1.out) && /! code roots .*→ anaxi-check roots/.test(doc1.out), `doctor: an unmet pin is ✗ and exit 1; no hook and no roots are ! with their fix (${doc1.out})`);
fs.writeFileSync(path.join(doc0, 'anaxi.json'), JSON.stringify({ anaxi: '>=0.1', code: { roots: ['src'] } }));
execFileSync('bash', [path.join(HERE, 'anaxi-init.sh'), doc0, '--no-vendor', '--no-skill', '--docs', '.'], { encoding: 'utf8', env: docenv });
const doc2 = docrun(), doc2j = JSON.parse(docrun('--json').out);
ok(doc2.code === 0 && doc2j.checks.every((c) => c.level === 'ok') && doc2j.checks.length === 8, `doctor: everything set up is all ✓, exit 0 (${doc2.out})`);
fs.rmSync(doc0, { recursive: true });

// init on an existing project, and code roots suggested (@init-existing)
const ie = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
const ieenv = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
execFileSync('git', ['init', '-q'], { cwd: ie });
fs.writeFileSync(path.join(ie, 'anaxi.json'), '{ "docs": ["specs/**/*.md"] }');
fs.mkdirSync(path.join(ie, 'specs')); fs.writeFileSync(path.join(ie, 'specs', 'a.md'), `---\nanaxi: "@a"\ndepth: D0\n---\n# A\n**Why.** ${ten}\n`);
for (const f of ['src/a.ts', 'src/lib/b.ts', 'src/__tests__/a.test.ts', 'app/main.swift', 'docs/old.js', 'README.md']) { fs.mkdirSync(path.join(ie, path.dirname(f)), { recursive: true }); fs.writeFileSync(path.join(ie, f), 'x\n'); }
const ieout = execFileSync('bash', [path.join(HERE, 'anaxi-init.sh'), ie, '--plugin'], { encoding: 'utf8', env: ieenv });
ok(!fs.existsSync(path.join(ie, 'docs', 'design')) && /existing project/.test(ieout) && /anaxi-check/.test(fs.readFileSync(path.join(ie, 'tools', 'hooks', 'pre-commit'), 'utf8')), `init-existing: an existing project gets the hook and no docs/design (${ieout.split('\n').slice(0, 5).join(' | ')})`);
ok(/code\.roots: \["app","src"\]/.test(ieout) && /"\*\*\/__tests__\/\*\*"/.test(ieout), 'init-existing: init prints the roots it suggests');
const iecli = (...a) => execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), ...a, '--dir', ie], { encoding: 'utf8' });
const ier = JSON.parse(iecli('roots', '--json'));
ok(JSON.stringify(ier.roots) === '["app","src"]' && JSON.stringify(ier.ignore) === '["**/__tests__/**"]' && ier.counts.src === 2, `init-existing: roots skips docs/ and tests, and stops where a folder has code (${JSON.stringify(ier)})`);
iecli('roots', '--write');
const iej = JSON.parse(fs.readFileSync(path.join(ie, 'anaxi.json'), 'utf8'));
ok(JSON.stringify(iej.code) === '{"roots":["app","src"],"ignore":["**/__tests__/**"]}' && iej.docs[0] === 'specs/**/*.md', 'init-existing: roots --write adds code to anaxi.json and keeps the rest');
fs.writeFileSync(path.join(ie, 'anaxi.json'), JSON.stringify({ ...iej, code: { roots: ['src'] } }));
ok(/code\.roots is set: src/.test(iecli('roots')) && iecli('roots', '--if-unset') === '' && JSON.parse(iecli('roots', '--write', '--json')).set[0] === 'src' && JSON.parse(fs.readFileSync(path.join(ie, 'anaxi.json'), 'utf8')).code.roots.length === 1, 'init-existing: roots never replaces roots already set');
fs.writeFileSync(path.join(ie, 'tools', 'hooks', 'pre-commit'), '#!/bin/sh\n# Anaxi pre-commit hook\nnode mine.mjs\nnode "$home/tools/anaxi-check.mjs" gate-files --staged\n');
const iehook = execFileSync('bash', [path.join(HERE, 'anaxi-init.sh'), ie, '--plugin'], { encoding: 'utf8', env: ieenv });
ok(/node mine\.mjs/.test(fs.readFileSync(path.join(ie, 'tools', 'hooks', 'pre-commit'), 'utf8')) && /kept .*not truth --staged/.test(iehook), 'init-existing: a hook with Anaxi\'s lines but no markers is never rewritten, and init says what it lacks');
fs.rmSync(ie, { recursive: true });

// 0.15: draft first (@infer), decision rounds (@decision-round), upkeep (@upkeep), coverage (@adopt)
const sm = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-'));
const smenv = { ...process.env, GIT_AUTHOR_NAME: 'Tess', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 'Tess', GIT_COMMITTER_EMAIL: 't@t' };
execFileSync('git', ['init', '-q'], { cwd: sm }); execFileSync('git', ['config', 'user.name', 'Tess'], { cwd: sm });
const smw = (f, t) => { fs.mkdirSync(path.join(sm, path.dirname(f)), { recursive: true }); fs.writeFileSync(path.join(sm, f), t); };
smw('anaxi.json', JSON.stringify({ code: { roots: ['src'], ignore: ['**/tests/**'] } }));
smw('shared/stack.md', `---\nanaxi: "@stack"\ndepth: D1\nrisk: 0·0·0·0\n---\n# Stack\n**Why.** ${ten}\n**What.** TypeScript on Node, SQLite for storage. ${ten}\n- [x] D1 · (decide: person) Which store? → decided: Tess 2026-12-01: SQLite\n`);
const smx = `---\nanaxi: "@x"\ndepth: D0\nrisk: 1·1·1·1\ncode: [../src/x.ts]\n---\n# X\n**Why.** ${ten}\n## Questions\n- [ ] D1 · (decide: person) Who is it for? → proposed: solo users (from README.md)\n- [ ] D2 · Which database? → proposed: per @stack: SQLite\n- [ ] D2 · Retry policy?\n`;
smw('docs/x.md', smx);
smw('docs/z.md', `---\nanaxi: "@z"\ndepth: D0\nrisk: 1·1·1·1\n---\n# Z\n**Why.** ${ten}\n- [ ] D1 · (decide: person) Should the screen show a badge? → proposed: yes\n- [ ] D2 · Log format? → proposed: JSON lines\n`);
smw('src/x.ts', '// The x module: does the x thing for everyone.\nexport const x = 1;\n');
smw('src/y/y.ts', 'export const y = 1;\n'); smw('src/tests/x.test.ts', 'x\n'); smw('README.md', '# R\n');
execFileSync('git', ['add', '-A'], { cwd: sm }); execFileSync('git', ['commit', '-qm', 'i'], { cwd: sm, env: smenv });
const smcli = (...a) => { try { return { code: 0, out: execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), ...a, '--dir', sm], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; } };
const smi = JSON.parse(smcli('infer', '@x', '--json').out);
ok(smi.open.length === 3 && smi.open[0].decideBy === 'person' && smi.project[0]?.id === '@stack' && smi.project[0].answers[0].answer === 'SQLite' && smi.evidence.code[0]?.path === 'src/x.ts' && /x module/.test(smi.evidence.code[0].about) && smi.evidence.readme === 'README.md', `infer: open questions, project decisions and evidence (${JSON.stringify(smi).slice(0, 300)})`);
ok(smcli('heard', '@x', 'all').code === 2 && smcli('heard', '@x', '3', '--said', 'ok').code === 2, 'infer: heard needs the words, and refuses a question with no proposal');
const smd = smcli('heard', '@x', 'all', '--said', 'yes to both', '--dry-run');
ok(smd.code === 0 && /answered in chat: Tess/.test(smd.out) && fs.readFileSync(path.join(sm, 'docs/x.md'), 'utf8') === smx, 'infer: heard --dry-run shows the lines and writes nothing');
// the round: project first, numbered, kept in the git folder; answered after the lines moved
const smr = JSON.parse(smcli('round', '--json').out);
ok(smr.entries.length === 4 && smr.entries[0].theme === 'project' && smr.entries[0].item === '@x' && smr.entries[0].q === 2 && smr.unproposed.length === 1 && fs.existsSync(path.join(sm, '.git', 'anaxi-round.json')), `round: four entries, the project's first, one with no proposal (${smr.entries.map((e) => `${e.n}:${e.theme}:${e.item}#${e.q}`).join(' ')})`);
const two = smr.entries[1];
smw('docs/z.md', fs.readFileSync(path.join(sm, 'docs/z.md'), 'utf8').replace('# Z\n', '# Z\n\nA line that moves the questions down.\n'));
const smh = smcli('heard', '--round', 'all,-2', '--said', 'accept all except 2', '--record');
const smxt = fs.readFileSync(path.join(sm, 'docs/x.md'), 'utf8') + fs.readFileSync(path.join(sm, 'docs/z.md'), 'utf8');
ok(smh.code === 0 && (smxt.match(/\(in chat\): [^;]+; said: "accept all except 2"/g) || []).length === 3 && smxt.includes(`- [ ] ${two.level} · ${two.decideBy === 'person' ? '(decide: person) ' : ''}${two.text}`), `round: heard --round all,-2 records all but entry 2, after a line moved (${smh.out.split('\n').slice(-2).join(' ')})`);
const smbb = execFileSync('node', [path.join(HERE, '..', 'hooks', 'before-bash.mjs')], { encoding: 'utf8', input: JSON.stringify({ cwd: sm, tool_name: 'Bash', tool_input: { command: 'node tools/anaxi-check.mjs heard --round all --said "yes" --record' } }) });
ok(!warned(smbb), 'infer: the hook lets the agent record the person\'s reply with heard');
// upkeep: a stale index and a chat answer fixed; an unmapped file for the agent; the open decision for the person
smw('INDEX.md', 'old\n');
const smz = fs.readFileSync(path.join(sm, 'docs/z.md'), 'utf8').replace(/(\[ \] [^\n]*?→ proposed: [^\n]*)/, '$1 → answered in chat: Tess 2026-12-02: "yes"');
smw('docs/z.md', smz);
const smu0 = JSON.parse(smcli('upkeep', '--json').out);
ok(smu0.fixed.some((f) => f.code === 'N37' && !f.done) && smu0.fixed.some((f) => f.code === 'index' && !f.done) && smu0.agent.some((a) => a.code === 'N33') && smu0.agent.some((a) => a.code === 'infer') && fs.readFileSync(path.join(sm, 'INDEX.md'), 'utf8') === 'old\n', `upkeep: without --write it lists and changes nothing (${JSON.stringify(smu0).slice(0, 400)})`);
const smu = JSON.parse(smcli('upkeep', '--write', '--json').out);
ok(smu.fixed.find((f) => f.code === 'N37')?.done && fs.readFileSync(path.join(sm, 'INDEX.md'), 'utf8') !== 'old\n' && !/answered in chat/.test(fs.readFileSync(path.join(sm, 'docs/z.md'), 'utf8')) && smcli('index', '--check').code === 0, `upkeep --write records the chat answer and regenerates the index (${JSON.stringify(smu.fixed)})`);
ok(/^upkeep: \d+ routine for the agent · \d+ for the person/m.test(smcli('status', '--upkeep').out), 'upkeep: status --upkeep gives the hook its line');
// coverage
const smc = JSON.parse(smcli('coverage', '--json').out);
ok(smc.total === 2 && smc.covered === 1 && smc.folders.length === 1 && smc.folders[0].folder === 'src/y' && smc.folders[0].nearest[0] === '@x' && !smc.suggested, `coverage: covered/total, the uncovered folder, tests ignored (${JSON.stringify(smc)})`);
ok(smcli('coverage', '--since', 'nope').code === 2 && JSON.parse(smcli('coverage', '--since', 'HEAD', '--json').out).total === 0, 'coverage: --since keeps only files added since a commit');
smw('docs/x.md', fs.readFileSync(path.join(sm, 'docs/x.md'), 'utf8').replace('code: [../src/x.ts]', 'code: [../src/x.ts]\nsource: code'));
ok(JSON.parse(smcli('status', '--json').out).items.find((i) => i.id === '@x').source === 'code', 'adopt: source: code is read and shown');
fs.rmSync(sm, { recursive: true });

// 0.16 · the core (@core): one command, one version, the package's files
const ROOT = path.join(HERE, '..'), anaxi = (...a) => { try { return { code: 0, out: execFileSync('node', [path.join(HERE, 'anaxi.mjs'), ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (e) { return { code: e.status, out: e.stdout || '' }; } };
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
ok(pkg.version === JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8')).version && anaxi('--version').out.trim() === pkg.version, 'core: package.json and plugin.json carry one version, and anaxi --version prints it');
const exDir = path.join(ROOT, 'example');
const viaCheck = (() => { try { return execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), 'nudges', '--dir', exDir], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return e.stdout; } })();
ok(anaxi('nudges', '--dir', exDir).out === viaCheck && anaxi('nudges', '--dir', exDir).code === 1, 'core: anaxi <command> is anaxi-check <command>, exit code included');
ok(anaxi('gate', '@recurring', '--dir', exDir).code === 1 && anaxi('gate', '@task-api', '--dir', exDir).code === 0, 'core: exit codes pass through the dispatcher');
ok(/watch/.test(anaxi('help').out) && anaxi('--home').out.trim() === fs.realpathSync(ROOT), 'core: help lists the commands; --home prints the method folder');
let packed = null;
try { packed = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[0].files.map((f) => f.path); } catch {}
if (packed) ok(packed.includes('tools/anaxi.mjs') && packed.includes('skills/anaxi/SKILL.md') && packed.includes('METHOD.md') && packed.includes('.claude-plugin/plugin.json')
  && !packed.some((f) => /^(hooks|example|docs|archive|prototype)\//.test(f) || f === 'tools/release.sh' || f === 'tools/selftest.mjs'), 'core: the package holds the core, and not hooks/, the example, docs, release.sh or the self-test');

{ // 0.16 · adapters (@adapters): one guard for every agent; it warns, never refuses
const ad = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-ad-'));
fs.cpSync(exDir, ad, { recursive: true });
const guardRun = (kind, agent, ev) => execFileSync('node', [path.join(HERE, 'anaxi.mjs'), 'guard', kind, '--agent', agent], { encoding: 'utf8', input: JSON.stringify(ev) });
const said = (agent, out) => { if (!out) return ''; const j = JSON.parse(out); return agent === 'opencode' ? j.message : j.hookSpecificOutput?.additionalContext || ''; };
const heldEdit = {
  claude: { cwd: ad, tool_name: 'Write', tool_input: { file_path: 'src/recurring/series.ts', content: 'x' } },
  codex: { cwd: ad, tool_name: 'apply_patch', tool_input: { command: '*** Begin Patch\n*** Add File: src/recurring/series.ts\n+x\n*** End Patch\n' } },
  opencode: { cwd: ad, tool: 'write', input: { path: 'src/recurring/series.ts', content: 'x' } },
};
const heldOut = Object.fromEntries(Object.entries(heldEdit).map(([a, ev]) => [a, guardRun('edit', a, ev)]));
const heldSaid = Object.entries(heldOut).map(([a, o]) => said(a, o));
ok(heldSaid.every((t) => /@recurring/.test(t) && /going ahead of its design/.test(t)) && new Set(heldSaid).size === 1 && !Object.values(heldOut).some((o) => /permissionDecision|deny/.test(o)), `adapters: the same held edit warns with the same message in Claude Code, Codex and OpenCode, and none refuses (${JSON.stringify(heldOut).slice(0, 300)})`);
const freeEdit = { claude: { ...heldEdit.claude, tool_input: { file_path: 'src/elsewhere.ts', content: 'x' } }, codex: { ...heldEdit.codex, tool_input: { command: '*** Begin Patch\n*** Add File: src/elsewhere.ts\n+x\n*** End Patch' } }, opencode: { ...heldEdit.opencode, input: { path: 'src/elsewhere.ts', content: 'x' } } };
ok(Object.entries(freeEdit).every(([a, ev]) => guardRun('edit', a, ev) === ''), 'adapters: an edit nothing holds is silent in all three');
const adS = `ad${process.pid}${Date.now()}`, adE = (sid, f) => guardRun('edit', 'claude', { ...heldEdit.claude, session_id: sid, tool_input: { file_path: f, content: 'y' } });
ok(said('claude', adE(adS, 'src/recurring/series.ts')) && adE(adS, 'ios/Recurring/Picker.swift') === '' && said('claude', adE(`${adS}b`, 'ios/Recurring/Picker.swift')), 'adapters: the warning for the same items comes once per session');
const { patchFiles, bare } = await import('./lib/guard.mjs');
fs.writeFileSync(path.join(ad, 'p.txt'), 'one\ntwo\nthree\n');
const apf = patchFiles('*** Begin Patch\n*** Update File: p.txt\n@@\n one\n-two\n+TWO\n three\n*** Add File: n.txt\n+hi\n*** Delete File: gone.txt\n*** Update File: q.txt\n*** Move to: r.txt\n@@\n-nope\n+x\n*** End Patch', ad);
ok(apf.length === 5 && apf[0].path === 'p.txt' && apf[0].after === 'one\nTWO\nthree\n' && apf[1].after === 'hi\n' && apf[2].path === 'gone.txt' && apf[2].after === null && apf[3].after === null && apf[4].path === 'r.txt', `adapters: a Codex patch gives each file's path and new text; a hunk that doesn't apply, or a delete, gives the path alone (${JSON.stringify(apf)})`);
const rtDoc = fs.readFileSync(path.join(ad, 'features/recurring-tasks.md'), 'utf8');
ok(/marking it built/.test(said('codex', guardRun('edit', 'codex', { cwd: ad, tool_name: 'apply_patch', tool_input: { command: `*** Begin Patch\n*** Update File: features/recurring-tasks.md\n@@\n-built: no\n+built: yes\n*** End Patch` } }))) && /built: no/.test(rtDoc), 'adapters: a Codex patch to a doc is judged on its text after the patch');
const dec = (agent, command) => said(agent, guardRun('bash', agent, agent === 'opencode' ? { cwd: ad, tool: 'shell', input: { command } } : { cwd: ad, tool_name: 'Bash', tool_input: { command } }));
ok(['claude', 'codex', 'opencode'].every((a) => /decide/.test(dec(a, 'anaxi decide @recurring 2 "yes"')) && /decide/.test(dec(a, 'node tools/anaxi-check.mjs decide @recurring 2 yes'))), 'adapters: anaxi decide on one question warns, in both spellings, in every agent');
ok(dec('claude', 'echo "run anaxi decide @x 1 later"') === '' && dec('claude', "git commit -m 'anaxi-check decide is the person\\'s'") === '' && dec('claude', "cat <<'EOF' > n.md\nanaxi-check decide @x 1\nEOF") === '' && bare('a "b c" d') === 'a "" d', 'adapters: a command that only mentions decide (quoted, or in a heredoc) is silent');
const brCodex = JSON.parse(guardRun('brief', 'codex', { cwd: ad }));
ok(brCodex.hookSpecificOutput.hookEventName === 'SessionStart' && /anaxi status/.test(brCodex.hookSpecificOutput.additionalContext) && /^Anaxi project/.test(guardRun('brief', 'claude', { cwd: ad })), 'adapters: the brief, as SessionStart context for Codex and as text for Claude Code');
// the OpenCode plugin, with a stand-in for OpenCode: the note joins the tool's result; the brief goes in the system context
process.env.ANAXI_BIN = path.join(HERE, 'anaxi.mjs');
const ocPlugin = (await import(path.join(ROOT, 'adapters', 'opencode', 'anaxi.js'))).default;
const ocHooks = {};
await ocPlugin.setup({ location: { directory: ad }, tool: { hook: async (n, f) => { ocHooks[n] = f; } }, session: { hook: async (n, f) => { ocHooks[n] = f; } } });
const ocAfter = { id: 'c1', tool: 'write', status: 'completed', result: { content: [{ type: 'text', text: 'Wrote file' }] } };
await ocHooks['execute.before']({ id: 'c1', tool: 'write', sessionID: `oc${process.pid}${Date.now()}`, input: { path: 'src/recurring/series.ts', content: 'x' } });
await ocHooks['execute.after'](ocAfter);
const ocCtx = { sessionID: 's1', system: [] };
await ocHooks.context(ocCtx);
ok(ocPlugin.id === 'anaxi' && ocAfter.result.content.length === 2 && /@recurring/.test(ocAfter.result.content[1].text) && /^Anaxi project/.test(ocCtx.system[0]?.text || ''), 'adapters: the OpenCode plugin adds the warning to the tool result and the status to the system context');
delete process.env.ANAXI_BIN;
// anaxi init --agent: the files, merged into what's there, and a second run changes nothing
execFileSync('git', ['init', '-q'], { cwd: ad });
fs.writeFileSync(path.join(ad, 'opencode.json'), '{ "theme": "dark" }\n');
fs.mkdirSync(path.join(ad, '.codex')); fs.writeFileSync(path.join(ad, '.codex', 'config.toml'), 'model = "x"\n');
const initA = () => execFileSync('node', [path.join(HERE, 'anaxi.mjs'), 'init', ad, '--no-hook', '--no-vendor', '--no-skill', '--agent', 'codex,opencode'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const AGENT_FILES = ['.codex/hooks.json', '.codex/config.toml', '.opencode/plugins/anaxi.js', 'opencode.json', 'AGENTS.md', '.agents/skills/anaxi/SKILL.md'];
const snap = () => AGENT_FILES.map((f) => { try { return fs.readFileSync(path.join(ad, f), 'utf8'); } catch { return null; } });
const i1 = initA(), s1 = snap(), i2 = initA(), s2 = snap();
const ocj = JSON.parse(s1[3] || '{}');
ok(s1.every((x) => x != null) && /anaxi guard edit --agent codex/.test(s1[0]) && /model = "x"/.test(s1[1]) && /\[mcp_servers\.anaxi\]/.test(s1[1]) && ocj.theme === 'dark' && ocj.mcp?.servers?.anaxi?.command?.[0] === 'anaxi', `adapters: init --agent codex,opencode writes each agent's files and merges into existing JSON and TOML (${i1.split('\n').filter((l) => /codex|opencode|created|updated|kept|added|copied/.test(l)).join(' | ').slice(0, 500)})`);
ok(JSON.stringify(s1) === JSON.stringify(s2) && !/^\s+(created|updated|added|copied|linked)/m.test(i2.split('codex:')[1] || 'x'), `adapters: a second init --agent changes nothing (${i2.split('codex:')[1]})`);
const docA = execFileSync('node', [path.join(HERE, 'anaxi.mjs'), 'doctor', '--dir', ad], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).toString();
ok(/codex.*warns before edits/.test(docA) && /opencode.*warns before edits/.test(docA), `adapters: doctor has a line per agent set up (${docA})`);
ok(/unknown agent/.test((() => { try { initA.call(); execFileSync('node', [path.join(HERE, 'anaxi.mjs'), 'init', ad, '--no-hook', '--no-vendor', '--no-skill', '--agent', 'cursor'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return ''; } catch (e) { return e.stderr; } })()), 'adapters: an agent Anaxi doesn\'t know is an error');
fs.rmSync(ad, { recursive: true });
}

{ // 0.16 · setting up a machine (@setup-machine): scratch repos, --dry-run, --pull, run twice
const smf = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-sm-'));
const g = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const origin = path.join(smf, 'o.git'), seed = path.join(smf, 'seed'), F = path.join(smf, 'F');
g(smf, 'init', '-q', '--bare', origin); g(smf, 'clone', '-q', origin, seed);
fs.mkdirSync(path.join(seed, 'docs')); fs.writeFileSync(path.join(seed, 'docs', 'anaxi.json'), '{ "anaxi": ">=0.14", "docs": ["**/*.md"] }\n');
fs.writeFileSync(path.join(seed, 'f.txt'), '1\n'); g(seed, 'add', '-A'); g(seed, 'commit', '-qm', 'one'); g(seed, 'push', '-q', 'origin', 'HEAD');
fs.mkdirSync(F); for (const r of ['a', 'b', 'c']) g(F, 'clone', '-q', origin, r);
const gone = path.join(smf, 'gone.git'); g(smf, 'clone', '-q', '--bare', origin, gone); g(F, 'clone', '-q', gone, 'e'); fs.rmSync(gone, { recursive: true });
fs.mkdirSync(path.join(F, 'd')); g(path.join(F, 'd'), 'init', '-q');
const plain = path.join(smf, 'p.git'), pseed = path.join(smf, 'pseed'); g(smf, 'init', '-q', '--bare', plain); g(smf, 'clone', '-q', plain, pseed);
fs.writeFileSync(path.join(pseed, 'f.txt'), '1\n'); g(pseed, 'add', '-A'); g(pseed, 'commit', '-qm', 'one'); g(pseed, 'push', '-q', 'origin', 'HEAD');
g(F, 'clone', '-q', plain, 'n'); fs.writeFileSync(path.join(pseed, 'f.txt'), '2\n'); g(pseed, 'commit', '-qam', 'two'); g(pseed, 'push', '-q', 'origin', 'HEAD');
const nHead = g(path.join(F, 'n'), 'rev-parse', 'HEAD');
fs.mkdirSync(path.join(F, 'x', 'node_modules', 'z'), { recursive: true }); g(path.join(F, 'x', 'node_modules', 'z'), 'init', '-q');
fs.writeFileSync(path.join(seed, 'f.txt'), '2\n'); g(seed, 'commit', '-qam', 'two'); g(seed, 'push', '-q', 'origin', 'HEAD');
for (const r of ['a', 'b', 'c']) g(path.join(F, r), 'fetch', '-q');
fs.writeFileSync(path.join(F, 'b', 'f.txt'), 'mine\n');
fs.writeFileSync(path.join(F, 'c', 'mine.txt'), 'x\n'); g(path.join(F, 'c'), 'add', '-A'); g(path.join(F, 'c'), 'commit', '-qm', 'mine');
const setup = (...a) => { try { return { code: 0, out: execFileSync('bash', [path.join(HERE, 'setup-machine.sh'), ...a], { cwd: smf, encoding: 'utf8', env: { ...process.env, ANAXI_SETUP_NO_INSTALL: '1', ANAXI_BIN: path.join(HERE, 'anaxi.mjs') }, stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (e) { return { code: e.status, out: e.stdout || '' }; } };
const heads = () => ['a', 'b', 'c'].map((r) => g(path.join(F, r), 'rev-parse', 'HEAD')).join(' ');
const h0 = heads(), dry = setup('F', '--pull', '--dry-run');
const L = (re) => dry.out.split('\n').some((l) => re.test(l));
ok(L(/^✓ node/) && L(/^! F\/a .*doctor: \d+ to fix.*↓ would pull 1/) && L(/^! F\/b · not pulled: local changes/) && L(/^! F\/c · not pulled: diverged/) && L(/^· 2 other git repos without anaxi\.json, left alone/) && !/F\/d|F\/n/.test(dry.out) && !/node_modules/.test(dry.out) && dry.code === 1 && heads() === h0, `setup-machine: --dry-run says what it would do and touches nothing (${dry.out})`);
const run1 = setup('F', '--pull'), h1 = heads();
ok(/F\/a .*↓ pulled 1/.test(run1.out) && /F\/e .*fetch failed/.test(run1.out) && g(path.join(F, 'a'), 'rev-parse', 'HEAD') === g(seed, 'rev-parse', 'HEAD') && h1.split(' ')[1] === h0.split(' ')[1] && h1.split(' ')[2] === h0.split(' ')[2] && fs.readFileSync(path.join(F, 'b', 'f.txt'), 'utf8') === 'mine\n', `setup-machine: --pull fast-forwards the clean repo only (${run1.out})`);
const run2 = setup('F', '--pull');
ok(!/↓ pulled|would pull/.test(run2.out) && heads() === h1, `setup-machine: a second run pulls nothing (${run2.out})`);
ok(g(path.join(F, 'n'), 'rev-parse', 'HEAD') === nHead && !/F\/n/.test(run1.out) && !fs.existsSync(path.join(F, 'n', 'anaxi.json')), `setup-machine: a repo without anaxi.json is never pulled or set up, even with --pull (${run1.out})`);
const noNode = (() => { try { execFileSync('/bin/bash', [path.join(HERE, 'setup-machine.sh'), '--dry-run'], { cwd: smf, encoding: 'utf8', env: { PATH: '/usr/bin:/bin', HOME: smf }, stdio: ['ignore', 'pipe', 'pipe'] }); return { code: 0 }; } catch (e) { return { code: e.status, out: e.stdout }; } })();
if (!fs.existsSync('/usr/bin/node')) ok(noNode.code === 2 && /node: not found.*brew install node/.test(noNode.out), `setup-machine: no Node: says how to install it, and stops with 2 (${JSON.stringify(noNode)})`);
fs.rmSync(smf, { recursive: true });
}

{ // roots from a design folder: the whole repo is read, and the roots are relative to the folder anaxi.json is in
const rf = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-rf-'));
fs.mkdirSync(path.join(rf, 'docs', 'design'), { recursive: true }); fs.mkdirSync(path.join(rf, 'src'));
fs.writeFileSync(path.join(rf, 'docs', 'design', 'anaxi.json'), '{ "docs": ["**/*.md"] }\n'); fs.writeFileSync(path.join(rf, 'src', 'a.ts'), 'x\n');
execFileSync('git', ['init', '-q'], { cwd: rf });
const rfo = JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi.mjs'), 'roots', '--json', '--dir', rf], { encoding: 'utf8' }));
ok(JSON.stringify(rfo.roots) === '["../../src"]', `roots: with anaxi.json in docs/design, the repo's code is found, relative to that folder (${JSON.stringify(rfo)})`);
fs.rmSync(rf, { recursive: true });
}

{ // the tour (@onboard): one reading path, from the model; the brief leads with it; N41, N42
const tr = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-tour-'));
const D = path.join(tr, 'docs', 'design'), w = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const item = (id, { about = 'ui', uses = [], built = 'no', code = [], why = 'So people can do the thing they came for, without help.' } = {}) => `---\nanaxi: "${id}"\ndepth: D1\nrisk: 0·0·0·1\nabout: [${about}]\nuses: [${uses.map((u) => `"${u}"`).join(', ')}]\nbuilt: ${built}\ncode: [${code.join(', ')}]\n---\n# ${id.slice(1)} title\n\n**Why.** ${why}\n\n**What.** The ${id.slice(1)} part does one clear job for the people who use it. Done when it does.\n`;
w(path.join(D, 'anaxi.json'), '{ "docs": ["**/*.md"], "shared": "shared", "code": { "roots": ["../../src"] } }\n');
w(path.join(tr, 'README.md'), '# Demo\n\n![badge](x.svg)\n\nDemo plans your week around what matters.\n');
w(path.join(D, 'shared', 'base.md'), item('@base', { about: 'infra', built: 'yes', code: ['../../../src/base.ts'] }));
w(path.join(D, 'features', 'b.md'), item('@b', { uses: ['@a'] }));
w(path.join(D, 'features', 'a.md'), item('@a', { uses: ['@base'] }));
w(path.join(tr, 'src', 'base.ts'), 'x\n'); w(path.join(tr, 'src', 'extra', 'more.ts'), 'x\n'); w(path.join(tr, 'lib', 'x.ts'), 'x\n');
execFileSync('git', ['init', '-q'], { cwd: tr }); execFileSync('git', ['add', '-A'], { cwd: tr });
const ax = (...a) => execFileSync('node', [path.join(HERE, 'anaxi.mjs'), ...a, '--dir', tr], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const tj = JSON.parse(ax('tour', '--json'));
ok(tj.project.about === 'Demo plans your week around what matters.' && tj.project.from === 'README.md', `tour: the project in its README's words (${JSON.stringify(tj.project)})`);
ok(tj.groups[0].shared && tj.groups[0].items[0].id === '@base', 'tour: shared items come first');
const ui = tj.groups.find((g) => g.topic === 'ui');
ok(ui && ui.items.map((x) => x.id).join() === '@a,@b' && /one clear job/.test(ui.items[0].line), `tour: what others use comes before what uses it, each with its D1 line (${JSON.stringify(ui)})`);
ok(tj.code.roots.join() === 'src' && tj.code.files === 2 && tj.code.covered === 1 && tj.code.uncovered.join() === 'src/extra' && tj.code.outside.join() === 'lib', `tour: the code, covered, not covered and outside the roots (${JSON.stringify(tj.code)})`);
ok(tj.caution.filter((c) => c.kind === 'unbuilt').map((c) => c.id).sort().join() === '@a,@b' && tj.missing.includes('develop') && tj.missing.includes('walks'), `tour: what not to rely on, and what's missing (${JSON.stringify(tj.caution)})`);
const tt = ax('tour');
ok(['The parts, in reading order', 'How it works together', 'Where the code is', 'How to run it', "Don't rely on yet"].every((h, i, a) => tt.indexOf(`## ${h}`) >= 0 && (!i || tt.indexOf(`## ${h}`) > tt.indexOf(`## ${a[i - 1]}`))), 'tour: the text sections, in order');
ok(/- Nothing drifting/.test(tt), 'tour: says so when nothing drifts');
let bad = null; try { ax('tour', '--area', 'nope'); } catch (e) { bad = e; }
ok(bad?.status === 2 && /Topics: infra, ui/.test(bad.stderr), 'tour: an unknown area exits 2 and lists the topics');
ok(JSON.parse(ax('tour', '--json', '--area', 'ui')).groups.every((g) => g.topic === 'ui'), 'tour: --area narrows it to one topic');
ok(/^used directly by: @a$/m.test(ax('uses', '@base')), 'uses: a flat line of the items that use it directly, before the tree');
ok(/N42/.test(ax('nudges')) && !/N41/.test(ax('nudges')), 'tour: N42 without a Develop section; no N41 below five items with code');
// anaxi where (@code-map): the code that holds a text, its owners (the describing one first), and the design that quotes it
w(path.join(tr, 'src', 'base.ts'), 'x\nshow("Welcome Banner text")\nshow("welcome banner again")\nshow(\'it doesn\\\'t stop\')\n');
w(path.join(D, 'shared', 'base.md'), `${item('@base', { about: 'infra', built: 'yes', code: ['../../../src/base.ts'] })}\n**Contract.** The page says "Welcome Banner text".\n`);
{ const wj = JSON.parse(ax('where', 'welcome banner', '--json'));
  ok(wj.code.length === 1 && /src\/base\.ts$/.test(wj.code[0].file) && wj.code[0].lines.join() === '2,3' && wj.code[0].items[0] === '@base' && wj.design.some((d) => d.item === '@base' && d.section === 'Contract'), `where: code lines grouped by file with their owner, and the design section that quotes it (${JSON.stringify(wj)})`);
  ok(/src\/base\.ts:2 \(lines 2, 3\)\s+· described by @base/.test(ax('where', 'welcome banner')), 'where: the text form points at the file and says which item describes it');
  ok(JSON.parse(ax('where', "doesn't stop", '--json')).code[0]?.lines.join() === '4', 'where: matches through a quote escaped in the code');
  let none = null; try { ax('where', 'zz-nowhere-zz'); } catch (e) { none = e; }
  ok(none?.status === 1 && /Nowhere/.test(none.stdout), 'where: nothing found exits 1');
  const call = (name, args) => JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi-mcp.mjs'), '--dir', tr], { encoding: 'utf8', input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })}\n` })).result;
  const b = call('anaxi_batch', { calls: [{ tool: 'anaxi_where', args: { text: 'welcome banner' } }, { tool: 'anaxi_outline', args: { id: '@base' } }, { tool: 'anaxi_index' }, { tool: 'nope' }] }).content[0].text;
  ok(/^## 1\. anaxi_where/m.test(b) && /described by @base/.test(b) && /^## 2\. anaxi_outline/m.test(b) && /"item":"@base"/.test(b) && /anaxi_index can't run in a batch/.test(b) && /unknown tool nope/.test(b), `anaxi_batch: each call under its heading, compact JSON, writers and unknown tools refused in place (${b.slice(0, 300)})`);
  ok(call('anaxi_batch', { calls: Array.from({ length: 11 }, () => ({ tool: 'anaxi_tour' })) }).isError, 'anaxi_batch: at most 10 calls'); }
w(path.join(D, 'shared', 'base.md'), `${item('@base', { about: 'infra', built: 'yes', code: ['../../../src/base.ts'] })}\n**Develop.** (how to run it)\n`);
ok(/N42/.test(ax('nudges')), 'tour: a placeholder Develop section still counts as missing');
w(path.join(D, 'shared', 'base.md'), `${item('@base', { about: 'infra', built: 'yes', code: ['../../../src/base.ts'] })}\n**Develop.** Tests: \`make test\`.\n`);
const td = JSON.parse(ax('tour', '--json'));
ok(td.develop?.item === '@base' && /make test/.test(td.develop.text) && !/N42/.test(ax('nudges')), `tour: a shared item's Develop section is quoted, and N42 goes (${JSON.stringify(td.develop)})`);
for (const n of [1, 2, 3, 4]) w(path.join(D, 'features', `c${n}.md`), item(`@c${n}`, { built: 'yes', code: ['../../../src/base.ts'] }));
ok(/N41/.test(ax('nudges')), 'tour: N41 with five items with code and no walk-through');
w(path.join(D, 'features', 'flow.md'), `${item('@flow', { built: 'yes', code: ['../../../src/base.ts'] })}\n\`\`\`mermaid\nsequenceDiagram\n  participant A as @a\n  participant B as @base\n  A->>B: store it\n\`\`\`\n`);
ok(!/N41/.test(ax('nudges')) && JSON.parse(ax('tour', '--json')).walks.some((x) => x.items.includes('@base')), 'tour: a walk-through ends N41 and shows in the tour');
const brief = JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi.mjs'), 'guard', 'brief', '--agent', 'codex'], { encoding: 'utf8', input: JSON.stringify({ cwd: tr, session_id: 'tour' }) })).hookSpecificOutput.additionalContext;
ok(/Parts, in reading order:\n  shared: @base/.test(brief) && /Demo plans your week/.test(brief) && /New here\? anaxi tour/.test(brief) && /Not built, or not matching its design \(2 of/.test(brief) && !/\n🎯\s+@c1 /.test(brief), `tour: the brief leads with the orientation, then only the items that aren't built (${brief})`);
const mt = JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi-mcp.mjs'), '--dir', tr], { encoding: 'utf8', input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'anaxi_tour', arguments: { area: 'ui' } } })}\n` }));
ok(/^# .* · ui: a tour/.test(mt.result.content[0].text), 'tour: anaxi_tour over MCP, as text');
fs.rmSync(tr, { recursive: true });
}
ok(api?.tour?.groups?.length && api.tour.walks.length, 'tour: the reader\'s model carries the tour, for Start here');

{ // a stray anaxi.json above a repo never claims it: the search stops at the repo's root (@engine)
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-root-'));
  fs.writeFileSync(path.join(top, 'anaxi.json'), '{}'); fs.mkdirSync(path.join(top, 'repo', '.git'), { recursive: true }); fs.mkdirSync(path.join(top, 'repo', 'src'));
  ok(findRoot(path.join(top, 'repo', 'src')).file === null, 'findRoot: stops at the git root, so an anaxi.json above the repo is not this project\'s');
  fs.writeFileSync(path.join(top, 'repo', 'anaxi.json'), '{}');
  ok(findRoot(path.join(top, 'repo', 'src')).file === path.join(top, 'repo', 'anaxi.json'), 'findRoot: the repo\'s own anaxi.json is found from below');
  fs.rmSync(top, { recursive: true }); }

{ // upgrading a project (@upgrade): the changelog's For your project lists since the pin, old marks found, --done
  const { releases } = await import('./lib/upgrade.mjs');
  const rs = releases('## Unreleased\n### For your project\n- do: skip me\n## 0.9 · d\nintro\n### For your project\n- do: one\n  wrapped\n- old: `x` (N40)\n- optional: two\n### Changes\n- do: not this\n## 0.8 · d\n- nothing\n');
  ok(rs.length === 2 && rs[0].version === '0.9' && rs[0].lines.length === 3 && rs[0].lines[0].text === 'one wrapped' && rs[0].lines[1].code === 'N40' && rs[0].lines[2].kind === 'optional' && !rs[1].lines.length, `upgrade: releases() reads each release's For your project list and nothing else (${JSON.stringify(rs)})`);
  const up = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-up-'));
  const prev = `${VERSION.split('.')[0]}.${Math.max(14, +VERSION.split('.')[1] - 2)}`; // two releases back, so 0.16's old partly is in range
  fs.writeFileSync(path.join(up, 'anaxi.json'), `{\n  "anaxi": ">=${prev}",\n  "docs": ["**/*.md"]\n}\n`);
  fs.writeFileSync(path.join(up, 'c.md'), `---\nanaxi: "@c"\ndepth: D0\nrisk: 0·0·0·0\nbuilt: partly\n---\n# C\n**Why.** ${ten}\n`);
  const ucli = (...a) => { try { return execFileSync('node', [path.join(HERE, 'anaxi.mjs'), ...a, '--dir', up], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return `${e.stdout}${e.stderr}`; } };
  ok(evaluate(loadConfig(up)).nudges.some((n) => n.code === 'N43') && /⤴ this project is pinned to Anaxi >=/.test(ucli('status')), 'upgrade: N43 when the pin is older than the running version, at the head of status');
  const u = JSON.parse(ucli('upgrade', '--json'));
  ok(u.from === prev && u.releases.every((r) => r.version !== prev) && (u.releases.at(-1)?.version.startsWith(VERSION.split('.').slice(0, 2).join('.')) ?? true), `upgrade: the releases after the pin up to this one (${JSON.stringify(u.releases.map((r) => r.version))})`);
  const t = ucli('upgrade');
  if (u.releases.some((r) => r.lines.some((l) => l.code === 'N40'))) ok(/- old: `built: partly`[^\n]*\n  found: @c \(c\.md:\d+\)/.test(t), `upgrade: an old mark is found where it is (${t})`);
  ok(/When done: anaxi upgrade --done/.test(t), 'upgrade: says how to finish');
  const d = ucli('upgrade', '--done');
  ok(JSON.parse(fs.readFileSync(path.join(up, 'anaxi.json'), 'utf8')).anaxi === `>=${VERSION.split('.').slice(0, 2).join('.')}` && /"docs"/.test(fs.readFileSync(path.join(up, 'anaxi.json'), 'utf8')) && (u.pending.some((x) => x.code === 'N40') ? /still old: N40 on @c/.test(d) : !/still old/.test(d)), `upgrade --done: writes the running version's pin, only that key, and says what's still old (${d})`);
  ok(!evaluate(loadConfig(up)).nudges.some((n) => n.code === 'N43') && /Up to date/.test(ucli('upgrade')), 'upgrade: after --done, no N43 and nothing to do');
  fs.writeFileSync(path.join(up, 'anaxi.json'), '{}');
  ucli('upgrade', '--done');
  ok(JSON.parse(fs.readFileSync(path.join(up, 'anaxi.json'), 'utf8')).anaxi, 'upgrade --done: adds the pin to an anaxi.json with none');
  fs.rmSync(up, { recursive: true }); }

{ // other docs (@other-docs), one place per fact (N44, @one-place), the cost of a change (@change-cost)
  const od = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-od-'));
  const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: od, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const W = (f, t) => { fs.mkdirSync(path.dirname(path.join(od, f)), { recursive: true }); fs.writeFileSync(path.join(od, f), t); };
  g('init', '-q');
  W('docs/design/anaxi.json', '{ "docs": ["**/*.md"], "code": { "roots": ["../../src"] } }\n');
  const contract = 'The sync command writes every pending change to the server, retries three times with backoff, and records each failure in the outbox table with its error code and timestamp.';
  W('REF.md', `# Reference\n\n## Sync\n\n${contract}\n`);
  W('docs/design/sync.md', `---\nanaxi: "@sync"\ndepth: D3\nrisk: 0·0·0·0\nbuilt: yes\ncode: [../../src/sync.ts]\nparts:\n  - "../../REF.md#sync (D3)"\n---\n# Sync\n\n**Why.** ${ten}\n\n**What.** ${ten}\n\n**Shape.** ${ten}\n\n**Contract.** ${contract}\n`);
  W('docs/design/plain.md', `---\nanaxi: "@plain"\ndepth: D3\nrisk: 0·0·0·0\nparts:\n  - "../../REF.md#sync (D3)"\n---\n# Plain\n\n**Why.** ${ten}\n\n**What.** ${ten}\n\n**Shape.** ${ten}\n\n**Contract.** [REF.md](../../REF.md#sync).\n`);
  W('README.md', `# Demo\n\nThe demo app syncs a phone's notes. The outbox table keeps every failure. ${contract}\n`);
  W('guides/setup.md', '# Setting up\n\nRun make dev and open the app.\n\n## Troubleshooting\n\nIf the outbox table grows, check the network.\n');
  W('vendor/lib/anaxi.json', '{}'); W('vendor/lib/notes.md', '# Theirs\n\nThe outbox table here is another project.\n');
  W('node_modules/x/README.md', '# x\n\nThe outbox table.\n');
  W('tools/anaxi/tools/anaxi-check.mjs', '// a vendored copy\n'); W('tools/anaxi/QUICKSTART.md', '# Anaxi\n\nThe outbox table, in Anaxi\'s own manual.\n');
  W('src/sync.ts', 'export const sync = 1;\n');
  g('add', '-A'); g('commit', '-qm', 'one');
  W('src/sync.ts', 'export const sync = 2;\n'); g('commit', '-qam', 'code only');
  W('src/sync.ts', 'export const sync = 3;\n'); W('docs/design/sync.md', fs.readFileSync(path.join(od, 'docs/design/sync.md'), 'utf8') + '\nMore.\n'); g('commit', '-qam', 'code and design');
  const dd = path.join(od, 'docs', 'design');
  const oc = (...a) => { try { return execFileSync('node', [path.join(HERE, 'anaxi.mjs'), ...a, '--dir', dd], { cwd: od, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return `${e.stdout}${e.stderr}`; } };
  const wj = JSON.parse(oc('where', 'outbox table', '--json'));
  const of = wj.other.map((h) => h.file);
  ok(of.some((f) => f.endsWith('README.md')) && of.some((f) => f.endsWith('guides/setup.md')) && wj.other.find((h) => h.file.endsWith('setup.md')).section === 'Troubleshooting' && !of.some((f) => /vendor|node_modules|tools\/anaxi\/|REF\.md|sync\.md/.test(f)), `other docs: where lists them with their section, never the design, another project, a copy of Anaxi or node_modules (${JSON.stringify(of)})`);
  ok(/In other docs \(not part of the design: Anaxi reads it to point you there, and doesn't keep it up to date\):/.test(oc('where', 'outbox table')), 'other docs: where says they are not part of the design');
  const ol = JSON.parse(oc('outline', 'guides/setup.md', '--json'));
  ok(ol.other && ol.outline.map((e) => e.label).join() === 'Setting up,Troubleshooting' && /doesn't keep it up to date/.test(ol.note), `other docs: outline FILE outlines one, marked as not design (${JSON.stringify(ol)})`);
  const tj = JSON.parse(oc('tour', '--json'));
  ok(tj.others.some((d) => d.file === 'README.md' && d.title === 'Demo') && tj.others.some((d) => d.file === 'guides/setup.md') && /## Other docs/.test(oc('tour')), `other docs: the tour lists them (${JSON.stringify(tj.others)})`);
  const n44 = evaluate(loadConfig(dd)).nudges.filter((n) => n.code === 'N44');
  ok(n44.length === 1 && n44[0].item.includes('sync') && n44[0].ref === '../../REF.md' && /parts: \[\.\.\/\.\.\/REF\.md#sync\]/.test(n44[0].message), `one place: N44 when a contract restates its reference doc, none for one that links it or for other docs (${JSON.stringify(n44.map((n) => n.message))})`);
  const c = JSON.parse(oc('cost', '--json'));
  ok(c.all.changes === 3 && c.all.codeChanges === 3 && c.all.inStep === 2 && c.changes[0].files.design === 1 && c.changes[1].files.design === 0 && c.changes[2].files.design === 4 && c.changes[2].files.docs >= 2, `cost: files per change by kind, and code changes that kept the design in step (${JSON.stringify(c.all)} ${JSON.stringify(c.changes.map((x) => x.files))})`);
  ok(/2 of 3 changes to the code also changed the design/.test(oc('cost')) && /## Keeping it up\n- Per change, over the last 3:/.test(oc('tour')) && !/Keeping it up/.test(oc('tour', '--brief')), 'cost: the text, the tour line, and not in the brief');
  W('docs/design/anaxi.json', '{ "docs": ["**/*.md"], "other": false }\n');
  ok(!JSON.parse(oc('where', 'outbox table', '--json')).other.length, 'other docs: "other": false turns them off');
  fs.rmSync(od, { recursive: true }); }

{ // moving a design file isn't designing (@engine): a pure rename, staged or committed, raises no drift
  const mr = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-mv-'));
  const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: mr, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  g('init', '-q'); fs.mkdirSync(path.join(mr, 'old')); fs.mkdirSync(path.join(mr, 'src'));
  fs.writeFileSync(path.join(mr, 'anaxi.json'), '{ "docs": ["**/*.md"] }\n');
  fs.writeFileSync(path.join(mr, 'old', 'a.md'), `---\nanaxi: "@a"\ndepth: D1\nrisk: 0·0·0·0\nbuilt: yes (2000-01-01)\ncode: [../src/a.ts]\n---\n# A\n**Why.** ${ten}\n**What.** ${ten}\n`);
  fs.writeFileSync(path.join(mr, 'src', 'a.ts'), 'x\n');
  g('add', '-A'); g('commit', '-qm', 'one', '--date', '2000-01-01T00:00:00');
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--amend', '--no-edit', '--date', '2000-01-01T00:00:00'], { cwd: mr, env: { ...process.env, GIT_COMMITTER_DATE: '2000-01-01T00:00:00' }, stdio: 'ignore' });
  const drift = () => evaluate(loadConfig(mr)).nudges.some((n) => n.code === 'N23');
  ok(!drift(), 'move: no drift before the move');
  fs.mkdirSync(path.join(mr, 'new')); g('mv', 'old/a.md', 'new/a.md');
  ok(!drift(), 'move: a staged rename is not a design change');
  g('commit', '-qm', 'move');
  ok(!drift(), 'move: a committed rename is not a design change');
  fs.appendFileSync(path.join(mr, 'new', 'a.md'), '\nA real change.\n'); g('commit', '-qam', 'edit');
  ok(drift(), 'move: an edit after the move still is');
  fs.rmSync(mr, { recursive: true }); }

{ // keeping the design up (@drift-both, @code-map): the commit says when a built item's code changes without its design;
  // Codex and OpenCode hear which items a file belongs to before their first edit of it
  const ku = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-ku-'));
  const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: ku, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const W = (f, t) => { fs.mkdirSync(path.dirname(path.join(ku, f)), { recursive: true }); fs.writeFileSync(path.join(ku, f), t); };
  g('init', '-q');
  W('anaxi.json', '{ "docs": ["**/*.md"] }\n');
  const it = (id, code) => `---\nanaxi: "${id}"\ndepth: D1\nrisk: 0·0·0·0\nbuilt: yes (2026-01-01)\ncode: [${code}]\n---\n# ${id}\n**Why.** ${ten}\n**What.** ${ten}\n`;
  W('a.md', it('@a', 'src/a.ts, src/shared.ts')); for (const x of ['b', 'c', 'd']) W(`${x}.md`, it(`@${x}`, 'src/shared.ts'));
  W('src/a.ts', '1\n'); W('src/shared.ts', '1\n'); g('add', '-A'); g('commit', '-qm', 'one');
  const truth = () => JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), 'truth', '--staged', '--json', '--dir', ku], { encoding: 'utf8' })).behind;
  W('src/a.ts', '2\n'); g('add', '-A');
  let b = truth();
  ok(b.items.length === 1 && b.items[0].id === '@a' && b.items[0].checked === '2026-01-01', `keep up: staged code of a built item without its design is listed (${JSON.stringify(b)})`);
  ok(/anaxi: src\/a\.ts changes @a \(built, checked 2026-01-01\) without its design: if the design still holds, add "Anaxi: no-design-impact @a" to the commit message; else update a\.md/.test(execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), 'truth', '--staged', '--dir', ku], { encoding: 'utf8' })), 'keep up: one line, with the trailer and the doc to update');
  W('a.md', `${it('@a', 'src/a.ts, src/shared.ts')}\nChanged.\n`); g('add', '-A');
  ok(!truth().items.length, 'keep up: staging its design too says nothing');
  g('commit', '-qm', 'two'); W('src/shared.ts', '2\n'); g('add', '-A');
  b = truth();
  ok(!b.items.length && b.shared.length === 1 && b.shared[0].ids.length === 4, `keep up: a file in more than three built items is one shared line (${JSON.stringify(b)})`);
  W('anaxi.json', '{ "docs": ["**/*.md"], "gate": { "design": "off" } }\n');
  ok(!truth().shared.length, 'keep up: gate.design: "off" turns it off');
  W('anaxi.json', '{ "docs": ["**/*.md"] }\n');
  const edit = (agent, sid) => execFileSync('node', [path.join(HERE, 'anaxi.mjs'), 'guard', 'edit', '--agent', agent], { encoding: 'utf8', input: JSON.stringify(agent === 'opencode' ? { cwd: ku, session: sid, tool: 'edit', input: { filePath: 'src/a.ts' } } : { cwd: ku, session_id: sid, tool_name: 'Write', tool_input: { file_path: path.join(ku, 'src/a.ts'), content: '3\n' } }) });
  const sid = `ku${Date.now()}`;
  ok(/src\/a\.ts is part of the design of @a/.test(edit('codex', sid)) && edit('codex', sid) === '', 'keep up: Codex hears which items a file belongs to, once a session');
  ok(/is part of the design of @a/.test(edit('opencode', `${sid}o`)), 'keep up: OpenCode too');
  ok(edit('claude', `${sid}c`) === '', 'keep up: Claude Code hears it from its after-edit hook instead, not twice');
  fs.rmSync(ku, { recursive: true }); }

{ // drift in both directions (@drift-both): the code side since the item was checked, N26, verify, the bundle
  const dr = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-dr-'));
  const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dr, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const W = (f, t) => { fs.mkdirSync(path.dirname(path.join(dr, f)), { recursive: true }); fs.writeFileSync(path.join(dr, f), t); };
  const X = (...a) => { try { return { code: 0, out: execFileSync('node', [path.join(HERE, 'anaxi-check.mjs'), ...a, '--dir', dr], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; } };
  g('init', '-q');
  W('anaxi.json', '{ "docs": ["**/*.md"], "drift": true, "nudges": { "drift": { "commits": 3, "lines": 1000 } } }\n');
  const doc = (extra = '') => `---\nanaxi: "@r"\ndepth: D3\nrisk: 0·0·0·0\nbuilt: yes (2026-01-01)\ncode: [src/]\ncontract: [src/api.ts]\n---\n# R\n**Why.** ${ten}\n**What.** ${ten}\n**Shape.** ${ten}\n**Contract.** The API returns the list.${extra}\n`;
  W('r.md', doc()); W('src/a.ts', '0\n'); W('src/api.ts', '0\n'); g('add', '-A'); g('commit', '-qm', 'built');
  const n26 = () => evaluate(loadConfig(dr)).nudges.filter((n) => n.code === 'N26');
  ok(!n26().length && JSON.parse(X('drift', '@r', '--json').out).items[0].drift.side === 'none', 'drift: nothing moved since the check, nothing said');
  for (let i = 1; i <= 2; i++) { W('src/a.ts', `${i}\n`); g('commit', '-qam', `code ${i}`); }
  W('src/a.ts', '3\n'); g('commit', '-qam', 'rename only\n\nAnaxi: no-design-impact @r');
  let d = JSON.parse(X('drift', '@r', '--json').out).items[0].drift;
  ok(d.side === 'code' && d.code.commits === 2 && d.code.skipped.length === 1 && !d.over && !n26().length, `drift: commits counted, a no-design-impact commit left out, under the threshold no N26 (${JSON.stringify(d)})`);
  W('src/a.ts', '4\n'); g('commit', '-qam', 'code 4');
  const n = n26();
  ok(n.length === 1 && /code moved since checked 20\d\d-\d\d-\d\d: 3 commits, \+\d+ −\d+ in src\/a\.ts/.test(n[0].message) && /↯|Δ3c/.test(X('status').out), `drift: N26 past the threshold, and Δ3c↯ in status (${n[0]?.message})`);
  ok(X('drift', '--fail').code === 1 && X('drift').code === 0, 'drift: --fail exits 1 when an item is over');
  W('src/api.ts', '1\n'); g('commit', '-qam', 'api');
  ok(JSON.parse(X('drift', '@r', '--json').out).items[0].drift.code.contract.join() === 'src/api.ts', 'drift: a change to a contract: path is named');
  W('r.md', doc(' Now paged.')); g('commit', '-qam', 'design too');
  const both = evaluate(loadConfig(dr)).nudges.filter((x) => x.item && (x.code === 'N26' || x.code === 'N23'));
  ok(both.length === 1 && both[0].code === 'N26' && /design and code both changed/.test(both[0].message), `drift: both sides moved is one N26 (${JSON.stringify(both.map((x) => x.code))})`);
  const b = X('verify', '@r', '--bundle', '--words', '2000').out;
  ok(/^# Verify @r: R/.test(b) && /## The code since it was checked/.test(b) && /src\/api\.ts/.test(b) && /## The design since it was checked/.test(b) && /Now paged/.test(b) && /## What it must still do/.test(b) && /The API returns the list/.test(b) && /anaxi verify @r/.test(b), `verify --bundle: the drift, both diffs, the contract and what to do (${b.slice(0, 400)})`);
  const v = X('verify', '@r', '--by', 'agent');
  ok(v.code === 0 && /built: yes \(2026-01-01\) → built: yes \(\d{4}-\d\d-\d\d, agent\)/.test(v.out) && /built: yes \(\d{4}-\d\d-\d\d, agent\)/.test(fs.readFileSync(path.join(dr, 'r.md'), 'utf8')), `verify: writes the day, and that an agent checked (${v.out})`);
  ok(!evaluate(loadConfig(dr)).errors.length && evaluate(loadConfig(dr)).items[0].builtBy === 'agent', 'verify: (day, agent) reads back');
  g('commit', '-qam', 'verified');
  ok(!n26().length && JSON.parse(X('drift', '@r', '--json').out).items[0].drift.side === 'none', 'verify: the committed check is the new baseline');
  W('anaxi.json', '{ "docs": ["**/*.md"] }\n'); W('src/a.ts', '9\n'); for (let i = 0; i < 4; i++) { W('src/a.ts', `${9 + i}x\n`); g('commit', '-qam', `more ${i}`); }
  ok(!n26().length && JSON.parse(X('drift', '@r', '--json').out).items[0].drift.code.commits === 4, 'drift: off by default in the nudges, on request from drift');
  ok(X('verify', '@nope').code !== 0, 'verify: an unknown item fails');
  W('r.md', fs.readFileSync(path.join(dr, 'r.md'), 'utf8').replace(/built: yes \([^)]*\)/, 'built: partly (2026-01-01)'));
  const vp = X('verify', '@r');
  ok(vp.code === 0 && /built: partly \(\d{4}-\d\d-\d\d\)/.test(fs.readFileSync(path.join(dr, 'r.md'), 'utf8')), `verify: an old built: partly keeps its word, only the day changes (${vp.out})`);
  const mv = JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi-mcp.mjs'), '--dir', dr], { encoding: 'utf8', input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'anaxi_verify', arguments: { id: '@r', bundle: true } } })}\n` })).result.content[0].text;
  ok(/^# Verify @r/.test(mv), 'anaxi_verify: the bundle over MCP');
  fs.rmSync(dr, { recursive: true }); }

{ // the overseer's dry run (@overseer): jobs only for code that left its design behind, one shared job, the ledger, replay
  const ov = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-ov-'));
  const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: ov, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const W = (f, t) => { fs.mkdirSync(path.dirname(path.join(ov, f)), { recursive: true }); fs.writeFileSync(path.join(ov, f), t); };
  const D = (...a) => JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi-overseer.mjs'), '--dry', ...a, '--json', '--dir', ov], { encoding: 'utf8' }));
  g('init', '-q', '-b', 'main');
  W('anaxi.json', '{ "docs": ["**/*.md"], "nudges": { "drift": { "commits": 3, "lines": 1000 } } }\n');
  const doc = (id, code, extra = '') => `---\nanaxi: "${id}"\ndepth: D3\nrisk: 0·0·0·0\nbuilt: yes (2026-01-01)\ncode: [${code}]\n---\n# ${id}\n**Why.** ${ten}\n**What.** ${ten}\n**Shape.** ${ten}\n**Contract.** It works.${extra}\n`;
  W('r.md', doc('@r', 'src/r/, src/shared.ts')); for (const x of ['a', 'b', 'c', 'd']) W(`${x}.md`, doc(`@${x}`, `src/${x}.ts, src/shared.ts`));
  for (const f of ['src/r/one.ts', 'src/shared.ts', 'src/a.ts']) W(f, '0\n');
  g('add', '-A'); g('commit', '-qm', 'built');
  let r = D(); ok(!r.jobs.length && !r.held.length, `overseer --dry: nothing moved, no job (${JSON.stringify(r.jobs)})`);
  for (let i = 1; i <= 3; i++) { W('src/r/one.ts', `${i}\n`); W('r.md', doc('@r', 'src/r/, src/shared.ts', ` v${i}.`)); g('commit', '-qam', `r ${i} with its design`); }
  r = D(); ok(!r.jobs.length && r.skipped.some((x) => x.id === '@r' && /followed through/.test(x.why)), `overseer --dry: code changed with its design is followed through, no job (${JSON.stringify(r.skipped)})`);
  for (let i = 4; i <= 5; i++) { W('src/r/one.ts', `${i}\n`); g('commit', '-qam', `r ${i}`); }
  r = D(); ok(!r.jobs.length && r.skipped.some((x) => x.id === '@r' && /under the threshold/.test(x.why)), 'overseer --dry: two commits behind, under the threshold');
  W('src/r/one.ts', '6\n'); g('commit', '-qam', 'r 6\n\nAnaxi: no-design-impact @r');
  r = D(); ok(!r.jobs.length, 'overseer --dry: a no-design-impact commit is left out');
  W('src/r/one.ts', '7\n'); g('commit', '-qam', 'r 7');
  r = D(); const j = r.jobs.find((x) => x.id === '@r');
  ok(j && j.kind === 'item' && j.why === 'over' && j.code.commits === 3 && j.words.triage > 0 && j.words.agent > 0 && j.words.agent <= 3000, `overseer --dry: three commits behind is a job, with sizes (${JSON.stringify(j)})`);
  W('src/shared.ts', '1\n'); g('commit', '-qam', 'shared');
  r = D(); const sh = r.jobs.find((x) => x.kind === 'shared');
  ok(sh && sh.files.length === 1 && sh.files[0].file === 'src/shared.ts' && sh.ids.length === 5 && r.jobs.filter((x) => x.kind === 'shared').length === 1 && !r.jobs.some((x) => x.id === '@a'), `overseer --dry: a file in more than 3 built items is one shared job, not a job per item (${JSON.stringify(r.jobs.map((x) => x.id))})`);
  const { appendLedger } = await import('./lib/ledger.mjs');
  appendLedger(ov, [{ id: '@r', verdict: 'holds', sha: g('rev-parse', '--short', 'HEAD').trim() }]);
  r = D(); ok(!r.jobs.some((x) => x.id === '@r') && r.skipped.some((x) => x.id === '@r' && /already judged/.test(x.why)), `overseer --dry: the ledger's verdict stops a redo (${JSON.stringify(r.skipped)})`);
  W('src/r/one.ts', '8\n'); g('commit', '-qam', 'r 8');
  r = D(); ok(r.skipped.some((x) => x.id === '@r' && /under the threshold/.test(x.why)), 'overseer --dry: after a verdict, only newer commits count');
  const rp = D('--replay', '20');
  ok(rp.commits === 10 && rp.skipped.followed === 8 && rp.skipped.trailer === 1 && rp.jobs >= 1 && rp.sharedJobs >= 1 && rp.triageRuns >= 1, `overseer --replay: passes, jobs, followed through and left out (${JSON.stringify(rp)})`);
  const mo = JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi-mcp.mjs'), '--dir', ov], { encoding: 'utf8', input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'anaxi_overseer', arguments: { action: 'dry' } } })}\n` })).result.content[0].text;
  ok(/anaxi overseer --dry/.test(mo), `anaxi_overseer: the dry run over MCP (${mo.slice(0, 120)})`);
  const pr = execFileSync('node', [path.join(HERE, 'anaxi-overseer.mjs'), 'prompt', '@r', '--dir', ov], { encoding: 'utf8' });
  ok(/Edit only: r\.md/.test(pr) && /# Verify @r/.test(pr) && /anaxi verify @r --by agent/.test(pr), `overseer prompt @r: the job for the session's agent (${pr.slice(0, 160)})`);
  const txt = execFileSync('node', [path.join(HERE, 'anaxi.mjs'), 'overseer', '--dry', '--dir', ov], { encoding: 'utf8' });
  ok(/Would run|Nothing to do/.test(txt) && /Skipped \(no model run\)/.test(txt) && /Not enabled/.test(txt), `anaxi overseer --dry: the text (${txt.slice(0, 200)})`);
  fs.rmSync(ov, { recursive: true }); }

{ // one overseer pass (@overseer), with shell scripts as the model: triage, the agent's edit, the checks, the ledger
  const op = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-op-')), bin = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-opbin-'));
  const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: op, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const W = (f, t) => { fs.mkdirSync(path.dirname(path.join(op, f)), { recursive: true }); fs.writeFileSync(path.join(op, f), t); };
  const O = (...a) => { try { return JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi-overseer.mjs'), ...a, '--json', '--dir', op], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })); } catch (e) { return JSON.parse(e.stdout || '{}'); } };
  const script = (n, body) => { const f = path.join(bin, n); fs.writeFileSync(f, `#!/bin/sh\ncat >/dev/null\n${body}\n`); fs.chmodSync(f, 0o755); return f; };
  const triage = script('triage', 'printf "@r fact\\n@s holds\\n"');
  const good = script('good', 'printf "Uses one.ts.  → from code 2026-12-29\\n" >> r.md; echo "REASON: the file is one.ts now"');
  const bad = script('bad', 'echo x > other.md; echo "REASON: oops"');
  const whyEdit = script('why', 'sed -i.bak "s/^\\*\\*Why\\.\\*\\* .*/**Why.** Changed by the model./" r.md; rm -f r.md.bak; echo "REASON: rewrote the why"');
  const shapeEdit = script('shape', 'sed -i.bak "s/^\\*\\*Shape\\.\\*\\* .*/**Shape.** One file, one.ts, as the code is now./" r.md; rm -f r.md.bak; echo "REASON: the shape names one.ts"');
  const cfgJ = (agent) => W('anaxi.json', JSON.stringify({ docs: ['**/*.md'], nudges: { drift: { commits: 2, lines: 1000 } }, overseer: { enabled: true, triage, agent } }) + '\n');
  g('init', '-q', '-b', 'main'); cfgJ(good);
  const doc = (id, code) => `---\nanaxi: "${id}"\ndepth: D3\nrisk: 0·0·0·0\nbuilt: yes (2026-01-01)\ncode: [${code}]\n---\n# ${id}\n**Why.** ${ten}\n**What.** ${ten}\n**Shape.** ${ten}\n**Contract.** It works.\n`;
  W('r.md', doc('@r', 'src/r/')); W('s.md', doc('@s', 'src/s/')); W('src/r/one.ts', '0\n'); W('src/s/one.ts', '0\n');
  g('add', '-A'); g('commit', '-qm', 'built');
  for (let i = 1; i <= 2; i++) { W('src/r/one.ts', `${i}\n`); W('src/s/one.ts', `${i}\n`); g('commit', '-qam', `code ${i}`); }
  let r = O('--once');
  const up = () => g('log', '--format=%s', 'main..anaxi/upkeep').split('\n').filter(Boolean);
  ok(r.ok && r.jobs.length === 2 && r.jobs.find((j) => j.id === '@r')?.verdict === 'fact' && r.jobs.find((j) => j.id === '@s')?.verdict === 'holds', `overseer --once: triage sorts, the agent writes the fact, holds verifies (${JSON.stringify(r)})`);
  const rmd = g('show', 'anaxi/upkeep:r.md'), smd = g('show', 'anaxi/upkeep:s.md');
  ok(/→ from code 2026-12-29/.test(rmd) && /built: yes \(\d{4}-\d\d-\d\d, agent\)/.test(rmd) && /built: yes \(\d{4}-\d\d-\d\d, agent\)/.test(smd) && up().length === 2, `overseer --once: one commit per job on anaxi/upkeep, facts marked and verified (${up().join(' | ')})`);
  ok(!/→ from code/.test(fs.readFileSync(path.join(op, 'r.md'), 'utf8')) && !g('status', '--porcelain').trim(), 'overseer --once: the working tree is never touched');
  const led = g('log', 'refs/anaxi/overseer', '--format=%B');
  ok(/Anaxi-Overseer: @r fact/.test(led) && /Anaxi-Overseer: @s holds/.test(led), 'overseer --once: a verdict per job in the ledger');
  ok(!r.jobs.find((j) => j.id === '@s')?.landed && !/agent\)/.test(fs.readFileSync(path.join(op, 's.md'), 'utf8')) && g('log', '-1', '--format=%s').trim() === 'code 2', 'overseer --once: by default nothing lands on the followed branch by itself, holds included');
  const mh = O('merge', '--holds');
  ok(mh.merged?.[0]?.id === '@s' && mh.merged[0].ok && /built: yes \(\d{4}-\d\d-\d\d, agent\)/.test(fs.readFileSync(path.join(op, 's.md'), 'utf8')), `overseer merge --holds: the holds land when asked (${JSON.stringify(mh)})`);
  let rv = O('review');
  ok(rv.jobs.map((j) => j.id).join() === '@r' && rv.jobs[0].verdict === 'fact' && rv.jobs[0].from.length === 2 && /one\.ts now/.test(rv.jobs[0].reason), `overseer review: one line per waiting job, the landed holds gone (${JSON.stringify(rv.jobs)})`);
  const one = O('review', '@r');
  ok(/code 1/.test(one.codeStat) && /src\/r\/one\.ts/.test(one.codeStat) && /\+Uses one\.ts/.test(one.design), `overseer review @r: the code that moved it beside the design change (${JSON.stringify(one).slice(0, 300)})`);
  r = O('--once'); ok(r.ok && !r.jobs.length, `overseer --once: a second pass doesn't redo them (${JSON.stringify(r)})`);
  const dr0 = O('drop', '@r', '--why', 'not needed');
  ok(dr0.dropped?.[0]?.ok && !O('review').jobs.length && /Anaxi-Overseer: @r dropped/.test(g('log', 'refs/anaxi/overseer', '--format=%B')), `overseer drop: off the branch, in the ledger (${JSON.stringify(dr0)})`);
  const logf = path.join(op, '.git', 'anaxi-overseer.log'), lines = fs.readFileSync(logf, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  ok(lines.some((l) => l.tier === 'triage' && l.wordsIn > 0) && lines.some((l) => l.tier === 'agent' && l.id === '@r' && l.ok), 'overseer --once: every run is logged, with its words');
  { // the project's own pre-commit hook runs on the overseer's commits (a secret scan here), and its own check comes first
    W('.git/hooks/pre-commit', '#!/bin/sh\ngit diff --cached | grep -q "DO-NOT-COMMIT" && { echo "secret scan: blocked" >&2; exit 1; }\nexit 0\n'); fs.chmodSync(path.join(op, '.git/hooks/pre-commit'), 0o755);
    const hooked = script('hooked', 'printf "Uses DO-NOT-COMMIT here.  → from code 2026-12-29\\n" >> r.md; echo "REASON: the hook should stop this"');
    const keyed = script('keyed', 'printf "Set api_key = \\"Zx81Kq0Lp2Mn3Bv4Cx5Zq6Wr7\\" first.  → from code 2026-12-29\\n" >> r.md; echo "REASON: wrote a key"');
    for (const [agent, re, label] of [[hooked, /pre-commit hook refused/, 'the project\'s pre-commit hook refuses a job: rejected, nothing committed'], [keyed, /looks like a secret/, 'a made-up key in an edit is rejected before any commit']]) {
      cfgJ(agent); g('commit', '-qam', `agent ${label.slice(0, 10)}`);
      for (let i = 0; i < 2; i++) { W('src/r/one.ts', `${label.length}${i}\n`); g('commit', '-qam', `code for ${label.slice(0, 10)} ${i}`); }
      const before = g('rev-list', '--count', 'main..anaxi/upkeep').trim(); const rr = O('--once'), jr = rr.jobs?.find((j) => j.id === '@r');
      ok(jr?.verdict === 'rejected' && re.test(jr.reason) && g('rev-list', '--count', 'main..anaxi/upkeep').trim() === before && !/DO-NOT-COMMIT|Zx81Kq/.test(g('show', 'anaxi/upkeep:r.md')), `overseer: ${label} (${JSON.stringify(rr.jobs)})`);
    }
    fs.rmSync(path.join(op, '.git/hooks/pre-commit'));
  }
  cfgJ(bad); g('commit', '-qam', 'bad agent');
  for (let i = 3; i <= 4; i++) { W('src/r/one.ts', `${i}\n`); g('commit', '-qam', `code ${i}`); }
  r = O('--once'); const rj = r.jobs.find((j) => j.id === '@r');
  ok(rj && rj.verdict === 'rejected' && /outside the item: other\.md/.test(rj.reason) && !/other\.md/.test(g('ls-tree', '-r', '--name-only', 'anaxi/upkeep')), `overseer --once: an edit outside the item is rejected and nothing committed (${JSON.stringify(r.jobs)})`);
  cfgJ(whyEdit); g('commit', '-qam', 'why agent');
  for (let i = 31; i <= 32; i++) { W('src/r/one.ts', `${i}\n`); g('commit', '-qam', `code ${i}`); }
  r = O('--once'); ok(r.jobs.find((j) => j.id === '@r')?.verdict === 'rejected' && /changed the why \(D0\)/.test(r.jobs.find((j) => j.id === '@r').reason), `overseer: an edit to the why is rejected (${JSON.stringify(r.jobs)})`);
  cfgJ(shapeEdit); g('commit', '-qam', 'shape agent');
  for (let i = 33; i <= 34; i++) { W('src/r/one.ts', `${i}\n`); g('commit', '-qam', `code ${i}`); }
  r = O('--once'); ok(r.jobs.find((j) => j.id === '@r')?.ok && /One file, one\.ts/.test(g('show', 'anaxi/upkeep:r.md')), `overseer: an edit to the shape needs no marker (${JSON.stringify(r.jobs)})`);
  W('anaxi.json', JSON.stringify({ docs: ['**/*.md'], nudges: { drift: { commits: 2, lines: 1000 } }, overseer: { enabled: true } }) + '\n'); g('commit', '-qam', 'no agent');
  for (let i = 5; i <= 6; i++) { W('src/s/one.ts', `${i}\n`); g('commit', '-qam', `s ${i}`); }
  r = O('--once'); ok(!r.ok && /no model command/.test(r.error), `overseer --once: no agent command fails, logged (${r.error})`);
  cfgJ(good); g('commit', '-qam', 'good again');
  for (let i = 7; i <= 8; i++) { W('src/r/one.ts', `${i}\n`); g('commit', '-qam', `r ${i}`); }
  r = O('--once'); ok(r.jobs.find((j) => j.id === '@r')?.verdict === 'fact', `overseer --once: new code reopens a dropped item (${JSON.stringify(r.jobs)})`);
  W('notes.txt', 'x\n');
  const mg = O('merge', '@r', '--said', 'merge @r');
  ok(mg.merged?.[0]?.ok && /→ from code/.test(fs.readFileSync(path.join(op, 'r.md'), 'utf8')) && !g('status', '--porcelain', '--', 'r.md').trim() && /Merged on the person's word: "merge @r"/.test(g('log', '-1', '--format=%B')) && /Anaxi-Overseer: @r merged/.test(g('log', 'refs/anaxi/overseer', '--format=%B')) && !O('review').jobs.length, `overseer merge: onto the current branch, with the person's words, in the ledger (${JSON.stringify(mg)})`);
  r = O('--once'); ok(r.ok && !r.jobs.length, `overseer --once: nothing to redo after a merge (${JSON.stringify(r)})`);
  const { checkEdit, parseTriage } = await import('./lib/pass.mjs');
  ok(!fs.existsSync(path.join(op, '.git', 'anaxi-overseer', 'wt')), 'overseer: the worktree is outside .git, where agent CLIs refuse to write');
  const pt = parseTriage('- @a holds\n`@b` behavior\nnoise\nshared @c @d\n');
  ok(pt.verdicts.get('@a') === 'holds' && pt.verdicts.get('@b') === 'behaviour' && pt.shared.join() === '@c,@d', 'overseer: triage answers parse, loosely');
  fs.rmSync(op, { recursive: true }); fs.rmSync(bin, { recursive: true }); }

{ // turning the overseer on (@overseer): setup, the post-commit hook, kick and the debounce, doctor, the status and brief lines
  const os2 = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-os-'));
  const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: os2, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const W = (f, t) => { fs.mkdirSync(path.dirname(path.join(os2, f)), { recursive: true }); fs.writeFileSync(path.join(os2, f), t); };
  const O = (...a) => { const r = spawnSync('node', [path.join(HERE, 'anaxi-overseer.mjs'), ...a, '--dir', os2], { encoding: 'utf8' }); return { code: r.status, out: `${r.stdout}${r.stderr}` }; };
  const C = (...a) => { const r = spawnSync('node', [path.join(HERE, 'anaxi-check.mjs'), ...a, '--dir', os2], { encoding: 'utf8' }); return `${r.stdout}${r.stderr}`; };
  g('init', '-q', '-b', 'main'); W('anaxi.json', '{ "docs": ["**/*.md"] }\n');
  W('r.md', `---\nanaxi: "@r"\ndepth: D3\nrisk: 0·0·0·0\nbuilt: yes (2026-01-01)\ncode: [src/]\n---\n# R\n**Why.** ${ten}\n**What.** ${ten}\n**Shape.** ${ten}\n**Contract.** It works.\n`); W('src/a.ts', '0\n');
  g('add', '-A'); g('commit', '-qm', 'built');
  const { kick, overseerChecks, statusLine, briefLine, hookInstalled } = await import('./lib/oversee-setup.mjs');
  const cfgOf = () => loadConfig(os2);
  ok(kick(cfgOf()).why === 'not enabled' && !overseerChecks(cfgOf()).length && !statusLine(cfgOf()) && !briefLine(cfgOf()), 'overseer: off by default; nothing starts, nothing is said');
  const hookOff = spawnSync('sh', [path.join(HERE, 'hooks', 'post-commit')], { cwd: os2, encoding: 'utf8' });
  ok(hookOff.status === 0 && !hookOff.stdout && !hookOff.stderr, 'post-commit hook: exits at once, silently, when the overseer is off');
  let r = O('--setup', '--agent', 'sh -c "cat >/dev/null"', '--ci', 'github');
  const j = JSON.parse(fs.readFileSync(path.join(os2, 'anaxi.json'), 'utf8'));
  ok(r.code === 0 && j.overseer.enabled === true && j.overseer.agent === 'sh -c "cat >/dev/null"' && j.docs.length === 1 && hookInstalled(cfgOf()) && fs.existsSync(path.join(os2, '.github', 'workflows', 'anaxi-overseer.yml')) && /What it would have done here/.test(r.out), `overseer --setup: settings, the hook, the CI workflow, then the replay (${r.out.slice(0, 400)})`);
  const hk = fs.readFileSync(path.join(os2, '.git', 'hooks', 'post-commit'), 'utf8');
  { const { installHook, hookState } = await import('./lib/oversee-setup.mjs'), hf = path.join(os2, '.git', 'hooks', 'post-commit');
    fs.writeFileSync(hf, '#!/bin/sh\necho mine\nexit 0\n# >>> anaxi overseer (old)\nold block\n# <<< anaxi overseer\n');
    ok(hookState(cfgOf()) === 'unreachable', 'doctor: an overseer block after the hook\'s exit 0 is unreachable');
    installHook(cfgOf()); const t2 = fs.readFileSync(hf, 'utf8');
    ok(hookState(cfgOf()) === 'ok' && t2.indexOf('>>> anaxi overseer') < t2.indexOf('echo mine') && /\n\(\n[\s\S]*\n\) \|\| true\n# <<< anaxi overseer/.test(t2) && !/old block/.test(t2) && /exit 0\n?$/.test(t2), `overseer --setup: the block moves to the top, in a subshell, before the project's exit 0 (${t2.slice(0, 200)})`);
    const ran = spawnSync('sh', [hf], { cwd: os2, encoding: 'utf8', env: { ...process.env, ANAXI_OVERSEER: '1' } }); // its own lines only: no pass started ok(ran.status === 0 && /mine/.test(ran.stdout), 'post-commit: the project\'s own lines still run after the overseer\'s block');
    fs.writeFileSync(hf, hk); }
  O('--setup', '--agent', 'sh -c "cat >/dev/null"'); ok(fs.readFileSync(path.join(os2, '.git', 'hooks', 'post-commit'), 'utf8') === hk && (hk.match(/>>> anaxi overseer/g) || []).length === 1, 'overseer --setup: run twice, the hook block is written once');
  ok(/ANTHROPIC_API_KEY/.test(fs.readFileSync(path.join(os2, '.github', 'workflows', 'anaxi-overseer.yml'), 'utf8')) && !/sk-/.test(fs.readFileSync(path.join(os2, '.github', 'workflows', 'anaxi-overseer.yml'), 'utf8')), 'overseer --setup --ci github: names the secret, never a key');
  g('checkout', '-qb', 'feature');
  ok(/it follows main/.test(kick(cfgOf()).why || ''), 'overseer: a commit on another branch starts nothing');
  g('checkout', '-q', 'main');
  W('anaxi.json', JSON.stringify({ docs: ['**/*.md'], overseer: { enabled: true, agent: 'no-such-model-cli -p', debounce: '1s' } }) + '\n'); g('add', '-A'); g('commit', '-qm', 'setup');
  let ch = overseerChecks(cfgOf());
  ok(ch.some((c) => c.level === 'fail' && /no-such-model-cli.*isn't on PATH/.test(c.text)), `doctor: a model command that isn't installed (${JSON.stringify(ch)})`);
  for (let i = 1; i <= 5; i++) { W('src/a.ts', `${i}\n`); g('commit', '-qam', `code ${i}`); }
  const k = kick(cfgOf()); // the hook already started one on these commits: then this one only stamps
  let lg = ''; for (let i = 0; i < 120 && !/"ok":false/.test(lg); i++) { spawnSync('sleep', ['0.25']); try { lg = fs.readFileSync(path.join(os2, '.git', 'anaxi-overseer.log'), 'utf8'); } catch {} }
  ok((k.started || /a pass is waiting/.test(k.why)) && /"ok":false,"error":"triage: /.test(lg) && !/index file open failed/.test(lg), `overseer: a commit (the hook) starts a pass in the background after the debounce, and its failure is logged (${JSON.stringify(k)} ${lg.slice(-300)})`);
  ch = overseerChecks(cfgOf());
  ok(ch.some((c) => c.level === 'fail' && /the last pass failed/.test(c.text)) && /the last pass failed/.test(briefLine(cfgOf()) || '') && /overseer: 0 waiting · \d+ of 20 runs today · last pass \d\d:\d\d failed/.test(statusLine(cfgOf()) || ''), `doctor, the brief and status say a failed pass once (${JSON.stringify(ch)} | ${briefLine(cfgOf())} | ${statusLine(cfgOf())})`);
  { const st = C('status'), dc = C('doctor'); ok(/overseer: 0 waiting .* failed/.test(st) && /overseer +the last pass failed/.test(dc), `status and doctor show it (${st.slice(0, 300)} | ${dc.split('\n').filter((l) => /overseer/.test(l)).join(' / ')})`); }
  fs.rmSync(os2, { recursive: true }); }

{ // the overseer's coverage jobs and plan close (@overseer's Done when): a commit that ticks a plan's last task and adds
  // a file no item covers ends, with no session open, in the plan closed, the item built, and a drafted item on a branch
  const oc = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-oc-')), bin = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-ocbin-'));
  const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: oc, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const W = (f, t) => { fs.mkdirSync(path.dirname(path.join(oc, f)), { recursive: true }); fs.writeFileSync(path.join(oc, f), t); };
  const O = (...a) => { try { return JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi-overseer.mjs'), ...a, '--json', '--dir', oc], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })); } catch (e) { return JSON.parse(e.stdout || '{}'); } };
  const drafter = path.join(bin, 'draft'); fs.writeFileSync(drafter, `#!/bin/sh\nf=$(grep -o 'skeleton for it is at [^ ]*' | head -1 | awk '{print $6}')\nprintf '## Thing\\n> @thing · depth: D1 · risk: 0·0·0·0 · source: code · built: yes (2026-12-29) · code: [src/thing/]\\n\\n**Why.** Drafted from the code; the why is a question below.\\n\\n**What.** It turns a list of words into one line, with commas between them.\\n\\n- [ ] D0 · Why does this exist? → proposed: to show tags on one line\\n' > "$f"\necho "REASON: drafted @thing from src/thing"\n`); fs.chmodSync(drafter, 0o755);
  g('init', '-q', '-b', 'main');
  W('anaxi.json', JSON.stringify({ docs: ['**/*.md'], code: { roots: ['src'] }, plan: { dir: 'plans' }, overseer: { enabled: true, agent: drafter, triage: drafter } }) + '\n');
  W('x.md', `---\nanaxi: "@x"\ndepth: D1\nrisk: 0·0·0·0\nbuilt: no\ncode: [src/x/]\n---\n# X\n**Why.** ${ten}\n**What.** ${ten}\n`); W('src/x/a.ts', '0\n');
  const plan = (last) => W('plans/2026-01-01-p.md', `---\nplan: "p"\nitems: ["@x"]\nstatus: active\nmade: HEAD\n---\n# Plan: X\n## Slice 1 · @x One\n- [x] a\n- [${last ? 'x' : ' '}] ✓ verify @x: the code matches the design\n`);
  plan(false); g('add', '-A'); g('commit', '-qm', 'start');
  plan(true); W('src/thing/join.ts', 'export const join = (w: string[]) => w.join(", ");\n'); g('add', '-A'); g('commit', '-qm', 'last task, and new code');
  const d = O('--dry'), cj = d.jobs?.find((j) => j.kind === 'coverage');
  ok(cj && cj.id === 'coverage:src/thing' && cj.files.join() === 'src/thing/join.ts' && cj.words.agent > 0 && d.runs.triage === 0, `overseer --dry: new code no item covers is a coverage job, with no triage (${JSON.stringify(d.jobs)})`);
  const r = O('--once'), cr = r.jobs?.find((j) => j.id === 'coverage:src/thing');
  ok(r.ok && r.mechanical?.includes('plan p closed') && cr?.verdict === 'drafted', `overseer --once: the plan closed, the item drafted (${JSON.stringify(r)})`);
  const files = g('ls-tree', '-r', '--name-only', 'anaxi/upkeep');
  ok(/built: yes/.test(g('show', 'anaxi/upkeep:x.md')) && /status: done/.test(g('show', 'anaxi/upkeep:plans/2026-01-01-p.md')) && /source: code/.test(g('show', `anaxi/upkeep:${files.split('\n').find((f) => /thing\.md$/.test(f))}`)), `overseer: on anaxi/upkeep, @x built, the plan done, @thing drafted (${files})`);
  ok(!O('--once').jobs.length, 'overseer: the next pass doesn\'t draft it again');
  fs.rmSync(oc, { recursive: true }); fs.rmSync(bin, { recursive: true }); }

{ // from agent users: a README the page links to doesn't hide code changes; the daily cap is by local day; the key filter
  const rd = fs.mkdtempSync(path.join(os.tmpdir(), 'anaxi-rd-'));
  const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: rd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const W = (f, t) => { fs.mkdirSync(path.dirname(path.join(rd, f)), { recursive: true }); fs.writeFileSync(path.join(rd, f), t); };
  const D = () => JSON.parse(execFileSync('node', [path.join(HERE, 'anaxi-overseer.mjs'), '--dry', '--json', '--dir', rd], { encoding: 'utf8' }));
  g('init', '-q', '-b', 'main');
  W('anaxi.json', '{ "docs": ["r.md"], "nudges": { "drift": { "commits": 2, "lines": 1000 } } }\n');
  W('r.md', `---\nanaxi: "@r"\ndepth: D3\nrisk: 0·0·0·0\nbuilt: yes (2026-01-01)\ncode: [src/]\nparts: ["README.md"]\n---\n# R\n**Why.** ${ten}\n**What.** ${ten}\n**Shape.** ${ten}\n**Contract.** It works.\n`);
  W('README.md', '# R\nHow to run it.\n'); W('src/k.ts', '0\n'); g('add', '-A'); g('commit', '-qm', 'built');
  for (let i = 1; i <= 2; i++) { W('src/k.ts', `${i}\n`); W('README.md', `# R\nHow to run it, v${i}.\n`); g('commit', '-qam', `kernel ${i}, and the README`); }
  const j = D().jobs.find((x) => x.id === '@r');
  ok(j && j.code.commits === 2, `overseer: code changed with a README the page links to is still a job (${JSON.stringify(D().skipped)})`);
  W('src/k.ts', '9\n'); W('README.md', '# R\nv9.\n'); g('add', '-A');
  const { designBehind } = await import('./lib/keepup.mjs');
  ok(designBehind(evaluate(loadConfig(rd)), ['src/k.ts', 'README.md']).items.some((x) => x.id === '@r') && !designBehind(evaluate(loadConfig(rd)), ['src/k.ts', 'r.md']).items.length, 'commit warning: a README staged with the code is not the page; the page itself is');
  g('reset', '-q', '--hard');
  const tz = (zone) => execFileSync('node', ['-e', `import('${path.join(HERE, 'lib', 'overseer.mjs')}').then(async (o) => { const { loadConfig } = await import('${path.join(HERE, 'lib', 'config.mjs')}'); const fs = await import('node:fs'); const c = loadConfig('${rd}'); fs.mkdirSync('${rd}/.git', { recursive: true }); fs.writeFileSync('${rd}/.git/anaxi-overseer.log', JSON.stringify({ at: new Date().toISOString(), tier: 'agent', wordsIn: 10 }) + '\\n' + JSON.stringify({ at: new Date().toISOString(), tier: 'triage', id: '@x', verdict: 'holds' }) + '\\n'); console.log(o.runsToday(c)); })`], { encoding: 'utf8', env: { ...process.env, TZ: zone } }).trim();
  ok(tz('Etc/GMT-14') === '1' && tz('Etc/GMT+12') === '1' && tz('UTC') === '1', `overseer: a run counts today whatever the time zone, and a triage verdict line isn't a run (${tz('Etc/GMT-14')} ${tz('Etc/GMT+12')} ${tz('UTC')})`);
  const { SECRET } = await import('./lib/pass.mjs');
  ok(!SECRET.test('see [the runner](docs/task-agent-runner-config-file-notes.md)') && !SECRET.test('risk-assessment-sk-something-long-name-here') && SECRET.test('key sk-ant-abcdefghijklmnopqrstuvwxyz12') && SECRET.test('api_key = "Zx81Kq0Lp2Mn3Bv4Cx5Zq6Wr7"'), 'overseer: the key filter passes task-agent-… in a link, and still catches keys');
  fs.rmSync(rd, { recursive: true }); }

fs.rmSync(CACHE, { recursive: true, force: true });
console.log(fails ?`${fails} failed` : 'selftest ok');
process.exit(fails ? 1 : 0);
