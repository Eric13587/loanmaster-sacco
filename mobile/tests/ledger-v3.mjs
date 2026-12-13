// All fixtures are invented or taken from the in-memory Rust example.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {checkSnapshot,firebase} from "../web/client.js";
import {
  categoryTotals,compareMonth,filtered,filterError,fundTotals,isPartial,
  loanPosting,loanState,loanTotals,money,months,parseAmount,periodRange,
  schedule,scheduleGroup,series,stamp,statementBooks,today
} from "../web/model.js";
import {dashboard} from "../web/view.js";

const fixture=file=>checkSnapshot(JSON.parse(readFileSync(new URL("../web/"+file,import.meta.url))));
const amani=fixture("demo.json"),zuri=fixture("second.json");
const savings=(date,type,amount)=>({account:"savings",date,type,amount});
const short=checkSnapshot({...zuri,from:"2023-12-15",through:"2024-03-09",savings:-101,entries:[
  savings("2024-02-29","Interest",29),savings("2024-02-29","Deposit",1000),
  savings("2024-03-01","Withdrawal",-1130)
]});

test("Nairobi midnight, year rollover, leap days, partial months and gaps",t=>{
  t.mock.method(Date,"now",()=>Date.parse("2025-12-31T21:00:00Z"));
  assert.equal(today(),"2026-01-01");
  assert.equal(stamp("2025-12-31T21:00:00Z"),"1 Jan 2026 · 00:00 EAT");
  assert.equal(stamp(Date.now()),"1 Jan 2026 · 00:00 EAT");
  assert.deepEqual(months(short),["2024-03","2024-02","2024-01","2023-12"]);
  assert.deepEqual(months(short).map(key=>isPartial(short,key)),[true,false,false,true]);
  assert.deepEqual(series(short).map(p=>p.balance),[0,0,1029,-101]);
  assert.equal(compareMonth(short,"savings","2023-12"),null);
  assert.equal(compareMonth(short,"savings","2024-01").partial,true);
  assert.deepEqual(compareMonth(short,"savings","2024-02"),{
    key:"2024-01",partial:false,open:0,close:0,incoming:0,outgoing:0,interest:0,change:0
  });
  assert.deepEqual(compareMonth(short,"savings","2024-03"),{
    key:"2024-02",partial:false,open:0,close:1029,incoming:1000,outgoing:0,interest:29,change:1029
  });
});

test("inclusive date ranges distinguish unsupported dates from known quiet periods",()=>{
  assert.deepEqual(periodRange(short,["","2024-02-29"]),["2023-12-15","2024-02-29"]);
  assert.deepEqual(periodRange(short,["2024-03-01",""]),["2024-03-01","2024-03-09"]);
  assert.deepEqual(periodRange(short,"2023-12"),["2023-12-15","2023-12-31"]);
  assert.deepEqual(periodRange(short,"2024-03"),["2024-03-01","2024-03-09"]);
  for(const key of ["2024-13","2023-11","2024-04",["2024-02-30",""],["","2024-03-10"],
    ["2023-12-14","2024-02-01"],["2024-02-02","2024-02-01"]]) {
    assert.equal(periodRange(short,key),null);
    assert.equal(fundTotals(short,"savings",key),null);
    assert.equal(loanTotals(short,key),null);
    assert.ok(filterError(short,{period:key}));
  }
  assert.equal(fundTotals(short,"savings",["2024-03-02",""]).close,-101);
  assert.ok(filterError(short,{from:"2024-02-28",to:"2024-02-27"}));
  assert.ok(filterError(short,{period:"2024-02",from:"2024-03-01"}));
  const range={from:"2024-02-29",to:"2024-02-29",order:"old"};
  assert.deepEqual(filtered(short,range).map(({e})=>e.amount),[29,1000]);
  assert.equal(filterError(short,range),"");
});

test("statement groups preserve settled references, signed adjustments and end-of-day balances",()=>{
  const ref='</th><img src=x>';
  const loan=(ref,type,amount)=>({ref,account:"loans",type,amount,date:"2024-02-29"});
  const s=checkSnapshot({...short,loans:[],benevolent:500,entries:[
    ...short.entries,loan(ref,"Loan Settled",7575),loan("__proto__","Loan Top-Up",246),
    loan(ref,"Interest Charged",-29),loan("__proto__","Loan Restructure",1100),
    {account:"benevolent",type:"Contribution",amount:500,date:"2024-02-28"},
    {account:"benevolent",type:"Withdrawal",amount:-12500,date:"2024-02-29"}
  ]});
  const dates=["2024-02-28","2024-02-29"];
  const {count,loans,funds}=statementBooks(s,"",dates);
  assert.equal(count,8);
  assert.deepEqual(loans.map(l=>[l.ref,l.paid,l.charged,l.rows.length]),[[ref,7575,-29,2],["__proto__",0,0,2]]);
  assert.deepEqual(funds.get("savings").rows.map(r=>[r.e.amount,r.close]),[[29,undefined],[1000,1029]]);
  assert.deepEqual(funds.get("benevolent").rows.map(r=>r.close),[500,500]);
  assert.equal(statementBooks(s,"loans",dates).funds.size,0);
  assert.equal(statementBooks(s,"savings",dates).loans.length,0);
  const page=dashboard({snapshot:s,page:"statement",demo:true,reportFrom:dates[0],reportTo:dates[1]});
  assert.doesNotMatch(page,/<img src=x>|Loan balance on/);
  assert.match(page,/Loan · &lt;\/th&gt;&lt;img src=x&gt;/);
  assert.match(page,/−KSh 0.29/);
});

