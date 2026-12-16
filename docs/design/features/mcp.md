---
anaxi: "@mcp"
depth: D3
risk: 2·2·1·0
about: [agents]
uses: ["@engine"]
parts:
  - "../../../tools/SPEC.md#83-anaxi-mcp (D3)"
built: yes (2026-12-16)
code: [../../../tools/anaxi-mcp.mjs]
---
# The MCP server (`anaxi-mcp`)

**Why.** Agents read design docs file by file: they miss what an item depends on, read the canvas as committed,
and build from items that aren't ready. The engine already knows all of that.

**What.** Tools: `anaxi_status`, `anaxi_nudges`, `anaxi_gate`, `anaxi_questions`, `anaxi_context` (the item to a
depth plus each use once, at the level needed, and the gate), `anaxi_uses`, `anaxi_related` (@related), `anaxi_outline` (@outline), `anaxi_for_file` and `anaxi_where` (@code-map), `anaxi_why` (@decided), `anaxi_tour` (@onboard), `anaxi_batch`, and `anaxi_index`, the one tool that
writes, and only the generated index. Every call re-reads the docs, except inside `anaxi_batch`: up to 10 read-only calls
in one, the docs read once, each result under its own heading (JSON compact), an error in one not stopping the rest;
`anaxi_index` and `anaxi_batch` itself are refused in it. It cuts round trips for an agent that knows what it needs, not
the tokens it reads. Measured on 2026-10-25: in three headless
runs, every agent called `anaxi_gate` and `anaxi_context` without being told to, including one whose prompt named
no item, and the two blocked ones built nothing.

**Shape.** JSON-RPC over stdio, zero dependencies, started by the plugin (`mcpServers` in `plugin.json`), the project taken from
`$CLAUDE_PROJECT_DIR`. One bounded `anaxi_context` call, chosen over exposing the files, because it is what makes
an agent read the right depth and follow a superseded item to its successor. The risky part: tool names and
fields are a contract with every agent and skill that calls them; renaming one breaks them silently.

Contract: [tools/SPEC.md](../../../tools/SPEC.md) §8.3.

## Decision log
- 2026-12-16 · `anaxi_batch` added; code mode (an agent's own script run over the model) left out. → decided: Tomasz Michalik 2026-12-16 (in chat): batch now, code mode skipped for now; said: "build anaxi where and anaxi_batch now, skip code mode for now". Why: measured on the onboarding check, tool output was about 11k of an agent's 59k tokens, so batching saves round trips, not tokens; running an agent's script inside the server is a risk for agents with MCP and no shell (node:vm is no security boundary).
