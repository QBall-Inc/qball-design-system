/* MCCharts 1.8.3, the chart kit of the QBall Design System (components/lib/mc-charts.js).
   One vanilla file, no dependencies. Builds every node with createElement / createElementNS
   and sets text with textContent only. Colours come from the chart-* tokens (the Charts block of components/bundle.css),
   so a theme switch needs no redraw. The file holds no wording: every visible or spoken string is a label the
   page passes (the ChartKit README lists the keys).
   API: MCCharts.configure({ labels, timeZone, tzLabel, zones, locale })   once per page; spec.labels overrides per chart
        MCCharts.mount(el, spec) -> { el, update(data), setTable(on), destroy(), openStep(i), openAll(on) }
        MCCharts.fmt.*  number, time and unit formatting
        MCCharts.chip(state, text), MCCharts.tz(zone), MCCharts.stateWord(state)
   1.8.0 (Batch 7): types lanes (several plots on one hourly axis, one hover across them; DS-45) and daystrip (one bar a day,
   coloured by its share; DS-45); every tooltip stays inside the window (DS-46). Events: mcc:point, mcc:open (lanes).
   1.8.1: lanes place each hour by its instant; an hour with no row keeps its width and breaks the lines (missing data as missing).
   1.8.2: a series value that is null was not read: tooltips and tables say "– not read" (never 0) and totals add only the
   values read and say they are partial (bars, stacked, diverging, the lanes' bars). Labels: state.notRead, total.partial,
   summary.partialDays.
   1.8.3: a daily line's axis steps by whole days, so a 7 or 8 day range no longer labels each date twice. */
