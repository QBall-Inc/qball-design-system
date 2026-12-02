# Dashboard kit

The dashboard kit is a set of plain CSS and JavaScript files for a data dashboard: design tokens, component styles, a chart script (MCCharts) and a script for app controls (MCUI). It needs no build step, no framework and no network: every file the page loads is in this zip.

The kit is copied from the QBall design system, without edits. Each release names the design system version it copies in `VERSION`.

## Files

| File                          | What it is                                                                                                                                                  |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tokens.css`                  | Every design token as a CSS custom property, per theme, and the `@font-face` rules for the free fonts.                                                      |
| `components/bundle.css`       | Element styles, component classes and chart styles.                                                                                                         |
| `components/lib/mc-charts.js` | MCCharts, the chart script. No dependencies.                                                                                                                |
| `components/lib/mc-ui.js`     | MCUI, the behaviour for tabs, disclosures, dialogs, the date range, the collapsible rail, the "other" reason box and the filter checklist. No dependencies. |
| `fonts/*.woff2`               | Fira Code, Syne, JetBrains Mono and Instrument Serif (Latin subset).                                                                                        |
| `licences/OFL-*.txt`          | The SIL Open Font License 1.1 for each font family. Keep them with the fonts.                                                                               |
| `fonts-berkeley.css`          | Optional. See "Berkeley Mono" below.                                                                                                                        |
| `VERSION`                     | The kit version and the design system version it copies.                                                                                                    |
| `SHA256SUMS`                  | The SHA-256 hash of every other file.                                                                                                                       |

## Verify the download

1. Check the zip against the `.zip.sha256` file published with the release.
2. Unpack the zip.
3. In the unpacked folder, run `sha256sum -c SHA256SUMS`. Every line must say `OK`.

## Load order

Keep the files' paths relative to each other. Load them in this order, with your own script last:

```html
<html lang="en" data-theme="light">
  <head>
    <link rel="stylesheet" href="tokens.css" />
    <link rel="stylesheet" href="components/bundle.css" />
    <script src="components/lib/mc-charts.js" defer></script>
    <script src="components/lib/mc-ui.js" defer></script>
    <script src="your-page.js" defer></script>
  </head>
</html>
```

- Set `data-theme="light"` or `"dark"` on `<html>`. Charts restyle without a redraw.
- The scripts write no HTML strings and run no generated code. They work under a strict content policy (`script-src 'self'`, no inline scripts, no `style` attributes).

## Labels and time zone

The scripts hold no wording and no fixed time zone. Your page passes both, once, before it mounts anything:

```js
MCCharts.configure({
  labels: { "table.show": "…" },
  timeZone: "Europe/Paris",
  tzLabel: "Paris",
  locale: "en-US",
});
MCUI.configure({ labels: { "rail.collapse": "…" }, timeZone: "Europe/Paris" });
```

- `timeZone` is an IANA zone name. It defaults to `UTC`.
- A chart that counts in another zone names it in its spec (`zone: "Asia/Tokyo"`). List that zone and its tag once in `MCCharts.configure({ zones: { "Asia/Tokyo": "Tokyo" } })`; an unlisted zone falls back to the page zone and logs one warning.
- A missing label key renders nothing and logs one console warning that names the key.
- The design system's ChartKit and AppShell component pages list every key.
- Timeline steps take a stable `kind` (`model`, `search`, `gate` or `profile`). The colour follows the kind, never the label.

## Page widths

The kit follows the website's three steps:

| Step      | Screen width    | Content width  | Side padding |
| --------- | --------------- | -------------- | ------------ |
| hand-held | up to 720 px    | the screen     | 24 px        |
| normal    | 721 to 1,599 px | up to 1,280 px | 64 px        |
| wide      | from 1,600 px   | up to 1,600 px | 80 px        |

- At the wide step, CSS `zoom: 1.25` on `.app` draws everything 1.25 times larger. Write your own page CSS in plain pixels and it scales with the rest.
- From 721 to 1,100 px the rail starts collapsed. Opened there, the side padding drops to 32 px.
- At the wide step a large modal keeps a 720 px width and a capped height. The side panel (`.modal--lg.modal--panel` in `.split__detail`) is the exception: it fills its pane.

## Berkeley Mono

The display font, Berkeley Mono, is a licensed font. Its files are not in this kit, and `tokens.css` has no rules for it. Without it, `--font-display` uses Fira Code.

If you hold a Berkeley Mono licence, serve its files at `fonts/BerkeleyMono-*.woff2` and load `fonts-berkeley.css` after `tokens.css`. The file lists the exact file names it expects.

## Licences

- The fonts are under the SIL Open Font License 1.1 (`licences/`).
- The CSS and JavaScript are under the design system's Apache-2.0 licence.
