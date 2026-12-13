// Browser-only session checks. Every request is intercepted, including app assets.
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";

const site = "https://portal.example.test";
const headers = {"Access-Control-Allow-Origin":site,
  "Access-Control-Allow-Headers":"authorization,content-type","Access-Control-Allow-Methods":"GET,POST,OPTIONS"};
const fixtures = {
  one: JSON.parse(await readFile("web/demo.json","utf8")),
  two: JSON.parse(await readFile("web/second.json","utf8"))
};
const password = "Fictional-Only-90";
const sensitive = /Amani|Kamau|185,000|one@example|L-001|9,500\.25|Zuri|Otieno|two@example|synthetic-|private-query/;
let browser;
before(async()=>{ browser=await chromium.launch({channel:"chrome"}); });
after(async()=>{ await browser?.close(); });

async function portal(t,{offline=false}={}) {
  const page=await browser.newPage({viewport:{width:360,height:740},serviceWorkers:"block",reducedMotion:"reduce"});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  t.after(async()=>{await page.close();assert.deepEqual(errors,[]);});
  // Keep wall time fixed during clicks so deadlines are deterministic.
  await page.clock.install({time:new Date("2026-12-13T10:29:00Z")});
  await page.clock.pauseAt(new Date("2026-12-13T10:30:00Z"));
  const server={verified:true,sent:0,signIns:0,reads:0,offline};
  await page.route("**/*",async route=>{
    const request=route.request();
    const {origin,pathname}=new URL(request.url());
    const reply=json=>route.fulfill({headers,json});
    if(origin===site) {
      if(pathname==="/config.json") return server.offline?route.abort():reply({projectId:"demo-loanmaster",apiKey:"fake"});
      if(/^\/[a-z0-9-]+\.(css|js|html|webmanifest|svg|png)$/.test(pathname))
        return route.fulfill({path:"dist"+pathname});
    }
    if(request.method()==="OPTIONS") return route.fulfill({status:204,headers});
    if(origin==="https://identitytoolkit.googleapis.com") {
      const {email,idToken,requestType}=request.postDataJSON();
      if(pathname.endsWith(":signInWithPassword")) {
        server.signIns++;
        const localId=email.split("@")[0];
        return reply({localId,idToken:"synthetic-"+localId});
      }
      if(pathname.endsWith(":lookup")) {
        const localId=idToken.split("-")[1];
        return reply({users:[{localId,email:localId+"@example.invalid",emailVerified:server.verified}]});
      }
      if(pathname.endsWith(":sendOobCode")&&requestType==="VERIFY_EMAIL") {
        server.sent++;
        return reply({});
      }
    }
    const uid=pathname.split("/").at(-1);
    if(origin==="https://firestore.googleapis.com"&&Object.hasOwn(fixtures,uid)
        && request.headers().authorization==="Bearer synthetic-"+uid) {
      server.reads++;
      const delay=server.delay;
      if(delay) {
        server.delay=null;
        delay.opened.resolve(request);
        await delay.release.promise;
      }
      const data=server.invalid?{...fixtures[uid],savings:null}:fixtures[uid];
      const fields={email:{stringValue:uid+"@example.invalid"},status:{stringValue:"active"},
        snapshot:{stringValue:JSON.stringify(data)},link:{stringValue:"a".repeat(32)}};
      return reply({fields,updateTime:"2026-12-13T09:00:00Z"});
    }
    errors.push("Unexpected request to "+origin);
    return route.abort();
  });
  await page.goto(site+"/index.html");
  const input=name=>page.locator("[name="+name+"]").first();
  const button=go=>page.locator("[data-go="+go+"]").first();
  const click=go=>button(go).click();
  const credentials=async(uid="one")=>{
    await input("email").fill(uid+"@example.invalid");
    await input("password").fill(password);
  };
  const signIn=async(uid="one")=>{
    await credentials(uid);
    await input("password").press("Enter");
    await page.getByText(uid==="one"?"Hello, Amani":"Hello, Zuri",{exact:false}).first().waitFor();
  };
  const visibility=hidden=>page.evaluate(hidden=>{
    Object.defineProperty(document,"hidden",{configurable:true,value:hidden});
    Object.defineProperty(document,"visibilityState",{configurable:true,value:hidden?"hidden":"visible"});
    document.dispatchEvent(new Event("visibilitychange"));
  },hidden);
  const redacted=async()=>{
    const content=await page.evaluate(()=>[document.body.innerHTML,...Array.from(document.querySelectorAll("input"),el=>el.value)].join(" "));
    assert.doesNotMatch(content,sensitive);
    assert.doesNotMatch(content,/data-go="print"|class="chart"/);
  };
  const pauseNextRead=()=>{
    const delay=server.delay={opened:Promise.withResolvers(),release:Promise.withResolvers()};
    t.after(()=>delay.release.resolve());
    return {
      started:delay.opened.promise,
      async finish() {
        delay.release.resolve();
        const response=await (await delay.opened.promise).response();
        if(response) await response.finished();
        await page.waitForLoadState("networkidle");
      }
    };
  };
  return {page,input,button,click,credentials,signIn,visibility,redacted,server,pauseNextRead};
}

