# Dashboard kit changelog

Kit versions are their own semver, separate from the npm packages: a new batch of items is a minor release, a fix is a patch, and a removed or renamed file or class is a major release.

## 1.5.0 (2026-12-11)

- Copies design system version `1796973816-a505` (MCCharts 1.8.3; MCUI 1.6.0 and `tokens.css` unchanged): adds item DS-49 and fixes the daily axis.
- Components: part tile state "not read" (`.ptile--unread`), for a part whose source could not be read: its state is unknown, not off. A solid muted edge over the charts' no-data hatch on the surface colour, and the figure in secondary text, italic. Its panel dot (`.rag--unread`) is a muted ring with the same hatch inside. Off (`.ptile--off`, unplugged on purpose) is unchanged. Dark uses the same tokens. The PartTiles component page gives the wording: the figure and hidden text "not read", and a reason line that starts "Not read." with the server's reason (DS-49).
- Fix: a daily line's axis now steps by whole days (1, 2 or 7). In 1.4.1, a 7 or 8 day range on a chart wider than about 900 px used a 12-hour step and labelled each date twice.
- No new label keys.

## 1.4.1 (2026-12-06)

- Copies design system version `1796577227-1124` (MCCharts 1.8.2; `bundle.css`, MCUI 1.6.0 and `tokens.css` unchanged).
- Fix, missing data as missing: in `bars`, `stacked` and diverging columns and the lanes' `bars` lane, a series whose value is `null` was not read. Its tooltip row and table cell now read "– not read", never 0. A total adds only the values read and says it is partial ("5, partial"). A day whose every series is `null` is the no-data day, the same as `v: null`. The spoken summary adds how many days have a part not read. In 1.4.0 a `null` series showed as 0 and its total looked complete. The bars themselves were already drawn right.
- New label keys: `state.notRead` (falls back to `state.missing`), `total.partial`, `summary.partialDays`, `summary.partialDays.one`.

## 1.4.0 (2026-12-04)

- Copies design system version `1796440463-21a3` (MCCharts 1.8.1, MCUI 1.6.0; `tokens.css` unchanged): adds items DS-44 to DS-48, from the System screen. The design system is now named QBall Design System (was Ashay Kubal Design System); the copied files' header comments say so, and nothing else in them changed.
- Components: part tiles, status tiles shaded by their state (ok, warn, down with a 3 px bar on its left edge, off with a dashed edge) and set in labelled groups; every tile the same width, laid out by the width of the box (one row over 1,000 px, four columns up to 1,000 px, two across up to 520 px); a one-line reason under the tile on hover or keyboard focus (`.ptiles`, `.pgroups`, `.pgroup`, `.ptile`, `.rag` for the small dot beside a panel title) (DS-44). Next-step note, one plain sentence on what happens next in place of an action button (`.nextnote`) (DS-47).
- MCUI: `MCUI.ptiles(el)` (or `data-mcui="ptiles"` and `MCUI.init`) keeps a tile's reason line inside the window: above the tile when there is no room below, or held to the tile's other edge (DS-44).
- Charts: `type: 'lanes'`, several small plots (band, lines, area, daily bars) on one hourly time axis with one crosshair and one tooltip across them all, arrow keys by the hour (Shift by the day), a table one row a day, and the `mcc:open` event for bars that open a day; points are placed by their time, so an hour with no row (or a `null` value) keeps its width and breaks every line, and the 25-hour daylight-saving day keeps 25 hours; `type: 'daystrip'`, one bar a day coloured by its share (green at 100%, amber under 100%, red under 95%; a missed check never rounds up to 100%) (DS-45). Every chart tooltip now stays inside the window, 8 px clear: flipped above or nudged in from an edge (DS-46). In dark, green (chart 6) and clay (chart 4) bars, stacks and their swatches are mixed toward the page; lines keep full strength (DS-48). New label keys: `summary.lanes`, `lanes.keys`, `lanes.keysOpen`, `lanes.openClick`, `lanes.openTap`, `lanes.of`, `lanes.caption`, `lanes.thMax`, `lanes.thLast`, `summary.daystrip`, `daystrip.value`, `daystrip.th`, `daystrip.up`, `daystrip.warn`, `daystrip.down`, `daystrip.none`.

