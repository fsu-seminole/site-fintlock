(() => {
  const id = key => document.getElementById(key);
  const hero = document.querySelector('[data-sky]'), toggle = hero.querySelector('.engine');
  const panel = id('panel'), exit = id('leave');
  const scene = window.sceneOptions = {wind:0, quality:'Auto', wire:false};
  function controls(open) {
    toggle.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
  }
  function clock(){
    const now = new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'America/New_York'}).split(':');
    id('sunTime').value=+now[0]*60+Number(now[1]);
  }
  clock();
  toggle.hidden = false;
  toggle.onclick = () => controls(panel.hidden);
  id('dismiss').onclick = () => { controls(false); toggle.focus(); };
  addEventListener('fl:engine', e => {
    toggle.textContent = e.detail + ' · Scene controls ↗';
    for(const key of ['wind','detail','wire','chase']) id(key).disabled=e.detail!=='WebGPU';
    id('stats').value=e.detail==='WebGPU'?'Measuring frames…':'CSS landscape';
  });
  id('sunTime').oninput = e => {
    const m = +e.target.value;
    id('hour').value = [Math.floor(m/60),m%60].map(n=>String(n).padStart(2,'0')).join(':');
    FLSky.setTime(m);
  };
  function update(){
    scene.wind = +id('wind').value;
    scene.quality = id('detail').value;
    scene.wire = id('wire').checked;
    scene.refresh?.();
  }
  for(const key of ['wind','detail','wire']) id(key).onchange = update;
  id('resetSky').onclick = () => {
    id('wind').value='0'; id('detail').value='Auto'; id('wire').checked=false;
    id('hour').value='Live'; clock();
    scene.restart?.(false); FLSky.setTime(null); update();
  };
  id('chase').onclick = () => { controls(false); toggle.focus(); scene.restart?.(true); };
  let previous;
  function closeView(){
    if(!hero.classList.contains('cinema')) return;
    for(const item of document.querySelectorAll('header,footer,.bento > :not(.t-hero)')) item.inert=false;
    hero.classList.remove('cinema'); exit.hidden=true; previous?.focus();
  }
  exit.onclick = () => document.fullscreenElement ? document.exitFullscreen() : closeView();
  document.addEventListener('fullscreenchange',()=>{ if(!document.fullscreenElement) closeView(); });
  for(const key of ['cinema','expand']) id(key).onclick = () => {
    previous = key==='expand' ? id(key) : toggle;
    controls(false); hero.classList.add('cinema');
    for(const item of document.querySelectorAll('header,footer,.bento > :not(.t-hero)')) item.inert=true; exit.hidden=false; exit.focus();
    hero.requestFullscreen?.().catch(()=>{ /* fixed viewport fallback */ });
  };
  addEventListener('keydown', e=>{
    if(e.key!=='Escape') return;
    if(!panel.hidden) id('dismiss').click();
    if(!document.fullscreenElement) closeView();
  });
  const dialog=id('example'), sample=id('sample');
  document.querySelectorAll('[data-example]').forEach(button => button.onclick=()=>{
    const i=+button.dataset.example;
    id('exampleTitle').textContent=['Plants in Pocket','Gridless / Paint studio','Fintley / Sample deal'][i];
    sample.innerHTML=[
      '<p>Sample identification · Golden pothos</p><label>Leaf condition<select id="symptom"><option>Even green</option><option>Yellow, wet soil</option><option>Drooping, dry soil</option></select></label><output id="result"></output>',
      '<canvas width="900" height="440" aria-label="Rotatable concept coupe"></canvas><label>Paint<input type="color" value="#bd4226" id="paint"></label><label>Rotation<input type="range" min="0" max="360" value="32" id="turn"></label><label>Sun angle<input type="range" min="0" max="360" value="60" id="light"></label>',
      '<p>Fictional rental · $240,000 purchase<br>Monthly costs including financing · $1,950</p><label>Monthly rent<input id="rent" type="range" min="1400" max="3200" step="25" value="2200"></label><output id="result"></output>'
    ][i];
    sample.oninput=()=>{
      if(i===0) id('result').value=['No visible stress in this example. Check the soil before watering.','Possible excess moisture. Check drainage and let the top layer dry.','Possible water stress. Water thoroughly and allow excess water to drain.'][id('symptom').selectedIndex];
      if(i===1) car(sample.querySelector('canvas').getContext('2d'));
      if(i===2) id('result').value='Rent $'+id('rent').value+' / month · Cash flow $'+(+id('rent').value-1950)+' / month';
    };
    sample.oninput(); dialog.showModal();
  });

  // Build a coupe from transverse sections. Sort the facets back to front.
  function car(ctx){
    const a=id('turn').value*Math.PI/180, sun=id('light').value*Math.PI/180;
    const C=Math.cos(a), S=Math.sin(a), faces=[];
    const rgb=id('paint').value.slice(1).match(/../g).map(x=>parseInt(x,16));
    const project=([x,y,z])=>[450+171*(C*x-S*z),320-171*y+48*(S*x+C*z),S*x+C*z+y*.28];
    function face(points,color){
      const p=points.map(project);
      faces.push({p,z:p.reduce((n,v)=>n+v[2],0)/p.length,color});
    }
    const sections=[[-2,.68,.53],[-1.68,.9,.68],[-1,.92,.72],[-.56,.87,1.12],[.25,.84,1.1],[1,.9,.64],[1.75,.86,.54],[2,.7,.39]];
    const rings=sections.map(([x,w,h])=>[[-w,.18],[-w,.48],[-w*.85,Math.min(.65,h)],[-w*.65,h],[w*.65,h],[w*.85,Math.min(.65,h)],[w,.48],[w,.18]].map(([z,y])=>[x,y,z]));
    for(let j=1;j<rings.length;j++) for(let k=0;k<8;k++){
      const b=(k+1)%8, f=.57+.4*Math.cos(sun+a+k*.76)+j*.018;
      const glass=(j>=3&&j<=5&&[2,4].includes(k))||([3,5].includes(j)&&k===3);
      face([rings[j-1][k],rings[j][k],rings[j][b],rings[j-1][b]],glass?'#243441':'rgb('+rgb.map(v=>Math.round(v*f)).join(',')+')');
    }
    face(rings[0],'#471d17');face(rings.at(-1),'#292b2c');
    for(const s of [-1,1]) for(const x of [-1.27,1.29]){
      for(const [radius,z,c] of [[.37,.94,'#101114'],[.245,.96,'#899195'],[.17,.97,'#303337']])
        face(Array.from({length:24},(_,j)=>[x+radius*Math.cos(j*Math.PI/12),.36+radius*Math.sin(j*Math.PI/12),s*z]),c);
      face([[2.01,.35,s*.67],[2.01,.35,s*.28],[2.01,.41,s*.28],[2.01,.43,s*.67]],'#fff3cb');
    }
    ctx.clearRect(0,0,900,440);ctx.fillStyle='#090909';ctx.beginPath();ctx.ellipse(450,340,380,60,0,0,Math.PI*2);ctx.fill();
    faces.sort((a,b)=>a.z-b.z).forEach(({p,color})=>{
      ctx.beginPath(); for(const [x,y] of p) ctx.lineTo(x,y);
      ctx.closePath();ctx.fillStyle=ctx.strokeStyle=color;ctx.fill();ctx.stroke();
    });
  }
})();
