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
  var U = new Float32Array(84);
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
    const glide=(a,b,x)=>{
      const f=Math.max(0,Math.min(1,(x-a)/(b-a)));
      return f*f*f*(10+f*(6*f-15));
    };
    const climb = glide(-2.2,3.15,t);
    const dive = glide(2.75,6.6,t);
    const burial = glide(2.7,7.35,age);
    const x = stride*(t-1.2+0.38*ease(2.2,5.8,t));
    const y = -0.124+(0.305*climb-0.078*dive)*(1-0.94*burial) - 0.033*ease(0.6,2.8,lag)*climb;
    const z = 0.148*t + 0.068*ease(0.6,3.5,t);
    return [x,y,z];
  }

  // A reusable triangle strip across the exterior, rolled lip and inner cavity.
  // Lighting and texture are attached to the moving surface, not screen pixels.
  const steps=64, rings=78, hairs=336;
  const skinCount=rings*(steps+1);
  const packed=new Float32Array((skinCount+hairs*4)*6);
  const indices=new Uint16Array((rings-1)*steps*6+hairs*6);
  const roughness=new Float32Array(skinCount);
  const wave=new Float32Array((steps+1)*3);
  for(let j=0;j<=steps;j++){
    const a=2*Math.PI*j/steps;
    wave[3*j]=Math.cos(a);wave[3*j+1]=Math.sin(a);
    wave[3*j+2]=1+0.016*Math.sin(5*a)+0.006*Math.cos(9*a)+0.017*Math.sin(3*a);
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
  // A narrow lit spine with two shaded flanks keeps fine teeth legible in motion.
  const teeth=new Float32Array(hairs*6);
  for(let i=0;i<hairs;i++){
    const b=skinCount+4*i;
    indices.set([b,b+1,b+3,b+1,b+2,b+3],count);count+=6;
    const a=i*2.39996323+0.014*Math.sin(i*7.6);
    teeth.set([Math.cos(a),Math.sin(a),Math.cos(a+0.028),Math.sin(a+0.028),
      0.34+0.16*Math.sin(47.38*i)+0.066*Math.cos(17*i),
      (0.40+0.13*Math.cos(a)+0.078*Math.cos(73*i))*(1-i%3*0.23)],6*i);
  }
  function buildSurface(u){
    const scale=u[54], age=u[63], stride=u[67], dir=u[58];
    const sunSide=Math.max(-1,Math.min(1,(u[4]-0.5)*2))*dir;
    const day=ease(-8,12,u[9]), open=ease(-0.55,2.0,age)*(1-ease(4.05,5.8,age));
    // Fold the lip over the last wheel, then ease partway open on the descent.
    // Propagate a smaller contraction toward the neck after the rim moves.
    const bite=ease(2.00,2.61,age)*(1-0.68*ease(2.74,3.68,age));
    const gulp=ease(2.27,2.91,age)*(1-ease(2.95,3.83,age));
    function aperture(c,s){
      // Slightly stronger draw from above and below than from the sides.
      return 1-bite*(0.31+0.16*c*c+0.036*s*(3-4*s*s));
    }
    const radius=0.083+0.013*open;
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
      const collar=1-ease(0,0.52,lag);
      const hollow=1-Math.pow(roll,1.65);
      const base=lip ? radius*hollow :
        radius*(1+0.16*ease(0.1,1.8,lag)+0.026*Math.sin(lag*3.4)-0.023*(ledge===1?1:0));
      const d=lip ? -0.115*roll*roll+0.009*Math.sin(roll*6.28) : 0;
      const swallow=gulp*0.034*Math.exp(-((lag-0.24-0.82*ease(2.3,3.75,age))**2)/0.055);
      for(let j=0;j<=steps;j++){
        const c=wave[3*j],s=wave[3*j+1];
        const grit=roughness[i*(steps+1)+j];
        const nx=bx*c+cx*s, ny=by*c+cy*s, nz=bz*c+cz*s;
        const light=Math.max(0,ny*0.78+nx*sunSide*0.46-nz*0.33);
        const edge=Math.pow(Math.max(0,1-Math.abs(nz)),4)*Math.max(0,ny);
        const fold=ledge===1?0.78:ledge===2?1.02:0.94;
        const striation=0.012*Math.sin(k*2.9+4*c+3*s);
        let tone=(0.105+0.36*light+0.12*edge+0.036*grit+striation)*fold;
        // Give the bevel some reflected light while the inner wall darkens.
        const gather=1-aperture(c,s);
        if(lip)tone=(0.21+0.31*light+0.023*grit)*Math.exp(-roll*(6.2+2*bite))+0.009;
        else tone*=1+collar*(0.11*light-0.15*gather);
        const squeeze=lip ? 1-gather : 1-gather*collar+swallow;
        const plate=lip?1:1+0.012*Math.sin(7*c+8*s+k*0.36);
        emit(c,s,base*squeeze*wave[3*j+2]*plate*(1+(0.011-0.007*collar)*grit),d,tone,1);
      }
    }
    // Resolve the highlight at small sizes without widening the resting jaw.
    const pixelWidth=1.15/(u[1]*scale);
    for(let i=0;i<hairs;i++){
      const j=6*i,c=teeth[j],s=teeth[j+1],inner=i%3;
      const r=radius*aperture(c,s)*(0.93-0.105*inner);
      const d=-0.004-inner*0.014;
      const width=Math.min(r*0.045,Math.max(r*0.025,pixelWidth));
      const v=teeth[j+5]*(1.07-0.17*bite);
      emit(c*r+s*width,s*r-c*width,1,d,v*0.13,1);
      emit(c,s,r,d+0.0015,v,1.04);
      emit(c*r-s*width,s*r+c*width,1,d,v*0.13,1);
      emit(teeth[j+2],teeth[j+3],r*(1-teeth[j+4]*open-0.17*bite),d-0.024,v*0.24,1);
    }
    return packed;
  }

  // The wheels stay planted while the fork, saddle and rider absorb the terrain.
  // One small dynamic mesh. All parts, including the lamp, share the bite transform.
  const cycle = new Float32Array(6*1536);
  const tyre=[0.062,0.05,0.048], iron=[0.22,0.18,0.15], copper=[0.78,0.36,0.14],
        edgeMetal=[0.82,0.67,0.46], cloth=[0.32,0.22,0.16], coat=[0.57,0.43,0.29],
        lampColor=[1.0,0.89,0.61];
  let cursorBike=0;
  function vertexBike(x,y,z,c,k=1){
    cycle[cursorBike++]=x;cycle[cursorBike++]=y;cycle[cursorBike++]=z;
    cycle[cursorBike++]=c[0]*k;cycle[cursorBike++]=c[1]*k;cycle[cursorBike++]=c[2]*k;
  }
  function tube(ax,ay,bx,by,ra,rb,z,c){
    const d=Math.hypot(bx-ax,by-ay)||1, nx=(by-ay)/d, ny=(ax-bx)/d;
    const light=ny<=0?1.18:0.65, dark=ny<=0?0.65:1.18;
    vertexBike(ax+ra*nx,ay+ra*ny,z,c,light);vertexBike(bx+rb*nx,by+rb*ny,z,c,light);
    vertexBike(ax-ra*nx,ay-ra*ny,z,c,dark);
    vertexBike(ax-ra*nx,ay-ra*ny,z,c,dark);vertexBike(bx+rb*nx,by+rb*ny,z,c,light);
    vertexBike(bx-rb*nx,by-rb*ny,z,c,dark);
  }
  function disc(x,y,rx,ry,z,c,inner=0,segments=16){
    let a=1,b=0;
    for(let i=1;i<=segments;i++){
      const angle=i*2*Math.PI/segments, m=Math.cos(angle), n=Math.sin(angle);
      vertexBike(x+a*rx,y+b*ry,z,c,0.9-b*0.32);
      vertexBike(x+m*rx,y+n*ry,z,c,0.9-n*0.32);
      vertexBike(x+a*rx*inner,y+b*ry*inner,z,c,1.1);
      if(inner){
        vertexBike(x+a*rx*inner,y+b*ry*inner,z,c,1.1);
        vertexBike(x+m*rx,y+n*ry,z,c,0.9-n*0.32);
        vertexBike(x+m*rx*inner,y+n*ry*inner,z,c,1.1);
      }
      a=m;b=n;
    }
  }
  function buildBike(u){
    cursorBike=0;
    const t=u[2], lift=u[71], sink=u[73], brace=ease(0.16,0.9,u[63])*(1-lift);
    const airborne=4*lift*(1-lift);
    const spring=(0.026*Math.sin(t*14)+0.013*Math.sin(t*23))*(1-lift)+0.09*brace-0.06*airborne;
    const axle=0.91, spin=t*6.4-1.4*lift;
    for(const x of [-axle,axle]){
      disc(x,-0.39,0.40,0.40,0.1,tyre,0.62,24);
      disc(x,-0.39,0.27,0.27,0.13,coat,0.74);
      for(let i=0;i<5;i++){
        const a=spin+i*Math.PI*0.4;
        tube(x,-0.39,x+0.24*Math.cos(a),-0.39+0.24*Math.sin(a),0.042,0.026,0.15,iron);
      }
      disc(x,-0.39,0.115,0.115,0.2,edgeMetal,0,10);
    }
    const seat=-0.88+spring, grip=-1.18+spring;
    tube(-axle,-0.39,-0.06,seat+0.35,0.062,0.115,0.24,iron);
    tube(0.47,grip,axle,-0.39,0.057,0.065,0.24,edgeMetal);
    tube(-0.64,seat,0.27,seat+0.26,0.095,0.18,0.26,tyre);
    disc(0.04,seat+0.28,0.31,0.235,0.29,iron);
    tube(-1.27,seat-0.07,-0.24,seat+0.13,0.046,0.15,0.32,copper);
    tube(-0.66,seat,-0.12,seat,0.06,0.08,0.35,tyre);
    tube(0.0,seat+0.07,0.58,grip+0.13,0.16,0.17,0.36,copper);
    tube(0.56,grip+0.13,0.97,seat-0.03,0.18,0.045,0.39,coat);
    tube(0.59,grip,0.95,seat-0.1,0.042,0.065,0.4,lampColor);
    // Bent legs, articulated elbows, hood, dark visor and a wind-pulled scarf.
    const hipX=-0.36-0.10*airborne, hipY=seat-0.13-0.10*airborne;
    const shoulderX=0.05+0.10*brace-0.28*airborne-0.13*sink, shoulderY=hipY-0.51+0.1*brace-0.075*airborne;
    const headX=shoulderX+0.17,headY=shoulderY-0.24;
    tube(hipX,hipY,shoulderX,shoulderY,0.18,0.225,0.42,coat);
    tube(hipX-0.12,hipY-0.12,shoulderX-0.22,shoulderY,0.12,0.1,0.44,cloth);
    tube(hipX,hipY,0.19,seat+0.03,0.15,0.115,0.48,cloth);
    tube(0.19,seat+0.03,-0.12,seat+0.42,0.107,0.076,0.49,tyre);
    tube(-0.19,seat+0.42,0.1,seat+0.44,0.081,0.044,0.50,iron);
    tube(shoulderX,shoulderY,0.21,grip+0.09,0.106,0.085,0.54,cloth);
    tube(0.21,grip+0.09,0.55,grip,0.075,0.062,0.55,coat);
    disc(0.55,grip,0.082,0.076,0.56,tyre,0,8);
    disc(headX,headY,0.236,0.25,0.53,coat);
    tube(headX+0.025,headY-0.04,headX+0.26,headY-0.015,0.09,0.062,0.57,tyre);
    tube(headX+0.10,headY-0.08,headX+0.25,headY-0.06,0.019,0.024,0.58,edgeMetal);
    let sx=shoulderX+0.11,sy=shoulderY-0.11;
    for(let j=1;j<=6;j++){
      const f=j/6,x=shoulderX+0.11-f*(1.22-0.28*sink);
      const y=shoulderY-0.1+f*(0.11-0.34*airborne)+f*0.12*Math.sin(8*t-f*5);
      tube(sx,sy,x,y,0.093-0.067*(f-1/6),0.093-0.067*f,0.60,copper);
      sx=x;sy=y;
    }
    return cursorBike/6;
  }

  // Start in loose formation and peel away on staggered circuits. Both render
  // passes use the same position and heading, even while the carrier fades in.
  function patrol(t,aspect){
    // After the initial split, extend the return sweeps toward the center.
    const inner=Math.max((0.063-0.039*ease(8,14,t))*aspect,0.061);
    const outer=Math.max(inner,0.5*aspect-Math.max(0.108*aspect,0.061));
    const reach=Math.min(0.18*aspect,0.17);
    for(let i=0;i<2;i++){
      const j=76+4*i, side=i?1:-1;
      const phase=i ? t*0.202+0.29 : t*0.264+0.44;
      const velocity=side*Math.sin(phase);
      const x=0.5*aspect+side*(inner+(outer-inner)*0.5*(1-Math.cos(phase)));
      U[j]=x;
      U[j+1]=U[3]-(i?0.105:0.132)+0.004*Math.sin(phase+0.8*i);
      U[j+2]=2*ease(-0.24,0.24,velocity)-1;
      const sweep=i ? Math.sin(0.79*t+0.6) : -Math.sin(0.97*t+0.15);
      U[j+3]=x+reach*(0.42*velocity+0.58*sweep);
    }
    // Move the boundary with the pair so either light can check the middle.
    // Only the craft on the wake's side breaks off its regular sweep.
    const split=(U[76]+U[80])*0.5;
    const gap=Math.min(0.11*aspect,0.069);
    const margin=Math.min(0.079*aspect,0.053);
    for(let i=0;i<2;i++){
      const j=76+4*i, side=i?1:-1;
      const alert=U[59]*ease(0,0.13*aspect,side*(U[56]-split));
      const track=U[j]+reach*Math.tanh((U[56]-U[j])/reach);
      const aim=U[j+3]+(track-U[j+3])*alert;
      U[j+3]=i ? Math.min(aspect-margin,Math.max(split+gap,aim))
               : Math.max(margin,Math.min(split-gap,aim));
    }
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
    U[44] = fx; U[45] = fy; U[46] = fa; U[47] = Math.min(m ? 0.123 : 0.220, 0.22*w/h) * fs;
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
    const scale = m ? 0.45 : 1;
    const pull = strike && active ? ease(0.50,1.54,age) : 0;
    const sink = strike && active ? ease(1.40,2.74,age) : 0;
    const arc = 4*pull*(1-pull);
    U[72]=-0.52*pull-0.45*arc-0.66*sink+0.10*ease(0.18,0.48,age)*(1-pull)*(strike?1:0);
    U[73]=sink;
    U[74]=arc*scale*0.047;
    U[75]=(m?0.019:0.021)*(1-0.14*sink);
    const head = spine(age,0,stride);
    U[68]=vent+sign*scale*head[0];
    U[69]=scale*head[1];
    U[70]=scale*head[2];
    U[71]=pull;
    // Approach speed follows the animal on wide and portrait screens.
    const approach=sign*Math.min(Math.abs(velocity),stride*scale*0.86);
    const rider = strike ? vent+approach*Math.min(age,1.54)-
      12*(velocity-approach)*ease(2,12,-age) :
      from + sign*(aspect+0.44)*(local+2.2)/21;
    const wakeX = strike ? vent+velocity*Math.min(age,0)+sign*scale*stride*Math.max(0,age-0.5)*0.78 :
      from+sign*(aspect+0.44)*local/21;
    U[54]=scale; U[55]=vent;
    U[56]=wakeX; U[57]=strength; U[58]=sign; U[59]=extension;
    U[60]=rider; U[61]=strike && age>=2.80 ? 0 : strength;
    U[62]=strength*swell*ease(0.02,0.45,age);
    U[63]=strike && active ? age : -100;
    U[67]=stride;
    // Keep the flight path clear of the crown on portrait displays.
    if(m) U[46]*=1-ease(-1.8,0.3,age)*(1-ease(7.4,10.3,age))*(strike?1:0);
    U[64]=options.wind; U[65]=options.wire?1:0; U[66]=still?0:1;
    if(U[52]>0)patrol(t,aspect);
    else U.fill(0,76);
    return U;
  }
  window.FLDesert = { fill, spine, buildSurface, indices, buildBike, cycle };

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
  ride: vec4f, // bike pitch, throat travel, lift above chord and scale
  west: vec4f, east: vec4f, // ship x, y, heading and searchlight target x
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
// Projected barrel with rounded shoulders, foreshortened hoops and a deep axial port.
const hullAxis=vec2f(0.985,0.172);
const portStation=0.957;
fn hauler(q:vec2f,L:vec3f,sunC:vec3f,sky:vec3f,day:f32)->vec4f {
  let p=vec2f(dot(q,hullAxis),dot(q,vec2f(-hullAxis.y,hullAxis.x)));
  let aa=0.65/(u.a.y*u.fr.w);
  let shoulder=max(abs(p.x)-0.75,0.0);
  let radius=0.155-0.015*p.x*p.x-0.031*smoothstep(0.74,1.0,abs(p.x));
  let dist=length(vec2f(max(abs(p.x)-0.958,0.0)*1.85,p.y))-radius;
  let aft=length(vec2f(max(-p.x-0.81,0.0)*0.59,p.y))-radius;
  let mask=1.0-smoothstep(-aa,aa,max(dist,aft));
  if(mask<=0.0){return vec4f(0);}
  let v=clamp(p.y/radius,-1.0,1.0);
  let z=sqrt(max(0.0,1.0-v*v));
  let axis=p.x-0.052*z;
  let ring=min(abs(abs(axis+0.47)-0.067),min(abs(axis+0.47),abs(abs(axis-0.45)-0.038)));
  let band=1.0-smoothstep(0.002,0.007+aa,ring);
  let ribs=(1.0-smoothstep(0.006,0.012+aa,abs(fract((axis+0.7)*8.0)-0.5)/8.0))*
    (1.0-smoothstep(0.50,0.77,abs(axis)));
  let key=pow(max(0.0,0.51*z-0.85*v+0.12*L.x*p.x),3.0);
  let rim=pow(max(0.0,-v),9.0);
  let light=mix(vec3f(0.49,0.61,0.83),vec3f(0.98,0.85,0.70),day);
  let metal=0.93+0.14*noise(vec2f(axis*98.0,v*3.0));
  var col=(vec3f(0.038,0.036,0.041)+sky*0.038+light*(0.17*key+0.28*rim)+sunC*rim*0.24)*metal;
  col*=1.0-shoulder*1.5;
  col+=light*band*(0.085+0.12*z+0.07*key);
  col*=1.0-ribs*0.12;
  let mouth=length(vec2f((p.x-portStation)*2.12,p.y));
  let aperture=1.0-smoothstep(0.093-aa,0.093+aa,mouth);
  col=mix(col,vec3f(0.006)+light*0.028*smoothstep(0.034,0.093,mouth),aperture);
  col+=light*(0.08+0.11*max(0.0,v))*(1.0-smoothstep(0.002,aa+0.006,abs(mouth-0.099)));
  col*=1.0-0.16*(1.0-smoothstep(0.002,0.008+aa,abs(mouth-0.111)));
  return vec4f(col*mask,mask);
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
  // Two displaced banks race outward, leaving a depression that fills behind them.
  var banks=0.0;
  if(u.rd.w > -0.7 && u.rd.w < 8.2){
    let crash=u.rd.w>3.1;
    let dt=u.rd.w-select(select(-0.54,-0.28,u.ex.z<0.9),4.06,crash);
    let pulse=smoothstep(0.0,0.34,dt)*(1.0-smoothstep(0.45,2.92,dt));
    let impact=u.ex.w+u.wm.z*u.ex.z*u.env.w*select(-1.48,3.58,crash);
    let dx=abs(x-impact)/u.ex.z;
    let edge=(dx-0.054-0.095*max(dt,0.0))/0.054;
    banks=u.ex.z*pulse*(select(0.028,0.044,crash)*exp(-edge*edge)-0.024*exp(-dx*dx/0.015));
  }
  return u.wm.y*(0.037*heave*settle*mix(1.0,u.ex.z,vent)+banks);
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
  let solarSide=clamp((u.b.x-0.5)*2.0,-1.0,1.0);
  let L = normalize(vec2f(solarSide*0.72, -0.44-0.56*smoothstep(0.0,45.0,u.c.y)));
  let lit = clamp(dot(n, L), 0.0, 1.0);
  let day = smoothstep(-6.0, 12.0, u.c.y);
  let night = 1.0 - smoothstep(-9.0, -1.0, u.c.y);
  let shade = mix(col * 0.57, u.top.rgb * 0.72, 0.15);
  let light = col * 1.13 + u.sun.rgb * 0.045 * day;
  var c = mix(shade, light, pow(lit, 0.8));
  c = mix(c, col * 0.9, night * 0.75);
  // moonlight picks out the faces turned toward the moon
  let Lm = normalize(vec2f(u.mn.x * u.a.x / u.a.y - X, (u.mn.y - h) * 1.4));
  c += vec3f(0.07, 0.09, 0.14) * clamp(dot(n, Lm), 0.0, 1.0) * u.mn.w * abs(u.mn.z) * night;
  // Fine ripples compress along the slip face. Leeward sand receives bounced sky light.
  let fold = fbm(vec2f(X*3.0,y*9.0));
  let ridge = X*118.0+(y-h)*136.0+fold*26.0;
  let grain = sin(ridge)+0.24*sin(2.0*ridge+fold);
  let near=smoothstep(0.0,0.16,y-h);
  c *= 1.0 + rough*(0.023*grain*(0.45+0.55*near)+0.16*(fold-0.5));
  c *= 1.0 - 0.18*day*smoothstep(0.03,0.40,-slope*solarSide);
  c += u.hor.rgb * rough * 0.055 * (1.0-lit);
  let shadeX = u.fr.x*u.a.x/u.a.y+(u.fr.x-u.b.x)*0.6;
  c *= 1.0-0.29*day*u.fr.z*(1.0-smoothstep(0.2,0.54,abs(X-shadeX+0.5*(y-h))));
  let rim = exp(-max(y-h,0.0)*105.0)*u.b.w*(1.0-day*0.62)*(0.35+0.65*lit);
  return c + u.sun.rgb * rim * 0.22;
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
  let solarEdge=max(0.8/res.y,0.001);
  c = mix(c, u.sun.rgb, (1.0-smoothstep(r-solarEdge,r+solarEdge,d))*vis);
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
  // Blend haze into the material, never the celestial disc into the sand.
  // Only the narrow antialiasing band above each crest can sample the sky.
  let farX = X + ptr*0.004;
  let distant=hz-0.025-0.056*fbm(vec2f(farX*1.48+0.8,6.7))
    -0.014*crest(farX*0.85+0.33);
  let foothill=hz+0.021-0.088*fbm(vec2f(farX*1.9+2.0,2.4))
    -0.012*crest(farX*1.14+0.11);
  let edgeAA=1.35/res.y;
  let farCover=smoothstep(distant-edgeAA,distant,y);
  let hillCover=smoothstep(foothill-edgeAA,foothill,y);
  let solarHaze=u.sun.rgb*exp(-abs(X-sunP.x)*3.6)*0.105*u.b.w;
  let haze=mix(u.hor.rgb,u.d1.rgb,0.18);
  let farSand=haze+solarHaze+u.hor.rgb*0.024*exp(-max(0.0,y-distant)*88.0);
  let hillSand=mix(haze,u.d1.rgb,0.24)+solarHaze*0.65;
  c=mix(c,farSand,farCover);
  c=mix(c,hillSand,hillCover);
  // Analytic hull and axial launch port.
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
    if (abs(fq.x) < 1.12 && abs(fq.y) < 0.39) {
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
    // The port and launch path use the same projection. Stay on axis
    // until clear of the lip, then peel into separate descent lanes.
    if(fq.x>0.75 && fq.x<2.35 && fq.y>0.02 && fq.y<2.1){
      let port=hullAxis*portStation/dot(hullAxis,hullAxis);
      // Restart departures only once the port has cleared the mobile breach.
      let period=select(30.0,40.0,u.ex.z<0.9);
      let clock=max(0.0,t-select(0.0,15.5,u.ex.z<0.9));
      let wave=clock-period*floor(clock/period);
      for(var i=0;i<5;i++){
        let fi=f32(i);
        let age=wave-0.6-2.45*fi;
        if(age<0.0 || age>=16.0){continue;}
        let launchTime=t-age+29.0;
        let cycle=launchTime-130.0*floor(launchTime/130.0);
        if(cycle<23.0 || cycle>88.0){continue;}
        let lane=sin(fi*2.4);
        let turn=max(0.0,age-1.0);
        let run=0.42*(1.0-exp(-0.31*age));
        let bend=vec2f(0.0006+0.0018*lane,0.006+0.0009*lane);
        let pos=port+hullAxis*run+bend*turn*turn;
        let delta=fq-pos;
        let span=max(px*1.65,0.024+0.007*smoothstep(0.0,4.0,age));
        if(dot(delta,delta)>6.0*span*span){continue;}
        let heading=normalize(hullAxis*(0.1302*exp(-0.31*age))+2.0*bend*turn);
        let local=vec2f(dot(delta,heading),dot(delta,vec2f(-heading.y,heading.x)))/span;
        let width=px/span;
        let fuselage=length(local*vec2f(1.0,2.7))-1.0;
        let fin=max(abs(local.y)-0.88,abs(local.x+0.52*abs(local.y))-0.24);
        let cover=1.0-smoothstep(-width*0.55,width*0.55,min(fuselage,fin));
        let visible=smoothstep(0.0,0.19,age)*(1.0-smoothstep(9.0,16.0,age))*smoothstep(0.55,0.98,u.fr.z);
        let shell=mix(vec3f(0.035,0.038,0.048),vec3f(0.42,0.40,0.36),smoothstep(-0.1,0.48,-local.y));
        c=mix(c,shell,cover*visible);
        let jet=local+vec2f(0.85,0.0);
        c+=vec3f(1.0,0.68,0.36)*visible*exp(-dot(jet,jet)*10.5)*smoothstep(0.22,0.65,age)*(0.22+0.35*nt);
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
  if (y > h1-edgeAA) {
    ground = smoothstep(h1-edgeAA,h1,y);
    let lc = layer(u.d1.rgb, X, y, h1, dune(X + o1 - e, b1, 0.065, 0.9, 1.0), dune(X + o1 + e, b1, 0.065, 0.9, 1.0), e, sunP, 0.2);
    c = mix(c,mix(lc,u.hor.rgb+solarHaze,0.48),ground);
  }
  let h2 = dune(X + o2, b2, 0.11, 0.6, 7.0) - wake(X, t);
  if (y > h2-edgeAA) {
    // the swell only shapes the light near the crest it lifts, not the whole slope below it
    let wf = exp(-max(y-h2,0.0)*70.0);
    let lc = layer(u.d2.rgb, X, y, h2, dune(X + o2 - e, b2, 0.11, 0.6, 7.0) - wake(X - e, t) * wf - wake(X, t) * (1.0 - wf), dune(X + o2 + e, b2, 0.11, 0.6, 7.0) - wake(X + e, t) * wf - wake(X, t) * (1.0 - wf), e, sunP, 0.5);
    c = mix(c,mix(lc,u.hor.rgb,0.16),smoothstep(h2-edgeAA,h2,y));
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
      let rs = u.ride.w;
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
      let tq = vec2f(q.x + 1.02, q.y + 0.23 - q.x * 0.19 - q.x*q.x*0.023);
      let tail = exp(-max(-tq.x, 0.0) * 0.38) * (1.0-smoothstep(-0.5,0.0,tq.x)) * exp(-tq.y * tq.y / (0.09 + 0.095 * abs(tq.x)));
      c = mix(c, sandC, clamp(tail * smoothstep(0.35, 0.75, fbm(vec2f(X * 140.0 + t * 8.0 * u.wm.z, y * 140.0))), 0.0, 1.0) * 0.8 * contact);
    }
    // Turbulence runs along the track even after the leading edge has submerged.
    let age=u.rd.w;
    if(age > -2.0 && age < 11.0 && abs(y-line)<0.30){
      let down=(u.wm.x-X)*u.wm.z;
      let height=line-y;
      let wind=fbm(vec2f(17.0*X-t*0.41,23.0*y+t*0.8));
      let billow=fbm(vec2f(X*32.0+t*0.31,y*41.0+t*0.64)+wind);
      let pulse=smoothstep(-2.0,0.3,age)*(1.0-smoothstep(6.1,11.0,age));
      let width=(0.09+0.075*wind+0.09*smoothstep(2.0,8.0,age))*u.ex.z;
      let mound=vec2f((down-0.08*u.ex.z)/width,(height/u.ex.z-0.032)/(0.053+0.087*wind));
      let dust=exp(-dot(mound,mound)*1.35)*smoothstep(0.24,0.83,wind*0.65+billow*0.62)*(1.0-smoothstep(0.22,0.30,abs(height)));
      let shade=exp(-abs(height+0.012)*42.0-abs(down-0.14)*5.3)*(1.0-smoothstep(0.22,0.30,abs(height)));
      c*=1.0-0.52*shade*u.wm.w;
      c=mix(c,mix(sandC,u.sun.rgb,0.12*day*wind),min(0.52,0.95*dust*pulse));
    }
  }
  let h3 = dune(X + o3, b3, 0.15, 0.42, 13.0);
  if (y > h3-edgeAA) {
    let lc=layer(u.d3.rgb, X, y, h3, dune(X + o3 - e, b3, 0.15, 0.42, 13.0), dune(X + o3 + e, b3, 0.15, 0.42, 13.0), e, sunP, 0.85);
    c=mix(c,lc,smoothstep(h3-edgeAA,h3,y));
  }

  // Night patrol. Aim directly at the moving ridge under each assigned target.
  if (u.ex.x > 0.001) {
    for (var i = 0; i < 2; i++) {
      let fi = f32(i);
      let craft=select(u.west,u.east,i==1);
      let cp=craft.xy;
      let dir=craft.z;
      let r = vec2f(X, y) - cp;
      let hp=vec2f(craft.w,ridgeAt(craft.w)+0.029);
      let L=length(hp-cp);
      let bd=(hp-cp)/L;
      let along = dot(r, bd);
      let perp = abs(r.x * bd.y - r.y * bd.x);
      let wdt = 0.005 + max(0.0,along) * 0.15;
      let dust = 0.6 + 0.4 * fbm(vec2f(X * 9.0 - t * 0.4, y * 9.0 + t * 0.1));
      let shaft = (1.0-smoothstep(wdt*0.15,wdt,perp))*step(0.0,along)*(1.0-smoothstep(L*0.88,L*1.03,along))*(0.3+0.7*exp(-along*5.0))*dust;
      c += vec3f(0.7, 0.82, 1.0) * shaft * 0.24 * u.ex.x;
      let rx = min(0.09*aspect,0.012 + L * 0.16);
      let pq = (vec2f(X, y) - hp) / vec2f(rx * 1.3, rx * 0.36);
      let onMid = smoothstep(h2 - 0.002, h2 + 0.004, y) * (1.0-smoothstep(h3 - 0.004, h3 + 0.002, y));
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
  // Screen-space bloom and the horizontal flare end at the uppermost ridge.
  let skyline=min(min(distant,foothill),min(h1,min(h2,h3)));
  let skyMask=1.0-smoothstep(skyline-0.013,skyline,y);
  c += u.sun.rgb * exp(-d * 3.0) * 0.12 * u.b.w * skyMask;
  // a long flare along the horizon while the sun is low
  let low = 1.0 - smoothstep(2.0, 14.0, abs(u.c.y));
  c += u.sun.rgb * exp(-abs(y - sunP.y) * 25.0) * exp(-abs(X - sunP.x) * 2.0) * 0.085 * low * u.b.w * skyMask;
  c += (hash(pos.xy) - 0.5) * 0.008;
  let v = uv - vec2f(0.5, 0.45);
  c *= 1.0 - dot(v, v) * 0.35;
  return vec4f(clamp(c, vec3f(0.0), vec3f(1.0)), 1.0);
}
// Patrol geometry and the bike share a depth buffer with the burrower. Local units are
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
// Measure both tyre contacts. Lift from that chord, pitch nose-up, then let
// the rear wheel pass behind the lip first. Depth varies along the chassis.
@vertex fn bike(@location(0) part:vec3f,@location(1) paint:vec3f)->Vertex {
  let dir=u.wm.z;
  let pull=u.jaw.w;
  let sink=u.ride.y;
  let unit=u.ride.w;
  let dx=0.91*unit;
  let rear=ridgeAt(u.rd.x-dir*dx);
  let front=ridgeAt(u.rd.x+dir*dx);
  let slope=atan((front-rear)/(2.0*dx));
  let pitch=slope*(1.0-pull)+u.ride.x;
  let cs=cos(pitch);let sn=sin(pitch);
  let ground=vec2f(u.rd.x+dir*unit*sin(slope),0.5*(rear+front)-unit*cos(slope));
  let mouth=vec2f(u.jaw.x,breachOrigin()-u.jaw.y);
  let targetPoint=mouth+vec2f(dir*(0.028-0.053*sink),0.014*sink)*u.ex.z;
  let center=mix(ground,targetPoint,pull)-vec2f(0.0,u.ride.z);
  let p=vec2f(part.x,part.y+1.0)*unit;
  let xy=center+vec2f(dir*(cs*p.x-sn*p.y),sn*p.x+cs*p.y);
  let depthAtJaw=0.51-0.29*u.jaw.z;
  let travel=mix(-0.092,0.148,sink)-0.070*part.x;
  let depth=mix(0.24,depthAtJaw+travel*u.ex.z,pull)-part.z*0.004;
  let day=smoothstep(-8.0,10.0,u.c.y);
  let light=mix(vec3f(0.43,0.54,0.72),vec3f(1.0,0.97,0.91),day);
  let rim=(0.045+0.07*pull)*max(0.0,-part.y-0.7);
  let lit=paint*light+rim*u.hor.rgb;
  let color=select(lit,paint,paint.r>0.95 && paint.g>0.76);
  var out:Vertex;
  out.pos=vec4f(2.0*xy.x*u.a.y/u.a.x-1.0,1.0-2.0*xy.y,depth,1.0);
  out.tint=vec4f(color*(1.0-0.42*sink),u.rd.y*(1.0-0.1*u.env.x));
  out.bary=vec3f(1.0);
  return out;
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
  {
    let fi=f32(i/12u); let j=i%12u;
    let craft=select(u.west,u.east,fi>0.5);
    let yaw=craft.z;
    anchor=craft.xy;
    bank=-yaw*0.038; opacity=u.ex.x;

    if(j<8u){
      let s=select(-1.0,1.0,j%2u==0u);
      // Rotate each blade around its inboard end, fixed to the fuselage.
      let pair=f32(j/2u);
      let phase=t*10.8+fi*1.7-pair*0.34;
      let lift=0.13+pair*0.07+0.072*sin(phase);
      let hinge=vec2f(0.43-pair*0.42+s*0.08,-0.43+pair*0.022);
      size=vec3f(1.45-pair*0.13,0.045,0.075);
      rot=-s*lift;
      offset=hinge+s*size.x*vec2f(cos(rot),sin(rot));
      point.y*=mix(1.0,0.25,smoothstep(-0.5,1.0,point.x*s));
      opacity*=0.74;
      paint=vec3f(0.28,0.32,0.38);
    } else if(j==8u){size=vec3f(1.46,0.23,0.32);offset.y=-0.29;paint=vec3f(0.24,0.25,0.26);}
    else if(j==9u){size=vec3f(0.49,0.22,0.28);offset=vec2f(0.91,-0.34);paint=vec3f(0.25,0.36,0.39);}
    else if(j==10u){size=vec3f(0.77,0.075,0.09);offset=vec2f(-1.5,-0.42);rot=0.18;}
    else {size=vec3f(0.12);lamp=1.0;depth=0.35;}
    if(j>=8u){
      offset.x*=yaw;
      size.x*=mix(0.46,1.0,abs(yaw));
      rot*=yaw;
      if(j<=9u){
        // Rounded cabin and canopy, 12 longitude by 6 latitude cells.
        let lon=(f32(face%12u)+0.5+0.5*p.x)*0.52359878;
        let lat=(f32(face/12u)-2.5+0.5*p.y)*0.52359878;
        point=vec3f(cos(lat)*cos(lon),sin(lat),cos(lat)*sin(lon));
        norm=normalize(point/size);
      }
    }
  }

  let part=point*size;
  let local=offset+vec2f(cos(rot)*part.x-sin(rot)*part.y,sin(rot)*part.x+cos(rot)*part.y);
  let xy=anchor+unit*vec2f(dir*(local.x*cos(bank)-local.y*sin(bank))+part.z*0.2,local.y*cos(bank)+local.x*sin(bank)-part.z*0.17);
  let day=smoothstep(-9.0,9.0,u.c.y);
  let light=normalize(vec3f(u.b.x*aspect-anchor.x,-0.6,0.32));
  let litNormal=normalize(vec3f(cos(rot)*norm.x-sin(rot)*norm.y,sin(rot)*norm.x+cos(rot)*norm.y,norm.z));
  let diffuse=max(0.0,dot(litNormal,light));
  var color=paint*(0.19+0.29*day+0.51*diffuse)+u.hor.rgb*0.09;
  color=mix(color,vec3f(1,0.83,0.54),lamp);
  var out:Vertex;
  out.pos=vec4f(2.0*xy.x/aspect-1.0,1.0-2.0*xy.y,depth-part.z*0.09,1.0);
  out.tint=vec4f(color,opacity*(1.0-0.17*u.env.x));
  out.bary=vec3f(0); out.bary[v%3u]=1.0;
  return out;
}
@fragment fn material(inV:Vertex)->@location(0) vec4f {
  let edges=smoothstep(vec3f(0),max(vec3f(0.00001),fwidth(inV.bary)*1.25),inV.bary);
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
  let light=0.77+0.28*warp+0.07*cos(48.0*x+v*6.0)*clamp((u.b.x-0.5)*2.0,-1.0,1.0);
  let tint=select(u.d2.rgb,u.d3.rgb,nearPlane)*light;
  var vert:Vertex;
  vert.pos=vec4f(uv.x*2.0-1.0,1.0-y*2.0,select(0.94,0.92,nearPlane)-relief,1.0);
  vert.tint=vec4f(tint,select(0.035,0.06,nearPlane)*smoothstep(0.0,0.20,uv.y)*smoothstep(-6.0,5.0,u.c.y)*(1.0-0.32*u.env.x));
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
  let stream=noise(vec2f((x-u.jaw.x*0.42)*194.0/u.ex.z+wind*3.4,y*33.0/u.ex.z-t*4.0));
  let grain=hash(v.pos.xy)-0.5;
  let boundary=height/u.ex.z+(wind-0.5)*0.018+0.006;
  if(boundary<0.0){discard;}
  // Loose sand catches the light above the darker, packed contact edge.
  let mist=exp(-boundary*21.0)*(0.17+0.46*wind);
  let trickle=smoothstep(0.46,0.96,stream)*exp(-boundary*13.0)*0.31;
  let sand=mix(u.d2.rgb,mix(u.d1.rgb,u.hor.rgb,0.48),smoothstep(0.0,0.036,boundary));
  let weather=noise(vec2f(x*310.0,y*233.0));
  var shaded=mix(v.albedo*(0.92+0.16*weather)+grain*0.007,sand,clamp(mist+trickle,0.0,0.87));
  if(u.env.y>0.5){shaded+=vec3f(0.32,0.22,0.1)*step(0.94,fract(height*70.0));}
  return vec4f(shaded,smoothstep(0.0,0.014,boundary));
}


// A ballistic sheet of displaced sand: two contact bursts and a continuous
// cascade shed from the curved body. Each grain's seed and birth are stable.
// No per-frame buffers/allocations, compute dispatch, or fullscreen particle loop.
struct SandVertex {
  @builtin(position) pos:vec4f,
  @location(0) uv:vec2f,
  @location(1) world:vec2f,
  @location(2) tint:vec4f,
  @location(3) kind:f32,
}
fn glide(a:f32,b:f32,x:f32)->f32{
  let f=clamp((x-a)/(b-a),0.0,1.0);
  return f*f*f*(10.0+f*(6.0*f-15.0));
}
fn sandSpine(age:f32,lag:f32)->vec2f{
  let t=age-lag;
  let climb=glide(-2.2,3.15,t);
  let dive=glide(2.75,6.6,t);
  let burial=glide(2.7,7.35,age);
  let x=u.env.w*(t-1.2+0.38*smoothstep(2.2,5.8,t));
  let y=-0.124+(0.305*climb-0.078*dive)*(1.0-0.94*burial)-0.033*smoothstep(0.6,2.8,lag)*climb;
  return vec2f(u.ex.w+u.wm.z*u.ex.z*x,breachOrigin()-u.ex.z*y);
}
@vertex fn sandSplash(@builtin(vertex_index) v:u32,@builtin(instance_index) id:u32)->SandVertex{
  let quad=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1));
  let q=quad[v%6u];
  let scale=u.ex.z;
  let seed=f32(id);
  let h=hash(vec2f(seed,1.74));
  let r=hash(vec2f(seed,8.19));
  let k=hash(vec2f(seed,9.81));
  let j=hash(vec2f(seed,14.27));
  // Each event has a dense core, falling clumps and a low, longer-lived skirt.
  // Stagger the two sides so the crest breaks unevenly along the body.
  let group=id/192u;
  let crash=group==1u;
  let shed=group==2u;
  let side=select(-1.0,1.0,id%2u==1u);
  let sheet=(!shed && id%192u<54u) || (shed && id%192u<40u);
  let dust=!sheet && j>0.74;
  let start=select(select(-0.50,-0.22,scale<0.9),4.04,crash);
  let birth=select(start+0.056*side+select(1.33,1.52,crash)*h*h,0.16+h*5.5,shed);
  let age=u.rd.w-birth;
  let lifetime=select(select(1.27,1.04,shed)+0.48*r,2.1+0.59*r,dust);
  if(age<=0.0 || age>=lifetime){
    var inactive:SandVertex;
    inactive.pos=vec4f(2.0,2.0,0.0,1.0);
    inactive.uv=vec2f(0.0);inactive.world=vec2f(0.0);
    inactive.tint=vec4f(0.0);inactive.kind=0.0;
    return inactive;
  }
  let fade=smoothstep(0.0,0.10,age)*(1.0-smoothstep(lifetime*0.46,lifetime,age));
  let lag=select(0.0,0.44+1.75*r,shed);
  let source=sandSpine(birth,lag);
  let rootX=source.x+side*scale*(0.018+0.062*j);
  let surfaceY=ridgeAt(rootX);
  let rootY=select(surfaceY+scale*0.005,min(surfaceY,source.y+scale*0.028),shed);
  let momentum=select(1.0,1.25,crash);
  let lateral=select((0.055+0.19*r)*momentum,0.03+0.059*j,shed);
  let vx=side*lateral+u.wm.z*select(0.018,0.053,crash);
  let loft=select(0.19+0.20*k,0.10+0.093*k,dust)*select(1.0,1.12,crash);
  let vy=select(loft,0.014+0.061*k,shed);
  let gravity=select(0.58,0.24,dust);
  let drift=select(0.0,0.024,dust)*(u.env.x+0.4);
  let path=vec2f(vx*age+drift*age*age,0.5*gravity*age*age-vy*age);
  let speed=vec2f(vx+2.0*drift*age,gravity*age-vy);
  let radius=max(1.1/u.a.y,scale*(0.0019+0.0031*j));
  let tuft=scale*(0.030+0.036*k)*(1.0+0.43*age);
  var center=vec2f(rootX,rootY)+scale*path;
  var heading=normalize(speed+vec2f(0.00001,0.0));
  var size=select(vec2f(radius*(1.1+2.6*length(speed)),radius*0.77),vec2f(tuft,tuft*0.57),dust);
  if(sheet){
    // Thick at the root, ragged at the ballistic leading edge.
    let tail=vec2f(rootX,rootY)+scale*vec2f(path.x*0.26,select(0.018,-0.015,shed));
    let span=center-tail;
    center=(center+tail)*0.5;
    heading=normalize(span);
    size=vec2f(length(span)*0.64,scale*(0.013+j*0.016+0.014*age)*select(1.0,0.40,shed));
  }
  let perpendicular=vec2f(-heading.y,heading.x);
  let xy=center+heading*q.x*size.x+perpendicular*q.y*size.y;
  let depth=select(0.16,0.68,r<0.24);
  let day=smoothstep(-7.0,12.0,u.c.y);
  let lit=mix(u.d2.rgb,u.hor.rgb,0.24+0.47*k)+u.sun.rgb*day*0.12+vec3f(0.08,0.09,0.13)*(1.0-day);
  let alpha=fade*u.wm.y*select(select(0.86,0.25,dust),0.64,sheet)*select(1.0,0.73,shed);
  var out:SandVertex;
  out.pos=vec4f(2.0*xy.x*u.a.y/u.a.x-1.0,1.0-2.0*xy.y,depth,1.0);
  out.uv=q;out.world=xy;out.tint=vec4f(lit,alpha);out.kind=select(select(0.0,1.0,dust),2.0,sheet);
  return out;
}
@fragment fn sandMaterial(inV:SandVertex)->@location(0) vec4f{
  let q=inV.uv;
  let grain=noise(inV.world*vec2f(108.0,88.0)/u.ex.z+vec2f(-0.47,1.39)*u.a.z);
  let above=1.0-smoothstep(0.0,0.041*u.ex.z,inV.world.y-ridgeAt(inV.world.x));
  var cover=1.0-smoothstep(0.15,1.0,length(q));
  var rgb=inV.tint.rgb;
  if(inV.kind>1.5){
    let w=0.83-0.28*q.x+0.46*(grain-0.5);
    let band=abs(q.y+0.20*(grain-0.5));
    cover=(1.0-smoothstep(0.04,w,band))*(1.0-smoothstep(0.41,1.0,abs(q.x)));
    cover*=0.48+0.52*grain;
    rgb*=0.79+0.23*q.x+0.21*grain;
  }else if(inV.kind>0.5){
    cover*=0.40+0.56*grain;
  }
  return vec4f(rgb,inV.tint.a*cover*above);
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
  const makePipeline = (vertex,fragment,buffers=[],depthWrite=true)=>device.createRenderPipelineAsync({
    layout:'auto', vertex:{module,entryPoint:vertex,buffers},
    fragment:{module,entryPoint:fragment,targets:[{format,blend:{
      color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},
      alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}
    }}]}, depthStencil:{format:'depth24plus',depthWriteEnabled:depthWrite,depthCompare:'less-equal'}
  });
  const meshLayout=[{arrayStride:24,attributes:[
    {shaderLocation:0,offset:0,format:"float32x3"},
    {shaderLocation:1,offset:12,format:"float32x3"}
  ]}];
  let models,terrain,animal,splash,bike;
  try {
    [terrain, models, animal, splash, bike] = await Promise.all([
      makePipeline("terrain", "slopes"),
      makePipeline("model", "material"),
      makePipeline("burrower","cutbank",meshLayout),
      makePipeline("sandSplash","sandMaterial",[],false),
      makePipeline("bike","material",meshLayout)
    ]);
  } catch(error){console.warn('Scene geometry unavailable',error);return;}
  const bikeBind=device.createBindGroup({layout:bike.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:ubuf}}]});
  const bikeBuffer=device.createBuffer({size:cycle.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
  const splashBind=device.createBindGroup({layout:splash.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:ubuf}}]});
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
    const bikeVertices=U[61]>0?buildBike(U):0;
    if(bikeVertices)device.queue.writeBuffer(bikeBuffer,0,cycle,0,bikeVertices*6);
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

      if(U[52]>0) for(const base of [0,12]){
        geometry.draw(36,8,0,base);
        geometry.draw(432,2,0,base+8);
        geometry.draw(36,2,0,base+10);
      }
      if(U[63]>-1.0 && U[63]<9.3 && U[57]>0.001){
        geometry.setPipeline(splash);
        geometry.setBindGroup(0,splashBind);
        geometry.draw(6,576);
      }

      if(bikeVertices){
        geometry.setPipeline(bike);
        geometry.setBindGroup(0,bikeBind);
        geometry.setVertexBuffer(0,bikeBuffer);
        geometry.draw(bikeVertices);
      }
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



