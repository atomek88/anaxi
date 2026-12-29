// Upkeep (@upkeep): every nudge sorted by who acts on it. What the tool fixes itself (a stale index, answers given
// in the chat), what the agent does without asking, and what waits on the person, brought to them as one round.
import fs from 'node:fs';
import path from 'node:path';
import { evaluate, renderIndex } from './engine.mjs';
import { pendingAnswers, decide, gitName } from './decisions.mjs';
import { round } from './round.mjs';

// routine for the agent: what each needs done, in one line
const AGENT = {
  N33: 'map the files to the item they implement (/anaxi:adopt, or add them to its code:), or to code.ignore',
  N25: 'point code: at where the code is now',
  N24: 'write the missing levels from what the code does, marked → from code <day>',
  N26: 'read anaxi verify @id --bundle; then verify --by agent, fix a fact → from code, or propose what changed',
  N44: 'keep the contract in one place: link the reference doc\'s section as a part (parts:) and cut the copy from the item',
  N43: 'anaxi upgrade: do what it lists for the project, then anaxi upgrade --done',
  N40: 'split the item: the built part one item (built: yes), the rest another (built: no), with what it waits on',
  N23: 'check the code against the design change (anaxi-check context): fix the code, or write the day on built:',
  N38: 'verify the slice: the code matches the design, then tick ✓ verify',
  N30: 'the plan is finished: anaxi-check plan close',
  N15: 'fix the reference, or create the item at D0',
  N18: 'point uses: at the successor', N19: 'add the missing side of the supersede', N20: 'move the open questions to the successor',
  N21: 'say why it was archived, or pick a new id',
};

/** { fixed, agent, person }. write: regenerate a stale index and record the chat answers. */
export function upkeep(model, { write = false } = {}) {
  const { cfg } = model, fixed = [], agent = [], person = [];
  const name = (key) => { const it = model.all.find((x) => x.key === key); return it ? it.id || it.title : null; };

  const pend = pendingAnswers(model);
  if (pend.length) {
    const who = gitName(cfg.root);
    if (write && who) for (const q of pend) decide(model, q.it, q.n, { accept: true, who });
    fixed.push({ code: 'N37', done: write && !!who, text: `${pend.length} answer${pend.length > 1 ? 's' : ''} given in the chat ${write && who ? 'recorded' : 'to record'} (${pend.map((q) => `${q.item} #${q.n}`).join(', ')})` });
  }
  if (cfg.file && cfg.index) {
    const file = path.resolve(cfg.root, cfg.index);
    if (fs.existsSync(file)) {
      const now = write && pend.length ? evaluate(cfg) : model; // after recording, from the docs as they are now
      if (fs.readFileSync(file, 'utf8') !== renderIndex(now, path.posix.normalize(cfg.index))) {
        if (write) fs.writeFileSync(file, renderIndex(now, path.posix.normalize(cfg.index)));
        fixed.push({ code: 'index', done: write, text: `${cfg.index} ${write ? 'regenerated' : 'is stale'}` });
      }
    }
  }

  for (const n of model.nudges) if (AGENT[n.code]) agent.push({ code: n.code, item: n.item ? name(n.item) : null, text: `${AGENT[n.code]} · ${n.message}` });
  const r = round(model);
  const noProposal = r.unproposed.filter((q) => q.decideBy !== 'person');
  if (noProposal.length) agent.push({ code: 'infer', item: null, text: `${noProposal.length} open question${noProposal.length > 1 ? 's' : ''} (D2+) with no answer or proposal: answer them, or propose (anaxi-check infer @id) · ${[...new Set(noProposal.map((q) => q.item))].slice(0, 5).join(', ')}` });

  const frees = [...new Set(r.entries.flatMap((e) => e.unblocks))];
  const mine = r.entries.filter((e) => e.decideBy === 'person'), bare = r.unproposed.filter((q) => q.decideBy === 'person');
  if (r.entries.length) person.push({ code: 'round', item: null, text: `${r.entries.length} decision${r.entries.length > 1 ? 's' : ''} ready to settle in one reply (${mine.length} a person's)${frees.length ? `, freeing ${frees.slice(0, 5).join(', ')}` : ''}: anaxi-check round` });
  if (bare.length) person.push({ code: 'infer', item: null, text: `${bare.length} person's question${bare.length > 1 ? 's' : ''} with no proposal yet: the agent drafts them first (anaxi-check infer @id) · ${[...new Set(bare.map((q) => q.item))].slice(0, 5).join(', ')}` });
  return { format: 'anaxi/1', fixed, agent, person, counts: { agent: agent.length + fixed.filter((f) => !f.done).length, person: r.entries.length + bare.length } };
}

/** The one line the hooks show: null when there's nothing. */
export function upkeepLine(u) {
  const { agent: a, person: p } = u.counts;
  return a || p ? `upkeep: ${a} routine for the agent · ${p} for the person (anaxi-check upkeep)` : null;
}
