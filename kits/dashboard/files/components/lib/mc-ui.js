/* MCUI 1.6.0, the behaviour for the app controls of the Ashay Kubal Design System (components/lib/mc-ui.js).
   One vanilla file, no dependencies. It writes no HTML strings and runs no generated code: it wires markup that is
   already on the page with addEventListener, and changes only attributes, classes and textContent.
   The file holds no wording: every visible or spoken string is a label the page passes (the AppShell README lists the keys).
   API: MCUI.configure({ labels, timeZone })   once per page; a missing label renders nothing and warns once
        MCUI.tabs(el)        a tab list and its panels (sub-tabs, the modal's tabs)
        MCUI.disclosure(btn) a button that shows and hides what its aria-controls names (More sheet,
                             attention list, plain-text expand)
        MCUI.dialog(el)      a modal or sheet: open(opener), close(), Escape, focus kept inside
        MCUI.dateRange(el, { maxDays, today })   presets plus custom from / to
        MCUI.railToggle(btn, { key })   the collapsible rail's toggle (state in localStorage "mc.rail", and "mc.rail.mid"
                             from 721 to 1,100 px, where it starts collapsed)
        MCUI.chipsOther(box) the text box under a chip set that opens when "other" is picked ([data-other-for])
        MCUI.split(el, { key, min, minDetail, width })   list | handle | detail panes: drag, keys, reset, open(opener), close()
        MCUI.checklist(btn, { values })   a filter button and the checklist it opens (.fbtn, .fpop, .check): popover or sheet,
                             search, Clear, Apply; open(), close(), values([…]) (DS-34)
        MCUI.ptiles(el)      part tiles (.ptiles > .pgroups … .ptile): each tile's reason line stays inside the window (DS-44)
        MCUI.init(root)      wires every [data-mcui] and [data-other-for] element under root
   Each returns an object with destroy(). Events (bubbling): mcui:tab, mcui:toggle, mcui:open, mcui:close, mcui:range, mcui:rail, mcui:other, mcui:split, mcui:apply. */
