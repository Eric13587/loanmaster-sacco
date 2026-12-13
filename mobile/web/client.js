// Firebase REST client. No SDK persistence, localStorage, IDB or token in a URL.
// The only writable member operation is making ONE pending registration.
const accounts = ["savings","loans","christmas","benevolent"];
const integer = v => Number.isSafeInteger(v);
const loanTypes=["Loan Issued","Loan Top-Up","Repayment","Interest Charged","Loan Settled","Loan Restructure"];
function validPosting(e) {
  if(e.account==="loans") return loanTypes.includes(e.type) && typeof e.ref==="string" && !!e.ref.trim();
  const credit=e.account==="benevolent"?"Contribution":"Deposit";
  return e.ref===undefined && (e.type==="Withdrawal"?e.amount<=0:
    (e.type===credit || e.type==="Interest") && e.amount>=0);
}
// Guard aggregate arithmetic too. A set of safe integers can still overflow
// when deriving openings, monthly totals or same-day instalments.
function safeTotals(s) {
  const bound={savings:Math.abs(s.savings),christmas:Math.abs(s.christmas),
    benevolent:Math.abs(s.benevolent),loans:0};
  for(const e of s.entries) bound[e.account]+=Math.abs(e.amount);
  const due=s.loans.reduce((total,l)=>total+Math.abs(l.instalment),0);
  return Object.values(bound).every(integer) && integer(due) && integer(s.gross-s.net);
}
function validDay(s) {
  if (typeof s !== "string" || !/^\d{4}-\d\d-\d\d$/.test(s)) return false;
  const stamp = Date.parse(s);
  return Number.isFinite(stamp) && new Date(stamp).toISOString().startsWith(s);
}
export function checkSnapshot(s) {
  if (!s || s.version !== 1 || typeof s.name !== "string" || !s.name.trim() ||
    !validDay(s.from) || !validDay(s.through) || s.from > s.through ||
    ![s.net,s.gross,s.savings,s.benevolent,s.christmas].every(integer) ||
    !Array.isArray(s.loans) || !s.loans.every(l => l && typeof l.ref === "string" && !!l.ref.trim() &&
      integer(l.instalment) && l.instalment>=0 && (l.due===null || validDay(l.due)) && typeof l.paused==="boolean") ||
    !Array.isArray(s.entries) || !s.entries.every(e => e && accounts.includes(e.account) &&
      validDay(e.date) && e.date >= s.from && e.date <= s.through && integer(e.amount) &&
      validPosting(e)) || !safeTotals(s)) {
    throw new Error("This statement is incomplete. Please ask the office to publish it again.");
  }
  return {...s,entries:s.entries.slice().sort((a,b)=>b.date.localeCompare(a.date))};
}

async function request(url, options={}) {
  const controller = new AbortController();
  const timeout = setTimeout(()=>controller.abort(),18000);
  try {
    const response = await fetch(url,{...options, signal:controller.signal, cache:"no-store",
      redirect:"error",credentials:"omit",referrerPolicy:"no-referrer"});
    const data = await response.json();
    return { status:response.status, data };
  } catch {
    throw new Error("Couldn’t reach the service. Check your connection and try again.");
  } finally { clearTimeout(timeout); }
}

export function firebase(config) {
  const identity = "https://identitytoolkit.googleapis.com/v1/accounts:";
  const store = "https://firestore.googleapis.com/v1/projects/";

  const auth = async (action,body) => {
    const {status,data} = await request(identity + action + "?key=" + encodeURIComponent(config.apiKey),{
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)
    });
    if (status === 200) return data;
    const error = data.error?.message || "";
    if (action==="sendOobCode" && error==="EMAIL_NOT_FOUND") return;
    if (status===429 || error.startsWith("TOO_MANY")) throw new Error("Too many attempts. Please try again later.");
    if (action==="signUp") throw new Error("Couldn’t register. Check your address and password, or try signing in.");
    if (action==="sendOobCode") throw new Error("Email could not be sent. Please try again later.");
    throw new Error("Sign-in unsuccessful. Check your email and password.");
  };
  async function load(session) {
    const url = store + config.projectId + "/databases/(default)/documents/memberViews/" + encodeURIComponent(session.uid);
    const headers = {Authorization:"Bearer "+session.token, "Content-Type":"application/json"};
    let result = await request(url,{headers});
    if (result.status===404 && result.data.error?.status==="NOT_FOUND") {
      const fields = {email:{stringValue:session.email}, status:{stringValue:"pending"}};
      result = await request(url+"?currentDocument.exists=false",{
        method:"PATCH", headers, body:JSON.stringify({fields})
      });
    }
    if (result.status!==200) throw new Error("Access unavailable. Sign in again or contact the treasurer.");
    const {fields,updateTime} = result.data;
    if (!fields || fields.email?.stringValue!==session.email) throw new Error("Account details do not match. Contact the treasurer.");
    const status = fields.status?.stringValue;
    if (status==="pending" || status==="revoked") return {status};
    if (status!=="active" || !Number.isFinite(Date.parse(updateTime))) throw new Error("This account is unavailable.");
    let parsed;
    try { parsed = JSON.parse(fields.snapshot.stringValue); }
    catch { throw new Error("Couldn’t read this statement. Ask the office to republish it."); }
    return {status,snapshot:checkSnapshot(parsed),updated:updateTime};
  }
  return {
    async register(email,password) {
      const {idToken} = await auth("signUp",{email,password,returnSecureToken:true});
      await auth("sendOobCode",{requestType:"VERIFY_EMAIL",idToken});
    },
    async reset(email) { await auth("sendOobCode",{requestType:"PASSWORD_RESET",email}); },
    async signIn(email,password,resend=false) {
      const {idToken,localId} = await auth("signInWithPassword",{email,password,returnSecureToken:true});
      const {users} = await auth("lookup",{idToken});
      const user = users?.[0];
      if (!user || !localId || user.localId!==localId || !user.email) throw new Error("Couldn’t verify this account.");
      if (user.emailVerified!==true) {
        if (resend) await auth("sendOobCode",{requestType:"VERIFY_EMAIL",idToken});
        throw new Error(resend ? "Verification email sent. Follow the link, then sign in." :
          "Verify your email first. Use Resend verification if you need a new link.");
      }
      const session = {uid:localId,token:idToken,email:user.email};
      return {session, ...await load(session)};
    },
    load
  };
}
