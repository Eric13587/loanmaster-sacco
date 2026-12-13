// Exercise the shipped sign-in screens in a browser with synthetic responses.
// No project or credentials. The API contract itself runs in the Firebase emulators.
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const snapshot=JSON.parse(await readFile("web/demo.json","utf8"));
const email="member@example.invalid", password="Sample-Only-123";
const browser=await chromium.launch({channel:"chrome"});
try {
  const page=await browser.newPage({viewport:{width:320,height:690},serviceWorkers:"block"});
  page.setDefaultTimeout(5000);
  const issues=[];
  page.on("pageerror",e=>issues.push(e.message));
  let status="pending",verified=false,registered=0,resets=0;
  await page.route("**/*",async route=>{
    const request=route.request();
    const {hostname,pathname}=new URL(request.url());
    if(hostname==="portal.example.test") {
      if(pathname==="/config.json") return route.fulfill({json:{projectId:"demo-loanmaster",apiKey:"fake"}});
      if(/^\/[a-z0-9-]+\.(css|js|html|webmanifest|svg|png)$/.test(pathname))
        return route.fulfill({path:"dist"+pathname});
      return route.abort();
    }
    const headers={"Access-Control-Allow-Origin":"https://portal.example.test",
      "Access-Control-Allow-Headers":"authorization,content-type","Access-Control-Allow-Methods":"GET,POST,OPTIONS"};
    if(request.method()==="OPTIONS") return route.fulfill({status:204,headers});
    const reply=json=>route.fulfill({headers,json});
    if(hostname==="identitytoolkit.googleapis.com") {
      switch(pathname.split(":").pop()) {
        case "signUp": registered++;return reply({idToken:"synthetic"});
        case "sendOobCode":
          if(request.postDataJSON().requestType==="PASSWORD_RESET") resets++;
          return reply({});
        case "signInWithPassword": return reply({localId:"member1",idToken:"synthetic"});
        case "lookup": return reply({users:[{email,localId:"member1",emailVerified:verified}]});
      }
    }
    if(hostname==="firestore.googleapis.com"&&pathname.endsWith("/memberViews/member1")) {
      if(status==="offline") return route.abort();
      const fields={email:{stringValue:email},status:{stringValue:status}};
      if(status==="active") fields.snapshot={stringValue:JSON.stringify(snapshot)};
      return reply({fields,updateTime:"2026-12-13T10:30:00Z"});
    }
    issues.push("Unexpected connection to "+hostname);
    return route.abort();
  });
  const click=go=>page.locator("[data-go="+go+"]").first().click();
  const input=(field,value)=>page.locator("[name="+field+"]").fill(value);
  const expect=text=>page.getByText(text,{exact:false}).first().waitFor();
  const submit=()=>page.locator("form .primary").click();
  await page.goto("https://portal.example.test/index.html");
  await click("register");
  await input("email",email);
  await input("password",password);
  await input("confirm","Wrong-password");
  await click("showpass");
  assert.equal(await page.locator("[name=password]").getAttribute("type"),"text");
  await submit();
  assert.equal(registered,0);
  assert.equal(await page.locator("[name=confirm]").evaluate(e=>e.validationMessage),"Passwords do not match.");
  await input("confirm",password);
  await submit();await expect("Check your inbox");
  assert.equal(registered,1);
  await click("reset");await submit();await expect("check your email for a reset link");
  assert.equal(resets,1);
  await input("password",password);await submit();await expect("Verify your email first");
  verified=true;
  await input("password",password);await submit();await expect("Awaiting approval");
  await click("privacy");assert.doesNotMatch(await page.locator("main").innerHTML(),/member@example/);
  await click("privacy");status="active";await click("refresh");await expect("Hello, Amani");
  await click("activity");await page.selectOption("[name=fund]","savings");
  await click("refresh");await expect("No new publication");
  assert.equal(await page.locator("[name=fund]").inputValue(),"savings");
  status="revoked";await click("refresh");await expect("Access paused");
  assert.doesNotMatch(await page.locator("main").innerHTML(),/185,000|Kamau|L-001/);
  status="active";await click("refresh");await expect("Hello, Amani");
  status="offline";await click("refresh");await expect("Check your connection");
  assert.doesNotMatch(await page.locator("main").innerHTML(),/185,000|Kamau|L-001|member@example/);
  assert.deepEqual(issues,[]);
  console.log("Sign-up, confirmation, reset, verification, approval, refresh, revocation and connection loss passed.");
} finally {await browser.close();}
