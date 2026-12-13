import { checkSnapshot, firebase } from "./client.js";
import { months, periodRange, series, filterError } from "./model.js";
import { welcome, waiting, dashboard, results, icon } from "./view.js";

const app=document.querySelector("#app");
const android=location.hostname==="appassets.androidplatform.net";
const defaults=()=>({filter:"",period:"",query:"",kind:"",reference:"",order:"new",limit:12,from:"",to:"",min:"",max:"",advanced:false});
const blank=()=>({mode:"login",email:"",notice:"",page:"home",...defaults(),range:6,fundMonth:"",
  reportMonth:"",reportFund:"",reportFrom:"",reportTo:"",reportAdvanced:false,carried:false,issue:false,hide:false,status:null,snapshot:null,session:null,member:0,theme:"auto"});
let state=blank(),api,readDemo,busy=false,epoch=0,lastUse=0,started=0,background=0;
const live=()=>!state.demo && state.session;
const trail=[];
const tabsList=["home","loans","activity","statement","account"];
const funds=["savings","christmas","benevolent"];
if(window.history) window.history.scrollRestoration="manual";
const currentFocus=()=>{
  const el=document.activeElement;
  return el && app.contains(el)?[el.name,el.dataset.go,el.dataset.id,el.dataset.size]:null;
};
function render(top=true) {
  const y=window.scrollY;
  const expanded=!top&&app.querySelector("details.categories")?.open;
  const focus=top?null:currentFocus();
  document.documentElement.dataset.theme=state.theme;
  app.innerHTML=state.snapshot?dashboard(state):state.session?
    waiting(state.status,state.session.email,state.hide,state.notice):welcome(state);
  if(expanded && app.querySelector("details.categories")) app.querySelector("details.categories").open=true;
  if(top) {
    window.scrollTo(0,0);
    app.querySelector("h1")?.focus({preventScroll:true});
  } else if(focus) {
    const target=[...app.querySelectorAll("button,select,input")].find(e=>
      e.name===focus[0]&&e.dataset.go===focus[1]&&e.dataset.id===focus[2]&&e.dataset.size===focus[3]);
    target?.focus({preventScroll:true});
    window.scrollTo(0,y);
  }
}
function leave(message="") {
  epoch++;
  trail.length=0;
  state={...blank(),demo:state.demo,theme:state.theme,notice:message,error:!!message};
  busy=false;
  background=0;
  app.removeAttribute("aria-busy");
  document.body.classList.remove("away");
  render();
}
function expired() {
  if(!live()) return false;
  const now=Date.now();
  if(now<lastUse || now-lastUse>=5*60000 || now-started>=45*60000 || (background&&now-background>=60000)) {
    leave("Session ended for privacy. Sign in again.");
    return true;
  }
  return false;
}
setInterval(expired,1000);
document.addEventListener("visibilitychange",()=>{
  if(state.demo) return;
  if(document.hidden) {
    if(!live()) {
      // Clear revealed passwords and abandon sign-in even if a reply is in flight.
      leave();
      return;
    }
    if(!background) background=Date.now();
    document.body.classList.add("away");
  } else {
    expired();
    background=0;
    document.body.classList.remove("away");
  }
});
window.addEventListener("pagehide",()=>{if(!state.demo) leave();});
// Print margins inherit from the document root. Never carry the selected
// period beyond the print job or copy member names or balances into styles.
window.addEventListener("beforeprint",()=>{
  expired();
  const text=app.querySelector("#statement .folio")?.textContent;
  document.documentElement.style.setProperty("--folio",JSON.stringify(text||"LoanMaster"));
});
window.addEventListener("afterprint",()=>document.documentElement.style.removeProperty("--folio"));
function touch(){if(!document.hidden&&!expired()) lastUse=Date.now();}
for(const event of ["pointerdown","keydown","scroll"]) document.addEventListener(event,touch,{passive:true});

