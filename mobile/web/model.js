// Read-only calculations over the posted ledger. Values remain integer cents.
export const labels = {savings:"Savings",loans:"Loans",christmas:"Christmas fund",benevolent:"Benevolent fund"};
const dayFormat=new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"Africa/Nairobi"});
const monthFormat=new Intl.DateTimeFormat("en-GB",{month:"short",year:"numeric",timeZone:"Africa/Nairobi"});
export const day = date=>dayFormat.format(Date.parse(date));
export const month = key=>monthFormat.format(Date.parse(key+"-01"));
export const stamp = date=>day(date)+" · "+new Intl.DateTimeFormat("en-GB",{
  hour:"2-digit",minute:"2-digit",timeZone:"Africa/Nairobi"
}).format(new Date(date))+" EAT";
export const today = ()=>new Date(Date.now()+3*3600000).toISOString().slice(0,10);
export function number(cents) {
  const n=Math.abs(cents);
  return Math.floor(n/100).toLocaleString("en-KE")+(n%100?"."+String(n%100).padStart(2,"0"):"");
}
export const money=(n,hidden=false)=>hidden?"••••••":(n<0?"−":"")+"KSh "+number(n);
export function months(s) {
  const [year,m]=s.through.split("-").map(Number);
  const keys=[];
  for (let offset=0;offset<12;offset++) {
    const key=new Date(Date.UTC(year,m-1-offset,1)).toISOString().slice(0,7);
    if (key<s.from.slice(0,7)) break;
    keys.push(key);
  }
  return keys;
}
export function periodRange(s,key) {
  if(!key) return [s.from,s.through];
  const [year,m]=key.split("-").map(Number);
  const end=new Date(Date.UTC(year,m,0)).toISOString().slice(0,10);
  return [key+"-01"<s.from?s.from:key+"-01",end>s.through?s.through:end];
}
export const isPayment=e=>e.account==="loans" && ["Repayment","Loan Settled"].includes(e.type);
export function titleOf(e) {
  if(e.account==="loans") return e.type==="Repayment"?"Loan repayment":e.type;
  if(e.account==="benevolent") return e.type==="Withdrawal"?"Welfare payout":e.type==="Interest"?"Benevolent interest":"Welfare contribution";
  return (e.account==="savings"?"Savings":"Christmas")+" "+e.type.toLowerCase();
}
export function effect(e) {
  if(e.account==="loans") {
    if(isPayment(e)) return "Paid towards the loan";
    if(e.type==="Interest Charged") return "Interest added to the loan";
    if(e.type==="Loan Restructure") return "Loan terms adjusted by the office";
    return "New borrowing recorded";
  }
  if(e.account==="benevolent") return e.type==="Withdrawal"?"Paid from the shared pool":e.type==="Interest"?"Interest posted to the pool":"Added to your contributions";
  return e.amount<0?"Taken out of this account":"Added to this account";
}
// Only savings and Christmas have personal ledger balances. Never reconstruct
// an outstanding loan or a share of the benevolent pool by summing postings.
export function fundTotals(s,fund,key="") {
  const [start,end]=periodRange(s,key);
  let close=s[fund],incoming=0,outgoing=0,interest=0;
  for(const e of s.entries) {
    if(e.account!==fund || e.date<start) continue;
    if(e.date>end) {
      if(fund!=="benevolent" || e.type==="Contribution") close-=e.amount;
    } else if(e.amount<0) outgoing-=e.amount;
    else if(e.type==="Interest") interest+=e.amount;
    else incoming+=e.amount;
  }
  const change=fund==="benevolent"?incoming:incoming+interest-outgoing;
  return {open:close-change,close,incoming,outgoing,interest,change};
}
export function series(s,count=6,fund="savings") {
  return months(s).slice(0,count).reverse().map(key=>({
    key,label:month(key).split(" ")[0],balance:fundTotals(s,fund,key).close
  }));
}
export function loanTotals(s,key="",ref="") {
  let paid=0,charged=0;
  for(const e of s.entries) {
    if(e.account!=="loans" || !e.date.startsWith(key) || (ref && e.ref!==ref)) continue;
    if(isPayment(e)) paid+=e.amount;
    if(e.type==="Interest Charged") charged+=e.amount;
  }
  return {paid,charged};
}
export function schedule(s,asOf=s.through) {
  const dates=s.loans.filter(l=>l.due && !l.paused && l.due>=asOf).sort((a,b)=>a.due.localeCompare(b.due));
  if(!dates.length) return null;
  const due=dates[0].due;
  const group=dates.filter(l=>l.due===due);
  return {due,count:group.length,amount:group.reduce((sum,l)=>sum+l.instalment,0)};
}
export function filtered(s,{filter="",period="",query="",kind="",reference="",order="new",hide=false}) {
  const words=query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const items=s.entries.map((e,id)=>({e,id})).filter(({e})=>{
    if((filter && e.account!==filter) || !e.date.startsWith(period) || (kind && kind!==e.type) ||
       (!hide && reference && e.ref!==reference)) return false;
    if(!words.length) return true;
    const haystack=[labels[e.account],titleOf(e),e.type,e.date,day(e.date),hide?"":e.ref].join(" ").toLowerCase();
    return words.every(w=>haystack.includes(w));
  });
  // Stable sort preserves the office order within each day.
  if(order==="old") items.sort((a,b)=>a.e.date.localeCompare(b.e.date));
  return items;
}