test("Startup retry and registration keyboard Next work without requesting an account",async t=>{
  const {page,server,click,input,redacted}=await portal(t,{offline:true});
  await page.getByRole("alert").waitFor();
  await redacted();
  server.offline=false;
  await page.getByRole("button",{name:/try again/i}).click();
  await click("register");
  await input("email").fill("one@example.invalid");
  await input("email").press("Enter");
  assert.equal(await page.evaluate(()=>document.activeElement.name),"password");
  await input("password").fill(password);
  await input("password").press("Enter");
  assert.equal(await page.evaluate(()=>document.activeElement.name),"confirm");
  assert.equal(server.signIns,0);
  assert.equal(server.reads,0);
});

test("Resending verification never opens an account, even if already verified",async t=>{
  const {page,server,input,credentials}=await portal(t);
  server.verified=false;
  await credentials();
  await input("resend").evaluate(el=>{el.click();el.click();});
  await page.getByRole("status").filter({hasText:/Verification email sent/i}).waitFor();
  assert.equal(server.signIns,1);
  assert.equal(server.sent,1);
  assert.equal(server.reads,0);
  server.verified=true;
  await credentials();
  await input("resend").click();
  await page.getByRole("status").filter({hasText:/already verified/i}).waitFor();
  assert.equal(server.sent,1);
  assert.equal(server.reads,0);
});

test("Background masks a revealed password and enforces the one-minute deadline",async t=>{
  const {page,credentials,input,click,visibility,signIn,redacted}=await portal(t);
  await credentials();
  await click("showpass");
  assert.equal(await input("password").getAttribute("type"),"text");
  await visibility(true);
  await visibility(false);
  assert.equal(await input("password").getAttribute("type"),"password");
  assert.equal(await input("password").inputValue(),"");
  await signIn();
  await visibility(true);
  assert.equal(await page.getByText(/Hello, Amani/).first().isVisible(),false);
  await page.clock.fastForward(59000);
  await visibility(false);
  await page.getByText(/Hello, Amani/).first().waitFor();
  await visibility(true);
  await page.clock.fastForward(60000);
  await visibility(false);
  await input("password").waitFor();
  await redacted();
});

test("A sign-in abandoned in the background cannot restore a record on return",{timeout:15000},async t=>{
  const {credentials,visibility,input,redacted,pauseNextRead}=await portal(t);
  const delayed=pauseNextRead();
  await credentials();
  await input("password").press("Enter");
  await delayed.started;
  await visibility(true);
  await delayed.finish();
  await visibility(false);
  await input("password").waitFor();
  await redacted();
});

test("Five minutes idle ends the session. Interaction cannot extend 45 minutes",async t=>{
  const {page,input,signIn,redacted}=await portal(t);
  await signIn();
  await page.clock.fastForward(300000);
  await input("password").waitFor();
  await redacted();
  await signIn();
  for(let i=0;i<11;i++) {
    await page.clock.fastForward(240000);
    await page.keyboard.press("Tab");
    assert.equal(await input("password").count(),0);
  }
  await page.clock.fastForward(60000);
  await input("password").waitFor();
  await redacted();
});

