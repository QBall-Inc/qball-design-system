#!/usr/bin/env bash
# scripts/kit-smoke.sh — run the dashboard kit smoke test (e2e-kit/) against one kit.
# Usage: bash scripts/kit-smoke.sh <kit.zip | unpacked kit folder>
# A zip is unpacked into a temporary folder first. Fails closed on a missing input.
set -euo pipefail
kit="${1:-}"
if [[ -z "$kit" || ! -e "$kit" ]]; then
  echo "kit-smoke: usage: bash scripts/kit-smoke.sh <kit.zip | unpacked kit folder> (got '${kit}')" >&2
  exit 1
fi
if [[ -f "$kit" ]]; then
  dir="$(mktemp -d)"
  trap 'rm -rf "$dir"' EXIT
  unzip -q "$kit" -d "$dir"
else
  dir="$(cd "$kit" && pwd)"
fi
KIT_DIR="$dir" pnpm exec playwright test --config playwright.kit.config.mjs
