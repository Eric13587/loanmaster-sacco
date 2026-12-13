// Read-only calculations over the posted ledger. Values remain integer cents.
export const labels = {savings:"Savings",loans:"Loans",christmas:"Christmas fund",benevolent:"Benevolent fund"};
const dayFormat=new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"Africa/Nairobi"});
const monthFormat=new Intl.DateTimeFormat("en-GB",{month:"short",year:"numeric",timeZone:"Africa/Nairobi"});
const shillings=new Intl.NumberFormat("en-KE");
export const day = date=>dayFormat.format(new Date(date));
export const month = key=>monthFormat.format(Date.parse(key+"-01"));
export const stamp = date=>day(date)+" · "+new Intl.DateTimeFormat("en-GB",{
  hour:"2-digit",minute:"2-digit",timeZone:"Africa/Nairobi"
}).format(new Date(date))+" EAT";
export const today = ()=>new Date(Date.now()+3*3600000).toISOString().slice(0,10);
export function number(cents) {
  const n=Math.abs(cents);
  return shillings.format(Math.floor(n/100))+(n%100?"."+String(n%100).padStart(2,"0"):"");
}
export const money=(n,hidden=false)=>hidden?"••••••":(n<0?"−":"")+"KSh "+number(n);

// Read decimal digits directly as cents. A floating-point KSh intermediate
// could silently round a value such as 0.29 down to 28 cents.
export function parseAmount(text) {
  const value=String(text).trim();
  if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole,fraction=""]=value.split(".");
  const cents=Number(whole.replace(/,/g,"")+fraction.padEnd(2,"0"));
  return Number.isSafeInteger(cents)?cents:null;
}
export function validDay(s) {
  if(typeof s!=="string" || !/^\d{4}-\d\d-\d\d$/.test(s)) return false;
  const value=Date.parse(s);
  return Number.isFinite(value) && new Date(value).toISOString().startsWith(s);
}
export function months(s) {
  const cursor=new Date(s.through);
  const keys=[];
  for (let offset=0;offset<12;offset++) {
    const key=cursor.toISOString().slice(0,7);
    if (key<s.from.slice(0,7)) break;
    keys.push(key);
    cursor.setUTCMonth(cursor.getUTCMonth()-1,1);
  }
  return keys;
}
function calendarMonth(key) {
  const start=key+"-01";
  if(!validDay(start)) return null;
  const end=new Date(start);
  end.setUTCMonth(end.getUTCMonth()+1,0);
  return [start,end.toISOString().slice(0,10)];
}
// An unavailable interval is different from a published interval with no
// postings. Only month selections may be shortened to a partial month.
export function periodRange(s,key="") {
  if(key==="") return [s.from,s.through];
  if(Array.isArray(key)) {
    const [start,end]=[key[0]||s.from,key[1]||s.through];
    return key.length===2 && validDay(start) && validDay(end) && start<=end &&
      start>=s.from && end<=s.through ? [start,end] : null;
  }
  const bounds=calendarMonth(key);
  if(!bounds || bounds[0]>s.through || bounds[1]<s.from) return null;
  return [bounds[0]<s.from?s.from:bounds[0],bounds[1]>s.through?s.through:bounds[1]];
}
export function isPartial(s,key) {
  const range=periodRange(s,key);
  return !!range && (!range[0].endsWith("-01") || range[1]!==calendarMonth(range[1].slice(0,7))[1]);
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
    if(e.type==="Interest Charged") return e.amount<0?"Interest adjustment reducing the charge":"Interest added to the loan";
    if(e.type==="Loan Restructure") return "Loan terms adjusted by the office";
    return "New borrowing recorded";
  }
  if(e.account==="benevolent") return e.type==="Withdrawal"?"Paid from the shared pool":e.type==="Interest"?"Interest posted to the pool":"Added to your contributions";
  return e.amount<0?"Taken out of this account":"Added to this account";
}
// Only savings and Christmas have personal ledger balances. Never reconstruct
// an outstanding loan or a share of the benevolent pool by summing postings.
export function fundTotals(s,fund,key="") {
  const range=periodRange(s,key);
  if(!range || !["savings","christmas","benevolent"].includes(fund)) return null;
  const [start,end]=range;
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
// Compare actual calendar periods, including zero and negative closings.
// No previous month can be inferred from the first opening alone.
export function compareMonth(s,fund,key) {
  const available=months(s);
  const index=available.indexOf(key);
  const prior=available[index+1];
  if(index<0 || !prior) return null;
  return {key:prior,partial:isPartial(s,prior),...fundTotals(s,fund,prior)};
}
export function series(s,count=6,fund="savings") {
  return months(s).slice(0,count).reverse().map(key=>({
    key,label:month(key).split(" ")[0],balance:fundTotals(s,fund,key).close
  }));
}
export function loanTotals(s,key="",ref="") {
  const range=periodRange(s,key);
  if(!range) return null;
  let paid=0,charged=0;
  for(const e of s.entries) {
    if(e.account!=="loans" || e.date<range[0] || e.date>range[1] || (ref && e.ref!==ref)) continue;
    if(isPayment(e)) paid+=e.amount;
    if(e.type==="Interest Charged") charged+=e.amount;
  }
  return {paid,charged};
}

// Group actual postings, including closed loans absent from the schedule.
// The export has dates, not posting times. Only the last row for a given
// fund and day gets a closing figure, regardless of other accounts' activity.
export function statementBooks(s,fund,dates) {
  const items=filtered(s,{filter:fund,from:dates[0],to:dates[1],order:"old"});
  const loans=new Map(),funds=new Map();
  for(const account of ["savings","christmas","benevolent"]) {
    if(!fund || account===fund) funds.set(account,{account,totals:fundTotals(s,account,dates),rows:[]});
  }
  for(const {e} of items) {
    if(e.account!=="loans") {
      funds.get(e.account).rows.push({e});
      continue;
    }
    if(!loans.has(e.ref)) loans.set(e.ref,{ref:e.ref,rows:[],paid:0,charged:0});
    const loan=loans.get(e.ref);
    loan.rows.push(e);
    if(isPayment(e)) loan.paid+=e.amount;
    if(e.type==="Interest Charged") loan.charged+=e.amount;
  }
  for(const {account,rows,totals} of funds.values()) {
    let balance=totals.open;
    rows.forEach((row,i)=>{
      const {e}=row;
      if(account!=="benevolent" || e.type==="Contribution") balance+=e.amount;
      if(rows[i+1]?.e.date!==e.date) row.close=balance;
    });
  }
  return {count:items.length,loans:[...loans.values()],funds};
}
export function loanState(loan,asOf) {
  if(loan.paused) return "paused";
  if(!loan.due) return "undated";
  return loan.due<asOf?"elapsed":"active";
}
export function scheduleGroup(s,asOf=s.through) {
  const group=[];
  let due;
  s.loans.forEach((loan,index)=>{
    if(loanState(loan,asOf)!=="active") return;
    if(!due || loan.due<due) {
      group.length=0;
      due=loan.due;
    }
    if(loan.due===due) group.push({loan,index});
  });
  return group;
}
export function schedule(s,asOf=s.through) {
  const group=scheduleGroup(s,asOf);
  if(!group.length) return null;
  return {due:group[0].loan.due,count:group.length,amount:group.reduce((sum,{loan})=>sum+loan.instalment,0)};
}
// No event-to-instalment identifier is published. Report what was paid
// on that exact date and reference, never infer arrears or settlement.
export function loanPosting(s,loan) {
  if(!loan.due || loan.due<s.from || loan.due>s.through) return null;
  let paid=0,count=0;
  for(const e of s.entries) {
    if(e.ref===loan.ref && e.date===loan.due && isPayment(e)) {
      paid+=e.amount;
      count++;
    }
  }
  return {paid,count};
}

function criteria(s,{period="",from="",to="",min="",max="",hide=false}) {
  if(from && to && from>to) return {error:"Choose an end date on or after the start date."};
  const interval=periodRange(s,[from,to]);
  const selected=periodRange(s,period);
  if(!interval || !selected || interval[0]>selected[1] || interval[1]<selected[0])
    return {error:"Choose dates within the published period."};
  const low=hide||min===""?0:parseAmount(min);
  const high=hide||max===""?Number.MAX_SAFE_INTEGER:parseAmount(max);
  if(low===null || high===null) return {error:"Enter positive amounts or zero with up to two decimal places."};
  if(low>high) return {error:"The maximum must be at least the minimum."};
  return {start:interval[0]>selected[0]?interval[0]:selected[0],end:interval[1]<selected[1]?interval[1]:selected[1],low,high};
}
export const filterError=(s,state)=>criteria(s,state).error||"";
export function filtered(s,state={}) {
  const {filter="",query="",kind="",reference="",order="new",hide=false}=state;
  const {start,end,low,high,error}=criteria(s,state);
  if(error) return [];
  const words=query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const items=[];
  // Limit date formatting to once per distinct day per query. Do not retain
  // the search index, the query or any account data between searches.
  const dates=new Map();
  s.entries.forEach((e,id)=>{
    if((filter && e.account!==filter) || e.date<start || e.date>end || (kind && kind!==e.type) ||
       (!hide && reference && e.ref!==reference) || Math.abs(e.amount)<low || Math.abs(e.amount)>high) return;
    if(words.length) {
      if(!dates.has(e.date)) dates.set(e.date,[e.date,day(e.date),e.date.split("-").reverse().join("/")].join(" "));
      const haystack=[labels[e.account],titleOf(e),e.type,dates.get(e.date),hide?"":e.ref].join(" ").toLowerCase();
      if(!words.every(w=>haystack.includes(w))) return;
    }
    items.push({e,id});
  });
  // Stable sort preserves the office order within each day.
  if(order==="old") items.sort((a,b)=>a.e.date.localeCompare(b.e.date));
  return items;
}
// Keep the actual signed postings separate by account and event. A shared
// welfare payout, a repayment and a savings deposit have different effects.
export function categoryTotals(items) {
  const groups=new Map();
  for(const {e} of items) {
    const {account,type}=e;
    const key=account+"/"+type;
    if(!groups.has(key)) groups.set(key,{account,type,label:titleOf(e),amount:0,count:0});
    const group=groups.get(key);
    group.amount+=e.amount;
    group.count++;
  }
  return [...groups.values()];
}
