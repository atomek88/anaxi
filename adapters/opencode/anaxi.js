// Anaxi for OpenCode (written by `anaxi init --agent opencode`; OpenCode 2 plugin API). Before an edit, a write, a
// patch or a shell command, it asks `anaxi guard` and adds what it says to the tool's result, so the agent reads it;
// it never stops a tool. At the start of a session, the status table goes into the system context.
// Needs `anaxi` on the PATH (npm i -g anaxi), or ANAXI_BIN set to it.
import { spawnSync } from 'node:child_process';

const BIN = process.env.ANAXI_BIN || 'anaxi';
const KIND = { edit: 'edit', write: 'edit', patch: 'edit', apply_patch: 'edit', shell: 'bash', bash: 'bash' };

function guard(kind, event) {
  try {
    const r = spawnSync(BIN, ['guard', kind, '--agent', 'opencode'], { input: JSON.stringify(event), encoding: 'utf8', timeout: 10000 });
    return r.status === 0 && r.stdout.trim() ? JSON.parse(r.stdout).message || null : null;
  } catch { return null; }
}

export default {
  id: 'anaxi',
  async setup(ctx) {
    const cwd = ctx.location?.directory || process.cwd();
    const notes = new Map(), briefs = new Map();
    await ctx.tool.hook('execute.before', (e) => {
      const kind = KIND[e.tool];
      if (!kind) return;
      const message = guard(kind, { cwd, session: e.sessionID, tool: e.tool, input: e.input });
      if (message) notes.set(e.id, message);
    });
    await ctx.tool.hook('execute.after', (e) => {
      const message = notes.get(e.id);
      if (!message) return;
      notes.delete(e.id);
      if (Array.isArray(e.result?.content)) e.result.content.push({ type: 'text', text: message });
    });
    await ctx.session.hook('context', (e) => {
      if (!briefs.has(e.sessionID)) briefs.set(e.sessionID, guard('brief', { cwd }) || '');
      const brief = briefs.get(e.sessionID);
      if (brief && Array.isArray(e.system)) e.system.push({ type: 'text', text: brief });
    });
  },
};
