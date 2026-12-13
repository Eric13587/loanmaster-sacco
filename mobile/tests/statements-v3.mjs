// Run after layout.mjs and journeys-v3.mjs with Poppler's pdftotext available.
import {execFileSync} from "node:child_process";
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {chromium} from "playwright-core";
import {day,labels,money,number} from "../web/model.js";

const folder="build/screens/";
const extract=(file,args=[])=>execFileSync("pdftotext",["-layout",...args,file,"-"],{encoding:"utf8"});
const loanTypes={"Loan Issued":"Issued","Loan Top-Up":"Top-up","Loan Restructure":"Restructure",
  "Interest Charged":"Interest","Loan Settled":"Settlement",Repayment:"Repayment"};

// Read each half of a two-column A4 page separately. Preserve table headings
// across pages, so a row under the wrong reference or account fails the test.
function printedRows(file,single) {
  const columns=single?[["-x","0","-W","596"]]:[["-x","0","-W","297"],["-x","298","-W","297"]];
  const groups=new Map();
  for(const bounds of columns) {
    const text=extract(file,[...bounds,"-y","0","-H","842"]);
    for(const page of text.split("\f")) {
      let key;
      for(const line of page.split("\n").map(l=>l.trim().replace(/\s+/g," "))) {
        const ref=line.match(/^Loan · (.+) KSh$/);
        const fund=Object.keys(labels).find(f=>line.startsWith(labels[f]+" "));
        if(ref) key=ref[1];
        if(fund) key=fund;
        if(!/^\d+ [A-Z][a-z]+ \d{4} /.test(line)||line.includes(" – ")) continue;
        assert.ok(key,"Missing account or loan heading on continuation");
        if(!groups.has(key)) groups.set(key,[]);
        groups.get(key).push(line);
      }
    }
  }
  return groups;
}

function verify(file,s,period="") {
  const text=extract(file);
  const pages=text.split("\f").filter(page=>page.trim());
  const actual=printedRows(file,!!period);
  const items=s.entries.filter(e=>!period||(e.account==="savings"&&e.date.startsWith(period)))
    .sort((a,b)=>a.date.localeCompare(b.date));
  assert.ok(text.includes("Posted transactions ("+items.length+")"));
  for(const [i,page] of pages.entries()) {
    assert.match(page,/LoanMaster · Demo · Fictional data · (All accounts|Savings) · 1 (Jan|Aug) 2026/);
    assert.match(page,/Date\s+Entry\s+(Amount|Added)/);
    assert.match(page,new RegExp((i+1)+"\\s*/\\s*"+pages.length+"\\s*$"));
    assert.doesNotMatch(page,/Print or save|Refresh records|Switch demo|@example|private-query/);
  }
  // Derive every closing figure directly from the source snapshot working
  // backwards. Never present an intermediate balance for the same date.
  const expected=new Map();
  for(const [i,e] of items.entries()) {
    const {account,date,amount}=e;
    const key=e.ref||account;
    if(!expected.has(key)) expected.set(key,[]);
    const pool=account==="benevolent",loan=account==="loans";
    const type=loan?loanTypes[e.type]:pool&&e.type==="Withdrawal"?"Welfare payout":e.type;
    const sign=amount<0&&!pool?"−":!loan&&!pool&&amount>0?"+":"";
    let line=day(date)+" "+type+" "+sign+number(amount);
    if(!loan && !items.slice(i+1).some(other=>other.account===account&&other.date===date)) {
      const close=s.entries.reduce((v,row)=>row.account===account && row.date>date &&
        (!pool||row.type==="Contribution")?v-row.amount:v,s[account]);
      line+=" "+(close<0?"−":"")+number(close);
    }
    expected.get(key).push(line);
  }
  assert.deepEqual(actual,expected);
  for(const key of expected.keys()) {
    const group=items.filter(e=>(e.ref||e.account)===key);
    if(group[0].account==="loans") {
      const sum=types=>group.reduce((n,e)=>n+(types.includes(e.type)?e.amount:0),0);
      const normalized=text.replace(/\s+/g," ");
      assert.ok(normalized.includes("Interest charged "+money(sum(["Interest Charged"]))));
      assert.ok(normalized.includes("Paid "+money(sum(["Repayment","Loan Settled"]))));
    }
  }
  if(period) {
    assert.match(text,/Opening balance · KSh 160,000/);
    assert.match(text,/Closing balance\s+KSh 160,000/);
    assert.doesNotMatch(text,/185,000|L-001|Benevolent|Christmas/);
  }
  console.log(file,pages.length,"A4 page(s),",items.length,"rows reconciled");
  return pages.length;
}

const sample=JSON.parse(await readFile("web/demo.json"));
const second=JSON.parse(await readFile("web/second.json"));
assert.equal(verify(folder+"member-statement.pdf",sample),1);
assert.equal(verify(folder+"savings-august.pdf",sample,"2026-08"),1);
assert.equal(verify(folder+"second-statement.pdf",second),1);
const other=extract(folder+"second-statement.pdf");
assert.match(other,/Closing balance\s+KSh 9,500.25/);
assert.match(other,/Contributions to date\s+KSh 1,000/);

// Exercise pagination independently of the normal one-page samples. The
// extra loan is settled and therefore absent from the active schedule.
const long={...sample,entries:[...sample.entries,
  ...Array.from({length:82},(_,i)=>({date:"2026-03-01",account:"loans",ref:"CLOSED",
    type:i===81?"Loan Settled":"Repayment",amount:10001+i})),
  ...Array.from({length:80},(_,i)=>({date:"2026-04-20",account:"savings",type:"Deposit",amount:501+i}))
]};
const browser=await chromium.launch({channel:"chrome"});
try {
  const page=await browser.newPage({serviceWorkers:"block"});
  const site="https://portal.example.test";
  await page.route("**/*",route=>{
    const {origin,pathname}=new URL(route.request().url());
    if(origin!==site || !/^\/[\w.-]+$/.test(pathname)) return route.abort();
    if(pathname==="/demo.json") return route.fulfill({json:long});
    return route.fulfill({path:"dist"+pathname});
  });
  await page.goto(site+"/index.html");
  await page.locator("[data-go=demo]").first().click();
  await page.locator("[data-go=statement]").first().click();
  await page.locator("#statement").waitFor();
  const file=folder+"long-statement.pdf";
  await page.pdf({path:file,format:"A4",preferCSSPageSize:true});
  assert.ok(verify(file,long)>=3);
} finally {await browser.close();}