(function (root) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var DASH = '–';
  var uid = 0;

  /* ---------- DOM helpers (no HTML strings anywhere) ---------- */
  function svg(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    if (attrs) for (var k in attrs) if (attrs[k] != null) e.setAttribute(k, String(attrs[k]));
    if (parent) parent.appendChild(e);
    return e;
  }
  function el(tag, cls, text, parent) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function stext(parent, x, y, str, cls, anchor) {
    var t = svg('text', { x: x, y: y, 'class': cls || null, 'text-anchor': anchor || null }, parent);
    t.textContent = str;
    return t;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  /* keep a text label inside [lo, hi]: measure it; if it runs past hi, end it at alt (the other side
     of its rule) or at hi; if it starts before lo, start it at lo. Returns its box. */
  function fit(t, lo, hi, alt) {
    var w; try { w = t.getComputedTextLength(); } catch (e) { w = t.textContent.length * 6; }
    var x = +t.getAttribute('x'), a = t.getAttribute('text-anchor') || 'start';
    var left = a === 'end' ? x - w : a === 'middle' ? x - w / 2 : x;
    if (left + w > hi) { left = (alt != null ? Math.min(alt, hi) : hi) - w; }
    if (left < lo) left = lo;
    t.setAttribute('text-anchor', 'start'); t.setAttribute('x', left.toFixed(1));
    return { w: w, left: left };
  }


  /* ---------- Settings: labels, time zone (DS-21) ----------
     The kit holds no wording. Every visible or spoken string is a label the page passes:
     MCCharts.configure({ labels: { 'table.show': '…', … }, timeZone: 'America/New_York', tzLabel: 'New York', locale: 'en-US' })
     once per page, and spec.labels on one chart to override. A missing key renders nothing and warns once. */
  var CONF = { labels: {}, timeZone: 'UTC', tzLabel: null, zones: {}, locale: 'en-US' };
  var warned = {};
  function warnOnce(key) {
    if (warned[key]) return; warned[key] = true;
    if (root.console && console.warn) console.warn('MCCharts: label "' + key + '"');
  }
  function fill(str, vars) { return vars ? String(str).replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; }) : String(str); }
  /* L(key, vars, own): own = a chart's spec.labels; a count of one tries key + '.one' first */
  function L(key, vars, own) {
    var one = vars && vars.n === 1 ? key + '.one' : null, v;
    if (one && own && own[one] != null) v = own[one];
    else if (one && CONF.labels[one] != null) v = CONF.labels[one];
    else if (own && own[key] != null) v = own[key];
    else v = CONF.labels[key];
    if (v == null) { warnOnce(key); return ''; }
    return fill(v, vars);
  }
  function configure(o) {
    o = o || {};
    if (o.labels) for (var k in o.labels) CONF.labels[k] = o.labels[k];
    if (o.timeZone) CONF.timeZone = o.timeZone;
    if (o.tzLabel != null) CONF.tzLabel = o.tzLabel;
    if (o.zones) for (var z in o.zones) CONF.zones[z] = o.zones[z];
    if (o.locale) CONF.locale = o.locale;
    return { labels: CONF.labels, timeZone: CONF.timeZone, tzLabel: CONF.tzLabel, zones: CONF.zones, locale: CONF.locale };
  }

  /* ---------- Formatting rules (section 4 of the brief) ---------- */
  function sig(v, n) { return Number(v.toPrecision(n)); }
  function withSep(n) { return Math.round(n).toLocaleString('en-US'); }
  function stripZero(s) { return s.replace(/\.0+$/, ''); }
  function dayParts(d) { /* 'YYYY-MM-DD' -> {y,m,d,dow} without time-zone drift */
    var p = d.split('-'), t = Date.UTC(+p[0], +p[1] - 1, +p[2]);
    return { y: p[0], m: p[1], d: p[2], dow: new Date(t).getUTCDay(), t: t };
  }
  /* weekday short names come from Intl in the page's locale, never from a word list here */
  function dowName(dow) {   /* 0 = Sunday */
    try { return new Intl.DateTimeFormat(CONF.locale, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 0, 4 + dow))); }
    catch (e) { return String(dow); }
  }

  var fmt = {
    dash: DASH,
    isMissing: function (v) { return v == null || (typeof v === 'number' && isNaN(v)); },
    /* whole % from 10, 1 dp from 1 to 10, 2 significant figures under 1 */
    pct: function (v) {
      if (fmt.isMissing(v)) return DASH;
      var a = Math.abs(v);
      if (a === 0) return '0%';
      if (a < 1) return String(sig(v, 2)) + '%';
      if (a < 10) return stripZero(v.toFixed(1)) + '%';
      return Math.round(v) + '%';
    },
    pctOf: function (part, whole) { return whole ? fmt.pct(part / whole * 100) : DASH; },
    /* 2 dp from $1; under $1 two significant figures, never fewer than 2 dp */
    money: function (v) {
      if (fmt.isMissing(v)) return DASH;
      var a = Math.abs(v), s = v < 0 ? '-' : '';
      if (a === 0) return '$0.00';
      if (a >= 1) return s + '$' + a.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      var p = sig(a, 2), dp = Math.max(2, -Math.floor(Math.log10(a)) + 1);
      return s + '$' + p.toFixed(dp);
    },
    moneyAxis: function (v) { return v === 0 ? '$0' : (v >= 1 ? '$' + stripZero(v.toFixed(v >= 10 ? 0 : 1)) : '$' + v.toFixed(2)); },
    /* counts: never fractional; full under 10,000, then k (1 dp) and M (2 dp) */
    count: function (v) {
      if (fmt.isMissing(v)) return DASH;
      var a = Math.abs(Math.round(v));
      if (a < 10000) return withSep(v);
      if (a < 1e6) return stripZero((v / 1000).toFixed(1)) + 'k';
      return stripZero((v / 1e6).toFixed(2)) + 'M';
    },
    countFull: function (v) { return fmt.isMissing(v) ? DASH : withSep(v); },
    ratio: function (v) { return fmt.isMissing(v) ? DASH : v.toFixed(1); },
    /* votes(up, down): '0' for none, '+N' up only, '\u2212N' down only (true minus), '+N/\u2212M' both.
       votesWords(up, down): the same in words, for a .vh span beside the visible value. */
    votes: function (up, down) {
      up = +up || 0; down = +down || 0;
      if (!up && !down) return '0';
      if (!down) return '+' + withSep(up);
      if (!up) return '\u2212' + withSep(down);
      return '+' + withSep(up) + '/\u2212' + withSep(down);
    },
    votesWords: function (up, down) {
      up = +up || 0; down = +down || 0;
      if (!up && !down) return L('votes.none');
      var u = L('votes.up', { n: withSep(up) }), d = L('votes.down', { n: withSep(down) });
      return !down ? u : !up ? d : u + ', ' + d;
    },
    /* durations from milliseconds */
    duration: function (ms) {
      if (fmt.isMissing(ms)) return DASH;
      /* no space between a duration and its unit: 9.6s, 947ms (owner, 2026-12-01; DS-24) */
      if (ms < 1000) return Math.round(ms) + 'ms';
      if (ms < 60000) return (ms / 1000).toFixed(1) + 's';
      if (ms < 3600000) return Math.round(ms / 60000) + 'min';
      if (ms < 172800000) return Math.round(ms / 3600000) + 'h';
      return Math.round(ms / 86400000) + 'd';
    },
    ago: function (ms) {
      if (fmt.isMissing(ms)) return DASH;
      if (ms < 60000) return L('ago.now');
      if (ms < 3600000) return L('ago.min', { n: Math.floor(ms / 60000) });
      if (ms < 172800000) return L('ago.h', { n: Math.floor(ms / 3600000) });
      return L('ago.d', { n: Math.floor(ms / 86400000) });
    },
    /* sizes from MB: MB under 1,000 (1 dp under 100), then GB with 1 dp (1 GB = 1,024 MB) */
    size: function (mb) {
      if (fmt.isMissing(mb)) return DASH;
      if (mb < 100) return mb.toFixed(1) + ' MB';
      if (mb < 1000) return Math.round(mb) + ' MB';
      return (mb / 1024).toFixed(1) + ' GB';
    },
    day: function (d) { if (typeof d === 'number') d = zonedDay(d); return d ? String(d).slice(5) : DASH; },   /* 11-29; an instant reads as its day in the page's zone */
    dayLong: function (d) { return d || DASH; },                             /* 2026-11-29 */
    dayName: function (d) { var p = dayParts(d); return dowName(p.dow) + ' ' + p.m + '-' + p.d; }, /* Sun 11-29 */
    /* times from epoch ms: zone 'UTC'; an IANA name listed in configure({ zones }) (a chart in another zone, with its
       own tag); or nothing for the page's configured zone */
    time: function (t, zone) { var p = zoned(t, zone); return p.hh + ':' + p.mm; },
    dateTime: function (t, zone) { var p = zoned(t, zone); return p.y + '-' + p.m + '-' + p.d + ' ' + p.hh + ':' + p.mm + ' ' + fmt.zoneTag(zone); },
    zoneTag: function (zone) {
      if (zone === 'UTC') return 'UTC';
      if (zone && CONF.zones[zone] != null) return CONF.zones[zone];
      if (zone && zone !== 'NY' && zone !== CONF.timeZone) warnOnce('zones.' + zone);   /* a zone nobody configured */
      if (CONF.tzLabel == null) { warnOnce('tzLabel'); return ''; }
      return CONF.tzLabel;
    },
    label: function (s) { /* a data key made readable: DESKTOP -> Desktop, external-blog -> External blog */
      if (!s) return DASH;
      var t = String(s).replace(/[-_]+/g, ' ').toLowerCase();
      return t.charAt(0).toUpperCase() + t.slice(1);
    },
    country: function (code) {
      if (!code) return DASH;
      try { return new Intl.DisplayNames([CONF.locale], { type: 'region' }).of(String(code).toUpperCase()) || code; }
      catch (e) { return String(code).toUpperCase(); }
    }
  };
  function zoneName(zone) { return zone === 'UTC' ? 'UTC' : (zone && CONF.zones[zone] != null ? zone : CONF.timeZone); }
  function zoned(t, zone) {
    var d = new Date(t), tzn = zoneName(zone);
    if (tzn !== 'UTC') {
      var parts = {};
      new Intl.DateTimeFormat('en-US', { timeZone: tzn, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(d).forEach(function (x) { parts[x.type] = x.value; });
      return { y: parts.year, m: parts.month, d: parts.day, hh: parts.hour, mm: parts.minute };
    }
    var z = function (n) { return (n < 10 ? '0' : '') + n; };
    return { y: String(d.getUTCFullYear()), m: z(d.getUTCMonth() + 1), d: z(d.getUTCDate()), hh: z(d.getUTCHours()), mm: z(d.getUTCMinutes()) };
  }
  function formatter(name) {
    if (typeof name === 'function') return name;
    return fmt[name || 'count'] || fmt.count;
  }

  /* ---------- Data-state words, one set for every chart and table: labels state.* ---------- */
  var STATE_KEY = { missing: 'state.missing', notread: 'state.notRead', never: 'state.never', nohist: 'state.noHistory', gap: 'state.gap', prelim: 'state.prelim', partial: 'state.partial', notyet: 'state.notYet' };
  function stateWord(c, k) { return L(STATE_KEY[k] || 'state.' + k, null, c && c.spec && c.spec.labels); }

  /* ---------- Scales and ticks ---------- */
  function linear(d0, d1, r0, r1) {
    var k = (d1 - d0) === 0 ? 0 : (r1 - r0) / (d1 - d0);
    return function (v) { return r0 + (v - d0) * k; };
  }
  function niceTicks(max, count, integer) {
    if (!(max > 0)) return { max: integer ? 4 : 1, ticks: integer ? [0, 1, 2, 3, 4] : [0, 0.25, 0.5, 0.75, 1] };
    var raw = max / count, mag = Math.pow(10, Math.floor(Math.log10(raw))), step;
    var f = raw / mag;
    step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
    if (integer) step = Math.max(1, Math.ceil(step));
    var top = Math.ceil(max / step) * step, ticks = [];
    for (var v = 0; v <= top + step / 2; v += step) ticks.push(Number(v.toPrecision(10)));
    return { max: top, ticks: ticks };
  }
  function dayMs(d) { return dayParts(d).t; }
  /* the zone's offset from UTC at instant t, in ms (e.g. -5 h, or -4 h in summer) */
  function zoneOffset(t, zone) {
    if (zoneName(zone) === 'UTC') return 0;
    var p = zoned(t, zone);
    return Date.UTC(+p.y, +p.m - 1, +p.d, +p.hh, +p.mm) - Math.floor(t / 60000) * 60000;
  }
  /* midnight of a 'YYYY-MM-DD' day in the zone, as an instant */
  function dayStart(d, zone) { var u = dayMs(d); return u - zoneOffset(u + 43200000, zone); }
  function zonedDay(t, zone) { var p = zoned(t, zone); return p.y + '-' + p.m + '-' + p.d; }
  function toMs(t) { return typeof t === 'number' ? t : (String(t).length === 10 ? dayMs(t) : Date.parse(t)); }

  /* ---------- Environment ---------- */
  function canHover() { return !!(root.matchMedia && root.matchMedia('(hover: hover) and (pointer: fine)').matches); }
  /* screen pixels per CSS pixel for an element: 1, or the CSS zoom of the wide step (DS-42) */
  function zoomOf(n) { var w = n && n.offsetWidth; return w ? n.getBoundingClientRect().width / w : 1; }
  /* every hover box stays inside the window (DS-46): place it at (x, y) in its parent's CSS pixels, measure it, put it above at
     yAbove (its bottom edge there) when the window has no room below, then nudge it in so it clears every edge by 8 px */
  var EDGE = 8;
  function placeTip(tip, x, y, yAbove) {
    var k = zoomOf(tip.offsetParent || tip.parentNode), vw = root.document.documentElement.clientWidth, vh = root.innerHeight;
    tip.style.setProperty('left', x + 'px'); tip.style.setProperty('top', y + 'px');
    var r = tip.getBoundingClientRect();
    if (yAbove != null && r.bottom > vh - EDGE) { y = yAbove - tip.offsetHeight; tip.style.setProperty('top', y + 'px'); r = tip.getBoundingClientRect(); }
    var dx = 0, dy = 0;
    if (r.right > vw - EDGE) dx = vw - EDGE - r.right; if (r.left + dx < EDGE) dx = EDGE - r.left;
    if (r.bottom > vh - EDGE) dy = vh - EDGE - r.bottom; if (r.top + dy < EDGE) dy = EDGE - r.top;
    if (dx || dy) { tip.style.setProperty('left', (x + dx / k) + 'px'); tip.style.setProperty('top', (y + dy / k) + 'px'); }
  }

  /* ---------- Chart object ---------- */
  function Chart(host, spec) {
    this.host = host;
    this.spec = spec;
    this.id = 'mcc' + (++uid);
    this.size = spec.size || 'full';
    this.showTable = false;
    this.focus = -1;
    this.build();
    var self = this;
    /* redraw on the next frame, never inside the observer's own callback: drawing there changes the
       host's size during the same pass and the browser reports a ResizeObserver loop error */
    this.queue = function () {
      if (self.raf) return;
      self.raf = (root.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(function () { self.raf = 0; self.render(); });
    };
    this.ro = ('ResizeObserver' in root) ? new ResizeObserver(this.queue) : null;
    if (this.ro) this.ro.observe(host); else { this.onResize = function () { self.render(); }; root.addEventListener('resize', this.onResize); }
    this.render();
  }

  /* a label for this chart: spec.labels first, then the page's */
  Chart.prototype.t = function (key, vars) { return L(key, vars, this.spec.labels); };

  Chart.prototype.build = function () {
    var s = this.spec, host = this.host;
    clear(host);
    host.classList.add('mcc', 'mcc--' + this.size, 'mcc--' + s.type);
    if (this.size === 'full' && s.legend !== false) this.legend = el('div', 'mcc__legend', null, host);
    this.plot = el('div', 'mcc__plot', null, host);
    if (this.size === 'full' && TABLE[s.type]) {
      this.tableWrap = el('div', 'mcc__table', null, host);
      this.tableWrap.hidden = true;
      var foot = el('div', 'mcc__foot', null, host);
      this.toggle = el('button', 'mcc__toggle', this.t('table.show'), foot);
      this.toggle.type = 'button';
      this.toggle.setAttribute('aria-pressed', 'false');
      var self = this;
      this.toggle.addEventListener('click', function () { self.setTable(!self.showTable); });
    }
  };

  Chart.prototype.setTable = function (on) {
    this.showTable = on;
    this.plot.hidden = on;
    if (this.legend) this.legend.hidden = on;
    this.tableWrap.hidden = !on;
    this.toggle.textContent = this.t(on ? 'table.hide' : 'table.show');
    this.toggle.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (on) { clear(this.tableWrap); TABLE[this.spec.type](this, this.tableWrap); }
  };

  Chart.prototype.render = function () {
    if (this.destroyed) return;
    var w = Math.floor(this.host.clientWidth);
    if (!w || w === this.lastW && !this.dirty) return;
    this.lastW = w; this.dirty = false;
    if (this.docTap) { document.removeEventListener('pointerdown', this.docTap); this.docTap = null; }
    this.phone = w < 520;
    clear(this.plot);
    if (this.legend) clear(this.legend);
    this.points = [];
    this.hit = null;
    var r = RENDER[this.spec.type];
    if (!r) throw new Error('MCCharts: ' + this.spec.type);
    r(this, w);
    if (this.svgEl) this.wireInteraction();
    if (this.showTable) { clear(this.tableWrap); TABLE[this.spec.type](this, this.tableWrap); }
  };

  /* new data is another answer: an open timeline step closes (a redraw at the same data keeps it) */
  Chart.prototype.update = function (data) { this.spec.data = data; this.openSet = []; this.dirty = true; this.render(); };
  Chart.prototype.destroy = function () {
    if (this.ro) this.ro.disconnect();
    if (this.raf) { (root.cancelAnimationFrame || clearTimeout)(this.raf); this.raf = 0; }
    if (this.onResize) root.removeEventListener('resize', this.onResize);
    if (this.docTap) { document.removeEventListener('pointerdown', this.docTap); this.docTap = null; }
    this.destroyed = true;
    clear(this.host);
  };

  /* SVG root with shared defs: the no-data hatch */
  Chart.prototype.svgRoot = function (w, h, label) {
    var sv = svg('svg', { width: w, height: h, viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': label, focusable: 'false' }, this.plot);
    var defs = svg('defs', null, sv);
    var pat = svg('pattern', { id: this.id + '-hatch', width: 5, height: 5, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
    svg('line', { x1: 0, y1: 0, x2: 0, y2: 5, 'class': 'mcc-hatchline' }, pat);
    this.hatch = 'url(#' + this.id + '-hatch)';
    this.svgEl = sv;
    if (this.size === 'full' && this.spec.interactive !== false) sv.setAttribute('tabindex', '0');
    return sv;
  };

  /* ---------- Legend ---------- */
  Chart.prototype.legendItems = function (items) {
    if (!this.legend) return;
    items.forEach(function (it) {
      var li = el('span', 'mcc-key' + (it.kind ? ' mcc-key--' + it.kind : ''), null, this.legend);
      var sw = el('span', 'mcc-sw' + (it.cls ? ' ' + it.cls : ''), null, li);
      sw.setAttribute('aria-hidden', 'true');
      el('span', null, it.label, li);
    }, this);
  };
  function stateKeys(flags, c) {
    var k = [];
    if (flags.zero) k.push({ kind: 'zero', label: c.t('legend.zero') });
    if (flags.prelim) k.push({ kind: 'prelim', label: c.t('legend.prelim') });
    if (flags.nodata) k.push({ kind: 'nodata', label: flags.nodataLabel || c.t('legend.noData') });
    if (flags.gap) k.push({ kind: 'gap', label: c.t('legend.gap') });
    if (flags.partial) k.push({ kind: 'partial', label: c.t('legend.partial') });
    return k;
  }

  /* ---------- Tooltip, crosshair, keyboard ---------- */
  Chart.prototype.wireInteraction = function () {
    if (this.size !== 'full' || this.spec.interactive === false || !this.hit) return;
    var self = this, sv = this.svgEl;
    var tip = el('div', 'mcc-tip', null, this.plot);
    tip.setAttribute('role', 'status');
    tip.hidden = true;
    this.tip = tip;
    var crossOK = canHover() && !this.phone && this.crossY;
    var cross = null;
    if (crossOK) {
      cross = svg('line', { 'class': 'mcc-cross', y1: this.crossY[0], y2: this.crossY[1], x1: -10, x2: -10 }, sv);
      cross.style.visibility = 'hidden';
    }
    /* pointer position in the chart's own CSS pixels; divides out any CSS zoom on the page (the wide step zooms .app) */
    function local(ev) { var r = sv.getBoundingClientRect(), k = (sv.clientWidth && r.width) ? r.width / sv.clientWidth : 1; return [(ev.clientX - r.left) / k, (ev.clientY - r.top) / k]; }
    function show(p) {
      if (!p) { hide(); return; }
      clear(tip);
      el('div', 'mcc-tip__title', p.title, tip);
      (p.rows || []).forEach(function (r) {
        var row = el('div', 'mcc-tip__row' + (r.note ? ' mcc-tip__row--note' : ''), null, tip);
        if (r.cls) { var sw = el('span', 'mcc-sw ' + r.cls, null, row); sw.setAttribute('aria-hidden', 'true'); }
        el('span', 'mcc-tip__k', r.label, row);
        if (r.value != null) el('span', 'mcc-tip__v', r.value, row);
      });
      tip.hidden = false;
      var W = self.plot.clientWidth, tw = tip.offsetWidth, th = tip.offsetHeight;
      var x = p.x + 12; if (x + tw > W) x = Math.max(0, p.x - tw - 12);
      /* p.tipY: a fixed top (under a strip), with p.tipUp the bottom edge to use above it; else centred on the point */
      var y = p.tipY != null ? p.tipY : Math.max(0, Math.min((p.y != null ? p.y : 8) - th / 2, self.plot.clientHeight - th));
      placeTip(tip, x, y, p.tipY != null && p.tipUp != null ? p.tipUp : null);   /* DS-46: inside the window */
      if (cross) { cross.setAttribute('x1', p.x); cross.setAttribute('x2', p.x); cross.style.visibility = p.noCross ? 'hidden' : 'visible'; }
      self.dispatch('mcc:point', p.datum);
    }
    function hide() { tip.hidden = true; if (cross) cross.style.visibility = 'hidden'; self.tapped = null; }
    this.showPoint = show;
    sv.addEventListener('pointermove', function (ev) {
      if (ev.pointerType !== 'mouse') return;
      var q = local(ev); show(self.hit(q[0], q[1]));
    });
    sv.addEventListener('pointerleave', function (ev) { if (ev.pointerType === 'mouse') hide(); });
    sv.addEventListener('pointerup', function (ev) {          /* tap-to-show on touch */
      if (ev.pointerType === 'mouse') return;
      var q = local(ev), p = self.hit(q[0], q[1]);
      var key = p ? p.key : null;
      if (key != null && key === self.tapped) { hide(); return; }
      show(p); self.tapped = key;
    });
    if (this.docTap) document.removeEventListener('pointerdown', this.docTap);
    this.docTap = function (ev) { if (!self.host.contains(ev.target)) hide(); };
    document.addEventListener('pointerdown', this.docTap);
    sv.addEventListener('keydown', function (ev) {
      var n = self.points.length; if (!n) return;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
        ev.preventDefault();
        self.focus = self.focus < 0 ? (ev.key === 'ArrowRight' ? 0 : n - 1) : Math.max(0, Math.min(n - 1, self.focus + (ev.key === 'ArrowRight' ? 1 : -1)));
        show(self.points[self.focus]);
      } else if (ev.key === 'Escape') { hide(); }
    });
    sv.addEventListener('blur', hide);
  };
  Chart.prototype.dispatch = function (name, detail) {
    try { this.host.dispatchEvent(new CustomEvent(name, { detail: detail, bubbles: true })); } catch (e) { /* old browsers */ }
  };

  /* ---------- Axes ---------- */
  function yAxis(c, g, ticks, y, x0, x1, f) {
    ticks.forEach(function (t) {
      svg('line', { x1: x0, x2: x1, y1: Math.round(y(t)) + 0.5, y2: Math.round(y(t)) + 0.5, 'class': t === 0 ? 'mcc-base' : 'mcc-grid' }, g);
      stext(g, x0 - 6, y(t) + 3, f(t), 'mcc-axis', 'end');
    });
  }
  function axisFmt(spec) {
    var f = spec.format || 'count', g;
    if (f === 'money') g = fmt.moneyAxis;
    else if (f === 'pct') g = function (v) { return Math.round(v) + '%'; };
    else if (f === 'duration') g = function (v) { return v < 1000 ? Math.round(v) + 'ms' : stripZero((v / 1000).toFixed(1)) + 's'; };
    else if (f === 'size') g = function (v) { return v < 1000 ? Math.round(v) + ' MB' : stripZero((v / 1024).toFixed(1)) + ' GB'; };
    else g = formatter(f);
    return function (v) { return v === 0 ? '0' : g(v); };
  }
  function leftPad(c, ticks, f) {
    var m = 0; ticks.forEach(function (t) { m = Math.max(m, f(t).length); });
    return Math.max(22, m * 6 + 10);
  }

  /* ---------- Column charts: daily bars and stacked bars ---------- */
  function seriesOf(spec) { return spec.series || [{ key: 'v', label: spec.valueLabel != null ? spec.valueLabel : L('series.value', null, spec.labels), color: 'c1' }]; }
  function valuesOf(d, series) {
    if (d.v == null) return null;
    if (typeof d.v === 'number') { var o = {}; o[series[0].key] = d.v; return o; }
    if (series.every(function (se) { return d.v[se.key] == null; })) return null;   /* nothing read that day: the no-data day */
    return d.v;
  }
  /* missing data as missing (1.8.2): a series whose value is null was not read. It is never shown as 0: its tooltip row and
     table cell read "– not read", and a total adds only the values read and says it is partial. */
  function total(vals, series) { var t = 0; series.forEach(function (se) { var v = vals[se.key]; if (v != null) t += v; }); return t; }
  function partial(vals, series) { return series.some(function (se) { return vals[se.key] == null; }); }
  function notRead(c) { return stateWord(c, 'notread') || stateWord(c, 'missing'); }
  function valText(c, f, v) { return v == null ? DASH + ' ' + notRead(c) : f(v); }
  function totalText(c, f, vals, series) {
    var t = f(total(vals, series));
    return partial(vals, series) ? (c.t('total.partial', { value: t }) || t) : t;
  }

  /* Diverging columns (spec.below = the series key drawn under the centre line): one series rises above the
     line, the other hangs below it, on one shared scale; e.g. feedback per day, up votes over down votes. */
  function renderDiverging(c, W) {
    var s = c.spec, data = s.data, series = seriesOf(s), small = c.size === 'small';
    var H = small ? (s.height || 44) : (s.height || (c.phone ? 170 : 200));
    var f = formatter(s.format), af = axisFmt(s), flags = {};
    var upS = series.filter(function (se) { return se.key !== s.below; })[0], dnS = series.filter(function (se) { return se.key === s.below; })[0];
    var max = 0;
    data.forEach(function (d) { var v = valuesOf(d, series); if (v) max = Math.max(max, v[upS.key] || 0, v[dnS.key] || 0); });
    var nt = niceTicks(max || 1, c.phone ? 2 : 2, (s.format || 'count') === 'count');
    var M = small ? { l: 1, r: 1, t: 2, b: 2 } : { l: leftPad(c, nt.ticks, af), r: 6, t: 8, b: 20 };
    var sv = c.svgRoot(W, H, summaryColumns(c, series, f));
    var pw = W - M.l - M.r, ph = H - M.t - M.b, n = data.length, band = pw / n, mid = M.t + ph / 2;
    var bw = Math.max(1, Math.min(band * 0.72, 26)), half = ph / 2, k = half / nt.max;
    if (!small) {
      var ga = svg('g', null, sv);
      nt.ticks.forEach(function (t) {
        [mid - t * k, mid + t * k].forEach(function (yy, j) {
          if (t === 0 && j) return;
          svg('line', { x1: M.l, x2: W - M.r, y1: Math.round(yy) + 0.5, y2: Math.round(yy) + 0.5, 'class': t === 0 ? 'mcc-base' : 'mcc-grid' }, ga);
          stext(ga, M.l - 6, yy + 4, (j && t ? '\u2212' : '') + af(t), 'mcc-axis', 'end');
        });
      });
    }
    var gb = svg('g', null, sv);
    svg('line', { x1: M.l, x2: W - M.r, y1: Math.round(mid) + 0.5, y2: Math.round(mid) + 0.5, 'class': 'mcc-base' }, gb);
    data.forEach(function (d, i) {
      var x = M.l + i * band + (band - bw) / 2, cx = M.l + i * band + band / 2, vals = valuesOf(d, series);
      if (!vals) {
        flags.nodata = true;
        svg('rect', { x: M.l + i * band + 0.5, y: M.t, width: Math.max(1, band - 1), height: ph, fill: c.hatch, 'class': 'mcc-nodata' }, gb);
      } else {
        var u = vals[upS.key] || 0, dn = vals[dnS.key] || 0;
        if (!u && !dn) { flags.zero = true; svg('rect', { x: x, y: mid - 1, width: bw, height: 2, 'class': 'mcc-zero' }, gb); }
        if (u) svg('rect', { x: x, y: mid - u * k, width: bw, height: Math.max(0.5, u * k - 0.5), 'class': 'mcc-seg mcc-' + upS.color }, gb);
        if (dn) svg('rect', { x: x, y: mid + 0.5, width: bw, height: Math.max(0.5, dn * k - 0.5), 'class': 'mcc-seg mcc-' + dnS.color }, gb);
      }
      c.points.push(columnPoint(c, d, i, cx, vals, series, f, s));
    });
    if (!small) {
      var gx = svg('g', null, sv), every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(pw / (c.phone ? 46 : 54)))));
      data.forEach(function (d, i) { if ((n - 1 - i) % every === 0) stext(gx, cx0(i), H - 6, fmt.day(d.d), 'mcc-axis', 'middle'); });
    }
    function cx0(i) { return M.l + i * band + band / 2; }
    c.legendItems([{ cls: 'mcc-' + upS.color, label: upS.label }, { cls: 'mcc-' + dnS.color, label: dnS.label }].concat(stateKeys(flags, c)));
    c.crossY = [M.t, M.t + ph];
    c.hit = function (px) { var i = Math.floor((px - M.l) / band); if (i < 0 || i >= n) return null; c.focus = i; return c.points[i]; };
  }

  function renderColumns(c, W) {
    if (c.spec.below) return renderDiverging(c, W);
    var s = c.spec, data = s.data, series = seriesOf(s), small = c.size === 'small';
    var H = small ? (s.height || 44) : (s.height || (c.phone ? 170 : 200));
    var f = formatter(s.format), af = axisFmt(s);
    var max = 0, flags = {};
    data.forEach(function (d) { var v = valuesOf(d, series); if (v) max = Math.max(max, total(v, series)); });
    var nt = niceTicks(max, c.phone ? 3 : 4, (s.format || 'count') === 'count');
    var M = small ? { l: 1, r: 1, t: 2, b: 2 } : { l: leftPad(c, nt.ticks, af), r: 6, t: s.firstDay ? 20 : 8, b: 20 };
    var sv = c.svgRoot(W, H, summaryColumns(c, series, f));
    var g = svg('g', null, sv);
    var pw = W - M.l - M.r, ph = H - M.t - M.b, n = data.length, band = pw / n;
    var bw = Math.max(1, Math.min(band * 0.72, 26)), y = linear(0, nt.max, M.t + ph, M.t), base = M.t + ph;
    if (!small) yAxis(c, g, nt.ticks, y, M.l, W - M.r, af);
    var gb = svg('g', null, sv);
    data.forEach(function (d, i) {
      var x = M.l + i * band + (band - bw) / 2, cx = M.l + i * band + band / 2;
      var vals = valuesOf(d, series);
      if (!vals) {
        flags.nodata = true;
        svg('rect', { x: M.l + i * band + 0.5, y: M.t, width: Math.max(1, band - 1), height: ph, fill: c.hatch, 'class': 'mcc-nodata' }, gb);
        if (!small) svg('rect', { x: cx - 3, y: base - 1, width: 6, height: 1, 'class': 'mcc-dashmark' }, gb);
      } else {
        var t = total(vals, series);
        if (t === 0) {
          flags.zero = true;
          svg('rect', { x: x, y: base - 2, width: bw, height: 2, 'class': 'mcc-zero' }, gb);
        } else {
          var acc = 0, top = null;
          series.forEach(function (se, si) {
            var v = vals[se.key] || 0; if (!v) return;
            var y0 = y(acc), y1 = y(acc + v); acc += v;
            var hgt = y0 - y1, inset = (acc < t && hgt > 2) ? 1 : 0;
            svg('rect', { x: x, y: y1 + inset, width: bw, height: Math.max(0.5, hgt - inset), 'class': 'mcc-seg mcc-' + se.color + (d.prelim ? ' mcc-prelim' : '') }, gb);
            top = y1;
          });
          if (d.prelim) {
            flags.prelim = true;
            svg('rect', { x: x - 0.5, y: top - 0.5, width: bw + 1, height: base - top + 0.5, 'class': 'mcc-prelimbox' }, gb);
          }
        }
      }
      c.points.push(columnPoint(c, d, i, cx, vals, series, f, s));
    });
    if (s.firstDay && !small) firstDayRule(c, sv, data.map(function (d) { return d.d; }).indexOf(s.firstDay), function (i) { return M.l + i * band; }, M, H);
    if (!small) {
      var gx = svg('g', null, sv), every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(pw / (c.phone ? 46 : 54)))));
      data.forEach(function (d, i) {
        if ((n - 1 - i) % every !== 0) return;
        stext(gx, M.l + i * band + band / 2, H - 6, fmt.day(d.d), 'mcc-axis', 'middle');
      });
    }
    var keys = series.length > 1 ? series.map(function (se) { return { cls: 'mcc-' + se.color, label: se.label }; }) : [];
    flags.nodataLabel = s.nodataLabel;
    c.legendItems(keys.concat(stateKeys(flags, c)));
    c.crossY = [M.t, base];
    c.hit = function (px) {
      var i = Math.floor((px - M.l) / band); if (i < 0 || i >= n) return null;
      c.focus = i; return c.points[i];
    };
  }
  function columnPoint(c, d, i, cx, vals, series, f, s) {
    var rows = [];
    if (!vals) rows.push({ label: stateWord(c, d.state || 'missing'), value: DASH, note: true });
    else {
      series.slice().reverse().forEach(function (se) { rows.push({ cls: 'mcc-' + se.color, label: se.label, value: valText(c, f, vals[se.key]) }); });
      if (series.length > 1) rows.push({ label: c.t('tip.total'), value: totalText(c, f, vals, series) });
      if (d.prelim) rows.push({ label: stateWord(c, 'prelim'), note: true });
    }
    return { key: i, x: cx, y: 20, title: fmt.dayName(d.d) + ' · ' + fmt.zoneTag(s.zone), rows: rows, datum: d };
  }
  function summaryColumns(c, series, f) {
    var s = c.spec, data = s.data, n = data.length, sum = 0, missing = 0, part = 0, best = null;
    data.forEach(function (d) {
      var v = valuesOf(d, series); if (!v) { missing++; return; }
      if (partial(v, series)) part++;
      var t = total(v, series); sum += t; if (!best || t > best.t) best = { t: t, d: d.d };
    });
    var txt = c.t('summary.columns', { title: s.title || '', from: fmt.day(data[0].d), to: fmt.day(data[n - 1].d), zone: fmt.zoneTag(s.zone), total: f(sum) });
    if (best) txt += c.t('summary.highest', { value: f(best.t), day: fmt.day(best.d) });
    if (missing) txt += c.t('summary.missingDays', { n: missing });
    if (part) txt += c.t('summary.partialDays', { n: part });
    return txt + '.';
  }
  function firstDayRule(c, sv, idx, xAt, M, H) {
    if (idx < 0) return;
    var x = Math.round(xAt(idx)) + 0.5, g = svg('g', { 'class': 'mcc-first' }, sv);
    svg('line', { x1: x, x2: x, y1: M.t - 2, y2: H - M.b, 'class': 'mcc-firstline' }, g);
    fit(stext(g, x + 4, M.t - 8, c.t('flag.from', { day: fmt.day(c.spec.firstDay) }), 'mcc-flag'), 0, +sv.getAttribute('width'), x - 4);
  }

  function tableColumns(c, wrap) {
    var s = c.spec, series = seriesOf(s), f = formatter(s.format);
    var t = el('table', 'dt mcc-dt', null, wrap), hr = el('tr', null, null, el('thead', null, null, t));
    el('th', null, c.t('th.day', { zone: fmt.zoneTag(s.zone) }), hr);
    series.forEach(function (se) { el('th', 'num', se.label, hr); });
    if (series.length > 1) el('th', 'num', c.t('th.total'), hr);
    var tb = el('tbody', null, null, t);
    s.data.forEach(function (d) {
      var tr = el('tr', null, null, tb), vals = valuesOf(d, series);
      el('td', null, fmt.dayLong(d.d), tr);
      if (!vals) {
        var td = el('td', 'num mcc-dt__state', null, tr); td.colSpan = series.length + (series.length > 1 ? 1 : 0);
        td.textContent = DASH + ' ' + stateWord(c, d.state || 'missing');
        return;
      }
      series.forEach(function (se) { el('td', 'num' + (vals[se.key] == null ? ' mcc-dt__state' : ''), valText(c, f, vals[se.key]), tr); });
      if (series.length > 1) el('td', 'num', totalText(c, f, vals, series), tr);
      if (d.prelim) { var last = tr.lastChild; el('span', 'mcc-flagtext', ' ' + c.t('table.prelim'), last); }
    });
  }

  /* ---------- Line / area ---------- */
  /* ---------- Several lines on one shared scale (DS-28) ----------
     When spec.series has more than one entry: rows { t, v: { <series key>: number } }; every series is its own line
     on one y scale fitted to the largest value of any series; a null breaks that series' line only.
     spec.area shades under each line (12%). Legend: one key per series; tooltip: every series' value; table: one
     column per series. Labels: summary.lines {title} {list}, summary.linesItem {label} {total}. */
  function renderLines(c, W) {
    var s = c.spec, series = seriesOf(s), small = c.size === 'small';
    var H = small ? (s.height || 44) : (s.height || (c.phone ? 170 : 220));
    var f = formatter(s.format), af = axisFmt(s);
    var pts = s.data.map(function (d) { return { t: toMs(d.t), v: d.v || {}, d: d }; });
    var max = 0; pts.forEach(function (p) { series.forEach(function (se) { var v = p.v[se.key]; if (v != null) max = Math.max(max, v); }); });
    var nt = niceTicks(max, c.phone ? 3 : 4, (s.format || 'count') === 'count');
    var M = small ? { l: 1, r: 2, t: 3, b: 3 } : { l: leftPad(c, nt.ticks, af), r: 8, t: 8, b: 20 };
    var list = series.map(function (se) {
      var sum = pts.reduce(function (n, p) { return n + (p.v[se.key] || 0); }, 0);
      return c.t('summary.linesItem', { label: se.label, total: f(sum) });
    }).join(', ');
    var sv = c.svgRoot(W, H, c.t('summary.lines', { title: s.title || '', list: list }));
    var t0 = pts[0].t, t1 = pts[pts.length - 1].t, pad = s.daily ? 43200000 : 0;
    var x = linear(t0 - pad, t1 + pad, M.l, W - M.r), y = linear(0, nt.max, H - M.b, M.t), base = H - M.b;
    if (!small) yAxis(c, svg('g', null, sv), nt.ticks, y, M.l, W - M.r, af);
    series.forEach(function (se) {
      var gl = svg('g', { 'class': 'mcc-' + se.color }, sv), d = '', area = '', run = [];
      /* one run per stretch without a null: the line moves to each run, the area closes each run to the base */
      function close() {
        if (!run.length) return;
        var seg = run.map(function (q, i) { return (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join(' ');
        d += seg + ' ';
        area += seg + ' L' + run[run.length - 1][0].toFixed(1) + ' ' + base + ' L' + run[0][0].toFixed(1) + ' ' + base + ' Z ';
        run = [];
      }
      pts.forEach(function (p) { var v = p.v[se.key]; if (v == null) close(); else run.push([x(p.t), y(v)]); });
      close();
      if (s.area && area) svg('path', { d: area, 'class': 'mcc-area' }, gl);
      if (d) svg('path', { d: d, 'class': 'mcc-line' }, gl);
    });
    if (!small) timeAxis(c, sv, x, t0, t1, s, M, H, W);
    c.legendItems(series.map(function (se) { return { cls: 'mcc-' + se.color, label: se.label }; }));
    c.crossY = [M.t, base];
    c.points = pts.map(function (p, k) {
      var top = 0; series.forEach(function (se) { var v = p.v[se.key]; if (v != null) top = Math.max(top, v); });
      return { key: k, x: x(p.t), y: y(top), title: (s.daily ? fmt.dayName(p.d.t) + ' · ' + fmt.zoneTag(s.zone) : fmt.dateTime(p.t, s.zone)),
        rows: series.map(function (se) { var v = p.v[se.key]; return { cls: 'mcc-' + se.color, label: se.label, value: v == null ? DASH : f(v) }; }), datum: p.d };
    });
    c.hit = function (px) {
      var best = -1, bd = Infinity;
      c.points.forEach(function (p, k) { var dd = Math.abs(p.x - px); if (dd < bd) { bd = dd; best = k; } });
      if (best < 0) return null; c.focus = best; return c.points[best];
    };
  }
  /* ---------- Two scales, one each side (DS-37) ----------
     When a series names a scale (series[].scale 'left' | 'right') or spec.scales is set: rows { t, v: { <key>: number },
     prelim?: true | [<keys>] }. Each scale is fitted to its own series: 0, half and a nice top (three gridlines, shared),
     its ticks on its own side. spec.scales.left / .right = { title, format, invert }: title is the word above the axis
     ("← clicks", "impressions →"; labels axis.titleLeft, axis.titleRight), drawn in its first series' colour, darkened
     on light grounds (.mcc-axtitle); format formats that scale's ticks, tooltip rows and table cells (default spec.format);
     invert: true runs it upside down (average position: 1 at the top; at the bottom the smallest of 5, 11, 21, 31, 51, 101 …
     at or above the worst, so the middle tick is whole). No legend: the axis titles name the lines. Tops: twice a nice half (halfTop). series[].dotted draws round dots
     (0 / 4.5, 2.6 px, no shade) for a second source of the same measure; then spec.lineKey { solid, dotted } names the
     two line styles in one key line. Preliminary days: dashed tail, 6% shade and the "preliminary from" flag in the row of axis titles (on the plot when the
     row has no room).
     Labels: summary.lines, summary.linesItem (a count: its total), summary.linesAvg (a rate or an inverted scale: its
     average), summary.prelimEnd, summary.twoScales {left} {right}. */
  function scaleOf(spec, se) { return se.scale === 'right' ? 'right' : 'left'; }
  /* a top for a scale with three gridlines (0, half, top): twice the smallest of 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8 (× 10^n) that
     reaches half the largest value, whole numbers for counts */
  /* the bottom of an upside-down scale (a rank, 1 at the top): the smallest of 5, 11, 21, 31, 51, 101, 201, 501, 1001 … at or
     above the worst value, so the middle tick is whole (1 · 3 · 5, 1 · 6 · 11, 1 · 11 · 21; design session, 2026-12-01) */
  function rankBottom(max) {
    var b = [5, 11, 21, 31, 51, 101, 201, 501, 1001];
    for (var i = 0; i < b.length; i++) if (b[i] >= max) return b[i];
    var p = Math.pow(10, Math.ceil(Math.log10(max - 1))); return (max - 1 <= p / 2 ? p / 2 : p) + 1;
  }
  function halfTop(max, integer) {
    if (!(max > 0)) return integer ? 2 : 1;
    var half = max / 2, p = Math.pow(10, Math.floor(Math.log10(half))), m = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    for (var i = 0; i < m.length; i++) { var st = Number((m[i] * p).toPrecision(6)); if ((!integer || st % 1 === 0) && st >= half) return st * 2; }
    return 20 * p;
  }
  function renderScales(c, W) {
    var s = c.spec, series = seriesOf(s), small = c.size === 'small', sc = s.scales || {};
    var H = small ? (s.height || 44) : (s.height || (c.phone ? 190 : 230));
    var sides = ['left', 'right'].filter(function (k) { return series.some(function (se) { return scaleOf(s, se) === k; }); });
    var pts = s.data.map(function (d) { return { t: toMs(d.t), v: d.v || {}, d: d }; });
    function pre(p, se) { var q = p.d.prelim; return q === true || (Array.isArray(q) && q.indexOf(se.key) >= 0); }
    var S = {};
    sides.forEach(function (k) {
      var o = sc[k] || {}, f = o.format || s.format || 'count', mine = series.filter(function (se) { return scaleOf(s, se) === k; });
      var max = 0; pts.forEach(function (p) { mine.forEach(function (se) { var v = p.v[se.key]; if (v != null) max = Math.max(max, v); }); });
      var integer = f === 'count', lo, hi;
      if (o.invert) { lo = 1; hi = rankBottom(max); }
      else { lo = 0; hi = halfTop(max, integer); }
      var g = f === 'pct' ? fmt.pct : f === 'ratio' ? function (v) { return stripZero(v.toFixed(1)); } : axisFmt({ format: f });
      S[k] = { o: o, f: formatter(f), af: function (v) { return v === 0 ? '0' : g(v); }, lo: lo, hi: hi, inv: !!o.invert, series: mine,
        title: o.title != null ? o.title : mine[0].label, color: mine[0].color };
      S[k].ticks = [0, 0.5, 1].map(function (fr) { return lo + (hi - lo) * fr; });
    });
    var two = sides.length > 1, dotted = series.some(function (se) { return se.dotted; });
    var M = small ? { l: 1, r: 2, t: 3, b: 3 } : { l: S.left ? leftPad(c, S.left.ticks, S.left.af) : 8, r: S.right ? leftPad(c, S.right.ticks, S.right.af) : 8, t: 24, b: 20 };
    var list = series.map(function (se) {
      var k = scaleOf(s, se), fk = S[k].o.format || s.format, avgd = S[k].inv || fk === 'pct' || fk === 'ratio', sum = 0, n = 0;
      pts.forEach(function (p) { var v = p.v[se.key]; if (v != null) { sum += v; n++; } });
      var val = avgd ? (n ? sum / n : null) : sum;
      return c.t(avgd ? 'summary.linesAvg' : 'summary.linesItem', { label: se.label, total: S[k].f(val), avg: S[k].f(val) });
    }).join(', ');
    var said = c.t('summary.lines', { title: s.title || '', list: list });
    if (pts.some(function (p) { return p.d.prelim; })) said = said.replace(/\.$/, '') + c.t('summary.prelimEnd') + '.';
    if (two) said += ' ' + c.t('summary.twoScales', { left: S.left.title, right: S.right.title });
    var sv = c.svgRoot(W, H, said);
    var t0 = pts[0].t, t1 = pts[pts.length - 1].t, pad = s.daily ? 43200000 : 0;
    var x = linear(t0 - pad, t1 + pad, M.l, W - M.r), base = H - M.b;
    sides.forEach(function (k) { var q = S[k]; q.y = q.inv ? linear(q.lo, q.hi, M.t, base) : linear(q.lo, q.hi, base, M.t); });
    if (!small) {
      var ga = svg('g', null, sv);
      [0, 0.5, 1].forEach(function (fr, i) {
        var yy = Math.round(base - (base - M.t) * fr) + 0.5;
        svg('line', { x1: M.l, x2: W - M.r, y1: yy, y2: yy, 'class': i === 0 ? 'mcc-base' : 'mcc-grid' }, ga);
        sides.forEach(function (k) {
          var q = S[k], v = q.inv ? q.hi - (q.hi - q.lo) * fr : q.lo + (q.hi - q.lo) * fr;
          stext(ga, k === 'left' ? M.l - 6 : W - M.r + 6, yy + 3, q.af(v), 'mcc-axis', k === 'left' ? 'end' : 'start');
        });
      });
      sides.forEach(function (k) {
        var q = S[k], t = stext(ga, k === 'left' ? 2 : W - 2, M.t - 12, c.t(k === 'left' ? 'axis.titleLeft' : 'axis.titleRight', { title: q.title }),
          'mcc-axtitle mcc-' + q.color, k === 'left' ? 'start' : 'end');
        t.setAttribute('data-side', k);
      });
    }
    var flags = {};
    series.forEach(function (se) {
      var q = S[scaleOf(s, se)], gl = svg('g', { 'class': 'mcc-' + se.color }, sv), runs = [], cur = null;
      pts.forEach(function (p) {
        var v = p.v[se.key];
        if (v == null) { cur = null; return; }
        var pr = pre(p, se), xy = [x(p.t), q.y(v)];
        if (cur && cur.prelim !== pr) { cur = { prelim: pr, pts: [cur.pts[cur.pts.length - 1]] }; runs.push(cur); }
        if (!cur) { cur = { prelim: pr, pts: [] }; runs.push(cur); }
        cur.pts.push(xy);
      });
      runs.forEach(function (r) {
        if (r.prelim) flags.prelim = true;
        var d = r.pts.map(function (xy, k) { return (k ? 'L' : 'M') + xy[0].toFixed(1) + ' ' + xy[1].toFixed(1); }).join(' ');
        if (s.area !== false && !se.dotted && !small && r.pts.length > 1) {
          svg('path', { d: d + ' L' + r.pts[r.pts.length - 1][0].toFixed(1) + ' ' + base + ' L' + r.pts[0][0].toFixed(1) + ' ' + base + ' Z', 'class': 'mcc-area' + (r.prelim ? ' mcc-area--prelim' : '') }, gl);
        }
        svg('path', { d: d, 'class': 'mcc-line' + (se.dotted ? ' mcc-line--dots' : r.prelim ? ' mcc-line--prelim' : '') }, gl);
        if (r.pts.length === 1) svg('circle', { cx: r.pts[0][0], cy: r.pts[0][1], r: 2, 'class': 'mcc-dot' }, gl);
      });
    });
    if (!small) {
      var fp = -1; pts.forEach(function (p, i) { if (fp < 0 && p.d.prelim && (p.d.prelim === true || p.d.prelim.length)) fp = i; });
      if (fp > 0) {
        var xp = x(pts[fp - 1].t);
        svg('line', { x1: xp, x2: xp, y1: M.t - 6, y2: base, 'class': 'mcc-firstline' }, sv);
        var pf = pts[fp], when = s.daily ? fmt.day(pf.d.t) : fmt.day(zonedDay(pf.t, s.zone)) + ' ' + fmt.time(pf.t, s.zone);
        /* the flag goes in the row of axis titles, ending at the rule or before the right title; if the row has no room, on the plot */
        var lt = sv.querySelector('.mcc-axtitle[data-side="left"]'), rt = sv.querySelector('.mcc-axtitle[data-side="right"]');
        function box(t) { try { return t.getBBox(); } catch (e) { return null; } }
        var lb = lt && box(lt), rb = rt && box(rt), lo2 = lb ? lb.x + lb.width + 12 : M.l, hi2 = rb ? rb.x - 12 : W - M.r;
        var ft = stext(sv, Math.min(xp - 4, hi2), M.t - 12, c.t('flag.prelimFrom', { day: when }), 'mcc-flag', 'end'), fb = box(ft);
        if (fb && fb.width && fb.x < lo2) { ft.setAttribute('x', xp - 5); ft.setAttribute('y', M.t + 11); fit(ft, M.l + 2, W - M.r, null); }
      }
      timeAxis(c, sv, x, t0, t1, s, M, H, W);
    }
    if (dotted && s.lineKey) c.legendItems([{ kind: 'solidline', label: s.lineKey.solid }, { kind: 'dotline', label: s.lineKey.dotted }]);
    c.crossY = [M.t, base];
    c.points = pts.map(function (p, k) {
      var top = base; series.forEach(function (se) { var v = p.v[se.key]; if (v != null) top = Math.min(top, S[scaleOf(s, se)].y(v)); });
      var rows = series.map(function (se) { var v = p.v[se.key]; return { cls: 'mcc-' + se.color + (se.dotted ? ' mcc-sw--dots' : ''), label: se.label, value: v == null ? DASH : S[scaleOf(s, se)].f(v) }; });
      if (p.d.prelim) rows.push({ label: stateWord(c, 'prelim'), note: true });
      return { key: k, x: x(p.t), y: top, title: (s.daily ? fmt.dayName(p.d.t) + ' · ' + fmt.zoneTag(s.zone) : fmt.dateTime(p.t, s.zone)), rows: rows, datum: p.d };
    });
    c.hit = function (px) {
      var best = -1, bd = Infinity;
      c.points.forEach(function (p, k) { var dd = Math.abs(p.x - px); if (dd < bd) { bd = dd; best = k; } });
      if (best < 0) return null; c.focus = best; return c.points[best];
    };
  }
  function twoScaled(spec) { return !!spec.scales || seriesOf(spec).some(function (se) { return se.scale; }); }
  function renderLine(c, W) {
    if (twoScaled(c.spec)) return renderScales(c, W);
    if (seriesOf(c.spec).length > 1) return renderLines(c, W);
    var s = c.spec, data = s.data, small = c.size === 'small', se = seriesOf(s)[0];
    var H = small ? (s.height || 44) : (s.height || (c.phone ? 170 : 200));
    var f = formatter(s.format), af = axisFmt(s), flags = {};
    var pts = data.map(function (d) { return { t: toMs(d.t), v: d.v, prelim: !!d.prelim, d: d }; });
    var max = 0; pts.forEach(function (p) { if (p.v != null) max = Math.max(max, p.v); });
    if (s.max) max = Math.max(max, s.max);
    var nt = niceTicks(max, c.phone ? 3 : 4, (s.format || 'count') === 'count');
    if (s.max && s.format === 'pct') nt = { max: s.max, ticks: [0, s.max / 4, s.max / 2, 3 * s.max / 4, s.max] };
    var hasPre = pts.some(function (p) { return p.prelim; });
    var M = small ? { l: 1, r: 2, t: 3, b: 3 } : { l: leftPad(c, nt.ticks, af), r: 8, t: hasPre ? 20 : 8, b: 20 };
    var sv = c.svgRoot(W, H, summaryLine(c, pts, f));
    var t0 = pts[0].t, t1 = pts[pts.length - 1].t, pad = s.daily ? 43200000 : 0;
    var x = linear(t0 - pad, t1 + pad, M.l, W - M.r), y = linear(0, nt.max, H - M.b, M.t), base = H - M.b;
    if (!small) yAxis(c, svg('g', null, sv), nt.ticks, y, M.l, W - M.r, af);
    /* split into runs: a null, or a jump wider than gapMs, breaks the line; a preliminary tail is its own run */
    var runs = [], cur = null, gaps = [];
    pts.forEach(function (p, i) {
      var prev = i ? pts[i - 1] : null;
      var jump = prev && s.gapMs && (p.t - prev.t) > s.gapMs;
      if (p.v == null || jump) {
        if (cur) runs.push(cur); cur = null;
        if (p.v == null) { gaps.push(i); return; }
      }
      if (cur && cur.prelim !== p.prelim) { runs.push(cur); cur = { prelim: p.prelim, pts: [cur.pts[cur.pts.length - 1]] }; }
      if (!cur) cur = { prelim: p.prelim, pts: [] };
      cur.pts.push(p);
    });
    if (cur) runs.push(cur);
    /* gap shading between the last point before a gap and the first after */
    var gg = svg('g', null, sv), i0 = 0;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i], prev = i ? pts[i - 1] : null;
      var isGap = p.v == null || (prev && s.gapMs && (p.t - prev.t) > s.gapMs);
      if (!isGap) continue;
      var a = i - 1; while (a >= 0 && pts[a].v == null) a--;
      var b = i; while (b < pts.length && pts[b].v == null) b++;
      var xa = a >= 0 ? x(pts[a].t) : M.l, xb = b < pts.length ? x(pts[b].t) : W - M.r;
      if (b <= i0) continue; i0 = b;
      flags.gap = true;
      svg('rect', { x: xa + 1, y: M.t, width: Math.max(1, xb - xa - 2), height: base - M.t, fill: c.hatch, 'class': 'mcc-nodata' }, gg);
    }
    var gl = svg('g', { 'class': 'mcc-' + se.color }, sv);
    runs.forEach(function (r) {
      if (r.prelim) flags.prelim = true;
      var d = r.pts.map(function (p, k) { return (k ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.v).toFixed(1); }).join(' ');
      if (s.area !== false && r.pts.length > 1) {
        var ar = d + ' L' + x(r.pts[r.pts.length - 1].t).toFixed(1) + ' ' + base + ' L' + x(r.pts[0].t).toFixed(1) + ' ' + base + ' Z';
        svg('path', { d: ar, 'class': 'mcc-area' + (r.prelim ? ' mcc-area--prelim' : '') }, gl);
      }
      svg('path', { d: d, 'class': 'mcc-line' + (r.prelim ? ' mcc-line--prelim' : '') }, gl);
      if (r.pts.length === 1) svg('circle', { cx: x(r.pts[0].t), cy: y(r.pts[0].v), r: 2, 'class': 'mcc-dot' }, gl);
    });
    if (!small) {
      var firstPre = pts.findIndex(function (p) { return p.prelim; });
      if (firstPre > 0) {
        var xp = x(pts[firstPre - 1].t);
        svg('line', { x1: xp, x2: xp, y1: M.t - 6, y2: base, 'class': 'mcc-firstline' }, sv);
        /* a daily line names the day; a timed line names the day and time of its first preliminary point (1.3.1 fix:
           fmt.day was called with an instant and threw) */
        var pf = pts[firstPre], when = s.daily ? fmt.day(pf.d.t) : fmt.day(zonedDay(pf.t, s.zone)) + ' ' + fmt.time(pf.t, s.zone);
        fit(stext(sv, xp + 4, M.t - 8, c.t('flag.prelimFrom', { day: when }), 'mcc-flag'), 0, W, xp - 4);
      }
      timeAxis(c, sv, x, t0, t1, s, M, H, W);
    }
    c.legendItems((s.legendLabel ? [{ cls: 'mcc-' + se.color, label: s.legendLabel }] : []).concat(stateKeys(flags, c)));
    c.crossY = [M.t, base];
    c.points = pts.map(function (p, k) {
      var rows = p.v == null ? [{ label: stateWord(c, p.d.state || 'gap'), value: DASH, note: true }] : [{ cls: 'mcc-' + se.color, label: se.label, value: f(p.v) }];
      if (p.prelim) rows.push({ label: stateWord(c, 'prelim'), note: true });
      return { key: k, x: x(p.t), y: p.v == null ? 20 : y(p.v), title: (s.daily ? fmt.dayName(p.d.t) : fmt.dateTime(p.t, s.zone)) + (s.daily ? ' · ' + fmt.zoneTag(s.zone) : ''), rows: rows, datum: p.d };
    });
    c.hit = function (px) {
      var best = -1, bd = Infinity;
      c.points.forEach(function (p, k) { var dd = Math.abs(p.x - px); if (dd < bd) { bd = dd; best = k; } });
      if (best < 0) return null; c.focus = best; return c.points[best];
    };
  }
  function timeAxis(c, sv, x, t0, t1, s, M, H, W) {
    var g = svg('g', null, sv), span = t1 - t0, pw = W - M.l - M.r;
    var maxL = Math.max(2, Math.floor(pw / (c.phone ? 52 : 64)));
    /* a daily series steps by whole days: a step under a day would label each date twice (1.8.3) */
    var steps = s.daily ? [86400000, 2 * 86400000, 7 * 86400000] : [3600000, 3 * 3600000, 6 * 3600000, 12 * 3600000, 86400000, 2 * 86400000, 7 * 86400000];
    var step = steps.find(function (st) { return span / st <= maxL; }) || 14 * 86400000;
    var off = s.daily ? 0 : zoneOffset(t0, s.zone);
    var start = Math.ceil((t0 + off) / step) * step - off;
    for (var t = start; t <= t1; t += step) {
      var lab = s.daily ? fmt.day(new Date(t).toISOString().slice(0, 10)) : (step >= 86400000 ? fmt.day(zonedDay(t, s.zone)) : fmt.time(t, s.zone));
      stext(g, x(t), H - 6, lab, 'mcc-axis', 'middle');
    }
  }
  function summaryLine(c, pts, f) {
    var s = c.spec, vals = pts.filter(function (p) { return p.v != null; }), gaps = pts.length - vals.length;
    var last = vals[vals.length - 1], max = vals.reduce(function (m, p) { return p.v > m ? p.v : m; }, 0);
    var txt = c.t('summary.line', { title: s.title || '', latest: f(last.v), max: f(max) });
    if (gaps) txt += c.t('summary.unsampled', { n: gaps });
    if (pts.some(function (p) { return p.prelim; })) txt += c.t('summary.prelimEnd');
    return txt + '.';
  }
  function tableLine(c, wrap) {
    var ser = seriesOf(c.spec);
    if (twoScaled(c.spec)) {             /* two scales: one column per line, each in its scale's format (DS-37) */
      var s2 = c.spec, sc = s2.scales || {}, t2 = el('table', 'dt mcc-dt', null, wrap), h2 = el('tr', null, null, el('thead', null, null, t2));
      var fs = ser.map(function (x) { return formatter((sc[scaleOf(s2, x)] || {}).format || s2.format); });
      el('th', null, c.t(s2.daily ? 'th.day' : 'th.time', { zone: fmt.zoneTag(s2.zone) }), h2); ser.forEach(function (x) { el('th', 'num', x.label, h2); });
      var b2 = el('tbody', null, null, t2);
      s2.data.forEach(function (d) {
        var tr = el('tr', null, null, b2), td0 = el('td', null, s2.daily ? d.t : fmt.dateTime(toMs(d.t), s2.zone), tr);
        ser.forEach(function (x, i) { var v = (d.v || {})[x.key]; el('td', 'num', v == null ? DASH : fs[i](v), tr); });
        if (d.prelim) el('span', 'mcc-flagtext', ' ' + c.t('table.prelim'), td0);
      });
      return;
    }
    if (ser.length > 1) {                 /* several lines: one column per series (DS-28) */
      var s0 = c.spec, fm = formatter(s0.format), tt = el('table', 'dt mcc-dt', null, wrap), h = el('tr', null, null, el('thead', null, null, tt));
      el('th', null, c.t(s0.daily ? 'th.day' : 'th.time', { zone: fmt.zoneTag(s0.zone) }), h); ser.forEach(function (x) { el('th', 'num', x.label, h); });
      var bd = el('tbody', null, null, tt);
      s0.data.forEach(function (d) { var tr = el('tr', null, null, bd); el('td', null, s0.daily ? d.t : fmt.dateTime(toMs(d.t), s0.zone), tr);
        ser.forEach(function (x) { var v = (d.v || {})[x.key]; el('td', 'num', v == null ? DASH : fm(v), tr); }); });
      return;
    }
    var s = c.spec, f = formatter(s.format), se = seriesOf(s)[0];
    var t = el('table', 'dt mcc-dt', null, wrap), hr = el('tr', null, null, el('thead', null, null, t));
    el('th', null, c.t(s.daily ? 'th.day' : 'th.time', { zone: fmt.zoneTag(s.zone) }), hr); el('th', 'num', se.label, hr);
    var tb = el('tbody', null, null, t);
    s.data.forEach(function (d) {
      var tr = el('tr', null, null, tb);
      el('td', null, s.daily ? d.t : fmt.dateTime(toMs(d.t), s.zone), tr);
      var td = el('td', 'num' + (d.v == null ? ' mcc-dt__state' : ''), d.v == null ? DASH + ' ' + stateWord(c, d.state || 'gap') : f(d.v), tr);
      if (d.prelim) el('span', 'mcc-flagtext', ' ' + c.t('table.prelim'), td);
    });
  }

  /* ---------- Average + peak band ---------- */
  function renderBand(c, W) {
    var s = c.spec, data = s.data, se = seriesOf(s)[0], H = s.height || (c.phone ? 180 : 210);
    var f = formatter(s.format), af = axisFmt(s), flags = {};
    var pts = data.map(function (d) { return { t: toMs(d.t), avg: d.avg, peak: d.peak, n: d.sampled, d: d }; });
    var max = s.max || 0; pts.forEach(function (p) { if (p.peak != null) max = Math.max(max, p.peak); });
    var nt = niceTicks(max, c.phone ? 3 : 4, false);
    var M = { l: leftPad(c, nt.ticks, af), r: 8, t: s.firstDay ? 20 : 10, b: 20 };
    var sv = c.svgRoot(W, H, c.t('summary.band', { title: s.title || '', n: pts.filter(function (p) { return p.n > 0 && p.n < 60; }).length }));
    var t0 = s.from ? dayStart(s.from, s.zone) : pts[0].t, t1 = pts[pts.length - 1].t, tFirst = s.firstDay ? dayStart(s.firstDay, s.zone) : -Infinity;
    var x = linear(t0, t1, M.l, W - M.r), y = linear(0, nt.max, H - M.b, M.t), base = H - M.b;
    yAxis(c, svg('g', null, sv), nt.ticks, y, M.l, W - M.r, af);
    if (s.firstDay) {
      var xf = x(tFirst);
      if (xf > M.l + 2) {
        flags.nodata = true; flags.nodataLabel = stateWord(c, 'nohist');
        svg('rect', { x: M.l, y: M.t, width: xf - M.l, height: base - M.t, fill: c.hatch, 'class': 'mcc-nodata' }, sv);
        if (xf - M.l > 90) stext(sv, (M.l + xf) / 2, M.t + (base - M.t) / 2, c.t('flag.noHistory'), 'mcc-flag mcc-flag--center', 'middle');
      }
      var g = svg('g', { 'class': 'mcc-first' }, sv), xr = Math.round(xf) + 0.5;
      svg('line', { x1: xr, x2: xr, y1: M.t - 6, y2: base, 'class': 'mcc-firstline' }, g);
      fit(stext(g, xr + 4, M.t - 8, c.t('flag.from', { day: fmt.day(s.firstDay) }), 'mcc-flag'), 0, W, xr - 4);
    }
    var runs = [], cur = null;
    pts.forEach(function (p) {
      if (p.avg == null || !p.n) { if (cur) runs.push(cur); cur = null; flags.gap = flags.gap || (p.avg == null && p.t >= tFirst); return; }
      if (!cur) cur = []; cur.push(p);
    });
    if (cur) runs.push(cur);
    var gl = svg('g', { 'class': 'mcc-' + se.color }, sv);
    runs.forEach(function (r) {
      var up = r.map(function (p, k) { return (k ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.peak).toFixed(1); }).join(' ');
      var dn = r.slice().reverse().map(function (p) { return 'L' + x(p.t).toFixed(1) + ' ' + y(p.avg).toFixed(1); }).join(' ');
      if (r.length > 1) svg('path', { d: up + ' ' + dn + ' Z', 'class': 'mcc-band' }, gl);
      svg('path', { d: up, 'class': 'mcc-line mcc-line--peak' }, gl);
      svg('path', { d: r.map(function (p, k) { return (k ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.avg).toFixed(1); }).join(' '), 'class': 'mcc-line' }, gl);
      r.forEach(function (p) {
        if (p.n < 60) { flags.partial = true; svg('circle', { cx: x(p.t), cy: y(p.avg), r: 2.6, 'class': 'mcc-ring' }, gl); }
      });
    });
    timeAxis(c, sv, x, t0, t1, { daily: false, zone: s.zone }, M, H, W);
    c.legendItems([{ cls: 'mcc-' + se.color, label: c.t('band.avg'), kind: 'line' }, { cls: 'mcc-' + se.color, label: c.t('band.range'), kind: 'band' }].concat(stateKeys(flags, c)));
    c.crossY = [M.t, base];
    c.points = pts.filter(function (p) { return p.t >= t0; }).map(function (p, k) {
      var rows = (p.avg == null || !p.n) ? [{ label: stateWord(c, 'gap'), value: DASH, note: true }] :
        [{ cls: 'mcc-' + se.color, label: c.t('band.avg'), value: f(p.avg) }, { label: c.t('band.peak'), value: f(p.peak) }, { label: c.t('band.sampled'), value: c.t('band.minutes', { n: p.n }), note: p.n < 60 }];
      return { key: k, x: x(p.t), y: p.avg == null ? 20 : y(p.avg), title: fmt.dateTime(p.t, s.zone), rows: rows, datum: p.d };
    });
    var xFirst = s.firstDay ? x(tFirst) : -Infinity;
    c.hit = function (px) {
      if (px < xFirst - 2) return { key: 'nohist', x: px, y: (M.t + base) / 2, title: c.t('flag.before', { day: fmt.day(s.firstDay) }), rows: [{ label: stateWord(c, 'nohist'), value: DASH, note: true }], datum: null };
      var best = -1, bd = Infinity;
      c.points.forEach(function (p, k) { var dd = Math.abs(p.x - px); if (dd < bd) { bd = dd; best = k; } });
      if (best < 0) return null; c.focus = best; return c.points[best];
    };
  }
  function tableBand(c, wrap) {
    var s = c.spec, f = formatter(s.format);
    var t = el('table', 'dt mcc-dt', null, wrap), hr = el('tr', null, null, el('thead', null, null, t));
    [c.t('th.hour', { zone: fmt.zoneTag(s.zone) }), c.t('band.avg'), c.t('band.peak'), c.t('band.sampled')].forEach(function (h, i) { el('th', i ? 'num' : null, h, hr); });
    var tb = el('tbody', null, null, t);
    s.data.forEach(function (d) {
      var tr = el('tr', null, null, tb);
      el('td', null, fmt.dateTime(toMs(d.t), s.zone), tr);
      if (d.avg == null || !d.sampled) { var td = el('td', 'num mcc-dt__state', DASH + ' ' + stateWord(c, 'gap'), tr); td.colSpan = 3; return; }
      el('td', 'num', f(d.avg), tr); el('td', 'num', f(d.peak), tr);
      el('td', 'num' + (d.sampled < 60 ? ' mcc-dt__state' : ''), c.t('band.minutes', { n: d.sampled }), tr);
    });
  }

  /* ---------- Heatmap 7 x 24 ---------- */
  function weekRow(ri) { return dowName((ri + 1) % 7); }   /* rows run Monday (0) to Sunday (6) */
  function heatStep(v, max) { return v === 0 ? 0 : Math.max(1, Math.min(5, Math.ceil(v / max * 5))); }
  function renderHeat(c, W) {
    var s = c.spec, rows = s.data, f = formatter(s.format), max = 0, flags = {};
    rows.forEach(function (r) { r.forEach(function (v) { if (v != null) max = Math.max(max, v); }); });
    /* spec.fill (DS-23): cells stretch to the full width, their height capped by spec.cellHeight (default 26);
       without it, square cells up to 22 px. cw / ch: cell width and height. */
    var lw = 30, gap = 2, fit0 = Math.floor((W - lw - 4) / 24) - gap;
    var cw = s.fill ? Math.max(8, fit0) : Math.max(8, Math.min(22, fit0));
    var ch = s.fill ? Math.max(8, Math.min(cw, s.cellHeight || 26)) : cw;
    var gw = 24 * (cw + gap), H = 7 * (ch + gap) + 20;
    var sv = c.svgRoot(Math.min(W, lw + gw + 4), H, c.t('summary.heat', { title: s.title || '', zone: fmt.zoneTag(s.zone), max: f(max), n: rows.reduce(function (n, r) { return n + r.filter(function (v) { return v === 0; }).length; }, 0) }));
    var g = svg('g', null, sv);
    rows.forEach(function (r, ri) {
      stext(g, lw - 6, ri * (ch + gap) + ch / 2 + 3, weekRow(ri), 'mcc-axis', 'end');
      r.forEach(function (v, hi) {
        var x = lw + hi * (cw + gap), y = ri * (ch + gap);
        if (v == null) { flags.nodata = true; svg('rect', { x: x, y: y, width: cw, height: ch, fill: c.hatch, 'class': 'mcc-nodata' }, g); }
        else if (v === 0) { svg('rect', { x: x + 0.5, y: y + 0.5, width: cw - 1, height: ch - 1, rx: 1.5, 'class': 'mcc-cell0' }, g); }
        else svg('rect', { x: x, y: y, width: cw, height: ch, rx: 1.5, 'class': 'mcc-cell mcc-seq' + heatStep(v, max) }, g);
        c.points.push({ key: ri * 24 + hi, x: x + cw, y: y + ch / 2, noCross: true, title: weekRow(ri) + ' ' + pad2(hi) + ':00' + DASH + pad2((hi + 1) % 24) + ':00 ' + fmt.zoneTag(s.zone),
          rows: [{ label: s.valueLabel != null ? s.valueLabel : c.t('series.value'), value: v == null ? DASH + ' ' + stateWord(c, 'missing') : f(v) }], datum: { weekday: ri, hour: hi, v: v } });
      });
    });
    var every = cw < 14 ? 6 : 3;
    for (var hh = 0; hh < 24; hh += every) stext(g, lw + hh * (cw + gap) + cw / 2, H - 5, pad2(hh), 'mcc-axis', 'middle');
    /* spec.axisLabel (DS-23): names the hour axis at its bottom right, in place of the legend's zone note */
    if (s.axisLabel) stext(g, lw + gw - gap, H - 5, s.axisLabel, 'mcc-axis', 'end');
    /* legend: the outlined zero cell and the five steps with their ranges */
    if (c.legend) {
      /* spec.legendLabel (DS-23): a lead-in saying what the shades count, so a range isn't read as hours */
      if (s.legendLabel) el('span', 'mcc-key mcc-key--note mcc-key--lead', s.legendLabel, c.legend);
      var k0 = el('span', 'mcc-key', null, c.legend); el('span', 'mcc-sw mcc-sw--zero', null, k0); el('span', null, '0', k0);
      var prevTop = 0;
      for (var k = 1; k <= 5; k++) {
        var top = Math.floor(max * k / 5), lo = prevTop + 1; prevTop = Math.max(top, prevTop);
        if (top < lo) continue;
        var kk = el('span', 'mcc-key', null, c.legend); el('span', 'mcc-sw mcc-seq' + k, null, kk);
        el('span', null, lo === top ? String(lo) : lo + DASH + top, kk);
      }
      if (!s.axisLabel) {
        var tz = el('span', 'mcc-key mcc-key--note', c.t('heat.zone', { zone: fmt.zoneTag(s.zone) }), c.legend);
        tz.setAttribute('aria-hidden', 'false');
      }
      if (flags.nodata) c.legendItems(stateKeys(flags, c));
    }
    c.crossY = null;
    c.hit = function (px, py) {
      var hi = Math.floor((px - lw) / (cw + gap)), ri = Math.floor(py / (ch + gap));
      if (hi < 0 || hi > 23 || ri < 0 || ri > 6) return null;
      c.focus = ri * 24 + hi; return c.points[c.focus];
    };
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function tableHeat(c, wrap) {
    var s = c.spec, f = formatter(s.format);
    var t = el('table', 'dt mcc-dt mcc-dt--heat', null, wrap), hr = el('tr', null, null, el('thead', null, null, t));
    el('th', null, fmt.zoneTag(s.zone), hr);
    for (var h = 0; h < 24; h++) el('th', 'num', pad2(h), hr);
    var tb = el('tbody', null, null, t);
    s.data.forEach(function (r, ri) {
      var tr = el('tr', null, null, tb); el('td', null, weekRow(ri), tr);
      r.forEach(function (v) { el('td', 'num', v == null ? DASH : f(v), tr); });
    });
  }

  /* ---------- Funnel ---------- */
  function renderFunnel(c, W) {
    var s = c.spec, steps = s.data, f = formatter(s.format), first = steps[0].value || 1;
    /* rowHeight / barHeight: optional spacing for a roomier funnel (defaults 40 / 14, unchanged) */
    var rowH = s.rowHeight || 40, bh = s.barHeight || 14, by = 18, H = steps.length * rowH + 4, reserve = c.phone ? 96 : 120, bw = W - reserve;
    var sv = c.svgRoot(W, H, c.t('summary.funnel', { title: s.title || '', steps: steps.map(function (st) { return st.label + ' ' + (st.value == null ? stateWord(c, 'notyet') : f(st.value)); }).join(', ') }));
    var g = svg('g', { 'class': 'mcc-' + (s.color || 'c1') }, sv), flags = {};
    steps.forEach(function (st, i) {
      var y = i * rowH, prev = i ? steps[i - 1].value : null;
      stext(g, 0, y + 12, st.label, 'mcc-label');
      if (st.value == null) {
        flags.nodata = true;
        var wNA = Math.max(60, bw * 0.3);
        svg('rect', { x: 0.5, y: y + by + 0.5, width: wNA, height: bh - 1, rx: 2, 'class': 'mcc-notyet' }, g);
        stext(g, wNA + 8, y + by + bh / 2 + 4, stateWord(c, 'notyet'), 'mcc-flag');
      } else {
        var w = Math.max(st.value ? 2 : 0, bw * st.value / first);
        if (st.value === 0) svg('rect', { x: 0, y: y + by + bh - 2, width: 6, height: 2, 'class': 'mcc-zero' }, g);
        else svg('rect', { x: 0, y: y + by, width: w, height: bh, rx: 2, 'class': 'mcc-seg' }, g);
        var txt = stext(g, Math.max(w, 6) + 8, y + by + bh / 2 + 4, f(st.value), 'mcc-value');
        if (prev != null && i) { var r = svg('tspan', { 'class': 'mcc-rate', dx: 8 }, txt); r.textContent = c.t('funnel.rate', { pct: fmt.pctOf(st.value, prev) }); }
      }
      c.points.push({ key: i, x: 0, y: y + by + bh / 2, noCross: true, title: st.label,
        rows: st.value == null ? [{ label: stateWord(c, 'notyet'), note: true }] :
          [{ label: c.t('funnel.count'), value: f(st.value) }].concat(i ? [{ label: c.t('funnel.ofPrev'), value: prev == null ? DASH : fmt.pctOf(st.value, prev) }, { label: c.t('funnel.ofFirst'), value: fmt.pctOf(st.value, first) }] : []), datum: st });
    });
    c.crossY = null;
    c.hit = function (px, py) { var i = Math.floor(py / rowH); if (i < 0 || i >= steps.length) return null; c.focus = i; var p = c.points[i]; p.x = Math.min(px, W - 160); return p; };
    if (flags.nodata) c.legendItems([{ kind: 'notyet', label: stateWord(c, 'notyet') }]);
  }
  function tableFunnel(c, wrap) {
    var s = c.spec, f = formatter(s.format), first = s.data[0].value;
    var t = el('table', 'dt mcc-dt', null, wrap), hr = el('tr', null, null, el('thead', null, null, t));
    [c.t('th.step'), c.t('funnel.count'), c.t('th.ofPrev'), c.t('th.ofFirst')].forEach(function (h, i) { el('th', i ? 'num' : null, h, hr); });
    var tb = el('tbody', null, null, t);
    s.data.forEach(function (st, i) {
      var tr = el('tr', null, null, tb), prev = i ? s.data[i - 1].value : null;
      el('td', null, st.label, tr);
      if (st.value == null) { var td = el('td', 'num mcc-dt__state', DASH + ' ' + stateWord(c, 'notyet'), tr); td.colSpan = 3; return; }
      el('td', 'num', f(st.value), tr);
      el('td', 'num', i ? (prev == null ? DASH : fmt.pctOf(st.value, prev)) : DASH, tr);
      el('td', 'num', i ? fmt.pctOf(st.value, first) : DASH, tr);
    });
  }

  /* ---------- Distribution strip ---------- */
  function renderStrip(c, W) {
    var s = c.spec, rows = s.data, f = formatter(s.format || 'duration');
    var max = 0; rows.forEach(function (r) { max = Math.max(max, r.max != null ? r.max : r.p95); });
    var nt = niceTicks(max, c.phone ? 3 : 5, false), rowH = s.rowHeight || 62, M = { l: 4, r: 14, t: 4, b: 20 };   /* spec.rowHeight (DS-23), default 62 */
    var af = axisFmt({ format: s.format || 'duration' });
    var H = rows.length * rowH + M.t + M.b;
    var sv = c.svgRoot(W, H, c.t('summary.strip', { title: s.title || '', rows: rows.map(function (r) { return c.t('summary.stripRow', { label: r.label, p50: f(r.p50), p95: f(r.p95) }); }).join('; ') }));
    var x = linear(0, nt.max, M.l, W - M.r), g = svg('g', null, sv);
    nt.ticks.forEach(function (t) {
      svg('line', { x1: Math.round(x(t)) + 0.5, x2: Math.round(x(t)) + 0.5, y1: M.t + 16, y2: H - M.b, 'class': 'mcc-grid' }, g);
      stext(g, x(t), H - 6, af(t), 'mcc-axis', t === 0 ? 'start' : (t === nt.max ? 'end' : 'middle'));
    });
    rows.forEach(function (r, i) {
      var y = M.t + i * rowH, gy = svg('g', { 'class': 'mcc-' + (r.color || s.color || 'c1') }, sv), cy = y + 28;
      stext(gy, M.l, y + 11, r.label, 'mcc-label');
      if (r.min != null && r.max != null) svg('line', { x1: x(r.min), x2: x(r.max), y1: cy, y2: cy, 'class': 'mcc-whisker' }, gy);
      /* spec.barHeight (DS-23): thickness of the typical-to-slow-end bar, default 10; the ticks grow with it */
      var bh = s.barHeight || 10, lo = cy + bh / 2 + 17;
      svg('rect', { x: x(r.p50), y: cy - bh / 2, width: Math.max(1, x(r.p95) - x(r.p50)), height: bh, rx: 1, 'class': 'mcc-range' }, gy);
      svg('rect', { x: x(r.p50) - 1.5, y: cy - bh / 2 - 3, width: 3, height: bh + 6, 'class': 'mcc-tick' }, gy);
      svg('rect', { x: x(r.p95) - 1, y: cy - bh / 2 - 1, width: 2, height: bh + 2, 'class': 'mcc-tick' }, gy);
      /* typical sits left of its tick, slow end right of its own, under the bar */
      /* spec.valuesOnly (DS-23): the figures alone; the legend says which tick is which */
      var lt = fit(stext(gy, x(r.p50) - 2, lo, s.valuesOnly ? f(r.p50) : c.t('strip.p50', { value: f(r.p50) }), 'mcc-value', 'end'), 0, W);
      var t2 = stext(gy, x(r.p95) + 2, lo, s.valuesOnly ? f(r.p95) : c.t('strip.p95', { value: f(r.p95) }), 'mcc-value', 'start');
      var ls = fit(t2, 0, W);
      if (ls.left < lt.left + lt.w + 8) { t2.setAttribute('x', lt.left + lt.w + 8); ls = fit(t2, 0, W); }
      if (ls.left < lt.left + lt.w + 4) { t2.setAttribute('y', lo + 14); fit(t2, 0, W); }
      c.points.push({ key: i, x: x(r.p95), y: cy, noCross: true, title: r.label,
        rows: [{ label: c.t('strip.tipP50'), value: f(r.p50) }, { label: c.t('strip.tipP95'), value: f(r.p95) }]
          .concat(r.min != null ? [{ label: c.t('strip.min'), value: f(r.min) }, { label: c.t('strip.max'), value: f(r.max) }] : [])
          .concat(r.n != null ? [{ label: c.t('strip.n'), value: fmt.count(r.n) }] : []), datum: r });
    });
    c.crossY = null;
    c.hit = function (px, py) { var i = Math.floor((py - M.t) / rowH); if (i < 0 || i >= rows.length) return null; c.focus = i; return c.points[i]; };
    if (s.valuesOnly && c.legend) {   /* DS-23: say which tick is which */
      var kt = el('span', 'mcc-key', null, c.legend); el('span', 'mcc-sw mcc-sw--tick', null, kt).setAttribute('aria-hidden', 'true'); el('span', null, c.t('strip.typicalLeft'), kt);
      var ks = el('span', 'mcc-key', null, c.legend); el('span', 'mcc-sw mcc-sw--tick', null, ks).setAttribute('aria-hidden', 'true'); el('span', null, c.t('strip.slowEndRight'), ks);
    }
  }
  function tableStrip(c, wrap) {
    var s = c.spec, f = formatter(s.format || 'duration');
    var t = el('table', 'dt mcc-dt', null, wrap), hr = el('tr', null, null, el('thead', null, null, t));
    [c.t('th.measure'), c.t('th.p50'), c.t('th.p95'), c.t('strip.min'), c.t('strip.max')].forEach(function (h, i) { el('th', i ? 'num' : null, h, hr); });
    var tb = el('tbody', null, null, t);
    s.data.forEach(function (r) {
      var tr = el('tr', null, null, tb); el('td', null, r.label, tr);
      [r.p50, r.p95, r.min, r.max].forEach(function (v) { el('td', 'num', f(v), tr); });
    });
  }

  /* ---------- Meter with threshold tick (extends .meter) ---------- */
  function renderMeter(c) {
    var s = c.spec, d = s.data, f = s.format === 'size' ? function (v) { return withSep(v) + ' MB'; } : formatter(s.format || 'count');   /* MB: a unit symbol, not a word */
    var pct = d.max ? d.value / d.max * 100 : 0, alert = d.alertAt; /* alertAt: percent of max */
    var state = alert != null && pct >= alert ? 'over' : (alert != null && pct >= alert * 0.85 ? 'warn' : '');
    var m = el('div', 'meter mcc-meter' + (state ? ' meter--' + state : ''), null, c.plot);
    if (s.head !== false) {   /* head: false (DS-29) drops the label / value row where a headline above already says it */
      var head = el('div', 'meter__head', null, m);
      el('span', 'meter__label', s.title, head);
      el('span', 'meter__val', s.valueText || c.t('meter.value', { value: s.format === 'size' ? withSep(d.value) : f(d.value), max: f(d.max), pct: fmt.pct(pct) }), head);
    }
    var bar = el('div', 'mcc-meter__bar', null, m);
    var track = el('div', 'meter__track', null, bar);
    track.setAttribute('role', 'meter');
    track.setAttribute('aria-valuemin', '0'); track.setAttribute('aria-valuemax', String(d.max)); track.setAttribute('aria-valuenow', String(d.value));
    track.setAttribute('aria-label', c.t(alert != null ? 'meter.ariaAlert' : 'meter.aria', { title: s.title || '', value: f(d.value), max: f(d.max), at: alert }));
    var fill = el('div', 'meter__fill', null, track);
    fill.style.setProperty('width', Math.min(100, pct) + '%');
    if (alert != null) {
      var tick = el('span', 'mcc-meter__tick', null, bar);
      tick.style.setProperty('left', alert + '%');
      tick.setAttribute('aria-hidden', 'true');
      var foot = el('div', 'mcc-meter__foot', null, m);
      var lab = el('span', 'mcc-meter__ticklabel', s.valueText ? c.t('meter.alertAt', { at: alert }) : c.t('meter.alertAtValue', { at: alert, value: f(d.max * alert / 100) }), foot);
      if (state === 'over') el('span', 'mcc-meter__state', c.t('meter.over'), foot);
      else if (state === 'warn') el('span', 'mcc-meter__state', c.t('meter.near'), foot);
      lab.setAttribute('data-at', String(alert));
    }
  }

  /* ---------- Step timeline (an answer's trace) ----------
     spec.expandable (DS-20): each step row is a button that opens the step's detail in place; clicking a
     segment in the top strip opens the same row; time not covered by a step gets its own row. By default one step is
     open at a time (opening a step closes the one before). An "Expand all" / "Collapse all" button above the rows
     (labels timeline.expandAll, timeline.collapseAll) opens or closes every step (DS-43); while more than one is open,
     each row toggles on its own, so two can be read side by side. API: openStep(i), openAll(on). Step fields used by the detail: facts [[label, value, isNumber]], sources [...],
     sourcesLabel, raw [{ label, text, note? } | { label, state: 'pending' | 'expired', note? }]. All text via textContent. */
  function renderTimeline(c, W) {
    var s = c.spec, d = s.data, total = d.total, f = fmt.duration, ex = !!s.expandable;
    if (!c.openSet) c.openSet = [];
    var wrap = el('div', 'mcc-tl' + (ex ? ' mcc-tl--ex' : ''), null, c.plot);
    var pctOf = function (ms) { return (ms / total * 100).toFixed(3) + '%'; };
    /* overall strip: every step in its colour, the time between steps hatched */
    var overall = el('div', 'mcc-tl__overall', null, wrap);
    overall.setAttribute('role', 'img');
    var accounted = 0, cursor = 0, gaps = 0, gapList = [], segs = [], rows = [];
    d.steps.forEach(function (st, i) {
      if (st.start > cursor) { var gp = el('span', 'mcc-tl__gap', null, overall); gp.style.setProperty('left', pctOf(cursor)); gp.style.setProperty('width', pctOf(st.start - cursor)); gaps += st.start - cursor; gapList.push({ before: i, start: cursor, dur: st.start - cursor }); }
      var seg = el('span', 'mcc-tl__seg mcc-' + kindColor(st.kind), null, overall);
      seg.style.setProperty('left', pctOf(st.start)); seg.style.setProperty('width', pctOf(st.dur));
      if (ex) { seg.title = (i + 1) + ' · ' + st.label + ' · ' + f(st.dur); seg.addEventListener('click', function () { toggle(i, true); }); }
      segs.push(seg);
      accounted += st.dur; cursor = st.start + st.dur;
    });
    if (cursor < total) { var gl = el('span', 'mcc-tl__gap', null, overall); gl.style.setProperty('left', pctOf(cursor)); gl.style.setProperty('width', pctOf(total - cursor)); gaps += total - cursor; gapList.push({ before: d.steps.length, start: cursor, dur: total - cursor }); }
    overall.setAttribute('aria-label', c.t('timeline.summary', { title: s.title || '', total: f(total), steps: d.steps.map(function (st) { return st.label + ' ' + f(st.dur); }).join(', '), gaps: f(gaps) }));
    /* axis */
    var ax = el('div', 'mcc-tl__axis', null, wrap), step = total > 8000 ? 2000 : 1000;
    for (var t = 0; t <= total + 1; t += step) { var tk = el('span', 'mcc-tl__tick', (t / 1000) + 's', ax); tk.style.setProperty('left', pctOf(t)); }
    /* Expand all / Collapse all (DS-43): one button that opens or closes every step */
    var allBtn = null;
    if (ex && d.steps.length > 1) {
      var bar = el('div', 'mcc-tl__allbar', null, wrap);
      allBtn = el('button', 'mcc-tl__all', null, bar); allBtn.type = 'button';
      allBtn.addEventListener('click', function () { c.openSet = c.openSet.length === d.steps.length ? [] : d.steps.map(function (x, k) { return k; }); apply(); });
    }
    /* one row per step (and, when expandable, one per stretch of time no step covers) */
    var list = el('ol', 'mcc-tl__rows', null, wrap);
    function gapRow(g) {
      var li = el('li', 'mcc-tl__row mcc-tl__row--gap', null, list);
      var head = el('div', 'mcc-tl__head', null, li);
      el('span', 'mcc-tl__n', '·', head);
      el('span', 'mcc-tl__name', c.t('timeline.gap'), head);
      el('span', 'mcc-tl__dur', f(g.dur), head);
      var lane = el('div', 'mcc-tl__lane', null, li);
      var b = el('span', 'mcc-tl__gap', null, lane); b.style.setProperty('left', pctOf(g.start)); b.style.setProperty('width', pctOf(g.dur));
      el('div', 'mcc-tl__detail', c.t('timeline.gapDetail'), li);
    }
    d.steps.forEach(function (st, i) {
      if (ex) gapList.forEach(function (g) { if (g.before === i) gapRow(g); });
      var li = el('li', 'mcc-tl__row', null, list);
      var head = el(ex ? 'button' : 'div', 'mcc-tl__head' + (ex ? ' mcc-tl__toggle' : ''), null, li);
      el('span', 'mcc-tl__n', String(i + 1), head);
      el('span', 'mcc-tl__name', st.label, head);
      el('span', 'mcc-tl__dur', f(st.dur), head);
      var lane = el('div', 'mcc-tl__lane', null, li);
      var b = el('span', 'mcc-tl__bar mcc-' + kindColor(st.kind), null, lane);
      b.style.setProperty('left', pctOf(st.start)); b.style.setProperty('width', pctOf(st.dur));
      if (st.detail) el('div', 'mcc-tl__detail', st.detail, li);
      if (ex) {
        head.type = 'button';
        var chev = svg('svg', { 'class': 'ico mcc-tl__chev', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, head);
        svg('path', { d: 'm9 18 6-6-6-6' }, chev);
        var body = el('div', 'mcc-tl__body', null, li);
        body.id = c.id + '-step' + i;
        head.setAttribute('aria-controls', body.id);
        stepBody(c, body, st, f);
        head.addEventListener('click', function () { toggle(i, false); });
        rows.push({ li: li, head: head, body: body });
      } else if (st.sources && st.sources.length) {
        var btn = el('button', 'mcc-tl__more', c.t('timeline.sourcesShow', { n: st.sources.length }), li);
        btn.type = 'button'; btn.setAttribute('aria-expanded', 'false');
        var box = el('div', 'mcc-tl__src', null, li); box.hidden = true;
        idList(c, box, st.sources, 5);
        btn.addEventListener('click', function () {
          var open = box.hidden; box.hidden = !open;
          btn.setAttribute('aria-expanded', open ? 'true' : 'false');
          btn.textContent = c.t(open ? 'timeline.sourcesHide' : 'timeline.sourcesShow', { n: st.sources.length });
        });
      }
    });
    if (ex) gapList.forEach(function (g) { if (g.before === d.steps.length) gapRow(g); });
    function isOpen(i) { return c.openSet.indexOf(i) >= 0; }
    function apply() {
      var n = c.openSet.length, every = n === d.steps.length;
      wrap.classList.toggle('has-open', n > 0);
      rows.forEach(function (r, i) {
        var on = isOpen(i);
        r.body.hidden = !on; r.li.classList.toggle('is-open', on);
        r.head.setAttribute('aria-expanded', on ? 'true' : 'false');
      });
      segs.forEach(function (sg, i) { sg.classList.toggle('is-on', isOpen(i)); });
      if (allBtn) {
        allBtn.textContent = c.t(every ? 'timeline.collapseAll' : 'timeline.expandAll');
        allBtn.setAttribute('aria-expanded', every ? 'true' : 'false');
        allBtn.setAttribute('aria-controls', rows.map(function (r) { return r.body.id; }).join(' '));
      }
    }
    function toggle(i, fromStrip) {
      if (isOpen(i)) c.openSet = c.openSet.filter(function (k) { return k !== i; });
      else c.openSet = c.openSet.length > 1 ? c.openSet.concat([i]) : [i];   /* one at a time, unless several are already open */
      apply();
      if (fromStrip && isOpen(i) && rows[i]) {
        rows[i].head.focus({ preventScroll: true });
        if (rows[i].li.scrollIntoView) rows[i].li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
    if (ex) apply();
    var foot = el('div', 'mcc-tl__foot', null, wrap);
    var sw = el('span', 'mcc-sw mcc-sw--nodata', null, foot); sw.setAttribute('aria-hidden', 'true');
    el('span', null, c.t('timeline.foot', { gaps: f(gaps), steps: f(accounted), total: f(total) }), foot);
  }
  /* ids as code chips, n at a time, with a "+ N more" button */
  function idList(c, box, ids, n) {
    var shown = 0;
    (function fill(k) {
      var upto = Math.min(ids.length, shown + k);
      for (; shown < upto; shown++) el('code', 'mcc-tl__id', String(ids[shown]), box);
      if (shown < ids.length) {
        var more = el('button', 'mcc-tl__more', c.t('timeline.more', { n: ids.length - shown }), box); more.type = 'button';
        more.addEventListener('click', function () { box.removeChild(more); fill(ids.length); });
      }
    })(n);
  }
  /* one step's detail: facts, sources, raw text (or why it is missing) */
  function stepBody(c, body, st, f) {
    el('p', 'mcc-tl__sub', c.t('timeline.details'), body);
    var dl = el('dl', 'kv mcc-tl__kv', null, body);
    var facts = [[c.t('timeline.started'), f(st.start), true], [c.t('timeline.took'), f(st.dur), true]].concat(st.facts || []);
    facts.forEach(function (p) { el('dt', null, p[0], dl); el('dd', p[2] ? 'num' : null, p[1], dl); });
    if (st.sources && st.sources.length) {
      el('p', 'mcc-tl__sub', (st.sourcesLabel != null ? st.sourcesLabel : c.t('timeline.sources')) + ' · ' + st.sources.length, body);
      idList(c, el('div', 'mcc-tl__src', null, body), st.sources, 8);
    }
    (st.raw || []).forEach(function (r, k) {
      el('p', 'mcc-tl__sub', r.label, body);
      if (r.state === 'pending') { el('p', 'mcc-tl__pending', r.note || c.t('timeline.pending'), body); return; }
      if (r.state === 'expired') { el('span', 'expired expired--block', r.note || c.t('timeline.expired'), body); return; }
      var long = String(r.text).split('\n').length > 8 || String(r.text).length > 640;
      var pt = el('div', 'ptext' + (long ? ' ptext--collapsed' : ''), null, body);
      el('pre', 'ptext__body', r.text, pt);
      if (r.note) el('p', 'mcc-tl__note', r.note, body);   /* a note under stored text, e.g. trimmed at the text cap (DS-22) */
      if (!long) return;               /* short text shows whole, with no toggle */
      var meta = el('div', 'ptext__meta mcc-tl__rawmeta', null, pt);
      var tg = el('button', 'ptext__toggle', c.t('text.expand'), meta); tg.type = 'button'; tg.setAttribute('aria-expanded', 'false');
      tg.addEventListener('click', function () {
        var open = pt.classList.toggle('ptext--collapsed') === false;
        tg.textContent = c.t(open ? 'text.collapse' : 'text.expand'); tg.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    });
  }
  /* step colour from a stable kind key the page passes (never from the label): model c1, search c2, gate c6, profile c3 */
  function kindColor(kind) { return { model: 'c1', search: 'c2', gate: 'c6', profile: 'c3' }[kind] || 'other'; }

  /* ---------- Lanes on one time axis (DS-45) ----------
     Several small plots stacked on one hourly axis, each with its own scale and head, and one hover across them all: a dashed
     crosshair through every lane and one tooltip with every lane's values for that hour. Lane kinds: band (average with the peak
     above it), lines, area (one measure filled to the base) and bars (a value per day, stacked, the whole day wide). */
  var LANE_H = { band: 96, lines: 70, area: 72, bars: 40 };
  function laneFmt(ln) { return formatter(ln.format); }
  function laneKeys(c, ln, head) {
    var keys = el('span', 'mcc-lane__keys', null, head), ser = ln.series || [];
    function key(cls, kind, label) {
      var k = el('span', 'mcc-key' + (kind ? ' mcc-key--' + kind : ''), null, keys);
      el('span', 'mcc-sw ' + cls, null, k).setAttribute('aria-hidden', 'true');
      el('span', null, label, k);
    }
    if (ln.kind === 'band') {
      if (ser[0]) key('mcc-' + (ser[0].color || 'c1'), 'line', ser[0].legend || ser[0].label);
      if (ser[1]) key('mcc-' + (ser[0].color || 'c1'), 'band', ser[1].legend || ser[1].label);
    } else ser.forEach(function (se) { key('mcc-' + (se.color || 'c1'), ln.kind === 'bars' ? null : 'line', se.legend || se.label); });
    return keys;
  }
  /* a path through the points with a value, broken where one is missing */
  function lanePath(pts, x, y, key) {
    var d = '', on = false;
    pts.forEach(function (p, i) {
      var v = p.v[key];
      if (v == null) { on = false; return; }
      d += (on ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1) + ' '; on = true;
    });
    return d;
  }
  function laneRuns(pts, keys) {
    var runs = [], cur = null;
    pts.forEach(function (p, i) {
      var ok = keys.every(function (k) { return p.v[k] != null; });
      if (!ok) { if (cur) runs.push(cur); cur = null; return; }
      if (!cur) cur = []; cur.push(i);
    });
    if (cur) runs.push(cur);
    return runs;
  }
  function laneDays(ln) { var m = {}; (ln.data || []).forEach(function (r) { m[r.d] = r.v || {}; }); return m; }
  function renderLanes(c, W) {
    var s = c.spec, zone = s.zone, rows = s.data || [], lanes = s.lanes || [];
    /* points sit at their instant, not their place in the list (1.8.1): an hour with no row at all is filled in as an empty point,
       so it keeps an hour's width, breaks every line like a null, and the hover and arrow keys still step one hour */
    var HOUR = 3600000, pts = [];
    function point(t, r) { var p = zoned(t, zone); return { t: t, d: p.y + '-' + p.m + '-' + p.d, h: +p.hh, v: (r && r.v) || {}, row: r || null, absent: !r }; }
    rows.map(function (r) { return { t: toMs(r.t), r: r }; }).sort(function (a, b) { return a.t - b.t; }).forEach(function (o) {
      var prev = pts.length ? pts[pts.length - 1].t : null;
      if (prev != null) for (var tt = prev + HOUR; tt < o.t - HOUR / 2; tt += HOUR) pts.push(point(tt, null));
      pts.push(point(o.t, o.r));
    });
    var n = pts.length; if (!n) return;
    var tA = pts[0].t, span = Math.max(HOUR, pts[n - 1].t - tA);
    var x = function (i) { return W * (pts[i].t - tA) / span; }, per = W * HOUR / span;   /* plots run edge to edge, flush with the heads */
    var dayIdx = {}; pts.forEach(function (p, i) { if (dayIdx[p.d] == null) dayIdx[p.d] = [i, i]; dayIdx[p.d][1] = i; });
    var days = Object.keys(dayIdx), opener = lanes.filter(function (ln) { return ln.kind === 'bars' && ln.open; })[0] || null;
    var first = s.firstDay ? dayStart(s.firstDay, zone) : -Infinity, firstI = 0;
    while (firstI < n && pts[firstI].t < first) firstI++;
    var summary = c.t('summary.lanes', { title: s.title || '', from: fmt.day(pts[0].d), to: fmt.day(pts[n - 1].d), zone: fmt.zoneTag(zone),
      lanes: lanes.map(function (ln) { return ln.title; }).join(', ') }) + ' ' + c.t('lanes.keys') + (opener ? ' ' + c.t('lanes.keysOpen') : '');
    var box = el('div', 'mcc-lanes' + (c.phone ? ' mcc-lanes--phone' : ''), null, c.plot);   /* phone: each head on its own lines */
    box.tabIndex = 0; box.setAttribute('role', 'group'); box.setAttribute('aria-label', summary);
    var plots = [], hatchId = c.id + '-lhatch';
    lanes.forEach(function (ln, li) {
      var lane = el('div', 'mcc-lane', null, box), hd = el('div', 'mcc-lane__head', null, lane), lead = el('div', 'mcc-lane__lead', null, hd);
      el('span', 'mcc-lane__title', ln.title, lead);
      laneKeys(c, ln, lead);
      if (ln.note) el('span', 'mcc-lane__note', ln.note, lead);
      if (ln.now) el('span', 'mcc-lane__now', ln.now, hd);
      var h = ln.height || LANE_H[ln.kind] || 70; if (c.phone) h = Math.round(h * 0.8);
      var sv = svg('svg', { 'class': 'mcc-lane__svg', width: W, height: h, viewBox: '0 0 ' + W + ' ' + h, 'aria-hidden': 'true', focusable: 'false' }, lane);
      if (li === 0) {   /* the no-history hatch, defined once and used by every lane */
        var pat = svg('pattern', { id: hatchId, width: 5, height: 5, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, svg('defs', null, sv));
        svg('line', { x1: 0, y1: 0, x2: 0, y2: 5, 'class': 'mcc-hatchline' }, pat);
      }
      if (firstI > 0) svg('rect', { x: 0, y: 0, width: Math.max(0, x(firstI) - per / 2), height: h, fill: 'url(#' + hatchId + ')', 'class': 'mcc-nodata' }, sv);
      plots.push(sv);
      drawLane(c, ln, sv, pts, x, per, W, h, dayIdx);
    });
    /* the shared axis: a tick and label at each day's start; every day up to 8 days, every 2nd to 16, then weekly */
    var ax = svg('svg', { 'class': 'mcc-lane__svg mcc-lanes__axis', width: W, height: 18, viewBox: '0 0 ' + W + ' 18', 'aria-hidden': 'true', focusable: 'false' }, box);
    var nd = days.length, step = nd <= 8 ? 1 : nd <= 16 ? 2 : 7, named = step === 1 && W / nd >= 60, k = 0;
    days.forEach(function (d) {
      var i = dayIdx[d][0]; if (pts[i].h !== 0) return;
      if (k++ % step) return;
      var xx = x(i);
      svg('line', { x1: xx, x2: xx, y1: 0, y2: 4, 'class': 'mcc-lanes__tick' }, ax);
      stext(ax, xx, 15, named ? fmt.dayName(d) : fmt.day(d), 'mcc-axis', xx < 24 ? 'start' : xx > W - 24 ? 'end' : 'middle');
    });
    var cross = el('div', 'mcc-lanes__cross', null, box); cross.hidden = true;
    var tip = el('div', 'mcc-tip mcc-lanes__tip', null, box); tip.setAttribute('role', 'status'); tip.hidden = true;
    var cur = -1;
    function rowsFor(i) {
      var p = pts[i], out = [];
      if (i < firstI) return [{ label: stateWord(c, 'nohist'), value: DASH, note: true }];
      lanes.forEach(function (ln) {
        var f = laneFmt(ln), ser = ln.series || [];
        if (ln.kind === 'bars') {
          var dv = laneDays(ln)[p.d];
          ser.forEach(function (se) { out.push({ cls: 'mcc-' + (se.color || 'c1'), label: se.label, value: !dv ? DASH : valText(c, f, dv[se.key]) }); });
          if (ln.open && dv) out.push({ label: c.t(canHover() ? 'lanes.openClick' : 'lanes.openTap'), note: true });
          return;
        }
        ser.forEach(function (se, si) {
          var v = p.v[se.key], sw = ln.kind === 'band' && si > 0 ? null : 'mcc-' + (se.color || (ln.kind === 'band' ? ser[0].color : null) || 'c1');
          out.push(v == null ? { cls: sw, label: se.label, value: DASH + ' ' + stateWord(c, 'gap') } : { cls: sw, label: se.label, value: f(v) });
        });
        (ln.extra || []).forEach(function (ex) {
          var v = p.v[ex.key], fx = formatter(ex.format || ln.format);
          out.push({ label: ex.label, value: v == null ? DASH : ex.of != null ? c.t('lanes.of', { value: fx(v), max: fx(ex.of) }) : fx(v) });
        });
      });
      return out;
    }
    function show(i) {
      cur = i; c.laneIdx = i;
      if (i < 0) { cross.hidden = true; tip.hidden = true; return; }
      var p = pts[i], xx = x(i), top = plots[0].getBoundingClientRect().top, kz = zoomOf(box);
      var y0 = (top - box.getBoundingClientRect().top) / kz, y1 = (plots[plots.length - 1].getBoundingClientRect().bottom - box.getBoundingClientRect().top) / kz;
      cross.hidden = false;
      cross.style.setProperty('left', xx + 'px'); cross.style.setProperty('top', y0 + 'px'); cross.style.setProperty('height', (y1 - y0) + 'px');
      clear(tip);
      el('div', 'mcc-tip__title', fmt.dayName(p.d) + ' · ' + pad2(p.h) + ':00 · ' + fmt.zoneTag(zone), tip);
      rowsFor(i).forEach(function (r) {
        var row = el('div', 'mcc-tip__row' + (r.note ? ' mcc-tip__row--note' : ''), null, tip);
        if (r.cls) el('span', 'mcc-sw ' + r.cls, null, row).setAttribute('aria-hidden', 'true');
        el('span', 'mcc-tip__k', r.label, row);
        if (r.value != null) el('span', 'mcc-tip__v', r.value, row);
      });
      tip.hidden = false;
      var tw = tip.offsetWidth, tx = xx + 12; if (tx + tw > W) tx = Math.max(0, xx - tw - 12);
      placeTip(tip, tx, y0 + 4, null);
      c.dispatch('mcc:point', { t: p.t, d: p.d, h: p.h, v: p.v });
    }
    function open(i) { if (opener && i >= 0) c.dispatch('mcc:open', { lane: opener.key != null ? opener.key : lanes.indexOf(opener), d: pts[i].d, t: pts[i].t }); }
    function idxAt(ev) {
      var r = box.getBoundingClientRect(), px = (ev.clientX - r.left) / zoomOf(box);
      if (px < -4 || px > W + 4) return -1;
      var t = tA + px / W * span, best = 0, bd = Infinity;   /* the nearest hour by time */
      for (var k = 0; k < n; k++) { var dd = Math.abs(pts[k].t - t); if (dd < bd) { bd = dd; best = k; } }
      return best;
    }
    function onBars(ev) { var ln = ev.target.closest ? ev.target.closest('.mcc-lane') : null; return !!(ln && opener && ln === box.children[lanes.indexOf(opener)]); }
    box.addEventListener('pointermove', function (ev) { if (ev.pointerType === 'mouse') show(idxAt(ev)); });
    box.addEventListener('pointerleave', function (ev) { if (ev.pointerType === 'mouse') show(-1); });
    box.addEventListener('pointerup', function (ev) {
      var i = idxAt(ev); if (i < 0) return;
      if (ev.pointerType === 'mouse') { if (onBars(ev)) open(i); return; }   /* a click on the bars opens that day */
      if (cur === i && onBars(ev)) { open(i); return; }                       /* touch: the first tap shows the hour, a second on the bars opens it */
      show(cur === i ? -1 : i);
    });
    box.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
        ev.preventDefault();
        var d = (ev.key === 'ArrowRight' ? 1 : -1) * (ev.shiftKey ? 24 : 1);
        show(cur < 0 ? n - 1 : Math.max(0, Math.min(n - 1, cur + d)));
      } else if (ev.key === 'Enter' && cur >= 0 && opener) { ev.preventDefault(); open(cur); }
      else if (ev.key === 'Escape' && cur >= 0) { ev.preventDefault(); ev.stopPropagation(); show(-1); }   /* the first Escape clears the hour */
    });
    box.addEventListener('blur', function () { show(-1); });
    c.docTap = function (ev) { if (!c.host.contains(ev.target)) show(-1); };
    document.addEventListener('pointerdown', c.docTap);
    if (c.laneIdx >= 0 && c.laneIdx < n) show(c.laneIdx);
  }
  function drawLane(c, ln, sv, pts, x, per, W, h, dayIdx) {
    var ser = ln.series || [], base = h - 2, top = ln.kind === 'bars' ? 0 : 14, af = axisFmt(ln);
    var max = ln.max || 0;
    if (!ln.max) {
      if (ln.kind === 'bars') { var dv0 = laneDays(ln); Object.keys(dv0).forEach(function (d) { max = Math.max(max, ser.reduce(function (a, se) { return a + (dv0[d][se.key] || 0); }, 0)); }); }
      else pts.forEach(function (p) { ser.forEach(function (se) { if (p.v[se.key] != null) max = Math.max(max, p.v[se.key]); }); });
      if (ln.kind !== 'bars') max = niceTicks(max || 1, 2, false).max;
    }
    max = max || 1;
    var y = linear(0, max, base, top);
    (ln.grid || []).forEach(function (g) {
      var v = typeof g === 'number' ? g : g.value, yy = Math.round(y(v)) + 0.5;
      svg('line', { x1: 0, x2: W, y1: yy, y2: yy, 'class': 'mcc-grid' }, sv);
      stext(sv, 0, yy - 3, typeof g === 'number' || g.label == null ? af(v) : g.label, 'mcc-axis', 'start');
    });
    (ln.refs || []).forEach(function (r) {
      var yy = Math.round(y(r.value)) + 0.5;
      svg('line', { x1: 0, x2: W, y1: yy, y2: yy, 'class': 'mcc-lane__ref' }, sv);
      if (r.label) stext(sv, 0, yy - 3, r.label, 'mcc-lane__reflabel', 'start');
    });
    if (ln.kind !== 'bars') svg('line', { x1: 0, x2: W, y1: base + 0.5, y2: base + 0.5, 'class': 'mcc-base' }, sv);
    if (ln.kind === 'band' && ser.length > 1) {
      var g = svg('g', { 'class': 'mcc-' + (ser[0].color || 'c1') }, sv), ka = ser[0].key, kp = ser[1].key;
      laneRuns(pts, [ka, kp]).forEach(function (r) {
        var up = r.map(function (i, j) { return (j ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(pts[i].v[kp]).toFixed(1); }).join(' ');
        var dn = r.slice().reverse().map(function (i) { return 'L' + x(i).toFixed(1) + ' ' + y(pts[i].v[ka]).toFixed(1); }).join(' ');
        if (r.length > 1) svg('path', { d: up + ' ' + dn + ' Z', 'class': 'mcc-band' }, g);
        svg('path', { d: up, 'class': 'mcc-line mcc-line--peak' }, g);
      });
      svg('path', { d: lanePath(pts, x, y, ka), 'class': 'mcc-line mcc-lane__thin' }, g);
    } else if (ln.kind === 'lines') {
      ser.forEach(function (se) { svg('path', { d: lanePath(pts, x, y, se.key), 'class': 'mcc-line mcc-lane__thin' }, svg('g', { 'class': 'mcc-' + (se.color || 'c1') }, sv)); });
    } else if (ln.kind === 'area' && ser[0]) {
      var se = ser[0], ga = svg('g', { 'class': 'mcc-' + (se.color || 'c1') }, sv);
      laneRuns(pts, [se.key]).forEach(function (r) {
        var line = r.map(function (i, j) { return (j ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(pts[i].v[se.key]).toFixed(1); }).join(' ');
        svg('path', { d: line + ' L' + x(r[r.length - 1]).toFixed(1) + ' ' + base + ' L' + x(r[0]).toFixed(1) + ' ' + base + ' Z', 'class': 'mcc-band' }, ga);
      });
      svg('path', { d: lanePath(pts, x, y, se.key), 'class': 'mcc-line mcc-lane__thin' }, ga);
      var last = null; for (var i = pts.length - 1; i >= 0 && last == null; i--) last = pts[i].v[se.key];
      if (ln.mark && last != null) {   /* the level now, labelled on its own line */
        stext(sv, 0, y(last) - 4, fill(ln.mark, { value: laneFmt(ln)(last), pct: ln.max ? fmt.pct(last / ln.max * 100) : '' }), 'mcc-axis mcc-lane__mark', 'start');
      }
    } else if (ln.kind === 'bars') {
      /* one bar the whole day wide, the series stacked bottom-up, scaled to the biggest day shown */
      var dv = laneDays(ln), gap = per * 24 > 10 ? 2 : 1, kk = base / max;
      Object.keys(dayIdx).forEach(function (d) {
        var v = dv[d]; if (!v) return;
        var a = dayIdx[d][0], b = dayIdx[d][1];
        var x0 = Math.max(0, x(a) - per / 2) + gap / 2, x1 = Math.min(W, x(b) + per / 2) - gap / 2, acc = 0;
        ser.forEach(function (se) {
          var hv = (v[se.key] || 0) * kk; if (!hv) return;
          svg('rect', { x: x0.toFixed(1), y: (base - acc - hv).toFixed(1), width: Math.max(1, x1 - x0).toFixed(1), height: hv.toFixed(1), 'class': 'mcc-seg mcc-lane__bar mcc-' + (se.color || 'c1') }, sv);
          acc += hv;
        });
      });
      svg('line', { x1: 0, x2: W, y1: base + 0.5, y2: base + 0.5, 'class': 'mcc-base' }, sv);
    }
  }
  /* the table: one row a day, newest first */
  function tableLanes(c, wrap) {
    var s = c.spec, zone = s.zone, lanes = s.lanes || [], byDay = {}, order = [];
    (s.data || []).forEach(function (r) { var d = zonedDay(toMs(r.t), zone); if (!byDay[d]) { byDay[d] = []; order.push(d); } byDay[d].push(r.v || {}); });
    var t = el('table', 'dt mcc-dt', null, wrap), hr = el('tr', null, null, el('thead', null, null, t)), cols = [];
    el('caption', 'vh', c.t('lanes.caption', { title: s.title || '' }), t);
    el('th', null, c.t('th.day', { zone: fmt.zoneTag(zone) }), hr).scope = 'col';
    function vals(d, k) { return byDay[d].map(function (v) { return v[k]; }).filter(function (v) { return v != null; }); }
    lanes.forEach(function (ln) {
      var f = laneFmt(ln), ser = ln.series || [];
      if (ln.kind === 'band' && ser.length > 1) {
        cols.push({ h: ser[0].label, v: function (d) { var a = vals(d, ser[0].key); return a.length ? f(a.reduce(function (x, y) { return x + y; }, 0) / a.length) : DASH; } });
        cols.push({ h: ser[1].label, v: function (d) { var a = vals(d, ser[1].key); return a.length ? f(Math.max.apply(null, a)) : DASH; } });
      } else if (ln.kind === 'lines') {
        ser.forEach(function (se) { cols.push({ h: c.t('lanes.thMax', { label: se.label }), v: function (d) { var a = vals(d, se.key); return a.length ? f(Math.max.apply(null, a)) : DASH; } }); });
      } else if (ln.kind === 'area') {
        ser.forEach(function (se) { cols.push({ h: c.t('lanes.thLast', { label: se.label }), v: function (d) { var a = vals(d, se.key); return a.length ? f(a[a.length - 1]) : DASH; } }); });
      } else if (ln.kind === 'bars') {
        var dv = laneDays(ln);
        cols.push({ h: ln.title, bars: true, v: function (d) {
          var v = dv[d]; if (!v) return DASH;
          if (ser.every(function (se) { return v[se.key] == null; })) return DASH;
          return totalText(c, f, v, ser) + ' · ' + ser.map(function (se) { return v[se.key] == null ? se.label + ' ' + notRead(c) : f(v[se.key]) + ' ' + se.label; }).join(', ');
        }, open: ln.open ? ln : null });
      }
    });
    cols.forEach(function (col) { el('th', 'num', col.h, hr).scope = 'col'; });
    var tb = el('tbody', null, null, t);
    order.slice().reverse().forEach(function (d) {
      var tr = el('tr', null, null, tb);
      el('td', null, fmt.dayName(d), tr);
      cols.forEach(function (col) {
        var td = el('td', 'num', null, tr), txt = col.v(d);
        if (col.open && txt !== DASH) {
          var b = el('button', 'mcc-dt__open', txt, td); b.type = 'button';
          b.addEventListener('click', function () { c.dispatch('mcc:open', { lane: col.open.key != null ? col.open.key : lanes.indexOf(col.open), d: d }); });
        } else td.textContent = txt;
      });
    });
  }

  /* ---------- Day strip (DS-45): one bar a day, coloured by its share ----------
     Every check answered (100%) is up; under 100% warn; under 95% down (spec.warnBelow, spec.downBelow). */
  function shareFmt(v) { return fmt.isMissing(v) ? DASH : v >= 100 ? '100%' : stripZero((Math.floor(v * 10) / 10).toFixed(1)) + '%'; }   /* never rounds a missed check up to 100% */
  function dayState(s, v) {
    if (v == null) return 'none';
    return v < (s.downBelow != null ? s.downBelow : 95) ? 'down' : v < (s.warnBelow != null ? s.warnBelow : 100) ? 'warn' : 'up';
  }
  function renderDaystrip(c, W) {
    var s = c.spec, rows = s.data || [], n = rows.length; if (!n) return;
    var f = s.format ? formatter(s.format) : shareFmt, H = s.height || (c.phone ? 22 : 26), seen = {}, cnt = { up: 0, warn: 0, down: 0, none: 0 };
    var gap = W / n > 8 ? 2 : 1, bw = W / n - gap;
    rows.forEach(function (r) { var st = dayState(s, r.v); cnt[st]++; seen[st] = true; });
    var sv = c.svgRoot(W, H + 18, c.t('summary.daystrip', { title: s.title || '', from: fmt.day(rows[0].d), to: fmt.day(rows[n - 1].d), n: n, up: cnt.up, warn: cnt.warn, down: cnt.down }));
    rows.forEach(function (r, i) {
      var st = dayState(s, r.v), xx = i * (bw + gap) + gap / 2;
      svg('rect', { x: xx.toFixed(1), y: st === 'none' ? 0.5 : 0, width: bw.toFixed(1), height: st === 'none' ? H - 1 : H, rx: 1.5, 'class': 'mcc-day mcc-day--' + st }, sv);
      c.points.push({ key: i, x: xx + bw / 2, y: H / 2, tipY: H + 4, tipUp: -4, noCross: true, title: fmt.dayName(r.d),
        rows: [r.v == null ? { label: s.valueLabel != null ? s.valueLabel : c.t('daystrip.value'), value: DASH + ' ' + stateWord(c, r.state || 'missing'), note: true }
          : { cls: 'mcc-day-sw--' + st, label: s.valueLabel != null ? s.valueLabel : c.t('daystrip.value'), value: f(r.v) }]
          .concat((r.rows || []).map(function (x) { return { label: x.label, value: x.value }; })), datum: r });
    });
    rows.forEach(function (r, i) {   /* weekly labels, the first and the last day, never crowding the last */
      if (i !== n - 1 && (i % 7 || n - 1 - i < 4)) return;
      var xx = i === 0 ? 0 : i === n - 1 ? W : i * (bw + gap) + gap / 2 + bw / 2;
      stext(sv, xx, H + 14, fmt.day(r.d), 'mcc-axis', i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle');
    });
    c.crossY = null;
    c.hit = function (px) { var i = Math.max(0, Math.min(n - 1, Math.floor(px / (bw + gap)))); c.focus = i; return c.points[i]; };
    c.legendItems(['up', 'warn', 'down', 'none'].filter(function (k) { return seen[k]; }).map(function (k) { return { cls: 'mcc-day-sw--' + k, label: c.t('daystrip.' + k) }; }));
  }
  function tableDaystrip(c, wrap) {
    var s = c.spec, f = s.format ? formatter(s.format) : shareFmt, rows = s.data || [];
    var extra = []; rows.forEach(function (r) { (r.rows || []).forEach(function (x) { if (extra.indexOf(x.label) < 0) extra.push(x.label); }); });
    var t = el('table', 'dt mcc-dt', null, wrap), hr = el('tr', null, null, el('thead', null, null, t));
    [c.t('th.day', { zone: fmt.zoneTag(s.zone) }), s.valueLabel != null ? s.valueLabel : c.t('daystrip.value'), c.t('daystrip.th')].concat(extra).forEach(function (h, i) { el('th', i === 0 || i === 2 ? null : 'num', h, hr).scope = 'col'; });
    var tb = el('tbody', null, null, t);
    rows.slice().reverse().forEach(function (r) {
      var tr = el('tr', null, null, tb), st = dayState(s, r.v);
      el('td', null, fmt.dayName(r.d), tr);
      el('td', 'num' + (r.v == null ? ' mcc-dt__state' : ''), r.v == null ? DASH : f(r.v), tr);
      el('td', null, r.v == null ? stateWord(c, r.state || 'missing') : c.t('daystrip.' + st), tr);
      extra.forEach(function (k) { var m = (r.rows || []).filter(function (x) { return x.label === k; })[0]; el('td', 'num', m ? m.value : DASH, tr); });
    });
  }

  /* ---------- Registry ---------- */
  var RENDER = { bars: renderColumns, stacked: renderColumns, line: renderLine, band: renderBand, heatmap: renderHeat,
    funnel: renderFunnel, strip: renderStrip, meter: renderMeter, timeline: renderTimeline, lanes: renderLanes, daystrip: renderDaystrip };
  var TABLE = { bars: tableColumns, stacked: tableColumns, line: tableLine, band: tableBand, heatmap: tableHeat, funnel: tableFunnel, strip: tableStrip,
    lanes: tableLanes, daystrip: tableDaystrip };

  /* ---------- Small pieces used around charts ---------- */
  function chip(state, text) {
    var c = el('span', 'mcc-chip mcc-chip--' + state);
    var dot = el('span', 'mcc-chip__dot', null, c); dot.setAttribute('aria-hidden', 'true');
    el('span', null, text != null ? text : L('chip.' + state), c);
    return c;
  }
  /* the time-zone tag: the configured tzLabel, or 'UTC' for tz('UTC') */
  function tz(zone) { return el('span', 'mcc-tz', fmt.zoneTag(zone)); }

  root.MCCharts = {
    mount: function (host, spec) {
      var ch = new Chart(host, spec);
      return { el: host, update: function (d) { ch.update(d); }, destroy: function () { ch.destroy(); }, setTable: function (on) { if (ch.toggle) ch.setTable(on); },
        /* timeline with expandable: open step i alone (-1 closes all) (DS-20); open or close every step (DS-43) */
        openStep: function (i) { ch.openSet = i >= 0 ? [i] : []; ch.dirty = true; ch.render(); },
        openAll: function (on) { var n = ch.spec.data && ch.spec.data.steps ? ch.spec.data.steps.length : 0, a = [];
          if (on) for (var k = 0; k < n; k++) a.push(k); ch.openSet = a; ch.dirty = true; ch.render(); } };
    },
    fmt: fmt,
    chip: chip,
    tz: tz,
    states: STATE_KEY,                                   /* state -> its label key */
    stateWord: function (state) { return stateWord(null, state); },
    configure: configure,
    version: '1.8.3'
  };
})(window);