// Only a navigation marker goes into browser history. Search text, identity,
// selection and scroll position live in memory and are dropped on sign-out.
function pushMarker() {
  if(!android && window.history && !window.history.state?.portal) {
    window.history.pushState({portal:true},"");
  }
}
function navigate(page,changes={},nested=false) {
  if(nested) {
    const keys=["page","origin","nested","entryId","fundMonth","range","reportMonth","reportFund","reportFrom","reportTo","reportAdvanced","carried","issue",...Object.keys(defaults())];
    const restore=Object.fromEntries(keys.map(k=>[k,state[k]]));
    trail.push({restore,y:window.scrollY,focus:currentFocus()});
    pushMarker();
  } else {
    if(state.page==="home"&&page!=="home") pushMarker();
    trail.length=0;
  }
  Object.assign(state,{page,nested,issue:false,notice:""},changes);
  render();
}
function back() {
  if(expired()||busy) return true;
  if(!state.snapshot && state.mode!=="login") {
    state.mode="login";state.notice="";render();return true;
  }
  if(!state.snapshot) return false;
  const last=trail.pop();
  if(last) {
    Object.assign(state,last.restore,{notice:""});
    render();
    window.scrollTo(0,last.y);
    if(last.focus) {
      const [,go,id]=last.focus;
      [...app.querySelectorAll("button")].find(el=>el.dataset.go===go&&el.dataset.id===id)?.focus({preventScroll:true});
    }
    return true;
  }
  if(state.page!=="home") {navigate("home");return true;}
  return false;
}
window.addEventListener("popstate",()=>{
  if(back() && (state.page!=="home" || trail.length)) pushMarker();
});
if(android) window.portalBack=back;

