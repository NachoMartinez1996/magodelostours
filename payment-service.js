// A payment confirmation is an administrative operation. Future providers must
// call equivalent server-side logic only after verifying a signed payment event.
export function planDeposit(registration, agenda) {
    if (registration.status === "cancelled") throw new Error("La reserva está cancelada.");
    if (registration.deposit === "received") return null; // legacy deposits are not re-counted
    const people = Number(registration.people);
    if (!Number.isSafeInteger(people) || people < 1) throw new Error("Cantidad de personas inválida.");
    if (!registration.agendaId) return { agenda: null };
    if (!agenda) throw new Error("La salida ya no existe.");
    const capacity = Number(agenda.capacity ?? 0);
    const booked = Number(agenda.booked ?? 0);
    if (![capacity, booked].every(n => Number.isSafeInteger(n) && n >= 0) || !Number.isSafeInteger(booked + people)) throw new Error("Los cupos de la salida son inválidos.");
    const next = booked + people;
    if (capacity > 0 && next > capacity) throw new Error("No quedan suficientes cupos.");
    return { agenda: { booked: next, spots: capacity ? (capacity-next) + " lugares disponibles" : "Cupos a confirmar" } };
}
export async function confirmManualDeposit(state, registrationId) {
    const {doc, runTransaction, serverTimestamp} = state.firestore;
    const registrationRef = doc(state.db, "registrations", registrationId);
    return runTransaction(state.db, async tx => {
        const snapshot = await tx.get(registrationRef);
        if (!snapshot.exists()) throw new Error("La reserva ya no existe.");
        const registration = snapshot.data();
        if (registration.deposit === "received") return;
        const agendaRef = registration.agendaId ? doc(state.db, "agenda", registration.agendaId) : null;
        const agendaSnapshot = agendaRef ? await tx.get(agendaRef) : null;
        const plan = planDeposit(registration, agendaSnapshot?.exists() ? agendaSnapshot.data() : null);
        if (!plan) return;
        if (agendaRef && plan.agenda) tx.update(agendaRef, {...plan.agenda, updatedAt: serverTimestamp()});
        tx.update(registrationRef, {deposit:"received", status:"confirmed", paymentProvider:"manual", depositConfirmedAt:serverTimestamp(), capacityCounted:Boolean(agendaRef)});
    });
}

export function planReservationChange(registration,oldAgenda,targetAgenda,change){
 if(registration.status==="cancelled")return null;
 if(!change.cancel&&!change.targetId)throw Error("Elegí otra salida.");
 if(!change.cancel&&change.targetId===registration.agendaId)return null;
 if(registration.deposit==="received"&&registration.agendaId&&registration.capacityCounted!==true)throw Error("Seña histórica: revisá manualmente sus cupos antes de cambiarla.");
 const people=Number(registration.people);if(!Number.isSafeInteger(people)||people<1)throw Error("Cantidad de personas inválida.");
 function adjusted(a,delta){if(!a)throw Error("La salida ya no existe.");const capacity=Number(a.capacity??0),booked=Number(a.booked??0),next=booked+delta;if(![capacity,booked,next].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error("Los cupos de la salida son inválidos.");if(delta>0&&capacity>0&&next>capacity)throw Error("No quedan suficientes cupos.");return {booked:next,spots:capacity?Math.max(0,capacity-next)+" lugares disponibles":"Cupos a confirmar"};}
 const oldUpdate=registration.capacityCounted===true&&registration.agendaId?adjusted(oldAgenda,-people):null;
 if(change.cancel)return {oldUpdate,targetUpdate:null,registration:{status:"cancelled",capacityCounted:false}};
 if(!targetAgenda||targetAgenda.published===false)throw Error("La nueva salida no está disponible.");
 const targetUpdate=registration.deposit==="received"?adjusted(targetAgenda,people):null;
 return {oldUpdate,targetUpdate,registration:{agendaId:change.targetId,tour:targetAgenda.tour||registration.tour,date:targetAgenda.date||"A coordinar",duration:targetAgenda.duration||registration.duration||"",meeting:targetAgenda.meeting||"",capacityCounted:Boolean(targetUpdate)}};
}
export async function changeReservation(state,id,change){
 const {doc,runTransaction,serverTimestamp}=state.firestore,ref=doc(state.db,"registrations",id);
 return runTransaction(state.db,async tx=>{
 const r=await tx.get(ref);if(!r.exists())throw Error("La reserva ya no existe.");const reg=r.data();if(reg.status==="cancelled")return;
 const oldRef=reg.agendaId?doc(state.db,"agenda",reg.agendaId):null,newRef=change.targetId?doc(state.db,"agenda",change.targetId):null;
 const old=oldRef?await tx.get(oldRef):null,newer=newRef?await tx.get(newRef):null;
 const p=planReservationChange(reg,old?.exists()?old.data():null,newer?.exists()?newer.data():null,change);if(!p)return;
 if(p.oldUpdate)tx.update(oldRef,{...p.oldUpdate,updatedAt:serverTimestamp()});
 if(p.targetUpdate)tx.update(newRef,{...p.targetUpdate,updatedAt:serverTimestamp()});
 tx.update(ref,{...p.registration,updatedAt:serverTimestamp(),[change.cancel?"cancelledAt":"rescheduledAt"]:serverTimestamp()});
 });
}
