// Durable, identity-bound reservation outbox. Existing records are never uploaded automatically.
export const LOCAL_KEY = "magodelostours_reservations";
const GUEST_KEY = "magodelostours:guest-tab";
let memoryGuest;
export const newId = () => globalThis.crypto.randomUUID();
export function guestScope(storage, rotate=false) {
    if(rotate) memoryGuest=newId();
    try {
        storage ||= globalThis.sessionStorage;
        let id = rotate?null:storage.getItem(GUEST_KEY);
        if (!id) { id = newId(); storage.setItem(GUEST_KEY, id); }
        return "guest:" + id;
    } catch { return "guest:" + (memoryGuest ||= newId()); }
}
export function scopeFor(user, guest) { return user?.uid ? "uid:" + user.uid : guest; }
export function makeReservation(payload, scope) {
    if (!scope || (payload.uid ? scope !== "uid:" + payload.uid : !scope.startsWith("guest:"))) throw Error("Perfil de reserva inválido.");
    return {...payload, id: "tour-" + newId(), schema: 2, scope, syncStatus: "pending", savedAt: new Date().toISOString()};
}
export function canSee(record, scope, adminLegacy = false) {
    if (!record || !scope) return false;
    if (record.schema === 2) return (record.scope === scope && (record.uid ? scope === "uid:" + record.uid : scope.startsWith("guest:"))) || (adminLegacy && !record.uid && record.scope?.startsWith("guest:"));
    // Legacy signed-in reservations have an explicit owner; unassigned copies are retained for authorized recovery only.
    return record.uid ? scope === "uid:" + record.uid : adminLegacy;
}
export function withDeadline(promise,ms=8000) {
    let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Confirmación pendiente.")),ms);})]).finally(()=>clearTimeout(timer));
}
export function pendingFor(records, scope) {
    return records.filter(r => r.schema === 2 && canSee(r, scope) && r.syncStatus === "pending");
}
export function mergeLocalRecords(primary, fallback) {
    const map = new Map();
    for (const r of [...fallback,...primary]) {
        if (!r || typeof r.id !== "string") throw Error("Se encontró una reserva local incompleta. No se descartaron datos.");
        // Prefer confirmed copy; never downgrade a confirmed reservation after retry.
        if (!map.has(r.id) || map.get(r.id).syncStatus !== "synced") map.set(r.id, r);
    }
    return [...map.values()];
}
function fallbackRead() {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw === null) return [];
    const rows = JSON.parse(raw);
    if (!Array.isArray(rows)) throw Error("No se pudo interpretar el archivo local de reservas.");
    for (const row of rows) if (!row || typeof row.id !== "string") throw Error("Reserva local incompleta.");
    return rows;
}
function openDB() {
    return new Promise((resolve,reject) => {
        if (!globalThis.indexedDB) return resolve(null);
        let req;
        try { req = indexedDB.open("magodelostours",1); } catch(e) { reject(e); return; }
        req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains("reservations")) req.result.createObjectStore("reservations",{keyPath:"id"});
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || Error("No se pudo abrir el archivo local."));
        req.onblocked = () => reject(Error("El archivo local está ocupado por otra versión."));
    });
}
async function transaction(mode, action) {
    const db = await openDB(); if (!db) return null;
    try {
        return await new Promise((resolve,reject) => {
            const tx = db.transaction("reservations", mode);
            const request = action(tx.objectStore("reservations"));
            tx.oncomplete = () => resolve(request?.result ?? true);
            tx.onabort = tx.onerror = () => reject(tx.error || Error("No se completó la operación local."));
        });
    } finally { db.close(); }
}
export async function readReservations() {
    // Read both legacy stores so fallback data is not silently lost when IndexedDB works again.
    const secondary = fallbackRead();
    const primary = await transaction("readonly", s=>s.getAll());
    return mergeLocalRecords(primary || [], secondary);
}
export async function saveReservation(record) {
    // If IndexedDB returns an error, don't overwrite an unknown fallback. Preserve the in-memory form for retry.
    const wrote = await transaction("readwrite", s=>s.put(record));
    if (wrote === null) {
        const existing = fallbackRead();
        const next = mergeLocalRecords([record],existing);
        localStorage.setItem(LOCAL_KEY,JSON.stringify(next));
    }
    return record;
}
export async function removeReservation(id, scope, adminLegacy=false) {
    const existing = await readReservations();
    const record = existing.find(r=>r.id===id);
    if (!canSee(record,scope,adminLegacy)) throw Error("La reserva no pertenece a esta sesión.");
    if (record.schema===2 && record.syncStatus==="pending") throw Error("La reserva todavía está pendiente de sincronización.");
    const fallback = fallbackRead();
    await transaction("readwrite",s=>s.delete(id));
    if (fallback.some(r=>r.id===id)) localStorage.setItem(LOCAL_KEY,JSON.stringify(fallback.filter(r=>r.id!==id)));
}
export function cloudPayload(booking, serverTimestamp) {
    return {name:booking.name,email:booking.email,phone:booking.phone,tour:booking.tour,agendaId:booking.agendaId||"",meeting:booking.meeting||"",date:booking.date||"A coordinar",people:booking.people||1,duration:booking.duration||"",priceLabel:booking.priceLabel||"",pricePerPerson:booking.pricePerPerson||null,priceTotal:booking.priceTotal||null,message:booking.message||"",source:booking.source||"recorrido",uid:booking.uid||null,status:"pending",deposit:"pending",paymentProvider:"manual",createdAt:serverTimestamp()};
}
export function sameReservation(remote, booking) {
    // Match immutable registration identity; administrators may subsequently modify tour/date/status, so never overwrite.
    return remote?.uid === (booking.uid || null) && remote?.email === booking.email && remote?.name === booking.name && remote?.phone === booking.phone;
}
export async function syncRegistration(state, booking, isCurrent = ()=>true, isAdmin = false) {
    if (!state.firebaseReady || !state.authResolved || !state.firestore || !isCurrent()) throw Error("Sin sesión comprobada o conexión.");
    const uid = state.auth?.currentUser?.uid || null;
    if (uid !== (booking.uid || null) || (state.user?.uid || null)!==uid) throw Error("La reserva pertenece a otra sesión.");
    const fs=state.firestore, ref=fs.doc(state.db,"registrations",booking.id);
    const payload=()=>cloudPayload(booking,fs.serverTimestamp);
    if (isAdmin) {
        // Admins can update registrations under existing rules: create-only transaction is essential.
        return fs.runTransaction(state.db,async tx=>{
            const snap=await tx.get(ref);
            if (!isCurrent()) throw Error("Cambió la sesión.");
            if (snap.exists()) { if (!sameReservation(snap.data(),booking)) throw Error("Conflicto de identificador."); return booking.id; }
            tx.set(ref,payload()); return booking.id;
        });
    }
    // Existing rules allow ordinary users/guests to create, not update. Stable ID prevents duplicate creation.
    // Owner can verify an existing record after a lost acknowledgment; guest cannot read by design.
    if (uid) {
        try {
            const snap=await fs.getDocFromServer(ref);
            if (snap.exists()) {
                if (!sameReservation(snap.data(),booking)) throw Error("Conflicto de identificador.");
                return booking.id;
            }
        } catch(e) {
            // A missing document is not readable under owner-only rules. Permission denied may be a first create.
            if (e.code!=="permission-denied") throw e;
        }
    }
    if (!isCurrent()) throw Error("Cambió la sesión.");
    try { await fs.setDoc(ref,payload()); return booking.id; }
    catch(error) {
        if (uid && isCurrent()) {
            const snap=await fs.getDocFromServer(ref).catch(()=>null);
            if (snap?.exists() && sameReservation(snap.data(),booking)) return booking.id;
        }
        throw error;
    }
}
