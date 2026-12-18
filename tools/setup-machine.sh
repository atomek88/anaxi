#!/usr/bin/env bash
# setup-machine: set up Anaxi on this machine and check the projects on it (@setup-machine). Safe to run again: that
# updates the machine. Installs no system software and never asks for sudo.
#
#   setup-machine.sh [FOLDER…] [--pull] [--dev] [--dry-run]
#   curl -fsSL https://raw.githubusercontent.com/atomek88/anaxi/main/tools/setup-machine.sh | bash -s -- ~/code --pull
#
#   FOLDER     where the projects are: every git repo up to 3 levels below it with an anaxi.json in git (default: the
#              current folder). Other repos are counted, never touched: anaxi init in one makes it an Anaxi project
#   --pull     bring each Anaxi project up to date from its remote: git pull --ff-only, only on a clean tree that is behind
#   --dev      for the machine Anaxi is developed on: npm link a clone of atomek88/anaxi, and link the Claude Code skill
#              to it, instead of the released package and plugin
#   --dry-run  say what it would do, and change nothing
#
# Exit 0 when everything is ✓ or ·, 1 when something needs a fix, 2 when a prerequisite is missing.
set -uo pipefail

PULL=0; DEV=0; DRY=0; FOLDERS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --pull) PULL=1 ;;
    --dev) DEV=1 ;;
    --dry-run) DRY=1 ;;
    -h|--help) sed -n '2,16p' "${BASH_SOURCE[0]:-$0}" 2>/dev/null || echo "setup-machine.sh [FOLDER…] [--pull] [--dev] [--dry-run]"; exit 0 ;;
    -*) echo "setup-machine: unknown option $1" >&2; exit 2 ;;
    *) FOLDERS+=("$1") ;;
  esac
  shift
