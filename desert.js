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

  var WGSL = /* wgsl */ `
struct U {
  a: vec4f,    // width, height, time, horizon
  b: vec4f,    // sun x, sun y, sun radius, glow
  c: vec4f,    // stars, sun elevation, scroll, pointer
  top: vec4f, mid: vec4f, low: vec4f, hor: vec4f,
  d1: vec4f, d2: vec4f, d3: vec4f, sun: vec4f,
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

  // dunes, far to near; each drifts a little with the wind, the pointer and the scroll
  let e = 0.0025;
  let o1 = t * 0.0015 + ptr * 0.012;
  let o2 = t * 0.003 + ptr * 0.03;
  let o3 = t * 0.005 + ptr * 0.06;
  let b1 = hz + 0.035 - scr * 0.02;
  let b2 = hz + 0.15 - scr * 0.06;
  let b3 = hz + 0.31 - scr * 0.12;
  let h1 = dune(X + o1, b1, 0.065, 0.9, 1.0);
  if (y > h1) {
    let lc = layer(u.d1.rgb, X, y, h1, dune(X + o1 - e, b1, 0.065, 0.9, 1.0), dune(X + o1 + e, b1, 0.065, 0.9, 1.0), e, sunP, 0.2);
    c = mix(lc, u.hor.rgb, 0.32);
  }
  let h2 = dune(X + o2, b2, 0.11, 0.6, 7.0);
  if (y > h2) {
    let lc = layer(u.d2.rgb, X, y, h2, dune(X + o2 - e, b2, 0.11, 0.6, 7.0), dune(X + o2 + e, b2, 0.11, 0.6, 7.0), e, sunP, 0.5);
    c = mix(lc, u.hor.rgb, 0.12);
  }
  let h3 = dune(X + o3, b3, 0.15, 0.42, 13.0);
  if (y > h3) {
    c = layer(u.d3.rgb, X, y, h3, dune(X + o3 - e, b3, 0.15, 0.42, 13.0), dune(X + o3 + e, b3, 0.15, 0.42, 13.0), e, sunP, 1.0);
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
  var ubuf = device.createBuffer({ size: 176, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  var bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }] });
  var U = new Float32Array(44);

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

  function put(i, c) { U[i] = c[0]; U[i + 1] = c[1]; U[i + 2] = c[2]; U[i + 3] = 1; }
  var started = false, t0 = performance.now(), last = 0, slow = 0, frames = 0;
  function frame(now) {
    if (!st) return;
    var r = host.getBoundingClientRect();
    ptr += (ptrT - ptr) * 0.04;
    U[0] = canvas.width; U[1] = canvas.height; U[2] = reduce ? 40 : (now - t0) / 1000; U[3] = st.hz;
    U[4] = st.x; U[5] = st.y; U[6] = (st.mobile ? 0.075 : 0.13) * st.scale; U[7] = st.glow;
    U[8] = st.stars; U[9] = st.elev; U[10] = Math.max(0, Math.min(1, -r.top / Math.max(1, r.height))); U[11] = ptr;
    put(12, st.c.top); put(16, st.c.mid); put(20, st.c.low); put(24, st.c.hor);
    put(28, st.c.d1); put(32, st.c.d2); put(36, st.c.d3); put(40, st.c.sun);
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
