// Run from mobile/ after saving the original Demo 2 bundle in build/before/.
// Fresh Chrome contexts, one browser process. Synthetic copies are deleted.
import {chromium} from "playwright-core";
import {createHash} from "node:crypto";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";

const sample={name:"Synthetic Member",version:1,from:"2026-01-01",through:"2026-12-13",
  net:0,gross:0,savings:0,christmas:0,benevolent:0,loans:[],entries:[]};
for(let i=0;i<10000;i++) {
  const account=["savings","christmas","benevolent","savings"][i%4];
  const amount=(10000+i%100)*(i%4===3?-1:1);
  const type=account==="benevolent"?"Contribution":amount<0?"Withdrawal":"Deposit";
  const date=new Date(Date.UTC(2026,0,347-i%347)).toISOString().slice(0,10);
  sample[account]+=amount;
  sample.entries.push({account,amount,type,date});
}
sample.entries.sort((a,b)=>b.date.localeCompare(a.date));

const hash=source=>createHash("sha256").update(source).digest("base64");
async function prepare(input,prefix) {
  const html=await readFile(input,"utf8");
  assert.match(html,/default-src 'none'/);
  const script=html.match(/<script>([\s\S]+?)<\/script>/)[1];
  assert.ok(html.includes("sha256-"+hash(script)));
  const changed=script.replace(/const fixtures=.+; readDemo=/,()=>`const fixtures=${JSON.stringify([sample])}; readDemo=`);
  assert.notEqual(changed,script);
  // Keep each run internally consistent even if the app is rebuilt midway.
  await writeFile(prefix+".html",html);
  await writeFile(prefix+"-stress.html",html.replace(script,()=>changed).replace(hash(script),hash(changed)));
  console.log(input,"SHA256",createHash("sha256").update(html).digest("hex"));
}

const viewport={width:390,height:844};
const slowdown=Number(process.env.CPU_SLOWDOWN||1);
const browser=await chromium.launch({channel:"chrome"});
const folder=await mkdtemp("build/bench-");
const times={before:{},after:{}};
const errors=[];
async function measure(file,stress,result) {
  const page=await browser.newPage({viewport,isMobile:true,hasTouch:true,offline:true,reducedMotion:"reduce"});
  page.setDefaultTimeout(10000);
  page.on("pageerror",e=>errors.push(e.message));
  if(slowdown!==1) await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate",{rate:slowdown});
  await page.goto(pathToFileURL(file).href);
  await page.locator("[data-go=demo]").first().waitFor();
  await page.waitForFunction(()=>performance.getEntriesByName("first-contentful-paint").length>0);
  const record=(key,...values)=>(result[key]??=[]).push(...values);
  record(stress?"largeFcp":"demoFcp",await page.evaluate(()=>performance.getEntriesByName("first-contentful-paint")[0].startTime));
  if(stress) {
    await page.locator("[data-go=demo]").first().click();
    await page.locator("nav [data-go=activity]").click();
    const readings=await page.evaluate(async()=>{
      const field=document.querySelector("[name=query]");
      const durations=[],frames=[];
      const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
      for(let i=0;i<9;i++) {
        await frame();
        const start=performance.now();
        field.value=["withdrawal","christmas","savings"][i%3];
        field.dispatchEvent(new Event("input",{bubbles:true}));
        const results=document.querySelector("#results");
        if(!results.offsetHeight) throw Error("Missing results");
        durations.push(performance.now()-start); // Includes synchronous DOM and layout work.
        const count=field.value==="savings"?5000:2500;
        if(parseInt(results.querySelector("[role=status]").innerText.replaceAll(",",""),10)!==count) throw Error("Wrong search count");
      }
      for(let i=0;i<9;i++) document.querySelector("[data-go=more]").click();
      if(document.querySelectorAll(".entry").length!==120) throw Error("Wrong page size");
      const distance=document.documentElement.scrollHeight-innerHeight;
      let last=await frame();
      for(let i=1;i<=45;i++) {
        window.scrollTo({top:distance*i/45,behavior:"instant"});
        const now=await frame();
        frames.push(now-last);
        last=now;
      }
      if(distance<1000 || Math.abs(window.scrollY-distance)>2) throw Error("Scroll did not finish");
      return {durations,frames};
    });
    record("search",...readings.durations);
    record("scrollFrame",...readings.frames);
  }
  await page.close();
}

try {
  const files={before:"build/before/LoanMaster-Demo.html",after:"build/LoanMaster-Demo.html"};
  for(const [key,file] of Object.entries(files)) await prepare(file,folder+"/"+key);
  for(let i=0;i<6;i++) for(const key of i%2?["after","before"]:["before","after"]) {
    await measure(folder+"/"+key+".html",false,times[key]);
    await measure(folder+"/"+key+"-stress.html",true,times[key]);
  }
  assert.deepEqual(errors,[]);
  console.log("Chrome",browser.version(),viewport,"CPU slowdown",slowdown,"rows",sample.entries.length);
  for(const [version,metrics] of Object.entries(times)) for(const [name,values] of Object.entries(metrics)) {
    values.sort((a,b)=>a-b);
    const median=(values[values.length/2-1]+values[values.length/2])/2;
    console.log(version,name,"n",values.length,"median ms",median.toFixed(2),"p95 ms",values[Math.ceil(values.length*.95)-1].toFixed(2));
  }
} finally {
  await browser.close();
  await rm(folder,{recursive:true,force:true});
}
