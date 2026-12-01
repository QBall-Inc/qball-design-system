# Dashboard kit changelog

Kit versions are their own semver, separate from the npm packages: a new batch of items is a minor release, a fix is a patch, and a removed or renamed file or class is a major release.

## 1.1.0 (2026-12-01)

- Copies design system version `1796147449-9127` (MCCharts 1.5.0, MCUI 1.4.0): adds items DS-28 to DS-32.
- Charts: a line chart takes several series on one scale, with an optional shaded area per series (DS-28); a meter can leave out its label and value row with `head: false` (DS-29); charts can name another time zone listed in `MCCharts.configure({ zones })`, with its own tag.
- Components: budget card (`.budget`: headline number with near and over colours, bare meter, 2 × 2 facts) (DS-29); stat row of five (`.stats--5`) (DS-30); line stack, one small line per series (`.linestack`) (DS-31); a plain badge takes the opposite step from its ground, so it shows inside a card (DS-32).
- `components/bundle.css`: its header now says the fonts ship as files with the kit; it no longer mentions Google Fonts.
- `kit.json` names each script's version separately (`scripts`), because the chart and control scripts are versioned apart upstream.

## 1.0.0 (2026-12-01)

- First release. Copies design system version `1796111277-486a` (MCCharts 1.4.0, MCUI 1.4.0): items DS-01 to DS-09 and DS-11 to DS-27.
- App frame: app shell with rail and tab bar; 244 px rail that collapses to icons and remembers it; page-head control row (filter left, range right); side panel beside a list, with a resizable divider (a sheet on a phone).
- Components: status tile split number, threshold colours, 2 × 2 grid and head layout; owner mark; chart card; table row opener; compact table with a scroll wrapper; compact stat row; queue row; toast with an action; "other" reason box; controls take the opposite step from their ground.
- Charts: funnel row and bar height; diverging columns; expandable timeline steps with a note under stored text; strip roomy rows and figures-only legend; heatmap fill, lead-in and axis label; signed vote count; durations without a space before the unit (9.6s).
- Settings: labels, time zone and step kinds are passed by the page; the files hold no wording.
- Fonts: Fira Code, Syne, JetBrains Mono and Instrument Serif from Fontsource 5.3.0, with their OFL licences. Berkeley Mono is not included; see `fonts-berkeley.css`.
