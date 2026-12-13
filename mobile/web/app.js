import { checkSnapshot, firebase } from "./client.js";
import { months } from "./model.js";
import { welcome, waiting, dashboard, results, icon, esc } from "./view.js";

const app=document.querySelector("#app");
const android=location.hostname==="appassets.androidplatform.net";
const defaults=()=>({filter:"",period:"",query:"",kind:"",reference:"",order:"new",limit:12});
const blank=()=>({mode:"login",email:"",notice:"",page:"home",...defaults(),range:6,fundMonth:"",
  reportMonth:"",reportFund:"",hide:false,status:null,snapshot:null,session:null,member:0,theme:"auto"});
let state=blank(),api,readDemo,busy=false,epoch=0,lastUse=0,started=0,background=0;
const live=()=>!state.demo && state.session;
const trail=[];
const tabsList=["home","loans","activity","statement","account"];
const funds=["savings","christmas","benevolent"];
const currentFocus=()=>{
  const el=document.activeElement;
  return el && app.contains(el)?[el.name,el.dataset.go,el.dataset.id,el.dataset.size]:null;
};
function render(top=true) {
  const focus=top?null:currentFocus();
  document.documentElement.dataset.theme=state.theme;
  app.innerHTML=state.snapshot?dashboard(state):state.session?
    waiting(state.status,state.session.email,state.hide,state.notice):welcome(state);
  if(top) {
    window.scrollTo(0,0);
    app.querySelector("h1")?.focus({preventScroll:true});
  } else if(focus) {
    const target=[...app.querySelectorAll("button,select,input")].find(e=>
      e.name===focus[0]&&e.dataset.go===focus[1]&&e.dataset.id===focus[2]&&e.dataset.size===focus[3]);
    target?.focus({preventScroll:true});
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
  if(now-lastUse>5*60000 || now-started>45*60000 || (background&&now-background>60000)) {
    leave("Session ended for privacy. Sign in again.");
    return true;
  }
  return false;
}
setInterval(expired,10000);
document.addEventListener("visibilitychange",()=>{
  if(!live()) return;
  if(document.hidden) {
    background=Date.now();
    document.body.classList.add("away");
  } else {
    expired();
    background=0;
    document.body.classList.remove("away");
  }
});
window.addEventListener("pagehide",()=>{if(!state.demo) leave();});
function touch(){if(!expired()) lastUse=Date.now();}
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
    const keys=["page","origin","nested","entryId","fundMonth","range","reportMonth","reportFund",...Object.keys(defaults())];
    const restore=Object.fromEntries(keys.map(k=>[k,state[k]]));
    trail.push({restore,y:window.scrollY,focus:currentFocus()});
    pushMarker();
  } else {
    if(state.page==="home"&&page!=="home") pushMarker();
    trail.length=0;
  }
  Object.assign(state,{page,nested,notice:""},changes);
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
    if(ticket!==epoch) return;
    if(result.session && result.session!==state.session) started=lastUse=Date.now();
    state={...state,error:false,notice:"",...result};
    if(live() && document.hidden) {
      if(!background) background=Date.now();
      document.body.classList.add("away");
    }
    render();
  } catch(error) {
    if(ticket!==epoch) return;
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
    trail.length=0;
    if(!data.snapshot) return {...blank(),demo:state.demo,theme:state.theme,session:state.session,hide:state.hide,...data,
      notice:data.status==="pending"?"Approval is still pending.":"Access is still paused."};
    const valid=months(data.snapshot);
    const keepMonth=key=>valid.includes(key)?key:"";
    const page=state.page==="entry"?"activity":state.page;
    const refs=data.snapshot.entries.some(e=>e.ref===state.reference)||data.snapshot.loans.some(l=>l.ref===state.reference);
    const kind=data.snapshot.entries.some(e=>e.type===state.kind&&(!state.filter||e.account===state.filter));
    return {...data,page,nested:false,period:keepMonth(state.period),reportMonth:keepMonth(state.reportMonth),
      fundMonth:keepMonth(state.fundMonth),reference:refs?state.reference:"",kind:kind?state.kind:"",
      notice:state.demo?"Demo reloaded.":data.updated===state.updated?"Checked just now. No new publication.":"Latest publication loaded."};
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
  event.target.reset();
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
app.addEventListener("click",event=>{
  const button=event.target.closest("[data-go]");
  const action=button?.dataset;
  const go=action?.go;
  if(!go||expired()) return;
  if(go==="logout") return leave();
  if(go==="privacy" && (state.snapshot||state.session)) {
    state.hide=!state.hide;
    state.notice="";
    state.query=state.reference="";
    for(const step of trail) step.restore.query=step.restore.reference="";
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
    const member=go==="demo"?0:1-state.member;
    const {theme,hide}=state;
    trail.length=0;
    return run(async()=>({...blank(),theme,hide,demo:true,...await sample(member)}));
  }
  if(go==="refresh"&&(live()||state.snapshot)) return reload();
  if(!state.snapshot) return;
  if(go==="print"&&!state.hide&&state.page==="statement") {
    if(android) location.href="/print";
    else window.print();
    return;
  }
  if(go==="range") {
    const expanded=app.querySelector("details")?.open;
    state.range=Number(action.size);
    render(false);
    if(expanded) app.querySelector("details").open=true;
    return;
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
  if(go==="related") {
    const e=state.snapshot.entries[state.entryId];
    return navigate("activity",{...defaults(),filter:e.account,period:e.date.slice(0,7),reference:state.hide?"":e.ref||""});
  }
  if(go==="ledger"||go==="report") {
    const period=funds.includes(state.page)?state.fundMonth:"";
    const filter=action.fund;
    const reference=state.snapshot.loans[action.loan]?.ref||"";
    if(go==="report") return navigate("statement",{reportFund:filter,reportMonth:period},true);
    return navigate("activity",{...defaults(),filter,period,reference},true);
  }
  if(funds.includes(go)) return navigate(go,{fundMonth:"",range:6},true);
  if(tabsList.includes(go)) return navigate(go,action.reset?defaults():{});
});
app.addEventListener("input",({target})=>{
  if(target.name==="confirm"||target.name==="password") target.form.elements.confirm?.setCustomValidity("");
  if(target.name!=="query"||state.page!=="activity"||expired()) return;
  state.query=target.value;
  state.limit=12;
  app.querySelector("#results").innerHTML=results(state);
});
app.addEventListener("change",({target})=>{
  if(expired()||!state.snapshot) return;
  const {name,value}=target;
  if(name==="fund") {state.filter=value;state.kind=state.reference="";}
  else if(["period","kind","reference","reportFund","reportMonth","fundMonth","theme"].includes(name)) state[name]=value;
  else return;
  state.notice="";
  state.limit=12;
  render(false);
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
start().catch(()=>{app.innerHTML=`<p class="loading" role="alert">${esc("Couldn’t load LoanMaster. Check your connection and reopen the app.")}</p>`;});
