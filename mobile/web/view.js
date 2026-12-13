import { statementBooks, loanPosting, scheduleGroup, loanState, compareMonth, categoryTotals, filterError, isPartial, labels, day, month, stamp, today, number, money, months, periodRange, isPayment, titleOf, effect, fundTotals, series, loanTotals, schedule, filtered } from "./model.js";
// All ledger and account text is untrusted, including the office's own entries.
export const esc = value => String(value).replace(/[&<>"']/g, c=>({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[c]));
const icons = {
  home:"M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z",
  loans:"M3 8l9-5 9 5H3Zm2 3v6m5-6v6m4-6v6m5-6v6M3 20h18",
  savings:"M20 8H6a2 2 0 1 1 0-4h12v4M4 6v12c0 1 1 2 2 2h14V8m0 4h-4a2 2 0 0 0 0 4h4",
  benevolent:"M20 5a5 5 0 0 0-8 1 5 5 0 0 0-8-1C-1 10 6 16 12 21c6-5 13-11 8-16Z",
  christmas:"M3 8h18v4H3Zm2 4v9h14v-9M12 8v13M12 8C0 9 8-5 12 8c4-13 12 1 0 0",
  activity:"M4 7h15l-4-4m5 14H5l4 4M19 7l-4 4M5 17l4-4",
  account:"M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 6 0 0 1 16 0v2",
  next:"M9 5l7 7-7 7", back:"M15 5l-7 7 7 7", forward:"M3 12h17m-7-7 7 7-7 7",
  refresh:"M20 10a8 8 0 0 0-14-3L3 10m0-6v6h6M4 14a8 8 0 0 0 14 3l3-3m0 6v-6h-6",
  statement:"M5 3h10l4 4v14H5zM14 3v6h5M9 13h6m-6 4h4",
  hide:"M3 3l18 18M10 5c4-1 8 1 12 7l-3 4M6 6l-4 6c4 6 8 9 14 6M9 9a4 4 0 0 0 6 6",
  show:"M2 12c6-10 14-10 20 0-6 10-14 10-20 0Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  exit:"M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5", lock:"M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3",
  download:"M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  calendar:"M4 5h16v16H4zM8 3v4m8-4v4M4 10h16",
  up:"M5 17 18 4M7 4h11v11", check:"M4 12l5 5L20 6",
  clock:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l4 2"
};
export const icon = name => `<svg class="i" aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[name]}"/></svg>`;

Object.assign(icons,{
  search:"M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Z",
  close:"M6 6l12 12M18 6 6 18",sun:"M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0",
  sort:"M7 20V4L3 8m4-4 4 4m6-4v16l-4-4m4 4 4-4",
  info:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 11v5m0-9v.4",
  arrowdown:"M18 6 6 18M6 7v11h11"
});
const tabs={home:"Home",loans:"Loans",activity:"Activity",statement:"Statement",account:"Account"};
const chip=kind=>`<span class="chip ${kind}">${icon(kind)}</span>`;
const round=(go,label,glyph)=>`<button type="button" class="round" title="${label}" aria-label="${label}" data-go="${go}">${icon(glyph)}</button>`;
const link=(go,label,glyph="next",attrs="")=>`<button type="button" class="link" data-go="${go}" ${attrs}>${label} ${icon(glyph)}</button>`;
const heading=(title,action="")=>`<div class="heading"><h2>${title}</h2>${action}</div>`;
const pair=(label,val)=>`<div class="pair"><span>${label}</span><strong>${val}</strong></div>`;
const rangeText=(s,key)=>periodRange(s,key).map(day).join(" – ");
const sectionTitle=(title,back=false)=>`<div class="title">${back?round("back","Back","back"):""}<h1 tabindex="-1">${title}</h1></div>`;
const choose=(name,label,values,selected)=>`<select name="${name}" aria-label="${label}">${values.map(([key,text])=>
  `<option value="${esc(key)}"${key===selected?" selected":""}>${esc(text)}</option>`).join("")}</select>`;
const periodOptions=s=>[["","All months"],...months(s).map(key=>[key,month(key)+(isPartial(s,key)?" · partial":"")])];
const fundOptions=[["","All accounts"],...Object.entries(labels)];
const art=`<svg class="scape" aria-hidden="true" viewBox="0 0 390 248" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0.3" y2="1">
      <stop stop-color="#69d5ce"/><stop offset=".57" stop-color="#fbe8b2"/><stop offset=".78" stop-color="#ffbd79"/>
    </linearGradient>
    <linearGradient id="lake" x2="0" y2="1"><stop stop-color="#288c92"/><stop offset="1" stop-color="#103f58"/></linearGradient>
    <pattern id="glass" width="7" height="6" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="#aad6bb" opacity=".5"/></pattern>
    <pattern id="floors" width="24" height="4" patternUnits="userSpaceOnUse"><path d="M0 0H24" stroke="#7db7b2" stroke-width="2"/></pattern>
  </defs>
  <rect width="390" height="248" fill="url(#sky)"/>
  <circle cx="268" cy="114" r="67" fill="#fff7d6"/>
  <path d="M0 129l61-19 44 16 47-9 40 13 55-8 30 6 85-30 28 3v87H0" fill="#83bdab"/>
  <path d="M0 158l43-24 50-4 77 18 59-10 42 3 54-13 65 8v53H0" fill="#489395"/>
  <g fill="none" stroke-linecap="round">
    <path stroke="#fff" opacity=".68" stroke-width="3" d="M24 54h44m-17-8h57m195 45h62m-42-8h30M192 27h26"/>
    <path stroke="#174b5a" stroke-width="2.2" d="M130 75q6-2 11 4 3-8 11-9m-44-6q4-1 7 3 3-6 8-6m38-14q7-2 12 4 4-9 12-10"/>
  </g>
  <path fill="#226473" d="M46 183v-33h21v-15h15v-17l22-16v49h13v-23h19v7h18v-26h18v47h29v-46h16v-8h9v51h22v-27h14v24h10v-13h16v-20h19v60z"/>
  <path fill="#143e54" d="M72 181v-22h16v-26h23v24h21V95l15-9 6 10v77h28V74h22v103h30V97h22v58h18v-10h27v-16h17v51z"/>
  <path fill="url(#glass)" d="M92 137h16v26H92zm43-38h12v70h-12zm101 2h14v65h-14z"/>
  <path fill="url(#floors)" d="M181 84h22v84h-22z"/>
  <path fill="#113e53" d="M181 82l-8-12h38l-8 12zm-11-18h44v4h-44zm10-5h24v6h-24zM191 42h2v22h-2zm13 99h21v26h-21zm-58 20 27-19 26 19z"/>
  <path d="M0 163Q39 149 87 170Q137 160 187 172Q259 162 306 168Q354 135 390 150V190H0" fill="#11495c"/>
  <path fill="url(#lake)" d="M0 181h390v67H0z"/>
  <path d="M218 186h92m-80 5h47m5 0h16m-43 6h28m-50 6h50m-37 8h23m-10 7h17m-36 7h18" fill="none" stroke="#fed49a" stroke-width="2.5" stroke-linecap="round"/>
  <path d="M125 190h61m-34 6h17m140 7h61M64 215h91m-17-8h31m129 17h61m-258 11h104" stroke="#50abae" stroke-width="2" stroke-linecap="round"/>
  <g fill="#0b344a">
    <path d="M0 168q34 7 108 14l-47 8 73 7-134 9M390 145l-45 15-52 19 61 2-42 10 78-1M0 216q85 6 106 32H0m390-44q-62 9-100 44h100"/>
    <path d="M36 180l6-42-22-21 25 16 13-22-8 23 29-17-29 23-3 40zM353 166l-3-36-20-15 21 10 8-17-3 17 20-13-20 20 4 35z"/>
    <path d="M-20 114Q1 87 21 94 34 80 58 91 81 89 90 104 106 106 103 116 56 120 42 115 1 128-20 114M302 115q8-13 24-13 12-15 27-8 21-12 42 2l12 14q-31 8-59 3-28 8-46 2"/>
  </g></svg>`;


const brand=demo=>`<div class="brand"><img src="./mark.svg" alt="" width="38" height="38">
  <div>LoanMaster<small>Kabete Welfare${demo?" · Demo 3.1":""}</small></div></div>`;
const privacyButton=hidden=>round("privacy",hidden?"Reveal balances":"Hide personal details",hidden?"hide":"show");
const noticeBox=(notice,error=false)=>notice?`<p class="message ${error?"warn":""}" role="${error?"alert":"status"}">${icon(error?"info":"check")}<span>${esc(notice)}</span></p>`:"";
function passwordInput(confirm,register) {
  const field=confirm?"confirm":"password";
  return `<label>${confirm?"Confirm password":"Password"}<span class="password">
    <input name="${field}" type="password" autocomplete="${register?"new":"current"}-password" required
      enterkeyhint="${register&&!confirm?"next":"go"}" ${register?'minlength="10"':""}>
    <button type="button" class="round" data-go="showpass" data-field="${field}" aria-pressed="false"
      aria-label="Show ${confirm?"confirmation":"password"}">${icon("show")}</button>
    </span></label>`;
}
export function welcome({demo,mode,email="",notice,error}) {
  const register=mode==="register",reset=mode==="reset";
  return `<main class="welcome ${demo?"intro":"auth"}">
    <header>${brand(demo)}<span class="tag">${icon("lock")} ${demo?"Offline":"Private"}</span></header>
    <div class="welcomeBody">${demo?art:""}
    <section>${demo?`<div class="eyebrow">Member portal</div><h1 tabindex="-1">Your welfare account</h1>
      <p>See what changed in your savings, check deductions and get a monthly statement.</p>
      <h2>Explore demo accounts</h2>
      <div class="panel choices">
      ${item("demo","With a loan","Savings and deductions","","loans",'data-member="0"')}
      ${item("demo","Without a loan","Christmas and welfare payouts","","savings",'data-member="1"')}
      </div><small class="helper">${icon("info")} Fictional members · No sign-in needed</small>`:
      `<div class="eyebrow">Member access</div>
      <h1 tabindex="-1">${register?"Create an account":reset?"Reset password":"Welcome back"}</h1>
      <p>${register?"Use the email held by the treasurer. Verify it, then sign in to request approval.":reset?"Enter the email you registered with Kabete Welfare. We’ll send a reset link.":"Sign in with the email registered with Kabete Welfare."}</p>
      ${noticeBox(notice,error)}
      <form id="access" autocomplete="off">
        <label>Email address<input name="email" type="email" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="${reset?"send":"next"}" value="${esc(email)}" required maxlength="254"></label>
        ${reset?"":passwordInput(false,register)}
        ${register?`<small>Use at least 10 characters.</small>${passwordInput(true,true)}`:""}
        <button type="submit" class="primary">${register?"Register":reset?"Email reset link":"Sign in"} ${icon("forward")}</button>
        ${mode==="login"?`<button class="link" type="submit" name="resend" value="yes">Resend verification</button>`:""}
      </form>
      <div class="actions">${mode==="login"?link("register","Create account")+link("reset","Forgot password?"):link("login","Back to sign in","back")}</div>
      <small class="helper">${icon("lock")} On a shared phone, decline password saving.</small>`}
    </section></div><footer>Kabete Welfare Staff Association</footer></main>`;
}
export function waiting(status,email,hidden,notice) {
  const pending=status==="pending";
  return `<main class="welcome auth"><header>${brand(false)}${privacyButton(hidden)}</header>
    <section>${chip(pending?"clock":"lock")}<h1 tabindex="-1">${pending?"Awaiting approval":"Access paused"}</h1>
    <p>${hidden?"Details hidden":esc(email)}</p>
    <p>${pending?"Your email is verified. The treasurer must confirm your identity and link your account. Check again after approval.":"Your records are unavailable. Speak to the treasurer to restore access, then check again."}</p>
    ${noticeBox(notice,!pending)}
    <button class="primary" data-go="refresh">${icon("refresh")} Check access</button>
    <button class="outline danger" data-go="logout">${icon("exit")} Sign out</button></section></main>`;
}

// All points represent calendar months, including quiet months. Use percentage
// coordinates for round markers so the hit positions match the range track.
function chart(points,selected=-1) {
  const values=points.map(p=>p.balance);
  const lo=Math.min(...values),hi=Math.max(...values);
  const xy=values.map((n,i)=>[values.length===1?50:100*i/(values.length-1),hi===lo?50:82-64*((n-lo)/(hi-lo))]);
  const d=xy.map(([x,y],i)=>(i?"L":"M")+x+","+y).join(" ");
  const label=points.map(p=>month(p.key)+" "+money(p.balance)+(p.partial?" partial":"")).join(", ");
  const last=points.length-1;
  const active=selected<0?last:selected;
  const mark=xy[active][0];
  return `<div class="plot" role="img" aria-label="Monthly balances. ${esc(label)}">
    <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
      <defs><linearGradient x1="0" x2="0" y1="0" y2="1" id="wash"><stop stop-color="currentColor" stop-opacity=".3"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
      <path d="M0 18H100M0 50H100M0 82H100" stroke="currentColor" stroke-opacity=".26" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>
      <path d="${d} L${xy[last][0]} 100 H${xy[0][0]} Z" fill="url(#wash)"/>
      <path d="${d}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    </svg>
    <svg aria-hidden="true">
      ${selected>=0?`<line x1="${mark}%" x2="${mark}%" y1="0" y2="100%" stroke="currentColor" stroke-dasharray="3 2"/>`:""}
      ${xy.map(([x,y],i)=>`<circle cx="${x}%" cy="${y}%" r="${i===active?9:3.5}" fill="currentColor" opacity="${i===active?.28:1}"/>
        <circle cx="${x}%" cy="${y}%" r="${i===active?5:3.25}" fill="currentColor" stroke="var(--point)" stroke-width="1.5"/>`).join("")}
    </svg></div>
    <div class="axis">${points.map((p,i)=>`<span class="${i===active?"selected":""}">${last<=5||i===0||i===last||i%3===0?p.label.slice(0,3):""}</span>`).join("")}</div>`;
}
function amountText(amount) {
  return `<div class="amount ${Math.abs(amount)>=1e10?"long":""}"><span>KSh</span> <bdi>${amount<0?"−":""}${number(amount)}</bdi></div>`;
}
function valueOf(e,print=false) {
  const fund=["savings","christmas"].includes(e.account);
  const payout=e.account==="benevolent" && e.type==="Withdrawal";
  const sign=fund&&e.amount>0?"+":e.amount<0&&!payout?"−":"";
  const tone=sign==="+"?"positive":sign==="−"?"negative":isPayment(e)?"paid":"";
  return `<span class="${tone}">${sign}${print?"":"KSh "}${number(e.amount)}</span>`;
}
const emptyState=(text,glyph="activity")=>`<div class="empty">${icon(glyph)}<p>${text}</p></div>`;
function rows(items,empty="No transactions in this period.") {
  return items.length?`<div class="panel list">${items.map(({e,id})=>`<button class="row entry" data-go="entry" data-id="${id}">
    ${chip(e.account)}<span class="grow">${esc(titleOf(e))}<small>${day(e.date)}${e.ref?" · "+esc(e.ref):""}</small></span>
    <strong>${valueOf(e)}</strong>${icon("next")}</button>`).join("")}</div>`:emptyState(empty);
}
function item(go,name,sub="",value="",glyph=go,attrs="") {
  return `<button class="row" data-go="${go}" ${attrs}>${chip(glyph)}<span class="grow">${name}${sub?`<small>${sub}</small>`:""}</span>
    ${value?`<strong>${value}</strong>`:""}${icon("next")}</button>`;
}
const signed=n=>n===0?"No change":(n>0?"+":"")+money(n);
const trend=(s,n,fund)=>series(s,n,fund).map(p=>({...p,partial:isPartial(s,p.key)}));
// A small water-line motif ties the overview to the Kabete welcome scene.
const ripples=`<svg class="ripples" aria-hidden="true" viewBox="0 0 160 115" fill="none" stroke="currentColor">
  ${Array.from({length:14},(_,i)=>`<path transform="translate(0 ${i*6})" d="M0 -10 C68 -16 71 46 165 1"/>`).join("")}</svg>`;
function home({snapshot:s},asOf) {
  const key=s.through.slice(0,7);
  const {change}=fundTotals(s,"savings",key);
  const [start,end]=periodRange(s,key);
  const period=isPartial(s,key)?Number(start.slice(-2))+"–"+day(end).split(" ").slice(0,2).join(" ")+" · Partial":month(key);
  const next=schedule(s,asOf);
  const loanFree=!s.loans.length;
  const sub=next?`${day(next.due)} · ${next.count>1?next.count+" loans":"Scheduled"}`:
    loanFree?"No active loans":"Check your loan dates";
  return `<div class="columns"><div>
    <div class="overview">
      <button class="hero" data-go="savings">
        ${ripples}<span class="between">Personal savings <span class="explore">Explore ${icon("next")}</span></span>
        ${amountText(s.savings)}
        <div class="delta"><b>${signed(change)}</b> ${period}</div>
        <div class="chart">${chart(trend(s,6,"savings"))}</div>
      </button>
      <div class="next">${item("loans",next?"Next deduction":"No upcoming deduction",sub,next?money(next.amount):"",next?"calendar":"check")}</div>
    </div>
    ${heading("Other accounts")}
    <div class="panel">
      ${item("loans","Loan balance",loanFree?"No active loans":"Current debt",money(s.net))}
      ${item("christmas","Christmas","Personal savings",money(s.christmas))}
      ${item("benevolent","Benevolent","Paid into shared pool",money(s.benevolent))}
    </div></div><div>
    ${heading("Recent activity",link("activity","View all","next",'data-reset="yes"'))}
    ${rows(filtered(s,{}).slice(0,4),"No entries in the published period.")}
    </div></div>`;
}


function loanCard(s,loan,index,asOf,grouped) {
  const status=loanState(loan,asOf);
  const badge={paused:"Paused",undated:"No date",elapsed:"Date passed",active:"Active"}[status];
  const posting=loanPosting(s,loan);
  let note="";
  if(status==="paused") note="The office has paused this schedule.";
  else if(!loan.due) note="Ask the treasurer for the next date.";
  else if(!posting) note=loan.due>s.through?"After the cutoff. Check for a posted payment in a later statement.":"The date falls before the available history.";
  else note=posting.count?`${money(posting.paid)} paid on this date. The office does not link entries to individual instalments.`:
    "No payment posted for this loan on this date.";
  if(status==="elapsed") note+=" A past date alone does not mean you are in arrears.";
  return `<article class="details loan">
      <div class="between"><h3>${esc(loan.ref)}</h3><span class="tag ${status!=="active"?"amber":""}">${badge}</span></div>
      ${pair("Monthly instalment",money(loan.instalment))}
      ${!grouped&&loan.due&&status!=="paused"?pair("Scheduled date",day(loan.due)):""}
      <p class="muted">${note}</p>
      ${link("ledger","Check posted entries","next",`data-fund="loans" data-loan="${index}"`)}
    </article>`;
}
function loanPage({snapshot:s},asOf) {
  const future=s.gross-s.net;
  const next=schedule(s,asOf);
  const group=scheduleGroup(s,asOf);
  const others=s.loans.map((loan,index)=>({loan,index})).filter(({index})=>!group.some(g=>g.index===index));
  const cards=loans=>loans.map(({loan,index})=>loanCard(s,loan,index,asOf,loans===group)).join("");
  const current=s.through.slice(0,7);
  const posted=loanTotals(s,current);
  return `<div class="columns"><div>
    <section class="hero debt">
      <div class="between">Outstanding at cutoff ${icon("loans")}</div>
      ${amountText(s.net)}
      <small>Includes interest already charged</small>
      <div class="gross">${pair("Future interest",future>=0?money(future):"Unavailable")}
      ${pair("Including future interest",money(s.gross))}</div>
    </section>
    ${next?`${heading("Next deduction")}
      <div class="panel">
      <div class="due between"><span>${day(next.due)}<small>Scheduled · ${next.count} ${next.count===1?"loan":"loans"}</small></span><strong>${money(next.amount)}</strong></div>
      ${cards(group)}</div>`:emptyState(s.loans.length?"No upcoming date in these records.":"No active loans.","check")}
    ${others.length?heading("Other schedules")+`<div class="panel">${cards(others)}</div>`:""}
    </div><div>
    ${heading("Posted in "+month(current))}
    <div class="panel details"><small>${coverage(s,current)}</small>
      ${pair("Paid towards loans",money(posted.paid))}${pair("Interest charged",money(posted.charged))}
      ${link("report","Monthly statement","statement",`data-fund="loans" data-month="${current}"`)}
    </div>
    ${heading("Loan activity",link("ledger","View all","next",'data-fund="loans"'))}
    <div class="panel details"><small>${rangeText(s,"")}</small>${totals(s,"loans","")}</div>
    ${rows(filtered(s,{filter:"loans"}).slice(0,5),"No loan transactions in these records.")}
    <details class="panel details"><summary>What do the figures mean?</summary>
      <p>Repayments reduce debt. Charged interest is already included in what you owe. Future interest is the difference between the two published totals, if available. Ask the treasurer for an early settlement figure.</p>
    </details>
    ${link("report","Loan statement","statement",'data-fund="loans"')}</div></div>`;
}
const coverage=(s,key)=>rangeText(s,key)+(isPartial(s,key)?" · Partial period":"");
function totals(s,fund,key) {
  if(fund==="loans") {
    const {paid,charged}=loanTotals(s,key);
    return pair("Repayments and settlements",money(paid))+pair("Interest charged",money(charged));
  }
  const pool=fund==="benevolent";
  const t=fundTotals(s,fund,key);
  return pair(pool?"Earlier contributions":"Opening balance",money(t.open))+
    pair(pool?"Contributions":"Deposits",money(t.incoming))+
    (!pool||t.interest?pair(pool?"Pool interest":"Interest",money(t.interest)):"")+
    pair(pool?"Paid from the pool":"Withdrawals",money(t.outgoing))+
    pair(pool?"Contributions to date":"Closing balance",money(t.close));
}
function fundPage({snapshot:s,page,range=6,fundMonth=""}) {
  const pool=page==="benevolent";
  const points=trend(s,range,page);
  const selected=points.findIndex(p=>p.key===fundMonth);
  const index=selected<0?points.length-1:selected;
  const p=points[index];
  const changes=fundTotals(s,page,fundMonth);
  const before=compareMonth(s,page,fundMonth);
  const entries=filtered(s,{filter:page,period:fundMonth});
  const text=month(p.key)+(p.partial?" · partial":"")+" · "+money(p.balance);
  return `<div class="columns"><div>
    <section class="panel fund">
      <div class="between"><small>${pool?"Personal contributions":"Closing balance"}</small>
        <div class="ranges" role="group" aria-label="Chart period">${[3,6,12].map(n=>
          `<button aria-label="${n} months" aria-pressed="${range===n}" data-go="range" data-size="${n}">${n}M</button>`).join("")}</div></div>
      <div aria-live="polite">${amountText(p.balance)}
      <div class="stamp">${month(p.key)}${p.partial?" · Partial period":""}</div></div>
      <div class="chart">${chart(points,index)}
        ${points.length>1?`<input name="point" type="range" min="0" max="${points.length-1}" value="${index}"
          aria-label="Inspect closing balances by month" aria-valuetext="${text}">`:""}
      </div>
      <div class="between stepper">
        <button data-go="previous" aria-label="Previous month" ${before||!fundMonth?"":"disabled"}>${icon("back")}</button>
        ${choose("fundMonth","Summary period",periodOptions(s),fundMonth)}
        <button data-go="following" aria-label="Next month" ${!fundMonth||fundMonth===s.through.slice(0,7)?"disabled":""}>${icon("next")}</button>
      </div>
    </section>
    ${pool?'<p class="message">Welfare payouts come from the shared pool. They leave your contributions unchanged.</p>':
      page==="christmas"?'<p class="message">Christmas savings belong to you. Withdrawals reduce this balance.</p>':""}
    <details class="panel details"><summary>Monthly ${pool?"contributions":"balances"}</summary>
      ${points.slice().reverse().map(p=>`<button class="pair" data-go="month" data-month="${p.key}"><span>${month(p.key)}${p.partial?" · Partial":""}</span><strong>${money(p.balance)}</strong></button>`).join("")}</details>
    </div><div>
    ${heading(fundMonth?"What changed?":"Full period")}
    <div class="details panel breakdown"><small>${coverage(s,fundMonth)}</small>${totals(s,page,fundMonth)}
      <div class="comparison">
        ${pair("Net change",signed(changes.change))}
        ${before?pair(month(before.key)+(before.partial?" (partial)":"")+" change",signed(before.change)):
          fundMonth?"<small>The previous month is outside these records.</small>":""}
      </div>
    </div>
    ${heading("Transactions",link("ledger","View all","next",`data-fund="${page}"`))}
    ${rows(entries.slice(0,5),"No entries. The opening figure carries forward.")}
    ${link("report","View statement","statement",`data-fund="${page}"`)}
    </div></div>`;
}
function dateFields(s,start,end,from,to) {
  const field=(name,label,value)=>`<label>${label}<input type="date" min="${s.from}" max="${s.through}" name="${name}" value="${esc(value||"")}" autocomplete="off"></label>`;
  return `<div class="filters">${field(start,"From",from)}${field(end,"To",to)}</div>
    <small>Available from ${day(s.from)} to ${day(s.through)}. Blank dates use these limits.</small>`;
}
function applied(state) {
  const options={filter:labels[state.filter],period:state.period&&month(state.period),kind:state.kind,reference:state.reference,
    query:state.query,from:state.from&&"From "+day(state.from),to:state.to&&"To "+day(state.to),
    min:state.min&&"Min "+state.min,max:state.max&&"Max "+state.max};
  return `<div class="applied">${Object.entries(options).filter(([,v])=>v).map(([k,v])=>
    `<button data-go="remove" data-key="${k}" aria-label="Remove ${esc(v)}">${esc(v)} ${icon("close")}</button>`).join("")}</div>`;
}
export function results(state) {
  const {snapshot:s,limit=12,order="new"}=state;
  const error=filterError(s,state);
  if(error) return applied(state)+noticeBox(error,true);
  const items=filtered(s,state),count=items.length;
  const narrowed=state.query||state.kind||state.reference||state.min||state.max;
  const report=`<div class="reportLink">${link("activityReport","Statement for these dates","statement")}
    <small>Includes all entries for ${esc(labels[state.filter]||"all accounts")} in this period.${narrowed?" Ignores search, type, amount and loan reference.":""}</small></div>`;
  const scoped=state.from||state.to||state.period||state.filter;
  return `${applied(state)}
    <div class="heading"><h2 role="status">${count} ${count===1?"entry":"entries"}</h2>
    ${link("order",order==="old"?"Oldest first":"Newest first","sort")}</div>
    ${count?`<details class="panel details categories"><summary>Totals by entry type</summary>
      ${categoryTotals(items).map(e=>pair(esc(e.label)+" ("+e.count+")",valueOf(e))).join("")}
      <small>Payments reduce debt. Welfare payouts come from the pool.</small></details>`:""}
    ${scoped?report:""}
    ${rows(items.slice(0,limit),"No matches. Try another date or clear the filters.")}
    ${count>limit?`<button class="outline" data-go="more">Show more · ${count-limit} remaining</button>`:""}
    ${scoped?"":report}`;
}
function activity(state) {
  const {snapshot:s,filter="",period="",kind="",query="",reference="",from,to,min,max,advanced}=state;
  const source=s.entries.filter(e=>!filter||e.account===filter);
  const types=[...new Set(source.map(e=>e.type))].sort().map(t=>[t,t]);
  const refs=[...new Set([...s.loans.map(l=>l.ref),...source.map(e=>e.ref).filter(Boolean)])].sort().map(ref=>[ref,ref]);
  const amount=(name,label,value)=>`<label>${label} (KSh)<input name="${name}" value="${esc(value||"")}" maxlength="22" autocomplete="off" inputmode="decimal" placeholder="Any"></label>`;
  return `<div class="search">${icon("search")}<input inputmode="search" name="query" aria-label="Search activity" type="search" maxlength="80" value="${esc(query)}" placeholder="Type, date or loan ref" autocomplete="off" spellcheck="false"></div>
    <div class="filters">
      ${choose("fund","Account",fundOptions,filter)}
      ${choose("period","Month",periodOptions(s),period)}
      ${choose("kind","Transaction type",[["","All types"],...types],kind)}
      ${filter==="loans"&&refs.length?choose("reference","Loan reference",[["","All loans"],...refs],reference):""}
      ${link("clear","Clear filters","close")}
    </div>
    <details class="advanced" ${advanced?"open":""}><summary>Dates and amounts</summary>
      ${dateFields(s,"from","to",from,to)}
      <div class="filters">${amount("min","Minimum",min)}${amount("max","Maximum",max)}</div>
      <small>Use the same amount twice for an exact match. Include withdrawals without a minus sign.</small>
    </details>
    <div id="results">${results(state)}</div>`;
}


function detail({snapshot:s,entryId,issue}) {
  const e=s.entries[entryId];
  if(!e) return emptyState("This transaction has changed. Reopen it in Activity.");
  const fund=["savings","christmas"].includes(e.account);
  const closing=fund?pair("Balance at end of day",money(fundTotals(s,e.account,[e.date,e.date]).close)):"";
  if(issue) return `<section class="panel details">
    <div class="eyebrow">Private preview</div><h2>Ask the treasurer</h2>
    <p class="draft">Please check the ${esc(titleOf(e).toLowerCase())} posted on ${day(e.date)}${e.account==="loans"?" in my loan account":""}.</p>
    <small>This preview stays on your phone. Nothing is copied or sent. Use a trusted office contact and avoid sharing your full statement.</small>
    <button class="outline" data-go="back">Return to entry</button></section>`;
  return `<section class="panel details receipt">
    ${chip(e.account)}<h2>${esc(titleOf(e))}</h2>
    <div class="amount">${valueOf(e)}</div>
    <p>${effect(e)}</p>
    ${pair("Account",labels[e.account])}${pair("Posted",day(e.date))}
    ${e.ref?pair("Reference",esc(e.ref)):""}${closing}
    </section>
    <button class="outline" data-go="issue">${icon("info")} Prepare a query for the treasurer</button>
    ${link("related","View this month’s activity","activity")}`;
}
// Keep the book title and column labels together when a long table continues.
function postingTable(title,caption,columns,body,loan=false) {
  return `<table class="book${loan?" credit":""}" aria-label="${title}">
    <thead><tr><th colspan="${columns.length}"><div class="band"><strong>${title}</strong><span>${caption}</span></div></th></tr>
    <tr>${columns.map(label=>`<th scope="col">${label}</th>`).join("")}</tr></thead>
    <tbody>${body}</tbody></table>`;
}
function loanBook({rows,ref,paid,charged}) {
  const types={"Loan Issued":"Issued","Loan Top-Up":"Top-up","Loan Restructure":"Restructure",
    "Interest Charged":"Interest","Loan Settled":"Settlement","Repayment":"Repayment"};
  const body=rows.map(e=>{
    const column=isPayment(e)?2:e.type==="Interest Charged"?1:0;
    return `<tr><td>${day(e.date)}</td><td>${types[e.type]}</td>${[0,1,2].map(i=>
      `<td>${i===column?valueOf(e,true):""}</td>`).join("")}</tr>`;
  }).join("");
  return '<div class="loanBook">'+postingTable("Loan · "+esc(ref),"KSh",["Date","Entry","Added","Interest","Paid"],body,true)+
    `<div class="bookFoot">${pair("Interest charged",money(charged))}${pair("Paid",money(paid))}</div></div>`;
}
function loanSection(s,dates,loans) {
  const current=dates[1]===s.through;
  return `<section class="loanBooks" tabindex="-1" id="book-loans" aria-label="Loans">
    ${loans.length?loans.map(loanBook).join(""):'<h3 class="band">Loans</h3><p>No loan postings in this period.</p>'}
    ${loans.length>1?`<div class="bookFoot"><strong>All loans</strong>${totals(s,"loans",dates)}</div>`:""}
    ${current?`<div class="bookFoot"><strong>Loan balance on ${day(s.through)}</strong>
      ${pair("With charged interest",money(s.net))}${pair("Including future interest",money(s.gross))}</div>`:
      '<p>The office supplies no historical loan balance.</p>'}
    ${loans.length?"<p>Repayments and settlements reduce debt.</p>":""}
  </section>`;
}
function fundBook({account,totals:t,rows}) {
  const pool=account==="benevolent";
  const heading=labels[account];
  const opening=(pool?"Earlier contributions":"Opening balance")+" · "+money(t.open);
  const body=rows.map(({e,close})=>{
    const entry=pool&&e.type==="Withdrawal"?"Welfare payout":e.type;
    const balance=close===undefined?"":(close<0?"−":"")+number(close);
    return `<tr><td>${day(e.date)}</td><td>${entry}</td><td>${valueOf(e,true)}</td><td>${balance}</td></tr>`;
  }).join("");
  return `<section tabindex="-1" id="book-${account}" aria-label="${heading}">
    ${rows.length?postingTable(heading,opening,["Date","Entry","Amount",pool?"Contributed":"Day close"],body):
      `<div class="band"><strong>${heading}</strong><span>${opening}</span></div><p>No postings in this period.</p>`}
    <div class="bookFoot">
      ${rows.length?pair(pool?"Contributions":"Deposits",money(t.incoming))+
        (t.interest?pair(pool?"Pool interest":"Interest",money(t.interest)):"")+
        pair(pool?"Paid from the pool":"Withdrawals",money(t.outgoing)):""}
      ${pair(pool?"Contributions to date":"Closing balance",money(t.close))}
    </div>
    ${pool?"<p>Welfare payouts come from the shared pool and leave personal contributions unchanged.</p>":""}
  </section>`;
}
function statement({snapshot:s,demo,reportFund:fund="",reportMonth:period="",reportFrom="",reportTo="",reportAdvanced,carried}) {
  const key=period||[reportFrom,reportTo];
  const dates=periodRange(s,key);
  const controls=`<section class="controls">
    <div class="filters">${choose("reportFund","Statement account",fundOptions,fund)}${choose("reportMonth","Statement month",periodOptions(s),period)}</div>
    <details class="advanced" ${reportAdvanced?"open":""}><summary>Custom dates</summary>
      ${dateFields(s,"reportFrom","reportTo",reportFrom,reportTo)}
      <button data-go="resetDates" class="link">Use full period</button>
    </details>
    ${carried?'<p class="muted">All entries for this account and period. Search, type, amount and reference filters are excluded.</p>':""}
    ${dates?`<button class="primary" data-go="print">${icon("download")} Print or save PDF</button>
    <p class="muted">A saved PDF stays on this device after sign-out.</p>`:noticeBox("History unavailable. Choose dates in order within "+rangeText(s,"")+".",true)}</section>`;
  if(!dates) return controls;
  const {count,loans,funds}=statementBooks(s,fund,dates);
  const title=labels[fund]||"All accounts";
  const record=demo?"Demo · Fictional data":"Member statement";
  const credit=!fund||fund==="loans"?loanSection(s,dates,loans):"";
  let layout=credit;
  if(fund && funds.has(fund)) layout=fundBook(funds.get(fund));
  // Keep loans and savings opposite one another on paper. Place the smaller
  // funds under the shorter column, especially for multiple loan references.
  if(!fund) {
    const [savings,christmas,pool]=[...funds.values()].map(fundBook);
    const loanLines=loans.reduce((n,loan)=>n+loan.rows.length+5,0);
    const fundLines=account=>funds.get(account).rows.length+6;
    const groupFunds=loanLines>=fundLines("savings")+fundLines("christmas");
    // Use tighter spacing when it saves a sheet for a typical annual statement.
    const compact=count>=45 && count<=70;
    layout=`<div class="books${compact?" compact":""}"><div>${credit}${groupFunds?"":christmas}</div>
      <div>${savings}${groupFunds?christmas:""}${pool}</div></div>`;
  }
  return controls+`<section id="statement" class="panel details">
    <div class="folio">LoanMaster · ${record} · ${title} · ${rangeText(s,key)}</div>
    <div class="letterhead">
      <div><div class="eyebrow">LoanMaster · ${record}</div><h2>Kabete Welfare Staff Association</h2></div>
      <div><strong>${esc(s.name)} · ${title}</strong><br>${coverage(s,key)}</div>
    </div>
    <div class="bookTitle"><h3>Posted transactions (${count})</h3><span>Amounts in KSh</span></div>
    ${count?"":"<p>No transactions for this selection.</p>"}
    ${fund?"":`<div class="bookLinks">${["loans","savings","christmas","benevolent"].map(account=>
      `<button data-go="book" data-id="${account}" aria-controls="book-${account}">${icon(account)}${labels[account]}</button>`).join("")}</div>`}
    ${layout}
  </section>`;
}
function profile({snapshot:s,demo,session,updated,checked,theme="auto"}) {
  return `<section class="identity">${chip("account")}<div><h2>${esc(s.name)}</h2>
    <small>${demo?"Fictional demo member":esc(session.email)}</small></div></section>
    <div class="panel">
      ${demo?item("switch","Switch demo member","Open the other fictional account","","activity"):""}
      ${item("statement","Member statement")}
      <label class="row">${chip("sun")}<span class="grow">Appearance</span>
      ${choose("theme","Appearance",[["auto","System"],["light","Light"],["dark","Dark"]],theme)}</label>
    </div>
    ${heading("Record dates",link("refresh",demo?"Reload demo":"Refresh","refresh"))}
    <div class="panel details">
      ${pair("Accounts through",day(s.through))}
      ${pair("Office publication",updated?stamp(updated):demo?"Offline sample":"Unavailable")}
      ${pair(demo?"Opened offline":"Last successful check",checked?stamp(checked):"Unavailable")}
      <p class="muted">Entries start on ${day(s.from)}. ${demo?"Reloading reads the same fictional records.":"The office publishes manually. Checking again only retrieves the latest publication."}</p>
    </div>
    <details class="panel details"><summary>Help with your records</summary>
      <p>The cutoff is the last date included in these figures. A scheduled deduction is a plan. A posted entry is a transaction the office has recorded.</p>
      <p>For an incorrect entry, open Activity, select that entry and prepare a private query. Ask the office about missing entries or older statements.</p>
    </details>
    <button class="outline danger" data-go="logout">${icon("exit")} ${demo?"Leave demo":"Sign out"}</button>`;
}
export function dashboard(state) {
  const {snapshot:s,demo,page,hide,notice}=state;
  const asOf=demo?s.through:today();
  const stale=!demo && Date.parse(asOf)-Date.parse(s.through)>31*86400000;
  const fund=["savings","christmas","benevolent"].includes(page);
  const selected=fund?"home":page==="entry"?state.origin||"activity":page;
  const firstName=s.name.trim().split(/\s+/)[0];
  const title=hide?"Details hidden":page==="home"?(firstName.length>15?"My overview":"Hello, "+esc(firstName)):
    page==="entry"?(state.issue?"Entry query":"Transaction"):fund?labels[page]:tabs[page];
  const content=hide?`<div class="empty shield">${chip("lock")}<p>Your records are hidden on this screen. Sign out before handing over your phone.</p>
    <button class="primary" data-go="privacy">Reveal balances</button>
    <button class="outline danger" data-go="logout">${demo?"Leave demo":"Sign out"}</button></div>`:
    page==="home"?home(state,asOf):page==="loans"?loanPage(state,asOf):fund?fundPage(state):
    page==="activity"?activity(state):page==="entry"?detail(state):page==="statement"?statement(state):profile(state);
  const short={home:"Home",loans:"Loans",activity:"Log",statement:"PDF",account:"Me"};
  return `<main class="shell">
    <header>${brand(demo)}<div class="tools">
      ${hide?"":round("refresh",demo?"Reload demo":"Refresh records","refresh")}
      ${privacyButton(hide)}</div></header>
    <section class="page">
      ${sectionTitle(title,!hide&&(fund||page==="entry"||state.nested))}
      ${hide?"":`<div class="asof">${icon("clock")} Records through ${day(s.through)}</div>
      ${stale?noticeBox("These figures are over 31 days old. Refresh or ask the office for an update.",true):""}
      ${noticeBox(notice)}`}
      ${content}
    </section>
    <nav aria-label="Main">${Object.entries(tabs).map(([k,v])=>`<button data-go="${k}" aria-label="${v}" ${selected===k?'aria-current="page"':""}><span>${icon(k)}</span><b>${v}</b><b class="short">${short[k]}</b></button>`).join("")}</nav>
  </main>`;
}