(function (root) {
  'use strict';
  var doc = root.document;

  function on(el, type, fn, list) { el.addEventListener(type, fn); list.push(function () { el.removeEventListener(type, fn); }); }
  function fire(el, name, detail) { try { el.dispatchEvent(new CustomEvent(name, { detail: detail, bubbles: true })); } catch (e) { /* old browsers */ } }
  function byId(id) { return id ? doc.getElementById(id) : null; }
  function done(list) { return { destroy: function () { while (list.length) list.pop()(); } }; }
  /* screen pixels per CSS pixel for an element: 1, or the CSS zoom of the wide step (DS-37) */
  function zoomOf(el) { var w = el && el.offsetWidth; return w ? el.getBoundingClientRect().width / w : 1; }

  /* ---------- Settings: labels and time zone (DS-21) ---------- */
  var CONF = { labels: {}, timeZone: 'UTC' }, warned = {};
  function L(key, vars) {
    var v = vars && vars.n === 1 && CONF.labels[key + '.one'] != null ? CONF.labels[key + '.one'] : CONF.labels[key];
    if (v == null) {
      if (!warned[key]) { warned[key] = true; if (root.console && console.warn) console.warn('MCUI: label "' + key + '"'); }
      return '';
    }
    return vars ? String(v).replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; }) : String(v);
  }
  function configure(o) {
    o = o || {};
    if (o.labels) for (var k in o.labels) CONF.labels[k] = o.labels[k];
    if (o.timeZone) CONF.timeZone = o.timeZone;
    return { labels: CONF.labels, timeZone: CONF.timeZone };
  }

  /* ---------- Tabs: [role=tablist] > [role=tab][aria-controls], panels [role=tabpanel] ---------- */
  function tabs(list) {
    var off = [], items = Array.prototype.slice.call(list.querySelectorAll('[role="tab"]'));
    function select(tab, focus) {
      items.forEach(function (t) {
        var on_ = t === tab, panel = byId(t.getAttribute('aria-controls'));
        t.setAttribute('aria-selected', on_ ? 'true' : 'false');
        t.tabIndex = on_ ? 0 : -1;
        if (panel) panel.hidden = !on_;
      });
      if (focus) tab.focus();
      fire(list, 'mcui:tab', { id: tab.id, index: items.indexOf(tab) });
    }
    items.forEach(function (t) {
      on(t, 'click', function () { select(t, false); }, off);
      on(t, 'keydown', function (ev) {
        var i = items.indexOf(t), n = items.length, j = null;
        if (ev.key === 'ArrowRight') j = (i + 1) % n;
        else if (ev.key === 'ArrowLeft') j = (i - 1 + n) % n;
        else if (ev.key === 'Home') j = 0;
        else if (ev.key === 'End') j = n - 1;
        if (j != null) { ev.preventDefault(); select(items[j], true); }
      }, off);
    });
    var cur = items.filter(function (t) { return t.getAttribute('aria-selected') === 'true'; })[0] || items[0];
    if (cur) select(cur, false);
    var api = done(off); api.select = function (i) { if (items[i]) select(items[i], false); }; return api;
  }

  /* ---------- Disclosure: button[aria-expanded][aria-controls] ---------- */
  function disclosure(btn, opts) {
    opts = opts || {};
    var off = [], target = byId(btn.getAttribute('aria-controls'));
    var cls = opts.toggleClass || btn.getAttribute('data-mcui-class');  /* toggle a class instead of hidden */
    var labels = (btn.getAttribute('data-mcui-labels') || '').split('|');   /* "Expand|Collapse" */
    var labelEl = btn.querySelector('[data-mcui-label]') || btn;
    function set(open) {
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (target) { if (cls) target.classList.toggle(cls, !open); else target.hidden = !open; }
      if (labels.length === 2) labelEl.textContent = open ? labels[1] : labels[0];
      fire(btn, 'mcui:toggle', { open: open });
    }
    on(btn, 'click', function () { set(btn.getAttribute('aria-expanded') !== 'true'); }, off);
    if (opts.closeOnOutside || btn.hasAttribute('data-mcui-outside')) {
      on(doc, 'pointerdown', function (ev) {
        if (btn.getAttribute('aria-expanded') === 'true' && !btn.contains(ev.target) && !(target && target.contains(ev.target))) set(false);
      }, off);
      on(doc, 'keydown', function (ev) { if (ev.key === 'Escape' && btn.getAttribute('aria-expanded') === 'true') { set(false); btn.focus(); } }, off);
    }
    set(btn.getAttribute('aria-expanded') === 'true');
    var api = done(off); api.set = set; return api;
  }

  /* ---------- Dialog: a .scrim holding a [role=dialog] ---------- */
  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  function dialog(scrim) {
    var off = [], box = scrim.querySelector('[role="dialog"]') || scrim, opener = null;
    function visible() { return Array.prototype.filter.call(box.querySelectorAll(FOCUSABLE), function (e) { return e.offsetParent !== null || e === doc.activeElement; }); }
    function open(from) {
      opener = from || doc.activeElement;
      scrim.hidden = false;
      doc.documentElement.classList.add('is-locked');
      var first = box.querySelector('[autofocus]') || visible()[0] || box;
      if (first === box) box.tabIndex = -1;
      first.focus();
      fire(scrim, 'mcui:open', {});
    }
    function close() {
      if (scrim.hidden) return;
      scrim.hidden = true;
      doc.documentElement.classList.remove('is-locked');
      if (opener && opener.focus) opener.focus();
      fire(scrim, 'mcui:close', {});
    }
    on(scrim, 'keydown', function (ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); close(); return; }
      if (ev.key !== 'Tab') return;
      var f = visible(); if (!f.length) return;
      var a = f[0], z = f[f.length - 1];
      if (ev.shiftKey && doc.activeElement === a) { ev.preventDefault(); z.focus(); }
      else if (!ev.shiftKey && doc.activeElement === z) { ev.preventDefault(); a.focus(); }
    }, off);
    on(scrim, 'click', function (ev) { if (ev.target === scrim) close(); }, off);
    Array.prototype.forEach.call(box.querySelectorAll('[data-mcui-close]'), function (b) { on(b, 'click', close, off); });
    if (scrim.id) Array.prototype.forEach.call(doc.querySelectorAll('[data-mcui-open="' + scrim.id + '"]'), function (b) {
      on(b, 'click', function () { open(b); }, off);
    });
    var api = done(off); api.open = open; api.close = close; return api;
  }

  /* ---------- Date range: presets (data-days) and custom from / to, in the configured zone's days ---------- */
  function zoneToday() {
    try {
      var p = {}; new Intl.DateTimeFormat('en-US', { timeZone: CONF.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
        .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
      return p.year + '-' + p.month + '-' + p.day;
    } catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function dayNum(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 : null; }
  function dayStr(n) { return new Date(n * 86400000).toISOString().slice(0, 10); }
  function dateRange(el, opts) {
    opts = opts || {};
    var off = [], maxDays = opts.maxDays || +el.getAttribute('data-max-days') || 400;
    var today = opts.today || el.getAttribute('data-today') || zoneToday();
    var presets = Array.prototype.slice.call(el.querySelectorAll('[data-days]'));
    var customBtn = el.querySelector('[data-custom]'), custom = el.querySelector('.drange__custom');
    var from = el.querySelector('[data-from]'), to = el.querySelector('[data-to]');
    var msg = el.querySelector('.drange__msg'), sum = el.querySelector('.drange__sum');
    if (to) to.max = today; if (from) from.max = today;
    function press(b) { presets.concat(customBtn ? [customBtn] : []).forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }); }
    function report(a, b) {
      var n = dayNum(b) - dayNum(a) + 1;
      if (sum) sum.textContent = L('range.summary', { from: a.slice(5), to: b.slice(5), n: n });
      fire(el, 'mcui:range', { from: a, to: b, days: n });
    }
    function setMsg(text, err) { if (!msg) return; msg.textContent = text || ''; msg.classList.toggle('drange__msg--error', !!err); }
    function check() {
      var a = dayNum(from.value), b = dayNum(to.value), t = dayNum(today);
      if (a == null || b == null) { setMsg(L('range.pickBoth'), true); return; }
      if (b > t) { setMsg(L('range.afterToday', { today: today.slice(5) }), true); return; }
      if (a > b) { setMsg(L('range.order'), true); return; }
      if (b - a + 1 > maxDays) { setMsg(L('range.tooLong', { max: maxDays, n: b - a + 1 }), true); return; }
      setMsg(L('range.zoneNote'), false);
      report(from.value, to.value);
    }
    presets.forEach(function (b) {
      on(b, 'click', function () {
        var n = +b.getAttribute('data-days'), t = dayNum(today);
        press(b); if (custom) custom.hidden = true; setMsg('', false);
        if (from) from.value = dayStr(t - n + 1); if (to) to.value = today;
        report(dayStr(t - n + 1), today);
      }, off);
    });
    if (customBtn) on(customBtn, 'click', function () { press(customBtn); if (custom) custom.hidden = false; if (from) from.focus(); check(); }, off);
    if (from) on(from, 'change', check, off);
    if (to) on(to, 'change', check, off);
    var start = presets.filter(function (b) { return b.getAttribute('aria-pressed') === 'true'; })[0];
    if (start) start.click();
    return done(off);
  }

  /* ---------- Collapsible rail (DS-14): a toggle in the rail head; the state is remembered per browser ----------
     <button class="iconbtn rail__toggle" data-mcui="railtoggle" aria-controls="<rail id>" aria-expanded="true">
     toggles .is-rail-collapsed on the closest .app. Key: localStorage "mc.rail" ("collapsed" | "open"); a page may
     also pass ?rail=collapsed|open in its address (the design canvas boards do). */
  function store(key, val) {
    try { if (val === undefined) return root.localStorage.getItem(key); root.localStorage.setItem(key, val); } catch (e) { /* storage off */ }
    return null;
  }
  /* The rail has two remembered states: one for laptops (above 1,100 px; key "mc.rail", default from the markup) and one
     for the narrow end of the normal step, 721 to 1,100 px (key "mc.rail.mid", default collapsed, DS-37), where an open
     rail would squeeze the content. Crossing 1,100 px applies that range's state. ?rail= wins for the load. */
  var MID_Q = '(min-width: 721px) and (max-width: 1100px)';
  function railToggle(btn, opts) {
    opts = opts || {};
    var off = [], key = opts.key || btn.getAttribute('data-mcui-key') || 'mc.rail';
    var app = btn.closest ? btn.closest('.app') : null;
    if (!app) return done(off);
    var mq = root.matchMedia ? root.matchMedia(MID_Q) : null, markup = app.classList.contains('is-rail-collapsed');
    function mid() { return !!(mq && mq.matches); }
    function keyNow() { return mid() ? key + '.mid' : key; }
    function set(collapsed, save) {
      app.classList.toggle('is-rail-collapsed', collapsed);
      var label = L(collapsed ? 'rail.expand' : 'rail.collapse');
      btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      btn.setAttribute('aria-label', label); btn.setAttribute('title', label);
      if (save) store(keyNow(), collapsed ? 'collapsed' : 'open');
      fire(btn, 'mcui:rail', { collapsed: collapsed });
    }
    function want() { var saved = store(keyNow()); return saved ? saved === 'collapsed' : (mid() ? true : markup); }
    var q = /[?&]rail=(collapsed|open)/.exec(root.location ? root.location.search : '');
    set(q ? q[1] === 'collapsed' : want(), false);
    on(btn, 'click', function () { set(!app.classList.contains('is-rail-collapsed'), true); }, off);
    if (mq && mq.addEventListener) { var flip = function () { set(want(), false); }; mq.addEventListener('change', flip); off.push(function () { mq.removeEventListener('change', flip); }); }
    var api = done(off); api.set = function (c) { set(!!c, true); }; return api;
  }

  /* ---------- "Other" reason: .chips__other[data-other-for="<radio name>"] holding a [data-other-text] field ----------
     Picking the radio whose value is "other" (or opts.value) shows the box and focuses the field; picking another
     reason hides it. Fires mcui:other on the box with { open, empty } on every change and keystroke, so the page can
     keep Save disabled while "other" is picked and the box is empty (api.ready() answers the same). */
  function chipsOther(box, opts) {
    opts = opts || {};
    var off = [], name = box.getAttribute('data-other-for'), want = opts.value || 'other';
    var scope = opts.scope || box.parentNode;   /* the radios live beside the box (the chip set and the box share a parent) */
    var radios = Array.prototype.filter.call(scope.querySelectorAll('input[type="radio"]'), function (r) { return r.name === name; });
    var field = box.querySelector('[data-other-text]');
    function picked() { var r = radios.filter(function (x) { return x.checked; })[0]; return r ? r.value : null; }
    function state() { var open = picked() === want; return { open: open, empty: open && !(field && field.value.trim()) }; }
    function sync(focus) {
      var st = state();
      box.hidden = !st.open;
      if (st.open && focus && field) field.focus();
      fire(box, 'mcui:other', st);
    }
    radios.forEach(function (r) { on(r, 'change', function () { if (r.checked) sync(r.value === want); }, off); });
    if (field) on(field, 'input', function () { sync(false); }, off);
    sync(false);
    var api = done(off); api.ready = function () { var st = state(); return !!picked() && !st.empty; }; return api;
  }

  /* ---------- Split panes (DS-15): .split > .split__list, .split__handle[role=separator] > .split__grip, .split__detail ----------
     Drag the handle, or Left / Right (24 px; Shift 96 px), Home / End for the limits; double-click resets.
     The list keeps at least `min` px (340) and the detail at least `minDetail` px (440); the width is remembered per browser
     (localStorage `key`, default "mc.split.list"; ?split=<px> wins for that load). open(opener) shows the detail pane
     (on a phone, 720 px and below or .split--phone, as a full-screen sheet with the page locked); close(), the
     [data-mcui-close] button inside it, or Escape from the list or the detail removes it and puts focus back on the
     opener. Fires mcui:split with { open, width }. */
  function split(el, opts) {
    opts = opts || {};
    var off = [], handle = el.querySelector('.split__handle'), list = el.querySelector('.split__list'), detail = el.querySelector('.split__detail');
    var num = function (a, d) { var v = +el.getAttribute(a); return v > 0 ? v : d; };
    var MIN = opts.min || num('data-min', 340), MIN_D = opts.minDetail || num('data-min-detail', 440), DEF = opts.width || num('data-width', 400);
    var key = opts.key || el.getAttribute('data-mcui-key') || 'mc.split.list', w = DEF, opener = null, drag = null;
    var html = doc.documentElement;
    function phone() { return el.classList.contains('split--phone') || !!(root.matchMedia && root.matchMedia('(max-width: 720px)').matches); }
    function limits() { var full = el.offsetWidth || el.getBoundingClientRect().width; return { min: MIN, max: Math.max(MIN, Math.round(full - MIN_D)) }; }
    function setW(px, save) {
      var b = limits(); w = Math.round(Math.min(b.max, Math.max(b.min, px)));
      el.style.setProperty('--split-list-w', w + 'px');
      if (handle) {
        handle.setAttribute('aria-valuemin', String(b.min)); handle.setAttribute('aria-valuemax', String(b.max));
        handle.setAttribute('aria-valuenow', String(w)); handle.setAttribute('aria-valuetext', L('split.value', { n: w }));
      }
      if (save) { store(key, String(w)); fire(el, 'mcui:split', { open: !el.classList.contains('is-closed'), width: w }); }
    }
    function open(from) {
      opener = from || opener;
      el.classList.remove('is-closed');
      if (detail && phone()) { detail.classList.add('is-open'); if (!el.classList.contains('split--phone')) html.classList.add('is-locked'); }
      fire(el, 'mcui:split', { open: true, width: w });
    }
    function close() {
      if (el.classList.contains('is-closed') && !(detail && detail.classList.contains('is-open'))) return;
      el.classList.add('is-closed');
      if (detail) detail.classList.remove('is-open');
      html.classList.remove('is-locked');
      if (opener && opener.focus) opener.focus();
      fire(el, 'mcui:split', { open: false, width: w });
    }
    var q = /[?&]split=(\d+)/.exec(root.location ? root.location.search : '');
    setW(q ? +q[1] : (+store(key) || DEF), false);
    if (handle) {
      on(handle, 'pointerdown', function (ev) {
        if (ev.button !== 0) return;
        ev.preventDefault();
        drag = { x: ev.clientX, w: list ? list.offsetWidth : w, k: zoomOf(el) };
        if (handle.setPointerCapture) handle.setPointerCapture(ev.pointerId);
        handle.classList.add('is-dragging'); el.classList.add('is-resizing');
      }, off);
      on(handle, 'pointermove', function (ev) { if (drag) setW(drag.w + (ev.clientX - drag.x) / drag.k, false); }, off);
      var end = function () { if (!drag) return; drag = null; handle.classList.remove('is-dragging'); el.classList.remove('is-resizing'); setW(w, true); };
      on(handle, 'pointerup', end, off); on(handle, 'pointercancel', end, off);
      on(handle, 'dblclick', function () { setW(DEF, true); }, off);
      on(handle, 'keydown', function (ev) {
        var step = ev.shiftKey ? 96 : 24, b = limits(), to = null;
        if (ev.key === 'ArrowLeft') to = w - step;
        else if (ev.key === 'ArrowRight') to = w + step;
        else if (ev.key === 'Home') to = b.min;
        else if (ev.key === 'End') to = b.max;
        if (to === null) return;
        ev.preventDefault(); setW(to, true);
      }, off);
    }
    on(el, 'keydown', function (ev) { if (ev.key === 'Escape' && !ev.defaultPrevented) close(); }, off);
    on(el, 'click', function (ev) {
      var x = ev.target.closest ? ev.target.closest('[data-mcui-close]') : null;
      if (x && detail && detail.contains(x)) close();
    }, off);
    if (root.ResizeObserver) { var ro = new root.ResizeObserver(function () { setW(w, false); }); ro.observe(el); off.push(function () { ro.disconnect(); }); }
    var api = done(off); api.open = open; api.close = close; api.width = function (px) { if (px != null) setW(px, true); return w; }; return api;
  }

  /* ---------- Filter button and checklist (DS-34) ----------
     The page writes the markup and every word: a button.fbtn with aria-controls naming a .fpop[role=dialog][hidden] in the
     same card (title, hint, an input.fpop__search, ul.fpop__list of label.check rows with checkbox values, p.fpop__empty,
     and the foot's [data-mcui-clear] and [data-mcui-apply] buttons), plus an optional .fpop-scrim[data-for=<pop id>] for
     the phone sheet. MCUI opens it below the button, or above when the room below is short and there is more above (the
     list scrolls inside the side with more room), re-places it on resize, keeps Tab inside, and closes it without
     applying on Escape, a click outside or the button again, with focus back on the button. The search shows when the
     list has more than 8 rows. Apply reads "filter.apply" / "filter.applyN" ({n}); the button's hidden text reads
     "filter.selected" ({n}). Fires mcui:apply { values } on the button. */
  var PHONE_Q = '(max-width: 720px)';
  function checklist(btn, opts) {
    opts = opts || {};
    var off = [], pop = byId(btn.getAttribute('aria-controls'));
    if (!pop) return done(off);
    var host = pop.parentNode, html = doc.documentElement, mq = root.matchMedia ? root.matchMedia(PHONE_Q) : null;
    var scrim = pop.id ? doc.querySelector('.fpop-scrim[data-for="' + pop.id + '"]') : null;
    var list = pop.querySelector('.fpop__list'), search = pop.querySelector('.fpop__search'), empty = pop.querySelector('.fpop__empty');
    var apply = pop.querySelector('[data-mcui-apply]'), clear = pop.querySelector('[data-mcui-clear]');
    var applied = (opts.values || []).slice(), isOpen = false;
    host.classList.add('fpop-host');
    btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false');
    function phone() { return !!(mq && mq.matches); }
    function boxes() { return list ? Array.prototype.slice.call(list.querySelectorAll('input[type="checkbox"]')) : []; }
    function ticked() { return boxes().filter(function (c) { return c.checked; }).map(function (c) { return c.value; }); }
    function sync() { if (!apply) return; var n = ticked().length; apply.textContent = n ? L('filter.applyN', { n: n }) : L('filter.apply'); }
    function mark() {
      var n = applied.length, num = btn.querySelector('.fbtn__n'), vh = btn.querySelector('.vh');
      btn.classList.toggle('is-on', n > 0);
      if (num) num.textContent = n ? String(n) : '';
      if (vh) vh.textContent = n ? L('filter.selected', { n: n }) : '';
    }
    function filterRows() {
      if (!search || !list) return;
      var q = search.value.trim().toLowerCase(), shown = 0;
      Array.prototype.forEach.call(list.children, function (li) {
        var on = !q || (li.textContent || '').toLowerCase().indexOf(q) >= 0; li.hidden = !on; if (on) shown++;
      });
      if (empty) empty.hidden = shown > 0;
    }
    function place() {
      if (!isOpen || phone()) { pop.style.removeProperty('top'); pop.style.removeProperty('right'); if (list) list.style.removeProperty('max-height'); return; }
      if (list) list.style.removeProperty('max-height');
      /* measured in screen pixels, placed in the host's CSS pixels: k divides out the wide step's zoom */
      var k = zoomOf(host), gap = 6 * k, edge = 12, vh = root.innerHeight, b = btn.getBoundingClientRect(), c = host.getBoundingClientRect();
      var below = vh - b.bottom - gap - edge, above = b.top - gap - edge, h = pop.offsetHeight * k;
      var up = h > below && above > below, room = up ? above : below;
      if (h > room && list) { list.style.maxHeight = Math.max(120, list.offsetHeight - (h - room) / k) + 'px'; h = pop.offsetHeight * k; }
      pop.classList.toggle('fpop--up', up);
      pop.style.top = Math.round((up ? b.top - c.top - gap - h : b.bottom - c.top + gap) / k) + 'px';
      pop.style.right = Math.max(0, Math.round((c.right - b.right) / k)) + 'px';
    }
    function focusables() {
      return Array.prototype.filter.call(pop.querySelectorAll(FOCUSABLE), function (e) { return !e.closest('[hidden]') && e.offsetParent !== null; });
    }
    function open() {
      if (isOpen) return;
      boxes().forEach(function (c) { c.checked = applied.indexOf(c.value) >= 0; });
      if (search) { search.value = ''; search.hidden = !list || list.children.length <= 8; }
      if (list) Array.prototype.forEach.call(list.children, function (li) { li.hidden = false; });
      if (empty) empty.hidden = true;
      sync();
      isOpen = true; pop.hidden = false; btn.setAttribute('aria-expanded', 'true');
      if (phone()) { if (scrim) scrim.hidden = false; html.classList.add('is-locked'); }
      place();
      var first = (!phone() && search && !search.hidden) ? search : (boxes()[0] || apply);
      if (first) first.focus();
      fire(btn, 'mcui:open', {});
    }
    function close(back) {
      if (!isOpen) return;
      isOpen = false; pop.hidden = true; btn.setAttribute('aria-expanded', 'false');
      if (scrim) scrim.hidden = true;
      html.classList.remove('is-locked');
      if (back !== false) btn.focus();
      fire(btn, 'mcui:close', {});
    }
    pop.hidden = true; if (scrim) scrim.hidden = true; mark();
    on(btn, 'click', function () { if (isOpen) close(); else open(); }, off);
    if (list) on(list, 'change', sync, off);
    if (search) on(search, 'input', filterRows, off);
    if (clear) on(clear, 'click', function () { boxes().forEach(function (c) { c.checked = false; }); sync(); }, off);
    if (apply) on(apply, 'click', function () { applied = ticked(); mark(); close(); fire(btn, 'mcui:apply', { values: applied.slice() }); }, off);
    if (scrim) on(scrim, 'click', function () { close(); }, off);
    on(pop, 'keydown', function (ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); return; }
      if (ev.key !== 'Tab') return;
      var f = focusables(); if (!f.length) return;
      if (ev.shiftKey && doc.activeElement === f[0]) { ev.preventDefault(); f[f.length - 1].focus(); }
      else if (!ev.shiftKey && doc.activeElement === f[f.length - 1]) { ev.preventDefault(); f[0].focus(); }
    }, off);
    on(doc, 'mousedown', function (ev) {
      if (!isOpen || pop.contains(ev.target) || btn.contains(ev.target) || (scrim && scrim.contains(ev.target))) return;
      close(false);   /* focus goes back to the button unless the click lands on something that takes focus itself */
      setTimeout(function () { var a = doc.activeElement; if (!a || a === doc.body || a === doc.documentElement) btn.focus(); }, 0);
    }, off);
    on(root, 'resize', place, off);
    if (mq && mq.addEventListener) { var flip = function () { close(false); }; mq.addEventListener('change', flip); off.push(function () { mq.removeEventListener('change', flip); }); }
    var api = done(off);
    api.open = open; api.close = close;
    api.values = function (v) { if (v) { applied = v.slice(); mark(); } return applied.slice(); };
    return api;
  }

  /* ---------- Part tiles (DS-44): each tile's one-line reason stays inside the window ----------
     <div class="ptiles" data-mcui="ptiles"> … <button class="ptile ptile--warn" aria-describedby="t1"> … <span class="ptile__tip"
     id="t1" role="tooltip">…</span></button> … </div>
     The reason shows under its tile on hover (after a short pause) or keyboard focus, which the CSS does. Before it shows, this
     measures it: no room below puts it above the tile (.ptile--tipup); past the right or left edge holds it to the tile's other
     edge (.ptile--tipend, .ptile--tipstart). Delegated from the box, so tiles drawn again need no new wiring. */
  function ptiles(box) {
    var off = [], EDGE = 8;
    function place(t) {
      var tip = t.querySelector('.ptile__tip'); if (!tip) return;
      t.classList.remove('ptile--tipup', 'ptile--tipend', 'ptile--tipstart');
      var r = tip.getBoundingClientRect(), vw = doc.documentElement.clientWidth, vh = root.innerHeight;
      if (r.bottom > vh - EDGE) t.classList.add('ptile--tipup');
      if (r.right > vw - EDGE) t.classList.add('ptile--tipend'); else if (r.left < EDGE) t.classList.add('ptile--tipstart');
    }
    function at(ev) { var t = ev.target && ev.target.closest ? ev.target.closest('.ptile') : null; if (t && box.contains(t)) place(t); }
    on(box, 'pointerover', at, off); on(box, 'focusin', at, off);
    return done(off);
  }

  /* ---------- Wiring by attribute ---------- */
  function init(scope) {
    scope = scope || doc;
    var made = [];
    Array.prototype.forEach.call(scope.querySelectorAll('[data-mcui]'), function (el) {
      if (el.__mcui) return;
      var kind = el.getAttribute('data-mcui');
      var api = kind === 'tabs' ? tabs(el) : kind === 'disclosure' ? disclosure(el) : kind === 'dialog' ? dialog(el) : kind === 'daterange' ? dateRange(el) : kind === 'railtoggle' ? railToggle(el) : kind === 'split' ? split(el) : kind === 'checklist' ? checklist(el) : kind === 'ptiles' ? ptiles(el) : null;
      if (api) { el.__mcui = api; made.push(api); }
    });
    Array.prototype.forEach.call(scope.querySelectorAll('[data-other-for]'), function (el) {
      if (el.__mcui) return;
      el.__mcui = chipsOther(el); made.push(el.__mcui);
    });
    return made;
  }

  root.MCUI = { tabs: tabs, disclosure: disclosure, dialog: dialog, dateRange: dateRange, railToggle: railToggle, chipsOther: chipsOther, split: split, checklist: checklist, ptiles: ptiles, init: init, configure: configure, version: '1.6.0' };
})(window);
