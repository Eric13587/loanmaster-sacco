// Run from mobile/. Temporary test server and browser profile never leave localhost.
import { createServer } from "node:https";
import { createHash, X509Certificate } from "node:crypto";
import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const dir="build/pwa-test";
await mkdir(dir,{recursive:true});
await cp("web",dir+"/web",{recursive:true});
await cp("build.mjs",dir+"/build.mjs");
await writeFile(dir+"/synthetic.json",JSON.stringify({projectId:"demo-loanmaster",apiKey:"AIza"+"X".repeat(35)}));
const getBuild=async(live)=>{
  execFileSync(process.execPath,["build.mjs",...(live?["synthetic.json"]:[])],{cwd:dir});
  const entries=await Promise.all((await readdir(dir+"/dist")).map(async file=>["/"+file,await readFile(dir+"/dist/"+file)]));
  return Object.fromEntries(entries);
};
let files=await getBuild(false);
const live=await getBuild(true);
assert.ok(!live["/demo.json"]&&!live["/second.json"]);
const snapshot=JSON.parse(files["/demo.json"]);
for(const file of Object.values(live)) assert.doesNotMatch(file.toString(),/Kamau|Otieno|L-001|Amani|Zuri/);
const pem=execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-keyout","-","-out","-","-days","1","-subj","/CN=localhost","-addext","subjectAltName=IP:127.0.0.1"],{stdio:["ignore","pipe","pipe"]});
const pin=createHash("sha256").update(new X509Certificate(pem).publicKey.export({type:"spki",format:"der"})).digest("base64");
const mime={html:"text/html",js:"text/javascript",css:"text/css",png:"image/png",svg:"image/svg+xml",json:"application/json",webmanifest:"application/manifest+json"};
const server=createServer({cert:pem,key:pem},(req,res)=>{
  const path=req.url==="/"?"/index.html":req.url;
  const file=files[path];
  if(req.method!=="GET"||!file) return res.writeHead(404).end("No such public asset");
  res.writeHead(200,{"Content-Type":mime[path.split(".").at(-1)],"Cache-Control":"no-cache"}).end(file);
});
server.listen(0,"127.0.0.1");
await once(server,"listening");
const origin="https://127.0.0.1:"+server.address().port;
const browser=await chromium.launch({channel:"chrome",args:["--ignore-certificate-errors-spki-list="+pin]});
const context=await browser.newContext({viewport:{width:390,height:844}});
const issues=[];
const email="fake@example.invalid";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization,content-type","Access-Control-Allow-Methods":"GET,POST,OPTIONS"};
await context.route("**/*",route=>{
  const request=route.request();
  const url=new URL(request.url());
  if(url.origin===origin) return route.continue();
  if(request.method()==="OPTIONS")return route.fulfill({status:204,headers});
  const send=json=>route.fulfill({headers,json});
  if(url.hostname==="identitytoolkit.googleapis.com"){
    if(url.pathname.endsWith(":signInWithPassword"))return send({localId:"one",idToken:"synthetic-private-token"});
    if(url.pathname.endsWith(":lookup"))return send({users:[{email,localId:"one",emailVerified:true}]});
  }
  if(url.hostname==="firestore.googleapis.com"&&url.pathname.endsWith("/memberViews/one"))
    return send({fields:{email:{stringValue:email},status:{stringValue:"active"},snapshot:{stringValue:JSON.stringify(snapshot)}},updateTime:"2026-12-13T10:30:00Z"});
  issues.push("Unexpected host "+url.hostname);return route.abort();
});
let page;
const open=async()=>{
  page=await context.newPage();
  page.setDefaultTimeout(7000);
  page.on("pageerror",e=>issues.push(e.message));
  page.on("console",e=>{if(e.type()==="error"&&e.text().includes("certificate"))issues.push(e.text());});
  await page.goto(origin);
  await page.evaluate(async()=>{
    const registration=await navigator.serviceWorker.ready;
    const worker=registration.active;
    if(worker.state!=="activated") await new Promise(resolve=>{
      worker.addEventListener("statechange",()=>{if(worker.state==="activated") resolve();});
    });
  });
  await page.reload();
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
};
const check=async()=>{
  const cached=await page.evaluate(async()=>{
    const names=await caches.keys();
    const cache=await caches.open(names[0]);
    const items=await Promise.all((await cache.keys()).map(async r=>[r.url,/fake@example|synthetic-private-token|private-query/.test(await (await cache.match(r)).text())]));
    return {names,items};
  });
  assert.equal(cached.names.length,1);
  assert.match(cached.names[0],/^loanmaster-[0-9a-f]{16}$/);
  assert.deepEqual(cached.items.map(([url])=>url).sort(),Object.keys(files).filter(f=>f!=="/sw.js").map(f=>origin+f).sort());
  assert.ok(cached.items.every(([_,privateData])=>!privateData));
  console.log("Exact static cache validated",cached.names[0],cached.items.length,"paths");
  return cached.names[0];
};
const click=go=>page.locator("[data-go="+go+"]").first().click();
const hello=name=>page.getByText("Hello, "+name,{exact:false}).first().waitFor();
try {
  await open();
  const demoCache=await check();
  await context.setOffline(true);
  await page.reload();
  await click("demo");
  await hello("Amani");
  await click("account");
  await click("switch");
  await hello("Zuri");
  console.log("Offline PWA reload and both fictional members passed");
  await context.setOffline(false);
  files=live;
  await page.evaluate(async()=>{await (await navigator.serviceWorker.getRegistration()).update();});
  await page.evaluate(async()=>{
    const registration=await navigator.serviceWorker.ready;
    if(!registration.waiting) await new Promise(resolve=>{
      registration.installing.addEventListener("statechange",()=>{if(registration.waiting) resolve();});
    });
  });
  await page.close();
  await open();
  const liveCache=await check();
  assert.notEqual(liveCache,demoCache);
  console.log("Upgrade dropped stale demo cache. No fictional files in live bundle");
  await page.fill("[name=email]",email);
  await page.fill("[name=password]","Mock-Only-123");
  await page.press("[name=password]","Enter");
  await hello("Amani");
  await click("statement");
  await page.locator("#statement").waitFor();
  await click("activity");
  await page.fill("[name=query]","private-query");
  const codes=await page.evaluate(async()=>Promise.all([
    fetch("/index.html?uncached"),fetch("/not-an-asset"),fetch("/config.json",{method:"POST"})
  ].map(async r=>(await r).status)));
  assert.deepEqual(codes,[404,404,404]);
  assert.equal(await check(),liveCache);
  await context.setOffline(true);
  await page.reload();
  await page.locator("[name=password]").waitFor();
  assert.doesNotMatch(await page.locator("body").innerHTML(),/private-query|fake@example|Kamau|Amani|L-001|185,000/);
  assert.deepEqual(issues,[]);
  console.log("Live mock auth, private statement and query stayed out of cache. POST, query strings and arbitrary paths bypassed cache. Offline reload returned to sign-in.");
} finally {
  await browser.close();server.close();
}
