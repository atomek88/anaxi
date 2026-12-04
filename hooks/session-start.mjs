#!/usr/bin/env node
// SessionStart: in a project with anaxi.json, give Claude the status table, as `anaxi guard brief`
// (tools/lib/guard.mjs). Off with "hooks": { "sessionStart": false } in anaxi.json.
import { runGuard } from '../tools/lib/guard.mjs';
await runGuard('brief', 'claude');
