#!/usr/bin/env node
// PreToolUse (Bash): `anaxi decide` on one question (@decided) and moves of mapped code (@code-roots), as
// `anaxi guard bash` (tools/lib/guard.mjs). Context only, never a denial.
import { runGuard } from '../tools/lib/guard.mjs';
await runGuard('bash', 'claude');
