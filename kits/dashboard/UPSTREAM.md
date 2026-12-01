# Dashboard kit: where the files come from

- **Source.** The QBall design system's own copy (the design system page), version `1796111277-486a`. `kit.json` records the version and the SHA-256 of every file copied from it.
- **Copied without edits** (`files/`): `components/bundle.css`, `components/lib/mc-charts.js`, `components/lib/mc-ui.js` and the four OFL licences. `scripts/kit-check.mjs` fails if one byte differs. A change these files need goes to the design system, not into this folder.
- **Split, by script** (`upstream-tokens.css`): the original `tokens.css`. `scripts/kit-split-berkeley.mjs` moves every Berkeley Mono `@font-face` block, unchanged and in order, into `fonts-berkeley.css` and leaves every other byte. Berkeley Mono is licensed for serving, not redistribution.
- **Fonts, at pack time** (`kit.json` "fonts"): the Latin `woff2` files of the exact-pinned devDependencies `@fontsource/fira-code`, `syne`, `jetbrains-mono` and `instrument-serif` 5.3.0. The repo never holds font files. Every weight and style the design system names is present. None is byte-identical to the design system's copy (a different build of the same Google Fonts family and subset; sizes differ by under 60 bytes).
- **Smoke page labels** (`smoke/labels.js`): generated from the label key tables in the design system's ChartKit and AppShell component pages at the same version. Regenerate them when the scripts change; the smoke test fails on any missing key.

To update: pin the new version's files, replace `files/` and `upstream-tokens.css`, update `kit.json`, regenerate the labels, bump the kit version, then run `just kit-ci`.
