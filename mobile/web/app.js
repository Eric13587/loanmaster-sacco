import { checkSnapshot, firebase } from "./client.js";
import { welcome, waiting, dashboard, esc } from "./view.js";

const app = document.querySelector("#app");
const android = location.hostname === "appassets.androidplatform.net";
const blank = () => ({mode:"login",email:"",notice:"",page:"home",previous:"home",
  filter:"",period:"",hide:false,status:null,snapshot:null,session:null});
let state=blank(), api, busy=false, epoch=0, lastUse=0, started=0, background=0;
const live = () => !state.demo && state.session;
function render(top=true) {
  app.innerHTML = state.snapshot ? dashboard(state) :
    state.session ? waiting(state.status,state.session.email) : welcome(state);
  if (top) window.scrollTo(0,0);
}
function leave(message="") {
  epoch++;
  state={...blank(),demo:state.demo,notice:message};
  busy=false;
  app.removeAttribute("aria-busy");
  document.body.classList.remove("away");
  render();
}
function expired() {
  if (!live()) return false;
  const now=Date.now();
  if (now-lastUse>5*60000 || now-started>45*60000 || (background && now-background>60000)) {
    leave("Session ended for privacy. Sign in again.");
    return true;
  }
  return false;
}
setInterval(expired,10000);
document.addEventListener("visibilitychange",()=>{
  if (!live()) return;
  if (document.hidden) {
    background=Date.now();
    document.body.classList.add("away");
  } else {
    expired();
    background=0;
    document.body.classList.remove("away");
  }
});
window.addEventListener("pagehide",()=>{ if (!state.demo) leave(); });
function touch() { if (!expired()) lastUse=Date.now(); }
for(const event of ["pointerdown","keydown","scroll"]) document.addEventListener(event,touch,{passive:true});

async function run(operation) {
  if (busy) return;
  busy=true;
  const ticket=epoch;
  app.setAttribute("aria-busy","true");
  try {
    const result=await operation();
    if (ticket!==epoch) return;
    if (result.session) started=lastUse=Date.now();
    state={...state, ...result};
    render();
  } catch(error) {
    if (ticket!==epoch) return;
    if (state.demo) {
      app.innerHTML='<p class="loading" role="alert">Demo unavailable. Reopen the app and try again.</p>';
    } else if (live()) {
      // Never leave the previous record visible on a failed refresh.
      leave(error.message);
    } else {
      state.notice=error.message;
      render();
    }
  } finally {
    if (ticket===epoch) {
      busy=false;
      app.removeAttribute("aria-busy");
    }
  }
}

async function sample() {
  const snapshot=checkSnapshot(await (await fetch("./demo.json")).json());
  return {snapshot,page:"home",status:"active",filter:"",period:""};
}
app.addEventListener("submit",event=>{
  event.preventDefault();
  if (state.demo || busy || live()) return;
  const data=new FormData(event.target);
  const email=String(data.get("email")).trim();
  const password=data.get("password");
  state.email=email;
  const resend=event.submitter?.name==="resend";
  event.target.reset();
  run(async()=>{
    if (state.mode==="reset") {
      await api.reset(email);
      return {mode:"login",notice:"If your account exists, check your email for a reset link."};
    }
    if (state.mode==="register") {
      await api.register(email,password);
      return {mode:"login",notice:"Check your inbox for a verification link, then sign in to request access."};
    }
    return api.signIn(email,password,resend);
  });
});
app.addEventListener("click",event=>{
  const go=event.target.closest("[data-go]")?.dataset.go;
  if (!go || busy || expired()) return;
  if (go==="logout") return leave();
  if (["login","register","reset"].includes(go)) {
    state.email=app.querySelector("input[name=email]")?.value || "";
    state.mode=go; state.notice=""; return render();
  }
  if (state.demo && (go==="demo" || go==="refresh")) return run(sample);
  if (go==="refresh" && live()) {
    return run(async()=>({snapshot:null,page:"home",period:"",filter:"",...await api.load(state.session)}));
  }
  if (!state.snapshot) return;
  if (go==="privacy") { state.hide=!state.hide; return render(false); }
  if (go==="print" && !state.hide && state.page==="statement") {
    if (android) location.href="/print";
    else window.print();
    return;
  }
  if (go==="clear") { state.filter="";state.period="";return render(); }
  if (go==="statement") state.previous=state.page;
  state.page=go;
  render();
});
app.addEventListener("change",event=>{
  if (event.target.name==="fund") state.filter=event.target.value;
  else if (event.target.name==="period") state.period=event.target.value;
  else return;
  render(false);
});

async function start() {
  const config=await (await fetch("./config.json")).json();
  state.demo=config.demo===true;
  if (!state.demo) {
    if (!config.projectId || !config.apiKey) throw new Error("Missing project settings.");
    api=firebase(config);
  }
  render();
  if ("serviceWorker" in navigator && !android && location.protocol==="https:") {
    navigator.serviceWorker.register("./sw.js").catch(()=>{ /* Online access still works. */ });
  }
}
start().catch(()=>{ app.innerHTML=`<p class="loading" role="alert">${esc("Couldn’t load LoanMaster. Check your connection and reopen the app.")}</p>`; });
