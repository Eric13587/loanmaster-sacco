// Run after layout.mjs and journeys-v3.mjs with Poppler's pdftotext available.
import {execFileSync} from "node:child_process";
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {day,number,titleOf} from "../web/model.js";

const cases=[
  ["member-statement","demo","",3],
  ["savings-august","demo","2026-08",1],
  ["second-statement","second","",1]
];
for(const [pdf,fixture,period,pages] of cases) {
  const snapshot=JSON.parse(await readFile("web/"+fixture+".json"));
  const text=execFileSync("pdftotext",["-layout","build/screens/"+pdf+".pdf","-"],{encoding:"utf8"});
  const bodies=text.split("\f").filter(page=>page.trim());
  assert.equal(bodies.length,pages);
  for(const body of bodies) {
    assert.match(body,/LoanMaster · Demo · Fictional data · (All accounts|Savings) · 1 (Jan|Aug) 2026/);
    assert.match(body,/Date\s+Entry\s+KSh/);
    assert.doesNotMatch(body,/Print or save|Refresh records|Switch demo|@example|private-query/);
  }
  // Compare the rendered PDF text against each fictional posting, including
  // same-day order, account labels, loan references, direction and cents.
  const actual=text.split("\n").map(line=>line.trim().replace(/\s+/g," "))
    .filter(line=>/^\d+ [A-Z][a-z]+ 2026 /.test(line)&&!line.includes(" – "));
  const expected=snapshot.entries.filter(e=>!period||(e.account==="savings"&&e.date.startsWith(period)))
    .sort((a,b)=>a.date.localeCompare(b.date)).map(e=>{
      const personal=["savings","christmas"].includes(e.account);
      const sign=e.amount<0&&e.account!=="benevolent"?"−":personal&&e.amount>0?"+":"";
      return day(e.date)+" "+titleOf(e)+(e.ref?" · "+e.ref:"")+" "+sign+number(e.amount);
    });
  assert.deepEqual(actual,expected);
  if(period) {
    assert.match(text,/Opening balance\s+KSh 160,000/);
    assert.match(text,/Closing balance\s+KSh 160,000/);
    assert.doesNotMatch(text,/185,000|L-001|Benevolent|Christmas/);
  } else if(fixture==="second") {
    assert.match(text,/Closing balance\s+KSh 9,500.25/);
    assert.match(text,/Contributions to date\s+KSh 1,000/);
  }
  console.log(pdf,pages,"A4 page(s),",actual.length,"rows reconciled");
}
