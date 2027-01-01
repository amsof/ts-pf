#!/usr/bin/env bash
# Point the trusted publisher of every published @ts-pf/* package at this
# repository's release workflow. npm keeps one publisher per package and cannot
# edit it, so one that differs is revoked first. Safe to re-run: a package that
# already matches is skipped.
# Run locally with interactive 2FA (npm login / web auth). A granular access
# token with bypass-2FA cannot call `npm trust`.
#
# First prompt: complete 2FA and enable "skip 2FA for 5 minutes" on npmjs.com.
# Requires npm 11.15.0+.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
repo=amsof/ts-pf
file=release.yml

npm_ver=$(npm --version)
IFS=. read -r maj min _ <<<"$npm_ver"
if (( maj < 11 || (maj == 11 && min < 15) )); then
  echo "npm $npm_ver is too old for npm trust (need 11.15.0+). Run: npm install -g npm@latest" >&2
  exit 1
fi

pkgs=()
for pkg_json in "$root"/packages/*/package.json; do
  name=$(node -p "require(process.argv[1]).name" "$pkg_json")
  private=$(node -p "Boolean(require(process.argv[1]).private)" "$pkg_json")
  if [[ $private == true ]]; then
    continue
  fi
  pkgs+=("$name")
done

if [[ ${#pkgs[@]} -eq 0 ]]; then
  echo "no public packages found under packages/" >&2
  exit 1
fi

echo "Setting GitHub trusted publishers:"
echo "  repo $repo  workflow $file  --allow-publish"
printf '  %s\n' "${pkgs[@]}"
echo

# Reads `npm trust list --json` (one JSON object per publisher, or nothing).
# Prints "ok" if one already matches, otherwise the id of each to revoke.
plan='
const [repository, file] = process.argv.slice(1)
const text = require("node:fs").readFileSync(0, "utf8")
const found = (text.match(/^\{[\s\S]*?^\}/gm) ?? []).map((s) => JSON.parse(s))
const matches = (p) =>
  p.type === "github" && p.repository === repository && p.file === file &&
  !p.environment && p.permissions?.includes("createPackage")
console.log(found.some(matches) ? "ok" : found.map((p) => p.id).join("\n"))
'

# npm only prompts for 2FA when its output is a terminal, so a captured call
# fails instead of asking. Run it once in the open to authenticate, then retry.
list_publishers() {
  npm trust list "$1" --json 2>/dev/null && return
  npm trust list "$1" </dev/tty >/dev/tty || return
  npm trust list "$1" --json || {
    echo 'npm still wants 2FA. Re-run and enable "skip 2FA for 5 minutes" on the npm page.' >&2
    return 1
  }
}

for pkg in "${pkgs[@]}"; do
  echo "== $pkg"
  current=$(list_publishers "$pkg")
  ids=$(node -e "$plan" "$repo" "$file" <<<"$current")
  if [[ $ids == ok ]]; then
    echo "already set"
    continue
  fi
  for id in $ids; do
    npm trust revoke "$pkg" --id "$id"
    sleep 2
  done
  npm trust github "$pkg" --file "$file" --repo "$repo" --allow-publish -y
  sleep 2
done

echo "done. Re-run the GitHub Actions release workflow."
