# QBall Design System — Justfile.
# `build` runs each publishable package's tsup harness (dual ESM/CJS + dts);
# `test` runs each package's vitest suite. `license-check` is the enforceable
# dual-assertion font-binary gate (scripts/license-check.sh); `ci`
# mirrors the GitHub Actions gate chain for local parity.
#
# Recipes are single-line shell invocations on purpose: `just` runs them via
# the configured shell (no shebang temp-file), so the /mnt/c exec-bit stripping
# under WSL is a non-issue. Any future multi-line shell goes through a committed
# `scripts/<name>.sh` invoked as `bash scripts/<name>.sh`.

set shell := ["bash", "-cu"]
set windows-shell := ["powershell.exe", "-c"]

# Workspace-local tool bins first.
export PATH := "./node_modules/.bin:" + env_var("PATH")

# Default: list available recipes.
default:
    @just --list

# Install workspace dependencies.
install:
    pnpm install

# Typecheck every workspace package (no emit).
typecheck:
    pnpm -r exec tsc --noEmit

# Lint (ESLint flat config + Prettier-compat).
lint:
    eslint .

# Format-write the workspace (pre-existing DS-packet files are prettier-ignored).
format:
    prettier --write .

# Format-check (CI-safe; no writes).
format-check:
    prettier --check .

# Build every publishable package that defines a build script (dual ESM/CJS + dts via tsup).
build:
    pnpm --filter "@qball-inc/*" --if-present run build

# Run every publishable package test suite that defines a test script (vitest).
test:
    pnpm --filter "@qball-inc/*" --if-present run test

# Install the headless Chromium used by the real-browser tests (one-time per
# machine / Playwright version bump). CI installs it with --with-deps.
playwright-install:
    pnpm --filter "@qball-inc/elements" run playwright:install

# Real-browser tests (Playwright, Chromium + SwiftShader WebGL) for
# @qball-inc/elements — the canvas layer jsdom cannot exercise.
test-browser:
    pnpm run test:browser

# Icon-system codegen: regenerate the committed src/icons/generated/**
# from the manifest + pinned lucide-react@1.17.0. Run after editing the manifest.
generate-icons:
    pnpm --filter "@qball-inc/react" run generate:icons

# Icon-system codegen drift gate: the committed src/icons/generated/**
# must match what generate-icons.mjs reproduces from pinned lucide-react@1.17.0 + the manifest.
generate-icons-check:
    pnpm --filter "@qball-inc/react" run generate:icons:check

# License-clean (font-binary) dual-assertion gate: npm pack tarballs + committed tree (RB-1).
license-check:
    bash scripts/license-check.sh

# NET-NEW SPDX / pack-license assertion (§12): icon-pack devDeps exact-pinned
# + declared SPDX (lucide ISC / simple-icons CC0) + per-file provenance headers + MARKS.md.
# Distinct from the font-binary license-check above.
spdx-check:
    node scripts/spdx-check.mjs

# Consumer distribution gate (RB-2): packs the @qball-inc tarballs the
# way the npm publish path will (pnpm pack rewrites workspace:* -> a real version,
# NOT the @source utility-purge model), installs them into the throwaway
# fixtures/consumer app, and asserts the Strategy-2 component CSS (.btn) delivers +
# its token vars resolve self-contained + the optional token utility generates +
# a single Tailwind base block + a negative control. A second gate packs tokens +
# elements into the static fixtures/consumer-astro site and checks the trust atoms
# in Chromium. A third packs them into two sites without the optional three peer (fixtures/consumer-astro-no-three).
# scripts/consumer-validate.sh runs all three (CI calls the same script).
# Multi-line shell lives in the committed scripts (WSL exec-bit pattern), invoked via bash.
consumer-validate:
    bash scripts/consumer-validate.sh

# Post-publish check (not part of ci): re-run the Astro consumer gate against the
# PUBLISHED npm versions, e.g. `just consumer-validate-published 1.1.0 0.1.0`.
consumer-validate-published tokens elements:
    QBALL_FROM_REGISTRY="{{tokens}},{{elements}}" bash fixtures/consumer-astro/scripts/validate-consumer-astro.sh

# Full local gate (mirrors CI): generate-icons-check -> typecheck -> lint -> test -> test-browser -> license-check -> spdx-check -> kit-ci -> consumer-validate.
ci: generate-icons-check typecheck lint test test-browser license-check spdx-check kit-ci consumer-validate
    @echo "ci: all gates passed"

# Dashboard kit gate (layout, fidelity, the consuming dashboard's safety rules, fonts): one packed
# kit, a .zip or its unpacked folder, e.g. `just kit-check dist/dashboard-kit-1.0.0.zip`.
kit-check kit:
    node scripts/kit-check.mjs "{{kit}}"

# Dashboard kit smoke test: the kit under the dashboard's exact content policy, light and dark,
# laptop and phone width (Chromium; `just playwright-install` once).
kit-smoke kit:
    bash scripts/kit-smoke.sh "{{kit}}"

# Dashboard kit: pack dist/dashboard-kit-<version>.zip (deterministic) from kits/dashboard.
kit-pack:
    node scripts/kit-pack.mjs

# Dashboard kit gate for ci: pack, then kit-check and kit-smoke on the packed zip.
kit-ci:
    bash scripts/kit-ci.sh

# Gallery deploy gate, staged-site half: serve the already-staged _site and run
# the Playwright check (graph.css applied + bundled graph specimen renders a
# WebGL frame). pages.yml runs this after its own staging step.
pages-smoke-test:
    pnpm exec playwright test --config playwright.pages.config.mjs

# Full local gallery deploy rehearsal: build elements -> stage _site (needs
# FONTS_SRC pointing at the private font dir) -> run the browser gate.
pages-smoke:
    pnpm --filter @qball-inc/elements build
    bash scripts/build-pages-site.sh
    just --justfile {{justfile()}} pages-smoke-test

# Release dry-run (non-mutating): asserts zero NPM_TOKEN + OIDC/provenance in the
# workflows, previews the next elements minor via an ephemeral changeset, and prints
# the semver-contract scenarios. Publishes nothing. Multi-line shell lives in the
# committed script (WSL exec-bit pattern), invoked via bash.
release-dry-run:
    bash scripts/release-dry-run.sh

# QuBrain derived fixture: fixtures/qubrain/mock-bundle.with-layout.json = the
# fixture of record + the package's seeded layout (deterministic; re-run after a
# simulation change and commit the result). Prints the node-env sim timing.
elements-layout-fixture:
    node packages/elements/scripts/generate-with-layout-fixture.mjs

# GraphCanvas performance measurement (docs/qubrain-graph-perf-protocol.md):
# profiles P1 + P2, both bundles, in native Windows Chrome on the real GPU
# driven over the DevTools Protocol from WSL. Refuses software-rendered runs.
# Raw JSON -> packages/elements/perf-results/ (gitignored). Args: --runs N, --quick, --out FILE.
qb-perf-measure *ARGS:
    pnpm --filter "@qball-inc/elements" run build
    node packages/elements/scripts/measure-canvas-perf.mjs {{ARGS}}

# P3 phone page for the GraphCanvas performance protocol: one self-contained
# HTML file (graph + perf sequence inline, both mock bundles, three from jsDelivr)
# -> packages/elements/perf-results/graph-speed-check.html (gitignored).
qb-perf-phone-page *ARGS:
    pnpm --filter "@qball-inc/elements" run build
    node packages/elements/scripts/build-perf-phone-page.mjs {{ARGS}}
