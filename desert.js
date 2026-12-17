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
  var U = new Float32Array(72);
  const options = window.sceneOptions || {wind:0,quality:'Auto'};
  let replay = false;
  function put(i, c) { U[i] = c[0]; U[i + 1] = c[1]; U[i + 2] = c[2]; U[i + 3] = 1; }
  function ease(a,b,x) {
    const k=Math.max(0,Math.min(1,(x-a)/(b-a)));
    return k*k*(3-2*k);
  }
  // The head moves toward the viewer as it crosses the ridge. Each section
  // follows the preceding section with a delay. Units are viewport heights.
  function spine(age, lag, stride) {
    const t = age-lag;
    const climb = ease(-1.72,2.7,t);
    const dive = ease(3.1,6.15,t);
    const burial = ease(3.0,6.95,age);
    const x = stride*(t-1.2+0.38*ease(2.2,5.8,t));
    const y = -0.124+(0.305*climb-0.078*dive)*(1-0.94*burial) - 0.033*ease(0.6,2.8,lag)*climb;
    const z = 0.148*t + 0.068*ease(0.6,3.5,t);
    return [x,y,z];
  }

  // A reusable triangle strip across the exterior, rolled lip and inner cavity.
  // Lighting and texture are attached to the moving surface, not screen pixels.
  const steps=64, rings=78, hairs=272;
  const packed=new Float32Array((rings*(steps+1)+hairs*3)*6);
  const indices=new Uint16Array((rings-1)*steps*6+hairs*3);
  const roughness=new Float32Array(rings*(steps+1));
  const wave=new Float32Array((steps+1)*3);
  for(let j=0;j<=steps;j++){
    const a=2*Math.PI*j/steps;
    wave[3*j]=Math.cos(a);wave[3*j+1]=Math.sin(a);
    wave[3*j+2]=1+0.029*Math.sin(5*a)+0.012*Math.cos(9*a)+0.017*Math.sin(3*a);
  }
  for(let i=0;i<rings;i++)for(let j=0;j<=steps;j++){
    const k=68-i,c=wave[3*j],s=wave[3*j+1];
    roughness[i*(steps+1)+j]=Math.sin(k*1.9+7*s+11*c)*Math.sin(c*27-s*8+k*0.53);
  }
  let count=0;
  for(let i=1;i<rings;i++) for(let j=0;j<steps;j++){
    const b=i*(steps+1)+j, a=b-steps-1;
    indices.set([a,b,a+1,b,b+1,a+1],count);count+=6;
  }
  for(let i=0;i<hairs*3;i++)indices[count++]=rings*(steps+1)+i;
  function buildSurface(u){
    const scale=u[54], age=u[63], stride=u[67], dir=u[58];
    const sunSide=(u[4]*u[0]/u[1]-u[55])*dir;
    const day=ease(-8,12,u[9]), open=ease(-0.55,2.0,age)*(1-ease(4.05,5.8,age));
    const radius=0.084+0.010*open;
    let cursor=0;
    // The final rings turn inward along the head tangent. They share its
    // reference frame so the teeth cannot slip when the animal pitches down.
    let x,y,z,tx,ty,tz,bx,by,bz,cx,cy,cz;
    function frame(lag){
      [x,y,z]=spine(age,lag,stride);
      const a=spine(age,lag+0.012,stride), b=spine(age,lag-0.012,stride);
      tx=b[0]-a[0];ty=b[1]-a[1];tz=b[2]-a[2];
      const n=Math.hypot(tx,ty,tz);tx/=n;ty/=n;tz/=n;
      // Project world up onto the normal plane to avoid rolling the jaw during the dive.
      const l=Math.hypot(tx,tz);
      bx=-tx*ty/l;by=l;bz=-tz*ty/l;cx=-tz/l;cy=0;cz=tx/l;
    }
    function emit(c,s,r,d,value,warm){
      packed[cursor++]=u[55]+dir*scale*(x+r*(bx*c+cx*s)+d*tx);
      packed[cursor++]=scale*(y+r*(by*c+cy*s)+d*ty);
      packed[cursor++]=scale*(z+r*(bz*c+cz*s)+d*tz);
      packed[cursor++]=value*(0.66+0.34*day)*warm;
      packed[cursor++]=value*(0.77-0.055*day);
      packed[cursor++]=value*(1.08-0.55*day);
    }
    for(let i=0;i<rings;i++){
      const k=68-i;
      const lag=Math.max(0,k)*0.114;
      if(k>=0)frame(lag);
      const ledge=(k%3+3)%3;
      const roll=Math.min(1,Math.max(0,-k)/9);
      const lip=k<=0;
      const base=lip ? radius*(1-Math.pow(roll,1.65)) :
        radius*(1+0.20*ease(0.1,1.8,lag)+0.02*Math.sin(lag*3.4)-0.024*(ledge===1?1:0));
      const d=lip ? -0.115*roll*roll+0.009*Math.sin(roll*6.28) : 0;
      for(let j=0;j<=steps;j++){
        const c=wave[3*j],s=wave[3*j+1];
        const grit=roughness[i*(steps+1)+j];
        const nx=bx*c+cx*s, ny=by*c+cy*s, nz=bz*c+cz*s;
        const light=Math.max(0,ny*0.78+nx*Math.sign(sunSide)*0.46-nz*0.33);
        const edge=Math.pow(Math.max(0,1-Math.abs(nz)),4)*Math.max(0,ny);
        const fold=ledge===1?0.83:ledge===2?1.04:0.96;
        let tone=(0.135+0.32*light+0.21*edge+0.046*grit)*fold;
        if(lip)tone=(0.205+0.3*light+0.04*grit)*Math.exp(-roll*6.4)+0.012;
        emit(c,s,base*wave[3*j+2]*(1+0.014*grit),d,tone,1);
      }
    }
    for(let i=0;i<hairs;i++){
      const a=i*2.39996323+0.012*Math.sin(i*7.6), inner=i%2;
      const r=radius*(0.9-0.115*inner);
      const d=-0.006-inner*0.019;
      const length=0.39+0.18*Math.sin(47.38*i)+0.09*Math.cos(17*i);
      const v=(0.47+0.12*Math.cos(a)+0.11*Math.cos(73*i))*(1-inner*0.38);
      emit(Math.cos(a-0.017),Math.sin(a-0.017),r,d,v,1.04);
      emit(Math.cos(a+0.017),Math.sin(a+0.017),r,d,v,1.04);
      emit(Math.cos(a+0.045),Math.sin(a+0.045),r*(1-length*open),d-0.026,v*0.52,1);
    }
    return packed;
  }

  function fill(st, t, w, h, scr, ptr, still) {
    var m = st.mobile;
    U[0] = w; U[1] = h; U[2] = still ? 40 : t; U[3] = st.hz;
    U[4] = st.x; U[5] = st.y; U[6] = (m ? 0.075 : 0.13) * st.scale; U[7] = st.glow;
    U[8] = st.stars; U[9] = st.elev; U[10] = scr; U[11] = ptr;
    put(12, st.c.top); put(16, st.c.mid); put(20, st.c.low); put(24, st.c.hor);
    put(28, st.c.d1); put(32, st.c.d2); put(36, st.c.d3); put(40, st.c.sun);
    // The carrier crosses the sky slowly enough for its escorts to pass underneath.
    var fx = 0, fy = 0, fa = 0, fs = 1, hx = m ? 0.63 : 0.68, hy = m ? 0.41 : 0.24, k;
    if (!still) {
      var tau = (t + 29) % 130;
      if (tau < 110) {
        k = Math.max(0, Math.min(1, tau / 26, (110 - tau) / 26));
        fa = k * k * k * (k * (k * 6 - 15) + 10);
        fx = hx + (tau-42)*(m ? 0.0011 : 0.0019); fy = hy - (tau-42)*0.00028;
      }
    }
    U[44] = fx; U[45] = fy; U[46] = fa; U[47] = Math.min(m ? 0.106 : 0.195, 0.22*w/h) * fs;
    U[48] = st.moon.x; U[49] = st.moon.y; U[50] = st.moon.k; U[51] = st.moon.vis;
    U[52] = still ? 0 : st.patrol; U[53] = m ? 0.04 : 0.055;
    // Track one vent in the dune. Distances are in viewport heights.
    const aspect = w / h;
    const clock = t + (replay ? 7 : 10);
    const pass = Math.floor(clock / 40);
    const local = clock - pass * 40;
    const age = local - 12;
    const sign = pass % 2 ? -1 : 1;
    const vent = aspect * (m ? (sign > 0 ? 0.34 : 0.66) : (sign > 0 ? 0.58 : 0.78));
    const from = sign > 0 ? -0.22 : aspect + 0.22;
    const velocity = (vent - from) / 12;
    const active = !still && local < 26;
    const strength = active ? ease(0,2,local)*(1-ease(21,26,local)) : 0;
    // The first encounter always breaches. On alternate passes the bike outruns the wake.
    const strike = pass % 3 !== 1;
    const swell = strike ? ease(-1.4,0.35,age)*(1-ease(6.3,9.7,age)) : 0;
    const stride = Math.min(0.123, aspect*0.132);
    const extension = strike && active ? ease(-1.0,1.7,age)*(1-ease(4.1,7.1,age)) : 0;
    // Keep the bike opaque until it has passed the back of the cavity.
    const scale = m ? 0.60 : 1;
    const pull = strike ? ease(0.72,1.68,age) : 0;
    const head = spine(age,0,stride);
    U[68]=vent+sign*scale*head[0];
    U[69]=scale*head[1];
    U[70]=scale*head[2];
    U[71]=pull;
    const rider = strike ? vent+velocity*0.76*Math.min(age,1.68) :
      from + sign*(aspect+0.44)*(local+2.2)/21;
    const wakeX = strike ? vent+velocity*Math.min(age,0)+sign*scale*stride*Math.max(0,age-0.5)*0.78 :
      from+sign*(aspect+0.44)*local/21;
    U[54]=scale; U[55]=vent;
    U[56]=wakeX; U[57]=strength; U[58]=sign; U[59]=extension;
    U[60]=rider; U[61]=strike && age>=2.12 ? 0 : strength;
    U[62]=strength*swell*ease(0.02,0.45,age);
    U[63]=strike && active ? age : -100;
    U[67]=stride;
    // Keep the flight path clear of the crown on portrait displays.
    if(m) U[46]*=1-ease(-1.8,0.3,age)*(1-ease(7.4,10.3,age))*(strike?1:0);
    U[64]=options.wind; U[65]=options.wire?1:0; U[66]=still?0:1;
    return U;
  }
  window.FLDesert = { fill, spine, buildSurface, indices };

  var WGSL = /* wgsl */ `
struct U {
  a: vec4f,    // width, height, time, horizon
  b: vec4f,    // sun x, sun y, sun radius, glow
  c: vec4f,    // stars, sun elevation, scroll, pointer
  top: vec4f, mid: vec4f, low: vec4f, hor: vec4f,
  d1: vec4f, d2: vec4f, d3: vec4f, sun: vec4f,
  fr: vec4f,   // freighter x, y, presence, size
  mn: vec4f,   // moon x, y, lit fraction (signed: + waxing), visibility
  ex: vec4f,   // patrol, lunar radius, body scale, vent x
  wm: vec4f,   // wake x, presence, direction, exposed fraction
  rd: vec4f,   // bike x, visibility, dust strength, time from strike
  env: vec4f,
  jaw: vec4f, // projected mouth x, height, depth and capture progress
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

// How far the burrower lifts the middle dunes at x: a swell ahead of the head, a long rolling trail behind it.
fn wake(x: f32, t: f32) -> f32 {
  if (u.wm.y < 0.001) { return 0.0; }
  let d = (u.wm.x - x) * u.wm.z;
  let front = exp(-d * d / 0.0004);
  // slow, heavy bulges roll back along the ridge; ahead of the head the sand trembles before it lifts
  let trail = exp(-max(d, 0.0) * 3.2) * (0.72 + 0.28 * sin(d * 24.0 - t * 1.5)) * smoothstep(-0.03, 0.02, d);
  let tremor = exp(min(d, 0.0) * 14.0) * step(d, 0.0) * 0.06 * sin(d * 120.0 + t * 9.0);
  let mound = exp(-d*d/0.011);
  let vent = smoothstep(-2.0,-0.3,u.rd.w)*(1.0-smoothstep(6.0,9.5,u.rd.w));
  let settle = 1.0-smoothstep(7.0,11.0,u.rd.w);
  let heave = mix(max(front,trail)+tremor,mound*1.43,vent);
  return 0.037*u.wm.y*heave*settle*mix(1.0,u.ex.z,vent);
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
  // Fine ripples compress along the slip face. Leeward sand receives bounced sky light.
  let fold = fbm(vec2f(X*3.0,y*9.0));
  let ridge = X*174.0+(y-h)*82.0+fold*11.0;
  let grain = sin(ridge)+0.36*sin(2.0*ridge+fold);
  c *= 1.0 + rough*(0.055*grain+0.13*(fold-0.5));
  c *= 1.0 - 0.28*day*smoothstep(0.03,0.32,slope*sign(X-sunP.x));
  c += u.hor.rgb * rough * 0.055 * (1.0-lit);
  let shadeX = u.fr.x*u.a.x/u.a.y+(u.fr.x-u.b.x)*0.6;
  c *= 1.0-0.29*day*u.fr.z*(1.0-smoothstep(0.2,0.54,abs(X-shadeX+0.5*(y-h))));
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

  // Infrequent sky events use scene time and stop with reduced motion.
  if(u.env.z>0.5){
    let meteor=fract((t+19.0)/53.0)*53.0;
    if(meteor<1.2 && u.c.x>0.1){
      let delta=vec2f(X-aspect*0.72+meteor*0.32,y-0.1-meteor*0.16);
      let streak=exp(-abs(delta.y+delta.x*0.5)*810.0)*exp(-abs(delta.x)*25.0);
      c+=vec3f(0.83,0.88,1.0)*streak*u.c.x*sin(meteor*2.618);
    }
    let transit=fract((t+210.0)/420.0)*420.0;
    if(transit<25.0 && vis>0.0){
      let dist=length(vec2f(X,y)-sunP-vec2f((transit-12.5)*r*0.18,r*0.12));
      c=mix(c,u.top.rgb,(1.0-smoothstep(r*0.92,r*0.96,dist))*vis*smoothstep(0.0,3.0,min(transit,25.0-transit)));
    }
  }
  // Two continuous, softly filtered ridgelines recede into the haze.
  if (abs(y-hz)<0.16) {
    let farX = X + ptr*0.004;
    let distant = hz - 0.018 - 0.073*fbm(vec2f(farX*2.2,6.7));
    let foothill = hz + 0.028 - 0.087*fbm(vec2f(farX*3.1+2.0,2.4));
    let blur = max(1.4/res.y,0.002);
    let haze = mix(u.hor.rgb,u.d1.rgb,0.29);
    c = mix(c,haze,0.59*smoothstep(distant-blur*2.0,distant+blur*2.0,y));
    c = mix(c,mix(haze,u.d1.rgb,0.33),0.76*smoothstep(foothill-blur,foothill+blur,y));
  }
  // Analytic hull and instanced industrial fittings.
  // It is so high that it still catches the sun for a while after the ground has gone dark.
  if (u.fr.z > 0.001) {
    let fc = vec2f(u.fr.x * aspect, u.fr.y);
    let fq = (vec2f(X, y) - fc) / u.fr.w;
    let px = 1.0 / (res.y*u.fr.w);

    let day = smoothstep(-6.0, 10.0, u.c.y);
    let nt = 1.0 - day;
    let sky = skyAt(y, hz);
    let warm = vec3f(1.0, 0.6, 0.3);
    var ship = 0.0;
    if (abs(fq.x) < 2.0 && abs(fq.y) < 0.8) {
      let L = normalize(vec3f(sunP - fc, 0.3));
      let sunC = u.sun.rgb * smoothstep(-11.0, -8.0, u.c.y) * (1.0 + 0.6 * nt);
      let acc = hauler(fq,L,sunC,sky,day);
      ship = acc.a;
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

  // An escaping rider leaves only the sub-surface wake visible.
  if (u.wm.y > 0.001) {
    let line = h2;
    let d = (u.wm.x - X) * u.wm.z;
    let day = smoothstep(-6.0, 10.0, u.c.y);
    let sandC = mix(u.d1.rgb, u.hor.rgb, 0.45) * (0.5 + 0.5 * day) + vec3f(0.03, 0.035, 0.05) * (1.0 - day);
    // loose sand sliding down the dune face from the ridge it leaves behind
    let slide = smoothstep(0.5, 0.85, fbm(vec2f(X * 70.0, (y - line) * 40.0 - t * 1.5))) * smoothstep(line, line + 0.004, y) * exp(-(y - line) * 45.0);
    c = mix(c, sandC, slide * exp(-max(d, 0.0) * 3.2) * step(0.0, d) * 0.3 * u.wm.y);
    // the rider: a small figure crouched on a dune bike, kicking up a rooster tail of sand
    let gx = u.rd.x;
    let gy = dune(gx + o2, b2, 0.11, 0.6, 7.0) - wake(gx, t);
    let contact=u.rd.y*(1.0-smoothstep(0.0,0.38,u.jaw.w));
    if (contact > 0.001 && abs(X-gx)<0.48) {
      let rs = 0.016;
      // lean with the ground: follow the dune's slope under the bike
      let ge = 0.004;
      let gsl = (dune(gx + ge + o2, b2, 0.11, 0.6, 7.0) - wake(gx + ge, t) - dune(gx - ge + o2, b2, 0.11, 0.6, 7.0) + wake(gx - ge, t)) / (2.0 * ge);
      let fw = normalize(vec2f(1.0, clamp(gsl, -1.2, 1.2) * u.wm.z));
      let w0 = vec2f((X-gx)*u.wm.z,y-gy);
      let q = vec2f(dot(w0,fw), fw.x*w0.y-fw.y*w0.x)/rs;
      let track = smoothstep(0.0,0.025,-w0.x)*(1.0-smoothstep(0.09,0.42,-w0.x));
      c *= 1.0-0.46*contact*track*exp(-abs(y-line-0.005)*390.0);
      c *= 1.0-0.4*exp(-abs(q.x)*0.7-abs(q.y)*3.0)*contact;
      // headlight after dark
      let hl = q - vec2f(1.0, -0.75);
      c += vec3f(1.0, 0.92, 0.75) * exp(-dot(hl, hl) * 6.0) * (1.0 - day) * contact;
      // rooster tail
      let tq = vec2f(q.x + 1.2, q.y + 0.6 + q.x * 0.35);
      let tail = exp(-max(-tq.x, 0.0) * 0.35) * step(tq.x, 0.0) * exp(-tq.y * tq.y / (0.3 + 0.12 * abs(tq.x)));
      c = mix(c, sandC, clamp(tail * smoothstep(0.35, 0.75, fbm(vec2f(X * 140.0 + t * 8.0 * u.wm.z, y * 140.0))), 0.0, 1.0) * 0.8 * contact);
    }
    // Turbulence runs along the track even after the leading edge has submerged.
    let age=u.rd.w;
    if(age > -2.0 && age < 11.0 && abs(y-line)<0.28){
      let down=(u.wm.x-X)*u.wm.z;
      let height=line-y;
      let wind=fbm(vec2f(17.0*X-t*0.41,23.0*y+t*0.8));
      let billow=fbm(vec2f(X*32.0+t*0.31,y*41.0+t*0.64)+wind);
      let pulse=smoothstep(-2.0,0.3,age)*(1.0-smoothstep(6.1,11.0,age));
      let width=0.09+0.075*wind+0.09*smoothstep(2.0,8.0,age);
      let mound=vec2f((down-0.08)/width,(height-0.032)/(0.053+0.087*wind));
      let dust=exp(-dot(mound,mound))*smoothstep(0.15,0.83,wind*0.65+billow*0.62);
      let shade=exp(-abs(height+0.012)*42.0-abs(down-0.14)*5.3);
      c*=1.0-0.52*shade*u.wm.w;
      c=mix(c,mix(sandC,u.sun.rgb,0.16*day*wind),min(0.92,1.6*dust*pulse));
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
      let alert = max(u.wm.w,u.rd.z);
      let ang = mix(sin(t*0.5+fi*1.7)*0.42+vel*0.25, atan2(u.wm.x-cp.x,b2-0.09-cp.y),alert);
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
  
      // Patrol hulls and articulated wings are drawn in the geometry pass.
      c += vec3f(0.9, 0.95, 1.0) * (exp(-dot(r, r) * 30000.0) + exp(-dot(r, r) * 1500.0) * 0.12) * u.ex.x;
      let tl = r - vec2f(-0.034 * dir, -0.012);
      c += vec3f(1.0, 0.2, 0.12) * exp(-dot(tl, tl) * 60000.0) * step(0.0, sin(t * 5.0 + fi * 2.0)) * u.ex.x;
    }
  }

  let swirl=fract((t+17.0)/84.0)*84.0;
  if(swirl<18.0 && u.env.z>0.5){
    let altitude=clamp((h2-y)*5.6,0.0,1.0);
    let spine=X-aspect*(0.68+0.009*swirl)-0.03*altitude-0.006*sin(t*2.4+altitude*7.0);
    let veil=exp(-abs(spine)/(0.008+0.04*altitude))*sin(altitude*3.14159);
    c=mix(c,u.hor.rgb,veil*0.55*smoothstep(0.0,3.0,min(swirl,18.0-swirl))*(0.6+0.4*sin(spine*140.0+t*7.0+altitude*6.0)));
  }
  if(u.env.x>1.5){
    let flash=pow(max(0.0,cos(t*0.43)),140.0)*0.14;
    c+=vec3f(0.86,0.81,0.75)*flash*exp(-abs(y-hz)*8.0-abs(X-aspect*0.74)*5.0);
  }
  // sand lifting off the near crests, and grains carried on the wind
  let lift = smoothstep(0.55, 1.0, fbm(vec2f(X * 7.0 - t * 1.6, y * 60.0))) * exp(-abs(y - h3) * 34.0);
  c += mix(u.hor.rgb, u.sun.rgb, 0.5) * lift * 0.16;
  let gq = vec2f(X * 36.0 - t * 1.1, y * 36.0 + sin(X * 4.0 + t * 0.7) * 0.6);
  let gc = floor(gq);
  let grain = step(0.93, hash(gc)) * smoothstep(0.12, 0.0, length(fract(gq) - vec2f(hash(gc + 3.1), hash(gc + 5.7))));
  c += mix(u.hor.rgb, vec3f(1.0), 0.4) * grain * 0.22 * (0.4 + 0.6 * u.b.w) * smoothstep(hz - 0.18, hz + 0.04, y);

  if (u.env.x > 0.0) {
    let gust = fbm(vec2f(X*2.7-t*0.34,y*6.0+0.16*t));
    let wall = smoothstep(0.14,0.86,y+gust*0.72-0.2);
    c = mix(c,u.hor.rgb*vec3f(0.91,0.79,0.68),wall*(0.16+0.55*(u.env.x-1.0)));
    c += u.hor.rgb*0.18*grain*u.env.x;
  }
  c = mix(c, u.hor.rgb, exp(-abs(y - hz) * 16.0) * 0.18);
  c += u.sun.rgb * exp(-d * 3.0) * 0.12 * u.b.w;
  // a long flare along the horizon while the sun is low
  let low = 1.0 - smoothstep(2.0, 14.0, abs(u.c.y));
  c += u.sun.rgb * exp(-abs(y - sunP.y) * 38.0) * exp(-abs(X - sunP.x) * 1.4) * 0.22 * low * u.b.w;
  c += (hash(pos.xy + fract(t) * 91.7) - 0.5) * 0.013;
  let v = uv - vec2f(0.5, 0.45);
  c *= 1.0 - dot(v, v) * 0.35;
  return vec4f(clamp(c, vec3f(0.0), vec3f(1.0)), 1.0);
}
// The fleet and rider share one instanced, faceted mesh. Local units are
// fractions of the viewport height, so portrait screens retain the same mass.
struct Vertex {
  @builtin(position) pos:vec4f,
  @location(0) tint:vec4f,
  @location(1) bary:vec3f,
}
fn ridgeAt(x:f32)->f32 {
  return dune(x+u.a.z*0.003+u.c.w*0.03,u.a.w+0.15-u.c.z*0.06,0.11,0.6,7.0)-wake(x,u.a.z);
}
fn breachOrigin()->f32 {
  return dune(u.ex.w+u.a.z*0.003+u.c.w*0.03,u.a.w+0.15-u.c.z*0.06,0.11,0.6,7.0);
}
@vertex fn model(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32)->Vertex {
  let t=u.a.z;
  let aspect=u.a.x/u.a.y;
  let face=v/6u;
  let axis=face%3u;
  let side=select(-1.0,1.0,face>=3u);
  let quad=array<vec2f,4>(vec2f(-1,-1),vec2f(1,-1),vec2f(1,1),vec2f(-1,1));
  let idx=array<u32,6>(0,1,2,0,2,3);
  let p=quad[idx[v%6u]];
  var point=vec3f(0);
  point[axis]=side; point[(axis+1u)%3u]=p.x; point[(axis+2u)%3u]=p.y;
  var norm=vec3f(0); norm[axis]=side;
  var anchor=vec2f(0); var offset=vec2f(0);
  var size=vec3f(1); var unit=0.016; var rot=0.0; var bank=0.0;
  var dir=1.0; var opacity=1.0; var depth=0.5;
  var paint=vec3f(0.31,0.26,0.22); var lamp=0.0;
  let alert=max(u.wm.w,u.rd.z);
  if(i<14u){
    let x=u.rd.x;
    dir=u.wm.z; anchor=vec2f(x,ridgeAt(x)); opacity=u.rd.y;
    bank=atan((ridgeAt(x+0.008)-ridgeAt(x-0.008))*dir/0.016);
    let spring=0.08*sin(t*15.0)+0.04*sin(t*26.0);
    let lean=0.18*sin(t*2.0)+0.22*alert;
    depth=0.28;
    switch i {
      case 0u,1u: {offset=vec2f(select(-0.83,0.84,i==1u),-0.29);size=vec3f(0.37,0.3,0.24);paint=vec3f(0.105);point.x*=0.8;}
      case 2u: {offset=vec2f(0,-0.57+spring);size=vec3f(1.03,0.18,0.24);}
      case 3u: {offset=vec2f(0.83,-0.75+spring);size=vec3f(0.43,0.16,0.26);rot=0.24;}
      case 4u: {offset=vec2f(-0.21+lean,-1.18+spring);size=vec3f(0.24,0.48,0.19);rot=0.45+lean;paint=vec3f(0.52,0.37,0.23);}
      case 5u: {offset=vec2f(0.12+lean,-1.8+spring);size=vec3f(0.235,0.26,0.23);}
      case 6u: {offset=vec2f(0.32+lean,-1.84+spring);size=vec3f(0.12,0.08,0.25);paint=vec3f(0.72,0.55,0.26);}
      case 7u,8u: {offset=vec2f(0.3+lean*0.5,-1.23+spring);size=vec3f(0.45,0.084,0.08);rot=0.5;depth+=select(-0.04,0.04,i==8u);}
      case 9u,10u: {offset=vec2f(-0.14,-0.7+spring);size=vec3f(0.39,0.12,0.1);rot=-0.74;depth+=select(-0.04,0.04,i==10u);}
      case 11u,12u: {let k=f32(i-11u);offset=vec2f(-0.68-0.67*k,-1.5+spring+0.12*sin(t*9.0-k));size=vec3f(0.39,0.075-0.03*k,0.05);rot=0.21*cos(t*9.0-k);paint=vec3f(0.71,0.39,0.2);}
      default: {offset=vec2f(1.28,-0.69+spring);size=vec3f(0.085,0.07,0.14);lamp=1.0;}
    }
  } else if(i<30u){
    let fi=f32((i-14u)/8u); let j=(i-14u)%8u;
    let pp=t*(0.07-0.015*fi)+1.0+2.3*fi;
    dir=select(-1.0,1.0,cos(pp)>=0.0);
    anchor=vec2f((0.21+0.58*fi+0.23*sin(pp))*aspect,max(u.a.w-0.13-0.05*fi,mix(0.0,u.fr.y+0.36*u.fr.w+0.03+0.03*fi,step(0.001,u.fr.z)))+sin(t*0.6+fi*2.0)*0.006);
    bank=sin(pp)*0.26+alert*0.18; opacity=u.ex.x;
    if(j<4u){
      let s=select(-1.0,1.0,j%2u==0u);
      // Rotate each blade around its inboard end, fixed to the fuselage.
      let pair=f32(j/2u);
      let phase=t*14.0+fi*1.7-pair*0.28;
      let lift=0.23+0.24*sin(phase)+0.025*sin(2.0*phase);
      let hinge=vec2f(0.12-pair*0.74+s*0.16,-0.50);
      size=vec3f(1.33-pair*0.13,0.058,0.12);
      rot=-s*lift;
      offset=hinge+s*size.x*vec2f(cos(rot),sin(rot));
      opacity*=0.72;
      paint=vec3f(0.46,0.51,0.59);
    } else if(j==4u){size=vec3f(1.54,0.31,0.4);offset.y=-0.29;}
    else if(j==5u){size=vec3f(0.55,0.27,0.39);offset=vec2f(0.63,-0.62);paint=vec3f(0.34,0.54,0.62);}
    else if(j==6u){size=vec3f(0.9,0.1,0.11);offset=vec2f(-1.6,-0.61);rot=0.29;}
    else {size=vec3f(0.12);lamp=1.0;depth=0.35;}
  } else if(i<94u){
    let j=i-30u;
    anchor=vec2f(u.fr.x*aspect,u.fr.y); unit=u.fr.w;opacity=u.fr.z*u.fr.z*0.68;depth=0.74;
    let f=f32(j%16u)/15.0;
    let h=0.072+0.091*f;
    offset=vec2f(-1.03+1.94*f,0);
    if(j<16u){size=vec3f(0.012,h,0.03);paint=vec3f(0.24,0.22,0.21);}
    else if(j<32u){size=vec3f(0.055,0.019,0.025);offset.y=h;paint=vec3f(0.13,0.12,0.11);}
    else if(j<48u){size=vec3f(0.017,0.004,0.012);offset.y=h;lamp=0.67;depth=0.64;}
    else {size=vec3f(0.045,0.014+0.012*hash(vec2f(f,3)),0.022);offset.y=-h;}
  }
  if(i<14u && u.jaw.w>0.0){
    // Pivot around the bike's centre. The lower rim and throat take over
    // occlusion as the bike crosses the lip in the shared depth buffer.
    let pull=u.jaw.w;
    let sink=smoothstep(1.48,2.1,u.rd.w);
    let arc=4.0*pull*(1.0-pull);
    unit*=1.0-0.16*pull-0.45*sink;
    bank=mix(bank,0.52,pull)-0.45*arc;
    let pivot=unit*vec2f(-dir*sin(bank),cos(bank));
    anchor=mix(anchor,vec2f(u.jaw.x,breachOrigin()-u.jaw.y)+pivot,pull);
    anchor.y-=0.022*arc;
    depth=mix(depth,0.51-0.29*u.jaw.z+mix(-0.045,0.065,sink),pull);
    lamp*=1.0-sink;
  }
  let part=point*size;
  let local=offset+vec2f(cos(rot)*part.x-sin(rot)*part.y,sin(rot)*part.x+cos(rot)*part.y);
  let xy=anchor+unit*vec2f(dir*(local.x*cos(bank)-local.y*sin(bank))+part.z*0.2,local.y*cos(bank)+local.x*sin(bank)-part.z*0.17);
  let day=smoothstep(-9.0,9.0,u.c.y);
  let light=normalize(vec3f(u.b.x*aspect-anchor.x,-0.6,0.32));
  let diffuse=max(0.0,dot(norm,light));
  var color=paint*(0.19+0.29*day+0.51*diffuse)+u.hor.rgb*0.09;
  color=mix(color,vec3f(1,0.83,0.54),lamp);
  if(i<14u){
    color*=1.0-0.85*smoothstep(1.52,2.02,u.rd.w);
    // Rear wheel enters first so the throat covers the bike progressively.
    depth+=(part.z*0.08-local.x*0.014)*u.jaw.w;
  }
  var out:Vertex;
  out.pos=vec4f(2.0*xy.x/aspect-1.0,1.0-2.0*xy.y,depth-part.z*0.09,1.0);
  out.tint=vec4f(color,opacity*(1.0-0.17*u.env.x));
  out.bary=vec3f(0); out.bary[v%3u]=1.0;
  return out;
}
@fragment fn material(inV:Vertex)->@location(0) vec4f {
  let edges=smoothstep(vec3f(0),fwidth(inV.bary)*1.25,inV.bary);
  if(inV.tint.a<0.005){discard;}
  if(u.env.y>0.5){return vec4f(mix(vec3f(0.98,0.8,0.45),inV.tint.rgb,min(edges.x,min(edges.y,edges.z))),1);}
  return inV.tint;
}


// Surface strips carry light across the middle and near dunes.
// Stitch both ends of each row to the same sampled crest.
@vertex fn terrain(@builtin(vertex_index) vid:u32,@builtin(instance_index) row:u32)->Vertex {
  let nearPlane=row>=10u;
  let corner=array<vec2f,6>(vec2f(0,0),vec2f(1,0),vec2f(0,1),vec2f(1,0),vec2f(1,1),vec2f(0,1));
  let uv=(vec2f(f32(vid/6u),f32(row%10u))+corner[vid%6u])/vec2f(112,10);
  let aspect=u.a.x/u.a.y;
  let x=uv.x*aspect;
  let crest3=dune(x+u.a.z*0.005+u.c.w*0.06,u.a.w+0.31-u.c.z*0.12,0.15,0.42,13.0);
  let crest2=ridgeAt(x);
  let warp=noise(vec2f(x*7.0+u.c.w*0.3,uv.y*3.0));
  let v=uv.y+0.08*sin(uv.y*3.14159)*(warp-0.5);
  let y=select(mix(crest2,crest3,v),mix(crest3,1.0,v),nearPlane);
  let relief=0.028*warp+0.005*sin(48.0*x+v*6.0);
  let light=0.54+0.52*warp+0.16*cos(48.0*x+v*6.0)*sign(u.b.x-uv.x);
  let tint=select(u.d2.rgb,u.d3.rgb,nearPlane)*light;
  var vert:Vertex;
  vert.pos=vec4f(uv.x*2.0-1.0,1.0-y*2.0,select(0.94,0.92,nearPlane)-relief,1.0);
  vert.tint=vec4f(tint,select(0.13,0.24,nearPlane)*smoothstep(-6.0,5.0,u.c.y)*(1.0-0.32*u.env.x));
  vert.bary=vec3f(0);vert.bary[vid%3u]=1;
  return vert;
}
@fragment fn slopes(v:Vertex)->@location(0) vec4f {
  let edge=min(v.bary.x,min(v.bary.y,v.bary.z));
  let w=max(0.001,fwidth(edge));
  if(u.env.y>0.5){return vec4f(0.98,0.76,0.42,0.74*(1.0-smoothstep(0.0,w,edge)));}
  return v.tint;
}

// Geometry uses the same dune field as the foreground. The sediment sheet
// hides the contact line and continues downwind after the head disappears.
struct SurfaceVertex {
  @builtin(position) pos: vec4f,
  @location(0) albedo: vec3f,
  @location(1) world: vec2f,
}
@vertex fn burrower(@location(0) p:vec3f,@location(1) color:vec3f)->SurfaceVertex {
  let origin=breachOrigin();
  let y=origin-p.y;
  var o:SurfaceVertex;
  o.pos=vec4f(2.0*p.x*u.a.y/u.a.x-1.0,1.0-2.0*y,0.51-p.z*0.29,1.0);
  o.world=vec2f(p.x,y);
  o.albedo=color;
  return o;
}
@fragment fn cutbank(v:SurfaceVertex)->@location(0) vec4f {
  let x=v.world.x;
  let y=v.world.y;
  let line=ridgeAt(x);
  let height=line-y;
  let t=u.a.z;
  let wind=fbm(vec2f(17.0*x-t*0.41,23.0*y+t*0.8));
  let stream=noise(vec2f(x*239.0+t*0.11,y*15.0-t*3.0));
  let grain=hash(v.pos.xy)-0.5;
  let boundary=height+(wind-0.5)*0.014;
  if(boundary<0.0){discard;}
  let mist=exp(-height*14.0)*(0.42+0.64*wind);
  let trickle=smoothstep(0.61,0.95,stream)*exp(-height*8.0)*0.58;
  let sand=mix(u.d1.rgb,u.hor.rgb,0.53);
  var shaded=mix(v.albedo+grain*0.028,sand,clamp(mist+trickle,0.0,0.93));
  if(u.env.y>0.5){shaded+=vec3f(0.32,0.22,0.1)*step(0.94,fract(height*70.0));}
  return vec4f(shaded,smoothstep(0.0,0.014,boundary));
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
  var ubuf = device.createBuffer({ size: U.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  var bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }] });
  const makePipeline = (vertex,fragment,buffers=[])=>device.createRenderPipelineAsync({
    layout:'auto', vertex:{module,entryPoint:vertex,buffers},
    fragment:{module,entryPoint:fragment,targets:[{format,blend:{
      color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},
      alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}
    }}]}, depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less-equal'}
  });
  let models,terrain,animal;
  try {
    [terrain, models, animal] = await Promise.all([
      makePipeline("terrain", "slopes"),
      makePipeline("model", "material"),
      makePipeline("burrower","cutbank",[{arrayStride:24,attributes:[
        {shaderLocation:0,offset:0,format:"float32x3"},
        {shaderLocation:1,offset:12,format:"float32x3"}
      ]}])
    ]);
  } catch(error){console.warn('Scene geometry unavailable',error);return;}
  const skinBind=device.createBindGroup({layout:animal.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:ubuf}}]});
  const surface=device.createBuffer({size:packed.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
  const topology=device.createBuffer({size:indices.byteLength,usage:GPUBufferUsage.INDEX|GPUBufferUsage.COPY_DST});
  device.queue.writeBuffer(topology,0,indices);
  const dunes = device.createBindGroup({layout:terrain.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:ubuf}}]});
  const parts = device.createBindGroup({layout:models.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:ubuf}}]});
  let depth, scale=1, timings=[], fast=0, stamp=0, animated=false;
  function resize() {
    var r = host.getBoundingClientRect();
    const cap = {Low:0.75,High:1.35,Ultra:2,Auto:1.5}[options.quality] || 1;
    const dpr = Math.min(devicePixelRatio||1,cap,device.limits.maxTextureDimension2D/Math.max(1,r.width,r.height))*scale;
    const w=Math.max(1,Math.round(r.width*dpr)), h=Math.max(1,Math.round(r.height*dpr));
    if(!depth || canvas.width!==w || canvas.height!==h){
      canvas.width=w;canvas.height=h;depth?.destroy();
      depth=device.createTexture({size:[w,h],format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT});
    }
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

  var started = false, t0 = performance.now(), last = 0, slow = 0;
  function frame(now) {
    if (!st) return;
    var r = host.getBoundingClientRect();
    ptr += (ptrT-ptr)*(1-Math.exp(-Math.min(100,now-(last||now-16))/400));
    fill(st,(now-t0)/1000,canvas.width,canvas.height,Math.max(0,Math.min(1,-r.top/Math.max(1,r.height))),ptr,reduce&&!animated);
    const drawAnimal=U[66] && U[63]>-1.2 && U[63]<7.5;
    if(drawAnimal)device.queue.writeBuffer(surface,0,buildSurface(U));
    device.queue.writeBuffer(ubuf, 0, U);
    var enc = device.createCommandEncoder();
    const view=ctx.getCurrentTexture().createView();
    var pass=enc.beginRenderPass({colorAttachments:[{view,loadOp:'clear',storeOp:'store',clearValue:[0,0,0,1]}]});
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bind);
    pass.draw(3);
    pass.end();
    if(U[66] || U[65]){
      const geometry=enc.beginRenderPass({colorAttachments:[{view,loadOp:'load',storeOp:'store'}],
        depthStencilAttachment:{view:depth.createView(),depthLoadOp:'clear',depthStoreOp:'discard',depthClearValue:1}});
      if(U[65] || (options.quality!=='Low' && scale>0.7 && U[9]>-6)){
        geometry.setPipeline(terrain);geometry.setBindGroup(0,dunes);geometry.draw(672,20);
      }
      if(drawAnimal){
        geometry.setPipeline(animal);
        geometry.setBindGroup(0,skinBind);
        geometry.setVertexBuffer(0,surface);
        geometry.setIndexBuffer(topology,'uint16');
        geometry.drawIndexed(indices.length);
      }
      geometry.setPipeline(models);geometry.setBindGroup(0,parts);
      if(U[61]>0) geometry.draw(36,14);
      if(U[52]>0) geometry.draw(36,16,0,14);
      if(U[46]>0) geometry.draw(36,64,0,30);
      geometry.end();
    }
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
    if(last && now-last>0 && now-last<250) timings.push(now-last);
    if(now-stamp>=1000 && timings.length){
      const dt=timings.sort((a,b)=>a-b);
      const p95=dt[Math.ceil(dt.length*0.95)-1];
      const fps=Math.round(dt.length*1000/dt.reduce((a,b)=>a+b,0));
      document.getElementById('stats').value=fps+' fps · p95 '+p95.toFixed(1)+' ms · '+canvas.width+'×'+canvas.height;
      if(options.quality==='Auto'){
        slow=p95>24?slow+1:0;fast=p95<19?fast+1:0;
        if(slow>=2 || fast>=4){
          scale=Math.max(0.55,Math.min(1,scale*(slow>=2?0.85:1.12)));
          slow=fast=0;resize();
        }
      }
      timings=[];stamp=now;
    }
    last=now;
    if(animated && now-t0>17000){animated=false;replay=false;update();frame(now);}
  }

  // Run only while the hero is on screen and the tab is visible; one still frame when motion is reduced.
  var running = false, visible = true, raf = 0;
  function loop(now) { frame(now); if(running) raf=requestAnimationFrame(loop); }
  function update() {
    var go=visible&&!document.hidden&&(!reduce||animated);
    if (go && !running) { running = true; last = 0; raf = requestAnimationFrame(loop); }
    else if (!go && running) { running = false; cancelAnimationFrame(raf); }
  }
  if (window.IntersectionObserver) new IntersectionObserver(function (en) { visible = en[0].isIntersecting; update(); }).observe(host);
  document.addEventListener("visibilitychange", update);
  options.refresh=()=>{scale=1;slow=fast=0;resize();if(!running)frame(performance.now());};
  options.restart=force=>{
    replay=force;animated=force&&reduce;t0=performance.now();
    update(); if(!running)frame(performance.now());
  };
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


