import {backupRow,parseReservations,reconcile,restorePending} from "./reservation-backup.js";
import { mountList,clearList,foldCard,reservationStatus,safeStars } from "./list-ui.js";
import { isAdminUser, firebaseConfig } from "./firebase-config.js";
import { confirmManualDeposit, changeReservation } from "./payment-service.js";
import { DEFAULT_TOURS, DEFAULT_RATES, DURATIONS, validRates, safeImage } from "./catalog-data.js";

const FIREBASE_VERSION = "12.14.0";

const state = {
    auth: null,
    db: null,
    authFns: null,
    firestore: null,
    unsubscribers: [],
    subscribed: false
};

initAdmin();

async function initAdmin() {
    try {
        const [appMod, authMod, firestoreMod] = await Promise.all([
            import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`),
            import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-auth.js`),
            import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`)
        ]);

        const app = appMod.initializeApp(firebaseConfig);
        state.auth = authMod.getAuth(app);
        state.db = firestoreMod.getFirestore(app);
        state.authFns = authMod;
        state.firestore = firestoreMod;

        bindAdminEvents();

        authMod.onAuthStateChanged(state.auth, user => {
            const isAdmin = isAdminUser(user);
            setText("admin-export-feedback","");
            document.getElementById("admin-login").hidden = isAdmin;
            document.getElementById("admin-panel").hidden = !isAdmin;

            if (user && !isAdmin) {
                setText("admin-login-feedback", "Este panel requiere una de las dos cuentas administrativas con correo verificado.");
                setText("admin-session-feedback", "");
                cleanupSubscriptions();
                // No cerrar la sesión de un visitante sin permisos.
            }

            if (isAdmin) {
                setText("admin-login-feedback", "Ingreso correcto.");
                setText("admin-session-feedback", `Sesión iniciada como ${user.email}. Cargando datos...`);
                if (!state.subscribed) subscribeAdminLists();
                loadPaymentConfig();
            }

            if (!user) {
                setText("admin-login-feedback", "Iniciá sesión desde Mi cuenta para acceder a la gestión.");
                setText("admin-session-feedback", "");
                cleanupSubscriptions();
            }
        });
    } catch (error) {
        setText("admin-login-feedback", "No se pudo cargar Firebase. Revisá conexión y configuración.");
    }
}

function bindAdminEvents() {
    const mobile=document.getElementById("admin-mobile-view");
    mobile.addEventListener("change",()=>[...document.querySelectorAll("[data-admin-view]")].find(b=>b.dataset.adminView===mobile.value)?.click());
    document.querySelectorAll("[data-admin-view]").forEach(button => {
        button.addEventListener("click", () => {
            document.querySelectorAll("[data-admin-view]").forEach(b => b.setAttribute("aria-pressed", String(b === button)));
            document.querySelectorAll("[data-admin-section]").forEach(section => { section.hidden = section.dataset.adminSection !== button.dataset.adminView; });
            mobile.value=button.dataset.adminView;window.scrollTo({top:0,behavior:"auto"});
        });
    });
    document.getElementById("admin-logout")?.addEventListener("click", () => {
        state.authFns.signOut(state.auth);
    });

    document.getElementById("admin-review-backup").addEventListener("change",reviewReservations);
    document.getElementById("admin-export-reservations").addEventListener("click", exportReservations);
    bindCatalogSettings();
    document.getElementById("agenda-form")?.addEventListener("submit", handleAgendaSubmit);
    document.getElementById("csv-form")?.addEventListener("submit", handleCsvSubmit);
    document.getElementById("payment-form")?.addEventListener("submit", handlePaymentSubmit);
}

function initPasswordToggles() {
    document.querySelectorAll("[data-toggle-password]").forEach(toggle => {
        const targetId = toggle.dataset.togglePassword;
        const input = document.getElementById(targetId);
        if (!input) return;

        const handleToggle = () => {
            const tag = toggle.tagName.toLowerCase();
            if (tag === 'input' && toggle.type === 'checkbox') {
                input.type = toggle.checked ? 'text' : 'password';
                return;
            }

            const isVisible = input.type === 'text';
            if (isVisible) {
                input.type = 'password';
                toggle.classList.remove('is-visible');
                toggle.setAttribute('aria-pressed', 'false');
                toggle.setAttribute('aria-label', 'Mostrar contraseña');
            } else {
                input.type = 'text';
                toggle.classList.add('is-visible');
                toggle.setAttribute('aria-pressed', 'true');
                toggle.setAttribute('aria-label', 'Ocultar contraseña');
            }
        };

        if (toggle.tagName.toLowerCase() === 'input' && toggle.type === 'checkbox') {
            toggle.addEventListener('change', handleToggle);
        } else {
            toggle.addEventListener('click', handleToggle);
        }
    });
}

async function handleAgendaSubmit(event) {
    event.preventDefault();
    const { addDoc, collection, doc, serverTimestamp, updateDoc } = state.firestore;
    const id = getValue("agenda-id");
    const capacity = Number(getValue("agenda-capacity") || 0);
    const booked = Number(getValue("agenda-booked") || 0);
    const payload = {
        tour: getValue("agenda-tour"),
        date: getValue("agenda-date"),
        time: getValue("agenda-time"),
        duration: getValue("agenda-duration"),
        price: getValue("agenda-price"),
        capacity,
        booked,
        spots: capacity ? `${Math.max(capacity - booked, 0)} lugares disponibles` : "Cupos a confirmar",
        meeting: getValue("agenda-meeting"),
        published: document.getElementById("agenda-published").checked,
        updatedAt: serverTimestamp()
    };

    if(!Number.isSafeInteger(capacity)||capacity<0||!Number.isSafeInteger(booked)||booked<0||(capacity>0&&booked>capacity)){setText("agenda-feedback","Revisá capacidad e inscriptos.");return;}
    if (!payload.tour) {
        setText("agenda-feedback", "El recorrido es obligatorio.");
        return;
    }

    setText("agenda-feedback", "Guardando salida...");

    try {
        if (id) {
            await state.firestore.runTransaction(state.db,async tx=>{const ref=doc(state.db,"agenda",id),snap=await tx.get(ref);if(!snap.exists())throw Error("La salida ya no existe.");const actual=Number(snap.data().booked||0);if(capacity>0&&actual>capacity)throw Error("La capacidad no puede ser inferior a los cupos confirmados.");tx.update(ref,{...payload,booked:actual,spots:capacity?Math.max(0,capacity-actual)+" lugares disponibles":"Cupos a confirmar"});});
        } else {
            await addDoc(collection(state.db, "agenda"), {
                ...payload,
                createdAt: serverTimestamp()
            });
        }
        event.target.reset();
        document.getElementById("agenda-id").value = "";
        document.getElementById("agenda-published").checked = true;
        document.getElementById("agenda-booked").value = "0";
        setText("agenda-feedback", payload.published ? "Salida guardada y publicada en la web." : "Salida guardada como oculta.");
    } catch (error) {
        console.warn("No se pudo guardar la salida.", error);
        setText("agenda-feedback", getFirestoreMessage(error, "No se pudo guardar la salida."));
    }
}

async function handleCsvSubmit(event) {
    event.preventDefault();
    const rows = document.getElementById("csv-agenda").value
        .split(/\r?\n/)
        .map(row => row.trim())
        .filter(Boolean);

    if (!rows.length) {
        setText("csv-feedback", "Pegá al menos una fila.");
        return;
    }

    setText("csv-feedback", "Importando filas...");

    try {
        const { addDoc, collection, serverTimestamp } = state.firestore;
        let count = 0;

        for (const row of rows) {
            const [date, time, tour, duration, price, capacity, meeting, published] = row.split(",").map(cell => cell.trim());
            if (!tour) continue;
            const numericCapacity = Number(capacity || 0);
            await addDoc(collection(state.db, "agenda"), {
                date,
                time,
                tour,
                duration,
                price,
                capacity: numericCapacity,
                booked: 0,
                spots: numericCapacity ? `${numericCapacity} lugares disponibles` : "Cupos a confirmar",
                meeting,
                published: parseCsvBoolean(published),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            });
            count++;
        }

        event.target.reset();
        setText("csv-feedback", `${count} salida(s) importada(s) y publicadas segun la columna publicado.`);
    } catch (error) {
        console.warn("No se pudo importar la agenda.", error);
        setText("csv-feedback", getFirestoreMessage(error, "No se pudo importar la agenda."));
    }
}

async function handlePaymentSubmit(event) {
    event.preventDefault();
    const { doc, serverTimestamp, setDoc } = state.firestore;

    setText("payment-feedback", "Guardando datos de seña...");

    try {
        await setDoc(doc(state.db, "siteConfig", "payment"), {
            details: getValue("payment-details-admin"),
            link: getValue("payment-link-admin"),
            label: getValue("payment-label-admin") || "Abonar seña",
            updatedAt: serverTimestamp()
        }, { merge: true });
        setText("payment-feedback", "Datos de seña actualizados.");
    } catch (error) {
        setText("payment-feedback", "No se pudo actualizar la seña.");
    }
}

function subscribeAdminLists() {
    cleanupSubscriptions();
    state.unsubscribers = [
        subscribeAgenda(),
        subscribeReviews(),
        subscribeSuggestions(),
        subscribeRegistrations(),
        subscribeUsers(),
        subscribeCatalogSettings()
    ].filter(Boolean);
    state.subscribed = true;
}

function cleanupSubscriptions() {
    state.unsubscribers.forEach(unsubscribe => unsubscribe?.());
    state.unsubscribers = [];
    state.subscribed = false;
    for(const id of ["catalog-list","admin-agenda-list","admin-reviews-list","admin-suggestions-list","admin-registrations-list","admin-users-list"])clearList(id);catalogItems=[];state.agendaItems=[];
}

let catalogItems=[];
function bindCatalogSettings(){
const list=document.getElementById("catalog-images");for(const t of DEFAULT_TOURS){const option=document.createElement("option");option.value=t.image;list.append(option);}
const fields=document.getElementById("rates-fields");for(const [i,d] of DURATIONS.entries()){const field=document.createElement("fieldset");const legend=document.createElement("legend");legend.textContent=d;field.append(legend);for(const c of ["ars","usd","eur"]){const label=document.createElement("label");label.textContent=c.toUpperCase();const input=document.createElement("input");input.type="number";input.min="0.01";input.step="0.01";input.required=true;input.id="rate-"+i+"-"+c;label.append(input);field.append(label);}fields.append(field);}
document.getElementById("catalog-new").addEventListener("click",()=>{document.getElementById("catalog-form").reset();document.getElementById("catalog-id").value="";});
document.getElementById("catalog-form").addEventListener("submit",async e=>{e.preventDefault();const id=getValue("catalog-id")||crypto.randomUUID();const item={id,title:getValue("catalog-title"),category:getValue("catalog-category"),description:getValue("catalog-description"),duration:getValue("catalog-duration"),meeting:getValue("catalog-meeting"),image:getValue("catalog-image"),alt:getValue("catalog-alt"),published:document.getElementById("catalog-published").checked};if(!item.title||!item.description||!safeImage(item.image)){setText("catalog-feedback","Revisá nombre, descripción y fotografía.");return;}try{await editCatalog(items=>items.some(t=>t.id===id)?items.map(t=>t.id===id?item:t):[...items,item]);document.getElementById("catalog-new").click();setText("catalog-feedback","Recorrido guardado.");}catch(e){setText("catalog-feedback",e.message);}});
document.getElementById("rates-form").addEventListener("submit",async e=>{e.preventDefault();const rates=Object.fromEntries(DURATIONS.map((d,i)=>[d,Object.fromEntries(["ars","usd","eur"].map(c=>[c,Number(getValue("rate-"+i+"-"+c))]))]));if(!validRates(rates)){setText("rates-feedback","Ingresá importes mayores a cero.");return;}try{await state.firestore.setDoc(state.firestore.doc(state.db,"siteConfig","rates"),{rates,updatedAt:state.firestore.serverTimestamp()});setText("rates-feedback","Tarifas actualizadas.");}catch(e){setText("rates-feedback",e.message);}});
}
async function editCatalog(change){const {doc,runTransaction,serverTimestamp}=state.firestore;const ref=doc(state.db,"siteConfig","catalog");await runTransaction(state.db,async tx=>{const snap=await tx.get(ref);const items=snap.exists()?snap.data().tours:DEFAULT_TOURS;const next=change(items);if(next.length>100)throw Error("Máximo 100 recorridos.");tx.set(ref,{tours:next,updatedAt:serverTimestamp()});});}
function subscribeCatalogSettings(){const {doc,onSnapshot}=state.firestore;const a=onSnapshot(doc(state.db,"siteConfig","catalog"),snap=>{catalogItems=snap.exists()?snap.data().tours:DEFAULT_TOURS;renderCatalogAdmin();},e=>setText("catalog-feedback",e.message));const b=onSnapshot(doc(state.db,"siteConfig","rates"),snap=>{const rates=snap.exists()?snap.data().rates:DEFAULT_RATES;if(validRates(rates))DURATIONS.forEach((d,i)=>["ars","usd","eur"].forEach(c=>document.getElementById("rate-"+i+"-"+c).value=rates[d][c]));},e=>setText("rates-feedback",e.message));return ()=>{a();b();};}
function renderCatalogAdmin(){const el=document.getElementById("catalog-list");el.replaceChildren();for(const t of catalogItems){const card=adminCard(`<strong>${escapeHtml(t.title)}</strong><span>${escapeHtml(t.category)} · ${escapeHtml(t.duration)}</span><em>${t.published===false?"Oculto":"Publicado"}</em>`);card.append(actionButton("Editar",()=>{for(const key of ["id","title","category","description","duration","meeting","image","alt"])document.getElementById("catalog-"+key).value=t[key]||"";document.getElementById("catalog-published").checked=t.published!==false;openForm("catalog-form");}));card.append(actionButton(t.published===false?"Publicar":"Ocultar",()=>runAdminAction(()=>editCatalog(items=>items.map(x=>x.id===t.id?{...x,published:x.published===false}:x)),"Catálogo actualizado.")));card.append(actionButton("Eliminar",async()=>{if(await window.PWADialogs.confirm("¿Eliminar "+t.title+" del catálogo?"))runAdminAction(()=>editCatalog(items=>items.filter(x=>x.id!==t.id)),"Recorrido eliminado.");}));el.append(foldCard(card,t.id,{category:t.category,visibility:t.published===false?"Oculto":"Publicado"},t.title));}mountList(el,{selector:".admin-record",filters:{category:"Categoría",visibility:"Visibilidad"},sort:true,size:8,mobileSize:4});}
function subscribeAgenda() {
    const { collection, deleteDoc, doc, onSnapshot, orderBy, query } = state.firestore;
    const agendaQuery = query(collection(state.db, "agenda"), orderBy("date", "asc"));

    return onSnapshot(agendaQuery, snapshot => {
        state.agendaItems=snapshot.docs.map(d=>({id:d.id,...d.data()}));
        const container = document.getElementById("admin-agenda-list");
        container.innerHTML = "";

        if (snapshot.empty) {
            renderEmpty(container, "Todavía no hay salidas cargadas.");
            setText("admin-session-feedback", "Sesión iniciada. No hay salidas cargadas todavía.");
            mountList(container,{selector:".admin-record",filters:{"visibility":"Visibilidad","date":"Fecha"},sort:true,size:8,mobileSize:4});
            return;
        }

        snapshot.docs.forEach(item => {
            const data = item.data();
            const card = adminCard(`
                <strong>${escapeHtml(data.tour)}</strong>
                <span>${escapeHtml(data.date || "Sin fecha")} · ${escapeHtml(data.time || "Sin hora")}</span>
                <span>${escapeHtml(data.duration || "")} · ${escapeHtml(data.price || "")}</span>
                <span>${escapeHtml(data.meeting || "")}</span>
                <em>${data.published === false ? "Oculta" : "Publicada"} · ${escapeHtml(data.spots || "Cupos a confirmar")}</em>
            `);
            card.appendChild(actionButton("Editar", () => fillAgendaForm(item.id, data)));
            card.appendChild(actionButton(data.published===false?"Publicar":"Ocultar",()=>runAdminAction(()=>state.firestore.updateDoc(doc(state.db,"agenda",item.id),{published:data.published===false}),"Visibilidad actualizada.")));
            container.appendChild(foldCard(card,item.id,{visibility:data.published===false?"Oculta":"Publicada",date:!data.date?"Sin fecha":data.date>=adminToday()?"Próximas":"Pasadas"},data.date||""));
        });
        mountList(container,{selector:".admin-record",filters:{"visibility":"Visibilidad","date":"Fecha"},sort:true,size:8,mobileSize:4});
        setText("admin-session-feedback", `Sesión iniciada. ${snapshot.size} salida(s) cargada(s).`);
    }, error => handleAdminSnapshotError("admin-agenda-list", "No se pudo leer la agenda.", error));
}

function subscribeReviews() {
    const { collection, deleteDoc, doc, onSnapshot, orderBy, query, updateDoc } = state.firestore;
    const reviewsQuery = query(collection(state.db, "reviews"), orderBy("createdAt", "desc"));

    return onSnapshot(reviewsQuery, snapshot => {
        const container = document.getElementById("admin-reviews-list");
        container.innerHTML = "";

        if (snapshot.empty) {
            renderEmpty(container, "No hay reseñas pendientes.");
            mountList(container,{selector:".admin-record",filters:{"status":"Estado","stars":"Estrellas"},sort:false,size:8,mobileSize:4});
            return;
        }

        snapshot.docs.forEach(item => {
            const data = item.data();
            const card = adminCard(`
                <strong>${"★".repeat(safeStars(data.stars))} ${escapeHtml(data.name || "")}</strong>
                <span>${escapeHtml(data.text || "")}</span>
                <em>${data.approved ? "Aprobada" : "Pendiente"}</em>
            `);
            card.appendChild(actionButton("Aprobar", () => runAdminAction(
                () => updateDoc(doc(state.db, "reviews", item.id), { approved: true }),
                "Reseña aprobada."
            )));
            card.appendChild(actionButton("Eliminar", () => runAdminAction(
                () => deleteDoc(doc(state.db, "reviews", item.id)),
                "Reseña eliminada."
            )));
            container.appendChild(foldCard(card,item.id,{status:data.approved?"Aprobada":"Pendiente",stars:safeStars(data.stars)}));
        });
        mountList(container,{selector:".admin-record",filters:{"status":"Estado","stars":"Estrellas"},sort:false,size:8,mobileSize:4});
    }, error => handleAdminSnapshotError("admin-reviews-list", "No se pudieron leer las reseñas.", error));
}

function subscribeSuggestions() {
    const { collection, doc, onSnapshot, orderBy, query, updateDoc } = state.firestore;
    const suggestionsQuery = query(collection(state.db, "suggestions"), orderBy("createdAt", "desc"));

    return onSnapshot(suggestionsQuery, snapshot => {
        const container = document.getElementById("admin-suggestions-list");
        container.innerHTML = "";

        if (snapshot.empty) {
            renderEmpty(container, "No hay sugerencias nuevas.");
            mountList(container,{selector:".admin-record",filters:{"status":"Estado"},sort:false,size:8,mobileSize:4});
            return;
        }

        snapshot.docs.forEach(item => {
            const data = item.data();
            const card = adminCard(`
                <strong>${escapeHtml(data.name || "Sin nombre")}</strong>
                <span>${escapeHtml(data.contact || "")}</span>
                <span>${escapeHtml(data.text || "")}</span>
                <em>${escapeHtml(data.status || "new")}</em>
            `);
            card.appendChild(actionButton("Marcar visto", () => runAdminAction(
                () => updateDoc(doc(state.db, "suggestions", item.id), { status: "seen" }),
                "Sugerencia marcada como vista."
            )));
            container.appendChild(foldCard(card,item.id,{status:data.status==="seen"?"Vista":"Nueva"}));
        });
        mountList(container,{selector:".admin-record",filters:{"status":"Estado"},sort:false,size:8,mobileSize:4});
    }, error => handleAdminSnapshotError("admin-suggestions-list", "No se pudieron leer las sugerencias.", error));
}

function subscribeRegistrations() {
    const { collection, doc, onSnapshot, orderBy, query, updateDoc } = state.firestore;
    const registrationsQuery = query(collection(state.db, "registrations"), orderBy("createdAt", "desc"));

    return onSnapshot(registrationsQuery, snapshot => {
        const container = document.getElementById("admin-registrations-list");
        container.innerHTML = "";

        if (snapshot.empty) {
            renderEmpty(container, "No hay inscripciones registradas.");
            mountList(container,{selector:".admin-record",filters:{"status":"Estado","tour":"Recorrido","payment":"Pago","date":"Fecha"},sort:true,size:8,mobileSize:4});
            return;
        }

        snapshot.docs.forEach(item => {
            const data = item.data();
            const card = adminCard(`
                <strong>${escapeHtml(data.name || "")} · ${escapeHtml(data.tour || "")}</strong>
                <span>${escapeHtml(data.email || "")} · ${escapeHtml(data.phone || "")}</span>
                <span>${escapeHtml(data.date || "")} · ${escapeHtml(data.people || "")} · ${escapeHtml(data.duration || "")}</span>
                <span>${escapeHtml(data.priceLabel || "Precio a confirmar")} · ${escapeHtml(data.source || "recorrido")}</span>
                <span>${escapeHtml(paymentLabel(data.paymentMethod))}${data.paymentAlias ? ` · Alias: ${escapeHtml(data.paymentAlias)}` : ""}</span>
                <span>Punto interno: ${escapeHtml(data.meeting || "a confirmar")}</span>
                <em>${escapeHtml(reservationStatus(data))}${data.uid ? " · con cuenta" : ""}</em>
            `);
            if (data.deposit === "received") {
                const badge = document.createElement("span");
                badge.className = "deposit-received";
                badge.textContent = "Seña recibida";
                card.appendChild(badge);
            } else if (data.status !== "cancelled") {
                card.appendChild(actionButton("Registrar seña recibida", () => runAdminAction(
                    () => confirmManualDeposit(state, item.id),
                    "Seña registrada. Reserva confirmada y cupos actualizados cuando corresponde."
                )));
            }
            if(data.status!=="cancelled"){
                card.appendChild(actionButton("Cancelar reserva",async()=>{if(await window.PWADialogs.confirm("¿Cancelar esta reserva? Se liberarán los cupos contabilizados. No hay reintegro automático."))runAdminAction(()=>changeReservation(state,item.id,{cancel:true}),"Reserva cancelada.");}));
                card.appendChild(actionButton("Reprogramar",()=>{
                    if(card.querySelector(".reschedule-editor"))return;
                    const wrap=document.createElement("div");wrap.className="reschedule-editor";const select=document.createElement("select");select.setAttribute("aria-label","Nueva salida");const placeholder=new Option("Elegí otra salida","");placeholder.disabled=true;placeholder.selected=true;select.add(placeholder);
                    const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Cordoba",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
                    for(const a of state.agendaItems||[]){if(a.id!==data.agendaId&&a.published!==false&&a.date>=today)select.add(new Option([a.tour,a.date,a.time].filter(Boolean).join(" · "),a.id));}
                    wrap.append(select,actionButton("Guardar cambio",async()=>{if(select.value&&await window.PWADialogs.confirm("¿Mover la reserva? El importe anterior se conserva; coordiná cualquier diferencia manualmente."))runAdminAction(()=>changeReservation(state,item.id,{targetId:select.value}),"Reserva reprogramada.");}),actionButton("Cerrar",()=>wrap.remove()));card.append(wrap);
                }));
            }
            container.appendChild(foldCard(card,item.id,{status:reservationStatus(data),tour:data.tour||"Sin recorrido",payment:paymentLabel(data.paymentMethod).replace("Pago: ",""),date:!/^\d{4}-\d{2}-\d{2}$/.test(data.date||"")?"A coordinar":data.date>=adminToday()?"Próximas":"Pasadas"},data.date||""));
        });
        mountList(container,{selector:".admin-record",filters:{"status":"Estado","tour":"Recorrido","payment":"Pago","date":"Fecha"},sort:true,size:8,mobileSize:4});
    }, error => handleAdminSnapshotError("admin-registrations-list", "No se pudieron leer las inscripciones.", error));
}

function subscribeUsers() {
    const { collection, onSnapshot, orderBy, query } = state.firestore;
    const usersQuery = query(collection(state.db, "users"), orderBy("createdAt", "desc"));

    return onSnapshot(usersQuery, snapshot => {
        const container = document.getElementById("admin-users-list");
        if (!container) return;
        container.innerHTML = "";

        if (snapshot.empty) {
            renderEmpty(container, "Todavía no hay usuarios registrados.");
            mountList(container,{selector:".admin-record",filters:{"city":"Ciudad"},sort:true,size:8,mobileSize:4});
            return;
        }

        snapshot.docs.forEach(item => {
            const data = item.data();
            const card = adminCard(`
                <strong>${escapeHtml(data.name || "Sin nombre")}</strong>
                <span>${escapeHtml(data.email || "")}${data.phone ? ` · ${escapeHtml(data.phone)}` : ""}</span>
                <span>${data.city ? escapeHtml(data.city) : "Ciudad no indicada"}</span>
                <em>${data.lastLoginAt ? "Activo recientemente" : "Nuevo"}</em>
            `);
            container.appendChild(foldCard(card,item.id,{city:data.city||"Sin ciudad"},data.name||""));
        });
        mountList(container,{selector:".admin-record",filters:{"city":"Ciudad"},sort:true,size:8,mobileSize:4});
    }, error => handleAdminSnapshotError("admin-users-list", "No se pudieron leer los usuarios.", error));
}

async function loadPaymentConfig() {
    const { doc, getDoc } = state.firestore;

    try {
        const snap = await getDoc(doc(state.db, "siteConfig", "payment"));
        if (!snap.exists()) return;
        const data = snap.data();
        document.getElementById("payment-details-admin").value = data.details || "";
        document.getElementById("payment-link-admin").value = data.link || "";
        document.getElementById("payment-label-admin").value = data.label || "";
    } catch (error) {
        console.warn("No se pudieron leer los datos de seña.", error);
        setText("payment-feedback", getFirestoreMessage(error, "No se pudieron leer los datos de seña."));
    }
}

function fillAgendaForm(id, data) {
    document.getElementById("agenda-id").value = id;
    document.getElementById("agenda-tour").value = data.tour || "";
    document.getElementById("agenda-date").value = data.date || "";
    document.getElementById("agenda-time").value = data.time || "";
    document.getElementById("agenda-duration").value = data.duration || "";
    document.getElementById("agenda-price").value = data.price || "";
    document.getElementById("agenda-capacity").value = data.capacity || "";
    document.getElementById("agenda-booked").value = data.booked || "0";
    document.getElementById("agenda-meeting").value = data.meeting || "";
    document.getElementById("agenda-published").checked = data.published !== false;
    openForm("agenda-form");
}

function adminCard(html) {
    const card = document.createElement("article");
    card.className = "admin-card";
    card.innerHTML = html;
    return card;
}

function renderEmpty(container, message) {
    if (!container) return;
    const card = adminCard(`<span>${escapeHtml(message)}</span>`);
    card.classList.add("admin-card--empty");
    container.appendChild(card);
}

async function runAdminAction(action, successMessage) {
    try {
        setText("admin-session-feedback", "Aplicando cambio...");
        await action();
        setText("admin-session-feedback", successMessage);
    } catch (error) {
        console.warn("No se pudo completar la acción del panel.", error);
        setText("admin-session-feedback", getFirestoreMessage(error, "No se pudo completar la acción."));
    }
}

function handleAdminSnapshotError(containerId, message, error) {
    console.warn(message, error);
    const container = document.getElementById(containerId);
    if (container) {
        clearList(containerId);
        container.innerHTML = "";
        renderEmpty(container, getFirestoreMessage(error, message));
    }
    setText("admin-session-feedback", getFirestoreMessage(error, message));
}

function actionButton(label, onClick) {
    const button = document.createElement("button");
    button.className = "site-button site-button--small site-button--light";
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", onClick);
    return button;
}

function getValue(id) {
    return document.getElementById(id)?.value.trim() || "";
}

function normalizeEmail(value) {
    return String(value || "").trim().toLowerCase();
}

function parseCsvBoolean(value) {
    const normalized = String(value || "").trim().toLowerCase();
    return !["false", "falso", "0", "no", "oculto", "oculta"].includes(normalized);
}

function paymentLabel(value) {
    if (value === "cash") return "Pago: efectivo";
    if (value === "transfer") return "Pago: transferencia";
    return "Pago: no especificado";
}

function setText(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
}

function escapeHtml(value) {
    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

function getFirebaseMessage(error) {
    const code = error?.code || "";
    if (code.includes("auth/invalid-credential") || code.includes("auth/wrong-password")) return "La cuenta admin existe, pero esa contraseña no coincide. Usá Crear o recuperar contraseña.";
    if (code.includes("auth/user-not-found")) return "No existe un usuario de Firebase Auth con ese email.";
    if (code.includes("auth/user-disabled")) return "Ese usuario está deshabilitado en Firebase Auth.";
    if (code.includes("auth/invalid-email")) return "El email no tiene un formato válido.";
    if (code.includes("auth/too-many-requests")) return "Firebase bloqueó temporalmente el acceso por demasiados intentos. Probá más tarde o recuperá la contraseña.";
    if (code.includes("auth/network-request-failed")) return "No hay conexión con Firebase.";
    if (code.includes("auth/operation-not-allowed")) return "Activá Email/Password en Firebase Authentication.";
    return "No se pudo ingresar.";
}

function getFirestoreMessage(error, fallback) {
    const code = error?.code || "";
    if (code.includes("permission-denied")) return "Firebase no dio permiso para esta acción. Revisá que hayas iniciado sesión como Ignacio y que las reglas estén publicadas.";
    if (code.includes("failed-precondition")) return "Firebase necesita un índice para esta consulta o tiene una condición pendiente.";
    if (code.includes("unavailable")) return "Firebase no está disponible ahora. Probá de nuevo en unos minutos.";
    if (code.includes("not-found")) return "Ese registro ya no existe.";
    return error?.message && !code ? error.message : fallback;
}
function adminToday(){return new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Cordoba",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());}
function openForm(id){const form=document.getElementById(id);const details=form.closest("details");if(details)details.open=true;form.scrollIntoView({block:"start",behavior:"smooth"});}

async function exportReservations(){
    const button=document.getElementById("admin-export-reservations"), feedback=document.getElementById("admin-export-feedback");
    const user=state.auth?.currentUser;
    const authorized=()=>isAdminUser(state.auth?.currentUser)&&state.auth.currentUser.uid===user?.uid;
    if(!authorized()||button.disabled)return;
    button.disabled=true;
    try{
        if(!await window.PWADialogs.confirm("El archivo contiene datos personales de clientes. Guardalo en un lugar privado. ¿Descargar todas las reservas?"))return;
        if(!authorized())throw Error("La sesión cambió.");
        const {collection,getDocsFromServer}=state.firestore;
        const snapshot=await getDocsFromServer(collection(state.db,"registrations"));
        if(!authorized())throw Error("La sesión cambió.");
        if(snapshot.metadata?.fromCache!==false || snapshot.metadata.hasPendingWrites)throw Error("No se pudo confirmar el estado del servidor.");
        const rows=snapshot.docs.map(backupRow);
        const payload={format:"mago-tours-reservations-backup",version:1,exportedAt:new Date().toISOString(),reservations:rows};
        const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"})),link=document.createElement("a");
        link.href=url;link.download="reservas-"+new Date().toISOString().slice(0,10)+".json";document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
        feedback.textContent="Archivo preparado: "+rows.length+" reservas. Guardalo de forma privada.";
    }catch(error){feedback.textContent="No se pudo exportar. Comprobá la sesión y la conexión al servidor.";}
    finally{button.disabled=false;}
}

async function reviewReservations(event) {
    const input=event.target, file=input.files[0], user=state.auth?.currentUser;
    const authorized=()=>isAdminUser(state.auth?.currentUser) && state.auth.currentUser.uid===user?.uid;
    const feedback=document.getElementById('admin-export-feedback');
    input.value='';
    if (!file || !authorized()) return;
    input.disabled=true;
    try {
        let rows;
        try { rows=parseReservations(JSON.parse(await file.text())); }
        catch { feedback.textContent='Copia inválida. No se modificaron reservas.'; return; }
        if (!authorized()) return;
        const {collection,getDocsFromServer}=state.firestore;
        const [live,agenda]=await Promise.all(['registrations','agenda'].map(key=>getDocsFromServer(collection(state.db,key))));
        if (!authorized() || [live,agenda].some(s=>s.metadata?.fromCache!==false || s.metadata.hasPendingWrites)) throw Error();
        const result=reconcile(rows,new Map(live.docs.map(d=>[d.id,backupRow(d)])),new Map(agenda.docs.map(d=>[d.id,d.data()])));
        const summary=`Coinciden ${result.unchanged}. Conflictos ${result.conflicts}. Faltan ${result.missing.length}. Revisión manual ${result.review}. Salidas sin cupo verificable ${result.noCapacity}.`;
        feedback.textContent=summary+' No se realizaron cambios.';
        const n=result.candidates.length;
        if (!n || n>400 || result.conflicts || result.review) {
            if (result.missing.length) feedback.textContent+=' Revisá la conciliación antes de restaurar. No se ajustan señas ni cupos automáticamente.';
            return;
        }
        if (!await window.PWADialogs.confirm(summary+` ¿Crear ${n} reservas pendientes sin cuenta, salida ni seña? No se reemplazan datos. Cancelá para exportar una copia previa.`)) return;
        await restorePending(state,result.candidates,authorized);
        if (authorized()) feedback.textContent=`Servidor confirmado. Se recuperaron ${n} reservas pendientes.`;
    } catch {
        if (authorized()) feedback.textContent='No se pudo confirmar la operación. Verificá la sesión, la conexión y las reservas antes de reintentar.';
    } finally { input.disabled=false; }
}