test("Hide, Back and sign-out remove searches, statements and values from the DOM and browser state",async t=>{
  const {page,signIn,click,input,redacted}=await portal(t);
  await signIn();
  await click("activity");
  await input("query").fill("private-query");
  await click("privacy");
  await redacted();
  await click("statement");
  await redacted();
  await click("privacy");
  await page.locator("#statement").waitFor();
  await click("activity");
  assert.equal(await input("query").inputValue(),"");
  await input("query").fill("L-001");
  await click("entry");
  await click("privacy");
  await page.goBack();
  await redacted();
  await click("privacy");
  assert.equal(await input("query").inputValue(),"");
  await click("account");
  await click("logout");
  await page.goBack();
  await input("password").waitFor();
  await redacted();
  const browserState=await page.evaluate(async()=>JSON.stringify([history.state,location.href,
    document.cookie,sessionStorage,localStorage,await caches.keys(),await indexedDB.databases()]));
  assert.doesNotMatch(browserState,sensitive);
});

test("Invalid data and page history restoration cannot bring back the previous statement",async t=>{
  const {page,signIn,click,server,input,redacted}=await portal(t);
  await signIn();
  await click("statement");
  await page.locator("#statement").waitFor();
  server.invalid=true;
  await click("refresh");
  await input("password").waitFor();
  await redacted();
  await page.goBack();
  await redacted();
  server.invalid=false;
  await signIn();
  await click("statement");
  await page.locator("#statement").waitFor();
  await page.evaluate(()=>{
    window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true}));
    window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true}));
  });
  await input("password").waitFor();
  await redacted();
});

test("Repeated refresh makes one request. A late response cannot erase the next member's Back path",{timeout:20000},async t=>{
  const {page,signIn,click,button,server,input,pauseNextRead}=await portal(t);
  await signIn();
  await click("account");
  const delayed=pauseNextRead();
  await button("refresh").evaluate(el=>{el.click();el.click();});
  await delayed.started;
  await click("logout");
  await signIn("two");
  assert.equal(server.reads,3);
  await click("activity");
  await input("query").fill("withdrawal");
  await click("entry");
  await delayed.finish();
  await click("back");
  await page.getByRole("heading",{name:/Activity|Hello, Zuri/}).first().waitFor();
  assert.equal(await input("query").count(),1,"A late refresh must preserve the next member’s Activity screen");
  assert.equal(await input("query").inputValue(),"withdrawal");
  assert.doesNotMatch(await page.locator("body").innerHTML(),/Amani|Kamau|185,000|one@example|L-001/);
  await click("home");
  await page.getByText(/Hello, Zuri/).first().waitFor();
});

test("A successful check advances only the check time when the publication has not changed",async t=>{
  const {page,signIn,click}=await portal(t);
  await signIn();
  await click("account");
  const account=()=>page.locator("main").innerText();
  assert.match(await account(),/Office publication\s+13 Dec 2026 · 12:00 EAT/);
  assert.match(await account(),/Last successful check\s+13 Dec 2026 · 13:30 EAT/);
  await page.clock.fastForward(61000);
  await click("refresh");
  await page.getByText(/No new publication/).waitFor();
  assert.match(await account(),/Last successful check\s+13 Dec 2026 · 13:31 EAT/);
  assert.match(await account(),/Office publication\s+13 Dec 2026 · 12:00 EAT/);
  assert.match(await account(),/Accounts through\s+13 Dec 2026/);
});

test("Privacy clears amount and reference filters even in the saved return path",async t=>{
  const {page,signIn,click,input,redacted}=await portal(t);
  await signIn();
  await click("activity");
  await input("fund").selectOption("loans");
  await input("reference").selectOption("L-001");
  await page.locator("details.advanced summary").click();
  await input("min").fill("421.67");
  await click("entry");
  await click("privacy");
  await redacted();
  assert.doesNotMatch(await page.locator("main").innerHTML(),/421\.67/);
  await page.goBack();
  await redacted();
  await click("privacy");
  assert.equal(await input("min").inputValue(),"");
  assert.equal(await input("reference").inputValue(),"");
});
