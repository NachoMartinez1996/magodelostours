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
