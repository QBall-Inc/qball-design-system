// Dashboard kit smoke test (M2 + M5 of the dashboard kit plan). Loads kits/dashboard/smoke/ from an
// unpacked kit under the consuming dashboard's exact content policy, in light and dark, at laptop and
// phone width. Fails on any probe failure, missing probe, console error, missing-label warning,
// policy violation or failed request.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const manifest = JSON.parse(
  readFileSync(new URL("../kits/dashboard/kit.json", import.meta.url), "utf8"),
);

/** Every probe smoke.js must report; a probe that silently stops running fails here. */
const PROBES = [
  "kit scripts and labels loaded",
  "DS-21 configure exists on both scripts",
  ...[
    "bars",
    "stacked",
    "line",
    "lineDaily",
    "band",
    "heatmap",
    "funnel",
    "strip",
    "meter",
    "timeline",
  ].map((t) => `renders ${t}`),
  "DS-01 funnel bar height follows barHeight",
  "DS-02 diverging columns draw both ways",
  "DS-08 fmt.votes and votesWords",
  "DS-20 timeline openStep opens one step and dims the others",
  "DS-22 a raw entry note shows under its text",
  "DS-21 timeline colour is keyed on kind, not label",
  "DS-21 time zone and tag come from configure()",
  "DS-21 MCUI date range uses the configured zone for today",
  "DS-21 rail toggle names come from labels",
  "MCUI wires the page",
  "freshness chip mounts",
  "DS-03 split number draws a divider",
  "DS-04 near and over take data-warn and data-down",
  "DS-05 the 2 x 2 grid parts are styled",
  "DS-06 the chip sits top right in the tile head",
  "DS-07 owner mark is sage",
  "DS-11 chart card frame",
  "DS-13 row opener truncates",
  "DS-18 a chip takes the opposite step on a surface",
  "DS-19 picking other shows the box; ready() waits for text",
  "DS-15 split panel: width, limits, label, close and open",
  "DS-15 the panel is the large modal in its panel form",
  "DS-16 queue row: selected fill and a two-line clamp",
  "DS-17 toast action and its region",
  "DS-23 strip: roomy rows, figures only, tick legend",
  "DS-23 heatmap: fill, lead-in and axis label",
  "DS-24 durations have no space before the unit",
  "DS-25 page-head control row: filter left, range right (stacked on a phone)",
  "DS-26 stat row columns follow the width",
  "DS-27 compact table scrolls in its wrapper, never the page",
  "DS-28 several series on one scale: a line, a key and a column each",
  "DS-29 budget card: bare meter, near and over number, facts grid",
  "DS-30 five across: 5, 3 or 2 columns, the fifth across both on a phone",
  "DS-31 line stack: 14 px apart, key row parts, 110 px lines",
  "DS-32 a plain badge takes the opposite step; a toned one keeps its tint",
  "DS-33 ranked list: share bar, hidden rows, ticked and empty rows, percent column",
  "DS-34 filter checklist: opens, searches, applies, closes, placed by room",
  "DS-35 filter pills: signal pill, 280 px cap, group label, summary values",
  "DS-36 the small switch: 11.5 px, 4 / 11 px padding",
  "DS-37 two scales: axis titles, an upside-down scale, a dotted line and its key",
  "DS-38 figure tiles: four across by their own width, pressed bar and check, unpressed value",
  "DS-39 chart colour 7 (teal) is defined and drawn",
  "DS-40 share strip: parts sized by share, 1 px borders, warn and dashed tones",
  "DS-41 row chevron and change list: columns by width, row parts, all N at the right edge",
  "DS-42 the side panel fills its pane at every step; a plain large modal stays 720 px wide",
  "DS-42 page widths: content cap, side padding and the wide step's scale",
  "DS-43 timeline: expand all, collapse all, several open at once",
  "DS-44 part tiles: state tones, equal widths, columns by the box's width, a hidden reason",
  "DS-45 lanes on one axis and the day strip: one hover, ref labels, shares by colour",
  "DS-45 an hour with no row is a gap in time, not closed up",
  "BLD 12-06 stacked: a null series reads not read, never 0; its total is partial",
  "BLD 12-06 lanes bars lane: a null series reads not read; the day total is partial",
  "DS-47 next-step note: 12 px secondary text on bg-primary, label in primary",
  "DS-49 part tile not read: muted edge over the no-data hatch, italic figure, hatched dot",
  "BLD 12-08 daily line on a wide chart: one axis label per date (7 and 8 days, one and two series)",
  "DS-48 dark: green and clay bar fills sit back; lines keep full strength",
  "DS-21 a listed zone gets its own tag and hours",
  "DS-21 the kit writes no words of its own",
];

