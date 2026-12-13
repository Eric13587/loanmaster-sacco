// Integration contract for the mobile REST client and the desktop's masked
// reads + updateTime-guarded writes. Network requests stay on the emulators.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";
import { firebase } from "../web/client.js";

const projectId = "demo-loanmaster";
const apiKey = "demo-key";
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const storeHost = process.env.FIRESTORE_EMULATOR_HOST;
for (const host of [authHost,storeHost]) {
  assert.match(host || "",/^(localhost|127\.0\.0\.1):\d+$/, "Use the local emulators only.");
}
const env = await initializeTestEnvironment({projectId});
const realFetch = globalThis.fetch;
const auth = "http://"+authHost;
const db = "http://"+storeHost+"/v1/projects/"+projectId+"/databases/(default)/documents";
const password = randomUUID();
const api = firebase({projectId,apiKey});

async function verifiedAccount(email) {
  await api.register(email,password);
  await assert.rejects(api.signIn(email,password), /Verify your email/);
  const inbox = await realFetch(auth+"/emulator/v1/projects/"+projectId+"/oobCodes");
  const message = (await inbox.json()).oobCodes.find(m=>m.email===email);
  assert.ok(message?.oobCode, "No verification message for the fixture");
  const verified = await realFetch(auth+"/identitytoolkit.googleapis.com/v1/accounts:update?key="+apiKey,{
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({oobCode:message.oobCode})
  });
  assert.equal(verified.status,200);
  const account = await api.signIn(email,password);
  assert.equal(account.status,"pending");
  assert.equal(account.snapshot,undefined);
  return account.session;
}
const authHeaders = user=>({Authorization:"Bearer "+user.token,"Content-Type":"application/json"});
const value = stringValue=>({stringValue});
try {
  await env.clearFirestore();
  globalThis.fetch = (input,options)=>{
    const url = new URL(input);
    const path = url.pathname + url.search;
    if (url.origin==="https://identitytoolkit.googleapis.com") {
      return realFetch(auth+"/identitytoolkit.googleapis.com"+path,options);
    }
    if (url.origin==="https://firestore.googleapis.com") {
      return realFetch("http://"+storeHost+path,options);
    }
    throw new Error("Unexpected host in integration test");
  };
  const first = await verifiedAccount("amani@example.test");
  const second = await verifiedAccount("mika@example.test");
  const office = await verifiedAccount("office@example.test");
  await env.withSecurityRulesDisabled(async ctx=>{
    await setDoc(doc(ctx.firestore(),"publishers",office.uid),{role:"publisher"});
  });
  const headers = authHeaders(office);
  const list = async()=>{
    const response = await realFetch(db+"/memberViews?pageSize=200&mask.fieldPaths=email&mask.fieldPaths=status&mask.fieldPaths=link",{headers});
    assert.equal(response.status,200);
    return (await response.json()).documents;
  };
  const members = await list();
  const record = session=>members.find(r=>r.name.endsWith("/"+session.uid));
  const sample = JSON.parse(readFileSync("web/demo.json","utf8"));
  const other = {...sample,name:"Mika N.",savings:2700050,entries:[],loans:[],net:0,gross:0};
  const update = (row,snapshot)=>({
    currentDocument:{updateTime:row.updateTime},
    update:{name:row.name,fields:snapshot?{
      email:row.fields.email,status:value("active"),snapshot:value(JSON.stringify(snapshot)),
      link:value(randomUUID().replaceAll("-",""))
    }:{email:row.fields.email,status:value("revoked")}}
  });
  const commit = writes=>realFetch(db+":commit",{method:"POST",headers,body:JSON.stringify({writes})});
  const publish = [update(record(first),sample), update(record(second),other)];
  assert.equal((await commit(publish)).status,200);
  assert.deepEqual((await api.load(first)).snapshot,sample);
  assert.deepEqual((await api.signIn(second.email,password)).snapshot,other);
  const cross = await realFetch(db+"/memberViews/"+first.uid,{headers:authHeaders(second)});
  assert.equal(cross.status,403);
  const current=(await list()).find(r=>r.name===record(first).name);
  assert.equal(current.fields.snapshot,undefined);
  assert.equal((await commit([update(current,null)])).status,200);
  assert.deepEqual(await api.load(first),{status:"revoked"});
  assert.equal((await commit([publish[0]])).ok,false,"Stale publication restored a revoked link");
  assert.deepEqual(await api.load(first),{status:"revoked"});
  assert.deepEqual((await api.load(second)).snapshot,other);
  console.log("Verified two registrations, separate balances, denied cross-account read, revocation and stale-write protection.");
} finally {
  globalThis.fetch=realFetch;
  await env.cleanup();
}
