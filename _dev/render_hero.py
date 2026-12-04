import asyncio, sys
from playwright.async_api import async_playwright
# usage: g2.py "HH:MM@t,HH:MM@t" [--mob] [--date=YYYY-MM-DD]
JOBS=[x.split("@") for x in sys.argv[1].split(",")]; MOB="--mob" in sys.argv
H = r"""async (t)=>{
 const src = await (await fetch('desert.js?x='+Math.random())).text();
 const wgsl = src.split('var WGSL = /* wgsl */ `')[1].split('`;')[0];
 const Sky = window.FLSky, st = Sky.get(), host = Sky.host, r = host.getBoundingClientRect();
 const W = Math.round(r.width), Hh = Math.round(r.height);
 const a = await navigator.gpu.requestAdapter(), d = await a.requestDevice();
 const m = d.createShaderModule({code: wgsl}); const info = await m.getCompilationInfo();
 const errs = info.messages.filter(x=>x.type==='error').map(x=>x.lineNum+': '+x.message);
 if (errs.length) return {errs};
 const pl = await d.createRenderPipelineAsync({layout:'auto',vertex:{module:m,entryPoint:'vs'},fragment:{module:m,entryPoint:'fs',targets:[{format:'rgba8unorm'}]}});
 const U = window.FLDesert.fill(st, t, W, Hh, 0, 0, false);
 const ub = d.createBuffer({size:U.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}); d.queue.writeBuffer(ub,0,U);
 const bg = d.createBindGroup({layout:pl.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:ub}}]});
 const tex = d.createTexture({size:[W,Hh],format:'rgba8unorm',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
 const bpr = Math.ceil(W*4/256)*256; const buf = d.createBuffer({size:bpr*Hh,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
 const e = d.createCommandEncoder(); const pass = e.beginRenderPass({colorAttachments:[{view:tex.createView(),loadOp:'clear',storeOp:'store'}]});
 pass.setPipeline(pl); pass.setBindGroup(0,bg); pass.draw(3); pass.end();
 e.copyTextureToBuffer({texture:tex},{buffer:buf,bytesPerRow:bpr},[W,Hh]); d.queue.submit([e.finish()]);
 await buf.mapAsync(GPUMapMode.READ); const raw = new Uint8Array(buf.getMappedRange());
 const c2 = document.createElement('canvas'); c2.width=W; c2.height=Hh; const g=c2.getContext('2d'); const img=g.createImageData(W,Hh);
 for (let y=0;y<Hh;y++) img.data.set(raw.subarray(y*bpr, y*bpr+W*4), y*W*4);
 g.putImageData(img,0,0);
 const im = document.createElement('img'); im.src = c2.toDataURL(); await im.decode();
 im.style.cssText='position:absolute;inset:0;width:100%;height:100%;z-index:0';
 host.querySelector('.sky').appendChild(im); host.classList.add('gpu-on'); host.querySelector('[data-engine]').hidden=false;
 return {ok:true, elev: st.elev.toFixed(1), moon: st.moon, patrol: st.patrol};
}"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--enable-unsafe-webgpu","--use-webgpu-adapter=swiftshader"])
        ctx = await b.new_context(viewport={"width":390 if MOB else 1440,"height":844 if MOB else 900}, is_mobile=MOB, reduced_motion="reduce")
        for tm,t in JOBS:
            pg = await ctx.new_page(); errs=[]
            pg.on("pageerror", lambda e: errs.append(str(e)))
            await pg.goto(f"http://localhost:8765/index.html?sky={tm}"); await pg.wait_for_function("window.FLDesert", timeout=15000); await pg.wait_for_timeout(800)
            await pg.evaluate("()=>{document.querySelectorAll('canvas.gpu').forEach(c=>c.remove())}")
            res = await pg.evaluate(H, float(t)); await pg.wait_for_timeout(300)
            name=f"/tmp/hero-{'m' if MOB else 'd'}-{tm.replace(':','')}-{t}.png"
            await (await pg.query_selector(".t-hero")).screenshot(path=name)
            print(tm, t, res, errs[:2]); await pg.close()
        await b.close()
asyncio.run(main())
