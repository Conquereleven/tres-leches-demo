import { chromium } from "@playwright/test";
import http from "node:http";
import { gzipSync } from "node:zlib";
const origin = new URL(process.env.BENCH_URL || "http://127.0.0.1:5271");
// Mirror the observed production edge compression for hashed JS/CSS in both runs.
// Never compress API responses in the harness: measure what the actual server sends.
const edge = http.createServer((req,res)=>{
  const up=http.request(new URL(req.url, origin),{method:req.method,headers:req.headers},r=>{
    if (/^\/assets\/[^/]+\.(js|css)$/.test(req.url) && r.statusCode===200 && !r.headers["content-encoding"] && /gzip/.test(req.headers["accept-encoding"]||"")) {
      const chunks=[];r.on("data",b=>chunks.push(b));r.on("end",()=>{
        const body=gzipSync(Buffer.concat(chunks));
        res.writeHead(r.statusCode,{...r.headers,"content-encoding":"gzip","content-length":body.length,vary:"Accept-Encoding"});res.end(body);
      });
    } else {res.writeHead(r.statusCode,r.headers);r.pipe(res);}
  });up.on("error",()=>res.writeHead(502).end());req.pipe(up);
});
await new Promise(resolve=>edge.listen(0,"127.0.0.1",resolve));
const base=`http://127.0.0.1:${edge.address().port}`;
const runs = Number(process.env.BENCH_RUNS || 3);
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,args:["--no-sandbox"]});
const samples=[];
for (let i=0;i<runs;i++) {
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:2,hasTouch:true});
  const page=await ctx.newPage();
  const cdp=await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:100,downloadThroughput:500000,uploadThroughput:125000,connectionType:"cellular4g"});
  await cdp.send("Emulation.setCPUThrottlingRate",{rate:2});
  await page.addInitScript(()=>{
    let marked=false;
    const find=()=>{
      const card=document.querySelector(".ref32-product");
      if(marked||!card||!card.getClientRects().length)return;
      marked=true;
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        window.__firstProduct=performance.now();
        const b=card.getBoundingClientRect();
        window.__firstProductInViewport=b.top<innerHeight&&b.bottom>0;
      }));
    };
    new MutationObserver(find).observe(document,{childList:true,subtree:true});
  });
  async function measure(label,action){
    const start=Date.now();
    try{
      await action();
      await page.waitForFunction(()=>Number.isFinite(window.__firstProduct),{},{timeout:45000});
      const data=await page.evaluate(()=>{
        const nav=performance.getEntriesByType("navigation")[0];
        const rs=performance.getEntriesByType("resource").filter(r=>/\/api\/(storefront\/catalog|checkout\/config)|\/assets\/index-/.test(r.name)).map(r=>({path:new URL(r.name).pathname,start:Math.round(r.startTime),ttfb:Math.round(r.responseStart-r.startTime),end:Math.round(r.responseEnd),transfer:r.transferSize,decoded:r.decodedBodySize,encoded:r.encodedBodySize}));
        return {ttfb:Math.round(nav.responseStart),firstProduct:Math.round(window.__firstProduct),inViewport:window.__firstProductInViewport,resources:rs,products:document.querySelectorAll(".ref32-product").length};
      });
      samples.push({i,label,at:new Date().toISOString(),...data}); console.log(JSON.stringify(samples.at(-1)));
    }catch(e){samples.push({i,label,at:new Date().toISOString(),error:String(e),elapsed:Date.now()-start});console.log(JSON.stringify(samples.at(-1)));}
  }
  await measure("cold-direct",()=>page.goto(base+"/bakery?category=cakes&lang=en",{waitUntil:"commit"}));
  await measure("warm-reload",()=>page.reload({waitUntil:"commit"}));
  await page.goto(base+"/",{waitUntil:"domcontentloaded"});
  await page.locator(".mobile-nav").click();
  await page.locator('#storefront-nav a[href="/menu"]').click();
  await measure("home-menu-catalog",()=>page.locator('a[href*="category=cakes"]').first().click());
  if(await page.locator(".ref32-product").first().isVisible()){await page.locator(".ref32-product").first().click(); console.log(JSON.stringify({i,label:"detail",visible:await page.getByRole("dialog").isVisible()}));}
  await ctx.close();
}
await browser.close();
await new Promise(resolve=>edge.close(resolve));
