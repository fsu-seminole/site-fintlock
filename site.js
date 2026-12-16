/* Fintlock site script. Plain JavaScript, no dependencies. */
(function () {
  "use strict";
  var doc = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var me = document.currentScript, V = me && me.src.indexOf("?v=") > 0 ? me.src.split("?v=")[1] : "";

  function store(key, val) {
    try { if (val === undefined) return localStorage.getItem(key); localStorage.setItem(key, val); } catch (e) { return null; }
  }

  // ---- Light / navy switch (the class is set before paint by an inline script in <head>)
  function skinChrome() {
    var navy = doc.classList.contains("skin-navy");
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", navy ? "#0d0907" : "#efe5d4");
    document.querySelectorAll(".skin-btn").forEach(function (btn) {
      btn.setAttribute("aria-label", navy ? "Switch to light mode" : "Switch to dark mode");
    });
  }
  skinChrome();
  document.querySelectorAll(".skin-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var navy = doc.classList.toggle("skin-navy");
      store("fl-skin", navy ? "navy" : "light");
      skinChrome();
    });
  });
  // A page prerendered (or kept in the back/forward cache) before the visitor switched themes catches up on show.
  function syncSkin() { doc.classList.toggle("skin-navy", store("fl-skin") !== "light"); skinChrome(); }
  if (document.prerendering) document.addEventListener("prerenderingchange", syncSkin, { once: true });
  window.addEventListener("pageshow", function (e) { if (e.persisted) syncSkin(); });

  // ---- Tile spotlight: the glow and border follow the pointer
  if (window.matchMedia && matchMedia("(hover: hover)").matches) {
    document.querySelectorAll("[data-spot]").forEach(function (tile) {
      tile.addEventListener("pointermove", function (e) {
        var r = tile.getBoundingClientRect();
        tile.style.setProperty("--mx", (e.clientX - r.left) + "px");
        tile.style.setProperty("--my", (e.clientY - r.top) + "px");
      });
    });
  }

  // ---- Plants in Pocket tile: the plant leans toward the light. The light is the real sun over Tampa (low and
  // to the left in the morning, high at noon, low and right in the evening; after dark the leaves hang) until a
  // pointer or a finger is on the tile, and then it is that.
  window.addEventListener("DOMContentLoaded", function () {
    var tile = document.querySelector(".t-plants"), art = tile && tile.querySelector(".art"), plant = art && art.querySelector(".plant");
    if (!plant) return;
    var held = null, lean = 0, to = 0, lx = 0.72, ly = 0.24, tx = lx, ty = ly, lit = 1, raf = 0;
    function sun() {
      var st = window.FLSky && window.FLSky.get();
      if (!st) return { x: 0.72, y: 0.24, up: 1 };
      var p = Math.max(0, Math.min(1, (st.az - 60) / 240));
      return { x: 0.14 + 0.72 * p, y: 0.8 - Math.max(0, Math.min(80, st.elev)) / 80 * 0.68, up: Math.max(0, Math.min(1, (st.elev + 4) / 8)) };
    }
    function aim() {
      var r = art.getBoundingClientRect(), pr = plant.getBoundingClientRect(), s = sun(), up = held ? 1 : s.up;
      tx = held ? (held.x - r.left) / r.width : s.x; ty = held ? (held.y - r.top) / r.height : s.y;
      var dx = r.left + tx * r.width - (pr.left + pr.width / 2), dy = r.top + ty * r.height - (pr.top + pr.height * 0.61);
      to = Math.max(-42, Math.min(42, Math.atan2(dx, Math.max(-dy, 30)) * 180 / Math.PI)) * up;
      lit = held ? 1 : 0.25 + 0.75 * s.up;
      plant.style.setProperty("--droop", ((1 - up) * 16).toFixed(1) + "deg");
      if (reduce) { lean = to; lx = tx; ly = ty; paint(); } else if (!raf) raf = requestAnimationFrame(step);
    }
    function paint() {
      plant.style.setProperty("--lean", lean.toFixed(2) + "deg");
      art.style.setProperty("--lx", (lx * 100).toFixed(1) + "%"); art.style.setProperty("--ly", (ly * 100).toFixed(1) + "%");
      art.style.setProperty("--lit", lit.toFixed(2));
    }
    function step() {
      raf = 0;
      lean += (to - lean) * 0.07; lx += (tx - lx) * 0.12; ly += (ty - ly) * 0.12;
      paint();
      if (Math.abs(to - lean) > 0.05 || Math.abs(tx - lx) + Math.abs(ty - ly) > 0.002) raf = requestAnimationFrame(step);
    }
    function hold(x, y) { held = { x: x, y: y }; aim(); }
    function drop() { held = null; aim(); }
    if (!reduce) {
      tile.addEventListener("pointermove", function (e) { if (e.pointerType !== "touch") hold(e.clientX, e.clientY); });
      tile.addEventListener("pointerleave", function (e) { if (e.pointerType !== "touch") drop(); });
      // touch: passive, so the page still scrolls under the finger while the plant follows it
      var touch = function (e) { var t = e.touches[0]; if (t) hold(t.clientX, t.clientY); };
      tile.addEventListener("touchstart", touch, { passive: true });
      tile.addEventListener("touchmove", touch, { passive: true });
      tile.addEventListener("touchend", drop, { passive: true });
      tile.addEventListener("touchcancel", drop, { passive: true });
    }
    if (window.FLSky && window.FLSky.on) window.FLSky.on(function () { if (!held) aim(); });
    window.addEventListener("resize", function () { if (!held) aim(); });
    aim();
  });

  // ---- Live Tampa clock
  document.querySelectorAll("[data-clock]").forEach(function (el) {
    var fmt, zone;
    try {
      fmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
      zone = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "short" }).formatToParts(new Date())
        .filter(function (p) { return p.type === "timeZoneName"; })[0].value;
    } catch (e) { return; }
    function tick() { el.textContent = fmt.format(new Date()); }
    tick();
    setInterval(tick, 1000);
  });


  // ---- Desert sky: the hero follows the real sun over Tampa.
  // ?sky=19:30 pins the time of day (Tampa time); ?sky=cycle plays a whole day in one minute.
  var Sky = (function () {
    var host = document.querySelector("[data-sky]");
    if (!host) return null;
    var LAT = 27.9506, LON = -82.4572, R = Math.PI / 180, TZ = "America/New_York";
    var q = (location.search.match(/[?&]sky=([^&#]+)/) || [])[1] || "";
    var cycle = q === "cycle", pin = /^\d{1,2}(:\d{2})?$/.test(q) ? q.split(":") : null, t0 = Date.now();

    function solar(d) {
      var n = d.getTime() / 864e5 + 2440587.5 - 2451545;
      var L = (280.46 + 0.9856474 * n) % 360, g = ((357.528 + 0.9856003 * n) % 360) * R;
      var lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, eps = (23.439 - 4e-7 * n) * R;
      var ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)), dec = Math.asin(Math.sin(eps) * Math.sin(lam));
      var ha = ((18.697374558 + 24.06570982441908 * n) % 24) * 15 * R + LON * R - ra, lat = LAT * R;
      var el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha));
      var az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(lat) - Math.sin(lat) * Math.cos(ha));
      return { elev: el / R, az: (az / R + 360) % 360 };
    }
    // The moon: where it is over Tampa, how much of it is lit, and which side.
    function lunar(d) {
      var n = d.getTime() / 864e5 + 2440587.5 - 2451545, P2 = Math.PI * 2;
      var lam = (218.316 + 13.176396 * n) * R + 6.289 * R * Math.sin((134.963 + 13.064993 * n) * R);
      var bet = 5.128 * R * Math.sin((93.272 + 13.22935 * n) * R), eps = (23.439 - 4e-7 * n) * R;
      var ra = Math.atan2(Math.sin(lam) * Math.cos(eps) - Math.tan(bet) * Math.sin(eps), Math.cos(lam));
      var dec = Math.asin(Math.sin(bet) * Math.cos(eps) + Math.cos(bet) * Math.sin(eps) * Math.sin(lam));
      var ha = ((18.697374558 + 24.06570982441908 * n) % 24) * 15 * R + LON * R - ra, lat = LAT * R;
      var el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha));
      var az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(lat) - Math.sin(lat) * Math.cos(ha));
      var g = ((357.528 + 0.9856003 * n) % 360) * R, sun = ((280.46 + 0.9856474 * n) % 360 + 1.915 * Math.sin(g)) * R;
      var elong = (((lam - sun) % P2) + P2) % P2;
      return { elev: el / R, az: (az / R + 360) % 360, lit: (1 - Math.cos(elong)) / 2, waxing: elong < Math.PI };
    }
    function tampaMidnight(d) {
      try {
        var p = {}; new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
          .formatToParts(d).forEach(function (x) { p[x.type] = +x.value; });
        var wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
        return Date.UTC(p.year, p.month - 1, p.day) - (wall - Math.floor(d.getTime() / 1000) * 1000);
      } catch (e) { return d.getTime() - (d.getTime() % 864e5); }
    }
    var scrub = 0;
    function now() { var b = base(); return scrub ? new Date(b.getTime() + scrub) : b; }
    function base() {
      var d = new Date();
      if (cycle) return new Date(tampaMidnight(d) + (4 / 24 + ((Date.now() - t0) / 60000) % 1) * 864e5);
      if (pin) return new Date(tampaMidnight(d) + (+pin[0] % 24) * 36e5 + (+(pin[1] || 0) % 60) * 6e4);
      return d;
    }
    function nextCross(from, up) {
      var t = from.getTime(), step = 6e5, prev = solar(from).elev + 0.833;
      for (var i = 1; i <= 160; i++) {
        var t2 = t + step * i, v = solar(new Date(t2)).elev + 0.833;
        if (up ? prev < 0 && v >= 0 : prev > 0 && v <= 0) {
          var a = t2 - step, b = t2;
          for (var k = 0; k < 18; k++) { var m = (a + b) / 2; if ((solar(new Date(m)).elev + 0.833 >= 0) === up) b = m; else a = m; }
          return new Date(b);
        }
        prev = v;
      }
      return null;
    }

    // Palette by sun elevation: sky top, mid, low, horizon; far, mid, near dune; sun; glow; stars.
    var K = [
      [-18, "04050b", "080b18", "0e1224", "161a2e", "1d1a22", "121017", "08070b", "cfd6ee", 0, 1],
      [-10, "070a18", "121733", "262748", "4a3a4e", "2c2129", "1a1419", "0b080b", "f0c9a0", 0.15, 0.7],
      [-4, "120d18", "3a2030", "8a4430", "d07a42", "4f2618", "2c150c", "120906", "f8d9a8", 0.6, 0.15],
      [0, "160c08", "4a2112", "b4561f", "f2cd8c", "7a3a19", "3d1c0e", "160b06", "f8e6bb", 1, 0],
      [8, "2c2a44", "8a5c50", "e0904c", "f6d49a", "a2582a", "6a3418", "3a1c0c", "fbeccc", 0.85, 0],
      [20, "4f6f96", "9fb2c0", "e2cfae", "f4e2bf", "d9b088", "c48e58", "b07a44", "fff6e2", 0.45, 0],
      [55, "3f6f9f", "8db0cc", "d6dbd6", "f3e7cf", "e6c49a", "d9a46c", "c98c52", "fffaf0", 0.3, 0]
    ];
    function rgb(h) { var n = parseInt(h, 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
    function hex(c) { return "#" + c.map(function (v) { return ("0" + Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16)).slice(-2); }).join(""); }
    var KEYS = ["top", "mid", "low", "hor", "d1", "d2", "d3", "sun"];
    // Dark mode only: once the sun is well up, the midday sky settles into a warm amber haze
    // instead of bright blue, so the hero sits quietly among the dark tiles. Dawn and dusk are untouched.
    var AMBER = { top: "2e2632", mid: "7a5646", low: "c98950", hor: "efc68c", d1: "a66a3c", d2: "7a4325", d3: "4a2714" };
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

    function state() {
      var d = now(), s = solar(d), e = s.elev, i = 0;
      while (i < K.length - 2 && e > K[i + 1][0]) i++;
      var A = K[i], B = K[i + 1], f = clamp((e - A[0]) / (B[0] - A[0]), 0, 1);
      f = f * f * (3 - 2 * f);
      var c = {};
      KEYS.forEach(function (k, j) {
        var a = rgb(A[j + 1]), b = rgb(B[j + 1]);
        c[k] = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
      });
      var glow = A[9] + (B[9] - A[9]) * f, dark = doc.classList.contains("skin-navy"), w = 0;
      if (dark) {
        w = clamp((e - 4) / 16, 0, 1);
        w = w * w * (3 - 2 * w);
        Object.keys(AMBER).forEach(function (k) {
          var a = rgb(AMBER[k]);
          c[k] = c[k].map(function (v, n) { return v + (a[n] - v) * 0.75 * w; });
        });
        glow += (Math.max(glow, 0.6) - glow) * w;
      }
      var mobile = window.matchMedia && matchMedia("(max-width: 760px)").matches, hz = mobile ? 0.635 : 0.61;
      // The sun arcs across the right of the scene (morning at the edge, evening toward the middle),
      // so it never sits behind the quote.
      var p = clamp((s.az - 60) / 240, 0, 1);
      var mn = lunar(d), mp = clamp((mn.az - 60) / 240, 0, 1);
      return {
        moon: {
          x: mobile ? 0.84 - mp * 0.2 : 0.93 - mp * 0.24,
          y: hz - clamp(mn.elev, 0, 80) / 80 * (hz - (mobile ? 0.34 : 0.1)),
          k: mn.lit * (mn.waxing ? 1 : -1),
          vis: clamp(mn.elev / 4, 0, 1) * clamp((3 - e) / 8, 0, 1)
        },
        patrol: clamp((-3 - e) / 5, 0, 1),
        date: d, elev: e, az: s.az, hz: hz, mobile: mobile, c: c,
        x: mobile ? 0.84 - p * 0.2 : 0.93 - p * 0.24,
        y: hz - clamp(e, -12, 80) / 80 * (hz - (mobile ? 0.34 : 0.1)),
        scale: 1 + 0.25 * clamp(1 - e / 12, 0, 1),
        glow: glow, stars: A[10] + (B[10] - A[10]) * f,
        ink: e >= 14 && !dark ? "dark" : "light",
        vis: clamp((e + 3.5) / 2.7, 0, 1),
        up: e > -0.833
      };
    }

    var subs = [], cur = null;
    function apply() {
      cur = state();
      var hs = host.style;
      KEYS.forEach(function (k) { hs.setProperty("--sky-" + k, hex(cur.c[k])); });
      hs.setProperty("--hz", (cur.hz * 100).toFixed(2) + "%");
      hs.setProperty("--sun-x", (cur.x * 100).toFixed(2) + "%");
      hs.setProperty("--sun-y", (cur.y * 100).toFixed(2) + "%");
      hs.setProperty("--sun-scale", cur.scale.toFixed(3));
      hs.setProperty("--glow", cur.glow.toFixed(3));
      hs.setProperty("--stars", cur.stars.toFixed(3));
      hs.setProperty("--sun-vis", cur.vis.toFixed(3));
      host.classList.toggle("ink-dark", cur.ink === "dark");
      subs.forEach(function (fn) { fn(cur); });
    }
    apply();
    setInterval(apply, cycle ? 120 : 20000);
    // Switching themes re-lights the scene straight away.
    if (window.MutationObserver) new MutationObserver(apply).observe(doc, { attributes: true, attributeFilter: ["class"] });
    // Drag across the scene to pull the sun through the day; let go and it eases back to now.
    var drag = null, raf = 0, tag = document.querySelector("[data-scrub]"), hhmm = null;
    try { hhmm = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }); } catch (e) {}
    function showTag() { if (tag && hhmm) { tag.textContent = hhmm.format(now()) + " \u00b7 Tampa"; tag.hidden = false; } }
    function settle() {
      scrub *= 0.86;
      if (Math.abs(scrub) < 45000) { scrub = 0; host.classList.remove("scrubbing"); if (tag) tag.hidden = true; apply(); return; }
      apply(); showTag();
      raf = requestAnimationFrame(settle);
    }
    host.addEventListener("pointerdown", function (e) {
      if (e.button || e.target.closest("button,#panel")) return;
      cancelAnimationFrame(raf);
      drag = { x: e.clientX, s: scrub, on: scrub !== 0 };
    });
    window.addEventListener("pointermove", function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x;
      if (!drag.on && Math.abs(dx) < 6) return;
      drag.on = true;
      host.classList.add("scrubbing");
      scrub = drag.s + dx / Math.max(1, host.clientWidth) * 864e5;
      apply(); showTag();
    });
    function release() { if (!drag) return; var was = drag.on; drag = null; if (was) raf = requestAnimationFrame(settle); }
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);

    window.addEventListener("resize", function () { if (cur && cur.mobile !== (window.matchMedia && matchMedia("(max-width: 760px)").matches)) apply(); });

    // Clock tile: the next sunrise or sunset, counted down.
    var line = document.querySelector("[data-sunline]");
    if (line) {
      var tick = function () {
        var st = cur || state(), next = nextCross(st.date, !st.up);
        if (!next) { line.textContent = ""; return; }
        var mins = Math.max(0, Math.round((next - st.date) / 6e4)), h = Math.floor(mins / 60), m = mins % 60;
        line.textContent = (st.up ? "Sunset in " : "Sunrise in ") + (h ? h + "h " + ("0" + m).slice(-2) + "m" : m + "m");
      };
      tick();
      setInterval(tick, cycle ? 500 : 30000);
    }
    return { setTime: function (min) { cycle = false; pin = min == null ? null : [Math.floor(min/60), min%60]; scrub = 0; apply(); if (tick) tick(); }, host: host, get: function () { return cur; }, on: function (fn) { subs.push(fn); }, rgb: rgb };
  })();
  window.FLSky = Sky;

  // The live WebGPU desert loads only where WebGPU exists, and only once the page is actually shown.
  if (Sky && navigator.gpu && window.isSecureContext) {
    var loadDesert = function () {
      var s = document.createElement("script");
      s.src = "desert.js" + (V ? "?v=" + V : "");
      s.async = true;
      document.head.appendChild(s);
    };
    if (document.prerendering) document.addEventListener("prerenderingchange", loadDesert, { once: true });
    else loadDesert();
  }

  // ---- This page, measured in your browser
  (function () {
    var els = {};
    document.querySelectorAll("[data-perf]").forEach(function (el) { els[el.getAttribute("data-perf")] = el; });
    if (!els.load || !window.performance || !performance.getEntriesByType) return;
    var lcp = 0;
    try {
      new PerformanceObserver(function (list) { var e = list.getEntries(); if (e.length) lcp = e[e.length - 1].startTime; })
        .observe({ type: "largest-contentful-paint", buffered: true });
    } catch (e) {}
    function ms(v) { return v < 1000 ? Math.round(v) + " ms" : (v / 1000).toFixed(2) + " s"; }
    function kb(b) { return b >= 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB"; }
    function report() {
      var n = performance.getEntriesByType("navigation")[0];
      if (!n) return;
      if (n.activationStart > 0) {
        els.load.textContent = "Instant";
        els.load.title = "Prerendered before you clicked";
      } else {
        var t = lcp || n.loadEventEnd || n.domContentLoadedEventEnd;
        if (t > 0) els.load.textContent = ms(t);
        els.load.title = lcp ? "Largest contentful paint, measured in your browser" : "Load time, measured in your browser";
      }
      var total = 0;
      [n].concat(performance.getEntriesByType("resource")).forEach(function (r) { total += r.encodedBodySize || r.transferSize || 0; });
      if (total) { els.weight.textContent = kb(total); els.weight.title = "Size of everything this page uses, measured in your browser"; }
    }
    if (document.readyState === "complete") setTimeout(report, 0);
    else window.addEventListener("load", function () { setTimeout(report, 0); });
    setTimeout(report, 5000);
    window.addEventListener("fl:engine", function (e) { if (els.engine) els.engine.textContent = e.detail; setTimeout(report, 50); });
  })();

  // ---- Live App Store details (Apple's public lookup service)
  var appEls = document.querySelectorAll("[data-app-store]");
  if (appEls.length && window.fetch) {
    var id = appEls[0].getAttribute("data-app-store");
    var cacheKey = "fl-app-" + id, cached = null;
    try { cached = JSON.parse(store(cacheKey) || "null"); } catch (e) { cached = null; }
    var render = function (r) {
      var updated = new Date(r.currentVersionReleaseDate);
      var bits = ["<span>Version " + r.version + "</span>"];
      if (!isNaN(updated)) bits.push("<span>Updated " + updated.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) + "</span>");
      if (r.formattedPrice) bits.push("<span>" + r.formattedPrice + "</span>");
      if (r.userRatingCount >= 1) bits.unshift("<span>★ " + Number(r.averageUserRating).toFixed(1) + " (" + r.userRatingCount + (r.userRatingCount === 1 ? " rating" : " ratings") + ")</span>");
      appEls.forEach(function (el) { el.innerHTML = bits.join(""); el.hidden = false; });
    };
    if (cached && Date.now() - cached.t < 6 * 3600 * 1000) render(cached.r);
    else fetch("https://itunes.apple.com/lookup?id=" + id + "&country=us")
      .then(function (res) { return res.json(); })
      .then(function (d) { var r = d.results && d.results[0]; if (!r) return; store(cacheKey, JSON.stringify({ t: Date.now(), r: { version: r.version, currentVersionReleaseDate: r.currentVersionReleaseDate, formattedPrice: r.formattedPrice, averageUserRating: r.averageUserRating || 0, userRatingCount: r.userRatingCount || 0 } })); render(r); })
      .catch(function () { /* leave the badges hidden */ });
  }

  // ---- Contact form: send through FormSubmit, fall back to the visitor's email app
  var form = document.querySelector("[data-contact-form]");
  if (form) {
    var params = new URLSearchParams(location.search);
    var status = form.querySelector(".form-status");
    if (params.get("sent") === "1" && status) { status.textContent = "Thanks. Your note is in our inbox."; status.className = "form-status ok"; }
    var src = document.createElement("input");
    src.type = "hidden"; src.name = "came_from"; src.value = document.referrer ? document.referrer.replace(location.origin, "") || "/" : "direct";
    form.appendChild(src);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!form.reportValidity()) return;
      var data = new FormData(form);
      if (String(data.get("_honey") || "").trim()) return;
      var btn = form.querySelector('[type="submit"]');
      if (btn) btn.disabled = true;
      if (status) { status.textContent = "Sending…"; status.className = "form-status"; }
      var payload = {};
      data.forEach(function (v, k) { payload[k] = v; });
      payload._subject = "Note from " + (payload.name || "fintlock.com");
      fetch("https://formsubmit.co/ajax/contact@fintlock.com", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(payload) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok || String(j.success) === "false") throw new Error(j.message || "Send failed"); }); })
        .then(function () {
          form.reset();
          if (status) { status.textContent = "Thanks. Your note is in our inbox."; status.className = "form-status ok"; }
        })
        .catch(function () {
          var body = ["Name: " + (payload.name || ""), "Email: " + (payload.email || ""), "", payload.message || ""].filter(Boolean).join("\n");
          if (status) { status.innerHTML = 'That didn\'t send. <a href="mailto:contact@fintlock.com?subject=' + encodeURIComponent(payload._subject) + "&body=" + encodeURIComponent(body) + '">Send it from your email app instead</a>.'; status.className = "form-status err"; }
        })
        .then(function () { if (btn) btn.disabled = false; });
    });
  }

  // ---- 404: pick the lock
  var game = document.querySelector("[data-lock-game]");
  if (game) {
    var board = game.querySelector(".game-board"), lock = game.querySelector(".lock");
    var pins = [].slice.call(game.querySelectorAll(".pin")), say = game.querySelector(".game-status");
    var timeEl = game.querySelector("[data-time]"), bestEl = game.querySelector("[data-best]"), again = game.querySelector("[data-reset]");
    var best = parseFloat(store("fl-lock-best") || "0") || 0;
    if (best) bestEl.textContent = best.toFixed(1) + "s";
    var idx, pos, dir, speed, zones, running, started, raf, H = 120 - 8;
    function reset() {
      idx = 0; pos = 0; dir = 1; speed = 1.6; running = false; started = 0; zones = [];
      pins.forEach(function (p) {
        p.className = "pin";
        var z = 14 + Math.random() * (H - 50); zones.push(z);
        p.querySelector(".zone").style.top = z + "px";
        p.querySelector(".tick").style.transform = "translateY(0)";
      });
      lock.classList.remove("open"); again.hidden = true; timeEl.textContent = "0.0s";
      say.textContent = "Press space or tap to start.";
    }
    function loop(t) {
      if (!running) return;
      pos += dir * speed * (reduce ? 0.6 : 1);
      if (pos <= 0 || pos >= H) { dir *= -1; pos = Math.max(0, Math.min(H, pos)); }
      pins[idx].querySelector(".tick").style.transform = "translateY(" + pos + "px)";
      timeEl.textContent = ((performance.now() - started) / 1000).toFixed(1) + "s";
      raf = requestAnimationFrame(loop);
    }
    function act() {
      if (idx >= pins.length) return;
      if (!running) { running = true; started = started || performance.now(); say.textContent = "Pin 1 of 3. Tap inside the yellow zone."; raf = requestAnimationFrame(loop); return; }
      var z = zones[idx], center = pos + 4;
      if (center >= z && center <= z + 22) {
        pins[idx].classList.add("set"); idx++;
        speed += 0.7;
        if (idx === pins.length) {
          running = false; cancelAnimationFrame(raf);
          var secs = (performance.now() - started) / 1000;
          lock.classList.add("open");
          var record = !best || secs < best;
          if (record) { best = secs; store("fl-lock-best", String(secs)); bestEl.textContent = secs.toFixed(1) + "s"; }
          say.textContent = "Unlocked in " + secs.toFixed(1) + "s" + (record ? ". New best!" : ".") + " Now, where were you headed?";
          again.hidden = false;
        } else { pos = 0; dir = 1; say.textContent = "Pin " + (idx + 1) + " of 3."; }
      } else {
        var p = pins[idx]; p.classList.remove("miss"); void p.offsetWidth; p.classList.add("miss");
        say.textContent = "Missed. Pin " + (idx + 1) + " of 3, try again.";
      }
    }
    board.addEventListener("pointerdown", function (e) { if (e.target.closest("[data-reset]")) return; e.preventDefault(); act(); });
    board.addEventListener("keydown", function (e) { if (e.key === " " || e.key === "Enter") { if (e.target.closest("[data-reset]")) return; e.preventDefault(); act(); } });
    document.addEventListener("keydown", function (e) { if (e.key === " " && document.activeElement === document.body) { e.preventDefault(); act(); } });
    again.addEventListener("click", function () { cancelAnimationFrame(raf); reset(); board.focus(); });
    reset();
  }

  // ---- Footer year
  document.querySelectorAll("[data-year]").forEach(function (el) { el.textContent = String(new Date().getFullYear()); });

  // ---- A note for the curious
  try {
    var v = (document.querySelector('meta[name="fintlock-version"]') || {}).content || "";
    var y = "color:#ffd438;font-family:monospace;font-size:12px;line-height:1.15";
    console.log(
      "%c      ████████\n    ██        ██\n    ██        ██\n  ████████████████\n  ██████    ██████\n  ████        ████\n  ██████    ██████\n  ████████████████", y);
    console.log("%cfintlock%c  v" + v, "font:600 22px Sora,system-ui,sans-serif;color:#101d35;background:#ffd438;padding:4px 12px;border-radius:99px", "color:#7c89a3;font:12px monospace");
    console.log("%cLike poking around under the hood? So do we.\nThis site is plain HTML, CSS and a little JavaScript. No frameworks, no trackers.\nSay hi: contact@fintlock.com  ·  Psst: try fintlock.com/404", "font:14px/1.6 'DM Sans',system-ui,sans-serif;color:#5b6579");
  } catch (e) {}
})();

