#!/usr/bin/env node
// PreToolUse (Write|Edit|MultiEdit|NotebookEdit): the gate (@hard-gate), as `anaxi guard edit` (tools/lib/guard.mjs).
// It warns and never refuses: the edit runs, and Claude is told which items it goes ahead of and what to update.
import { runGuard } from '../tools/lib/guard.mjs';
await runGuard('edit', 'claude');