test("every statement interval reconciles to office closings without combining pooled payouts and savings",()=>{
  for(const s of [amani,zuri,short]) {
    const days=[...new Set([s.from,...s.entries.map(e=>e.date),s.through])].sort();
    for(const fund of ["savings","christmas","benevolent"]) {
      const rows=s.entries.filter(e=>e.account===fund);
      const signed=items=>items.reduce((n,e)=>n+(fund==="benevolent" && e.type!=="Contribution"?0:e.amount),0);
      const initial=s[fund]-signed(rows);
      for(const from of days) for(const to of days) {
        if(to<from) continue;
        const t=fundTotals(s,fund,[from,to]);
        const detail=filtered(s,{filter:fund,from,to}).map(({e})=>e);
        assert.equal(t.open,initial+signed(rows.filter(e=>e.date<from)));
        assert.equal(t.change,signed(detail));
        assert.equal(t.close,t.open+t.change);
      }
    }
  }
  const welfare=checkSnapshot({...zuri,entries:[...zuri.entries,
    {account:"benevolent",date:"2026-11-01",type:"Interest",amount:51}]});
  assert.deepEqual(fundTotals(welfare,"benevolent","2026-11"),
    {open:100000,close:100000,incoming:0,outgoing:200000,interest:51,change:0});
  assert.equal(fundTotals(amani,"loans"),null);
});

test("decimal input uses exact cents, grouping and safe bounds",()=>{
  for(const [input,expected] of [["0",0],["0.29",29],[" 1.2 ",120],["2,500.25",250025],
    ["90,071,992,547,409.91",Number.MAX_SAFE_INTEGER]]) {
    assert.equal(parseAmount(input),expected);
  }
  for(const bad of ["","12,34","1,23,456","1.","1.005","1e3","-30","1 234","Infinity","90,071,992,547,409.92"]) {
    assert.equal(parseAmount(bad),null);
  }
  assert.equal(money(Number.MAX_SAFE_INTEGER),"KSh 90,071,992,547,409.91");
  assert.equal(money(short.savings),"−KSh 1.01");
  assert.ok(filterError(amani,{min:"100",max:"99.99"}));
  assert.ok(filterError(amani,{max:"0.001"}));
  assert.equal(filtered(amani,{min:"oops"}).length,0);
});

test("amounts use magnitude, results retain signed postings and original row IDs",()=>{
  const selected=filtered(zuri,{min:"2,500.25",max:"3000",filter:"savings",order:"old"});
  assert.deepEqual(selected.map(({e})=>e.amount),[250025,-300000]);
  for(const {e,id} of selected) assert.equal(zuri.entries[id],e);
  assert.equal(filtered(zuri,{min:"2500.25",max:"2500.25",query:"10/07/2026 deposit"}).length,1);
  assert.equal(filtered(amani,{hide:true,query:"l-001"}).length,0);
  assert.equal(filtered(zuri,{hide:true,min:"10000"}).length,zuri.entries.length);
  const groups=categoryTotals(filtered(amani,{period:"2026-08",min:"5000",max:"5000"}));
  assert.deepEqual(groups.map(g=>[g.account,g.type,g.amount,g.count]),[
    ["savings","Withdrawal",-500000,1],["savings","Deposit",500000,1]
  ]);
  const december=categoryTotals(filtered(amani,{from:"2026-12-01"}));
  assert.equal(december.length,5);
  assert.equal(december.find(g=>g.type==="Repayment").amount,575000);
  assert.equal(december.find(g=>g.type==="Interest Charged").amount,75000);
  assert.equal(categoryTotals(filtered(zuri,{filter:"benevolent",kind:"Withdrawal"}))[0].amount,-200000);
});

const due="2026-12-13";
const loan=(ref,date,instalment=13005,paused=false)=>({ref,due:date,instalment,paused});
const event=(ref,type,amount,date=due)=>({account:"loans",ref,date,type,amount});
const multi=checkSnapshot({...amani,loans:[
  loan("A","2027-01-03"),loan("B",due),loan("C",null),loan("D",due,22001),
  loan("E","2026-12-11"),loan("F",due,123,true)
],entries:[
  event("B","Loan Top-Up",90990),event("B","Loan Restructure",50000),event("B","Interest Charged",121),
  event("B","Interest Charged",-2),event("B","Repayment",10000),event("B","Loan Settled",3006),
  event("D","Repayment",22001,"2026-12-12"),event("E","Repayment",42,"2026-12-11")
]});