## 1.3.0 (2026-12-01)

- Copies design system version `1796178317-1b64` (MCCharts 1.7.1, MCUI 1.5.2 unchanged): adds items DS-37 to DS-41 and fixes the side panel at the wide step (DS-42).
- Charts: a line chart can have two scales, one each side, each fitted to its own lines, with a title above each axis in its line's colour (`scales`, `series[].scale`) (DS-37). A scale can run upside down for a rank such as average position (`invert: true`): 1 at the top, and at the bottom the smallest of 5, 11, 21, 31, 51, 101 (then 201, 501, 1001) at or above the worst value. A second source of the same measure draws as round dots (`series[].dotted`), named by a one-line key of line styles (`lineKey`). New label keys: `axis.titleLeft`, `axis.titleRight`, `summary.twoScales`, `summary.linesAvg`.
- Components: figure tiles that pick the lines, four across or two by two (`.stats--4`, `.stat--toggle`, `.stat--c1` to `.stat--c7`, `.stat__check`, `.is-nudge`) (DS-38); share strip, a few labelled parts sized to their share (`.sharestrip`) (DS-40); a chevron that ends a table row which opens the side panel (`.dt__go`), the change list of what rose and what fell (`.changelist`), and "all N" at the right edge (`.rlist__more--end`) (DS-41).
- Tokens: chart colour 7, teal (`--chart-7`, `.mcc-c7`) (DS-39).
- Fix (DS-42): from 1,600 px the side panel (`.modal--lg.modal--panel`) fills its pane again, with no height cap. Only a large modal that is not a panel keeps the 720 px width. A page that overrode this can drop its override.
- Item numbers: in 1.2.0 the page widths and Expand all items shipped as DS-37 and DS-38. Their final numbers are DS-42 and DS-43; `kit.json` and the 1.2.0 entry below now use them, and DS-37 to DS-41 are the items above.

## 1.2.0 (2026-12-01)

- Copies design system version `1796172139-2772` (MCCharts 1.6.0, MCUI 1.5.2): adds items DS-33 to DS-36, DS-42 and DS-43. (The 1.2.0 `kit.json` lists the last two as DS-37 and DS-38, the numbers proposed at the time.)
- Components: ranked list, one breakdown biggest first with a share bar, top 6 then "all N", filtered and not-yet-available rows, and an optional percent column (`.rlist`) (DS-33); filter button and checklist (`.fbtn`, `.fpop`), with the system's first checkbox (`.check`) (DS-34); filter pills and a summary line under the page title (`.fpills`) (DS-35); a compact segmented control for a card head (`.segmented--sm`) (DS-36).
- MCUI: `MCUI.checklist(button, { values })` opens the checklist below its button, or above it when the room below is short; on a phone it is a bottom sheet. It has search past 8 rows, Clear and Apply, and fires `mcui:apply` with the ticked values. New label keys: `filter.apply`, `filter.applyN`, `filter.selected`.
- The checklist carries the overlay shadow, the one exception to "no shadows" besides the toast (approved by the owner).
- Page widths, the website's three steps (DS-42): hand-held up to 720 px (24 px side padding); normal from 721 to 1,599 px (content up to 1,280 px, 64 px side padding); wide from 1,600 px, where the whole dashboard is drawn 1.25 times larger with CSS `zoom`. The widths are custom properties on `.app` (`--app-max`, `--app-pad`).
- **Behaviour change:** the phone layout now starts at 720 px and below (it was 760 px). From 721 to 1,100 px the rail starts collapsed and remembers its own state (`localStorage` key `mc.rail.mid`); opened there, the side padding drops to 32 px. MCCharts and MCUI divide the wide step's zoom out of pointer and placement maths.
- Timeline: "Expand all" / "Collapse all" above an expandable timeline with two steps or more; while more than one step is open, each row opens and closes on its own; `chart.openAll(true | false)` (DS-43). New label keys: `timeline.expandAll`, `timeline.collapseAll`.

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
