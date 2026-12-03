#!/usr/bin/env node
// Stop, opt-in ("hooks": { "stop": true }): at the end of a turn, a slice of an active plan that is done but not verified
// (@build-state) is shown to the person, once per slice per session; and the upkeep line (@reverify) when the agent's
// routine list grew this turn. Only `systemMessage`: never `decision`, so the agent is never made to continue.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PLUGIN_ROOT, input, project, quiet } from './lib.mjs';

quiet(async () => {
  const { cwd = process.cwd(), session_id: sid = 'none' } = await input();
  const cfg = await project(cwd);
  if (!cfg || cfg.hooks?.stop !== true) return;
  const { evaluate } = await import(path.join(PLUGIN_ROOT, 'tools/lib/engine.mjs'));
  const { unverifiedSlices } = await import(path.join(PLUGIN_ROOT, 'tools/lib/plan.mjs'));
  const seen = path.join(os.tmpdir(), `anaxi-stop-${String(sid).replace(/[^\w-]/g, '')}.txt`);
  let done = ''; try { done = fs.readFileSync(seen, 'utf8'); } catch {}
  const model = evaluate(cfg), msgs = [];
  const fresh = unverifiedSlices(model).filter((u) => !done.split('\n').includes(`${u.file}#${u.n}`));
  if (fresh.length) fs.appendFileSync(seen, fresh.map((u) => `${u.file}#${u.n}\n`).join(''));
  for (const u of fresh) msgs.push(`Anaxi: slice ${u.n} of "${u.plan}" is done but not verified (${u.item}).`);
  const { upkeep, upkeepLine } = await import(path.join(PLUGIN_ROOT, 'tools/lib/upkeep.mjs'));
  const u = upkeep(model), was = Number(done.match(/^upkeep (\d+)$/m)?.[1] ?? 0);
  if (u.counts.agent > was) { msgs.push(`Anaxi ${upkeepLine(u)}`); fs.appendFileSync(seen, `upkeep ${u.counts.agent}\n`); }
  if (msgs.length) console.log(JSON.stringify({ systemMessage: msgs.join('\n') }));
});
