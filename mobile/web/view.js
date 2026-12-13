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
const labels = {savings:"Savings",loans:"Loans",christmas:"Christmas fund",benevolent:"Benevolent fund"};
const titles = {home:"Overview",loans:"Loans",activity:"Activity",account:"Account"};
const dateFmt = (date,options) => new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",...options}).format(new Date(date));
const day = date => dateFmt(date,{day:"numeric",month:"short",year:"numeric"});
const month = date => dateFmt(date+"-01",{month:"short",year:"numeric"});
const stamp = date => dateFmt(date,{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:false})+" EAT";
const number = n => (Math.abs(n)/100).toLocaleString("en-KE",{minimumFractionDigits:n%100 ? 2:0,maximumFractionDigits:2});
const money = (n,hide=false) => hide ? "••••••" : (n<0?"−":"")+"KSh "+number(n);
const chip = kind => `<span class="chip ${kind}">${icon(kind)}</span>`;
const noRows = `<div class="empty">No transactions for this selection.</div>`;
const brand = `<div class="brand"><img src="./mark.svg" alt="" width="40" height="40"><div>LoanMaster<small>Kabete Welfare</small></div></div>`;
const demoTag = `<span class="tag">Demo</span>`;

export function welcome({demo,mode,email,notice}) {
  const register = mode==="register", reset = mode==="reset";
  const title = demo ? "Your welfare account" : register ? "Create an account" : reset ? "Reset password" : "Welcome back";
  return `<main class="welcome">
    <header>${brand}${demo?demoTag:""}</header>
    ${demo?`<div class="art" aria-hidden="true">
      <svg viewBox="0 0 360 200">
        <circle fill="#ffe6a3" cx="259" cy="66" r="40"/>
        <path fill="#79caba" d="M0 113Q29 115 70 86T164 94T262 91T360 80V200H0Z"/>
        <path fill="#318e90" d="M0 124Q78 94 150 135T296 103L360 92V200H0Z"/>
        <path fill="#176170" d="M0 151Q37 119 113 134T246 132T360 118V200H0Z"/>
        <path fill="#124155" d="M0 169Q87 144 160 164T360 140V200H0Z"/>
        <path fill="none" stroke="#d8fcf3" opacity=".85" stroke-width="2" stroke-linecap="round" d="M51 49h36m-12 9h25m206 10h25m-69 99h40m-18 7h30M29 175h27"/>
        <g transform="translate(68 67) rotate(-9)">
          <rect width="155" height="100" rx="14" fill="#fff"/>
          <rect x="14" y="13" width="28" height="28" rx="8" fill="#d7f6ee"/>
          <path d="M22 27l5 5 8-10" fill="none" stroke="#128479" stroke-width="3" stroke-linecap="round"/>
          <path d="M55 21h63m-63 11h35" stroke="#bbd6d7" stroke-width="6" stroke-linecap="round"/>
          <path d="M15 81l25-15 20 8 21-19 22 9 32-18" fill="none" stroke="#0b827a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="135" cy="46" r="6" fill="#0b827a"/>
        </g>
      </svg></div>`:""}
    <section><h1>${title}</h1>
    ${demo?`<p>View your savings, follow loan repayments and check your latest statement.</p>
      <button class="primary" data-go="demo">Explore demo account ${icon("forward")}</button>
      <p class="helper">${icon("lock")} Fictional member data only. No sign-in required.</p>`:
      `<p>${register?"Use the email on your Kabete Welfare membership record. The treasurer will confirm your identity before approving access.":reset?"We’ll send a reset link to your registered email.":"Sign in with the email registered with Kabete Welfare."}</p>
      <form id="access">
      <label>Email address<input name="email" type="email" autocomplete="email" value="${esc(email)}" required maxlength="254"></label>
      ${reset?"":`<label>Password<input name="password" type="password" autocomplete="${register?"new":"current"}-password" required ${register?'minlength="10" placeholder="At least 10 characters"':""}></label>`}
      ${notice?`<p class="message" role="status">${esc(notice)}</p>`:""}
      <button type="submit" class="primary">${register?"Register":reset?"Email reset link":"Sign in"} ${icon("forward")}</button>
      ${mode==="login"?`<button type="submit" class="link" name="resend" value="yes">Resend verification</button>`:""}
      </form>
      <div class="split">${mode==="login"?`<button data-go="register" class="link">Create account</button><button class="link" data-go="reset">Forgot password?</button>`:`<button class="link" data-go="login">Back to sign in</button>`}</div>`}
    </section><footer>Kabete Welfare Staff Association</footer></main>`;
}