done
[ ${#FOLDERS[@]} -eq 0 ] && FOLDERS=(".")

FIX=0
line() { echo "$1 $2"; [ "$1" = "!" ] && FIX=1; return 0; }
run() { if [ "$DRY" = 1 ]; then echo "  would run: $*" >&2; else "$@"; fi; }
# what was done, or in a dry run what would be: did "linked" → "linked" or "would be linked"
did() { if [ "$DRY" = 1 ]; then echo "would be $1"; else echo "$1"; fi; }
# the anaxi command: ANAXI_BIN (tests), else the one on the PATH, else the clone this script is in
ax() {
  if [ -n "${ANAXI_BIN:-}" ]; then "$ANAXI_BIN" "$@"
  elif command -v anaxi >/dev/null 2>&1; then anaxi "$@"
  elif [ -n "$HERE" ] && [ -f "$HERE/tools/anaxi.mjs" ]; then node "$HERE/tools/anaxi.mjs" "$@"
  else return 127; fi
}

# 1. prerequisites: Node ≥ 18 and git
if ! command -v node >/dev/null 2>&1; then line "✗" "node: not found. Install it (brew install node, or https://nodejs.org), then run this again"; exit 2; fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 18 ]; then line "✗" "node: $(node -v) is too old (18 or newer). Update it (brew upgrade node), then run this again"; exit 2; fi
line "✓" "node $(node -v)"
if ! command -v git >/dev/null 2>&1; then line "✗" "git: not found. Install it (xcode-select --install, or brew install git), then run this again"; exit 2; fi
line "✓" "git $(git --version | awk '{print $3}')"

# the clone this script is in, when it's run from one (piped from curl, there's none)
HERE=""
if [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then
  d="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
  grep -qs '"name": "anaxi"' "$d/package.json" && HERE="$d"
fi

if [ -z "${ANAXI_SETUP_NO_INSTALL:-}" ]; then
  # 2. the core
  if [ "$DEV" = 1 ]; then
    if [ -z "$HERE" ]; then
      HERE="${ANAXI_DEV_DIR:-$HOME/anaxi}"
      if [ -d "$HERE/.git" ]; then line "✓" "clone: $HERE"
      else run git clone -q https://github.com/atomek88/anaxi.git "$HERE" && line "✓" "clone: $HERE ($(did cloned))"; fi
    fi
    if [ -d "$HERE" ] && [ -L "$(npm root -g)/anaxi" ] && [ "$(cd "$(npm root -g)/anaxi" 2>/dev/null && pwd -P)" = "$(cd "$HERE" && pwd -P)" ]; then
      line "✓" "core: anaxi linked to $HERE"
    elif [ ! -d "$HERE" ]; then line "✓" "core: anaxi $(did linked) to $HERE (npm link)"
    else (cd "$HERE" && run npm link --silent >/dev/null) && line "✓" "core: anaxi $(did linked) to $HERE (npm link)"; fi
  else
    have="$(anaxi --version 2>/dev/null || true)"
    latest="$(npm view anaxi version 2>/dev/null || true)"
    if [ -n "$have" ] && { [ -z "$latest" ] || [ "$have" = "$latest" ]; }; then
      line "✓" "core: anaxi $have${latest:+ (up to date)}"
    elif run npm i -g anaxi --silent >/dev/null; then
      line "✓" "core: anaxi ${latest:+$latest }$(did installed)${have:+ (was $have)}"
    else line "✗" "core: npm i -g anaxi failed (a permissions error? see https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally)"; exit 2; fi
  fi

  # 3. Claude Code: the plugin, or with --dev the skill linked to the clone
  if ! command -v claude >/dev/null 2>&1; then
    line "·" "claude: not found, so the plugin step is skipped. Later: claude plugin marketplace add atomek88/anaxi && claude plugin install anaxi@anaxi"
  elif [ "$DEV" = 1 ]; then
    link="$HOME/.claude/skills/anaxi"
    if [ -L "$link" ] && [ -d "$HERE" ] && [ "$(cd "$link" && pwd -P)" = "$(cd "$HERE" && pwd -P)" ]; then line "✓" "claude: skill linked to $HERE"
    elif [ -e "$link" ]; then line "!" "claude: $link is there but isn't a link to $HERE; move it away, then run this again"
    else run mkdir -p "$HOME/.claude/skills" && run ln -s "$HERE" "$link" && line "✓" "claude: skill $(did linked) to $HERE (restart Claude Code)"; fi
  elif [ -L "$HOME/.claude/skills/anaxi" ]; then
    line "✓" "claude: the skill is linked to a working copy ($(readlink "$HOME/.claude/skills/anaxi")); not installing the plugin as well"
  elif claude plugin list 2>/dev/null | grep -q 'anaxi@anaxi'; then
    run claude plugin marketplace update anaxi >/dev/null 2>&1; run claude plugin update anaxi@anaxi >/dev/null 2>&1
    line "✓" "claude: plugin anaxi@anaxi ($(did updated); restart Claude Code if it changed)"
  else
    { run claude plugin marketplace add atomek88/anaxi >/dev/null 2>&1; run claude plugin install anaxi@anaxi >/dev/null 2>&1; } \
      && line "✓" "claude: plugin anaxi@anaxi ($(did installed); restart Claude Code)" \
      || line "!" "claude: installing the plugin failed: claude plugin marketplace add atomek88/anaxi && claude plugin install anaxi@anaxi"
  fi
fi

# 4. the projects: git repos up to 3 levels below each folder, not inside node_modules
repos() {
  find "$1" -maxdepth 4 \( -name node_modules -o -name .Trash \) -prune -o -name .git -print 2>/dev/null | sed 's#/\.git$##' | sort -u
}
OTHER=0
for top in "${FOLDERS[@]}"; do
  [ -d "$top" ] || { line "!" "$top: no such folder"; continue; }
  while IFS= read -r repo; do
    [ -n "$repo" ] || continue
    show="${repo#./}"; [ -n "$show" ] || show="."
    # an Anaxi project has an anaxi.json in git (the shallowest one, not a vendored copy's); any other repo is only
    # counted: never fetched, pulled or set up (a folder becomes an Anaxi project only by anaxi init in it)
    cfg="$(git -C "$repo" ls-files 'anaxi.json' '*/anaxi.json' 2>/dev/null | grep -v -e '^tools/anaxi/' -e '/templates/' -e '^templates/' -e '^example/' | awk -F/ '{ print NF "\t" $0 }' | sort -n | head -1 | cut -f2)"
    if [ -z "$cfg" ]; then OTHER=$((OTHER + 1)); continue; fi
    # behind/ahead of the upstream, after a fetch (not in a dry run: that would change the remote-tracking refs)
    sync=""; behind=0; ahead=0
    if git -C "$repo" rev-parse --abbrev-ref '@{u}' >/dev/null 2>&1; then
      if [ "$DRY" = 1 ] || git -C "$repo" fetch -q 2>/dev/null; then
        behind="$(git -C "$repo" rev-list --count 'HEAD..@{u}' 2>/dev/null || echo 0)"
        ahead="$(git -C "$repo" rev-list --count '@{u}..HEAD' 2>/dev/null || echo 0)"
        [ "$behind" -gt 0 ] && sync=" · ↓ $behind behind"
      else sync=" · fetch failed (remote unreachable)"; fi
    fi
    if [ "$PULL" = 1 ] && [ "$behind" -gt 0 ]; then
      if [ -n "$(git -C "$repo" status --porcelain --untracked-files=no)" ]; then sync=" · ↓ $behind behind"; line "!" "$show · not pulled: local changes$sync"; continue
      elif [ "$ahead" -gt 0 ]; then line "!" "$show · not pulled: diverged ($ahead ahead, $behind behind)"; continue
      elif [ "$DRY" = 1 ]; then sync=" · ↓ would pull $behind"
      elif git -C "$repo" pull -q --ff-only 2>/dev/null; then sync=" · ↓ pulled $behind"
      else line "!" "$show · not pulled: git pull --ff-only failed"; continue; fi
    fi
    dir="$repo/$(dirname "$cfg")"
    pin="$(node -e 'try { const v = require(process.argv[1]).anaxi; console.log(v ? "anaxi " + v : "no pin") } catch { console.log("?") }' "$(cd "$dir" && pwd)/anaxi.json" 2>/dev/null || true)"
    if ! ax --version >/dev/null 2>&1; then line "·" "$show · $pin · doctor skipped (anaxi isn't installed yet)$sync"; continue; fi
    sum="$(ax doctor --dir "$dir" 2>/dev/null | tail -1)"
    fix="$(echo "$sum" | sed -n 's/.* \([0-9][0-9]*\) to fix, \([0-9][0-9]*\) broken.*/\1 \2/p')"
    read -r nw nf <<<"$fix"; n=$(( ${nw:-0} + ${nf:-0} ))
    if [ -z "$fix" ]; then line "!" "$show · $pin · doctor didn't run (anaxi doctor --dir $dir)$sync"
    elif [ "$n" -gt 0 ]; then line "!" "$show · $pin · doctor: $n to fix (anaxi doctor --dir $dir)$sync"
    else line "✓" "$show · $pin · doctor ok$sync"; fi
  done < <(repos "$top")
done
[ "$OTHER" -gt 0 ] && line "·" "$OTHER other git repo$([ "$OTHER" = 1 ] || echo s) without anaxi.json, left alone (to use Anaxi in one: cd there, anaxi init)"
exit "$FIX"
