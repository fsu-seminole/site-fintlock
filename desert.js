/* Fintlock hero: a live desert rendered with WebGPU.
   Loaded by site.js only where WebGPU exists. The CSS scene underneath stays as the fallback and is
   hidden only after the first GPU frame is on screen. Sky colors and the sun come from site.js (FLSky),
   which follows the real sun over Tampa. */
(async function () {
  "use strict";
  var Sky = window.FLSky;
  if (!Sky || !navigator.gpu) return;
  var host = Sky.host, canvas = host.querySelector("canvas.gpu");
  if (!canvas) return;
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Everything the shader needs for one frame. The ships are left out of the still (reduced-motion) frame.
  var U = new Float32Array(68);
  function put(i, c) { U[i] = c[0]; U[i + 1] = c[1]; U[i + 2] = c[2]; U[i + 3] = 1; }
  function fill(st, t, w, h, scr, ptr, still) {
    var m = st.mobile;
    U[0] = w; U[1] = h; U[2] = still ? 40 : t; U[3] = st.hz;
    U[4] = st.x; U[5] = st.y; U[6] = (m ? 0.075 : 0.13) * st.scale; U[7] = st.glow;
    U[8] = st.stars; U[9] = st.elev; U[10] = scr; U[11] = ptr;
    put(12, st.c.top); put(16, st.c.mid); put(20, st.c.low); put(24, st.c.hor);
    put(28, st.c.d1); put(32, st.c.d2); put(36, st.c.d3); put(40, st.c.sun);
    // The freighter: about every two minutes it glides in from high on the left, holds station, then leaves.
    var fx = 0, fy = 0, fa = 0, fs = 1, hx = m ? 0.55 : 0.6, hy = m ? 0.25 : 0.21, k;
    if (!still) {
      var tau = (t + 120) % 130;
      if (tau < 30) { k = 1 - Math.pow(1 - tau / 30, 3); fx = -0.35 + (hx + 0.35) * k; fy = hy - 0.1 * (1 - k); fa = Math.min(1, tau / 6); fs = 0.72 + 0.28 * k; }
      else if (tau < 80) { fx = hx + Math.sin((tau - 30) * 0.12) * 0.004; fy = hy + Math.sin((tau - 30) * 0.35) * 0.004; fa = 1; }
      else if (tau < 105) { k = Math.pow((tau - 80) / 25, 3); fx = hx + k; fy = hy - 0.25 * k; fa = 1 - k; fs = 1 - 0.3 * k; }
    }
    U[44] = fx; U[45] = fy; U[46] = fa; U[47] = (m ? 0.14 : 0.19) * fs;
    U[48] = st.moon.x; U[49] = st.moon.y; U[50] = st.moon.k; U[51] = st.moon.vis;
    U[52] = still ? 0 : st.patrol; U[53] = m ? 0.04 : 0.055; U[54] = 0; U[55] = 0;
    // The burrower: one pass every 50 s, on screen for 20 of them (40%). Passes rotate: along the crest
    // left to right, diagonally down the dune face toward us, along the crest right to left, then back up
    // the face and away. Somewhere mid-pass its back plates rise clear of the sand for a few seconds.
    var wx = 0, wa = 0, wd = 1, wb = 0, wy = 0, wk = 0, ws = 1, wm = 0, rx = 0, ra = 0, rb = 0, wx0;
    if (!still) {
      var wt = t + 20, cyc = Math.floor(wt / 50), ph = wt % 50, asp = w / h, kind = cyc % 4;
      if (ph < 20) {
        var p = ph / 20, x0, x1, xf, xn;
        wa = Math.min(1, ph / 2, (20 - ph) / 2);
        if (kind === 0 || kind === 2) {
          wd = kind === 2 ? -1 : 1; x0 = -0.2; x1 = asp + 0.2;
          wx0 = function (pp) { return wd > 0 ? x0 + (x1 - x0) * pp : x1 - (x1 - x0) * pp; };
          wx = wx0(p);
        } else {
          // across the face: far end just under the middle crest, near end down among the front dunes
          var yf = st.hz + 0.12 - scr * 0.06, yn = st.hz + 0.25 - scr * 0.12;
          xf = asp * (m ? 0.2 : 0.4); xn = asp * (m ? 0.95 : 0.85);
          var q = kind === 1 ? p : 1 - p;
          wm = 1; wd = kind === 1 ? 1 : -1;
          wx0 = function (pp) { return xf + (xn - xf) * (kind === 1 ? pp : 1 - pp); };
          wx = wx0(p); wy = yf + (yn - yf) * q; wk = (yn - yf) / (xn - xf);
          ws = 0.75 + 0.9 * q;
          // ease the fade: it surfaces on the far slope and sinks out of sight behind the near dunes
          wa = Math.min(1, ph / 2.5, (20 - ph) / 2.5);
        }
        var rnd = function (n) { return (((Math.sin(cyc * 12.9898 + n * 78.233) * 43758.5453) % 1) + 1) % 1; };
        var bc = 0.35 + 0.3 * rnd(0);
        // a rider on a dune bike races ahead of it, a little slower than it. A coin toss per pass: with a
        // big enough head start they ride out of sight before it closes the gap; with a small one it
        // catches them, rises under them and they are gone in a burst of sand.
        var caught = rnd(1) < 0.5, catchP = 0.62, g;
        if (caught) { bc = catchP + 0.02; g = p < catchP ? 0.16 * (1 - p / catchP) : 0; }
        else g = 0.55 - 0.2 * p;
        rx = wx + g * wd * ws; ra = caught && p >= catchP ? 0 : wa;
        if (caught) { var bz = (p - catchP) / 0.12; rb = bz > -0.1 && bz < 1 ? Math.sin(Math.max(bz, 0) * Math.PI) : 0; rx = p >= catchP ? wx0(catchP) : rx; }
        var bq = (p - bc) / 0.11;
        wb = Math.abs(bq) < 1 ? Math.pow(Math.cos(bq * Math.PI / 2), 2) : 0;
      }
    }
    U[56] = wx; U[57] = wa; U[58] = wd; U[59] = wb;
    U[60] = wy; U[61] = wk; U[62] = ws; U[63] = wm;
    U[64] = rx; U[65] = ra; U[66] = rb; U[67] = 0;
    return U;
  }
  window.FLDesert = { fill: fill };

  var WGSL = /* wgsl */ `
struct U {
  a: vec4f,    // width, height, time, horizon
  b: vec4f,    // sun x, sun y, sun radius, glow
  c: vec4f,    // stars, sun elevation, scroll, pointer
  top: vec4f, mid: vec4f, low: vec4f, hor: vec4f,
  d1: vec4f, d2: vec4f, d3: vec4f, sun: vec4f,
  fr: vec4f,   // freighter x, y, presence, size
  mn: vec4f,   // moon x, y, lit fraction (signed: + waxing), visibility
  ex: vec4f,   // night patrol, moon radius
  wm: vec4f,   // burrower head x (screen units), presence, direction (+1 right), breach
  wn: vec4f,   // burrower path: head y, slope, size, mode (0 along the crest, 1 across the dune face)
  rd: vec4f,   // rider x, presence, sand burst where the rider was caught
};
@group(0) @binding(0) var<uniform> u: U;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  var p = array<vec2f, 3>(vec2f(-1.0, -3.0), vec2f(-1.0, 1.0), vec2f(3.0, 1.0));
  return vec4f(p[i], 0.0, 1.0);
}

fn hash(p: vec2f) -> f32 {
  var q = fract(p * vec2f(123.34, 456.21));
  q += dot(q, q + 45.32);
  return fract(q.x * q.y);
}
fn noise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2f(1.0, 0.0)), w.x),
             mix(hash(i + vec2f(0.0, 1.0)), hash(i + vec2f(1.0, 1.0)), w.x), w.y);
}
fn fbm(p0: vec2f) -> f32 {
  var p = p0; var a = 0.5; var s = 0.0;
  for (var i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + vec2f(1.7, 9.2); a *= 0.5; }
  return s;
}
// A dune cross-section: a long smooth windward rise, then a steep slip face.
fn crest(x: f32) -> f32 {
  let f = fract(x);
  return smoothstep(0.0, 0.7, f) * (1.0 - smoothstep(0.7, 1.0, f));
}
fn dune(x: f32, base: f32, amp: f32, freq: f32, seed: f32) -> f32 {
  let xx = x * freq + seed;
  let warp = fbm(vec2f(xx * 0.35, seed)) * 1.6;
  let r = crest(xx + warp) * 0.62 + crest(xx * 2.1 + warp * 1.7 + 0.3) * 0.22 + fbm(vec2f(xx * 1.3, seed + 3.0)) * 0.34;
  return base - amp * r;
}

fn bx(p: vec2f, c: vec2f, hs: vec2f) -> f32 {
  let d = abs(p - c) - hs;
  return max(d.x, d.y);
}

// How far the burrower lifts the middle dunes at x: a swell ahead of the head, a long rolling trail behind it.
fn wake(x: f32, t: f32) -> f32 {
  if (u.wm.y < 0.001 || u.wn.w > 0.5) { return 0.0; }
  let d = (u.wm.x - x) * u.wm.z;
  let front = exp(-d * d / 0.0004);
  let trail = exp(-max(d, 0.0) * 3.2) * (0.75 + 0.25 * sin(d * 38.0 - t * 2.2)) * smoothstep(-0.03, 0.02, d);
  return 0.028 * u.wm.y * max(front, trail);
}

fn skyAt(y: f32, hz: f32) -> vec3f {
  let t = clamp(y / hz, 0.0, 1.0);
  var c = mix(u.top.rgb, u.mid.rgb, smoothstep(0.0, 0.45, t));
  c = mix(c, u.low.rgb, smoothstep(0.45, 0.78, t));
  return mix(c, u.hor.rgb, smoothstep(0.78, 1.0, t));
}

// Shade one dune layer: sculpted by the sun (cool shadows, warm lit faces), a rim of light on the crests when it is low.
fn layer(col: vec3f, X: f32, y: f32, h: f32, hl: f32, hr: f32, e: f32, sunP: vec2f, rough: f32) -> vec3f {
  let slope = (hr - hl) / (2.0 * e);
  let n = normalize(vec2f(slope, -1.0));
  let L = normalize(vec2f(sunP.x - X, (sunP.y - h) * 1.4));
  let lit = clamp(dot(n, L), 0.0, 1.0);
  let day = smoothstep(-6.0, 12.0, u.c.y);
  let night = 1.0 - smoothstep(-9.0, -1.0, u.c.y);
  let shade = mix(col * 0.48, u.top.rgb * 0.8, 0.16);
  let light = col * 1.24 + u.sun.rgb * 0.05 * day;
  var c = mix(shade, light, pow(lit, 0.8));
  c = mix(c, col * 0.9, night * 0.75);
  // moonlight picks out the faces turned toward the moon
  let Lm = normalize(vec2f(u.mn.x * u.a.x / u.a.y - X, (u.mn.y - h) * 1.4));
  c += vec3f(0.07, 0.09, 0.14) * clamp(dot(n, Lm), 0.0, 1.0) * u.mn.w * abs(u.mn.z) * night;
  // wind ripples on the sand
  c *= 1.0 + rough * 0.035 * sin(X * 150.0 + (y - h) * 60.0 + fbm(vec2f(X * 3.0, y * 9.0)) * 7.0);
  let rim = exp(-max(y - h, 0.0) * 95.0) * u.b.w * (1.0 - day * 0.55) * (0.35 + 0.65 * lit);
  return c + u.sun.rgb * rim * 0.5;
}

@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let res = u.a.xy; let t = u.a.z; let hz = u.a.w;
  let uv = pos.xy / res;
  let aspect = res.x / res.y;
  var X = uv.x * aspect; let y = uv.y;
  let sunP = vec2f(u.b.x * aspect, u.b.y);
  let ptr = u.c.w; let scr = u.c.z;

  // heat shimmer near the horizon when the sun is up
  let heat = smoothstep(4.0, 30.0, u.c.y) * exp(-abs(y - hz) * 22.0);
  X += sin(y * 260.0 + t * 5.0) * 0.0016 * heat;

  // sky, sun and stars
  var c = skyAt(y, hz);
  let d = length(vec2f(X, y) - sunP);
  let r = u.b.z;
  let vis = smoothstep(-3.5, -0.8, u.c.y);
  c += u.sun.rgb * (exp(-d * 5.5) * 0.55 + exp(-d * 1.8) * 0.18) * u.b.w;
  c = mix(c, u.sun.rgb, smoothstep(r, r - 0.0045, d) * vis);
  let g = floor(vec2f(X, y) * 95.0);
  let sp = fract(vec2f(X, y) * 95.0) - vec2f(hash(g + 1.3), hash(g + 7.1));
  let star = step(0.985, hash(g)) * smoothstep(0.09, 0.0, length(sp)) * (0.6 + 0.4 * sin(t * 2.0 + hash(g) * 60.0));
  c += vec3f(star) * u.c.x * (1.0 - smoothstep(hz * 0.6, hz, y));

  // the moon, in tonight's real phase
  if (u.mn.w > 0.001) {
    let mP = vec2f(u.mn.x * aspect, u.mn.y);
    let mq = (vec2f(X, y) - mP) / u.ex.y;
    let md = length(mq);
    let disc = smoothstep(1.0, 0.93, md);
    let side = select(-1.0, 1.0, u.mn.z >= 0.0);
    let term = (1.0 - 2.0 * abs(u.mn.z)) * sqrt(max(1.0 - mq.y * mq.y, 0.0));
    let lit = smoothstep(-0.07, 0.07, mq.x * side - term);
    let face = vec3f(0.93, 0.94, 0.9) * (0.78 + 0.22 * fbm(mq * 2.3 + vec2f(4.0, 9.0))) * (1.0 - 0.25 * md * md);
    c = mix(c, mix(skyAt(y, hz) + vec3f(0.035, 0.04, 0.055), face, lit), disc * u.mn.w);
    c += vec3f(0.5, 0.58, 0.8) * exp(-md * 1.1) * 0.22 * abs(u.mn.z) * u.mn.w;
  }

  // a vast hauler holding station high over the desert: one long banded hull, its near end swinging toward us,
  // so big the air between us and it washes it toward the sky
  if (u.fr.z > 0.001) {
    let fc = vec2f(u.fr.x * aspect, u.fr.y);
    let fq = (vec2f(X, y) - fc) / u.fr.w;
    let aa = 1.5 / (res.y * u.fr.w);
    let day = smoothstep(-6.0, 10.0, u.c.y);
    // side profile: long and low, blunt at the stern (left), chamfered at the nose; the near (right) end is taller
    var P = array<vec2f, 8>(vec2f(-1.55, -0.2), vec2f(1.42, -0.29), vec2f(1.55, -0.24), vec2f(1.58, 0.0),
                            vec2f(1.55, 0.26), vec2f(1.42, 0.31), vec2f(-1.55, 0.22), vec2f(-1.6, 0.01));
    var hd = -9.0;
    var hn = vec2f(0.0, -1.0);
    for (var i = 0; i < 8; i++) {
      let p0 = P[i];
      let e = normalize(P[(i + 1) % 8] - p0);
      let w = fq - p0;
      let dd = -(e.x * w.y - e.y * w.x);
      if (dd > hd) { hd = dd; hn = vec2f(e.y, -e.x); }
    }
    // a thin keel plate along the belly and a stern ring a little proud of the hull
    let k = clamp((fq.x + 1.55) / 2.97, 0.0, 1.0);
    let top = mix(-0.2, -0.29, k);
    let bot = mix(0.22, 0.31, k);
    let keel = bx(fq, vec2f(-0.1, bot + 0.008), vec2f(0.95, 0.016));
    let ring = min(bx(fq, vec2f(-1.36, 0.01), vec2f(0.06, 0.24)), bx(fq, vec2f(-1.18, 0.01), vec2f(0.025, 0.235)));
    let ship = smoothstep(aa, -aa, min(min(hd, keel), ring));
    let v = clamp((fq.y - top) / (bot - top), 0.0, 1.0);
    let sky = skyAt(y, hz);
    // a rounded hull: skylight on the upper flank, dark belly, a faint bounce from the sand underneath
    var sc = sky * mix(0.62, 0.16, smoothstep(0.05, 0.85, v)) + u.d1.rgb * 0.06 * smoothstep(0.75, 1.0, v);
    sc += vec3f(0.035, 0.04, 0.06) * (1.0 - day);
    // ring segments down its length, spaced wider toward the near end; every fourth one heavier
    let s = fq.x * (1.0 + 0.12 * fq.x) * 3.4;
    let fs = abs(fract(s) - 0.5);
    let wd = fwidth(s) * 1.2;
    let groove = smoothstep(0.025 + wd, 0.01, 0.5 - fs);
    let heavy = step(fract(floor(s) / 3.0 + 0.01), 0.1);
    sc *= (0.9 + 0.2 * hash(vec2f(floor(s), 11.0))) * (1.0 - groove * (0.28 + 0.3 * heavy));
    sc += sky * 0.06 * smoothstep(0.5 - 0.07 - wd, 0.5 - 0.05, fs) * smoothstep(0.5 - 0.03, 0.5 - 0.05, fs) * smoothstep(0.6, 0.0, v);
    // one strake running the length, catching the light
    sc += sky * 0.12 * smoothstep(0.02, 0.0, abs(v - 0.28)) * step(fq.x, 1.4);
    sc *= 1.0 - 0.12 * smoothstep(0.012, 0.0, abs(v - 0.55)) * step(fq.x, 1.4);
    // a long hangar slit low on the belly, lit from inside
    let slit = smoothstep(0.02, 0.0, abs(v - 0.86)) * smoothstep(-1.05, -1.0, fq.x) * smoothstep(0.85, 0.8, fq.x);
    let pulse = exp(-pow((fract(t * 0.05) * 2.6 - 1.2 - fq.x) * 4.0, 2.0));
    sc = mix(sc, vec3f(1.0, 0.62, 0.32) * (0.2 + 0.3 * (1.0 - day) + pulse * 0.6), slit * (0.25 + 0.75 * step(0.45, fract(fq.x * 9.0))) * (0.5 + 0.5 * step(0.3, hash(vec2f(floor(fq.x * 9.0), 2.0)))));
    // at night only starlight on its upper edge gives it away
    sc += vec3f(0.12, 0.14, 0.2) * smoothstep(0.12, 0.0, v) * (1.0 - day);
    // the sunward edge catches the light
    let rim = smoothstep(-0.05, 0.0, hd) * max(dot(hn, normalize(sunP - fc)), 0.0) * u.b.w;
    sc += u.sun.rgb * 0.35 * rim;
    // a few scattered running lights low on the hull, slow to blink
    let li = floor(fq.x * 4.0);
    let lp = vec2f(fract(fq.x * 4.0) - 0.25 - 0.5 * hash(vec2f(li, 3.0)), (v - 0.12 - 0.5 * step(0.5, hash(vec2f(li, 5.0)))) * (bot - top) * 4.0);
    let lon = step(0.45, hash(vec2f(li, 7.0))) * (0.5 + 0.5 * sin(t * (0.4 + hash(vec2f(li, 9.0))) + li));
    sc += vec3f(1.0, 0.7, 0.42) * exp(-dot(lp, lp) * 2500.0) * lon * (0.35 + 0.9 * (1.0 - day));
    // the air between us and something this big
    sc = mix(sc, sky, 0.3 + 0.18 * day);
    c = mix(c, sc, ship * u.fr.z);
    // a long, dim glow along the keel, breathing slowly
    let ug = (fq - vec2f(-0.1, 0.33 + fq.x * 0.05)) / vec2f(1.0, 0.07);
    c += vec3f(1.0, 0.58, 0.3) * exp(-dot(ug, ug) * 2.0) * (0.025 + 0.09 * (1.0 - day)) * (0.75 + 0.25 * sin(t * 0.5)) * u.fr.z;
    // a slow beacon on the nose
    let bp = fq - vec2f(1.58, 0.0);
    c += vec3f(1.0, 0.3, 0.18) * exp(-dot(bp, bp) * 1500.0) * pow(0.5 + 0.5 * sin(t * 1.4), 6.0) * u.fr.z;
  }

  // dunes, far to near; each drifts a little with the wind, the pointer and the scroll
  let e = 0.0025;
  let o1 = t * 0.0015 + ptr * 0.012;
  let o2 = t * 0.003 + ptr * 0.03;
  let o3 = t * 0.005 + ptr * 0.06;
  let b1 = hz + 0.035 - scr * 0.02;
  let b2 = hz + 0.15 - scr * 0.06;
  let b3 = hz + 0.31 - scr * 0.12;
  let h1 = dune(X + o1, b1, 0.065, 0.9, 1.0);
  var ground = 0.0;
  if (y > h1) {
    ground = 1.0;
    let lc = layer(u.d1.rgb, X, y, h1, dune(X + o1 - e, b1, 0.065, 0.9, 1.0), dune(X + o1 + e, b1, 0.065, 0.9, 1.0), e, sunP, 0.2);
    c = mix(lc, u.hor.rgb, 0.32);
  }
  let h2 = dune(X + o2, b2, 0.11, 0.6, 7.0) - wake(X, t);
  if (y > h2) {
    // the swell only shapes the light near the crest it lifts, not the whole slope below it
    let wf = exp(-(y - h2) * 70.0);
    let lc = layer(u.d2.rgb, X, y, h2, dune(X + o2 - e, b2, 0.11, 0.6, 7.0) - wake(X - e, t) * wf - wake(X, t) * (1.0 - wf), dune(X + o2 + e, b2, 0.11, 0.6, 7.0) - wake(X + e, t) * wf - wake(X, t) * (1.0 - wf), e, sunP, 0.5);
    c = mix(lc, u.hor.rgb, 0.12);
  }

  // the burrower: something long moving under the middle dunes. A row of blade-like plates along its back
  // cuts through the sand; now and then its back arches clear and the plates stand tall. Sand sprays off the head.
  // It either runs along the crest, or cuts diagonally down the dune face toward us (or back up and away),
  // growing as it comes closer and slipping behind the near dunes.
  if (u.wm.y > 0.001) {
    let diag = u.wn.w > 0.5;
    let S = u.wn.z;
    let line = select(h2, u.wn.x + u.wn.y * (X - u.wm.x), diag);
    // across the face, the tail dips back under the sand as its path nears the crest instead of being cut off
    let onSand = select(1.0, smoothstep(h2 + 0.002, h2 + 0.045 * S, line), diag);
    let d = (u.wm.x - X) * u.wm.z / S;
    let br = u.wm.w;
    let span = 0.6;
    let s01 = clamp((d - 0.015) / span, 0.0, 1.0);
    let inBody = step(0.015, d) * step(d, 0.015 + span) * step(0.001, onSand);
    let arch = sin(s01 * 3.14159) * (0.006 + 0.045 * br) * u.wm.y * S * onSand;
    let back = line - arch;
    let day = smoothstep(-6.0, 10.0, u.c.y);
    let hide = mix(u.d2.rgb * 0.32, u.top.rgb * 0.5, 0.25) * (0.6 + 0.4 * day);
    let sandC = mix(u.d1.rgb, u.hor.rgb, 0.45) * (0.5 + 0.5 * day) + vec3f(0.03, 0.035, 0.05) * (1.0 - day);
    // on the dune face, the furrow it leaves: a lit lip above its path, a shadow below, fading behind it
    if (diag && y > h2) {
      let tr = step(0.0, d) * exp(-d * 2.6) * onSand * u.wm.y;
      let off = (y - line) / S;
      let lip = smoothstep(-0.009, -0.003, off) * smoothstep(0.002, -0.002, off);
      let shadow = smoothstep(-0.001, 0.003, off) * smoothstep(0.016, 0.006, off);
      c = mix(c, sandC * (1.0 + 0.4 * u.b.w), lip * tr * 0.55);
      c *= 1.0 - shadow * tr * 0.35;
    }
    // the back itself, banded, only where it has broken the surface
    let ring = 0.75 + 0.25 * smoothstep(0.1, 0.0, abs(fract(d * 55.0) - 0.5) - 0.38);
    let bodyM = inBody * smoothstep(back - 0.0015, back + 0.0015, y) * step(y, line + 0.002) * smoothstep(0.0005, 0.003, arch);
    var bc = hide * ring;
    bc += u.sun.rgb * 0.25 * smoothstep(back + 0.006 * S, back, y) * (0.3 + 0.7 * u.b.w);
    bc += vec3f(0.1, 0.12, 0.18) * smoothstep(back + 0.004 * S, back, y) * (1.0 - day);
    c = mix(c, bc, bodyM);
    // plates: tall swept-back blades, tallest mid-body, lit along their leading edges
    let pk = d * 17.0;
    let pi = floor(pk);
    let pf = fract(pk);
    let ps = clamp((pi / 17.0 - 0.015) / span, 0.0, 1.0);
    let ph = (0.017 + 0.03 * br) * S * (0.7 + 0.3 * step(0.5, fract(pi * 0.5)) + 0.15 * hash(vec2f(pi, 4.0))) * sin(ps * 3.14159) * u.wm.y * step(1.0, pi) * step(pi / 17.0, 0.015 + span) * onSand;
    let rise = (back - y) / max(ph, 0.0001);
    let edge = 0.55 - 0.5 * rise;
    let plateM = step(0.0, rise) * step(rise, 1.0) * smoothstep(edge + 0.04, edge - 0.04, pf) * smoothstep(0.0, 0.06, pf) * step(0.0005, ph);
    var pc = hide * 0.85 + u.sun.rgb * 0.3 * smoothstep(0.12, 0.0, pf) * (0.3 + 0.7 * u.b.w);
    pc += vec3f(0.05, 0.06, 0.09) * (1.0 - day);
    // starlight and moonlight catch the blade edges at night
    pc += vec3f(0.16, 0.19, 0.27) * smoothstep(0.15, 0.0, pf) * (1.0 - day) * (0.5 + 0.5 * u.mn.w);
    c = mix(c, pc, plateM);
    // sand thrown up ahead of the head and pouring off the back
    let hq = vec2f(d * 5.0, (line - y) * 22.0 / S);
    let plume = exp(-dot(hq, hq) * 0.9) * smoothstep(0.35, 0.8, fbm(vec2f(X * 60.0 + t * 3.0 * u.wm.z, y * 70.0 + t * 2.5))) * onSand;
    let pour = inBody * exp(-abs(y - back) * 400.0 / S) * step(back - 0.002, y) * step(y, line) * smoothstep(0.55, 0.85, fbm(vec2f(X * 90.0, y * 160.0 - t * 6.0))) * smoothstep(0.003, 0.01, arch);
    c = mix(c, sandC, clamp((plume * 0.85 + pour * 0.45) * step(y, line + 0.004), 0.0, 1.0) * u.wm.y);

    // the rider: a small figure crouched on a dune bike, kicking up a rooster tail of sand
    let gx = u.rd.x;
    let gy = select(dune(gx + o2, b2, 0.11, 0.6, 7.0) - wake(gx, t), u.wn.x + u.wn.y * (gx - u.wm.x), diag);
    let gOn = select(1.0, smoothstep(dune(gx + o2, b2, 0.11, 0.6, 7.0) - 0.004, dune(gx + o2, b2, 0.11, 0.6, 7.0) + 0.002, gy), diag);
    if (u.rd.y > 0.001) {
      let rs = 0.0105 * S;
      // lean with the ground: on the crest follow the dune's slope at the rider, across the face the path
      let ge = 0.004;
      let gsl = select((dune(gx + ge + o2, b2, 0.11, 0.6, 7.0) - wake(gx + ge, t) - dune(gx - ge + o2, b2, 0.11, 0.6, 7.0) + wake(gx - ge, t)) / (2.0 * ge), u.wn.y, diag);
      let fw = normalize(vec2f(1.0, clamp(gsl, -1.2, 1.2) * u.wm.z));
      let w0 = vec2f((X - gx) * u.wm.z, y - gy + 0.0015 * S * abs(sin(t * 17.0)));
      let q = vec2f(dot(w0, fw), fw.x * w0.y - fw.y * w0.x) / rs;
      var fig = min(length(q - vec2f(-0.75, -0.32)) - 0.32, length(q - vec2f(0.8, -0.3)) - 0.3);
      fig = min(fig, bx(q, vec2f(0.0, -0.68), vec2f(0.85, 0.16)));
      fig = min(fig, bx(q, vec2f(0.65, -0.95), vec2f(0.06, 0.3)));
      let ta = vec2f(-0.25, -0.85); let tb = vec2f(0.25, -1.45);
      let hh = clamp(dot(q - ta, tb - ta) / dot(tb - ta, tb - ta), 0.0, 1.0);
      fig = min(fig, length(q - ta - (tb - ta) * hh) - 0.2);
      fig = min(fig, length(q - vec2f(0.42, -1.7)) - 0.22);
      let figM = smoothstep(0.12, 0.0, fig) * u.rd.y * gOn;
      c = mix(c, hide * 0.7 + vec3f(0.04, 0.045, 0.06) * (1.0 - day), figM);
      // headlight after dark
      let hl = q - vec2f(1.0, -0.75);
      c += vec3f(1.0, 0.92, 0.75) * exp(-dot(hl, hl) * 6.0) * (1.0 - day) * u.rd.y * gOn;
      // rooster tail
      let tq = vec2f(q.x + 1.2, q.y + 0.6 + q.x * 0.35);
      let tail = exp(-max(-tq.x, 0.0) * 0.35) * step(tq.x, 0.0) * exp(-tq.y * tq.y / (0.3 + 0.12 * abs(tq.x)));
      c = mix(c, sandC, clamp(tail * smoothstep(0.35, 0.75, fbm(vec2f(X * 140.0 + t * 8.0 * u.wm.z, y * 140.0))), 0.0, 1.0) * 0.8 * u.rd.y * gOn);
    }
    // where the rider was caught: a column of sand thrown high, settling slowly
    if (u.rd.z > 0.001) {
      let bq2 = vec2f((X - gx) * 13.0 / (S * (1.0 + (gy - y) * 12.0)), (gy - y) * 11.0 / S - u.rd.z * 0.45);
      let burst = exp(-dot(bq2, bq2) * 1.2) * smoothstep(0.3, 0.7, fbm(vec2f(X * 50.0, y * 50.0 + t * 2.0)));
      c = mix(c, sandC, clamp(burst * 1.2 * u.rd.z * gOn * step(y, gy + 0.004), 0.0, 1.0));
    }
  }
  let h3 = dune(X + o3, b3, 0.15, 0.42, 13.0);
  if (y > h3) {
    c = layer(u.d3.rgb, X, y, h3, dune(X + o3 - e, b3, 0.15, 0.42, 13.0), dune(X + o3 + e, b3, 0.15, 0.42, 13.0), e, sunP, 1.0);
  }

  // night patrol: two small craft cross low over the dunes. Each searchlight is a dusty shaft through the air
  // that ends where it meets the sand, in a pool of light that lies flat on the middle dunes.
  if (u.ex.x > 0.001) {
    for (var i = 0; i < 2; i++) {
      let fi = f32(i);
      let dir = 1.0 - 2.0 * fi;
      let px = fract(t * (0.011 + 0.004 * fi) + 0.3 + 0.45 * fi);
      let cp = vec2f(mix(-0.3, aspect + 0.3, select(1.0 - px, px, i == 0)), hz - 0.13 - 0.05 * fi + sin(t * 0.6 + fi * 2.0) * 0.006);
      let r = vec2f(X, y) - cp;
      let ang = sin(t * 0.5 + fi * 1.7) * 0.5 + dir * 0.25;
      let bd = vec2f(sin(ang), cos(ang));
      var L = (b2 - 0.04 - cp.y) / bd.y;
      let gy = dune(cp.x + bd.x * L + o2, b2, 0.11, 0.6, 7.0) + 0.035;
      L = (gy - cp.y) / bd.y;
      let hp = cp + bd * L;
      let along = dot(r, bd);
      let perp = abs(r.x * bd.y - r.y * bd.x);
      let wdt = 0.005 + along * 0.15;
      let dust = 0.6 + 0.4 * fbm(vec2f(X * 9.0 - t * 0.4, y * 9.0 + t * 0.1));
      let shaft = smoothstep(wdt, wdt * 0.15, perp) * step(0.0, along) * smoothstep(L * 1.03, L * 0.88, along) * (0.3 + 0.7 * exp(-along * 5.0)) * dust;
      c += vec3f(0.7, 0.82, 1.0) * shaft * 0.24 * u.ex.x;
      let rx = 0.012 + L * 0.16;
      let pq = (vec2f(X, y) - hp) / vec2f(rx * 1.3, rx * 0.36);
      let onMid = smoothstep(h2 - 0.002, h2 + 0.004, y) * smoothstep(h3 + 0.002, h3 - 0.004, y);
      let grainy = 0.9 + 0.1 * fbm(vec2f(X * 40.0, y * 90.0));
      c += vec3f(0.76, 0.6, 0.42) * vec3f(0.85, 0.92, 1.0) * exp(-dot(pq, pq) * 1.5) * 1.35 * grainy * onMid * u.ex.x;
      c += vec3f(0.7, 0.82, 1.0) * exp(-dot(pq, pq) * 0.3) * 0.045 * ground * u.ex.x;
      let bq = vec2f(r.x * dir, r.y) / 0.02;
      let body = min(abs(bq.x) * 0.45 + abs(bq.y) * 1.7, abs(bq.x + 1.5) * 1.3 + abs(bq.y + 0.55) * 1.3) - 1.0;
      c = mix(c, vec3f(0.1, 0.11, 0.14), smoothstep(0.15, 0.0, body) * u.ex.x);
      c += vec3f(0.9, 0.95, 1.0) * (exp(-dot(r, r) * 30000.0) + exp(-dot(r, r) * 1500.0) * 0.12) * u.ex.x;
      let tl = r - vec2f(-0.034 * dir, -0.012);
      c += vec3f(1.0, 0.2, 0.12) * exp(-dot(tl, tl) * 60000.0) * step(0.0, sin(t * 5.0 + fi * 2.0)) * u.ex.x;
    }
  }

  // sand lifting off the near crests, and grains carried on the wind
  let lift = smoothstep(0.55, 1.0, fbm(vec2f(X * 7.0 - t * 1.6, y * 60.0))) * exp(-abs(y - h3) * 34.0);
  c += mix(u.hor.rgb, u.sun.rgb, 0.5) * lift * 0.16;
  let gq = vec2f(X * 36.0 - t * 1.1, y * 36.0 + sin(X * 4.0 + t * 0.7) * 0.6);
  let gc = floor(gq);
  let grain = step(0.93, hash(gc)) * smoothstep(0.12, 0.0, length(fract(gq) - vec2f(hash(gc + 3.1), hash(gc + 5.7))));
  c += mix(u.hor.rgb, vec3f(1.0), 0.4) * grain * 0.22 * (0.4 + 0.6 * u.b.w) * smoothstep(hz - 0.18, hz + 0.04, y);

  // haze on the horizon, the sun's glow over everything, film grain, a soft vignette
  c = mix(c, u.hor.rgb, exp(-abs(y - hz) * 16.0) * 0.18);
  c += u.sun.rgb * exp(-d * 3.0) * 0.12 * u.b.w;
  // a long flare along the horizon while the sun is low
  let low = 1.0 - smoothstep(2.0, 14.0, abs(u.c.y));
  c += u.sun.rgb * exp(-abs(y - sunP.y) * 38.0) * exp(-abs(X - sunP.x) * 1.4) * 0.22 * low * u.b.w;
  c += (hash(pos.xy + fract(t) * 91.7) - 0.5) * 0.03;
  let v = uv - vec2f(0.5, 0.45);
  c *= 1.0 - dot(v, v) * 0.35;
  return vec4f(clamp(c, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

  var adapter, device;
  try {
    adapter = await navigator.gpu.requestAdapter({ powerPreference: "low-power" });
    if (!adapter) return;
    device = await adapter.requestDevice();
  } catch (e) { return; }
  var ctx = canvas.getContext("webgpu");
  if (!ctx) return;
  var format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device: device, format: format, alphaMode: "opaque" });

  var module = device.createShaderModule({ code: WGSL });
  if (module.getCompilationInfo) {
    var info = await module.getCompilationInfo();
    var errs = info.messages.filter(function (m) { return m.type === "error"; });
    if (errs.length) { console.warn("Fintlock desert shader:", errs.map(function (m) { return m.lineNum + ": " + m.message; }).join("\n")); return; }
  }
  var pipeline;
  try {
    pipeline = await device.createRenderPipelineAsync({
      layout: "auto",
      vertex: { module: module, entryPoint: "vs" },
      fragment: { module: module, entryPoint: "fs", targets: [{ format: format }] },
      primitive: { topology: "triangle-list" }
    });
  } catch (e) { console.warn("Fintlock desert pipeline:", e); return; }
  var ubuf = device.createBuffer({ size: 272, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  var bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }] });

  // Size: device pixels, capped, and scaled down if this machine can't keep up.
  var dpr = Math.min(window.devicePixelRatio || 1, 1.5), scale = 1;
  function resize() {
    var r = host.getBoundingClientRect();
    var w = Math.max(1, Math.round(r.width * dpr * scale)), h = Math.max(1, Math.round(r.height * dpr * scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  resize();
  if (window.ResizeObserver) new ResizeObserver(function () { resize(); if (!running) frame(performance.now()); }).observe(host);

  // Inputs: the sky from site.js, the pointer over the hero, how far the hero has scrolled away.
  var st = Sky.get(), ptr = 0, ptrT = 0;
  Sky.on(function (s) { st = s; if (!running) frame(performance.now()); });
  host.addEventListener("pointermove", function (e) {
    var r = host.getBoundingClientRect();
    ptrT = ((e.clientX - r.left) / r.width) * 2 - 1;
  });
  host.addEventListener("pointerleave", function () { ptrT = 0; });

  var started = false, t0 = performance.now(), last = 0, slow = 0, frames = 0;
  function frame(now) {
    if (!st) return;
    var r = host.getBoundingClientRect();
    ptr += (ptrT - ptr) * 0.04;
    fill(st, (now - t0) / 1000, canvas.width, canvas.height, Math.max(0, Math.min(1, -r.top / Math.max(1, r.height))), ptr, reduce);
    device.queue.writeBuffer(ubuf, 0, U);
    var enc = device.createCommandEncoder();
    var pass = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bind);
    pass.draw(3);
    pass.end();
    device.queue.submit([enc.finish()]);
    if (!started) {
      started = true;
      // Reveal after the frame has had two display refreshes to land, so the fade never shows a blank canvas.
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          host.classList.add("gpu-on");
          var label = host.querySelector("[data-engine]");
          if (label) label.hidden = false;
          window.dispatchEvent(new CustomEvent("fl:engine", { detail: "WebGPU" }));
        });
      });
    }
    // Adaptive resolution: if frames keep running long, render fewer pixels.
    if (last) {
      var dt = now - last;
      if (dt > 26 && dt < 200) slow++; else slow = Math.max(0, slow - 1);
      if (++frames > 30 && slow > 20 && scale > 0.55) { scale *= 0.8; slow = 0; frames = 0; resize(); }
    }
    last = now;
  }

  // Run only while the hero is on screen and the tab is visible; one still frame when motion is reduced.
  var running = false, visible = true, raf = 0;
  function loop(now) { frame(now); raf = requestAnimationFrame(loop); }
  function update() {
    var go = visible && !document.hidden && !reduce;
    if (go && !running) { running = true; last = 0; raf = requestAnimationFrame(loop); }
    else if (!go && running) { running = false; cancelAnimationFrame(raf); }
  }
  if (window.IntersectionObserver) new IntersectionObserver(function (en) { visible = en[0].isIntersecting; update(); }).observe(host);
  document.addEventListener("visibilitychange", update);
  frame(performance.now());
  update();

  device.lost.then(function () {
    running = false; cancelAnimationFrame(raf);
    host.classList.remove("gpu-on");
    var label = host.querySelector("[data-engine]");
    if (label) label.hidden = true;
    window.dispatchEvent(new CustomEvent("fl:engine", { detail: "CSS" }));
  });
})();