export function waiting(status,email) {
  return `<main class="welcome"><header>${brand}</header><section>
    <h1>${status==="pending"?"Awaiting approval":"Access paused"}</h1>
    <p>${esc(email)}</p><p>${status==="pending"?"Your email is verified. The treasurer will check your identity and link your membership.":"Please speak to the treasurer to restore access."}</p>
    <button class="primary" data-go="refresh">${icon("refresh")} Check access</button>
    <button class="link" data-go="logout">Sign out</button></section></main>`;
}

// Reconstruct closing savings for six months, working backwards from the
// official balance. A month with no transactions carries its balance forward.
export function series(s) {
  const [year,m] = s.through.split("-").map(Number);
  let balance = s.savings;
  const points = [];
  for (let index=0;index<6;index++) {
    const key = new Date(Date.UTC(year,m-1-index,1)).toISOString().slice(0,7);
    points.unshift({label:month(key).split(" ")[0],balance});
    for (const e of s.entries) if (e.account==="savings" && e.date.startsWith(key)) balance-=e.amount;
  }
  return points;
}

function chart(s) {
  const seriesData = series(s);
  const values = seriesData.map(p=>p.balance);
  const lo=Math.min(...values), hi=Math.max(...values);
  const points = values.map((value,i)=>[5+58*i,hi===lo?34:58-48*(value-lo)/(hi-lo)]);
  const d = points.map(([x,y],i)=>i?`L${x},${y}`:`M${x},${y}`).join(" ");
  const last = points[5];
  const label = seriesData.map(p=>p.label+" "+money(p.balance)).join(", ");
  return `<div role="img" aria-label="${esc(label)}"><svg class="chart" aria-hidden="true" viewBox="0 0 300 74" preserveAspectRatio="none">
    <defs><linearGradient x1="0" x2="0" y1="0" y2="1" id="wash"><stop stop-color="#72f3d3" stop-opacity=".31"/><stop offset="1" stop-color="#72f3d3" stop-opacity="0"/></linearGradient></defs>
    <path d="M5 10H295M5 34H295M5 58H295" stroke="#fff" stroke-opacity=".16" stroke-dasharray="3 4"/>
    <path d="${d} L295 74 H5 Z" fill="url(#wash)"/><path d="${d}" fill="none" stroke="#80ecd5" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="295" cy="${last[1]}" r="8" fill="#89f1dc" opacity=".25"/>
    <circle cx="295" cy="${last[1]}" r="4" fill="#a4fbe8" stroke="#143d57" stroke-width="1.5"/>
    </svg><div class="axis">${seriesData.map(p=>`<span>${p.label}</span>`).join("")}</div></div>`;
}

function entryTitle(e) {
  if (e.account==="loans") return esc(e.type==="Repayment"?"Loan repayment":e.type);
  if (e.account==="benevolent") return e.type==="Withdrawal"?"Welfare payout":e.type==="Interest"?"Benevolent interest":"Benevolent contribution";
  return (e.account==="savings"?"Savings":"Christmas")+" "+esc(e.type.toLowerCase());
}
function rows(entries,hide) {
  return `<div class="panel list">${entries.map(e=>`<div class="row">${chip(e.account)}
    <div class="grow">${entryTitle(e)}<small>${day(e.date)}${e.ref?" · "+esc(e.ref):""}</small></div>
    <strong>${money(e.amount,hide)}</strong>
  </div>`).join("") || noRows}</div>`;
}
function link(name,sub,value,go,kind=go) {
  return `<button class="row" data-go="${go}">${chip(kind)}<div class="grow">${name}${sub?`<small>${sub}</small>`:""}</div><strong>${value}</strong>${icon("next")}</button>`;
}
function header(title,go="home") {
  return `<div class="heading"><button class="round" aria-label="Back" data-go="${go}">${icon("back")}</button><h1>${title}</h1></div>`;
}
const printButton = `<button class="primary" data-go="print">${icon("download")} Print or save PDF</button>`;

