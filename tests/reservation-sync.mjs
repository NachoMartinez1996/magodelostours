import assert from "node:assert/strict";
import {makeReservation,scopeFor,canSee,pendingFor,mergeLocalRecords,readReservations,saveReservation,removeReservation,syncRegistration,withDeadline} from "../reservation-sync.js";
const u={uid:"user-a"}, v={uid:"user-b"}, guest="guest:tab-1";
const payload={uid:u.uid,name:"Prueba A",email:"a@example.invalid",phone:"123",tour:"Alberdi",people:1};
const a=makeReservation(payload,scopeFor(u,guest)), b=makeReservation({...payload,uid:v.uid},scopeFor(v,guest)), g=makeReservation({...payload,uid:null},guest);
assert.equal(canSee(a,"uid:user-a"),true); assert.equal(canSee(a,"uid:user-b"),false);
assert.equal(canSee(g,"guest:tab-2"),false);assert.equal(canSee(g,"uid:user-a"),false);
assert.throws(()=>makeReservation(payload,"uid:user-b"));
assert.deepEqual(pendingFor([a,b,g,{...a,id:"old",schema:1}],"uid:user-a"),[a]);
assert.equal(canSee({id:"old",uid:"user-a"},"uid:user-a"),true);
assert.equal(canSee({id:"old-guest"},guest),false);
assert.equal(canSee({id:"old-guest"},"uid:admin",true),true);
assert.equal(mergeLocalRecords([{...a,syncStatus:"synced"}],[a])[0].syncStatus,"synced");
assert.equal(mergeLocalRecords([a],[{...a,syncStatus:"synced"}])[0].syncStatus,"synced");
assert.throws(()=>mergeLocalRecords([],[null]));
// Local fallback: no implicit discard; no deletion of pending or wrong owner.
const map=new Map();globalThis.localStorage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
await saveReservation(a);await saveReservation(b);await saveReservation(g);
assert.equal((await readReservations()).length,3);
await assert.rejects(()=>removeReservation(a.id,"uid:user-b"));
await assert.rejects(()=>removeReservation(a.id,"uid:user-a"));
await saveReservation({...a,syncStatus:"synced"});await removeReservation(a.id,"uid:user-a");
assert.equal((await readReservations()).length,2);
map.set("magodelostours_reservations","{error");
await assert.rejects(()=>readReservations());await assert.rejects(()=>saveReservation(a));assert.equal(map.get("magodelostours_reservations"),"{error");
// Model the existing Firestore rules (not the production database).
const docs=new Map();let unsigned=false,failAck=false,creates=0;
const state={firebaseReady:true,authResolved:true,user:u,auth:{currentUser:u},db:{}};
const deny=()=>Object.assign(Error("No autorizado"),{code:"permission-denied"});
const snap=id=>({exists:()=>docs.has(id),data:()=>docs.get(id)});
state.firestore={doc:(_,__,id)=>id,serverTimestamp:()=>100,
 getDocFromServer:async id=>{if(unsigned||!docs.has(id)||docs.get(id).uid!==state.user?.uid)throw deny();return snap(id);},
 setDoc:async(id,p)=>{if(docs.has(id))throw deny();docs.set(id,p);creates++;if(failAck){failAck=false;throw Error("ack perdido");}},
 runTransaction:async(_,fn)=>fn({get:async id=>snap(id),set:(id,p)=>{docs.set(id,p);creates++;}})};
failAck=true;assert.equal(await syncRegistration(state,a),a.id);assert.equal(creates,1);
docs.get(a.id).status="confirmed";
assert.equal(await syncRegistration(state,a),a.id);assert.equal(docs.get(a.id).status,"confirmed");assert.equal(creates,1);
state.user=v;state.auth.currentUser=v;await assert.rejects(()=>syncRegistration(state,a));assert.equal(creates,1);
state.user=u;state.auth.currentUser=u;await assert.rejects(()=>syncRegistration(state,b));await assert.rejects(()=>syncRegistration(state,a,()=>false));
assert.equal(await syncRegistration(state,a,()=>true,true),a.id);assert.equal(docs.get(a.id).status,"confirmed");
const adminNew=makeReservation(payload,"uid:user-a");assert.equal(await syncRegistration(state,adminNew,()=>true,true),adminNew.id);
state.user=null;state.auth.currentUser=null;unsigned=true;failAck=true;
await assert.rejects(()=>syncRegistration(state,g));await assert.rejects(()=>syncRegistration(state,g));assert.equal(docs.size,3);
assert.equal(docs.get(g.id).uid,null);
state.authResolved=false;await assert.rejects(()=>syncRegistration(state,g));
await assert.rejects(()=>withDeadline(new Promise(()=>{}),10));
console.log("Aislamiento por UID/invitado, respaldo antiguo, errores de lectura, reintento idempotente, cambio de cuenta y permisos simulados: OK.");
