#!/bin/sh
# Bootstrap the updater for releases that predate "sharkbay update".
set -eu
umask 077
work=$(mktemp -d "${TMPDIR:-/tmp}/sharkbay-updater.XXXXXX")
trap 'rm -rf "$work"' EXIT
node_bin=$(command -v node || true)
if [ "$(uname -s)" = Darwin ]; then
  plist="$HOME/Library/LaunchAgents/xyz.sharkbay.runtime.plist"
  if [ -f "$plist" ]; then
    node_bin=$(/usr/bin/plutil -extract ProgramArguments.0 raw -o - "$plist")
  fi
fi
if [ -z "$node_bin" ]; then
  echo "Install Node.js 22.12 or later in the 22.x series first." >&2
  exit 1
fi
curl -fLsS --proto '=https' https://github.com/SharkUI/SharkBay/releases/latest/download/sharkbay-runtime.tgz -o "$work/runtime.tgz"
tar -xzf "$work/runtime.tgz" -C "$work" package/dist-runtime package/package.json
"$node_bin" --disable-warning=ExperimentalWarning --experimental-sqlite --input-type=module - "$work/package" "$(command -v sharkbay || true)" <<'JS'
import { pathToFileURL } from 'node:url';
const { updateRuntime } = await import(pathToFileURL(process.argv[2] + '/dist-runtime/src/server/runtime-update.js'));
try { await updateRuntime(process.argv[3] || undefined); }
catch (error) { console.error(error.message); process.exitCode = 1; }
JS
