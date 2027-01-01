#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ "${SITES_ENV_READY:-}" != "1" ]]; then
  exec "${script_dir}/sites-env.sh" -- "$0" "$@"
fi

vite="${SITES_PROJECT_ROOT}/node_modules/.bin/vite"
if [[ ! -x "${vite}" ]]; then
  echo "Vite is unavailable. Run npm run install:ci and wait for it to finish before building." >&2
  exit 69
fi

build_vite_target() {
  local target="$1"
  shift
  if command -v timeout >/dev/null; then
    timeout --signal=TERM --kill-after="${SITES_BUILD_KILL_AFTER:-10s}" "${SITES_BUILD_TIMEOUT:-3m}" "${vite}" build "$@"
  else
    node "${script_dir}/vite-deadline.mjs" "${target}"
  fi
}

source_digest="$(node --input-type=module -e 'import { sourceDigest } from "./scripts/asset-integrity.mjs"; console.log(await sourceDigest());')"
echo "Building the static production application..."
build_vite_target client
echo "Building the Sites checkpoint adapter..."
build_vite_target sites --config vite.sites.config.ts

node "${script_dir}/package-sites-artifact.mjs" "${source_digest}"
node "${script_dir}/validate-cloudflare-build.mjs"
