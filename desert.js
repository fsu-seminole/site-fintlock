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
  var U = new Float32Array(64);
  function put(i, c) { U[i] = c[0]; U[i + 1] = c[1]; U[i + 2] = c[2]; U[i + 3] = 1; }
  // The catch, timed along the path the head actually travels: over the sand to where it breaks out (sA), round
  // a half circle of radius lr through the air to where it goes back in (sB), then on under the sand. The head
  // loses speed climbing and gets it back falling, 2.4 s from sand to sand, then the body runs through at its
  // cruise. On narrow screens, where a pass is slow, it picks up speed for the catch so the timing matches. ts[i] is when the head reaches i * ds.
  var CT = null;
  function catchTable(asp, L, catchP, lr, span) {
    if (CT && CT.asp === asp) return CT;
    var v0 = L / 20, vc = Math.max(v0, 0.09), sA = L * catchP - lr, sB = sA + Math.PI * lr, sEnd = L + (Math.PI - 2) * lr;
    // how much it slows over the top (dip), found so that the arc takes 2.4 s
    var dip = 0.5, lo = 0, hi = 0.9, j, q;
    for (j = 0; j < 20; j++) {
      dip = (lo + hi) / 2; q = Math.sqrt(1 - dip * dip);
      if (lr / vc * (2 / q) * (Math.PI / 2 + Math.atan(dip / q)) < 2.4) lo = dip; else hi = dip;
    }
    var n = 600, ds = sEnd / n, ts = new Float32Array(n + 1), tt = 0, i;
    var sm = function (a, b, x) { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
    for (i = 0; i < n; i++) {
      var s = (i + 0.5) * ds, v = v0 + (vc - v0) * sm(sA - 0.25, sA - 0.03, s) * (1 - sm(sB, sB + span * 0.7, s));
      if (s > sA && s < sB) v *= 1 - dip * Math.sin((s - sA) / lr);
      tt += ds / v; ts[i + 1] = tt;
    }
    CT = { asp: asp, sA: sA, sB: sB, ds: ds, n: n, ts: ts, T: tt };
    CT.at = function (time) {
      if (time >= tt) return sEnd;
      var lo = 0, hi = n;
      while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (ts[mid] <= time) lo = mid; else hi = mid; }
      return (lo + (time - ts[lo]) / (ts[hi] - ts[lo])) * ds;
    };
    var k = Math.min(n - 1, Math.floor(sB / ds));
    CT.tLand = ts[k] + (sB / ds - k) * (ts[k + 1] - ts[k]);
    k = Math.floor(sA / ds);
    CT.tOut = ts[k] + (sA / ds - k) * (ts[k + 1] - ts[k]);
    CT.v0 = v0;
    return CT;
  }
  function fill(st, t, w, h, scr, ptr, still) {
    var m = st.mobile;
    U[0] = w; U[1] = h; U[2] = still ? 40 : t; U[3] = st.hz;
    U[4] = st.x; U[5] = st.y; U[6] = (m ? 0.075 : 0.13) * st.scale; U[7] = st.glow;
    U[8] = st.stars; U[9] = st.elev; U[10] = scr; U[11] = ptr;
    put(12, st.c.top); put(16, st.c.mid); put(20, st.c.low); put(24, st.c.hor);
    put(28, st.c.d1); put(32, st.c.d2); put(36, st.c.d3); put(40, st.c.sun);
    // The freighter: about every two minutes it resolves out of the high haze close to where it will hang: first a
    // pale shape barely darker than the sky, then slowly solid. It holds station, then
    // sinks back into the haze the same way. fa is how far it has come out of the haze (0 to 1).
    var fx = 0, fy = 0, fa = 0, fs = 1, hx = m ? 0.55 : 0.6, hy = m ? 0.25 : 0.21, k;
    if (!still) {
      var tau = (t + 120) % 130;
      if (tau < 110) {
        k = Math.max(0, Math.min(1, tau / 26, (110 - tau) / 26));
        fa = k * k * k * (k * (k * 6 - 15) + 10);
        // it comes out of the haze just short of where it will hang and creeps the last little way, slower and
        // slower, over most of a minute; when it leaves it creeps on the same way as it fades
        var cr = Math.max(0, 1 - tau / 50), lv = Math.max(0, (tau - 84) / 26);
        fx = hx - 0.045 * cr * cr * cr + 0.045 * lv * lv * lv; fy = hy + Math.sin(tau * 0.3) * 0.003;
      }
    }
    U[44] = fx; U[45] = fy; U[46] = fa; U[47] = (m ? 0.17 : 0.25) * fs;
    U[48] = st.moon.x; U[49] = st.moon.y; U[50] = st.moon.k; U[51] = st.moon.vis;
    U[52] = still ? 0 : st.patrol; U[53] = m ? 0.04 : 0.055;
    // The burrower: one pass every 40 s, on screen for 20 of them (half the time), running along the crest
    // of the middle dunes, alternating direction. Somewhere mid-pass its back arches clear of the sand.
    var wx = 0, wa = 0, wd = 1, wb = 0, rx = 0, ra = 0, rb = 0, lk = -100, wc = 0, wxc = 0, wx0;
    if (!still) {
      var wt = t + 10, cyc = Math.floor(wt / 40), ph = wt % 40, asp = w / h;
      var x0 = -0.2, x1 = asp + 0.2, L = x1 - x0, catchP = 0.62, lr = 0.045, span = 0.4 * Math.max(0.6, Math.min(1, asp / 1.2));
      var rnd = function (n) { return (((Math.sin(cyc * 12.9898 + n * 78.233) * 43758.5453) % 1) + 1) % 1; };
      // a rider on a dune bike races ahead of it, a little slower than it. A coin toss per pass: with a
      // big enough head start they ride out of sight before it closes the gap; with a small one it
      // catches them. Its head leaves the sand behind them, follows a half circle (radius lr, fixed on the
      // dune at wxc) over and down onto them, and the whole body pours through that same arc after it.
      var caught = rnd(1) < 0.5, ct = caught ? catchTable(asp, L, catchP, lr, span) : null, dur = caught ? ct.T : 20;
      if (ph < dur) {
        var p = ph / 20, bc = 0.35 + 0.3 * rnd(0), g;
        wa = Math.min(1, ph / 2, (dur - ph) / 2);
        wd = cyc % 2 ? -1 : 1;
        wx0 = function (dist) { return wd > 0 ? x0 + dist : x1 - dist; };   // distance over the ground from the start
        if (caught) {
          var s = ct.at(ph), sA = ct.sA, sB = ct.sB, th = (s - sA) / lr;
          lk = th;
          wx = wx0(s < sA ? s : s < sB ? sA + lr - lr * Math.cos(th) : s - sB + sA + 2 * lr);
          wxc = wx0(sA + lr);
          // the rider, worked back from the moment the mouth lands on them: cruising, then bogging down as the
          // sand starts to heave (1.2 s before the head breaks out just behind them), then barely moving
          var tl = ct.tLand - ct.tOut, tau = Math.max(0, ct.tLand - ph), ve = 0.012, vb = 2 * (2 * lr - 0.04) / tl - ve, vr = Math.max(vb, 0.9 * ct.v0), R = sA + 2 * lr;
          if (tau < tl) R -= ve * tau + (vb - ve) * tau * tau / (2 * tl);
          else {
            var xt = Math.min(tau - tl, 1.2);
            R -= 2 * lr - 0.04 + vb * xt + (vr - vb) * xt * xt / 2.4 + vr * Math.max(0, tau - tl - 1.2);
          }
          rx = wx0(R);
          var fade = (th - (Math.PI - 0.25)) / 0.2; fade = Math.max(0, Math.min(1, fade));
          ra = wa * (1 - fade * fade * (3 - 2 * fade));
          // sand goes up the instant the mouth lands, then hangs and settles
          var ta = ph - ct.tLand;
          rb = ta > 0 ? (1 - Math.exp(-ta / 0.07)) * Math.exp(-ta / 1.4) : 0;
          bc = 9;   // no separate hump on this pass: the arc is the breach
        } else { wx = wx0(L * p); g = 0.55 - 0.2 * p; rx = wx + g * wd; ra = wa; }
        var bq = (p - bc) / 0.11;
        wb = Math.abs(bq) < 1 ? Math.pow(Math.cos(bq * Math.PI / 2), 2) : 0;
        // the hump stays put on the dune while the body pours through it, so it runs head to tail
        wc = Math.max(0, Math.min(1, (bq + 1) / 2));
      }
    }
    U[54] = wc; U[55] = wxc;
    U[56] = wx; U[57] = wa; U[58] = wd; U[59] = wb;
    U[60] = rx; U[61] = ra; U[62] = rb; U[63] = lk;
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
  ex: vec4f,   // night patrol, moon radius, where along the burrower's body the hump is (0 head, 1 tail), x of the middle of the catch arc
  wm: vec4f,   // burrower head x (screen units), presence, direction (+1 right), breach
  rd: vec4f,   // rider x, presence, sand burst where the rider was caught, how far round the catch arc the head is (radians; -100 = no catch)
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

// The hauler, as a real solid: a hollow, flattened, tapering tube (an elliptical cone, three times as wide as it
// is deep, half as big at the far end), hanging level and turned 48 degrees toward us, seen side-on (1 degree below), so
// its mouth shows as a wide, flat, level ellipse.
// One sample: where a straight line into the screen at q (the ship's own screen units) meets it, and how that
// spot is lit. Returns colour and whether anything was hit.
fn hauler(q: vec2f, L: vec3f, sunC: vec3f, sky: vec3f, day: f32) -> vec4f {
  let XS = vec3f(0.7428, 0.0261, 0.6690);   // across its width, in screen space (x right, y down, z away from us)
  let YS = vec3f(0.0194, -0.9997, 0.0175);   // up through its thin axis
  let ZS = vec3f(0.6693, 0.0000, -0.7430);   // along its length, toward the open mouth
  let ia = vec2f(1.0 / 0.62, 1.0 / 0.2);
  let h = 1.45;
  let k0 = 0.75;
  let k1 = 0.1724;
  let ov = vec3f(q, -20.0);
  let o = vec3f(dot(ov, XS), dot(ov, YS), dot(ov, ZS));
  let dd = vec3f(XS.z, YS.z, ZS.z);
  let so = k0 + k1 * o.z;
  let A = dot(dd.xy * ia, dd.xy * ia) - k1 * k1 * dd.z * dd.z;
  let B = 2.0 * (dot(o.xy * ia, dd.xy * ia) - so * k1 * dd.z);
  let C = dot(o.xy * ia, o.xy * ia) - so * so;
  let disc = B * B - 4.0 * A * C;
  if (disc < 0.0) { return vec4f(0.0); }
  let sq = sqrt(disc);
  let t1 = (-B - sq) / (2.0 * A);
  let t2 = (-B + sq) / (2.0 * A);
  let z1 = o.z + t1 * dd.z;
  let z2 = o.z + t2 * dd.z;
  if (z1 < -h || z2 > h) { return vec4f(0.0); }
  var p = o + t1 * dd;
  var kind = 0.0;   // 0 outer hull, 1 the rim of the mouth, 2 the inside wall
  var lip = 0.0;    // across the rim: 0 at its inner edge, 1 at its outer edge
  if (z1 > h) {
    let pm = o + (h - o.z) / dd.z * dd;
    let pr = length(pm.xy * ia);
    if (pr > 0.94) { p = pm; kind = 1.0; lip = smoothstep(0.94, 1.0, pr); }
    else if (z2 < -h) { return vec4f(0.0); }   // clean through both open ends
    else { p = o + t2 * dd; kind = 2.0; }
  }
  var n = normalize(vec3f(p.x * ia.x * ia.x, p.y * ia.y * ia.y, -k1 * (k0 + k1 * p.z)));
  if (kind > 1.5) { n = -n; }
  // the rim is a rounded lip, so it turns from facing out of the mouth to facing outward
  if (kind > 0.5 && kind < 1.5) { n = normalize(mix(vec3f(0.0, 0.0, 1.0), n, lip * 0.85)); }
  let nv = XS * n.x + YS * n.y + ZS * n.z;
  let upv = -dot(nv, YS);   // +1 facing the ground, -1 facing the sky
  let nt = 1.0 - day;
  // hard light from the sun wherever it is (mostly behind it, so it is a dark mass with lit edges), a little sky
  // from above, the sand's glow on its belly, and at night a cold light from high behind
  var col = sky * (0.1 + 0.09 * (0.5 - 0.5 * upv)) + u.d1.rgb * 0.1 * (0.5 + 0.5 * upv) * day;
  let lam = max(dot(nv, L), 0.0);
  // sunlight does not reach far inside; on the hull it also draws a hard bright line where the surface turns away
  col += sunC * 0.6 * lam * select(1.0, 0.08, kind > 1.5);
  col += sunC * 0.5 * pow(1.0 - abs(nv.z), 4.0) * lam * step(kind, 0.5);
  col += vec3f(0.045, 0.055, 0.085) * nt * (0.6 - 0.4 * upv);
  col += vec3f(0.3, 0.36, 0.52) * nt * (0.6 + 0.4 * u.mn.w) * pow(max(dot(nv, normalize(vec3f(0.35, -0.75, 0.3))), 0.0), 1.5);
  // plating in staggered courses, weathered
  let th = atan2(p.y * ia.y, p.x * ia.x);
  let row = th * 4.5;
  let cl = p.z * 9.0 + 0.5 * floor(row);
  let seam = max(smoothstep(0.42, 0.5, abs(fract(cl) - 0.5)), smoothstep(0.4, 0.5, abs(fract(row) - 0.5)));
  col *= (1.0 - 0.25 * seam * step(kind, 0.5) * min(lam * 3.0, 1.0)) * (0.7 + 0.6 * fbm(vec2f(p.z * 6.0, th * 5.0)));
  // a few stepped ridges round the blunt far end
  col *= 1.0 - 0.3 * step(0.7, fract(p.z * 7.0)) * step(p.z, -h + 0.4) * step(kind, 0.5);
  if (kind > 1.5) { col = col * mix(0.03, 0.18, smoothstep(-h, h, p.z)) + sky * 0.04 * smoothstep(h - 0.5, h, p.z); }
  // the rim stays just visible all round, and the arc of it that faces the light flashes
  if (kind > 0.5 && kind < 1.5) { col += sky * 0.13 + vec3f(0.075, 0.09, 0.13) * nt + sunC * 1.2 * pow(lam, 3.0) + vec3f(0.3, 0.36, 0.52) * nt * (0.6 + 0.4 * u.mn.w) * pow(max(dot(nv, normalize(vec3f(0.35, -0.75, 0.3))), 0.0), 2.0); }
  // its far end is a long way farther off than its near end
  col = mix(col, sky, 0.26 * (1.0 - (p.z + h) / (2.0 * h)));
  return vec4f(col, 1.0);
}

// How much the catch arc is in play: 0 with no catch, rising as the head climbs out, gone once the tail is under.
fn arcOn() -> f32 {
  let span = 0.4 * clamp(u.a.x / u.a.y / 1.2, 0.6, 1.0);
  return smoothstep(0.3, 1.2, u.rd.w) * (1.0 - smoothstep(3.1416, 3.6, u.rd.w - span / 0.045));
}
// How far the burrower lifts the middle dunes at x: a swell ahead of the head, a long rolling trail behind it.
fn wake(x: f32, t: f32) -> f32 {
  if (u.wm.y < 0.001) { return 0.0; }
  let d = (u.wm.x - x) * u.wm.z;
  let front = exp(-d * d / 0.0004);
  // slow, heavy bulges roll back along the ridge; ahead of the head the sand trembles before it lifts
  let trail = exp(-max(d, 0.0) * 3.2) * (0.72 + 0.28 * sin(d * 24.0 - t * 1.5)) * smoothstep(-0.03, 0.02, d);
  let tremor = exp(min(d, 0.0) * 14.0) * step(d, 0.0) * 0.06 * sin(d * 120.0 + t * 9.0);
  // while it is arcing through the air at the catch, the sand between where it leaves and re-enters lies flat
  let flat = arcOn() * (1.0 - smoothstep(0.036, 0.05, abs(x - u.ex.w)));
  return 0.019 * u.wm.y * (max(front, trail) + tremor) * (1.0 - flat);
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

  // a vast hauler holding station high over the desert (see hauler() above), four samples a pixel for clean edges.
  // It is so high that it still catches the sun for a while after the ground has gone dark.
  if (u.fr.z > 0.001) {
    let fc = vec2f(u.fr.x * aspect, u.fr.y);
    let fq = (vec2f(X, y) - fc) / u.fr.w;
    let px = 1.0 / (res.y * u.fr.w);
    let day = smoothstep(-6.0, 10.0, u.c.y);
    let nt = 1.0 - day;
    let sky = skyAt(y, hz);
    let warm = vec3f(1.0, 0.6, 0.3);
    var ship = 0.0;
    if (abs(fq.x) < 2.0 && abs(fq.y) < 0.8) {
      let L = normalize(vec3f(sunP - fc, 0.3));
      let sunC = u.sun.rgb * smoothstep(-11.0, -8.0, u.c.y) * (1.0 + 0.6 * nt);
      let acc = hauler(fq + vec2f(0.125, 0.375) * px, L, sunC, sky, day) + hauler(fq + vec2f(-0.375, 0.125) * px, L, sunC, sky, day)
              + hauler(fq + vec2f(0.375, -0.125) * px, L, sunC, sky, day) + hauler(fq + vec2f(-0.125, -0.375) * px, L, sunC, sky, day);
      ship = acc.a * 0.25;
      // there is air between us and all of it
      var sc = mix(acc.rgb / max(acc.a, 0.001), sky, 0.06 + 0.14 * day);
      // coming out of the haze: it blots out the stars early, as a shape of almost the sky's own colour, then darkens
      sc = mix(sky * 0.97, sc, u.fr.z * u.fr.z);
      c = mix(c, sc, ship * smoothstep(0.0, 0.35, u.fr.z));
      // the sun's glare still spills over it when it passes in front
      c += u.sun.rgb * exp(-d * 5.5) * 0.28 * u.b.w * ship * u.fr.z * u.fr.z;
    }
    // unloading: every half minute a dozen or so small craft leave its mouth one after another, no more than points
    // of light at this distance, and sink slowly toward the desert, spreading and fading out as they near it
    if (fq.x > 0.5 && fq.x < 3.2 && fq.y > -0.4 && fq.y < 2.4) {
      let wave = fract(t / 30.0) * 30.0;
      for (var i = 0; i < 13; i++) {
        let fi = f32(i);
        let h1 = hash(vec2f(fi, 3.7));
        let h2 = hash(vec2f(fi, 9.1));
        let h3 = hash(vec2f(fi, 15.3));
        let fp = clamp((wave - h1 * 4.5) / (20.0 + 5.0 * h2), 0.0, 1.0);
        let out = 1.0 - exp(-1.6 * fp);
        let fall = pow(fp, 1.5);
        let ep = vec2f(0.84 + 0.2 * h2 + (0.3 + 0.35 * h3) * out + (h2 - 0.3) * 0.5 * fp, (h3 - 0.5) * 0.14 + 0.05 * out + (1.3 + 0.6 * h1) * fall);
        let ev = normalize(vec2f((0.3 + 0.35 * h3) * 1.6 * exp(-1.6 * fp) + (h2 - 0.3) * 0.5, 0.08 * exp(-1.6 * fp) + (1.3 + 0.6 * h1) * 1.5 * sqrt(fp)));
        let er = (fq - ep) / px;
        let eq = vec2f(er.x * ev.x + er.y * ev.y, -er.x * ev.y + er.y * ev.x);
        let on = smoothstep(0.0, 0.04, fp) * (1.0 - smoothstep(0.45, 1.0, fp)) * u.fr.z * smoothstep(0.985, 1.0, u.fr.z);
        // a bright point with a short faint streak behind it, so it reads as something moving, not a star
        let glow = exp(-dot(eq, eq) * 0.6) + 0.4 * exp(-eq.y * eq.y * 0.8) * smoothstep(-8.0, 0.0, eq.x) * step(eq.x, 0.0);
        c = mix(c, sky * 0.45, clamp(glow, 0.0, 1.0) * 0.5 * day * on);
        c += vec3f(1.0, 0.82, 0.6) * glow * (0.8 + 0.5 * nt) * (0.8 + 0.2 * sin(t * 3.0 + fi * 2.4)) * on;
      }
    }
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

  // the burrower: something long moving under the middle dunes, mostly just a travelling ridge of sand. Now and
  // then its smooth, ringed back arches clear. Sand sprays off the head.
  if (u.wm.y > 0.001) {
    let line = h2;
    let d = (u.wm.x - X) * u.wm.z;
    let br = u.wm.w;
    let span = 0.4 * clamp(aspect / 1.2, 0.6, 1.0);
    let s01 = clamp((d - 0.015) / span, 0.0, 1.0);
    let inBody = step(0.015, d) * step(d, 0.015 + span);
    let arch = (0.002 * sin(s01 * 3.14159) + 0.036 * br * exp(-pow((s01 - u.ex.z) / 0.3, 2.0)) * smoothstep(0.0, 0.1, s01) * smoothstep(1.0, 0.85, s01)) * u.wm.y;
    let back = line - arch;
    let day = smoothstep(-6.0, 10.0, u.c.y);
    let hide = mix(u.d2.rgb * 0.32, u.top.rgb * 0.5, 0.25) * (0.6 + 0.4 * day);
    let sandC = mix(u.d1.rgb, u.hor.rgb, 0.45) * (0.5 + 0.5 * day) + vec3f(0.03, 0.035, 0.05) * (1.0 - day);
    // the back itself, banded, only where it has broken the surface
    let ring = 0.75 + 0.25 * smoothstep(0.1, 0.0, abs(fract(d * 55.0) - 0.5) - 0.38);
    let bodyM = inBody * smoothstep(back - 0.0015, back + 0.0015, y) * step(y, line + 0.002) * smoothstep(0.0005, 0.003, arch);
    var bc = hide * ring;
    bc += u.sun.rgb * 0.25 * smoothstep(back + 0.006, back, y) * (0.3 + 0.7 * u.b.w);
    bc += vec3f(0.1, 0.12, 0.18) * smoothstep(back + 0.004, back, y) * (1.0 - day);
    c = mix(c, bc, bodyM);
    // loose sand sliding down the dune face from the ridge it leaves behind
    let slide = smoothstep(0.5, 0.85, fbm(vec2f(X * 70.0, (y - line) * 40.0 - t * 1.5))) * smoothstep(line, line + 0.004, y) * exp(-(y - line) * 45.0);
    c = mix(c, sandC, slide * exp(-max(d, 0.0) * 3.2) * step(0.0, d) * 0.3 * u.wm.y);
    // sand thrown up ahead of the head and pouring off the back
    let hq = vec2f(d * 5.0, (line - y) * 22.0);
    let plume = exp(-dot(hq, hq) * 0.9) * smoothstep(0.35, 0.8, fbm(vec2f(X * 60.0 + t * 3.0 * u.wm.z, y * 70.0 + t * 2.5)));
    let pour = inBody * exp(-abs(y - back) * 400.0) * step(back - 0.002, y) * step(y, line) * smoothstep(0.55, 0.85, fbm(vec2f(X * 90.0, y * 160.0 - t * 6.0))) * smoothstep(0.003, 0.01, arch);
    c = mix(c, sandC, clamp((plume * 0.85 * (1.0 - arcOn() * (1.0 - smoothstep(0.045, 0.06, abs(X - u.ex.w)))) + pour * 0.45) * step(y, line + 0.004), 0.0, 1.0) * u.wm.y);

    // the rider: a small figure crouched on a dune bike, kicking up a rooster tail of sand
    let gx = u.rd.x;
    let gy = dune(gx + o2, b2, 0.11, 0.6, 7.0) - wake(gx, t);
    if (u.rd.y > 0.001) {
      let rs = 0.0105;
      // lean with the ground: follow the dune's slope under the bike
      let ge = 0.004;
      let gsl = (dune(gx + ge + o2, b2, 0.11, 0.6, 7.0) - wake(gx + ge, t) - dune(gx - ge + o2, b2, 0.11, 0.6, 7.0) + wake(gx - ge, t)) / (2.0 * ge);
      let fw = normalize(vec2f(1.0, clamp(gsl, -1.2, 1.2) * u.wm.z));
      let w0 = vec2f((X - gx) * u.wm.z, y - gy + 0.0015 * abs(sin(t * 17.0)));
      let q = vec2f(dot(w0, fw), fw.x * w0.y - fw.y * w0.x) / rs;
      var fig = min(length(q - vec2f(-0.75, -0.32)) - 0.32, length(q - vec2f(0.8, -0.3)) - 0.3);
      fig = min(fig, bx(q, vec2f(0.0, -0.68), vec2f(0.85, 0.16)));
      fig = min(fig, bx(q, vec2f(0.65, -0.95), vec2f(0.06, 0.3)));
      let ta = vec2f(-0.25, -0.85); let tb = vec2f(0.25, -1.45);
      let hh = clamp(dot(q - ta, tb - ta) / dot(tb - ta, tb - ta), 0.0, 1.0);
      fig = min(fig, length(q - ta - (tb - ta) * hh) - 0.2);
      fig = min(fig, length(q - vec2f(0.42, -1.7)) - 0.22);
      let figM = smoothstep(0.12, 0.0, fig) * u.rd.y;
      c = mix(c, hide * 0.7 + vec3f(0.04, 0.045, 0.06) * (1.0 - day), figM);
      // headlight after dark
      let hl = q - vec2f(1.0, -0.75);
      c += vec3f(1.0, 0.92, 0.75) * exp(-dot(hl, hl) * 6.0) * (1.0 - day) * u.rd.y;
      // rooster tail
      let tq = vec2f(q.x + 1.2, q.y + 0.6 + q.x * 0.35);
      let tail = exp(-max(-tq.x, 0.0) * 0.35) * step(tq.x, 0.0) * exp(-tq.y * tq.y / (0.3 + 0.12 * abs(tq.x)));
      c = mix(c, sandC, clamp(tail * smoothstep(0.35, 0.75, fbm(vec2f(X * 140.0 + t * 8.0 * u.wm.z, y * 140.0))), 0.0, 1.0) * 0.8 * u.rd.y);
    }
    // where the rider was caught: a column of sand thrown high, settling slowly
    if (u.rd.z > 0.001) {
      let bq2 = vec2f((X - gx) * 13.0 / (1.0 + (gy - y) * 12.0), (gy - y) * 11.0 - u.rd.z * 0.45);
      let burst = exp(-dot(bq2, bq2) * 1.2) * smoothstep(0.3, 0.7, fbm(vec2f(X * 50.0, y * 50.0 + t * 2.0)));
      c = mix(c, sandC, clamp(burst * 1.2 * u.rd.z * step(y, gy + 0.004), 0.0, 1.0));
    }
    // the catch: the head rears out of the sand behind the rider, mouth wide open, arcs over and comes down on
    // them. The arc stays where it is on the dune and the whole body pours through it, head to tail.
    if (u.rd.w > -1.0) {
      let lr = 0.045;
      let lt = 0.02;
      let xc = u.ex.w;
      let lph = u.rd.w;
      let lpt = lph - span / lr;
      // once the head is back under, the arch settles lower as the rest of the body runs through it
      let through = clamp((lph - 3.1416) * lr / span, 0.0, 1.0);
      let lq = vec2f((X - xc) * u.wm.z, dune(xc + o2, b2, 0.11, 0.6, 7.0) - y + 0.012 + 0.02 * smoothstep(0.3, 1.0, through));
      var la = atan2(lq.y, -lq.x);
      if (la < -1.5708) { la += 6.28318; }
      let rho = length(lq) - lr;
      let tau = (la - lph) * lr;
      // thickest behind the head, slimmer toward the tail, closing to a point at the very end
      let lw = lt * (1.0 + 0.2 * smoothstep(-0.025, 0.0, tau)) * mix(1.0, 0.62, smoothstep(0.45, 1.0, -tau / span)) * sqrt(smoothstep(0.0, 1.2, la - lpt));
      let la1 = 1.5 / res.y;
      let above = smoothstep(line + 0.003, line, y) * u.wm.y;
      let tube = smoothstep(la1, -la1, abs(rho) - lw) * smoothstep(la1, -la1, tau) * step(-0.7, la) * step(lpt, la);
      var lc = hide * (0.75 + 0.25 * smoothstep(0.1, 0.0, abs(fract((la - lph) * 2.6) - 0.5) - 0.38)) * (0.7 + 0.45 * smoothstep(-lt, lt, rho));
      lc += u.sun.rgb * 0.25 * smoothstep(lw - 0.007, lw, rho) * (0.3 + 0.7 * u.b.w);
      lc += vec3f(0.1, 0.12, 0.18) * smoothstep(lw - 0.005, lw, rho) * (1.0 - day);
      c = mix(c, lc, tube * above);
      // the open end: a pale lip, a dark throat, and a ring of long thin teeth pointing in toward it
      let open = 0.66 * smoothstep(0.0, 1.0, lph);
      let mv = vec2f(rho / (lt * 1.25), tau / (lt * max(open, 0.01)));
      let me = length(mv);
      let lipM = smoothstep(1.0 + la1 * 40.0, 1.0 - la1 * 40.0, me) * step(-0.7, la) * step(0.02, open);
      c = mix(c, hide * 1.5 + u.sun.rgb * 0.12 * u.b.w + vec3f(0.07, 0.08, 0.11) * (1.0 - day), lipM * above);
      c = mix(c, mix(hide * 0.12, vec3f(0.1, 0.03, 0.02), 0.35 * day) * smoothstep(0.0, 0.8, me), smoothstep(0.8, 0.72, me) * lipM * above);
      let tk = fract(atan2(mv.y, mv.x) * 2.5465);
      let tooth = smoothstep(0.5, 0.2, abs(tk - 0.5) / max(1.0 - (0.8 - me) / 0.5, 0.01)) * step(me, 0.8) * step(0.3, me);
      c = mix(c, mix(hide * 2.2, vec3f(0.85, 0.8, 0.7), 0.45 + 0.3 * day), tooth * lipM * above);
      // sand thrown up where it leaves the dune and, once the head is back under, where it goes in
      let side = (X - xc) * u.wm.z;
      let fq = vec2f((abs(side) - lr) * 26.0, (line - y) * 20.0 - 0.3);
      let spray = exp(-dot(fq, fq)) * smoothstep(0.35, 0.75, fbm(vec2f(X * 70.0, y * 70.0 + t * 3.0))) * select(smoothstep(-0.5, 0.2, lph) * (1.0 - smoothstep(0.0, 0.5, lpt)), smoothstep(2.6, 3.3, lph) * (1.0 - smoothstep(3.1416, 3.5, lpt)), side > 0.0);
      c = mix(c, sandC, clamp(spray * 0.8 * above, 0.0, 1.0));
    }
  }
  let h3 = dune(X + o3, b3, 0.15, 0.42, 13.0);
  if (y > h3) {
    c = layer(u.d3.rgb, X, y, h3, dune(X + o3 - e, b3, 0.15, 0.42, 13.0), dune(X + o3 + e, b3, 0.15, 0.42, 13.0), e, sunP, 1.0);
  }

  // night patrol: two small craft search low over the dunes, one over each half. Each searchlight is a dusty shaft through the air
  // that ends where it meets the sand, in a pool of light that lies flat on the middle dunes.
  if (u.ex.x > 0.001) {
    for (var i = 0; i < 2; i++) {
      let fi = f32(i);
      // each keeps to its own half of the desert, working back and forth across it, light leading the way, and
      // stays below the hauler while it is overhead
      let pp = t * (0.07 - 0.015 * fi) + 1.0 + 2.3 * fi;
      let vel = cos(pp);
      let dir = select(-1.0, 1.0, vel >= 0.0);
      let cp = vec2f((0.21 + 0.58 * fi + 0.23 * sin(pp)) * aspect, max(hz - 0.13 - 0.05 * fi, mix(0.0, u.fr.y + 0.36 * u.fr.w + 0.03 + 0.03 * fi, step(0.001, u.fr.z))) + sin(t * 0.6 + fi * 2.0) * 0.006);
      let r = vec2f(X, y) - cp;
      let ang = sin(t * 0.5 + fi * 1.7) * 0.42 + vel * 0.25;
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
  var ubuf = device.createBuffer({ size: 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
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