test("same-date schedules expose the right source loans, regardless of list order",()=>{
  assert.deepEqual(multi.loans.map(l=>loanState(l,due)),["active","active","undated","active","elapsed","paused"]);
  assert.deepEqual(scheduleGroup(multi).map(({index})=>index),[1,3]);
  assert.deepEqual(schedule(multi),{due,amount:35006,count:2});
  assert.deepEqual(schedule(multi,"2026-12-14"),{due:"2027-01-03",amount:13005,count:1});
  assert.equal(schedule(multi,"2027-01-04"),null);
});

test("scheduled deductions and actual postings remain independent",()=>{
  const [a,b,c,d,e]=multi.loans;
  assert.equal(loanPosting(multi,a),null);
  assert.equal(loanPosting(multi,c),null);
  assert.equal(loanPosting(multi,loan("D","2025-12-31")),null);
  assert.deepEqual(loanPosting(multi,b),{paid:13006,count:2});
  assert.deepEqual(loanPosting(multi,d),{paid:0,count:0});
  assert.deepEqual(loanPosting(multi,e),{paid:42,count:1});
  assert.deepEqual(loanTotals(multi,[due,due],"B"),{paid:13006,charged:119});
  assert.deepEqual(loanTotals(multi,["","2026-12-12"]),{paid:22043,charged:0});
  assert.deepEqual(loanTotals(amani,["2026-12-01",""]),{paid:575000,charged:75000});
});

test("reject contradictory snapshots and totals outside safe arithmetic",()=>{
  const max=Number.MAX_SAFE_INTEGER;
  for(const bad of [{from:"2025-12-31"},{benevolent:amani.benevolent-1},
    {loans:[loan("X",null),loan("X",due)]},{loans:[loan("X",due,max),loan("Y",due,1)]},
    {gross:max,net:-1},{entries:[event("L","Repayment",max),event("L","Loan Settled",1)]}]) {
    assert.throws(()=>checkSnapshot({...amani,...bad}),/incomplete/);
  }
  for(const type of ["Loan Issued","Loan Top-Up","Loan Restructure","Repayment","Loan Settled"]) {
    assert.throws(()=>checkSnapshot({...amani,entries:[event("L",type,-1)]}),/incomplete/);
  }
});

test("verification resend never signs in or requests a membership, even if already verified",async t=>{
  const email="fiction@example.invalid",api=firebase({projectId:"demo-loanmaster",apiKey:"fake"});
  const replies=[],actions=[];
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    actions.push([url.split(":").pop().split("?")[0],JSON.parse(options.body)]);
    const [status,data]=replies.shift();
    return {status,json:async()=>data};
  });
  for(const verified of [false,true]) {
    replies.push([200,{localId:"fiction",idToken:"synthetic"}],
      [200,{users:[{localId:"fiction",email,emailVerified:verified}]}]);
    if(!verified) replies.push([200,{}]);
    const response=await api.signIn(email,"unused",true);
    assert.deepEqual(response,{notice:verified?"Email already verified. Sign in to continue.":
      "Verification email sent. Follow the link, then sign in."});
  }
  assert.deepEqual(actions.map(([action])=>action),["signInWithPassword","lookup","sendOobCode","signInWithPassword","lookup"]);
  assert.deepEqual(actions[2][1],{requestType:"VERIFY_EMAIL",idToken:"synthetic"});
  replies.push([400,{error:{message:"Untrusted secret"}}],[200,{localId:"..",idToken:"synthetic"}]);
  await assert.rejects(api.signIn(email,"unused"),/^Error: Sign-in unsuccessful\. Check your email and password\.$/);
  await assert.rejects(api.signIn(email,"unused"),/Couldn’t verify/);
  const unknown=[400,{error:{message:"EMAIL_NOT_FOUND"}}];
  replies.push(unknown,[200,{localId:"fiction",idToken:"synthetic"}],
    [200,{users:[{localId:"fiction",email,emailVerified:false}]}],unknown);
  await api.reset(email);
  await assert.rejects(api.signIn(email,"unused",true),/Email could not be sent/);
  assert.equal(replies.length,0);
});

test("publication times require an unambiguous calendar date and time zone",async t=>{
  const api=firebase({projectId:"demo-loanmaster",apiKey:"fake"});
  const account={uid:"fiction",token:"synthetic",email:"fiction@example.invalid"};
  const fields={status:{stringValue:"active"},email:{stringValue:account.email},
    snapshot:{stringValue:JSON.stringify(amani)}};
  let updateTime="2026-12-13T10:30:00.123456Z";
  t.mock.method(globalThis,"fetch",async()=>({status:200,json:async()=>({fields,updateTime})}));
  assert.equal((await api.load(account)).updated,updateTime);
  for(updateTime of ["0","2026-12-13","2026-12-13T11:22:33","2026-02-29T06:00:00Z","2026-11-01T24:00:00Z"]) {
    await assert.rejects(api.load(account),/unavailable/);
  }
});
