import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {runInNewContext} from "node:vm";
import {setImmediate} from "node:timers/promises";
import {checkSnapshot, firebase} from "../web/client.js";
import {series, fundTotals, schedule, loanTotals, filtered, months, periodRange, money} from "../web/model.js";
import {dashboard, welcome} from "../web/view.js";

const sample = JSON.parse(readFileSync(new URL("../web/demo.json",import.meta.url)));
test("desktop fixture, savings chart and exact loan balances",()=>{
  assert.equal(checkSnapshot(sample).net,5000000);
  assert.equal(sample.gross,5750000);
  assert.deepEqual(series(sample).map(v=>v.balance),[160,160,165,175,180,185].map(n=>n*100000));
  for (const bad of [{net:3.4},{savings:null},{through:"2026-02-30"},{entries:[null]},{version:2}]) {
    assert.throws(()=>checkSnapshot({...sample,...bad}));
  }
  const hostile = {...sample,name:"<img src=x onerror=alert(1)>"};
  for(const page of ["home","statement","loans","savings","christmas","benevolent","account","activity"]) {
    const view = dashboard({snapshot:hostile,demo:true,page,hide:true,previous:"home"});
    assert.doesNotMatch(view,/<img src=x|185,000|5,750|50,000/);
  }
  for (const mode of ["register","login","reset"]) assert.match(welcome({mode,email:""}),/type="email"/);
});

test("standalone app runs with no network and handles navigation, filters, PDF and logout",async()=>{
  const html=readFileSync(new URL("../build/LoanMaster-Demo.html",import.meta.url),"utf8");
  const code=html.match(/<script>([\s\S]+?)<\/script>/)[1];
  assert.ok(html.includes("sha256-"+createHash("sha256").update(code).digest("base64")));
  assert.doesNotMatch(code,/fetch\(|identitytoolkit\.googleapis|firestore\.googleapis/);
  const listeners={};
  const app={querySelector(){return null},querySelectorAll(){return []},append(){},addEventListener:(k,f)=>{listeners[k]=f;},setAttribute(){},removeAttribute(){}};
  let prints=0;
  const window={addEventListener(){},print(){prints++},scrollTo(){}};
  const document={documentElement:{dataset:{}},createElement:()=>({setAttribute(){}}),querySelector:()=>app,addEventListener(){},body:{classList:{remove(){}}}};
  runInNewContext(code,{setInterval(){},document,location:{hostname:""},window});
  const go=async action=>{
    listeners.click({target:{closest:()=>({dataset:{go:action}})}});
    await setImmediate();
  };
  assert.match(app.innerHTML,/Explore demo/);
  await go("demo");
  assert.match(app.innerHTML,/185,000/);
  await go("loans");assert.match(app.innerHTML,/57,500/);assert.match(app.innerHTML,/5 Jan 2027/);
  await go("activity");
  listeners.change({target:{name:"fund",value:"savings"}});
  listeners.change({target:{name:"period",value:"2026-08"}});
  assert.match(app.innerHTML,/2 entries/);
  assert.doesNotMatch(app.innerHTML,/Loan repayment/);
  await go("statement");await go("print");assert.equal(prints,1);
  await go("privacy");assert.doesNotMatch(app.innerHTML,/185,000/);
  await go("print");assert.equal(prints,1);
  await go("account");await go("logout");assert.doesNotMatch(app.innerHTML,/Kamau|185,000/);
});

test("Auth verification precedes every registration and Firestore UID comes from sign-in",async t=>{
  const calls=[];
  const replies=[];
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    calls.push({url,...options});
    const [status,data]=replies.shift();
    return {status,json:async()=>data};
  });
  const api=firebase({projectId:"demo-project",apiKey:"example"});
  const email="a@example.invalid";
  const login=[200,{idToken:"token",localId:"one"}];
  const lookup=verified=>[200,{users:[{localId:"one",email,emailVerified:verified}]}];
  const doc=status=>[200,{fields:{email:{stringValue:email},status:{stringValue:status},
    snapshot:{stringValue:JSON.stringify(sample)}},updateTime:"2026-12-13T09:00:00Z"}];
  replies.push(login,lookup(false));
  await assert.rejects(api.signIn(email,"test"),/Verify/);
  assert.equal(calls.length,2);
  replies.push(login,lookup(true),[404,{error:{status:"NOT_FOUND"}}],doc("pending"));
  const pending=await api.signIn(email,"test");
  assert.equal(pending.status,"pending");
  assert.equal(pending.snapshot,undefined);
  assert.match(calls.at(-1).url,/memberViews\/one\?currentDocument.exists=false$/);
  assert.deepEqual(JSON.parse(calls.at(-1).body).fields,{email:{stringValue:email},status:{stringValue:"pending"}});
  replies.push(doc("active"),doc("revoked"),[403,{}]);
  assert.equal((await api.load(pending.session)).snapshot.gross,5750000);
  assert.deepEqual(await api.load(pending.session),{status:"revoked"});
  await assert.rejects(api.load(pending.session),/Access unavailable/);
  assert.equal(calls.filter(c=>c.method==="PATCH").length,1);
  assert.ok(calls.every(c=>!c.url.includes("token") && c.cache==="no-store"));
});
