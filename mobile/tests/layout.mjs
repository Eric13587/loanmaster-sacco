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
      await page.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished)));
      const stats=await page.evaluate(()=>({
        width:innerWidth, content:document.documentElement.scrollWidth,
        small:[...document.querySelectorAll("button,input,select")].filter(b=>b.offsetHeight&&Math.min(b.offsetHeight,b.offsetWidth)<44).length
      }));
      console.log(name,stats);
      assert.ok(stats.content<=stats.width+1);
      assert.equal(stats.small,0);
      if(width===390 || (width===320 && name==="home")) {
        await page.screenshot({type:"jpeg",quality:88,path:"build/screens/"+name+width+".jpg"});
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
    await page.selectOption("[name=reportMonth]","2026-08");
    await page.selectOption("[name=reportFund]","savings");
    assert.match(await page.locator("#statement").innerText(),/Posted transactions \(2\)/i);
    await page.emulateMedia({media:"print"});
    assert.equal(await page.locator("nav").isVisible(),false);
    assert.equal(await page.locator("#statement").isVisible(),true);
    if(width===390) await page.pdf({path:"build/screens/savings-august.pdf",format:"A4"});
    await page.emulateMedia({media:"screen"});
    await tap("home");await tap("savings");await capture("savings");
    await page.locator("[data-size='12']").click();
    await page.locator("summary").click();
    assert.equal(await page.locator("details .pair").count(),12);
    await page.selectOption("[name=fundMonth]","2026-08");
    await tap("ledger");
    assert.equal(await page.locator(".entry").count(),2);
    await page.locator("[name=query]").fill("withdrawal");
    assert.equal(await page.locator(".entry").count(),1);
    await tap("entry");await capture("receipt");
    await tap("back");await page.locator("[name=query]").waitFor();
    assert.equal(await page.locator("[name=query]").inputValue(),"withdrawal");
    await tap("clear");
    await tap("more");assert.equal(await page.locator(".entry").count(),24);
    await tap("order");await tap("refresh");
    assert.match(await page.locator(".entry").first().innerText(),/Jan 2026/);
    await tap("privacy");await tap("account");
    assert.doesNotMatch(await page.locator("main").innerHTML(),/Amani|Kamau|185,000|L-001/);
    await tap("privacy");
    await page.selectOption("[name=theme]","dark");
    await tap("switch");
    await page.getByText("Hello, Zuri",{exact:false}).waitFor();await capture("dark");
    assert.doesNotMatch(await page.locator("main").innerHTML(),/Amani|Kamau|185,000|L-001/);
    await tap("loans");await page.getByText("No active loans.",{exact:true}).waitFor();
    await page.evaluate(()=>{document.documentElement.style.fontSize="21px";});
    await tap("home");await capture("large-home");
    await tap("christmas");await capture("large-christmas");
    await tap("home");await tap("benevolent");await capture("large-benevolent");
    await tap("activity");await capture("large-activity");
    await tap("statement");await capture("large-statement");
    await tap("account");await tap("logout");
    assert.doesNotMatch(await page.locator("#app").innerText(),/Amani|Zuri|9,500.25|185,000/);
    await page.close();
  }
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
