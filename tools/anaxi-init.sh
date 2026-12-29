#!/usr/bin/env bash
# anaxi-init: add Anaxi to a project, new or existing. Never overwrites a file that's already there.
#
#   anaxi-init.sh [TARGET] [--profile NAME] [--stage STAGE] [--docs DIR] [--no-vendor] [--no-hook] [--no-skill] [--plugin]
#
#   TARGET       the project folder (default: current folder; created if missing)
#   --profile    default · service · mobile · data · integration · library · spike · regulated (default: default)
#   --stage      discovery · shaping · pre-build · building · change (default: shaping)
#   --docs       the design folder, relative to TARGET; it holds the docs and their settings (default: docs/design)
#   --no-vendor  don't copy the method into TARGET/tools/anaxi; use $ANAXI_HOME or this copy instead
#   --no-hook    don't install the pre-commit hook
#   --no-skill   don't link the agent skill into .claude/skills/
#   --plugin     for the Claude Code plugin (/anaxi:init): no vendored copy, no skill link; the plugin has both
set -euo pipefail

METHOD="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET="."; PROFILE="default"; STAGE="shaping"; DOCS="docs/design"; VENDOR=1; HOOK=1; SKILL=1; PLUGIN=0

while [ $# -gt 0 ]; do
  case "$1" in
    --profile) PROFILE="$2"; shift ;;
    --stage) STAGE="$2"; shift ;;
    --docs) DOCS="${2%/}"; shift ;;
    --no-vendor) VENDOR=0 ;;
    --no-hook) HOOK=0 ;;
    --no-skill) SKILL=0 ;;
    --plugin) PLUGIN=1; VENDOR=0; SKILL=0 ;;
    -h|--help) sed -n '2,14p' "$0"; exit 0 ;;
    -*) echo "anaxi-init: unknown option $1" >&2; exit 2 ;;
    *) TARGET="$1" ;;
  esac
  shift
done

[ -f "$METHOD/profiles/$PROFILE.json" ] || { echo "anaxi-init: unknown profile \"$PROFILE\"" >&2; exit 2; }
case "$STAGE" in discovery|shaping|pre-build|building|change) ;; *) echo "anaxi-init: unknown stage \"$STAGE\"" >&2; exit 2 ;; esac

mkdir -p "$TARGET"
TARGET="$(cd "$TARGET" && pwd)"
cd "$TARGET"
say() { echo "  $1"; }
put() { # put FILE (content on stdin): write only if missing
  if [ -e "$1" ]; then say "kept     $1 (already there)"; cat >/dev/null; else mkdir -p "$(dirname "$1")"; cat >"$1"; say "created  $1"; fi
}

if [ -e anaxi.json ] || [ -e "$DOCS/anaxi.json" ]; then echo "Anaxi → $TARGET  (existing project)"
else echo "Anaxi → $TARGET  (profile: $PROFILE, stage: $STAGE, docs: $DOCS/)"; fi

# 1. the method
if [ "$VENDOR" = 1 ]; then
  if [ -e tools/anaxi ]; then say "kept     tools/anaxi (already there; replace it to upgrade)"
  else
    mkdir -p tools/anaxi
    (cd "$METHOD" && tar cf - --exclude ./example --exclude ./.git --exclude ./prototype --exclude ./docs --exclude ./archive --exclude .DS_Store .) | (cd tools/anaxi && tar xf -)
    say "created  tools/anaxi (the method, scripts and skill)"
  fi
  RUN="tools/anaxi"
else
  RUN="${ANAXI_HOME:-$METHOD}"
  if [ "$PLUGIN" = 1 ]; then say "using    the Claude Code plugin (CI needs ANAXI_HOME or a vendored copy: QUICKSTART.md)"
  else say "using    $RUN (not vendored; set ANAXI_HOME on other machines and in CI)"; fi
fi

# 2. settings, questions, the stack, a place for features
# the settings live in the docs folder, so everything Anaxi adds is in one place (found from the repo root).
# A project that has settings already keeps its docs as they are: init only adds the hook and suggests code roots
EXISTING=0
for f in anaxi.json "$DOCS/anaxi.json"; do [ -e "$f" ] && EXISTING=1; done
if [ "$EXISTING" = 1 ]; then say "kept     your docs and settings (existing project)"
else PIN="$(node -e "const v=require('$METHOD/.claude-plugin/plugin.json').version.split('.');console.log('>='+v[0]+'.'+v[1])" 2>/dev/null || echo '>=0.0')"
put "$DOCS/anaxi.json" <<EOF
{
  "anaxi": "$PIN",
  "profile": "$PROFILE",
  "stage": "$STAGE",
  "docs": ["**/*.md"],
  "shared": "shared",
  "questions": "anaxi-questions.md",
  "index": "INDEX.md",
  "archive": "archive"
}
EOF
put "$DOCS/anaxi-questions.md" <"$METHOD/templates/anaxi-questions.md"
put "$DOCS/shared/stack.md" <<'EOF'
# Shared: project stack

## Stack
> @stack · depth: D0 · risk: 2·1·0·0 · about: infra

**Why.** One place for the project's technology choices, so items only say what is new or different.

**Shape.** (D2: one row per layer)

| Layer | Choice | Why | Rejected |
|---|---|---|---|
| | | | |

**Develop.** (how to run, test and release it; the tour shows this to someone new)
EOF
mkdir -p "$DOCS/features"
fi

