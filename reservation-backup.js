// Solo datos de reservas, nunca perfiles, tokens o documentos completos.
const textLimits = {name:120,email:254,phone:50,tour:200,agendaId:1500,meeting:2000,date:120,
    duration:200,priceLabel:1000,message:4000,source:120,uid:128,status:40,deposit:40,
    paymentProvider:100,paymentMethod:100,paymentAlias:200};
const dates = ['createdAt','depositConfirmedAt','cancelledAt','rescheduledAt','updatedAt'];
const prices = ['pricePerPerson','priceTotal'];
const fields = [...Object.keys(textLimits),...dates,...prices,'people','capacityCounted'];
const validId = id => typeof id==='string' && id.length>0 && !id.includes('/') &&
    !['.','..'].includes(id) && !/^__.*__$/.test(id) && new TextEncoder().encode(id).length<=1500;

export function backupRow(item) {
    const data=item.data(), row={id:item.id};
    for (const key of fields) {
        const value=data[key];
        if (value===null || ['string','number','boolean'].includes(typeof value)) row[key]=value;
        else if (typeof value?.toDate==='function') row[key]=value.toDate().toISOString();
    }
    return row;
}

export function parseReservations(file) {
    if (file?.format!=='mago-tours-reservations-backup' || file.version!==1 ||
        !Array.isArray(file.reservations) || !Number.isFinite(Date.parse(file.exportedAt))) throw Error('Formato inválido');
    const ids=new Set();
    for (const row of file.reservations) {
        if (!validId(row?.id) || ids.has(row.id) || !row.name?.trim() || !row.tour?.trim() ||
            !Number.isSafeInteger(row.people) || row.people<1 || row.people>200 ||
            !['pending','confirmed','cancelled'].includes(row.status) ||
            (row.agendaId && !validId(row.agendaId))) throw Error('Reserva o identificador inválido');
        ids.add(row.id);
        for (const [key,value] of Object.entries(row)) {
            if (key==='id') continue;
            if (!fields.includes(key)) throw Error('Campo desconocido');
            if (value===null) continue;
            if (Object.hasOwn(textLimits,key) && (typeof value!=='string'||value.length>textLimits[key])) throw Error('Texto inválido');
            if (dates.includes(key) && (typeof value!=='string'||!Number.isFinite(Date.parse(value)))) throw Error('Fecha inválida');
            if (prices.includes(key) && (!Number.isFinite(value)||value<0)) throw Error('Precio inválido');
            if (key==='capacityCounted' && typeof value!=='boolean') throw Error('Cupos inválidos');
        }
    }
    return file.reservations;
}

function same(a,b) {
    return fields.every(key=>a[key]===b[key]);
}

// El contador booked puede incluir inscriptos iniciales ajenos a las reservas.
// Nunca reconstruirlo sumando el archivo, ni inferir que una seña desapareció.
export function reconcile(rows,live,agenda) {
    const result={unchanged:0,conflicts:0,review:0,noCapacity:0,missing:[],candidates:[]};
    const demand=new Map();
    for (const row of rows) {
        const existing=live.get(row.id);
        if (existing) {
            if (same(existing,row)) result.unchanged++;
            else result.conflicts++;
            continue;
        }
        result.missing.push(row.id);
        if (row.status!=='cancelled' && row.agendaId && (row.capacityCounted || row.deposit==='received'))
            demand.set(row.agendaId,(demand.get(row.agendaId)||0)+row.people);
        // Solo pendientes sin asignación de cuenta, salida ni cobro se pueden
        // recuperar sin alterar relaciones, disponibilidad o saldos.
        if (row.status==='pending' && row.deposit==='pending' && !row.agendaId &&
            !row.uid && !row.capacityCounted && row.paymentProvider==='manual' &&
            !row.depositConfirmedAt && !row.cancelledAt && !row.rescheduledAt &&
            typeof row.email==='string' && typeof row.phone==='string' && typeof row.message==='string' && row.createdAt) {
            result.candidates.push(row);
        } else result.review++;
    }
    for (const [id,seats] of demand) {
        const event=agenda.get(id);
        if (!event || !Number.isSafeInteger(event.booked) || event.booked<0 ||
            !Number.isSafeInteger(event.capacity) || event.capacity<0 ||
            (event.capacity>0 && event.booked+seats>event.capacity)) result.noCapacity++;
    }
    return result;
}

export async function restorePending(state, rows, authorized) {
    const {runTransaction,doc,Timestamp}=state.firestore;
    if (!authorized() || !rows.length || rows.length>400) throw Error('Operación no autorizada o demasiado grande');
    parseReservations({format:'mago-tours-reservations-backup',version:1,exportedAt:new Date().toISOString(),reservations:rows});
    if (reconcile(rows,new Map(),new Map()).candidates.length !== rows.length) throw Error('Se requiere conciliación manual');
    return runTransaction(state.db,async tx=>{
        if (!authorized()) throw Error('Cambio de sesión');
        const refs=rows.map(r=>doc(state.db,'registrations',r.id));
        const current=await Promise.all(refs.map(ref=>tx.get(ref)));
        if (!authorized() || current.some(s=>s.exists())) throw Error('La sesión o las reservas cambiaron');
        rows.forEach((r,i)=>{
            const data={uid:null,status:'pending',deposit:'pending',paymentProvider:'manual',
                createdAt:Timestamp.fromDate(new Date(r.createdAt))};
            for (const field of ['name','email','phone','tour','meeting','date','people','duration','priceLabel',
                'pricePerPerson','priceTotal','message','source']) if (r[field]!==undefined) data[field]=r[field];
            tx.set(refs[i],data);
        });
    });
}
