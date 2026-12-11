// kits/dashboard/smoke/smoke.js — the dashboard kit smoke probes.
// Runs after the kit scripts and labels.js (all deferred, in order). Each probe is independent: it
// records { ok, detail } under its name in window.__smoke.results, so one broken API cannot hide the
// rest. The Playwright spec (e2e-kit/kit-smoke.spec.mjs) reads the results, the console and the
// policy-violation log, and runs the probes that need a reload or a viewport change.
(function () {
  "use strict";
  // ?theme=dark sets the theme before anything mounts (the page itself carries no inline script)
  var theme = /[?&]theme=(light|dark)/.exec(location.search);
  if (theme) document.documentElement.setAttribute("data-theme", theme[1]);
  var results = {};
  var violations = [];
  window.__smoke = { results: results, violations: violations, done: false };
  document.addEventListener("securitypolicyviolation", function (e) {
    violations.push(e.violatedDirective + " " + e.blockedURI);
  });

  var TZ = "Asia/Kolkata"; // neither UTC nor the dashboard's own zone: proves the setting is used
  var TZ_LABEL = "[[tz]]";
  var MARK = /\[\[[a-zA-Z0-9.]+\]\]/g;

  function probe(name, fn) {
    try {
      var r = fn();
      results[name] = r === true ? { ok: true } : { ok: false, detail: String(r) };
    } catch (e) {
      results[name] = { ok: false, detail: "threw: " + (e && e.message) };
    }
  }
  function $(sel, root) {
    return (root || document).querySelector(sel);
  }
  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }
  function css(el, prop) {
    return getComputedStyle(el).getPropertyValue(prop).trim();
  }
  /** A token's resolved value for one property: a hidden probe element styled through the CSSOM. */
  function resolved(prop, value, parent) {
    var p = document.createElement("span");
    p.style.setProperty(prop, value);
    (parent || document.body).appendChild(p);
    var v = css(p, prop);
    p.remove();
    return v;
  }
  function host(id) {
    var d = document.createElement("div");
    d.id = id;
    d.className = "smoke-chart";
    $("#charts").appendChild(d);
    return d;
  }
  function days(n, f) {
    var out = [];
    var t = Date.UTC(2026, 10, 1);
    for (var i = 0; i < n; i++)
      out.push(f(new Date(t + i * 86400000).toISOString().slice(0, 10), i));
    return out;
  }

  var C = window.MCCharts;
  var U = window.MCUI;
  var L = window.SMOKE_LABELS;
  probe("kit scripts and labels loaded", function () {
    return C && U && L ? true : "MCCharts " + !!C + ", MCUI " + !!U + ", labels " + !!L;
  });
  if (!C || !U || !L) {
    window.__smoke.done = true;
    return;
  }
  window.__smoke.versions = { charts: C.version, ui: U.version };

  // ---- DS-21 settings: labels and the time zone, before anything mounts
  probe("DS-21 configure exists on both scripts", function () {
    return typeof C.configure === "function" && typeof U.configure === "function"
      ? true
      : "no configure()";
  });
  if (typeof C.configure === "function")
    C.configure({ labels: L.charts, timeZone: TZ, tzLabel: TZ_LABEL, locale: "en-US" });
  if (typeof U.configure === "function") U.configure({ labels: L.ui, timeZone: TZ });

  // ---- one of each chart type
  var specs = {
    bars: {
      type: "bars",
      title: "D:bars",
      series: [{ key: "v", label: "D:v", color: "c1" }],
      data: days(14, function (d, i) {
        return i === 3 ? { d: d, v: null, state: "missing" } : { d: d, v: i % 5, prelim: i > 12 };
      }),
    },
    stacked: {
      type: "stacked",
      title: "D:stacked",
      series: [
        { key: "a", label: "D:a", color: "c6" },
        { key: "b", label: "D:b", color: "c1" },
      ],
      data: days(14, function (d, i) {
        return { d: d, v: { a: i % 3, b: i % 2 } };
      }),
    },
    // instants with a gap; a preliminary tail is probed on daily points below (on instants it throws in
    // MCCharts 1.2.0 and 1.3.0: raised with the design system, not edited here)
    line: {
      type: "line",
      title: "D:line",
      series: [{ key: "v", label: "D:v", color: "c1" }],
      gapMs: 7200000,
      data: Array.apply(null, Array(24)).map(function (_, i) {
        return { t: Date.UTC(2026, 10, 1, i), v: i === 10 ? null : i % 7 };
      }),
    },
    lineDaily: {
      type: "line",
      title: "D:line-daily",
      daily: true,
      series: [{ key: "v", label: "D:v", color: "c1" }],
      data: days(14, function (d, i) {
        return { t: d, v: 3 + i, prelim: i > 11 };
      }),
    },
    band: {
      type: "band",
      title: "D:band",
      format: "pct",
      max: 100,
      data: Array.apply(null, Array(48)).map(function (_, i) {
        return {
          t: Date.UTC(2026, 10, 1, i),
          avg: 10 + (i % 9),
          peak: 30 + (i % 13),
          sampled: i === 5 ? 20 : 60,
        };
      }),
    },
    heatmap: {
      type: "heatmap",
      title: "D:heatmap",
      valueLabel: "D:count",
      data: Array.apply(null, Array(7)).map(function (_, w) {
        return Array.apply(null, Array(24)).map(function (_, h) {
          return (w * h) % 5;
        });
      }),
    },
    funnel: {
      type: "funnel",
      title: "D:funnel",
      rowHeight: 66,
      barHeight: 24,
      data: [
        { label: "D:f1", value: 100 },
        { label: "D:f2", value: 40 },
        { label: "D:f3", value: null },
      ],
    },
    strip: {
      type: "strip",
      title: "D:strip",
      format: "duration",
      data: [{ label: "D:s1", p50: 800, p95: 2400, min: 300, max: 4000, n: 12 }],
    },
    meter: { type: "meter", title: "D:meter", data: { value: 36, max: 50, alertAt: 80 } },
    timeline: {
      type: "timeline",
      title: "D:timeline",
      data: {
        total: 5000,
        steps: [
          { label: "D:step-a", kind: "model", start: 0, dur: 1200, detail: "D:detail" },
          {
            label: "D:step-b",
            kind: "search",
            start: 1500,
            dur: 800,
            sources: ["D:s1", "D:s2", "D:s3", "D:s4", "D:s5", "D:s6", "D:s7"],
          },
          { label: "D:step-c", kind: "gate", start: 2400, dur: 600 },
          { label: "D:step-d", kind: "profile", start: 3100, dur: 400 },
        ],
      },
    },
  };
  var charts = {};
  Object.keys(specs).forEach(function (type) {
    probe("renders " + type, function () {
      var el = host("chart-" + type);
      charts[type] = C.mount(el, specs[type]);
      var drawn = $$("svg, .mcc-tl, .mcc-meter, .meter", el).length;
      return drawn > 0 ? true : "nothing drawn";
    });
  });

  // ---- DS-01 funnel row and bar height
  probe("DS-01 funnel bar height follows barHeight", function () {
    var bars = $$("#chart-funnel rect.mcc-seg");
    if (!bars.length) return "no funnel bars";
    var h = bars.map(function (b) {
      return b.getAttribute("height");
    });
    return h.every(function (x) {
      return x === "24";
    })
      ? true
      : "heights " + h.join(",");
  });

  // ---- DS-02 diverging columns
  probe("DS-02 diverging columns draw both ways", function () {
    var el = host("chart-diverging");
    C.mount(el, {
      type: "stacked",
      title: "D:div",
      below: "dn",
      series: [
        { key: "up", label: "D:up", color: "up" },
        { key: "dn", label: "D:dn", color: "down" },
      ],
      data: days(10, function (d, i) {
        return { d: d, v: { up: 1 + (i % 3), dn: i % 2 } };
      }),
    });
    var up = $$("rect.mcc-up", el).length;
    var down = $$("rect.mcc-down", el).length;
    var minus = $$("text.mcc-axis", el).some(function (t) {
      return t.textContent.charAt(0) === "−";
    });
    return up && down && minus ? true : "up " + up + ", down " + down + ", minus axis " + minus;
  });

  // ---- DS-08 signed vote count
  probe("DS-08 fmt.votes and votesWords", function () {
    var got = [
      C.fmt.votes(3, 0),
      C.fmt.votes(0, 2),
      C.fmt.votes(3, 2),
      C.fmt.votes(0, 0),
      C.fmt.votesWords(0, 0),
    ];
    var want = ["+3", "−2", "+3/−2", "0", "[[votes.none]]"];
    return JSON.stringify(got) === JSON.stringify(want) ? true : "got " + JSON.stringify(got);
  });

  // ---- DS-20 + DS-22 expandable timeline: open one step, the rest dim; facts, sources, raw states, note
  probe("DS-20 timeline openStep opens one step and dims the others", function () {
    var el = host("chart-timeline-ex");
    var ch = C.mount(el, {
      type: "timeline",
      title: "D:tl-ex",
      expandable: true,
      data: {
        total: 4000,
        steps: [
          { label: "D:x0", kind: "model", start: 0, dur: 1000 },
          {
            label: "D:x1",
            kind: "search",
            start: 1200,
            dur: 900,
            facts: [["D:fact", "42", true]],
            sources: ["D:id1", "D:id2"],
            sourcesLabel: "D:src",
            raw: [
              { label: "D:raw-text", text: "D:stored-text", note: "D:trimmed-note" },
              { label: "D:raw-pending", state: "pending" },
              { label: "D:raw-expired", state: "expired" },
            ],
          },
          { label: "D:x2", kind: "gate", start: 2500, dur: 500 },
        ],
      },
    });
    window.__smoke.timeline = ch;
    ch.openStep(1);
    var open = $$('.mcc-tl__toggle[aria-expanded="true"]', el).length;
    var wrapOpen = !!$(".mcc-tl.has-open", el);
    var segOn = $$(".mcc-tl__seg.is-on", el).length;
    var body = $(".is-open .mcc-tl__body", el);
    var text = body ? body.textContent : "";
    var parts = [
      "D:fact",
      "D:id1",
      "D:raw-text",
      "D:stored-text",
      "D:raw-pending",
      "D:raw-expired",
    ].filter(function (s) {
      return text.indexOf(s) < 0;
    });
    var pending = !!$(".is-open .mcc-tl__pending", el);
    var expired = !!$(".is-open .expired", el);
    if (open !== 1 || !wrapOpen || segOn !== 1)
      return "open rows " + open + ", has-open " + wrapOpen + ", lit segments " + segOn;
    if (parts.length || !pending || !expired)
      return "missing " + JSON.stringify(parts) + ", pending " + pending + ", expired " + expired;
    return true;
  });
  probe("DS-22 a raw entry note shows under its text", function () {
    var n = $("#chart-timeline-ex .is-open p.mcc-tl__note");
    return n && n.textContent === "D:trimmed-note"
      ? true
      : "note " + (n ? JSON.stringify(n.textContent) : "missing");
  });

  // ---- DS-21 kind keys: colour follows kind, never the label
  probe("DS-21 timeline colour is keyed on kind, not label", function () {
    var a = host("chart-kind-a");
    var b = host("chart-kind-b");
    var steps = function (prefix) {
      return ["model", "search", "gate", "profile", "unknown"].map(function (k, i) {
        return { label: prefix + k, kind: k, start: i * 1000, dur: 800 };
      });
    };
    C.mount(a, {
      type: "timeline",
      title: "D:ka",
      data: { total: 5000, steps: steps("D:first-") },
    });
    C.mount(b, {
      type: "timeline",
      title: "D:kb",
      data: { total: 5000, steps: steps("D:renamed-") },
    });
    var cls = function (el) {
      return $$(".mcc-tl__seg", el).map(function (s) {
        return s.className;
      });
    };
    var ca = cls(a);
    var want = ["mcc-c1", "mcc-c2", "mcc-c6", "mcc-c3", "mcc-other"];
    var okKinds = want.every(function (w, i) {
      return ca[i] && ca[i].indexOf(w) >= 0;
    });
    var same = JSON.stringify(ca) === JSON.stringify(cls(b));
    var fills = $$(".mcc-tl__seg", a).map(function (s) {
      return css(s, "background-color");
    });
    var distinct = new Set(fills.slice(0, 4)).size === 4;
    return okKinds && same && distinct
      ? true
      : "classes " + JSON.stringify(ca) + ", same " + same + ", fills " + JSON.stringify(fills);
  });

  // ---- DS-21 time zone: the configured zone and tag, not UTC or a fixed zone
  probe("DS-21 time zone and tag come from configure()", function () {
    var tag = C.tz();
    $("#meta").appendChild(tag);
    var t = Date.UTC(2026, 10, 1, 12, 0);
    var want = new Intl.DateTimeFormat("en-GB", {
      timeZone: TZ,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date(t));
    var got = C.fmt.time(t);
    var utc = C.fmt.time(t, "UTC");
    return tag.textContent === TZ_LABEL && got === want && utc === "12:00"
      ? true
      : "tag " + tag.textContent + ", time " + got + " want " + want + ", utc " + utc;
  });

  // ---- freshness chip in the split tile (DS-06 places it)
  probe("freshness chip mounts", function () {
    $("#tile-chip").appendChild(C.chip("live"));
    return true;
  });

  // ---- MCUI behaviour
  probe("MCUI wires the page", function () {
    var made = U.init(document);
    return made.length > 0 ? true : "nothing wired";
  });
  probe("DS-21 MCUI date range uses the configured zone for today", function () {
    var p = {};
    new Intl.DateTimeFormat("en-US", {
      timeZone: TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(new Date())
      .forEach(function (x) {
        p[x.type] = x.value;
      });
    var today = p.year + "-" + p.month + "-" + p.day;
    var to = $("#drange [data-to]");
    var sum = $("#drange-sum").textContent;
    return to.value === today && sum.indexOf("[[range.summary]]") === 0
      ? true
      : "to " + to.value + " want " + today + ", summary " + JSON.stringify(sum);
  });
  probe("DS-21 rail toggle names come from labels", function () {
    var b = $("#railtoggle");
    return /^\[\[rail\.(collapse|expand)\]\]$/.test(b.getAttribute("aria-label") || "")
      ? true
      : "aria-label " + b.getAttribute("aria-label");
  });

  // ---- component styles (DS-03 to DS-07, DS-09, DS-11, DS-13, DS-18, DS-19)
  probe("DS-03 split number draws a divider", function () {
    var d = $("#tile-split .stile__div").getBoundingClientRect();
    return d.width > 0 && d.height > 0 ? true : "divider " + d.width + "x" + d.height;
  });
  probe("DS-04 near and over take data-warn and data-down", function () {
    var near = css($("#num-near"), "color");
    var over = css($("#num-over"), "color");
    var warn = resolved("color", "var(--data-warn)");
    var down = resolved("color", "var(--data-down)");
    return near === warn && over === down && warn !== down
      ? true
      : "near " + near + "/" + warn + ", over " + over + "/" + down;
  });
  probe("DS-05 the 2 x 2 grid parts are styled", function () {
    var v = $("#grid-v");
    return css(v.parentNode.parentNode, "display") === "grid"
      ? true
      : "grid display " + css(v.parentNode.parentNode, "display");
  });
  probe("DS-06 the chip sits top right in the tile head", function () {
    var tile = $("#tile-split").getBoundingClientRect();
    var chip = $("#tile-chip").getBoundingClientRect();
    var name = $("#tile-split .stile__name").getBoundingClientRect();
    return chip.width > 0 &&
      chip.left > name.right &&
      tile.right - chip.right < 40 &&
      chip.top - tile.top < 40
      ? true
      : "chip " +
          JSON.stringify([chip.left, chip.top, chip.right]) +
          " tile " +
          JSON.stringify([tile.left, tile.top, tile.right]);
  });
  probe("DS-07 owner mark is sage", function () {
    var got = css($("#owner-mark"), "color");
    var sage = resolved("color", "var(--color-signal)");
    return got === sage ? true : got + " != " + sage;
  });
  probe("DS-11 chart card frame", function () {
    var c = $("#ccard");
    var page = css(document.body, "background-color");
    return css(c, "background-color") !== page && css(c, "border-top-style") !== "none"
      ? true
      : "bg " + css(c, "background-color") + " page " + page;
  });
  probe("DS-13 row opener truncates", function () {
    var b = $("#dt-open");
    return css(b, "text-overflow") === "ellipsis" && b.scrollWidth > b.clientWidth
      ? true
      : "overflow " + css(b, "text-overflow") + " " + b.scrollWidth + "/" + b.clientWidth;
  });
  probe("DS-18 a chip takes the opposite step on a surface", function () {
    var onSurface = css($("#chip-surface"), "background-color");
    var onPage = css($("#chip-page"), "background-color");
    return onSurface !== onPage ? true : "both " + onSurface;
  });
  probe("DS-19 picking other shows the box; ready() waits for text", function () {
    var box = $("#other-box");
    var api = box.__mcui;
    if (!api || typeof api.ready !== "function") return "chipsOther not wired";
    var other = $("#why-other");
    other.checked = true;
    other.dispatchEvent(new Event("change", { bubbles: true }));
    var shown = !box.hidden;
    var before = api.ready();
    var t = $("#other-text");
    t.value = "D:reason";
    t.dispatchEvent(new Event("input", { bubbles: true }));
    var after = api.ready();
    return shown && before === false && after === true
      ? true
      : "shown " + shown + ", ready " + before + " then " + after;
  });

  // ---- Batch 2: DS-15 side panel, DS-16 queue row, DS-17 toast with an action
  var phone = window.innerWidth <= 720;
  probe("DS-15 split panel: width, limits, label, close and open", function () {
    var el = $("#split");
    var api = el.__mcui;
    if (
      !api ||
      typeof api.width !== "function" ||
      typeof api.open !== "function" ||
      typeof api.close !== "function"
    )
      return "MCUI.split not wired";
    var h = $("#split-handle");
    // the list's width is also capped so the detail keeps 440 px: give the panes room to test 360
    if (!phone) el.style.setProperty("width", "1000px");
    api.width(360);
    var w360 = css(el, "--split-list-w");
    var vt = h.getAttribute("aria-valuetext");
    api.width(100);
    var clamped = Number(h.getAttribute("aria-valuenow"));
    api.width(400);
    el.style.removeProperty("width");
    // a phone has no divider (the panel is a full-screen sheet), so widths are a laptop check
    if (!phone && (w360 !== "360px" || vt !== "[[split.value]] 360" || clamped < 340))
      return "width " + w360 + ", valuetext " + vt + ", clamped " + clamped;
    api.close();
    var closed = el.classList.contains("is-closed");
    api.open($("#qrow1"));
    var reopened = phone
      ? $("#split-detail").classList.contains("is-open")
      : !el.classList.contains("is-closed");
    api.close();
    api.open($("#qrow2"));
    if (phone) api.close();
    return closed && reopened ? true : "closed " + closed + ", reopened " + reopened;
  });
  probe("DS-15 the panel is the large modal in its panel form", function () {
    var p = $("#panel");
    return css(p, "position") !== "fixed" || phone ? true : "panel position " + css(p, "position");
  });
  probe("DS-16 queue row: selected fill and a two-line clamp", function () {
    $("#qrow1-q").textContent = "D:" + new Array(60).join("long-question ");
    // the selected fill is a tint layer over the surface plus a sage bar, so compare the painted layers
    var paint = function (el) {
      return css(el, "background-image") + " | " + css(el, "box-shadow");
    };
    var sel = paint($("#qrow2"));
    var plain = paint($("#qrow1"));
    var clamp = css($("#qrow1-q"), "-webkit-line-clamp");
    var lh = parseFloat(css($("#qrow1-q"), "line-height"));
    var hgt = $("#qrow1-q").offsetHeight; // CSS px, like line-height (the wide step's zoom scales the box)
    return sel !== plain && clamp === "2" && hgt <= lh * 2 + 1
      ? true
      : "selected " + sel + " plain " + plain + ", clamp " + clamp + ", height " + hgt + "/" + lh;
  });
  probe("DS-17 toast action and its region", function () {
    var a = $("#toast-action");
    var pos = css($("#toasts"), "position");
    return a.getBoundingClientRect().width > 0 && (pos === "sticky" || pos === "fixed")
      ? true
      : "action width " + a.getBoundingClientRect().width + ", region " + pos;
  });

  // ---- Batch 3: DS-23 strip and heatmap options, DS-24 durations, DS-25 control row, DS-26 stat row, DS-27 compact table
  probe("DS-23 strip: roomy rows, figures only, tick legend", function () {
    var el = host("chart-strip-roomy");
    C.mount(el, {
      type: "strip",
      title: "D:strip-roomy",
      format: "duration",
      valuesOnly: true,
      rowHeight: 76,
      barHeight: 20,
      data: [
        { label: "D:r1", p50: 9600, p95: 21300, min: 4100, max: 46000, n: 3 },
        { label: "D:r2", p50: 947, p95: 3100, color: "c2" },
      ],
    });
    var boxes = $$("rect.mcc-range", el).map(function (r) {
      return r.getAttribute("height");
    });
    var ticks = $$(".mcc-sw--tick", el).length;
    var legend = el.textContent;
    var values = $$("text.mcc-value", el).map(function (t) {
      return t.textContent;
    });
    var ok =
      boxes.length === 2 &&
      boxes.every(function (b) {
        return b === "20";
      }) &&
      ticks === 2 &&
      legend.indexOf("[[strip.typicalLeft]]") >= 0 &&
      legend.indexOf("[[strip.slowEndRight]]") >= 0 &&
      values.indexOf("9.6s") >= 0;
    return ok
      ? true
      : "boxes " +
          JSON.stringify(boxes) +
          ", ticks " +
          ticks +
          ", values " +
          JSON.stringify(values);
  });
  probe("DS-23 heatmap: fill, lead-in and axis label", function () {
    var el = host("chart-heat-fill");
    C.mount(el, {
      type: "heatmap",
      title: "D:heat-fill",
      fill: true,
      cellHeight: 26,
      legendLabel: "D:lead-in",
      axisLabel: "D:hours",
      valueLabel: "D:count",
      data: Array.apply(null, Array(7)).map(function (_, w) {
        return Array.apply(null, Array(24)).map(function (_, h) {
          return (w + h) % 4;
        });
      }),
    });
    var cells = $$("rect", el).filter(function (r) {
      return /mcc-seq|mcc-cell0/.test(r.getAttribute("class") || "");
    });
    var w = cells.length ? Number(cells[0].getAttribute("width")) : 0;
    var lead = $(".mcc-key--lead", el);
    var axis = $$("text.mcc-axis", el).some(function (t) {
      return t.textContent === "D:hours";
    });
    // fill: the row of cells reaches the chart's right edge (cells grow past 22 px on a wide chart and
    // shrink on a narrow one); a plain heatmap stops at 22 px cells instead
    var svgEl = $("svg[role=img]", el);
    var svgW = svgEl ? Number(svgEl.getAttribute("width")) : 0;
    var right = cells.reduce(function (m, r) {
      return Math.max(m, Number(r.getAttribute("x")) + Number(r.getAttribute("width")));
    }, 0);
    var fills = svgW > 0 && svgW - right <= Math.max(2, w);
    var wantWide = !phone; // on a phone 22 px cells already fill the width
    return cells.length === 168 &&
      (!wantWide || fills) &&
      lead &&
      lead.textContent === "D:lead-in" &&
      axis
      ? true
      : "cells " +
          cells.length +
          " width " +
          w +
          ", row ends " +
          right +
          " of " +
          svgW +
          ", lead " +
          (lead && lead.textContent) +
          ", axis " +
          axis;
  });
  probe("DS-24 durations have no space before the unit", function () {
    var got = [
      C.fmt.duration(947),
      C.fmt.duration(9600),
      C.fmt.duration(180000),
      C.fmt.duration(46 * 3600000),
      C.fmt.size(12),
    ];
    var want = ["947ms", "9.6s", "3min", "46h", "12.0 MB"];
    return JSON.stringify(got) === JSON.stringify(want) ? true : "got " + JSON.stringify(got);
  });
  probe("DS-25 page-head control row: filter left, range right (stacked on a phone)", function () {
    var f = $("#filter").getBoundingClientRect();
    var r = $("#drange2").getBoundingClientRect();
    if (f.width === 0 || r.width === 0) return "controls not shown";
    if (phone)
      return r.top >= f.bottom - 1 ? true : "not stacked: filter " + f.bottom + ", range " + r.top;
    return f.right <= r.left && Math.abs(f.top - r.top) < 2
      ? true
      : "filter " +
          JSON.stringify([f.left, f.right, f.top]) +
          ", range " +
          JSON.stringify([r.left, r.top]);
  });
  probe("DS-26 stat row columns follow the width", function () {
    var cols = css($("#stats"), "grid-template-columns").split(" ").filter(Boolean).length;
    var want = window.innerWidth > 1100 ? 6 : window.innerWidth > 720 ? 3 : 2;
    var pad = css($("#stats .stat--compact"), "padding-top");
    return cols === want && pad === "12px"
      ? true
      : "columns " + cols + " want " + want + ", padding " + pad;
  });
  probe("DS-27 compact table scrolls in its wrapper, never the page", function () {
    $("#dtc").style.setProperty("min-width", "860px");
    var wrap = $("#dtscroll");
    var ox = css(wrap, "overflow-x");
    var size = css($("#dtc-cell"), "font-size");
    var pageFits = document.documentElement.scrollWidth <= window.innerWidth;
    return css(wrap, "position") === "relative" &&
      (ox === "auto" || ox === "scroll") &&
      size === "12.5px" &&
      pageFits
      ? true
      : "position " +
          css(wrap, "position") +
          ", overflow " +
          ox +
          ", font " +
          size +
          ", page fits " +
          pageFits;
  });

  // ---- Batch 4: DS-28 several lines, DS-29 budget card, DS-30 five across, DS-31 line stack, DS-32 plain badge
  var lines = {
    type: "line",
    title: "D:lines",
    daily: true,
    series: [
      { key: "a", label: "D:la", color: "c6" },
      { key: "b", label: "D:lb", color: "c3" },
    ],
    data: days(10, function (d, i) {
      return { t: d, v: { a: 20 + i, b: i === 4 ? null : 2 + (i % 3) } };
    }),
  };
  probe("DS-28 several series on one scale: a line, a key and a column each", function () {
    var el = host("chart-lines");
    var ch = C.mount(el, Object.assign({}, lines, { area: true }));
    var lns = $$("path.mcc-line", el).length;
    var areas = $$("path.mcc-area", el).length;
    var keys = $$(".mcc-key", el).length;
    var root = $("svg[role=img]", el);
    var said = (root && root.getAttribute("aria-label")) || "";
    var items = (said.match(/\[\[summary\.linesItem\]\]/g) || []).length;
    ch.setTable(true);
    var cols = $$(".mcc-dt thead th", el).length;
    var bare = host("chart-lines-bare");
    C.mount(bare, lines);
    var noArea = $$("path.mcc-area", bare).length;
    return lns === 2 &&
      areas === 2 &&
      keys === 2 &&
      said.indexOf("[[summary.lines]]") === 0 &&
      items === 2 &&
      cols === 3 &&
      noArea === 0
      ? true
      : "lines " +
          lns +
          ", areas " +
          areas +
          "/" +
          noArea +
          ", keys " +
          keys +
          ", columns " +
          cols +
          ", summary " +
          JSON.stringify(said);
  });
  probe("DS-29 budget card: bare meter, near and over number, facts grid", function () {
    var m = $("#bmeter");
    C.mount(m, {
      type: "meter",
      title: "D:budget",
      head: false,
      format: "money",
      data: { value: 40, max: 50, alertAt: 90 },
    });
    var head = $$(".meter__head", m).length;
    var track = $(".meter__track", m);
    var near = css($("#bnum-near .stat__value"), "color");
    var over = css($("#bnum-over .stat__value"), "color");
    var wantNear = resolved("color", "var(--data-warn)");
    var wantOver = resolved("color", "var(--data-down)");
    var size = css($("#bnum-near .stat__value"), "font-size");
    var cols = css($("#bfacts"), "grid-template-columns").split(" ").filter(Boolean).length;
    var wantCols = window.innerWidth > 720 ? 4 : 2;
    return head === 0 &&
      track &&
      track.getAttribute("aria-label") &&
      near === wantNear &&
      over === wantOver &&
      near !== over &&
      size === "32px" &&
      cols === wantCols
      ? true
      : "head " +
          head +
          ", near " +
          near +
          " want " +
          wantNear +
          ", over " +
          over +
          " want " +
          wantOver +
          ", size " +
          size +
          ", fact columns " +
          cols +
          " want " +
          wantCols;
  });
  probe("DS-30 five across: 5, 3 or 2 columns, the fifth across both on a phone", function () {
    var grid = $("#stats5");
    var cols = css(grid, "grid-template-columns").split(" ").filter(Boolean).length;
    var want = window.innerWidth > 1100 ? 5 : window.innerWidth > 720 ? 3 : 2;
    var fifth = $("#stats5-fifth").getBoundingClientRect().width;
    var full = grid.getBoundingClientRect().width;
    var spans = Math.abs(fifth - full) < 1;
    return cols === want && (want !== 2 || spans)
      ? true
      : "columns " + cols + " want " + want + ", fifth " + fifth + " of " + full;
  });
  probe("DS-31 line stack: 14 px apart, key row parts, 110 px lines", function () {
    ["ls-line1", "ls-line2"].forEach(function (id, i) {
      C.mount($("#" + id), {
        type: "line",
        title: "D:ls" + i,
        daily: true,
        height: 110,
        legend: false,
        series: [{ key: "v", label: "D:ls" + i, color: i ? "c3" : "c6" }],
        data: days(10, function (d, k) {
          return { t: d, v: (i ? 2 : 200) + k };
        }),
      });
    });
    var gap = css($("#linestack"), "row-gap");
    var name = css($("#ls-name"), "font-size");
    var nameColour = css($("#ls-name"), "color");
    var wantColour = resolved("color", "var(--text-secondary)");
    var total = css($("#ls-total"), "font-family");
    var wantFont = resolved("font-family", "var(--font-display)");
    var heights = $$("#linestack svg[role=img]").map(function (s) {
      return s.getAttribute("height");
    });
    return gap === "14px" &&
      name === "12px" &&
      nameColour === wantColour &&
      total === wantFont &&
      heights.length === 2 &&
      heights.every(function (h) {
        return h === "110";
      })
      ? true
      : "gap " +
          gap +
          ", name " +
          name +
          " " +
          nameColour +
          ", total font " +
          total +
          ", heights " +
          JSON.stringify(heights);
  });
  probe("DS-32 a plain badge takes the opposite step; a toned one keeps its tint", function () {
    var page = css($("#badge-page"), "background-color");
    var card = css($("#badge-card"), "background-color");
    var tone = css($("#badge-tone"), "background-color");
    var surface = resolved("background-color", "var(--bg-surface)");
    var primary = resolved("background-color", "var(--bg-primary)");
    var tint = resolved("background-color", "var(--data-up-bg)");
    return page === surface && card === primary && page !== card && tone === tint
      ? true
      : "page " +
          page +
          " want " +
          surface +
          ", card " +
          card +
          " want " +
          primary +
          ", toned " +
          tone +
          " want " +
          tint;
  });
  // ---- Batch 5: DS-33 ranked list, DS-34 filter checklist, DS-35 filter pills, DS-36 small switch
  probe(
    "DS-33 ranked list: share bar, hidden rows, ticked and empty rows, percent column",
    function () {
      var full = $("#rl-bar-full");
      var half = $("#rl-bar-half");
      full.style.setProperty("--share", "100%");
      half.style.setProperty("--share", "50%");
      var fill = function (b) {
        return parseFloat(getComputedStyle(b, "::after").width) / b.offsetWidth; // both in CSS px
      };
      var fFull = fill(full);
      var fHalf = fill(half);
      var barH = css(half, "height");
      var fillColour = getComputedStyle(half, "::after").backgroundColor;
      var wantFill = resolved("background-color", "var(--chart-1)");
      var name = css($("#rl-on .rlist__name"), "font-size");
      var onWeight = css($("#rl-on .rlist__name"), "font-weight");
      var noneColour = css($("#rl-none-name"), "color");
      var muted = resolved("color", "var(--text-muted)");
      var num = css($("#rl-on .rlist__n"), "font-family");
      var display = resolved("font-family", "var(--font-display)");
      var hiddenRow = css($("#rl-hidden"), "display");
      var pctCols = css($("#rl-pct-row"), "grid-template-columns")
        .split(" ")
        .filter(Boolean).length;
      var plainCols = css($("#rl-on"), "grid-template-columns").split(" ").filter(Boolean).length;
      return Math.abs(fFull - 1) < 0.02 &&
        Math.abs(fHalf - 0.5) < 0.02 &&
        barH === "8px" &&
        fillColour === wantFill &&
        name === "12.5px" &&
        onWeight === "600" &&
        noneColour === muted &&
        num === display &&
        hiddenRow === "none" &&
        pctCols === 4 &&
        plainCols === 3
        ? true
        : "fill " +
            fFull.toFixed(2) +
            "/" +
            fHalf.toFixed(2) +
            ", bar " +
            barH +
            " " +
            fillColour +
            ", name " +
            name +
            " " +
            onWeight +
            ", none " +
            noneColour +
            ", count font " +
            num +
            ", hidden row " +
            hiddenRow +
            ", columns " +
            plainCols +
            "/" +
            pctCols;
    },
  );
  probe("DS-34 filter checklist: opens, searches, applies, closes, placed by room", function () {
    if (typeof U.checklist !== "function") return "no MCUI.checklist";
    var btn = $("#fbtn");
    var pop = $("#fpop");
    var applied = null;
    btn.addEventListener("mcui:apply", function (e) {
      applied = e.detail && e.detail.values;
    });
    var f = U.checklist(btn);
    var fails = [];
    function want(ok, what) {
      if (!ok) fails.push(what);
    }
    // laptop: room below the button, so it opens below; phone: a bottom sheet with the page locked
    btn.scrollIntoView({ block: "start" });
    f.open();
    want(!pop.hidden && btn.getAttribute("aria-expanded") === "true", "opens");
    want(css(pop, "box-shadow") !== "none", "overlay shadow");
    if (phone) {
      want(css(pop, "position") === "fixed", "phone sheet is fixed, got " + css(pop, "position"));
      want(!$("#fscrim").hidden && css($("#fscrim"), "display") === "block", "phone scrim shows");
      want(document.documentElement.classList.contains("is-locked"), "phone page locked");
      want(document.activeElement === $("#fcheck1"), "phone focus on the first checkbox");
    } else {
      want(pop.offsetWidth === 300, "300 CSS px wide, got " + pop.offsetWidth);
      want(
        pop.getBoundingClientRect().top >= btn.getBoundingClientRect().bottom,
        "opens below with room below",
      );
      want(document.activeElement === $("#fsearch"), "laptop focus on the search");
    }
    // search: shown past 8 rows; filters rows; "nothing matches"
    var search = $("#fsearch");
    want(!search.hidden, "search shows with 9 rows");
    search.value = "alpha";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    var shown = $$("#flist > li").filter(function (li) {
      return !li.hidden;
    }).length;
    want(shown === 1, "search leaves 1 row, got " + shown);
    search.value = "zzz";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    want(!$("#fempty").hidden, "empty line shows");
    // tick two: Apply reads applyN; the checkbox takes the signal fill
    $$("#flist input")
      .slice(0, 2)
      .forEach(function (c) {
        c.checked = true;
        c.dispatchEvent(new Event("change", { bubbles: true }));
      });
    want(
      $("#fapply").textContent === "[[filter.applyN]] 2",
      "apply label " + $("#fapply").textContent,
    );
    want(
      css($("#fcheck1 + .check__box"), "background-color") ===
        resolved("background-color", "var(--color-signal)"),
      "checked box is signal",
    );
    $("#fapply").click();
    want(pop.hidden, "apply closes");
    want(JSON.stringify(applied) === '["v1","v2"]', "mcui:apply values " + JSON.stringify(applied));
    want(btn.classList.contains("is-on"), "button lights up");
    want($(".fbtn__n", btn).textContent === "2", "button count");
    want(
      $(".vh", btn).textContent === "[[filter.selected]] 2",
      "hidden count " + $(".vh", btn).textContent,
    );
    want(document.activeElement === btn, "focus back on the button");
    want(!document.documentElement.classList.contains("is-locked"), "page unlocked");
    // Escape closes without applying
    f.open();
    $$("#flist input")[2].checked = true;
    pop.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    want(pop.hidden && document.activeElement === btn, "escape closes, focus back");
    want(JSON.stringify(f.values()) === '["v1","v2"]', "escape does not apply");
    // laptop: little room below and more above, so it opens above
    if (!phone) {
      btn.scrollIntoView({ block: "end" });
      f.open();
      want(
        pop.getBoundingClientRect().bottom <= btn.getBoundingClientRect().top,
        "opens above when the room below is short",
      );
      f.close();
    }
    window.scrollTo(0, 0);
    return fails.length ? fails.join("; ") : true;
  });
  probe("DS-35 filter pills: signal pill, 280 px cap, group label, summary values", function () {
    var pill = $("#fpill");
    var signal = resolved("color", "var(--color-signal)");
    var dim = $("#fpills-dim");
    var b = $("#fsum-b");
    var got = {
      border: css(pill, "border-top-color"),
      colour: css(pill, "color"),
      size: css(pill, "font-size"),
      weight: css(pill, "font-weight"),
      max: css(pill, "max-width"),
      x: css($(".fpills__x", pill), "width"),
      dim: css(dim, "font-size") + " " + css(dim, "text-transform"),
      sum: css($("#fsum"), "font-size"),
      b: css(b, "font-weight"),
    };
    return got.border === signal &&
      got.colour === signal &&
      got.size === "12px" &&
      got.weight === "600" &&
      got.max === "280px" &&
      got.x === "13px" &&
      got.dim === "10.5px uppercase" &&
      got.sum === "12.5px" &&
      got.b === "600"
      ? true
      : JSON.stringify(got);
  });
  probe("DS-36 the small switch: 11.5 px, 4 / 11 px padding", function () {
    var b = $("#segsm button");
    var got = css(b, "font-size") + " " + css(b, "padding-top") + " " + css(b, "padding-left");
    return got === "11.5px 4px 11px" ? true : got;
  });

  // ---- Batch 6 (Search): DS-37 two scales, DS-38 figure tiles, DS-39 teal, DS-40 share strip, DS-41 chevron + change list
  probe(
    "DS-37 two scales: axis titles, an upside-down scale, a dotted line and its key",
    function () {
      var el = host("chart-scales");
      C.mount(el, {
        type: "line",
        title: "D:search",
        daily: true,
        series: [
          { key: "g", label: "D:clicks", color: "c1", scale: "left" },
          { key: "b", label: "D:bing", color: "c1", scale: "left", dotted: true },
          { key: "p", label: "D:position", color: "c7", scale: "right" },
        ],
        scales: {
          left: { title: "D:clk" },
          right: { title: "D:pos", invert: true, format: "ratio" },
        },
        lineKey: { solid: "D:solid", dotted: "D:dotted" },
        data: days(10, function (d, i) {
          return { t: d, v: { g: 20 + i, b: 5 + (i % 3), p: 3 + (i % 7) } }; // worst position 9 -> bottom 11
        }),
      });
      var fails = [];
      function want(ok, what) {
        if (!ok) fails.push(what);
      }
      var titles = $$(".mcc-axtitle", el);
      var left = titles.filter(function (t) {
        return t.getAttribute("data-side") === "left";
      })[0];
      var right = titles.filter(function (t) {
        return t.getAttribute("data-side") === "right";
      })[0];
      want(titles.length === 2 && left && right, "two axis titles, got " + titles.length);
      if (left && right) {
        want(left.textContent === "[[axis.titleLeft]] D:clk", "left title " + left.textContent);
        want(right.textContent === "[[axis.titleRight]] D:pos", "right title " + right.textContent);
        want(right.classList.contains("mcc-c7"), "right title in its line's colour class");
      }
      // the right-hand ticks: plain whole numbers anchored at the start (day labels read MM-DD)
      var ticks = $$("text.mcc-axis", el).filter(function (t) {
        return t.getAttribute("text-anchor") === "start" && /^\d+$/.test(t.textContent);
      });
      var byText = {};
      ticks.forEach(function (t) {
        byText[t.textContent] = +t.getAttribute("y");
      });
      var keys = Object.keys(byText).sort();
      want(keys.join(",") === "1,11,6", "right ticks " + keys.join(","));
      want(byText["1"] < byText["11"], "1 at the top, 11 at the bottom");
      want($$("path.mcc-line--dots", el).length === 1, "one dotted line");
      want($$("path.mcc-area", el).length === 2, "no shade under the dotted line");
      want(
        $$(".mcc-key--solidline", el).length === 1 && $$(".mcc-key--dotline", el).length === 1,
        "line-style key",
      );
      var said =
        ($("svg[role=img]", el) || { getAttribute: function () {} }).getAttribute("aria-label") ||
        "";
      want(said.indexOf("[[summary.twoScales]]") >= 0, "summary names both scales");
      want(said.indexOf("[[summary.linesAvg]]") >= 0, "an upside-down scale is said as an average");
      return fails.length ? fails.join("; ") : true;
    },
  );
  probe(
    "DS-38 figure tiles: four across by their own width, pressed bar and check, unpressed value",
    function () {
      var row = $("#stats4");
      var tiles = $$(".stat", row);
      var top = tiles[0].offsetTop;
      var across = tiles.filter(function (t) {
        return t.offsetTop === top;
      }).length;
      var wantAcross = row.offsetWidth >= 640 ? 4 : 2; // the row's own width, not the window's
      var on = $("#st4-on");
      var bar = css(on, "box-shadow");
      var c1 = resolved("color", "var(--chart-1)");
      var check = css($("#st4-check"), "background-color");
      var c1bg = resolved("background-color", "var(--chart-1)");
      var offValue = css($("#st4-off-v"), "color");
      var secondary = resolved("color", "var(--text-secondary)");
      return across === wantAcross &&
        bar.indexOf(c1) === 0 &&
        / 0px 3px 0px 0px inset$/.test(bar) &&
        check === c1bg &&
        offValue === secondary
        ? true
        : "across " +
            across +
            " want " +
            wantAcross +
            " (row " +
            row.offsetWidth +
            " px), bar " +
            bar +
            ", check " +
            check +
            " want " +
            c1bg +
            ", unpressed value " +
            offValue +
            " want " +
            secondary;
    },
  );
  probe("DS-39 chart colour 7 (teal) is defined and drawn", function () {
    var raw = getComputedStyle(document.documentElement).getPropertyValue("--chart-7").trim();
    var el = host("chart-c7");
    var s = document.createElement("span");
    s.className = "mcc-c7";
    el.appendChild(s);
    var got = css(s, "color");
    var want = resolved("color", "var(--chart-7)");
    var text = css(el, "color");
    var tile = css($("#st4-teal"), "box-shadow");
    return raw !== "" && got === want && got !== text && tile.indexOf(want) === 0
      ? true
      : "--chart-7 '" +
          raw +
          "', .mcc-c7 " +
          got +
          " want " +
          want +
          " (text " +
          text +
          "), teal tile " +
          tile;
  });
  probe(
    "DS-40 share strip: parts sized by share, 1 px borders, warn and dashed tones",
    function () {
      $("#ss-a").style.setProperty("--share", "13");
      $("#ss-b").style.setProperty("--share", "5");
      $("#ss-c").style.setProperty("--share", "6");
      var a = $("#ss-a").offsetWidth;
      var b = $("#ss-b").offsetWidth;
      var c = $("#ss-c").offsetWidth;
      var zoom = parseFloat(css($("#app"), "zoom") || "1"); // at the wide step a 1 px border reads 0.8 px under zoom 1.25
      var got = {
        order: a > b && a >= c && c >= b, // narrow: the small parts stop at their 5.5 em floor, so they may tie
        border:
          Math.round(parseFloat(css($("#ss-a"), "border-top-width")) * zoom * 100) / 100 + "px",
        warn: css($("#ss-b"), "border-top-color") === resolved("color", "var(--data-warn)"),
        dashed: css($("#ss-c"), "border-top-style"),
        count: css($("#ss-n"), "font-family") === resolved("font-family", "var(--font-display)"),
      };
      return got.order && got.border === "1px" && got.warn && got.dashed === "dashed" && got.count
        ? true
        : JSON.stringify(got) + " widths " + [a, b, c].join("/");
    },
  );
  probe(
    "DS-41 row chevron and change list: columns by width, row parts, all N at the right edge",
    function () {
      var fails = [];
      function want(ok, what) {
        if (!ok) fails.push(what);
      }
      var cell = $("#dtgo-cell");
      want(
        css(cell, "padding-left") === "4px",
        "chevron cell padding " + css(cell, "padding-left"),
      );
      want(
        css($(".ico", cell), "stroke") === resolved("color", "var(--text-muted)"),
        "muted chevron",
      );
      want(css($("#dtgo-row"), "cursor") === "pointer", "the row is the target");
      var list = $("#clist");
      var cols = css(list, "grid-template-columns").split(" ").filter(Boolean).length;
      var wantCols = list.offsetWidth >= 720 ? 2 : 1; // two columns of at least 344 px with 32 px between
      want(
        cols === wantCols,
        "columns " + cols + " want " + wantCols + " (list " + list.offsetWidth + " px)",
      );
      var narrow = window.innerWidth <= 460;
      var tracks = css($("#cl-row"), "grid-template-columns").split(" ").filter(Boolean).length;
      want(tracks === (narrow ? 3 : 4), "row tracks " + tracks);
      want(
        css($("#cl-was"), "display") === (narrow ? "none" : "block"),
        "before -> after shown above 460 px only",
      );
      want(css($("#cl-d"), "font-size") === "18px", "change 18 px");
      var more = $("#cl-more").getBoundingClientRect();
      var col = $("#cl-up").getBoundingClientRect();
      want(
        Math.abs(more.right - col.right) < 1.5 && more.width < col.width / 2,
        "all N at the right edge",
      );
      return fails.length ? fails.join("; ") : true;
    },
  );
  probe(
    "DS-42 the side panel fills its pane at every step; a plain large modal stays 720 px wide",
    function () {
      if (phone) return true; // a phone shows the panel as a full-screen sheet, opened from a row
      var p = $("#panel");
      var pane = $("#split-detail");
      var fails = [];
      if (css(p, "max-height") !== "none") fails.push("panel max-height " + css(p, "max-height"));
      if (css(p, "min-width") !== "0px") fails.push("panel min-width " + css(p, "min-width"));
      if (Math.abs(p.offsetWidth - pane.clientWidth) > 1)
        fails.push("panel " + p.offsetWidth + " px in a " + pane.clientWidth + " px pane");
      if (window.innerWidth >= 1600) {
        var wrap = $("#lgwrap");
        wrap.hidden = false;
        var plain = $("#lgplain").offsetWidth;
        wrap.hidden = true;
        if (plain !== 720) fails.push("plain large modal " + plain + " px");
      }
      return fails.length ? fails.join("; ") : true;
    },
  );

  // ---- DS-42 page widths (three steps) and DS-43 expand all / collapse all
  probe("DS-42 page widths: content cap, side padding and the wide step's scale", function () {
    var w = window.innerWidth;
    var app = $("#app");
    var main = $(".app__main", app);
    var wrap = $(".app__wrap", app);
    var zoom = parseFloat(css(app, "zoom") || "1");
    var wantZoom = w >= 1600 ? 1.25 : 1;
    // rendered side padding: the gap between the main column's edge and its content
    var pad = Math.round(wrap.getBoundingClientRect().left - main.getBoundingClientRect().left);
    var wantPad = w <= 720 ? 24 : w >= 1600 ? 80 : 64;
    var cap = css(wrap, "max-width");
    var wantCap = w <= 720 ? cap : "1280px";
    var midCollapsed = app.classList.contains("is-rail-collapsed");
    var wantMid = w > 720 && w <= 1100;
    return zoom === wantZoom && pad === wantPad && cap === wantCap && midCollapsed === wantMid
      ? true
      : "width " +
          w +
          ": zoom " +
          zoom +
          " want " +
          wantZoom +
          ", padding " +
          pad +
          " want " +
          wantPad +
          ", cap " +
          cap +
          ", rail collapsed " +
          midCollapsed +
          " want " +
          wantMid;
  });
  probe("DS-43 timeline: expand all, collapse all, several open at once", function () {
    var el = host("chart-timeline-all");
    var ch = C.mount(el, {
      type: "timeline",
      title: "D:tl-all",
      expandable: true,
      data: {
        total: 3000,
        steps: [
          { label: "D:a0", kind: "model", start: 0, dur: 800 },
          { label: "D:a1", kind: "search", start: 900, dur: 800 },
          { label: "D:a2", kind: "gate", start: 1800, dur: 800 },
        ],
      },
    });
    function open() {
      return $$('.mcc-tl__toggle[aria-expanded="true"]', el).length;
    }
    function row(i) {
      return $$(".mcc-tl__toggle", el)[i];
    }
    var all = $(".mcc-tl__all", el);
    if (!all) return "no expand-all button";
    if (typeof ch.openAll !== "function") return "no openAll()";
    var fails = [];
    function want(ok, what) {
      if (!ok) fails.push(what);
    }
    want(all.textContent === "[[timeline.expandAll]]", "label " + all.textContent);
    want(all.getAttribute("aria-expanded") === "false", "starts not expanded");
    want((all.getAttribute("aria-controls") || "").split(" ").length === 3, "controls every step");
    want(css(all, "font-size") === "11px", "11 px");
    want(css(all, "color") === resolved("color", "var(--color-signal)"), "signal colour");
    all.click();
    want(open() === 3, "expand all opens 3, got " + open());
    want($$(".mcc-tl__seg.is-on", el).length === 3, "strip lights every open step");
    all = $(".mcc-tl__all", el);
    want(all.textContent === "[[timeline.collapseAll]]", "then reads collapse all");
    want(all.getAttribute("aria-expanded") === "true", "aria-expanded true");
    row(0).click();
    want(open() === 2, "several open: one row closes alone, got " + open());
    row(0).click();
    want(open() === 3, "several open: it reopens beside the others, got " + open());
    $(".mcc-tl__all", el).click();
    want(open() === 0, "collapse all closes every step");
    row(0).click();
    row(1).click();
    want(open() === 1 && row(1).getAttribute("aria-expanded") === "true", "default: one at a time");
    ch.openAll(true);
    want(open() === 3, "openAll(true)");
    ch.openAll(false);
    want(open() === 0, "openAll(false)");
    return fails.length ? fails.join("; ") : true;
  });
  probe("DS-21 a listed zone gets its own tag and hours", function () {
    var zone = "America/Los_Angeles";
    C.configure({ zones: { "America/Los_Angeles": "[[zone.listed]]" } });
    var t = Date.UTC(2026, 10, 1, 12, 0);
    var want = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date(t));
    var tag = C.fmt.zoneTag(zone);
    var got = C.fmt.time(t, zone);
    return tag === "[[zone.listed]]" && got === want
      ? true
      : "tag " + tag + ", time " + got + " want " + want;
  });

  // ---- Batch 7 (System): DS-44 part tiles, DS-45 lanes and day strip, DS-47 next-step note, DS-48 dark bar fills.
  // DS-46 (tooltips inside the window) and the DS-44 reason line need a real pointer: the spec runs those.
  var dark = document.documentElement.getAttribute("data-theme") === "dark";
  probe(
    "DS-44 part tiles: state tones, equal widths, columns by the box's width, a hidden reason",
    function () {
      var fails = [];
      function want(ok, what) {
        if (!ok) fails.push(what);
      }
      want(U && typeof U.ptiles === "function", "MCUI.ptiles");
      function mix(v, pct) {
        return "color-mix(in oklch, var(" + v + ") " + pct + "%, var(--bg-primary))";
      }
      var tones = {
        ok: dark
          ? [mix("--data-up", 11), mix("--data-up", 64)]
          : ["var(--data-up-bg)", "var(--data-up)"],
        warn: dark
          ? [mix("--data-warn", 12), mix("--data-warn", 60)]
          : ["var(--data-warn-bg)", "var(--data-warn)"],
        down: dark
          ? [mix("--data-down", 14), mix("--data-down", 70)]
          : ["var(--data-down-bg)", "var(--data-down)"],
      };
      Object.keys(tones).forEach(function (k) {
        var t = $("#pt-" + k);
        var bg = resolved("background-color", tones[k][0]);
        var edge = resolved("color", tones[k][1]);
        want(
          css(t, "background-color") === bg,
          k + " fill " + css(t, "background-color") + " want " + bg,
        );
        want(
          css(t, "border-top-color") === edge,
          k + " edge " + css(t, "border-top-color") + " want " + edge,
        );
      });
      var down = css($("#pt-down"), "box-shadow");
      want(/inset/.test(down) && /\b3px 0px 0px\b/.test(down), "down's 3 px left bar: " + down);
      var off = $("#pt-off");
      want(css(off, "border-top-style") === "dashed", "off dashed edge");
      want(css(off, "background-color") === "rgba(0, 0, 0, 0)", "off has no fill");
      var tip = $("#pt-ok-tip");
      want(css(tip, "display") === "none", "the reason is hidden until hover or focus");
      var zoom = parseFloat(css($("#app"), "zoom") || "1");
      var open = $("#pt-down");
      want(
        css(open, "outline-style") === "solid" &&
          Math.round(parseFloat(css(open, "outline-width")) * zoom) === 2 &&
          css(open, "outline-color") === resolved("color", "var(--color-signal)"),
        "open tile outline " + css(open, "outline"),
      );
      var tiles = $$(".ptile", $("#ptiles"));
      var widths = tiles.map(function (t) {
        return t.offsetWidth;
      });
      want(
        Math.max.apply(null, widths) - Math.min.apply(null, widths) <= 1,
        "every tile the same width: " + widths.join(","),
      );
      var box = $("#ptiles");
      var w =
        box.clientWidth -
        parseFloat(css(box, "padding-left")) -
        parseFloat(css(box, "padding-right"));
      function distinct(f) {
        return new Set(
          tiles.map(function (t) {
            return Math.round(f(t.getBoundingClientRect()));
          }),
        ).size;
      }
      var near = Math.abs(w - 1000) < 2 || Math.abs(w - 520) < 2; // a container query boundary: either layout is right
      if (!near) {
        if (w > 1000)
          want(
            distinct(function (r) {
              return r.top;
            }) === 1,
            "one row over 1,000 px (box " + w + ")",
          );
        else if (w > 520)
          want(
            distinct(function (r) {
              return r.top;
            }) === 3 &&
              distinct(function (r) {
                return r.left;
              }) === 4,
            "4 / 3 / 4 in four columns (box " +
              w +
              "): rows " +
              distinct(function (r) {
                return r.top;
              }) +
              ", columns " +
              distinct(function (r) {
                return r.left;
              }),
          );
        else
          want(
            distinct(function (r) {
              return r.left;
            }) === 2,
            "two across up to 520 px (box " + w + ")",
          );
      }
      return fails.length ? fails.join("; ") : true;
    },
  );
  probe(
    "DS-45 lanes on one axis and the day strip: one hover, ref labels, shares by colour",
    function () {
      var fails = [];
      function want(ok, what) {
        if (!ok) fails.push(what);
      }
      var t0 = Date.UTC(2026, 10, 1);
      var hours = [];
      for (var h = 0; h < 72; h++)
        hours.push({
          t: t0 + h * 3600000,
          v: {
            cpu: h === 30 ? null : 10 + (h % 9),
            peak: 30 + (h % 13),
            a: 400 + h,
            m: 300 + h,
            disk: 40000 + h * 10,
          },
        });
      var el = host("chart-lanes");
      var lanes = C.mount(el, {
        type: "lanes",
        title: "D:server",
        data: hours,
        lanes: [
          {
            key: "cpu",
            kind: "band",
            title: "D:cpu",
            format: "pct",
            max: 100,
            grid: [50],
            refs: [{ value: 90, label: "D:alert" }],
            series: [
              { key: "cpu", label: "D:avg", color: "c1" },
              { key: "peak", label: "D:peak" },
            ],
            now: "D:now",
          },
          {
            key: "mem",
            kind: "lines",
            title: "D:mem",
            format: "size",
            max: 1434,
            refs: [{ value: 1434, label: "D:cap" }],
            series: [
              { key: "a", label: "D:api", color: "c2" },
              { key: "m", label: "D:mcp", color: "c7" },
            ],
            now: "D:now",
          },
          {
            key: "disk",
            kind: "area",
            title: "D:disk",
            format: "size",
            max: 81920,
            series: [{ key: "disk", label: "D:used", color: "neutral" }],
            now: "D:now",
          },
          {
            key: "items",
            kind: "bars",
            title: "D:items",
            open: true,
            data: [0, 1, 2].map(function (i) {
              return {
                d: new Date(t0 + i * 86400000).toISOString().slice(0, 10),
                v: { b: 3 + i, g: 2 },
              };
            }),
            series: [
              { key: "b", label: "D:blogs", color: "c6" },
              { key: "g", label: "D:tg", color: "c4" },
            ],
            now: "D:now",
          },
        ],
      });
      want($$(".mcc-lane", el).length === 4, "lanes " + $$(".mcc-lane", el).length);
      want($$(".mcc-lanes__axis", el).length === 1, "one shared axis");
      want(
        $$(".mcc-lanes__cross", el).length === 1 && $$(".mcc-lanes__tip", el).length === 1,
        "one crosshair and one tooltip",
      );
      var refs = $$(".mcc-lane__reflabel", el).map(function (r) {
        return r.textContent;
      });
      want(
        refs.indexOf("D:alert") >= 0 && refs.indexOf("D:cap") >= 0,
        "ref labels on their lines: " + JSON.stringify(refs),
      );
      var group = $("[role=group]", el);
      want(
        group && /\[\[summary\.lanes\]\]/.test(group.getAttribute("aria-label") || ""),
        "one tab stop named by summary.lanes",
      );
      want($$("rect.mcc-lane__bar", el).length > 0, "the bars lane draws");
      // a missing hour (null) breaks the line: the CPU lane's average line is drawn in two runs, never across the gap
      var cpuLine = $(".mcc-lane path.mcc-lane__thin", el); // the first lane's average line (each peak run is its own path)
      var moves = cpuLine ? (cpuLine.getAttribute("d").match(/M/g) || []).length : 0;
      want(moves === 2, "a null hour breaks the line: " + moves + " runs");
      lanes.setTable(true);
      var sEl = host("chart-daystrip");
      var strip = C.mount(sEl, {
        type: "daystrip",
        title: "D:uptime",
        data: [100, 99.65, 94, null].map(function (v, i) {
          return {
            d: new Date(t0 + i * 86400000).toISOString().slice(0, 10),
            v: v,
            state: v == null ? "missing" : undefined,
          };
        }),
      });
      var st = $$("rect.mcc-day", sEl).map(function (r) {
        return (r.getAttribute("class").match(/mcc-day--(\w+)/) || [])[1];
      });
      want(st.join(",") === "up,warn,down,none", "day colours " + st.join(","));
      strip.setTable(true);
      var text = sEl.textContent;
      want(text.indexOf("99.6%") >= 0 && text.indexOf("99.7%") < 0, "99.65 reads 99.6%");
      return fails.length ? fails.join("; ") : true;
    },
  );
  // the build's acceptance point for DS-45 (changes log, 'missing data as missing'): an hour with no row at all is a gap
  // the width of its hours, placed by time, and the line breaks there, the same as a null hour
  probe("DS-45 an hour with no row is a gap in time, not closed up", function () {
    var t0 = Date.UTC(2026, 10, 1);
    var rows = [];
    for (var h = 0; h < 30; h++)
      if (h < 10 || h >= 20) rows.push({ t: t0 + h * 3600000, v: { cpu: 10 + (h % 9) } });
    var el = host("chart-lanes-gap");
    C.mount(el, {
      type: "lanes",
      title: "D:gap",
      data: rows,
      lanes: [
        {
          key: "cpu",
          kind: "lines",
          title: "D:cpu",
          format: "pct",
          max: 100,
          series: [{ key: "cpu", label: "D:avg", color: "c1" }],
        },
      ],
    });
    var line = $(".mcc-lane path.mcc-lane__thin", el);
    if (!line) return "no line";
    var w = +line.ownerSVGElement.getAttribute("width");
    var runs = line.getAttribute("d").split("M").filter(Boolean);
    var xs = line
      .getAttribute("d")
      .match(/[ML]\s*-?[\d.]+/g)
      .map(function (s) {
        return +s.slice(1);
      });
    var want = (w * 20) / 29; // hour 20 of 0..29, placed by time
    var fails = [];
    if (runs.length !== 2)
      fails.push("the line runs across the missing hours: " + runs.length + " run(s)");
    if (Math.abs(xs[10] - want) > 1)
      fails.push(
        "hour 20 at x " +
          xs[10].toFixed(1) +
          ", want " +
          want.toFixed(1) +
          " (placed by count, not time)",
      );
    return fails.length ? fails.join("; ") : true;
  });
  // the build's bug report on kit 1.4.0 (changes log 2026-12-06, 'missing data as missing'): a series value that is null
  // was not read, so it is never shown as 0, and a total that leaves it out says it is partial (MCCharts 1.8.2)
  var NOT_READ = "– [[state.notRead]]";
  probe(
    "BLD 12-06 stacked: a null series reads not read, never 0; its total is partial",
    function () {
      var fails = [];
      function want(ok, what) {
        if (!ok) fails.push(what);
      }
      // day 0 full, day 1 with b not read, day 2 full, day 3 nothing read (the no-data day)
      var vals = [
        { a: 3, b: 2 },
        { a: 5, b: null },
        { a: 1, b: 1 },
        { a: null, b: null },
      ];
      var el = host("chart-notread");
      var ch = C.mount(el, {
        type: "stacked",
        title: "D:notread",
        series: [
          { key: "a", label: "D:a", color: "c6" },
          { key: "b", label: "D:b", color: "c1" },
        ],
        data: days(4, function (d, i) {
          return { d: d, v: vals[i] };
        }),
      });
      // tooltip: a real pointer event on day 1's bar
      var bar = $$("rect.mcc-c6", el)[1];
      if (!bar) return "no bar for day 1";
      var r = bar.getBoundingClientRect();
      bar.ownerSVGElement.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          pointerType: "mouse",
          clientX: r.left + r.width / 2,
          clientY: r.top + r.height / 2,
        }),
      );
      var tip = $(".mcc-tip", el);
      var rows = tip
        ? $$(".mcc-tip__row", tip).map(function (row) {
            return row.textContent;
          })
        : [];
      var bRow = rows.filter(function (t) {
        return t.indexOf("D:b") >= 0;
      })[0];
      want(bRow && bRow.indexOf(NOT_READ) >= 0, "tooltip row for b: " + JSON.stringify(bRow));
      want(
        rows.some(function (t) {
          return t.indexOf("[[total.partial]] 5") >= 0;
        }),
        "tooltip total partial 5: " + JSON.stringify(rows),
      );
      // the table view
      ch.setTable(true);
      var trs = $$("table.mcc-dt tbody tr", el).map(function (tr) {
        return $$("td", tr).map(function (td) {
          return td.textContent;
        });
      });
      var d1 = trs[1] || [];
      want(d1[2] === NOT_READ, "table day 1, b cell: " + JSON.stringify(d1[2]));
      want(d1[3] === "[[total.partial]] 5", "table day 1 total: " + JSON.stringify(d1[3]));
      var d3 = trs[3] || [];
      want(
        d3.length === 2 && d3[1] === "– [[state.missing]]",
        "table day 3 (nothing read) is the no-data day: " + JSON.stringify(d3),
      );
      // the spoken summary
      var said =
        ($("svg[role=img]", el) || { getAttribute: function () {} }).getAttribute("aria-label") ||
        "";
      want(
        said.indexOf("[[summary.partialDays.one]]") >= 0,
        "summary names the partial day: " + said,
      );
      want(
        said.indexOf("[[summary.missingDays.one]]") >= 0,
        "summary names the no-data day: " + said,
      );
      return fails.length ? fails.join("; ") : true;
    },
  );
  probe(
    "BLD 12-06 lanes bars lane: a null series reads not read; the day total is partial",
    function () {
      var t0 = Date.UTC(2026, 10, 1);
      var hours = [];
      for (var h = 0; h < 48; h++) hours.push({ t: t0 + h * 3600000, v: { cpu: 10 } });
      var el = host("chart-lanes-notread");
      var ch = C.mount(el, {
        type: "lanes",
        title: "D:notread",
        data: hours,
        lanes: [
          {
            key: "cpu",
            kind: "lines",
            title: "D:cpu",
            format: "pct",
            max: 100,
            series: [{ key: "cpu", label: "D:avg", color: "c1" }],
          },
          {
            key: "items",
            kind: "bars",
            title: "D:items",
            data: [
              { d: "2026-11-01", v: { b: 3, g: 2 } },
              { d: "2026-11-02", v: { b: 4, g: null } },
            ],
            series: [
              { key: "b", label: "D:blogs", color: "c6" },
              { key: "g", label: "D:tg", color: "c4" },
            ],
          },
        ],
      });
      ch.setTable(true);
      var cells = $$("table td", el).map(function (td) {
        return td.textContent;
      });
      var cell = cells.filter(function (t) {
        return t.indexOf("D:blogs") >= 0 && t.indexOf("4") >= 0;
      })[0];
      if (!cell) return "no table cell for day 2's bars: " + JSON.stringify(cells);
      var fails = [];
      if (cell.indexOf("D:tg [[state.notRead]]") < 0) fails.push("tg is not 'not read'");
      if (cell.indexOf("[[total.partial]] 4") !== 0) fails.push("the total is not marked partial");
      return fails.length ? fails.join("; ") + ": " + JSON.stringify(cell) : true;
    },
  );
  probe("DS-47 next-step note: 12 px secondary text on bg-primary, label in primary", function () {
    var n = $("#nextnote");
    var got = {
      size: css(n, "font-size") + "/" + css(n, "line-height"),
      color: css(n, "color") === resolved("color", "var(--text-secondary)"),
      ground: css(n, "background-color") === resolved("background-color", "var(--bg-primary)"),
      radius:
        css(n, "border-top-left-radius") === resolved("border-top-left-radius", "var(--radius-sm)"),
      pad: css(n, "padding-top") + " " + css(n, "padding-left"),
      label:
        css($("b", n), "color") === resolved("color", "var(--text-primary)") &&
        css($("b", n), "font-weight") === "600",
    };
    return got.size === "12px/18px" &&
      got.color &&
      got.ground &&
      got.radius &&
      got.pad === "9px 12px" &&
      got.label
      ? true
      : JSON.stringify(got);
  });
  probe("DS-48 dark: green and clay bar fills sit back; lines keep full strength", function () {
    var el = host("chart-dimbars");
    C.mount(el, {
      type: "stacked",
      title: "D:saved",
      series: [
        { key: "b", label: "D:blogs", color: "c6" },
        { key: "g", label: "D:tg", color: "c4" },
      ],
      data: days(5, function (d, i) {
        return { d: d, v: { b: 3 + i, g: 2 } };
      }),
    });
    var lEl = host("chart-fullline");
    C.mount(lEl, {
      type: "line",
      title: "D:fullline",
      daily: true,
      series: [{ key: "v", label: "D:blogs", color: "c6" }],
      data: days(5, function (d, i) {
        return { t: d, v: 3 + i };
      }),
    });
    var fails = [];
    [
      ["c6", 58],
      ["c4", 62],
    ].forEach(function (c) {
      var seg = $("rect.mcc-seg.mcc-" + c[0], el);
      if (!seg) return fails.push("no " + c[0] + " bar");
      var full = resolved("fill", "var(--chart-" + c[0].slice(1) + ")");
      var mixed = resolved(
        "fill",
        "color-mix(in oklch, var(--chart-" + c[0].slice(1) + ") " + c[1] + "%, var(--bg-primary))",
      );
      var got = css(seg, "fill");
      if (dark ? got !== mixed : got === mixed)
        fails.push(c[0] + " bar " + got + " (full " + full + ", mix " + mixed + ")");
    });
    // a line is never muted (in light it is drawn in the kit's own line shade, so compare with the bar mix, not chart-6)
    var line = $("path.mcc-line", lEl);
    var lineMix = resolved("stroke", "color-mix(in oklch, var(--chart-6) 58%, var(--bg-primary))");
    if (!line || css(line, "stroke") === lineMix)
      fails.push("c6 line " + (line && css(line, "stroke")) + " is muted");
    return fails.length ? fails.join("; ") : true;
  });

  // ---- Batch 8: DS-49 part tile 'not read', and the build's 12-08 daily axis report (MCCharts 1.8.3)
  probe(
    "DS-49 part tile not read: muted edge over the no-data hatch, italic figure, hatched dot",
    function () {
      var fails = [];
      function want(ok, what) {
        if (!ok) fails.push(what);
      }
      var muted = resolved("color", "var(--text-muted)");
      var t = $("#pt-unread");
      want(
        css(t, "border-top-style") === "solid",
        "unread edge solid: " + css(t, "border-top-style"),
      );
      want(
        css(t, "border-top-color") === muted,
        "unread edge " + css(t, "border-top-color") + " want " + muted,
      );
      var surface = resolved("background-color", "var(--bg-surface)");
      want(
        css(t, "background-color") === surface,
        "unread ground " + css(t, "background-color") + " want " + surface,
      );
      var hatch = css(t, "background-image");
      var line = resolved("color", "var(--border-default)");
      want(
        /^repeating-linear-gradient\(135deg,/.test(hatch) && hatch.indexOf(line) >= 0,
        "unread hatch (135deg, border-default " + line + "): " + hatch,
      );
      var fig = $(".ptile__fig", t);
      var sec = resolved("color", "var(--text-secondary)");
      want(css(fig, "color") === sec, "figure " + css(fig, "color") + " want " + sec);
      want(css(fig, "font-style") === "italic", "figure italic: " + css(fig, "font-style"));
      var off = $("#pt-off2");
      want(
        css(off, "border-top-style") === "dashed" &&
          css(off, "background-color") === "rgba(0, 0, 0, 0)" &&
          css(off, "background-image") === "none",
        "off beside it stays dashed with no fill",
      );
      want(
        Math.abs(t.offsetWidth - off.offsetWidth) <= 1,
        "same width as off: " + t.offsetWidth + " / " + off.offsetWidth,
      );
      var dot = $("#rag-unread");
      want(
        css(dot, "border-top-style") === "solid" && css(dot, "border-top-color") === muted,
        "dot ring " +
          css(dot, "border-top-style") +
          " " +
          css(dot, "border-top-color") +
          " want solid " +
          muted,
      );
      var dh = css(dot, "background-image");
      want(
        /^repeating-linear-gradient\(135deg,/.test(dh) && dh.indexOf(muted) >= 0,
        "dot hatch: " + dh,
      );
      want(
        dot.offsetWidth === 10 && dot.offsetHeight === 10,
        "dot 10 px: " + dot.offsetWidth + "x" + dot.offsetHeight,
      );
      want(css($("#rag-off"), "border-top-style") === "dashed", "off dot stays dashed");
      return fails.length ? fails.join("; ") : true;
    },
  );

  probe(
    "BLD 12-08 daily line on a wide chart: one axis label per date (7 and 8 days, one and two series)",
    function () {
      var fails = [];
      [7, 8].forEach(function (n) {
        [1, 2].forEach(function (k) {
          var el = host("chart-axis-" + n + "-" + k);
          el.style.width = "1100px"; // wider than about 900 px: where 1.8.2 picked a 12-hour step
          var ser =
            k === 2
              ? [
                  { key: "a", label: "D:a", color: "c1" },
                  { key: "b", label: "D:b", color: "c2" },
                ]
              : [{ key: "v", label: "D:a", color: "c1" }];
          C.mount(el, {
            type: "line",
            title: "D:axis",
            daily: true,
            series: ser,
            data: days(n, function (d, i) {
              return { t: d, v: k === 2 ? { a: 3 + i, b: 2 } : 3 + i };
            }),
          });
          var texts = $$("text.mcc-axis", el);
          var bottom = Math.max.apply(
            null,
            texts.map(function (x) {
              return +x.getAttribute("y");
            }),
          );
          var labs = texts
            .filter(function (x) {
              return +x.getAttribute("y") === bottom;
            })
            .map(function (x) {
              return x.textContent;
            });
          var dup = labs.filter(function (l, i) {
            return labs.indexOf(l) !== i;
          });
          if (labs.length < 2 || labs.length > n || dup.length)
            fails.push(
              n + " days, " + k + " series: " + labs.length + " labels [" + labs.join(" ") + "]",
            );
          el.remove(); // a 1,100 px host would widen the page on a phone
        });
      });
      return fails.length ? fails.join("; ") : true;
    },
  );

  // ---- DS-21 neutrality: every word the kit shows or speaks came from a label marker or the page's data
  probe("DS-21 the kit writes no words of its own", function () {
    charts.bars.setTable(true); // the table view and its toggle carry words too
    var allowed = new Set(["ms", "s", "min", "h", "d", "MB", "GB", "k", "M", "UTC"]);
    [0, 1, 2, 3, 4, 5, 6].forEach(function (i) {
      var day = new Date(Date.UTC(2026, 10, 2 + i));
      ["short", "long"].forEach(function (w) {
        allowed.add(new Intl.DateTimeFormat("en-US", { weekday: w, timeZone: "UTC" }).format(day));
      });
    });
    var scopes = $$("#charts, #meta, #drange, #railtoggle, #tile-chip, #rcard, #fpills");
    var strings = [];
    scopes.forEach(function (s) {
      var walk = document.createTreeWalker(s, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) strings.push(walk.currentNode.nodeValue);
      [s].concat($$("*", s)).forEach(function (el) {
        ["aria-label", "title", "aria-description"].forEach(function (a) {
          if (el.getAttribute(a)) strings.push(el.getAttribute(a));
        });
      });
    });
    var words =
      strings
        .join(" \n ")
        .replace(MARK, " ")
        .replace(/D:[^\s,;·:()]+/g, " ")
        .match(/[A-Za-z]{2,}/g) || [];
    var stray = words.filter(function (w) {
      return !allowed.has(w);
    });
    return stray.length === 0
      ? true
      : "kit words: " +
          JSON.stringify(Array.from(new Set(stray)).slice(0, 20)) +
          " in " +
          JSON.stringify(
            strings
              .filter(function (x) {
                return x.indexOf(stray[0]) >= 0;
              })
              .slice(0, 3),
          );
  });

  window.__smoke.done = true;
})();