# 3. agent skill and hook
if [ "$SKILL" = 1 ]; then
  if [ -e .claude/skills/anaxi ]; then say "kept     .claude/skills/anaxi"
  else mkdir -p .claude/skills; ln -s "$( [ "$VENDOR" = 1 ] && echo ../../tools/anaxi/skills/anaxi || echo "$RUN/skills/anaxi")" .claude/skills/anaxi; say "linked   .claude/skills/anaxi → skill"; fi
fi
if [ "$HOOK" = 1 ]; then
  if git rev-parse --git-dir >/dev/null 2>&1; then
    # the hook lives in the project (versioned, shared by every clone and worktree) through core.hooksPath (@shared-hook);
    # Anaxi's lines are one marked block, so a project's own hook keeps the rest
    hp="$(git config core.hooksPath || true)"; share=0; unshared=0
    local_hooks="$(git rev-parse --git-path hooks)"
    others="$(ls "$local_hooks" 2>/dev/null | grep -v '\.sample$' | grep -v '^pre-commit$' || true)"
    anaxis="$( [ ! -e "$local_hooks/pre-commit" ] || grep -qs 'Anaxi pre-commit hook' "$local_hooks/pre-commit" && echo 1 || true)"
    if [ -z "$hp" ] && [ -z "$others" ] && [ -n "$anaxis" ]; then # nothing of the project's own in .git/hooks
      hp="tools/hooks"; share=1
    elif [ -z "$hp" ]; then hp="$local_hooks"; unshared=1 # its own hooks are there: core.hooksPath would switch them off
    fi
    hook="$hp/pre-commit"
    block="$(printf '# >>> anaxi (written by anaxi-init; keep it last so it runs)\n(\n'; sed '1d' "$METHOD/tools/hooks/pre-commit"; printf ') || exit $?\n# <<< anaxi')"
    mkdir -p "$hp"
    if [ ! -e "$hook" ]; then
      printf '#!/bin/sh\n%s\n' "$block" >"$hook"; chmod +x "$hook"; say "created  $hook"
    elif grep -q 'anaxi-check\|anaxi-ci' "$hook" && ! grep -q '^# >>> anaxi' "$hook"; then
      # Anaxi's lines without the markers: maybe edited by hand, so never rewritten (@init-existing)
      if grep -q 'truth --staged' "$hook"; then say "kept     $hook (it runs Anaxi's checks)"
      else say "kept     $hook (it runs Anaxi's checks, but not truth --staged: add that line from $METHOD/tools/hooks/pre-commit)"; fi
    elif grep -q '^# >>> anaxi' "$hook"; then
      BLK="$block" awk 'BEGIN { p = 1 } /^# >>> anaxi/ { print ENVIRON["BLK"]; p = 0; next } /^# <<< anaxi/ { p = 1; next } p' "$hook" >"$hook.anaxi" && cat "$hook.anaxi" >"$hook" && rm "$hook.anaxi"
      say "updated  $hook (the Anaxi block)"
    else printf '\n%s\n' "$block" >>"$hook"; say "added    the Anaxi block to $hook"
    fi
    if [ "$share" = 1 ]; then
      git config core.hooksPath "$hp"
      say "shared   $hp (core.hooksPath). Other clones: git config core.hooksPath $hp"
    elif [ "$unshared" = 1 ]; then
      say "note     your own hooks are in $local_hooks, so the hook stays there, unshared. To share it: move them to tools/hooks, commit, and git config core.hooksPath tools/hooks"
    else say "shared   $hp (core.hooksPath). Other clones: git config core.hooksPath $hp"
    fi
  else say "skipped  pre-commit hook (not a git repo; run git init, then anaxi-init again)"; fi
fi

# 4. first index and status. The commands it suggests: `anaxi` when run as `anaxi init` (the npm package), else the script
CMD="${ANAXI_CMD:-node $RUN/tools/anaxi-check.mjs}"
node "$RUN/tools/anaxi-check.mjs" index --dir . >/dev/null && say "indexed  the design index"
echo
node "$RUN/tools/anaxi-check.mjs" status --dir .
ROOTS="$(node "$RUN/tools/anaxi-check.mjs" roots --if-unset --dir . || true)"
[ -n "$ROOTS" ] && printf '\nCode roots (the folders every source file of which should belong to an item):\n  %s\n' "$(echo "$ROOTS" | sed '2,$s/^/  /')"
if [ "$EXISTING" = 1 ]; then
  printf '\nNext: check this machine and project with: %s doctor\n' "$CMD"
  exit 0
fi
if [ "$PLUGIN" = 1 ]; then cat <<EOF

Next (in Claude Code):
  1. Start a TDD:   ask "start a TDD for <feature> with anaxi", or add front matter to one you have
  2. See status:    /anaxi:status
  3. Assess a doc:  /anaxi:assess $DOCS/features/<name>.md

Later, to keep the design up after each commit (experimental): /anaxi:overseer dry
EOF
exit 0; fi
cat <<EOF

Next:
  1. Start a TDD:   $CMD new <name> --title "Your feature"
                    (or add front matter to a TDD you already have: see $RUN/QUICKSTART.md)
  2. See nudges:    $CMD nudges
  3. Or ask your agent: "assess $DOCS/features/<name>.md with anaxi"

Later, to keep the design up after each commit (experimental): $CMD overseer --dry --replay 50 shows what it
would do, with no model; $CMD overseer --setup turns it on.
EOF