/** Open the smoke page and collect everything the run must be clean of. */
async function open(page, theme) {
  const log = { errors: [], labelWarnings: [], failed: [] };
  page.on("console", (m) => {
    if (m.type() === "error") log.errors.push(m.text());
    if (/^(MCCharts|MCUI): label /.test(m.text())) log.labelWarnings.push(m.text());
  });
  page.on("pageerror", (e) => log.errors.push(`pageerror: ${e.message}`));
  page.on("requestfailed", (r) => log.failed.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on("response", (r) => {
    if (r.status() >= 400) log.failed.push(`${r.status()} ${r.url()}`);
  });
  await page.goto(`/smoke/index.html?theme=${theme}`);
  await page.waitForFunction(() => window.__smoke && window.__smoke.done === true);
  await page.evaluate(() => document.fonts.ready);
  return log;
}

for (const theme of ["light", "dark"]) {
  // 390 phone, 740 the narrow end of the normal step (just above the 720 px phone line), 1280 laptop, 1700 wide (DS-42)
  for (const width of [1280, 390, 740, 1700]) {
    test(`kit smoke: ${theme}, ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const log = await open(page, theme);
      const smoke = await page.evaluate(() => ({
        results: window.__smoke.results,
        violations: window.__smoke.violations,
        versions: window.__smoke.versions,
        theme: document.documentElement.getAttribute("data-theme"),
      }));

      expect(smoke.theme).toBe(theme);
      expect(Object.keys(smoke.results).sort(), "every probe reported").toEqual([...PROBES].sort());
      const failed = Object.entries(smoke.results).filter(([, r]) => !r.ok);
      expect(failed, "probe failures").toEqual([]);
      expect(smoke.versions, "script versions match the kit manifest").toEqual({
        charts: manifest.scripts["components/lib/mc-charts.js"],
        ui: manifest.scripts["components/lib/mc-ui.js"],
      });

      // M2 layout probes that depend on the viewport (DS-09 rail, DS-12 phone layout)
      const rail = page.locator("#rail");
      const tabbar = page.locator("#tabbar");
      if (width > 720) {
        // DS-42: collapsed by default from 721 to 1,100 px; 244 px above; drawn 1.25 times larger from 1,600 px
        const wantRail = width <= 1100 ? 64 : width >= 1600 ? 305 : 244;
        // Poll: from 721 to 1,100 px the rail collapses on load with a width transition, so one
        // early read can catch it mid-slide (CI read 64.55 px once at 740 px).
        await expect
          .poll(async () => (await rail.boundingBox())?.width, {
            message: "DS-09 / DS-42 rail width",
          })
          .toBeCloseTo(wantRail, 0);
        await expect(tabbar, "DS-12 no tab bar on a laptop").toBeHidden();
      } else {
        await expect(rail, "DS-12 the rail hides on a phone").toBeHidden();
        await expect(tabbar, "DS-12 the tab bar shows on a phone").toBeVisible();
      }

      // M5: clean under the console's content policy
      expect(log.labelWarnings, "every label key is passed").toEqual([]);
      expect(log.errors, "no console errors").toEqual([]);
      expect(log.failed, "no failed requests").toEqual([]);
      expect(smoke.violations, "no content-policy violations").toEqual([]);
    });
  }
}

test("DS-14 the rail collapses to 64 px and stays collapsed after a reload", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page, "light");
  const rail = page.locator("#rail");
  const toggle = page.locator("#railtoggle");
  expect((await rail.boundingBox())?.width).toBe(244);
  await toggle.click();
  await expect.poll(async () => (await rail.boundingBox())?.width).toBe(64);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toHaveAttribute("aria-label", "[[rail.expand]]");
  await page.reload();
  await page.waitForFunction(() => window.__smoke && window.__smoke.done === true);
  await expect.poll(async () => (await rail.boundingBox())?.width).toBe(64);
  await toggle.click();
  await expect.poll(async () => (await rail.boundingBox())?.width).toBe(244);
});

test("the content policy is live: an inline script is blocked and reported", async ({ page }) => {
  await open(page, "light");
  const result = await page.evaluate(async () => {
    const s = document.createElement("script");
    s.textContent = "window.__inlineRan = true;";
    document.head.appendChild(s);
    await new Promise((r) => setTimeout(r, 100));
    return { ran: window.__inlineRan === true, violations: window.__smoke.violations };
  });
  expect(result.ran).toBe(false);
  expect(result.violations.some((v) => v.startsWith("script-src"))).toBe(true);
});

// Hover boxes stay inside the window, 8 px clear (DS-44 reason line, DS-46 chart tooltips). Both need a real pointer:
// the reason line shows only on :hover, and a chart tooltip only on a mouse pointermove.
const EDGE = 8;
async function inWindow(page, locator) {
  const vp = page.viewportSize();
  await expect(locator).toBeVisible();
  const r = await locator.boundingBox();
  expect(r && r.width > 0 && r.height > 0, "the hover box has a size").toBe(true);
  const clear = {
    left: r.x,
    top: r.y,
    right: vp.width - (r.x + r.width),
    bottom: vp.height - (r.y + r.height),
  };
  for (const [side, gap] of Object.entries(clear)) {
    expect(gap, `${side} clearance ${gap.toFixed(1)} px`).toBeGreaterThanOrEqual(EDGE - 0.5);
  }
}

for (const theme of ["light", "dark"]) {
  for (const width of [1280, 390]) {
    test(`DS-44 a tile's reason line stays in the window at its bottom edge: ${theme}, ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page, theme);
      const tile = page.locator("#pt-last");
      await expect(page.locator("#pt-last-tip"), "hidden until hover or focus").toBeHidden();
      // the tile at the window's bottom edge: no room below, so the reason goes above it
      await tile.evaluate((t) => t.scrollIntoView({ block: "end" }));
      await tile.hover();
      await inWindow(page, page.locator("#pt-last-tip"));
    });

    test(`DS-46 a chart tooltip near the window's edge is moved inside it: ${theme}, ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page, theme);
      // a chart whose plot runs past the bottom of the window (scrolled half out of view), its bars short except the
      // first: on its own the tooltip only stays inside the plot, so beside a short bar it drops below the window
      await page.evaluate(() => {
        const el = document.createElement("div");
        el.id = "chart-edge";
        el.className = "smoke-chart";
        for (const [k, v] of Object.entries({
          position: "fixed",
          left: "24px",
          top: "0",
          width: "300px",
          "z-index": "50",
        }))
          el.style.setProperty(k, v);
        document.body.appendChild(el);
        const days = [];
        for (let i = 0; i < 6; i++)
          days.push({
            d: new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10),
            v: i ? 1 : 80,
          });
        window.MCCharts.mount(el, {
          type: "bars",
          title: "D:edge",
          series: [{ key: "v", label: "D:v", color: "c1" }],
          data: days,
        });
        // then lower it until only the top 24 px of its plot is in view
        const plotTop =
          el.querySelector("svg[role=img]").getBoundingClientRect().top -
          el.getBoundingClientRect().top;
        el.style.setProperty("top", window.innerHeight - 24 - plotTop + "px");
      });
      const plot = page.locator("#chart-edge svg[role=img]").first();
      const box = await plot.boundingBox();
      const vp = page.viewportSize();
      // a short bar on the right, in the strip of the plot still in view
      await page.mouse.move(box.x + box.width * 0.85, vp.height - 12);
      await inWindow(page, page.locator("#chart-edge .mcc-tip"));
    });
  }
}
