// Browser acceptance checks for the shipped file and module-based web demo.
// Never use production accounts. Intercept every request in the module run.
import assert from "node:assert/strict";
import {mkdir,readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {chromium} from "playwright-core";

const folder="build/screens";
await mkdir(folder,{recursive:true});
const browser=await chromium.launch({channel:"chrome"});
const issues=[];
const file=pathToFileURL("build/LoanMaster-Demo.html").href;
const site="https://portal.example.test";
const sample=JSON.parse(await readFile("web/demo.json","utf8"));
const large={
  ...sample,name:"Testmember".repeat(9)+" Family",savings:8901234567890123,
  loans:[["A","2027-01-05"],["B","2027-01-05"],["C",null],["D","2026-12-05",true],
    ["L-001","2026-12-05"],["E","2027-02-05"]].map(([ref,due,paused=false],i)=>({
      ref,due,paused,instalment:200001+i
    }))
};
async function open(width,height,size=100,synthetic=false) {
  const p=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:"reduce",
    colorScheme:size===130?"dark":"light",serviceWorkers:"block",offline:!synthetic});
  p.on("pageerror",e=>issues.push(e.message));
  p.on("console",m=>{if(m.type()==="error") issues.push(m.text());});
  p.setDefaultTimeout(5000);
  if(synthetic) await p.route("**/*",route=>{
    const {origin,pathname}=new URL(route.request().url());
    if(origin===site&&pathname==="/demo.json") return route.fulfill({json:large});
    if(origin===site&&/^\/[\w-]+\.(html|js|css|json|svg|png|webmanifest)$/.test(pathname))
      return route.fulfill({path:"dist"+pathname});
    issues.push("Unexpected network request");
    return route.abort();
  });
  await p.goto(synthetic?site+"/index.html":file);
  await p.locator("[data-go=demo]").first().waitFor();
  await p.evaluate(n=>{document.documentElement.style.fontSize=n+"%";},size);
  return p;
}
const go=(p,k)=>p.locator("[data-go="+k+"]").first().click();
const shot=(p,name)=>p.screenshot({path:folder+"/"+name+".png"});
const body=p=>p.locator("main").innerText();
async function check(p,where) {
  const stats=await p.evaluate(()=>({
    screen:innerWidth,page:document.documentElement.scrollWidth,
    small:[...document.querySelectorAll("button,input,select,summary")].filter(b=>b.offsetHeight&&
      Math.min(b.offsetHeight,b.offsetWidth)<48).map(b=>[b.name||b.dataset.go||b.tagName,b.offsetWidth,b.offsetHeight]),
    animating:document.getAnimations().length,
    nav:[...document.querySelectorAll("nav button")].filter(b=>b.getBoundingClientRect().bottom>innerHeight+1||
      b.scrollWidth>b.offsetWidth+1).map(b=>b.innerText)
  }));
  assert.ok(stats.page<=stats.screen+1,where+" "+JSON.stringify(stats));
  assert.deepEqual(stats.small,[],where);
  assert.deepEqual(stats.nav,[],where);
  assert.equal(stats.animating,0,where);
}
try {
  const p=await open(390,844);
  const tap=k=>go(p,k);
  const field=name=>p.locator("[name="+name+"]");
  const fill=(name,value)=>field(name).fill(value);
  await tap("demo");
  assert.match(await body(p),/185,000/);
  assert.match(await body(p),/5 Jan 2027/);
  await tap("savings");
  assert.match(await body(p),/Partial period/);
  const slider=field("point");
  await slider.press("ArrowLeft");
  assert.equal(await field("fundMonth").inputValue(),"2026-11");
  const r=await slider.boundingBox();
  await p.touchscreen.tap(r.x+16+(r.width-32)/5,r.y+r.height/2);
  assert.equal(await field("fundMonth").inputValue(),"2026-08");
  assert.match(await slider.getAttribute("aria-valuetext"),/Aug 2026.*160,000/);
  assert.match(await body(p),/Jul 2026 change/);
  assert.equal(await p.locator(".entry").count(),2);
  await shot(p,"august");
  await tap("previous");
  await tap("following");
  await tap("report");
  assert.equal(await field("reportMonth").inputValue(),"2026-08");
  assert.match(await body(p),/Posted transactions \(2\)/);
  await tap("back");await field("point").waitFor();
  await tap("ledger");
  await p.locator("details.advanced summary").click();
  await fill("from","2026-08-08");await fill("to","2026-08-10");
  assert.equal(await field("period").inputValue(),"");
  await fill("min","5000");await fill("max","4999");
  assert.match(await body(p),/maximum must/);
  await fill("max","5,000.00");
  assert.equal(await p.locator(".entry").count(),2);
  await p.locator("details.categories summary").click();
  assert.match(await body(p),/−KSh 5,000/);
  await p.locator("[data-key=min]").click();
  assert.equal(await field("min").inputValue(),"");
  await fill("query","withdrawal");await field("query").press("Enter");
  await tap("entry");await tap("issue");
  assert.match(await body(p),/10 Aug 2026/);
  assert.doesNotMatch(await body(p),/Kamau|Amani|KSh|L-001/);
  await shot(p,"query");
  await tap("back");await p.locator(".receipt").waitFor();await tap("back");
  await field("query").waitFor();
  assert.equal(await field("query").inputValue(),"withdrawal");
  assert.equal(await field("max").inputValue(),"5,000.00");
  await tap("activityReport");
  assert.equal(await field("reportFund").inputValue(),"savings");
  assert.equal(await field("reportTo").inputValue(),"2026-08-10");
  assert.match(await body(p),/Posted transactions \(2\)/);
  await fill("reportFrom","2026-08-11");
  assert.match(await body(p),/History unavailable/);
  assert.equal(await p.locator("[data-go=print], #statement").count(),0);
  await tap("resetDates");
  await field("reportFund").selectOption("");
  assert.equal(await p.locator("tbody tr").count(),58);
  for(const fund of ["savings","loans","christmas","benevolent"]) {
    await p.locator(`.bookLinks [data-id="${fund}"]`).click();
    const target=p.locator("#book-"+fund);
    assert.ok(await target.evaluate(e=>document.activeElement===e &&
      e.getBoundingClientRect().top>=document.querySelector("header").getBoundingClientRect().bottom));
    if(fund==="savings" || fund==="loans") await shot(p,"book-"+fund);
  }
  await p.pdf({path:folder+"/member-statement.pdf",format:"A4",preferCSSPageSize:true});
  assert.equal(await p.evaluate(()=>document.documentElement.style.getPropertyValue("--folio")),"");
  await tap("privacy");
  assert.doesNotMatch(await p.locator("main").innerHTML(),/5,000|Amani|L-001|data-go="print"|5,000.00/);
  assert.equal(await p.locator(".bookLinks,.book,.folio").count(),0);
  await shot(p,"private");
  await tap("privacy");await tap("activity");await tap("clear");await tap("more");
  const target=p.locator(".entry").nth(16);
  await target.evaluate(e=>e.scrollIntoView({block:"center"}));
  const y=await p.evaluate(()=>scrollY);
  await target.click();await p.goBack();await field("query").waitFor();
  assert.equal(await p.locator(".entry").count(),24);
  assert.ok(Math.abs(await p.evaluate(()=>scrollY)-y)<3,"Return to same scroll");
  await tap("account");await tap("switch");
  assert.doesNotMatch(await body(p),/Amani|Kamau|185,000|L-001/);
  assert.match(await body(p),/9,500\.25/);
  await tap("christmas");
  assert.match(await body(p),/4,000/);
  await tap("home");await tap("benevolent");await tap("previous");
  assert.match(await body(p),/2,000/);
  assert.match(await body(p),/1,000/);
  await tap("statement");
  await field("reportMonth").selectOption("2026-09");
  assert.match(await body(p),/No transactions for this selection/);
  await field("reportMonth").selectOption("");
  await p.pdf({path:folder+"/second-statement.pdf",format:"A4"});
  await tap("account");await tap("logout");
  await p.locator("[data-member='1']").click();
  assert.match(await body(p),/Hello, Zuri/);
  await p.close();
  console.log("Offline chart, changes, ranges, private query, Back, paging, statements, both members passed.");

  for(const [width,height,size] of [[320,690,200],[360,740,100],[375,812,130],[412,915,100],[768,1024,200],[740,360,130],[568,320,100]]) {
    const page=await open(width,height,size,true);
    const log=width+" × "+height+" "+size+"%";
    await check(page,log+" welcome");
    const visit=async route=>{await go(page,route);await check(page,log+" "+route);};
    await visit("demo");
    await page.locator(".overview").waitFor();
    assert.match(await body(page),/89,012,345,678,901.23/);
    if(size===200) await shot(page,"large-"+width);
    await visit("loans");
    const loans=await body(page);
    for(const term of ["4,000.03","No date","Paused","Date passed","5,750 paid on this date"]) assert.ok(loans.includes(term),term);
    await visit("ledger");
    assert.equal(await page.locator("[name=reference]").inputValue(),"A");
    await visit("clear");await visit("entry");await visit("home");
    await visit("savings");await page.locator("[data-size='12']").click();await check(page,log+" 12 months");
    await visit("home");await visit("christmas");await visit("home");await visit("benevolent");
    await visit("activity");
    await page.locator(".advanced summary").click();await check(page,log+" expanded");
    await page.locator("[name=query]").focus();
    await page.setViewportSize({width,height:Math.min(310,height)});
    assert.ok(await page.locator("nav").isHidden());
    await page.locator("[name=query]").press("Enter");
    await page.setViewportSize({width,height});
    await visit("statement");await visit("account");
    await page.emulateMedia({forcedColors:"active"});await visit("home");
    await visit("privacy");await visit("logout");
    await page.close();
    console.log("Module build, synthetic loans, long names, large values, 48 px controls, forced colours, reduced motion",log);
  }
  assert.deepEqual(issues,[]);
} finally { await browser.close(); }
