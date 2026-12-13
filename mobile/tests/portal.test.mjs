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

const second=JSON.parse(readFileSync(new URL("../web/second.json",import.meta.url)));
test("the other journal account has cents, empty months, a payout and no loans",()=>{
  assert.equal(checkSnapshot(second).savings,950025);
  assert.equal(money(second.savings),"KSh 9,500.25");
  assert.equal(money(5),"KSh 0.05");
  assert.equal(money(-10005),"−KSh 100.05");
  assert.equal(schedule(second),null);
  assert.equal(months(second).length,12);
  assert.equal(filtered(second,{period:"2026-09"}).length,0);
  assert.equal(series(second,12).length,12);
  assert.deepEqual(fundTotals(second,"benevolent","2026-11"),
    {open:100000,close:100000,incoming:0,outgoing:200000,interest:0,change:0});
  assert.equal(fundTotals(second,"christmas","2026-12").open,400000);
  assert.equal(fundTotals(second,"christmas","2026-12").close,0);
  assert.equal(fundTotals(second,"savings","2026-11").change,-300000);
});
test("calendar ranges include quiet months and stop at leap day or the office cutoff",()=>{
  const s={...sample,from:"2023-11-01",through:"2024-03-14",savings:1200,entries:[]};
  assert.deepEqual(months(s),["2024-03","2024-02","2024-01","2023-12","2023-11"]);
  assert.deepEqual(periodRange(s,"2024-02"),["2024-02-01","2024-02-29"]);
  assert.deepEqual(periodRange(s,"2024-03"),["2024-03-01","2024-03-14"]);
  assert.deepEqual(series(s,3).map(p=>p.balance),[1200,1200,1200]);
  assert.deepEqual(fundTotals(sample,"savings","2026-08"),
    {open:16000000,incoming:500000,outgoing:500000,interest:0,close:16000000,change:0});
  assert.equal(fundTotals(sample,"savings").open,12500000);
  const interest={...s,entries:[{date:"2024-02-01",type:"Interest",amount:99,account:"savings"}]};
  assert.equal(fundTotals(interest,"savings","2024-02").open,1101);
});
test("deductions aggregate a shared date while excluding paused, past and undated loans",()=>{
  const loan=sample.loans[0];
  const list=[{...loan,due:"2026-12-01"},{...loan,due:null},{...loan,paused:true,due:"2026-12-14"}];
  assert.equal(schedule({through:sample.through,loans:list}),null);
  list.push({...loan,due:"2027-02-05"},loan,{...loan,instalment:125025});
  assert.deepEqual(schedule({through:sample.through,loans:list}),{due:"2027-01-05",count:2,amount:700025});
  assert.equal(schedule(sample,"2027-01-06"),null);
  assert.deepEqual(loanTotals(sample,"2026-12"),{paid:575000,charged:75000});
  assert.deepEqual(loanTotals(sample),{paid:5750000,charged:750000});
  assert.deepEqual(loanTotals(sample,"","no-such-loan"),{paid:0,charged:0});
});
test("search, reference, kind, month, account and stable order combine",()=>{
  const results=filtered(sample,{query:"l-001 2026-12",kind:"Repayment",reference:"L-001",filter:"loans"});
  assert.equal(results.length,1);
  assert.equal(results[0].e.amount,575000);
  assert.equal(filtered(sample,{query:"L-001",hide:true}).length,0);
  assert.equal(filtered(sample,{filter:"christmas",query:"8 Dec"}).length,0);
  assert.equal(filtered(sample,{query:"depo sav aug"}).length,1);
  assert.equal(filtered(sample,{order:"old"})[0].e.date,"2026-01-02");
  assert.deepEqual(filtered(sample,{order:"old",period:"2026-12",filter:"loans"}).map(v=>v.e.type),["Interest Charged","Repayment"]);
});
test("statement totals use the chosen account, month and cutoff, with no historical loan guess",()=>{
  const base={demo:true,page:"statement",snapshot:sample,reportMonth:"2026-08"};
  const report=dashboard({...base,reportFund:"savings"}).split('id="statement"')[1];
  assert.match(report,/1 Aug 2026 – 31 Aug 2026/);
  assert.match(report,/Posted transactions \(2\)/);
  assert.match(report,/160,000/);
  assert.doesNotMatch(report,/185,000|L-001|Benevolent|Christmas/);
  assert.doesNotMatch(dashboard({...base,reportFund:"loans"}),/57,500|KSh 50,000/);
  assert.match(dashboard({...base,reportMonth:"2026-12",reportFund:"loans"}),/57,500/);
});
test("private pages remove the name, email, amounts, loan references and chart values",()=>{
  for(const page of ["home","statement","loans","savings","christmas","benevolent","account","activity","entry"]) {
    const markup=dashboard({snapshot:sample,session:{email:"private@example.invalid"},page,
      updated:"2026-12-13T09:00:00Z",hide:true,entryId:1,filter:"loans"});
    assert.doesNotMatch(markup,/Amani|Kamau|L-001|private@example|KSh|5,750|185,000|50,000|class="chart"|data-go="print"/);
  }
  const name='Alex<img src=x onerror="alert(1)">';
  assert.doesNotMatch(dashboard({snapshot:{...sample,name},demo:true,page:"statement"}),/<img src=x/);
  assert.doesNotMatch(dashboard({snapshot:sample,demo:true,page:"activity",query:'"><img src=x>'}),/<img src=x/);
});
test("unexpected posting types, signs and unsafe totals fail before presentation",()=>{
  for(const changes of [{type:"Unknown"},{amount:-20},{type:"Withdrawal",amount:800},{amount:Number.MAX_SAFE_INTEGER}]) {
    assert.throws(()=>checkSnapshot({...sample,entries:[{...sample.entries[0],...changes}]}),/incomplete/);
  }
  assert.throws(()=>checkSnapshot({...sample,loans:[{...sample.loans[0],ref:""}]}));
  const reversed={...sample,entries:sample.entries.slice().reverse()};
  assert.equal(checkSnapshot(reversed).entries[0].date,sample.entries[0].date);
  assert.equal(reversed.entries[0].date,"2026-01-02");
});
