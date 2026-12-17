const fs=require('fs'), assert=require('node:assert/strict'), vm=require('node:vm');
const read=p=>fs.readFileSync(p,'utf8');
for(const p of ['studio.js','site.js','desert.js']) new vm.Script(read(p));
const html=read('index.html'), studio=read('studio.js');
const ids=[...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length);
for(const [,id] of studio.matchAll(/id\('([^']+)'\)/g))assert((html+studio).includes('id="'+id+'"'),id);
const state={mobile:false,hz:.6,x:.7,y:.25,scale:1,glow:1,stars:0,elev:20,moon:{x:.2,y:.4,k:1,vis:0},patrol:1,c:Object.fromEntries(['top','mid','low','hor','d1','d2','d3','sun'].map(k=>[k,[1,.6,.3]]))};
const w={FLSky:{host:{querySelector:()=>({})}},sceneOptions:{wind:0,wire:false}};
vm.runInNewContext(read('desert.js').split('  var WGSL')[0]+'window.force=()=>{replay=true}})();',{window:w,navigator:{gpu:{}}});
w.force();
let n=0;
for(const [width,height] of [[320,640],[390,844],[650,834],[360,475],[820,520],[1440,720],[2560,720]]){
 state.mobile=width<=760;
 let breach=0,catchAt=0,peak=0,hold=0;
 const aspect=width/height;
 let leftmost=aspect,rightmost=0,lastWest,lastEast,splitAtStart;
 let westTurn=0,eastTurn=0;
 for(let i=0;i<6000;i++){
 let t=i/60;
 const u=w.FLDesert.fill(state,t,width,height,0,0,false);
 assert.equal(u.length,84);
 assert(u.every(Number.isFinite));
 // Protect separate search areas even during a breach and a carrier transit.
 const west=u[79],east=u[83];
 assert(u[76]>=0.06 && u[80]<=aspect-0.06 && u[80]-u[76]>0.12,'wing clearance');
 assert(west>0 && east<aspect && east-west>=Math.min(0.21*aspect,0.137),'beam separation');
 if(i){
   assert(Math.max(Math.abs(west-lastWest),Math.abs(east-lastEast))<0.005*aspect,'searchlight jumped');
 }else{
   splitAtStart=u[80]-u[76];
   assert(u[78]<0 && u[82]>0,'start facing out');
 }
 if(t===8)assert(u[80]-u[76]>splitAtStart+0.30*aspect,'patrol must fan out');
 if(!westTurn && u[78]>0)westTurn=t;
 if(!eastTurn && u[82]<0)eastTurn=t;
 if(t<=30){
   leftmost=Math.min(leftmost,west);
   rightmost=Math.max(rightmost,east);
 }
 lastWest=west;lastEast=east;
 if(!breach&&u[63]>0){
   breach=t;
   const center=u[55]*height/width;
   assert(state.mobile ? center>0.31&&center<0.37 : center>0.55&&center<0.62);
 }
 if(state.mobile && u[46]>0)assert(u[45]>0.34 && u[47]*height/width<=0.221);
 if(!catchAt&&u[62]>0)catchAt=t;
 if(u[59]>0.92){
   const [dx,dy]=w.FLDesert.spine(u[63],0,u[67]);
   const headX=u[55]+u[58]*dx;
   assert(headX>0.075 && headX<width/height-0.075);
   if(u[63]>=2.8)assert(!u[61]);
   if(u[63]<2.62)assert.equal(u[61],1);
   assert(Math.abs(u[54]-(state.mobile?0.45:1))<1e-6);
   if(state.mobile) assert.equal(u[46],0);
   if(t<20)hold++;
   peak=Math.max(peak,dy);
 }
 if(i%10===0 && u[63]>-1.2 && u[63]<7.5){
   const verts=w.FLDesert.buildSurface(u);
   assert(verts.every(Number.isFinite));
   const rim=68*65*6;
   const opposite=rim+32*6;
   for(let k=0;k<3;k++)assert(Math.abs((verts[rim+k]+verts[opposite+k])/2-u[68+k])<0.006);
   if(u[63]>1.7 && u[63]<2.1)assert.equal(u[71],1);
   const path=w.FLDesert.spine;
   const a=path(u[63],0,u[67]),b=path(u[63]+0.1,0,u[67]);
   assert(b[0]>a[0] && b[2]>a[2], 'Head must advance throughout the dive');
   assert(path(u[63],7.75,u[67])[1]<-0.10,'Rear section must remain below sand');
   assert(path(u[63],1,u[67])[0]<a[0]);
   if(u[63]>2 && u[63]<3.5){
     for(let j=68*65*6;j<verts.length;j+=6){
       assert(verts[j]>0 && verts[j]<width/height,'Crown clipped');
     }
   }
 }
 n++;
 }
 assert(breach&&catchAt>breach&&catchAt<17 && peak>0.175 && hold>65);
 assert(eastTurn-westTurn>2,'stagger the return legs');
 assert(leftmost<0.13*aspect && rightmost>0.87*aspect,'reach both flanks');
 console.log(width,breach,catchAt);
 const u=w.FLDesert.fill(state,35,width,height,0,0,true);
 for(let i of [46,52,57,61,66])assert.equal(u[i],0);
 assert(u.subarray(76).every(v=>v===0));
}
// First visit must expose the new profile without requiring a replay.
state.mobile=true;
const fresh={FLSky:w.FLSky,sceneOptions:w.sceneOptions};
vm.runInNewContext(read('desert.js').split('  var WGSL')[0]+'})();',{window:fresh,navigator:{gpu:{}}});
const peakFrame=fresh.FLDesert.fill(state,5,650,834,0,0,false);
assert.equal(peakFrame[59],1);
assert.equal(peakFrame[61],0);
assert.equal(peakFrame[46],0);
assert.equal(fresh.FLDesert.fill(state,11,650,834,0,0,false)[59],0);
const mesh=w.FLDesert.buildSurface(peakFrame);
assert(w.FLDesert.indices.every(i=>i<mesh.length/6));
assert.equal(w.FLDesert.indices.length%3,0);
// Each tooth has two shaded sides sharing a lit spine and a single tip.
// Check that changing resolution cannot separate them or widen the mouth.
function checkTeeth(height,age){
 const u=w.FLDesert.fill(state,5+age,height*0.75,height,0,0,false);
 const v=w.FLDesert.buildSurface(u), indices=w.FLDesert.indices;
 const first=78*65, tips=[];
 for(let b=first,i=77*64*6;b<v.length/6;b+=4,i+=6){
   assert.deepEqual([...indices.subarray(i,i+6)],[b,b+1,b+3,b+1,b+2,b+3]);
   const p=b*6;
   const width=Math.hypot(...[0,1,2].map(k=>v[p+k]-v[p+12+k]));
   assert(width>0 && width<0.01*u[54]);
   assert(v[p+9]>v[p+3] && v[p+9]>v[p+15]);
   tips.push(...v.subarray(p+18,p+21));
 }
 assert.equal(tips.length,336*3);
 return tips;
}
for(const age of [1.95,2.66,3.7])assert.deepEqual(checkTeeth(360,age),checkTeeth(1440,age));
state.mobile=false;
console.log(n,'finite frames, reduced motion, syntax and IDs OK');
const shader=read('desert.js');
// Both distant layers must fully replace the sky by the time they reach the crest.
assert(shader.includes('c=mix(c,farSand,farCover)'));
assert(shader.includes('c=mix(c,hillSand,hillCover)'));
for(const h of ['distant','foothill','h1','h2','h3']){
 assert(shader.includes('smoothstep('+h+'-edgeAA,'+h+',y)'));
}
assert.equal(shader.match(/\* skyMask;/g).length,2,'Mask both bloom and flare');
assert.equal(shader.match(/select\(u.west,u.east,/g).length,2,'share routes between lamps and hulls');
assert(shader.includes('hullAxis*portStation/dot(hullAxis,hullAxis)'));
assert(!shader.includes('sign(X-sunP.x)'));
assert(!shader.includes('sign(u.b.x-uv.x)'));
assert(!shader.includes('abs(y-hz)<0.16'));
assert(shader.includes('geometry.draw(6,576)'));
assert(shader.includes('for(const base of [0,12])'));
assert(shader.includes('makePipeline("sandSplash","sandMaterial",[],false)'));
const bikeSize=w.FLDesert.buildBike(peakFrame);
assert(bikeSize%3===0 && bikeSize*6<=w.FLDesert.cycle.length);
for(const [width,height] of [[360,472],[390,844],[1440,720],[2560,720]]){
 state.mobile=width<760;
 for(const pass of [0,2,3]){
   let prevX,depth=0;
   for(let i=-1150;i<=285;i++){
     const age=i/100, u=w.FLDesert.fill(state,40*pass+5+age,width,height,0,0,false);
     if(prevX!==undefined)assert((u[60]-prevX)*u[58]>=0,'bike reversed during approach');
     prevX=u[60];
     if(i%10===0 && u[61]>0){
       assert.equal(w.FLDesert.buildBike(u),bikeSize);
       assert(w.FLDesert.cycle.subarray(0,bikeSize*6).every(Number.isFinite));
     }
     assert(u[73]>=depth && u[73]<=1);
     depth=u[73];
     if(age>=0 && age<=2.74) assert.equal(u[61],1,'opacity cut before occlusion');
     if(age>2.81) assert.equal(u[61],0);
     if(age>1.55 && age<2.62) assert.equal(u[71],1);
   }
   assert.equal(depth,1);
   // Measure across the moving rim in 3D so the dive angle cannot mimic a bite.
   function span(age){
     const u=w.FLDesert.fill(state,40*pass+5+age,width,height,0,0,false);
     const v=w.FLDesert.buildSurface(u);
     function diameter(j){
       const i=(68*65+j)*6;
       return Math.hypot(...[0,1,2].map(k=>v[i+k]-v[i+32*6+k]));
     }
     return [diameter(0),diameter(16)];
   }
   const open=span(2),closing=span(2.3),held=span(2.66),relaxed=span(3.7);
   for(let axis=0;axis<2;axis++){
     assert(open[axis]>closing[axis] && closing[axis]>held[axis]);
     assert(held[axis]>0.45*open[axis] && held[axis]<0.75*open[axis]);
     assert(relaxed[axis]>0.8*open[axis] && relaxed[axis]<open[axis]);
   }
   assert(held[0]/open[0]<held[1]/open[1],'Top and bottom should draw in more');
 }
 const escape=w.FLDesert.fill(state,47,width,height,0,0,false);
 assert.equal(escape[63],-100);assert.equal(escape[73],0);assert.equal(escape[61],1);
}
state.mobile=false;
console.log('Bike approach, mesh, intake and escape OK');
const rows=[];
const el=k=>({value:0,hidden:true,dataset:{example:k},classList:{add(){},remove(){},contains(){return false}},setAttribute(){},focus(){},showModal(){},querySelector(){return {getContext:()=>new Proxy({},{get:()=>()=>{}})}}});
const demos=[0,1,2].map(el),elements={},get=k=>elements[k]??=el(k);
const hero=el();hero.querySelector=()=>get('toggle');
const document={getElementById:get,querySelector:()=>hero,querySelectorAll:q=>q==='[data-example]'?demos:[],addEventListener(){}};
const window={};vm.runInNewContext(studio,{window,document,addEventListener(){},FLSky:{setTime:m=>rows.push(m)}});
get('toggle').onclick();assert.equal(get('panel').hidden,false);
get('sunTime').oninput({target:{value:990}});assert.equal(rows[0],990);
get('resetSky').onclick();assert.equal(rows[1],null);
get('paint').value='#bd4226';demos.forEach(d=>d.onclick());
get('rent').value=2200;get('sample').oninput();assert.match(get('result').value,/\$250/);
console.log('Inspector, reset, sample dialogs and rental calculation OK');
// Exercise encoding with a mock GPU, without claiming shader compilation.
(async()=>{
 const draws=[], pipelines=[],events={},requests=[];
 const pass={setVertexBuffer(){},setIndexBuffer(){},drawIndexed(n){
   assert.equal(this.entry,'burrower');
   assert.equal(n,w.FLDesert.indices.length);
   draws.push([n]);
 },setPipeline(p){this.entry=p.entry},setBindGroup(){},draw(...args){assert.equal(this.entry,({3:"vs",36:"model",432:"model",672:"terrain",6:"sandSplash",[bikeSize]:"bike"})[args[0]],"Wrong shader for "+args[0]+" vertices");draws.push(args)},end(){}};
 const device={limits:{maxTextureDimension2D:8192},queue:{writeBuffer(){},submit(){}},lost:new Promise(()=>{}),
 createShaderModule({code}){assert(code.includes('@vertex fn terrain'));return {code}},
 createRenderPipelineAsync({vertex,fragment}){pipelines.push(vertex.entryPoint);for(const x of [vertex,fragment])assert(x.module.code.includes('fn '+x.entryPoint+'('));return {entry:vertex.entryPoint,getBindGroupLayout(){}}},
 createTexture(){return {createView(){},destroy(){}}},createCommandEncoder(){return{beginRenderPass(){return pass},finish(){}}},
 createBuffer({size}){assert([336,w.FLDesert.cycle.byteLength,w.FLDesert.indices.byteLength,w.FLDesert.buildSurface(peakFrame).byteLength].includes(size))},createBindGroup(){}};
 const canvas={getContext(){return{configure(){},getCurrentTexture(){return{createView(){}}}}}};
 const host={querySelector:()=>canvas,getBoundingClientRect:()=>({width:1440,height:720,top:0}),addEventListener(){},classList:{add(){}}};
 const opts={wind:0,quality:'Auto',wire:false};
 const win={FLSky:{host,get:()=>state,on(){}},sceneOptions:opts,dispatchEvent(){}};
 const context={navigator:{gpu:{requestAdapter:async()=>({requestDevice:async()=>device}),getPreferredCanvasFormat(){return 'bgra8unorm'}}},window:win,document:{getElementById:get,addEventListener(){}},GPUBufferUsage:{},GPUTextureUsage:{},performance:{now:()=>0},requestAnimationFrame:f=>requests.push(f),devicePixelRatio:1,CustomEvent:class{},console};
 await vm.runInNewContext(read('desert.js'),context);
 assert.equal(pipelines.length,6);
 opts.restart(true);
 let now=0;
 function frame(dt){now+=dt;requests.splice(0).forEach(cb=>cb(now))}
 for(let i=0;i<140;i++)frame(32);
 assert(canvas.width<1440);
 for(let i=0;i<1400;i++)frame(16);
 assert.equal(canvas.width,1440);
 for(const n of [3,6,36,432,672,bikeSize,w.FLDesert.indices.length])assert(draws.some(d=>d[0]===n));
 console.log('Mock GPU pipelines, draw calls and resolution recovery OK');
})().catch(e=>{console.error(e);process.exitCode=1});



