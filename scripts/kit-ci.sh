#!/usr/bin/env bash
# scripts/kit-ci.sh — the dashboard kit gate: pack the zip, then check it and smoke-test it.
set -euo pipefail
node scripts/kit-pack.mjs
version="$(node -p 'require("./kits/dashboard/kit.json").kit')"
zip="dist/dashboard-kit-${version}.zip"
node scripts/kit-check.mjs "$zip"
bash scripts/kit-smoke.sh "$zip"
