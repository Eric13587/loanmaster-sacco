// Run only on the offline, fictional demo. The live site is never opened.
import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import { mkdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const file="build/LoanMaster-Demo.html";
assert.match(await readFile(file,"utf8"),/default-src 'none'/);
await mkdir("build/screens",{recursive:true});
const browser=await chromium.launch({channel:"chrome"});
try {
  const errors=[];
  for(const width of [390,320,768]) {
    const page=await browser.newPage({viewport:{width,height:width===320?690:844},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(6000);
    page.on("pageerror",e=>errors.push(e.message));
    await page.goto(pathToFileURL(file).href);
    const capture=async(name)=>{
      await page.evaluate(()=>document.fonts.ready);
      const stats=await page.evaluate(()=>({
        width:innerWidth, content:document.documentElement.scrollWidth,
        small:[...document.querySelectorAll("button,input,select")].filter(b=>b.offsetHeight&&Math.min(b.offsetHeight,b.offsetWidth)<44).length
      }));
      console.log(name,stats);
      assert.ok(stats.content<=stats.width+1);
      if(width===390 || (width===320 && name==="home")) {
        const bytes=await page.screenshot({type:"jpeg",quality:74,path:"build/screens/"+name+width+".jpg"});
        // A compact preview for review in environments with text-only CI output.
        if (width===390 && ["home","welcome","loans","activity"].includes(name)) {
          for (const chunk of bytes.toString("base64").match(/.{1,6000}/g)) console.log("DEMO-"+name+" "+chunk);
        }
      }
    };
    const tap=async go=>page.locator("[data-go="+go+"]").first().click();
    await capture("welcome");
    await tap("demo");
    await page.getByText("Hello, Amani",{exact:false}).first().waitFor();
    await capture("home");
    for (const route of ["loans","activity","account","statement"]) {
      await tap(route);await capture(route);
    }
    await page.close();
  }
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
