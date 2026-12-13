import { labels, day, month, stamp, today, number, money, months, periodRange, isPayment, titleOf, effect, fundTotals, series, loanTotals, schedule, filtered } from "./model.js";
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
const brand=`<div class="brand"><img src="./mark.svg" alt="" width="40" height="40"><div>LoanMaster<small>Kabete Welfare</small></div></div>`;
const demoTag='<span class="tag">Demo</span>';
const chip=kind=>`<span class="chip ${kind}">${icon(kind)}</span>`;
const round=(go,label,glyph)=>`<button type="button" class="round" title="${label}" aria-label="${label}" data-go="${go}">${icon(glyph)}</button>`;
const link=(go,label,glyph="next",attrs="")=>`<button type="button" class="link" data-go="${go}" ${attrs}>${label} ${icon(glyph)}</button>`;
const heading=(title,action="")=>`<div class="heading"><h2>${title}</h2>${action}</div>`;
const pair=(label,val)=>`<div class="pair"><span>${label}</span><strong>${val}</strong></div>`;
const rangeText=(s,key)=>periodRange(s,key).map(day).join(" – ");
const sectionTitle=(title,back=false)=>`<div class="title">${back?round("back","Back","back"):""}<h1 tabindex="-1">${title}</h1></div>`;
const choose=(name,label,values,selected)=>`<select name="${name}" aria-label="${label}">${values.map(([key,text])=>
  `<option value="${esc(key)}"${key===selected?" selected":""}>${esc(text)}</option>`).join("")}</select>`;
const periodOptions=s=>[["","All months"],...months(s).map(key=>[key,month(key)])];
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

function passwordInput(confirm,register) {
  const field=confirm?"confirm":"password";
  return `<label>${confirm?"Confirm password":"Password"}<span class="password">
    <input name="${field}" type="password" autocomplete="${register?"new":"current"}-password" required ${register?'minlength="10"':""}>
    <button type="button" class="round" data-go="showpass" data-field="${field}" aria-label="Show ${confirm?"confirmation":"password"}">${icon("show")}</button>
    </span></label>`;
}
export function welcome({demo,mode,email="",notice,error}) {
  const register=mode==="register",reset=mode==="reset";
  return `<main class="welcome">
    <header>${brand}${demo?demoTag:""}</header>
    <div class="welcomeBody">${demo?art:""}
    <section>${demo?`<div class="eyebrow">Member portal</div><h1 tabindex="-1">Your welfare account</h1>
      <p>Check your savings, see your next loan deduction and download a statement.</p>
      <button class="primary" data-go="demo">Explore demo account ${icon("forward")}</button>
      <small class="helper">${icon("lock")} Fictional records · Works offline</small>`:
      `<h1 tabindex="-1">${register?"Create an account":reset?"Reset password":"Welcome back"}</h1>
      <p>${register?"Use your Kabete Welfare email. After you verify it, sign in so the treasurer can approve access.":reset?"We’ll send a reset link to your registered email.":"Sign in with the email registered with Kabete Welfare."}</p>
      <form id="access">
        <label>Email address<input name="email" type="email" autocomplete="email" autocapitalize="none" spellcheck="false" value="${esc(email)}" required maxlength="254"></label>
        ${reset?"":passwordInput(false,register)}
        ${register?`<small>Use at least 10 characters.</small>${passwordInput(true,true)}`:""}
        ${notice?`<p class="message ${error?"warn":""}" role="${error?"alert":"status"}">${esc(notice)}</p>`:""}
        <button type="submit" class="primary">${register?"Register":reset?"Email reset link":"Sign in"} ${icon("forward")}</button>
        ${mode==="login"?`<button class="link" type="submit" name="resend" value="yes">Resend verification</button>`:""}
      </form>
      <div class="actions">${mode==="login"?link("register","Create account")+link("reset","Forgot password?"):link("login","Back to sign in","back")}</div>`}
    </section></div><footer>Kabete Welfare Staff Association</footer></main>`;
}
export function waiting(status,email,hidden,notice) {
  return `<main class="welcome"><header>${brand}${round("privacy",hidden?"Reveal details":"Hide details",hidden?"hide":"show")}</header>
    <section><h1 tabindex="-1">${status==="pending"?"Awaiting approval":"Access paused"}</h1>
    <p>${hidden?"Details hidden":esc(email)}</p><p>${status==="pending"?"Your email is verified. The treasurer will check your identity and link your membership.":"Please speak to the treasurer to restore access."}</p>
    ${notice?`<p class="message" role="status">${esc(notice)}</p>`:""}
    <button class="primary" data-go="refresh">${icon("refresh")} Check access</button>
    <button class="link" data-go="logout">Sign out</button></section></main>`;
}

