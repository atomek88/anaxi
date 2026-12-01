#!/usr/bin/env node
// Self-test: the example project gives the expected statuses, and a broken project trips the checks.
//   node tools/selftest.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, lv } from './lib/config.mjs';
import { evaluate, builtText, itemsForFile, gate, gateFor, fileReport, stageLine, unmapped } from './lib/engine.mjs';
import { decidedReport, openDecisions, answerLine, chatAnswer } from './lib/decisions.mjs';
import { skeleton, criteria, order, parsePlan } from './lib/plan.mjs';
import { transition } from './lib/lifecycle.mjs';
import { blocks, visible, words, context, outline } from './lib/read.mjs';
import { spawn, execFileSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let fails = 0;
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
ok(String(Object.values(bm.byId.get('@c').builtParts)) === '1,0,1' && builtText(bm.byId.get('@c')) === '◐ 1/2', `built: a host rolls up its marked sub-items (${builtText(bm.byId.get('@c'))})`);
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
const pre = (f, tool = 'Write') => execFileSync('node', [path.join(HERE, '..', 'hooks', 'before-edit.mjs')], { encoding: 'utf8', input: JSON.stringify({ cwd: hg, tool_name: tool, tool_input: { file_path: f } }) });
const denied = pre('src/recurring/series.ts');
ok(/"permissionDecision":"deny"/.test(denied) && /@recurring/.test(denied) && /Don't write this code/.test(denied) && !/gate\\?": ?false/.test(denied), 'hard gate: writing the planned code of an unready, unbuilt item is refused, with why, and without naming the off switch');
ok(/"deny"/.test(pre('ios/Recurring/Picker.swift', 'Edit')), 'hard gate: edits too, in every mapped folder');
ok(pre('src/elsewhere.ts') === '' && pre('features/recurring-tasks.md') === '', 'hard gate: unmapped code and design docs are never blocked');
ok(pre('api/handler.ts') === '', 'hard gate: a ready item\'s planned code is writable');
// the shared-file freeze: an unready item that plans changes to a file a built item maps doesn't lock it
const tpa = path.join(hg, 'shared', 'task-api.md'), rct = path.join(hg, 'features', 'recurring-tasks.md'), tpa0 = fs.readFileSync(tpa, 'utf8'), rct0 = fs.readFileSync(rct, 'utf8');
fs.writeFileSync(tpa, tpa0.replace('built: no', 'built: yes'));
fs.mkdirSync(path.join(hg, 'api'), { recursive: true }); fs.writeFileSync(path.join(hg, 'api', 'handler.ts'), '');
fs.writeFileSync(rct, rct0.replace('code: [../src/recurring/, ../ios/Recurring/]', 'code: [../src/recurring/, ../ios/Recurring/, ../api/handler.ts]'));
const shr = fileReport(evaluate(loadConfig(hg)), 'api/handler.ts');
ok(pre('api/handler.ts') === '' && /"deny"/.test(pre('src/recurring/series.ts')), 'hard gate: shared code a built item maps stays writable; the new item\'s own paths stay held');
ok(shr.some((x) => x.id === '@recurring' && x.plans && !x.blocks) && gateFor(evaluate(loadConfig(hg)), 'api/handler.ts').length === 0, 'code map: an unready item\'s plans on shared code are a note, not a block');
fs.writeFileSync(rct, rct0.replace('code: [../src/recurring/, ../ios/Recurring/]', 'code: [../src/recurring/, ../ios/Recurring/, ../api/series.ts]'));
ok(/"deny"/.test(pre('api/series.ts')), 'hard gate: a new file inside a built item\'s folder is held, if an unready item plans it');
fs.writeFileSync(rct, rct0);
fs.writeFileSync(tpa, tpa0.replace('built: no · code: ../api/', 'built: no · code: [../api/, ../src/recurring/series.ts]'));
ok(evaluate(loadConfig(hg)).byId.get('@task-api').codePaths.join() === 'api/,src/recurring/series.ts', 'tag line: a bracketed list reads like a bare one');
ok(pre('src/recurring/series.ts') === '' && /"deny"/.test(pre('src/recurring/other.ts')), 'hard gate: a path a ready item plans is open to it, even while another item planning it isn\'t ready');
ok(fileReport(evaluate(loadConfig(hg)), 'src/recurring/series.ts').some((x) => x.id === '@recurring' && x.plans && !x.blocks), 'code map: where a ready item opens a path, the unready one there is a note, as the gate says');
fs.writeFileSync(tpa, tpa0); fs.writeFileSync(rct, rct0);
const preE = (f, old_string, new_string) => execFileSync('node', [path.join(HERE, '..', 'hooks', 'before-edit.mjs')], { encoding: 'utf8', input: JSON.stringify({ cwd: hg, tool_name: 'Edit', tool_input: { file_path: f, old_string, new_string } }) });
ok(/"deny"/.test(preE('anaxi.json', '"index": "INDEX.md"', '"index": "INDEX.md", "hooks": { "gate": false }')), 'hard gate: it can\'t be switched off from inside a session');
ok(/"deny"/.test(preE('features/recurring-tasks.md', 'built: no', 'built: partly')), 'hard gate: marking a blocked item built to open the gate is refused');
ok(/"deny"/.test(preE('features/recurring-tasks.md', 'code: [../src/recurring/, ../ios/Recurring/]', 'code: [../ios/Recurring/]')), 'hard gate: dropping a blocked item\'s planned code: is refused');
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
const role = (k) => api.items.find((i) => i.key === k).role;
ok(role('@stack') === 'foundation' && role('@task-api') === 'shared' && role('@recurring') === 'feature', 'watch: roles from the shared folder: foundation (uses nothing), shared, feature');
watch.kill();

// phase 2 (docs/design/phase-2): stages, the gate at commit, who decides, drift per part
ok(ex.byId.get('@recurring').stage === 'designing' && ex.byId.get('@task-api').stage === 'ready' && ex.byId.get('@multi-calendar').stage === 'parked'
  && /4 ready/.test(stageLine(ex)) && /runway 4/.test(stageLine(ex)), `stages: derived from the marks (${stageLine(ex)})`);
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
ok(/"deny"/.test(recE('- [ ] D1 · Does a paused', '- [x] D1 · Does a paused')) && /proposed/.test(recE('- [ ] D1 · Does a paused', '- [x] D1 · Does a paused')), 'decided: an agent ticking a person\'s question on a held item is refused, and pointed to a proposal');
ok(recE('- [ ] D2 · Do paused', '- [x] D2 · Do paused') === '', 'decided: a question anyone decides (D2) can be ticked');
ok(/"deny"/.test(recE('- [ ] D1 · Does a paused', '- [ ] D1 · (decide: anyone) Does a paused')), 'decided: handing a person\'s question to anyone is refused');
ok(/"deny"/.test(recE('## Open questions', '## Open questions\n\n- [x] D0 · Is it worth it? → yes')), 'decided: adding a person\'s question already answered is refused');
ok(recE('- [ ] D1 · Does a paused series keep its history? → proposed: yes', '- [ ] D1 · Does a paused series keep its history? → proposed: yes, for a year') === '', 'decided: editing the proposal stays allowed');
ok(/"deny"/.test(preP({ file_path: 'anaxi.json', old_string: '"index": "INDEX.md"', new_string: '"index": "INDEX.md", "decideBy": { "D1": "anyone" }' })), 'decided: making held person decisions anyone\'s through settings is refused');
ok(/"deny"/.test(preP({ command: 'node tools/anaxi-check.mjs decide @recurring 2 "yes"' }, 'Bash')) && preP({ command: 'node tools/anaxi-check.mjs decisions' }, 'Bash') === '', 'decided: an agent can\'t run anaxi-check decide; decisions (the list) is fine');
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
ok(/▤ 1\/2 slices, 0 verified/.test(bcli('status').out), 'build-state: status shows slices and verified');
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
bp([0, 1, 2, 3, 4, 5]);
ok(evaluate(loadConfig(bs)).nudges.some((n) => n.code === 'N35' && /e2e/.test(n.message)), 'build-state: the Finish gate is N35 once every slice is done');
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
ok(!/"deny"/.test(caE), 'chat-answers: the edit hook lets an agent write a chat answer on a person\'s question of a held item');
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
ok(/"deny"/.test(caB), 'chat-answers: an agent can\'t run decide --pending');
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

console.log(fails ? `${fails} failed` : 'selftest ok');
process.exit(fails ? 1 : 0);