async function run(operation) {
  if(busy) return;
  busy=true;
  const ticket=epoch;
  app.setAttribute("aria-busy","true");
  const status=document.createElement("div");
  status.className="progress";
  status.setAttribute("role","status");
  status.textContent=state.session?"Checking records…":state.demo?"Opening demo…":"Please wait…";
  app.append(status);
  try {
    const result=await operation();
    if(ticket!==epoch||expired()) return;
    if(result.session && result.session!==state.session) started=lastUse=Date.now();
    if(result.status) {
      trail.length=0;
      result.checked=new Date().toISOString();
    }
    state={...state,error:false,notice:"",...result};
    if(live() && document.hidden) {
      if(!background) background=Date.now();
      document.body.classList.add("away");
    }
    render();
  } catch(error) {
    if(ticket!==epoch||expired()) return;
    if(state.demo) {
      leave();
      app.insertAdjacentHTML("afterbegin",'<p class="message warn" role="alert">Demo unavailable. Try reopening the app.</p>');
    } else if(live()) {
      // A failed refresh must never leave a previous financial record visible.
      leave(error.message);
    } else {
      state.notice=error.message;
      state.error=true;
      render();
    }
  } finally {
    if(ticket===epoch) {
      busy=false;
      app.removeAttribute("aria-busy");
    }
  }
}
const sample=async member=>({snapshot:checkSnapshot(await readDemo(member)),member,status:"active"});
function reload() {
  return run(async()=>{
    const data=state.demo?await sample(state.member):await api.load(state.session);
    if(!data.snapshot) return {...blank(),demo:state.demo,theme:state.theme,session:state.session,hide:state.hide,...data,
      notice:data.status==="pending"?"Approval is still pending.":
        state.status==="active"?"Your previous records have been cleared.":"Access is still paused."};
    const valid=months(data.snapshot);
    const keepMonth=key=>valid.includes(key)?key:"";
    const page=state.page==="entry"?"activity":state.page;
    const refs=data.snapshot.entries.some(e=>e.ref===state.reference)||data.snapshot.loans.some(l=>l.ref===state.reference);
    const kind=data.snapshot.entries.some(e=>e.type===state.kind&&(!state.filter||e.account===state.filter));
    const validDates=periodRange(data.snapshot,[state.from,state.to]);
    const validReport=periodRange(data.snapshot,[state.reportFrom,state.reportTo]);
    return {...data,page,nested:false,issue:false,entryId:undefined,origin:undefined,
      ...(validDates?{}:{from:"",to:""}),...(validReport?{}:{reportFrom:"",reportTo:""}),
      period:keepMonth(state.period),reportMonth:keepMonth(state.reportMonth),
      fundMonth:keepMonth(state.fundMonth),reference:refs?state.reference:"",kind:kind?state.kind:"",
      notice:state.demo?"Offline sample reloaded. The cutoff is unchanged.":
        data.updated===state.updated?"No new publication. The office must publish again for newer figures.":"Latest publication loaded."};
  });
}
app.addEventListener("submit",event=>{
  event.preventDefault();
  if(state.demo||busy||live()) return;
  const data=new FormData(event.target);
  const email=String(data.get("email")).trim();
  const password=data.get("password");
  state.email=email;
  if(state.mode==="register"&&password!==data.get("confirm")) {
    const confirm=event.target.elements.confirm;
    confirm.setCustomValidity("Passwords do not match.");
    confirm.reportValidity();
    return;
  }
  const resend=event.submitter?.name==="resend";
  for(const field of event.target.querySelectorAll("input")) field.value="";

  run(async()=>{
    if(state.mode==="reset") {
      await api.reset(email);
      return {mode:"login",notice:"If your account exists, check your email for a reset link."};
    }
    if(state.mode==="register") {
      await api.register(email,password);
      return {mode:"login",notice:"Check your inbox for a verification link, then sign in to request access."};
    }
    return api.signIn(email,password,resend);
  });
});
function changeMonth(key,drag=null) {
  if(key&&!months(state.snapshot).includes(key)) return;
  state.fundMonth=key;
  const index=months(state.snapshot).indexOf(key);
  if(index>=state.range) state.range=index<6?6:12;
  if(drag) {
    // Keep the native range element mounted throughout a drag.
    const template=document.createElement("template");
    template.innerHTML=dashboard(state);
    const next=template.content;
    const replace=selector=>app.querySelector(selector).replaceWith(next.querySelector(selector));
    for(const selector of [".plot",".axis",".fund [aria-live]",".stepper",".columns>div:last-child"]) replace(selector);
    drag.setAttribute("aria-valuetext",next.querySelector("[name=point]").getAttribute("aria-valuetext"));
  } else render(false);
}
function resetReport() {
  return {reportFrom:"",reportTo:"",reportMonth:"",reportAdvanced:false,carried:false};
}
app.addEventListener("click",event=>{
  const button=event.target.closest("[data-go]");
  const action=button?.dataset;
  const go=action?.go;
  if(!go||expired()) return;
  if(go==="logout") return leave();
  if(go==="privacy" && (state.snapshot||state.session)) {
    state.hide=!state.hide;
    state.notice="";
    const redact={query:"",reference:"",min:"",max:"",issue:false};
    Object.assign(state,redact);
    for(const step of trail) Object.assign(step.restore,redact);
    return render(false);
  }
  if(busy) return;
  if(go==="back") {
    if(!android && window.history?.state?.portal) return window.history.back();
    return back();
  }
  if(go==="showpass") {
    const field=button.form.elements[action.field];
    const show=field.type==="password";
    field.type=show?"text":"password";
    button.setAttribute("aria-pressed",String(show));
    button.setAttribute("aria-label",(show?"Hide ":"Show ")+(action.field==="confirm"?"confirmation":"password"));
    button.innerHTML=icon(show?"hide":"show");
    field.focus();
    return;
  }
  if(["login","register","reset"].includes(go)) {
    state.email=app.querySelector("input[name=email]")?.value||"";
    if(state.mode==="login") pushMarker();
    state.mode=go;state.notice="";return render();
  }
  if(state.demo&&(go==="demo"||go==="switch")) {
    const member=go==="demo"?Number(action.member||0):1-state.member;
    const {theme,hide}=state;
    if(go==="switch") leave();
    return run(async()=>({...blank(),theme,hide,demo:true,...await sample(member)}));
  }
  if(go==="refresh"&&(live()||state.snapshot)) return reload();
  if(!state.snapshot) return;
  if(go==="book"&&!state.hide&&state.page==="statement") {
    const book=document.getElementById("book-"+action.id);
    book?.focus({preventScroll:true});
    book?.scrollIntoView({block:"start"});
    return;
  }
  if(go==="print"&&!state.hide&&state.page==="statement") {
    if(!periodRange(state.snapshot,state.reportMonth||[state.reportFrom,state.reportTo])) return;
    if(android) location.href="/print";
    else window.print();
    return;
  }
  if(go==="month") return changeMonth(action.month);
  if(go==="previous"||go==="following") {
    const keys=months(state.snapshot);
    const next=keys[keys.indexOf(state.fundMonth)+(go==="previous"?1:-1)];
    if(next) changeMonth(next);
    return;
  }
  if(go==="range") {
    const expanded=app.querySelector("details")?.open;
    state.range=Number(action.size);
    if(months(state.snapshot).indexOf(state.fundMonth)>=state.range) state.fundMonth=state.snapshot.through.slice(0,7);
    render(false);
    if(expanded) app.querySelector("details").open=true;
    return;
  }
  if(go==="resetDates") {Object.assign(state,resetReport());return render(false);}
  if(go==="remove"&&Object.prototype.hasOwnProperty.call(defaults(),action.key)) {
    state[action.key]="";
    state.limit=12;
    return render(false);
  }
  if(go==="activityReport"&&!filterError(state.snapshot,state)) {
    return navigate("statement",{...resetReport(),reportFund:state.filter,reportMonth:state.period,
      reportFrom:state.from,reportTo:state.to,reportAdvanced:!!(state.from||state.to),carried:true},true);
  }
  if(go==="clear") {Object.assign(state,defaults());return render(false);}
  if(go==="order") {state.order=state.order==="old"?"new":"old";state.limit=12;return render(false);}
  if(go==="more") {
    const old=state.limit;
    state.limit+=12;render(false);
    app.querySelectorAll(".entry")[old]?.focus({preventScroll:true});
    return;
  }
  if(go==="entry") {
    const entryId=Number(action.id);
    const origin=funds.includes(state.page)?"home":state.page;
    return navigate("entry",{entryId,origin},true);
  }
  if(go==="issue"&&!state.hide) return navigate("entry",{issue:true},true);
  if(go==="related") {
    const e=state.snapshot.entries[state.entryId];
    return navigate("activity",{...defaults(),filter:e.account,period:e.date.slice(0,7),reference:state.hide?"":e.ref||""},true);
  }
  if(go==="ledger"||go==="report") {
    const period=action.month||(funds.includes(state.page)?state.fundMonth:"");
    const filter=action.fund;
    const reference=state.snapshot.loans[action.loan]?.ref||"";
    if(go==="report") return navigate("statement",{...resetReport(),reportFund:filter,reportMonth:period},true);
    return navigate("activity",{...defaults(),filter,period,reference},true);
  }
  if(funds.includes(go)) return navigate(go,{fundMonth:state.snapshot.through.slice(0,7),range:6},true);
  if(tabsList.includes(go)) return navigate(go,action.reset?defaults():{});
});
app.addEventListener("toggle",({target})=>{
  if(target.matches("details.advanced")) state[state.page==="statement"?"reportAdvanced":"advanced"]=target.open;
},true);
app.addEventListener("input",({target})=>{
  if(target.name==="confirm"||target.name==="password") target.form.elements.confirm?.setCustomValidity("");
  if(!state.snapshot||state.hide||expired()) return;
  if(target.name==="point") return changeMonth(series(state.snapshot,state.range,state.page)[Number(target.value)].key,target);
  if(!["query","min","max"].includes(target.name)||state.page!=="activity") return;
  state[target.name]=target.value;
  state.limit=12;
  const expanded=app.querySelector("details.categories")?.open;
  app.querySelector("#results").innerHTML=results(state);
  if(expanded&&app.querySelector("details.categories")) app.querySelector("details.categories").open=true;
});
app.addEventListener("change",({target})=>{
  if(expired()||!state.snapshot||state.hide) return;
  const {name,value}=target;
  if(name==="fund") {state.filter=value;state.kind=state.reference="";}
  else if(name==="fundMonth") return changeMonth(value);
  else if(name==="period") {state.period=value;state.from=state.to="";}
  else if(name==="from"||name==="to") {state.period="";state[name]=value;state.advanced=true;}
  else if(name==="reportMonth") Object.assign(state,resetReport(),{reportMonth:value});
  else if(name==="reportFrom"||name==="reportTo") {
    state.reportMonth="";state[name]=value;state.reportAdvanced=true;
  }
  else if(["kind","reference","reportFund","theme"].includes(name)) state[name]=value;
  else return;
  state.notice="";
  state.limit=12;
  render(false);
});
app.addEventListener("keydown",event=>{
  const el=event.target;
  if(event.key!=="Enter"||event.isComposing||el.tagName!=="INPUT") return;
  const next=el.form?.querySelector("input[name=password]");
  if((el.name==="email"&&next) || (el.name==="password"&&state.mode==="register")) {
    event.preventDefault();
    (el.name==="email"?next:el.form.elements.confirm).focus();
  } else if(["query","min","max"].includes(el.name)) el.blur();
});

async function start() {
  const config=await (await fetch("./config.json")).json();
  state.demo=config.demo===true;
  if(state.demo) readDemo=async i=>(await fetch(i?"./second.json":"./demo.json")).json();
  else {
    if(!config.projectId||!config.apiKey) throw new Error("Missing project settings.");
    api=firebase(config);
  }
  render();
  if("serviceWorker" in navigator&&!android&&location.protocol==="https:") {
    navigator.serviceWorker.register("./sw.js").catch(()=>{ /* Online access still works. */ });
  }
}
async function boot() {
  try { await start(); }
  catch {
    app.innerHTML='<main class="welcome"><section><h1>LoanMaster</h1><p role="alert">Couldn’t open the app. Check your connection.</p><button class="primary">Try again</button></section></main>';
    app.querySelector("button").onclick=()=>{app.innerHTML='<p role="status" class="loading">Opening LoanMaster…</p>';boot();};
  }
}
boot();