function statement(s,demo) {
  return `<section id="statement">
    <h2>Kabete Welfare Staff Association</h2>
    <p>${demo?"DEMO · FICTIONAL DATA · ":""}Member statement</p>
    <h3>${esc(s.name)}</h3>
    <p>${day(s.from)} – ${day(s.through)}</p>
    ${[["Savings",s.savings],["Christmas savings",s.christmas],["Benevolent contributions to date",s.benevolent],
       ["Loan balance including charged interest",s.net],["Loan balance including future interest",s.gross]].map(([title,amount])=>`<div class="row">${title}<strong>${money(amount)}</strong></div>`).join("")}
    <h3>Posted transactions</h3>
    <table><thead><tr><th>Date</th><th>Entry</th><th>KSh</th></tr></thead><tbody>
    ${s.entries.map(e=>`<tr><td>${day(e.date)}</td><td>${entryTitle(e)} ${esc(e.ref||"")}</td><td>${e.amount<0?"−":""}${number(e.amount)}</td></tr>`).join("")}
    </tbody></table>
    <p>Loan repayments reduce the debt. Pooled welfare payouts do not reduce personal contributions.</p>
    </section>`;
}

export function dashboard(state) {
  const {snapshot:s,demo,page,hide,filter,period,updated} = state;
  const initial = esc(s.name.trim().split(/\s+/).slice(0,2).map(p=>p[0]).join("").toUpperCase());
  const first = esc(s.name.trim().split(/\s+/)[0]);
  const show = n=>money(n,hide);
  const after = new Date(s.through+"T23:59:59+03:00").getTime();
  const stale = Date.now()-after > 31*86400000;
  const when = `<div class="asof ${stale&&!demo?"late":""}">${icon("clock")} Records through ${day(s.through)}${stale&&!demo?" · Older than 31 days":""}</div>`;
  const action = `<button class="outline" data-go="statement">${icon("statement")} View statement ${icon("next")}</button>`;
  let content;
  if(page==="home") {
    const change=s.entries.filter(e=>e.account==="savings" && e.date.startsWith(s.through.slice(0,7))).reduce((sum,e)=>sum+e.amount,0);
    content = `<div class="intro"><h1>Hello, ${first}</h1>${when}</div>
      <button class="hero" data-go="savings"><div class="split"><span>Savings balance</span>${icon("next")}</div>
        <div class="amount">${hide?"••••••":`<span>KSh</span> ${s.savings<0?"−":""}${number(s.savings)}`}</div>
        ${hide?'<div class="conceal">Balances hidden</div>':`<div class="delta">${change>0?"+":""}${money(change)} in ${month(s.through.slice(0,7)).split(" ")[0]}</div>${chart(s)}`}
      </button>
      <div class="section"><h2>My accounts</h2><button data-go="statement" class="link">${icon("statement")} Statement</button></div>
      <div class="panel">${link("Loan balance","With charged interest",show(s.net),"loans")}
      ${link("Christmas fund","",show(s.christmas),"christmas")}
      ${link("Benevolent fund","Total contributions",show(s.benevolent),"benevolent")}</div>
      <div class="section"><h2>Recent activity</h2><button class="link" data-go="activity">View all ${icon("next")}</button></div>${rows(s.entries.slice(0,3),hide)}`;
  } else if(page==="loans") {
    content = `<h1>Loans</h1>${when}
      <div class="hero"><span>Outstanding with charged interest</span><div class="amount">${show(s.net)}</div>
      <div class="split gross">Including future interest <b>${show(s.gross)}</b></div></div>
      <h2>Active loans</h2>
      ${s.loans.map(l=>`<div class="panel loan"><div class="split"><b>${esc(l.ref)}</b><span class="tag">${l.paused?"Paused":"Active"}</span></div>
      <div class="split">Monthly instalment<strong>${show(l.instalment)}</strong></div>
      <div class="split">Next deduction<strong>${l.paused?"Paused":l.due?day(l.due):"Unscheduled"}</strong></div></div>`).join("")||'<p>No active loans.</p>'}
      <h2>Loan activity</h2>${rows(s.entries.filter(e=>e.account==="loans"),hide)}${action}`;
  } else if (["savings","christmas","benevolent"].includes(page)) {
    const pool = page==="benevolent";
    content = `${header(labels[page])}${when}<div class="hero">${pool?"Total contributions":"Account balance"}
      <div class="amount">${show(s[page])}</div>${page==="savings"&&!hide?chart(s):""}</div>
      ${pool?"<p>Welfare payouts come from the shared fund. Your contributions are shown separately from those payouts.</p>":""}
      <h2>Transactions</h2><p class="muted">${day(s.from)} – ${day(s.through)}</p>
      ${rows(s.entries.filter(e=>e.account===page),hide)}${action}`;
  } else if (page==="activity") {
    const entries = s.entries.filter(e=>(!filter || e.account===filter) && (!period || e.date.startsWith(period)));
    content = `<h1>Activity</h1>${when}
      <div class="filters"><select name="fund" aria-label="Account"><option value="">All accounts</option>
      ${Object.entries(labels).map(([key,label])=>`<option value="${key}" ${key===filter?"selected":""}>${label}</option>`).join("")}</select>
      <select name="period" aria-label="Month"><option value="">All months</option>
      ${[...new Set(s.entries.map(e=>e.date.slice(0,7)))].map(k=>`<option value="${k}" ${k===period?"selected":""}>${month(k)}</option>`).join("")}</select></div>
      <div class="section"><h2>${entries.length} ${entries.length===1?"entry":"entries"}</h2><button class="link" data-go="clear">Clear filters</button></div>
      ${rows(entries,hide)}${action}`;
  } else if (page==="statement") {
    content = `${header("Statement",state.previous)}${hide?'<p>Reveal balances to view or print your statement.</p>':`${printButton}<p class="muted">Save only on a private device. A PDF remains after sign-out.</p>${statement(s,demo)}`}`;
  } else {
    content = `<h1>Account</h1><div class="panel profile"><h2>${esc(s.name)}</h2><p>${demo?"Fictional member":esc(state.session.email)}</p>${when}
      <p>${demo?"Sample journal · no live connection":"Published "+stamp(updated)}</p></div>
      <div class="panel">${link("Member statement","","","statement","statement")}${link(demo?"Reload demo":"Refresh records","","","refresh","refresh")}</div>
      <p class="muted">The treasurer publishes updates from LoanMaster. Report any missing or incorrect entries to the Kabete Welfare office.</p>
      <button class="outline danger" data-go="logout">${icon("exit")} ${demo?"Leave demo":"Sign out"}</button>`;
  }
  const selected = titles[page]?page:"home";
  return `<main><header>${brand}${demo?demoTag:""}<div class="tools">
    <button class="round" aria-label="${hide?"Show":"Hide"} balances" data-go="privacy">${icon(hide?"hide":"show")}</button>
    <button class="avatar" aria-label="Open account" data-go="account">${initial}</button></div></header>
    <section class="page">${content}</section>
    <nav aria-label="Main">${Object.entries(titles).map(([k,v])=>`<button data-go="${k}" ${selected===k?'aria-current="page"':""}>${icon(k)}${v}</button>`).join("")}</nav></main>`;
}
