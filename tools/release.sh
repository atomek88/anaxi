#!/usr/bin/env bash
# release: publish a new Anaxi version for plugin users.
#
#   tools/release.sh 0.9.0 [--push]
#
# Checks (selftest, the example's CI, plugin validation, a CHANGELOG entry for the version), sets the version in
# .claude-plugin/plugin.json and package.json (one version, @core), commits, and tags anaxi--v<version>. With --push it
# also pushes the tag and runs `npm publish` (the owner's npm login); without it, nothing leaves the machine. Users then get it with
# `claude plugin marketplace update anaxi && claude plugin update anaxi@anaxi` and a restart.
# You don't need this while developing: the ~/.claude/skills/anaxi link loads the working copy every session.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
V="${1:?usage: tools/release.sh VERSION [--push]}"; PUSH="${2:-}"
[[ "$V" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "release: version must be X.Y.Z" >&2; exit 2; }
[ -z "$(git status --porcelain)" ] || { echo "release: commit or stash your changes first" >&2; exit 2; }
grep -Eq "^## ($V|${V%.0})( |$)" CHANGELOG.md || { echo "release: add a '## $V' entry to CHANGELOG.md first" >&2; exit 2; }
# what a project does after upgrading (@upgrade): a release with nothing for projects says so by leaving it out, on purpose
awk -v v="$V" -v s="${V%.0}" '/^## /{ on = ($2 == v || $2 == s) } on && /^### For your project/{ f = 1 } END { exit !f }' CHANGELOG.md \
  || echo "release: warning: '## $V' has no '### For your project' list; anaxi upgrade will say there's nothing for projects" >&2
node tools/selftest.mjs
bash tools/anaxi-ci.sh --dir example
bash tools/anaxi-ci.sh --dir .                   # Anaxi's own design (found in docs/design)
for f in .claude-plugin/plugin.json package.json; do
  node -e "const f='$f',fs=require('fs'),j=JSON.parse(fs.readFileSync(f));j.version='$V';fs.writeFileSync(f,JSON.stringify(j,null,2)+'\n')"
done
npm pack --dry-run >/dev/null 2>&1 || { echo "release: npm pack failed" >&2; exit 1; }
claude plugin validate . --strict
claude plugin validate .claude-plugin/plugin.json --strict
git commit -qam "Release $V" && echo "committed Release $V"
claude plugin tag . -m "Anaxi %s" ${PUSH:+--push}
[ -n "$PUSH" ] && npm publish && echo "published anaxi@$V to npm"
exit 0
