// Run against a throwaway emulator only.
import {readFileSync} from "node:fs";
import {initializeTestEnvironment,assertFails,assertSucceeds} from "@firebase/rules-unit-testing";
import {collection,getDocs,doc,getDoc,setDoc,updateDoc,deleteDoc} from "firebase/firestore";
import assert from "node:assert/strict";
if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Start the Firestore emulator first");
const test = await initializeTestEnvironment({
  projectId:"demo-loanmaster",
  firestore:{rules:readFileSync("firestore.rules","utf8")}
});
try {
  const email="member@example.invalid";
  const user=(uid,address=email,verified=true)=>test.authenticatedContext(uid,{email:address,email_verified:verified}).firestore();
  const path="memberViews/one";
  const owner=user("one"), member=doc(owner,path);
  const other=user("two","second@example.invalid"), publisher=user("office","office@example.invalid");
  const admin=doc(publisher,path);
  const pending={email,status:"pending"};
  const active={email,status:"active",link:"a".repeat(32),snapshot:JSON.stringify({version:1})};
  await test.clearFirestore();
  await test.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),"publishers/office"),{role:"publisher"}));
  await assertFails(getDoc(doc(test.unauthenticatedContext().firestore(),path)));
  await assertFails(setDoc(doc(user("one",email,false),path),pending));
  await assertFails(setDoc(doc(other,path),pending));
  await assertFails(setDoc(member,{...pending,email:"fake@example.invalid"}));
  await assertFails(setDoc(member,{...pending,link:"oops"}));
  await assertFails(setDoc(member,active));
  assert.equal((await assertSucceeds(getDoc(member))).exists(),false);
  await assertSucceeds(setDoc(member,pending));
  await assertFails(updateDoc(member,{status:"active"}));
  await assertFails(setDoc(doc(owner,"publishers/one"),{}));
  await assertSucceeds(getDocs(collection(publisher,"memberViews")));
  await assertSucceeds(setDoc(admin,active));
  await assertSucceeds(getDoc(member));
  await assertFails(getDocs(collection(owner,"memberViews")));
  await assertFails(getDoc(doc(other,path)));
  await assertFails(getDoc(doc(user("one","changed@example.invalid"),path)));
  await assertFails(getDoc(doc(user("one",email,false),path)));
  await assertFails(updateDoc(member,{snapshot:"{}"}));
  await assertFails(updateDoc(admin,{link:"b".repeat(32)}));
  await assertFails(updateDoc(admin,{email:"new@example.invalid"}));
  await assertFails(deleteDoc(member));
  await assertFails(updateDoc(admin,{status:"revoked"}));
  await assertSucceeds(setDoc(admin,{email,status:"revoked"}));
  assert.equal((await getDoc(member)).data().snapshot,undefined);
  await assertFails(setDoc(member,pending));
  await test.withSecurityRulesDisabled(async ctx=>deleteDoc(doc(ctx.firestore(),"publishers/office")));
  await assertFails(setDoc(admin,active));
  console.log("Registration, ownership, publisher access and revocation passed.");
} finally { await test.cleanup(); }
