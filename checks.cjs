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
 for(let i=0;i<6000;i++){
 let t=i/60;
 const u=w.FLDesert.fill(state,t,width,height,0,0,false);
 assert.equal(u.length,68);
 assert(u.every(Number.isFinite));
 if(!breach&&u[63]>0){
   breach=t;
   const center=u[55]*height/width;
   assert(state.mobile ? center>0.36&&center<0.42 : center>0.55&&center<0.62);
 }
 if(state.mobile && u[46]>0)assert(u[45]>0.34 && u[47]*height/width<=0.221);
 if(!catchAt&&u[62]>0)catchAt=t;
 if(u[59]>0.92){
   const reach=(u[67]+0.107)*u[59]-0.107, dx=Math.sin(u[54])*reach, dy=Math.cos(u[54])*reach;
   const headX=u[55]+u[58]*(dx+0.38*reach*(reach-0.16)*Math.cos(u[54]));
   assert(headX>0.065 && headX<width/height-0.065);
   assert(dy>0.195 && !u[61]);
   assert(reach/(2*0.033)>4.0);
   if(state.mobile) assert.equal(u[46],0);
   if(t<20)hold++;
   peak=Math.max(peak,reach);
 }
 n++;
 }
 assert(breach&&catchAt>breach&&catchAt<17 && peak>0.29 && hold>65);
 console.log(width,breach,catchAt);
 const u=w.FLDesert.fill(state,35,width,height,0,0,true);
 for(let i of [46,52,57,61,66])assert.equal(u[i],0);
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
state.mobile=false;
console.log(n,'finite frames, reduced motion, syntax and IDs OK');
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
 const pass={setPipeline(p){this.entry=p.entry},setBindGroup(){},draw(...args){assert.equal(this.entry,({3:"vs",36:"model",672:"terrain"})[args[0]],"Wrong shader for "+args[0]+" vertices");draws.push(args)},end(){}};
 const device={limits:{maxTextureDimension2D:8192},queue:{writeBuffer(){},submit(){}},lost:new Promise(()=>{}),
 createShaderModule({code}){assert(code.includes('@vertex fn terrain'));return {code}},
 createRenderPipelineAsync({vertex,fragment}){pipelines.push(vertex.entryPoint);for(const x of [vertex,fragment])assert(x.module.code.includes('fn '+x.entryPoint+'('));return {entry:vertex.entryPoint,getBindGroupLayout(){}}},
 createTexture(){return {createView(){},destroy(){}}},createCommandEncoder(){return{beginRenderPass(){return pass},finish(){}}},
 createBuffer({size}){assert.equal(size,272)},createBindGroup(){}};
 const canvas={getContext(){return{configure(){},getCurrentTexture(){return{createView(){}}}}}};
 const host={querySelector:()=>canvas,getBoundingClientRect:()=>({width:1440,height:720,top:0}),addEventListener(){},classList:{add(){}}};
 const opts={wind:0,quality:'Auto',wire:false};
 const win={FLSky:{host,get:()=>state,on(){}},sceneOptions:opts,dispatchEvent(){}};
 const context={navigator:{gpu:{requestAdapter:async()=>({requestDevice:async()=>device}),getPreferredCanvasFormat(){return 'bgra8unorm'}}},window:win,document:{getElementById:get,addEventListener(){}},GPUBufferUsage:{},GPUTextureUsage:{},performance:{now:()=>0},requestAnimationFrame:f=>requests.push(f),devicePixelRatio:1,CustomEvent:class{},console};
 await vm.runInNewContext(read('desert.js'),context);
 assert.equal(pipelines.length,3);
 opts.restart(true);
 let now=0;
 function frame(dt){now+=dt;requests.splice(0).forEach(cb=>cb(now))}
 for(let i=0;i<140;i++)frame(32);
 assert(canvas.width<1440);
 for(let i=0;i<1400;i++)frame(16);
 assert.equal(canvas.width,1440);
 for(const n of [3,36,672])assert(draws.some(d=>d[0]===n));
 console.log('Mock GPU pipelines, draw calls and resolution recovery OK');
})().catch(e=>{console.error(e);process.exitCode=1});


