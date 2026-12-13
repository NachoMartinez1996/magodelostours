import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
const s=await readFile(new URL("../payment-service.js",import.meta.url),"utf8");
const {planDeposit,planReservationChange}=await import("data:text/javascript;base64,"+Buffer.from(s).toString("base64"));
const r={people:2,agendaId:"a",status:"confirmed",deposit:"received",capacityCounted:true},a={capacity:5,booked:3},b={capacity:5,booked:1,published:true,tour:"B"};
assert.equal(planDeposit({...r,deposit:"pending"},a).agenda.booked,5);
assert.equal(planDeposit(r,a),null);
const move=planReservationChange(r,a,b,{targetId:"b"});
assert.equal(move.oldUpdate.booked,1);assert.equal(move.targetUpdate.booked,3);
const cancel=planReservationChange(r,a,null,{cancel:true});
assert.equal(cancel.oldUpdate.booked,1);assert.equal(cancel.registration.status,"cancelled");
assert.equal(planReservationChange({...r,status:"cancelled"},a,null,{cancel:true}),null);
assert.throws(()=>planReservationChange(r,a,{...b,booked:4},{targetId:"b"}));
assert.throws(()=>planReservationChange({...r,capacityCounted:undefined},a,null,{cancel:true}));
const pending=planReservationChange({...r,deposit:"pending",capacityCounted:false},a,b,{targetId:"b"});assert.equal(pending.oldUpdate,null);assert.equal(pending.targetUpdate,null);
console.log("Pruebas de reservas correctas");

const {parseReservations,reconcile,restorePending}=await import('../reservation-backup.js');
const row={id:'test',tour:'Ficticio',name:'Demo',email:'test@example.invalid',phone:'000',message:'',
    people:3,uid:null,deposit:'pending',status:'pending',paymentProvider:'manual',createdAt:'2026-01-01T00:00:00Z'};
const backup={format:'mago-tours-reservations-backup',version:1,exportedAt:row.createdAt,reservations:[row]};
assert.equal(parseReservations(backup).length,1);
for(const invalid of [row,{...row,id:'dos',people:0},{...row,id:'tres',token:'privado'},{...row,id:'a/b'}])
    assert.throws(()=>parseReservations({...backup,reservations:[row,invalid]}));
const current=new Map([[row.id,row]]);
assert.equal(reconcile([row],current,new Map()).unchanged,1);
assert.equal(reconcile([{...row,people:4}],current,new Map()).conflicts,1);
const report=reconcile([{...row,agendaId:'a',deposit:'received',capacityCounted:true}],new Map(),new Map([['a',a]]));
assert.equal(report.noCapacity,1);
assert.equal(report.candidates.length,0);
const writes=[];
let exists=false;
const mock={firestore:{doc:(_,c,id)=>c+'/'+id,Timestamp:{fromDate:d=>d},runTransaction:(_,f)=>f({
    get:async()=>({exists:()=>exists}),set:(ref,data)=>writes.push({ref,data})})}};
await assert.rejects(restorePending(mock,[row],()=>false));
await assert.rejects(restorePending(mock,[{...row,uid:'cuenta'}],()=>true));
await assert.rejects(restorePending(mock,[{...row,agendaId:'a'}],()=>true));
exists=true;
await assert.rejects(restorePending(mock,[row],()=>true));
assert.equal(writes.length,0);
exists=false;
await restorePending(mock,[row],()=>true);
assert.equal(writes.length,1);
assert.equal(writes[0].data.status,'pending');
assert.equal(writes[0].data.uid,null);
console.log('OK conciliación, cupos, sesión, control de concurrencia y recuperación de pendientes');