function chart(points) {
  const values=points.map(p=>p.balance);
  const lo=Math.min(...values),hi=Math.max(...values);
  const xy=values.map((n,i)=>[values.length===1?150:9+282*i/(values.length-1),hi===lo?32:54-44*((n-lo)/(hi-lo))]);
  const d=xy.map(([x,y],i)=>(i?"L":"M")+x+","+y).join(" ");
  const [lastX,lastY]=xy[xy.length-1];
  const label=points.map(p=>month(p.key)+" "+money(p.balance)).join(", ");
  return `<div role="img" aria-label="Monthly balances. ${esc(label)}"><svg class="chart" aria-hidden="true" viewBox="0 0 300 65" preserveAspectRatio="none">
    <defs><linearGradient x1="0" x2="0" y1="0" y2="1" id="wash"><stop stop-color="#67f5cf" stop-opacity=".36"/><stop offset="1" stop-color="#67f5cf" stop-opacity="0"/></linearGradient></defs>
    <path d="M9 10H291M9 32H291M9 54H291" stroke="#fff" stroke-opacity=".17" stroke-dasharray="3 4"/>
    <path d="${d} L${lastX} 65 H${xy[0][0]} Z" fill="url(#wash)"/><path d="${d}" fill="none" stroke="#79f5d7" stroke-width="2.7" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${lastX}" cy="${lastY}" r="8" fill="#89f1dc" opacity=".25"/>
    ${xy.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${i===xy.length-1?4.2:2.8}" fill="#a4fbe8" stroke="#13515d" stroke-width="1.3"/>`).join("")}
    </svg><div class="axis">${points.filter((p,i)=>points.length<=6||i===0||i===points.length-1||i%3===0).map(p=>`<span>${p.label}</span>`).join("")}</div></div>`;
}
function hero(label,amount,hide,extra="",go="") {
  const tag=go?"button":"div";
  return `<${tag} class="hero" ${go?`data-go="${go}"`:""}>
    <div class="between">${label} ${go?icon("next"):""}</div>
    <div class="amount ${Math.abs(amount)>=1e10&&!hide?"long":""}">${hide?"••••••":`<span>KSh</span> ${amount<0?"−":""}${number(amount)}`}</div>
    ${extra}</${tag}>`;
}
function valueOf(e,hide,print=false) {
  if(hide) return "••••••";
  const fund=["savings","christmas"].includes(e.account);
  const received=(fund&&e.amount>0)||isPayment(e)||(e.account==="benevolent" && e.type==="Withdrawal");
  const sign=fund&&e.amount>0?"+":e.amount<0&&e.account!=="benevolent"?"−":"";
  return `<span class="${received?"positive":sign==="−"?"negative":""}">${sign}${print?"":"KSh "}${number(e.amount)}</span>`;
}
function rows(items,hide,empty="No transactions in this period.") {
  return items.length?`<div class="panel list">${items.map(({e,id})=>`<button class="row entry" data-go="entry" data-id="${id}">
    ${chip(e.account)}<span class="grow">${esc(titleOf(e))}<small>${day(e.date)}${e.ref&&!hide?" · "+esc(e.ref):""}</small></span>
    <strong>${valueOf(e,hide)}</strong>${icon("next")}</button>`).join("")}</div>`:
    `<div class="empty">${icon("activity")}<p>${empty}</p></div>`;
}
function item(go,name,sub="",value="",glyph=go,attrs="") {
  return `<button class="row" data-go="${go}" ${attrs}>${chip(glyph)}<span class="grow">${name}${sub?`<small>${sub}</small>`:""}</span>
    ${value?`<strong>${value}</strong>`:""}${icon("next")}</button>`;
}
function nextRow(s,hide,asOf) {
  const next=schedule(s,asOf);
  if(!next) return "";
  return `<button class="due row" data-go="loans">${chip("calendar")}
    <span class="grow">Next deduction<small>${day(next.due)}${next.count>1?` · ${next.count} loans`:""}</small></span>
    <strong>${money(next.amount,hide)}</strong>${icon("next")}</button>`;
}
function home({snapshot:s,hide},asOf) {
  const key=s.through.slice(0,7);
  const {change}=fundTotals(s,"savings",key);
  const delta=hide?'<div class="delta">Balances hidden</div>':`<div class="delta"><b>${change?icon(change>0?"up":"arrowdown"):""}${change===0?"No change":money(Math.abs(change))}</b> ${change===0?"":change>0?"added":"net decrease"} in ${month(key).split(" ")[0]}</div>${chart(series(s))}`;
  return `<div class="columns"><div>
    ${hero("Savings balance",s.savings,hide,delta,"savings")}
    ${nextRow(s,hide,asOf)}
    ${heading("My accounts")}
    <div class="panel">
      ${item("loans","Loan balance",s.loans.length?"With charged interest":"No active loans",money(s.net,hide))}
      ${item("christmas","Christmas fund","",money(s.christmas,hide))}
      ${item("benevolent","Benevolent fund","Total contributions",money(s.benevolent,hide))}
    </div></div><div>
    ${heading("Recent activity",link("activity","View all","next",'data-reset="yes"'))}
    ${rows(filtered(s,{}).slice(0,4),hide)}
    </div></div>`;
}
function loanPage({snapshot:s,hide},asOf) {
  const {paid,charged}=loanTotals(s);
  const show=n=>money(n,hide);
  const future=s.gross-s.net;
  const open=s.loans.map((loan,i)=>{
    const past=loan.due && loan.due<asOf;
    const status=loan.paused?"Paused":!loan.due?"Unscheduled":past?"Check date":"Active";
    const due=loan.paused?"On hold":loan.due?day(loan.due):"No date set";
    return `<article class="panel details">
      <div class="between"><h3>${hide?"Loan "+(i+1):esc(loan.ref)}</h3><span class="tag ${status!=="Active"?"amber":""}">${status}</span></div>
      ${pair("Monthly instalment",show(loan.instalment))}
      ${pair(past&&!loan.paused?"Last scheduled date":"Next deduction",due)}
      ${past&&!loan.paused?'<p class="muted">This date has passed. Check with the office for an updated schedule.</p>':""}
      ${hide?"":link("ledger","View this loan’s activity","next",`data-fund="loans" data-loan="${i}"`)}
    </article>`;
  }).join("");
  return `<div class="columns"><div>
    ${hero("Outstanding with charged interest",s.net,hide,`<div class="gross">${future>=0?pair("Future interest",show(future)):""}${pair("Including future interest",show(s.gross))}</div>`)}
    ${heading("Active loans")}
    ${open||'<div class="empty">'+icon("check")+'<p>No active loans.</p></div>'}
    </div><div>
    ${heading("Loan activity",link("ledger","View all","next",'data-fund="loans"'))}
    <div class="panel details"><small>${rangeText(s)}</small>
    ${pair("Repayments and settlements",show(paid))}${pair("Interest charged",show(charged))}</div>
    ${rows(filtered(s,{filter:"loans"}).slice(0,5),hide,"No loan transactions in these records.")}
    ${link("report","Loan statement","statement",'data-fund="loans"')}</div></div>`;
}
function totals(s,fund,key,hide) {
  const show=n=>money(n,hide);
  if(fund==="loans") {
    const {paid,charged}=loanTotals(s,key);
    return pair("Repayments and settlements",show(paid))+pair("Interest charged",show(charged));
  }
  const pool=fund==="benevolent";
  const t=fundTotals(s,fund,key);
  return pair(pool?"Contributions brought forward":"Opening balance",show(t.open))+
    pair(pool?"Contributions":"Deposits",show(t.incoming))+
    (t.interest?pair(pool?"Pool interest":"Interest",show(t.interest)):"")+
    pair(pool?"Welfare payouts":"Withdrawals",show(t.outgoing))+
    pair(pool?"Contributions to date":"Closing balance",show(t.close));
}
function fundPage({snapshot:s,page,hide,range=6,fundMonth=""}) {
  const pool=page==="benevolent";
  const points=series(s,range,page);
  const options=`<div class="ranges" role="group" aria-label="Chart period">${[3,6,12].map(n=>
    `<button aria-label="${n} months" aria-pressed="${range===n}" data-go="range" data-size="${n}">${n}M</button>`).join("")}</div>`;
  const graph=hide?"":options+chart(points);
  const entries=filtered(s,{filter:page,period:fundMonth});
  return `<div class="columns"><div>
    ${hero(pool?"Total contributions":"Current balance",s[page],hide,graph)}
    ${pool?'<p class="message">Payouts come from the shared pool. They leave your contribution total unchanged.</p>':""}
    ${hide?"":`<details class="panel details"><summary>Monthly ${pool?"contributions to date":"balances"}</summary>
      ${points.slice().reverse().map(p=>pair(month(p.key),money(p.balance))).join("")}</details>`}
    </div><div>
    ${heading("Summary",choose("fundMonth","Summary period",periodOptions(s),fundMonth))}
    <div class="details panel"><small>${rangeText(s,fundMonth)}</small>${totals(s,page,fundMonth,hide)}</div>
    ${heading("Transactions",link("ledger","View all","next",`data-fund="${page}"`))}
    ${rows(entries.slice(0,5),hide)}
    ${link("report","View statement","statement",`data-fund="${page}"`)}
    </div></div>`;
}

export function results(state) {
  const {snapshot:s,hide,limit=12,order="new"}=state;
  const items=filtered(s,state),count=items.length;
  return `<div class="heading"><h2 role="status">${count} ${count===1?"entry":"entries"}</h2>
    ${link("order",order==="old"?"Oldest first":"Newest first","sort")}</div>
    ${rows(items.slice(0,limit),hide,"No matches. Try a different date or clear the filters.")}
    ${count>limit?`<button class="outline" data-go="more">Show more · ${count-limit} remaining</button>`:""}`;
}
function activity(state) {
  const {snapshot:s,filter="",period="",kind="",query="",reference="",hide}=state;
  const source=s.entries.filter(e=>!filter||e.account===filter);
  const types=[...new Set(source.map(e=>e.type))].sort().map(t=>[t,t]);
  const refs=[...new Set([...s.loans.map(l=>l.ref),...source.map(e=>e.ref).filter(Boolean)])].sort().map(ref=>[ref,ref]);
  return `<div class="search">${icon("search")}<input name="query" aria-label="Search activity" type="search" maxlength="80" value="${esc(query)}" placeholder="${hide?"Search by type or date":"Search by type, date or loan reference"}" autocomplete="off" spellcheck="false"></div>
    <div class="filters">
      ${choose("fund","Account",fundOptions,filter)}
      ${choose("period","Month",periodOptions(s),period)}
      ${choose("kind","Transaction type",[["","All types"],...types],kind)}
      ${filter==="loans"&&!hide&&refs.length?choose("reference","Loan reference",[["","All loans"],...refs],reference):link("clear","Clear filters","close")}
    </div>
    ${filter==="loans"&&!hide&&refs.length?link("clear","Clear filters","close"):""}
    <div id="results">${results(state)}</div>`;
}
function detail({snapshot:s,entryId,hide}) {
  const e=s.entries[entryId];
  if(!e) return '<p>This transaction has changed. Reopen it in Activity.</p>';
  const fund=["savings","christmas"].includes(e.account);
  let closing="";
  if(fund&&!hide) {
    let amount=s[e.account];
    for(const row of s.entries) if(row.account===e.account && row.date>e.date) amount-=row.amount;
    closing=pair("Balance at end of day",money(amount));
  }
  return `<section class="panel details receipt">
    ${chip(e.account)}<h2>${esc(titleOf(e))}</h2>
    <div class="amount">${valueOf(e,hide)}</div>
    <p>${effect(e)}</p>
    ${pair("Account",labels[e.account])}${pair("Posted",day(e.date))}
    ${e.ref&&!hide?pair("Reference",esc(e.ref)):""}${closing}
    </section>
    <p class="muted">If something looks wrong, tell the Kabete Welfare office which entry and date you want them to check.</p>
    ${link("related","View this month’s activity","activity")}`;
}
function statement({snapshot:s,demo,hide,reportFund:fund="",reportMonth:key=""}) {
  if(hide) return `<div class="empty">${icon("lock")}<p>Reveal balances to view or print your statement.</p>${link("privacy","Reveal balances","show")}</div>`;
  const items=filtered(s,{filter:fund,period:key,order:"old"});
  const funds=fund?[fund]:Object.keys(labels);
  const summary=funds.map(f=>`<div class="subtotal"><h3>${labels[f]}</h3>${totals(s,f,key,false)}</div>`).join("");
  return `<section class="controls">
    <div class="filters">${choose("reportFund","Statement account",fundOptions,fund)}${choose("reportMonth","Statement month",periodOptions(s),key)}</div>
    <button class="primary" data-go="print">${icon("download")} Print or save PDF</button>
    <p class="muted">Save only on a private device. A PDF remains after sign-out.</p></section>
    <section id="statement" class="panel details">
    <div class="eyebrow">${demo?"Demo · Fictional data":"Member statement"}</div>
    <h2>Kabete Welfare Staff Association</h2>
    <p>${esc(s.name)}<br>${labels[fund]||"All accounts"} · ${rangeText(s,key)}</p>
    ${summary}
    ${funds.includes("loans")&&(!key||s.through.startsWith(key))?`<div class="subtotal"><h3>Loan balance on ${day(s.through)}</h3>
     ${pair("With charged interest",money(s.net))}${pair("Including future interest",money(s.gross))}</div>`:""}
    <h3>Posted transactions (${items.length})</h3>
    ${items.length?`<table><thead><tr><th scope="col">Date</th><th scope="col">Entry</th><th scope="col">KSh</th></tr></thead><tbody>
      ${items.map(({e})=>`<tr><td>${day(e.date)}</td><td>${esc(titleOf(e))}${e.ref?" · "+esc(e.ref):""}</td><td>${valueOf(e,false,true)}</td></tr>`).join("")}
    </tbody></table>`:'<p>No transactions for this selection.</p>'}
    ${funds.includes("loans")?"<p>Repayments and settlements reduce debt. Loan amounts show the value posted.</p>":""}
    ${funds.includes("benevolent")?"<p>Payouts come from the shared pool and leave personal contributions unchanged.</p>":""}
    </section>`;
}
function profile({snapshot:s,hide,demo,session,updated,theme="auto"}) {
  return `<div class="panel details profile">
    ${chip("account")}<h2>${hide?"Member":esc(s.name)}</h2>
    <p>${demo?"Fictional account":hide?"Details hidden":esc(session.email)}</p>
    <small>${demo?"Offline demo":"Published "+stamp(updated)}</small>
    <small>Records from ${rangeText(s)}</small>
    </div>
    <div class="panel">
      ${item("statement","Member statement")}
      ${item("refresh",demo?"Reload demo":"Refresh records")}
      ${item("privacy",hide?"Reveal balances":"Hide personal details","","",hide?"hide":"show")}
      <label class="row">${chip("sun")}<span class="grow">Appearance</span>
      ${choose("theme","Appearance",[["auto","System"],["light","Light"],["dark","Dark"]],theme)}</label>
      ${demo?item("switch","Switch demo member","Try the other fictional account","","activity"):""}
    </div>
    <p class="muted">The treasurer publishes updates from LoanMaster. Report missing or incorrect entries to the Kabete Welfare office.</p>
    <button class="outline danger" data-go="logout">${icon("exit")} ${demo?"Leave demo":"Sign out"}</button>`;
}
export function dashboard(state) {
  const {snapshot:s,demo,page,hide,notice}=state;
  const asOf=demo?s.through:today();
  const stale=!demo && Date.parse(asOf)-Date.parse(s.through)>31*86400000;
  const fund=["savings","christmas","benevolent"].includes(page);
  const selected=fund?"home":page==="entry"?state.origin||"activity":page;
  const title=page==="home"?(hide?"Overview":"Hello, "+esc(s.name.trim().split(/\s+/)[0])):
    page==="entry"?"Transaction":fund?labels[page]:tabs[page];
  const content=page==="home"?home(state,asOf):page==="loans"?loanPage(state,asOf):fund?fundPage(state):
    page==="activity"?activity(state):page==="entry"?detail(state):page==="statement"?statement(state):profile(state);
  return `<main class="shell">
    <header>${brand}${demo?demoTag:""}<div class="tools">
      ${round("refresh",demo?"Reload demo":"Refresh records","refresh")}
      ${round("privacy",hide?"Reveal balances":"Hide personal details",hide?"hide":"show")}</div></header>
    <section class="page">
      ${sectionTitle(title,fund||page==="entry"||state.nested)}
      <div class="asof">${icon("clock")} Records through ${day(s.through)}</div>
      ${stale?`<p role="status" class="message warn">These records are over 31 days old. Refresh or ask the office for an update.</p>`:""}
      ${notice?`<p role="status" class="message">${esc(notice)}</p>`:""}
      ${content}
    </section>
    <nav aria-label="Main">${Object.entries(tabs).map(([k,v])=>`<button data-go="${k}" ${selected===k?'aria-current="page"':""}><span>${icon(k)}</span>${v}</button>`).join("")}</nav>
  </main>`;
}
