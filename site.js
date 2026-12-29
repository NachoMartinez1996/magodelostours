import { mountList,safeStars } from "./list-ui.js";
import { fallbackAgenda, fallbackReviews, firebaseConfig } from "./firebase-config.js";
import { initAuthSystem } from "./auth-system.js";
import { isAdminUser } from "./firebase-config.js";
import { guestScope, scopeFor, makeReservation, canSee, pendingFor, readReservations, saveReservation, removeReservation, syncRegistration, withDeadline } from "./reservation-sync.js";
import { DEFAULT_TOURS, DEFAULT_RATES, validRates, safeImage } from "./catalog-data.js";

const WHATSAPP_PHONE = "5493413504208";
const FIREBASE_VERSION = "12.14.0";
const SHARE_URL = "https://nachomartinez1996.github.io/magodelostours/";
let PRICE_BY_DURATION = structuredClone(DEFAULT_RATES);

const state = {
    app: null,
    analytics: null,
    auth: null,
    db: null,
    firestore: null,
    authFns: null,
    user: null,
    firebaseReady: false,
    authResolved: false
};

let authUI = null;

// Map of tour title -> { description, duration }
let toursMap = {};
let pendingBooking = null;
let currentProfile = null;
let guest = guestScope();
const currentScope = () => scopeFor(state.user, guest);
let sessionEpoch = 0, bookingBusy = false, syncJob = null, sentReference = null;
const ownSession = (scope, epoch) => currentScope() === scope && sessionEpoch === epoch;
function clearPrivateBookingUI() {
    pendingBooking = null; currentProfile = null; sentReference=null;
    closeBookingModal(); closeLocalReservationsModal();
    resetBookingContext();
    for (const id of ["booking-name","booking-email","booking-phone","booking-message","review-name","review-text","suggestion-name","suggestion-email","suggestion-message"]) {
        const el=document.getElementById(id); if(el) el.value="";
    }
    for (const id of ["confirm-name","confirm-email","confirm-phone","confirm-message","sent-message","local-reservations-list"]) setText(id,"");
    for (const id of ["booking-sent-email","booking-sent-wa"]) {const el=document.getElementById(id);if(el){el.hidden=true;el.removeAttribute("href");}}
}
function statusText(message) { setText("booking-sync-status", message); }
async function refreshSyncStatus() {
    const scope=currentScope(), epoch=sessionEpoch;
    try {
        const records=await readReservations();
        if(!ownSession(scope,epoch)) return;
        const pending=pendingFor(records,scope);
        const synced=records.filter(r=>r.schema===2&&canSee(r,scope)&&r.syncStatus==="synced").sort((a,b)=>String(b.syncedAt).localeCompare(String(a.syncedAt)));
        statusText(pending.length ? pending.length+" reserva(s) guardada(s) en este dispositivo, pendientes de confirmación en la nube." : synced.length ? "Solicitudes locales confirmadas por la nube. Última recepción: "+new Date(synced[0].syncedAt).toLocaleString("es-AR") : "No hay solicitudes locales pendientes de sincronización.");
    } catch { if(ownSession(scope,epoch)) statusText("No se pudo comprobar el archivo local. No se descartaron datos; volvé a intentar."); }
}
async function flushBookings() {
    if(syncJob || !navigator.onLine || !state.authResolved) return syncJob;
    const scope=currentScope(), epoch=sessionEpoch;
    syncJob=(async()=>{
        try {
            const rows=pendingFor(await readReservations(),scope);
            for(const row of rows) {
                if(!ownSession(scope,epoch)) break;
                try {
                    await withDeadline(syncRegistration(state,row,()=>ownSession(scope,epoch),isAdminUser(state.user)));
                    // A completed request always stays bound to the original recorded owner.
                    await saveReservation({...row,syncStatus:"synced",syncedAt:new Date().toISOString()});
                    if(ownSession(scope,epoch)&&sentReference===row.id)setText("sent-message","Solicitud recibida en la nube. Esto no confirma el cupo; coordiná fecha y seña por los canales habituales.");
                } catch {
                    if(ownSession(scope,epoch)) statusText("Hay reservas guardadas localmente cuya recepción no se pudo confirmar. Podés reintentar sin generar otra solicitud.");
                    break;
                }
            }
        } catch { if(ownSession(scope,epoch)) statusText("No se pudo leer el archivo local. No se eliminaron reservas."); }
        finally { syncJob=null; if(ownSession(scope,epoch)) {void refreshSyncStatus(); if(!document.getElementById("local-reservations-modal")?.hidden) void populateLocalReservations();} else if(navigator.onLine)void flushBookings(); }
    })();
    return syncJob;
}

initViews();
initPwaInstallPrompt();
registerServiceWorker();
initForms();
initShareTools();
restorePublicData();
const gallery=document.querySelector(".gallery-grid");if(gallery)mountList(gallery,{selector:"img",search:false,size:6,mobileSize:3});
initFirebase();
    window.addEventListener("online",()=>{void initFirebase();void flushBookings();});
    document.addEventListener("visibilitychange",()=>{if(!document.hidden&&navigator.onLine){void initFirebase();void flushBookings();}});

function initViews() {
    const views = Array.from(document.querySelectorAll("[data-view]"));
    const links = Array.from(document.querySelectorAll("[data-view-link]"));

    const showView = viewName => {
        const target = views.find(view => view.dataset.view === viewName) || views[0];
        if (!target) return;

        views.forEach(view => {
            view.classList.toggle("is-active", view === target);
        });

        links.forEach(link => {
            const active = link.dataset.viewLink === target.dataset.view;
            link.classList.toggle("is-active", active);
            if (link.closest("nav")) { if (active) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current"); }
        });

        document.body.dataset.currentView = target.dataset.view;
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    links.forEach(link => {
        link.addEventListener("click", event => {
            event.preventDefault();
            const viewName = link.dataset.viewLink;
            history.pushState(null, "", `#${viewName}`);
            showView(viewName);
        });
    });

    window.addEventListener("popstate", () => {
        showView(getHashView());
    });

    showView(getHashView());
}

function getHashView() {
    return window.location.hash.replace("#", "") || "inicio";
}

let deferredInstallPrompt = null;

function initPwaInstallPrompt() {
    const installButton = document.getElementById("install-app-btn");
    if (!installButton) return;

    const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;
    if (isStandalone) {
        installButton.hidden = true;
        return;
    }

    window.addEventListener("beforeinstallprompt", event => {
        event.preventDefault();
        deferredInstallPrompt = event;
        installButton.hidden = false;
    });

    installButton.addEventListener("click", async () => {
        if (!deferredInstallPrompt) return;

        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        installButton.hidden = true;
    });

    window.addEventListener("appinstalled", () => {
        deferredInstallPrompt = null;
        installButton.hidden = true;
    });
}

function registerServiceWorker() {
    const status=()=>setText("connection-status",navigator.onLine?"En línea":"Sin conexión");status();window.addEventListener("online",status);window.addEventListener("offline",status);
    if (!("serviceWorker" in navigator) || window.location.protocol === "file:") return;
    document.getElementById("check-update")?.addEventListener("click",async()=>{try{const reg=await navigator.serviceWorker.getRegistration("./");if(!reg)return;const offered=await PWALatest.check(reg);if(offered&&await window.PWADialogs.confirm("¿Instalar la última versión comprobada? Guardá primero cualquier formulario pendiente.",{title:"Actualizar aplicación",accept:"Actualizar",cancel:"Más tarde"})){const latest=await PWALatest.check(reg);if(latest!==offered){setText("version-feedback","La versión pendiente cambió. Revisá sus novedades.");return;}offered.postMessage({type:"SKIP_WAITING"});setText("version-feedback","Aplicando actualización…");}else if(!offered)setText("version-feedback","Ya tenés la última publicación comprobada.");}catch{setText("version-feedback","No se pudo comprobar.");}});
    let controlled=Boolean(navigator.serviceWorker.controller);navigator.serviceWorker.addEventListener("controllerchange",()=>{if(controlled)location.reload();controlled=true;});

    window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"}).catch(error => {
            console.warn("No se pudo registrar el service worker.", error);
        });
    });
}

function initShareTools() {
    const input = document.getElementById("share-link-input");
    const copyButton = document.getElementById("copy-share-link");
    const shareButton = document.getElementById("native-share-link");
    const message = "¡Descubrí Rosario con otros ojos! Te invito a conocer El Mago de los Tours, recorridos guiados por la ciudad.";
    if (input) input.value = SHARE_URL;
    copyButton?.addEventListener("click", () => copyShareUrl(input));
    shareButton?.addEventListener("click", async () => {
        if (!navigator.share) { await copyShareUrl(input, message + "\n" + SHARE_URL); return; }
        try {
            await navigator.share({ title: "El Mago de los Tours", text: message, url: SHARE_URL });
            setText("share-feedback", "Listo, enlace compartido.");
        } catch (error) {
            if (error?.name !== "AbortError") await copyShareUrl(input, message + "\n" + SHARE_URL);
        }
    });
}

async function copyShareUrl(input, value = SHARE_URL) {
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(value);
        } else { throw new Error("Portapapeles no disponible"); }
        setText("share-feedback", value === SHARE_URL ? "Enlace copiado." : "Mensaje y enlace copiados.");
    } catch (error) {
        const temp = document.createElement("textarea");
        temp.value = value;
        temp.style.cssText = "position:fixed;left:0;top:0;opacity:0";
        document.body.appendChild(temp); temp.focus(); temp.select();
        let ok = false;
        try { ok = document.execCommand("copy"); } catch {}
        temp.remove();
        if (!ok && input) { input.focus(); input.select(); }
        setText("share-feedback", ok ? (value === SHARE_URL ? "Enlace copiado." : "Mensaje y enlace copiados.") : "No pude copiar automáticamente. El enlace quedó seleccionado.");
    }
}

function initForms() {
    const bookingForm = document.getElementById("booking-form");
    const suggestionForm = document.getElementById("suggestion-form");
    const reviewForm = document.getElementById("review-form");

    if (bookingForm && bookingForm.parentElement !== document.body) {
        document.body.appendChild(bookingForm);
    }

    bookingForm?.addEventListener("submit", handleBookingSubmit);
    suggestionForm?.addEventListener("submit", handleSuggestionSubmit);
    reviewForm?.addEventListener("submit", handleReviewSubmit);

    authUI = initAuthSystem({
        getState: () => state,
        getValue,
        setText,
        normalizeEmail,
        getFirebaseMessage,
        escapeHtml,
        initPasswordToggles,
        onProfileLoaded: autofillFromProfile
    });

    // Populate duration select from PRICE_BY_DURATION
    const durationSelect = document.getElementById("booking-duration");
    if (durationSelect) {
        Object.keys(PRICE_BY_DURATION).forEach(key => {
            const prices = PRICE_BY_DURATION[key];
            const opt = new Option(key, key);
            // store a human-readable price on the option for parsing
            opt.dataset.price = `$${prices.ars} ARS`;
            durationSelect.add(opt);
        });
        durationSelect.addEventListener('change', () => {
            updateBookingPriceUI();
            updatePaymentInfo();
        });
    }

    // Price display/update handlers for the booking form
    const peopleInput = document.getElementById("booking-people");
    const paymentSelect = document.getElementById("booking-payment");

    if (peopleInput) {
        peopleInput.addEventListener("input", () => {
            updateBookingPriceUI();
            updatePaymentInfo();
        });
        peopleInput.addEventListener("change", () => {
            updateBookingPriceUI();
            updatePaymentInfo();
        });
    }

    paymentSelect?.addEventListener("change", updatePaymentInfo);

    document.getElementById("booking-modal-close")?.addEventListener("click", closeBookingModal);
    document.getElementById("booking-modal-backdrop")?.addEventListener("click", () => {
        closeBookingModal();
        closeLocalReservationsModal();
    });
    window.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            closeBookingModal();
            closeLocalReservationsModal();
        }
    });

    // Build map of tours (title -> description, duration) from the Recorridos cards
    buildToursMap();

    // Make 'Reservar' buttons inside tour cards open the booking flow (instead of direct WhatsApp)
    document.getElementById("tour-grid")?.addEventListener("click", e=>{const btn=e.target.closest("[data-reserve-tour]");if(btn){e.preventDefault();showBookingForTour(btn.dataset.reserveTour,btn.dataset.tourMeeting||"");}});

    // Confirmation dialog buttons inside booking form
    document.getElementById("booking-confirm-email")?.addEventListener("click", async () => {
        const btn = document.getElementById("booking-confirm-email");
        if (btn) btn.disabled = true;
        try {
            await confirmReservationByEmail();
        } finally {
            if (btn) btn.disabled = false;
        }
    });

    document.getElementById("booking-confirm-wa")?.addEventListener("click", async () => {
        const btn = document.getElementById("booking-confirm-wa");
        if (btn) btn.disabled = true;
        try {
            await confirmReservationByWhatsApp();
        } finally {
            if (btn) btn.disabled = false;
        }
    });

    document.getElementById("booking-confirm-cancel")?.addEventListener("click", () => {
        if(bookingBusy)return; pendingBooking=null;
        const fields = document.getElementById("booking-fields");
        const conf = document.getElementById("booking-confirmation");
        if (conf) conf.hidden = true;
        if (fields) fields.hidden = false;
    });
    // Close the 'sent' panel inside modal when user clicks close
    document.getElementById("booking-sent-close")?.addEventListener("click", () => {
        const sent = document.getElementById("booking-sent");
        if (sent) sent.hidden = true;
        resetBookingContext();
        closeBookingModal();
    });
    document.getElementById("booking-sync-retry")?.addEventListener("click",()=>{void initFirebase();void flushBookings();});
    void refreshSyncStatus();
    // Open local reservations listing (session scoped)
    document.getElementById("view-local-reservations")?.addEventListener("click", () => {
        openLocalReservationsModal();
    });
    document.getElementById("local-reservations-close")?.addEventListener("click", () => {
        closeLocalReservationsModal();
    });
}

function publicSave(key,value){try{localStorage.setItem("mago-public-"+key,JSON.stringify(value));}catch{}}
function publicRead(key,fallback){try{return JSON.parse(localStorage.getItem("mago-public-"+key)||"null")??fallback;}catch{return fallback;}}
function renderCatalog(tours){
const grid=document.getElementById("tour-grid");if(!grid)return;
const active=tours.filter(t=>t.published!==false);
grid.innerHTML=active.map(t=>`<article class="tour-card"><img loading="lazy" decoding="async" src="${escapeHtml(safeImage(t.image))}" alt="${escapeHtml(t.alt||t.title)}"><div class="tour-card__body"><p class="tour-card__tag">${escapeHtml(t.category)}</p><h3>${escapeHtml(t.title)}</h3><p>${escapeHtml(t.description)}</p><span>Tiempo estimado: ${escapeHtml(t.duration)}</span><div class="tour-card__actions"><button type="button" class="site-button site-button--small" data-reserve-tour="${escapeHtml(t.title)}" data-tour-meeting="${escapeHtml(t.meeting)}">Reservar</button></div></div></article>`).join("")||"<p>No hay recorridos publicados.</p>";
setText("tour-count",String(active.length));buildToursMap();[...grid.querySelectorAll(".tour-card")].forEach((n,i)=>{n.dataset.category=active[i].category||"";n.dataset.duration=active[i].duration||"";n.dataset.sort=active[i].title||"";});mountList(grid,{filters:{category:"Categoría",duration:"Duración"},sort:true,placeholder:"Nombre, barrio o tema",size:6,mobileSize:3});}
function applyRates(rates){if(!validRates(rates))return;PRICE_BY_DURATION=rates;const select=document.getElementById("booking-duration");if(select&&!document.getElementById("booking-agenda-id")?.value){for(const option of select.options)if(rates[option.value])option.dataset.price="$"+rates[option.value].ars+" ARS";updateBookingPriceUI();}}
function restorePublicData(){renderCatalog(publicRead("catalog",DEFAULT_TOURS));applyRates(publicRead("rates",DEFAULT_RATES));const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Cordoba",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());const agenda=publicRead("agenda",[]).filter(x=>!x.date||x.date>=today);renderAgenda(agenda.length?agenda:fallbackAgenda);renderReviews(publicRead("reviews",fallbackReviews));}
function subscribePublicSettings(){const {doc,onSnapshot}=state.firestore;for(const [key,apply] of [["catalog",renderCatalog],["rates",applyRates]])onSnapshot(doc(state.db,"siteConfig",key),snap=>{if(!snap.exists())return;const value=snap.data()[key==="catalog"?"tours":"rates"];if(key==="catalog"?Array.isArray(value):validRates(value)){publicSave(key,value);apply(value);}},e=>console.warn("Configuración no disponible",key,e));}
function buildToursMap() {
    toursMap = {};
    document.querySelectorAll('.tour-card').forEach(card => {
        const body = card.querySelector('.tour-card__body') || card;
        const titleEl = body.querySelector('h3');
        const descEl = body.querySelector('p:not(.tour-card__tag)');
        const spans = Array.from(body.querySelectorAll('span'));
        const title = titleEl?.textContent?.trim() || null;
        if (!title) return;

        // Find the span that contains 'Tiempo estimado'
        const timeSpan = spans.find(s => /tiempo estimado/i.test(s.textContent || ''));
        const durationText = timeSpan ? timeSpan.textContent.replace(/Tiempo estimado:\s*/i, '').trim() : '';

        toursMap[title] = {
            description: descEl?.textContent?.trim() || '',
            duration: durationText,
            meeting: body.querySelector("[data-tour-meeting]")?.dataset.tourMeeting || ""
        };
    });
}

function normalizeDurationString(text) {
    if (!text) return '';
    const s = String(text).toLowerCase();
    if (s.includes('hora y media') || s.includes('1 hora y media') || s.includes('una hora y media')) return '1 hora y media';
    if (s.includes('dos') || s.includes('2 horas') || s.includes('2 hora')) return '2 horas';
    if (s.includes('hora')) return '1 hora';
    return text;
}

function handleTourSelection(tour, options = {}) {
    const descEl = document.getElementById('booking-tour-description');
    const bookingFields = document.getElementById('booking-fields');
    const selectedTour = document.getElementById("booking-selected-tour");
    const tourInput = document.getElementById("booking-tour");
    const durationInput = document.getElementById("booking-duration");
    const meetingInput = document.getElementById("booking-meeting");
    const priceInput = document.getElementById("booking-price");

    if (!tour) {
        if (selectedTour) selectedTour.hidden = true;
        if (descEl) descEl.hidden = true;
        if (bookingFields) bookingFields.hidden = true;
        return;
    }

    const info = toursMap[tour] || {};
    const meeting = options.meeting ?? meetingInput?.value ?? info.meeting ?? "";
    const duration = normalizeDurationString(options.duration || info.duration || "");
    const price = options.price || "";

    if (tourInput) tourInput.value = tour;
    if (meetingInput) meetingInput.value = meeting;
    if (durationInput) durationInput.value = duration;
    if (priceInput) priceInput.value = price;

    if (selectedTour) {
        selectedTour.textContent = duration
            ? `${tour} · Tiempo estimado: ${duration}`
            : tour;
        selectedTour.hidden = false;
    }

    if (descEl) {
        if (info.description) {
            descEl.textContent = info.description;
            descEl.hidden = false;
        } else {
            descEl.hidden = true;
        }
    }

    if (bookingFields) bookingFields.hidden = false;

    updateBookingPriceUI();
    updatePaymentInfo();

    // focus name field for convenience
    document.getElementById('booking-name')?.focus();
}

function showBookingForTour(tour, meeting = "") {
    const bookingTour = document.getElementById('booking-tour');
    if (!bookingTour) return;

    openBookingModal();
    resetBookingContext();
    handleTourSelection(tour, { meeting });
}

function openBookingModal() {
    const form = document.getElementById("booking-form");
    const backdrop = document.getElementById("booking-modal-backdrop");
    if (!form || !backdrop) return;

    backdrop.hidden = false;
    form.hidden = false;
    form.classList.add("is-open");
    document.body.classList.add("booking-modal-open");
}

function closeBookingModal() {
    const form = document.getElementById("booking-form");
    const backdrop = document.getElementById("booking-modal-backdrop");
    if (!form || !backdrop || form.hidden) return;

    form.classList.remove("is-open");
    form.hidden = true;
    backdrop.hidden = true;
    document.body.classList.remove("booking-modal-open");
}

function resetBookingContext() {
    pendingBooking = null; sentReference=null;
    for(const id of ["booking-confirm-email","booking-confirm-wa"]){const b=document.getElementById(id);if(b)b.disabled=false;}
    document.getElementById("booking-form")?.reset();
    if (state.user) autofillFromProfile(state.user, currentProfile);
    const durationOptions = document.getElementById("booking-duration");
    if (durationOptions) {
        for (const option of [...durationOptions.options]) {
            if (option.value && !PRICE_BY_DURATION[option.value]) option.remove();
            else if (PRICE_BY_DURATION[option.value]) { option.text = option.value; option.dataset.price = "$" + PRICE_BY_DURATION[option.value].ars + " ARS"; }
        }
    }
    const fields = document.getElementById("booking-fields");
    if (fields) fields.hidden = true;
    const description = document.getElementById("booking-tour-description");
    if (description) description.hidden = true;
    const agendaInput = document.getElementById("booking-agenda-id");
    const meetingInput = document.getElementById("booking-meeting");
    const tourInput = document.getElementById("booking-tour");
    const durationInput = document.getElementById("booking-duration");
    const priceInput = document.getElementById("booking-price");
    const selectedTour = document.getElementById("booking-selected-tour");
    if (agendaInput) agendaInput.value = "";
    if (meetingInput) meetingInput.value = "";
    if (tourInput) tourInput.value = "";
    if (durationInput) durationInput.value = "";
    if (priceInput) priceInput.value = "";
    if (selectedTour) selectedTour.hidden = true;
    setText("selected-agenda-feedback", "");
    setText("form-feedback", "");
    updateBookingPriceUI();
    updatePaymentInfo();

    // ensure confirmation block hidden when resetting
    const conf = document.getElementById("booking-confirmation");
    if (conf) conf.hidden = true;

    // ensure sent panel hidden when resetting
    const sent = document.getElementById("booking-sent");
    if (sent) sent.hidden = true;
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

async function initFirebase() {
    if (initFirebase.loading || state.firebaseReady) return;
    initFirebase.loading = true;
    try {
        const [appMod, authMod, firestoreMod] = await Promise.all([
            import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`),
            import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-auth.js`),
            import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`)
        ]);

        state.app = appMod.initializeApp(firebaseConfig);
        state.auth = authMod.getAuth(state.app);
        try { await authMod.setPersistence(state.auth,authMod.browserLocalPersistence); }
        catch (error) {
            console.warn("Persistencia de sesión limitada",error);
            if(!document.getElementById("auth-persistence-warning")){
                const warning=document.createElement("p");warning.id="auth-persistence-warning";warning.setAttribute("role","status");warning.textContent="El navegador limita la sesión guardada. Es posible que debas ingresar nuevamente al cerrar la aplicación.";
                const anchor=document.getElementById("auth-status");
                if(anchor?.parentElement)anchor.parentElement.append(warning);else document.body.append(warning);
            }
        }
        state.db = firestoreMod.getFirestore(state.app);
        state.firestore = firestoreMod;
        state.authFns = authMod;
        state.firebaseReady = true;

        import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-analytics.js`).then(async m=>{if(await m.isSupported())state.analytics=m.getAnalytics(state.app);}).catch(()=>{});

        authMod.onAuthStateChanged(state.auth, user => {
            const changed=(state.user?.uid||null)!==(user?.uid||null);
            if(changed){ sessionEpoch++; clearPrivateBookingUI();
                // A guest tab is not an account; discard only its session identifier, not its saved records.
                guest=guestScope(undefined,true);
            }
            state.user = user;
            state.authResolved = true;
            authUI?.updateAuthUI(user);
            autofillFromProfile(user);
            void refreshSyncStatus(); void flushBookings();
        });

        subscribePublicSettings();
        subscribeAgenda();
        subscribeReviews();
        loadPaymentConfig();
    } catch (error) {
        console.warn("Firebase no está disponible. La página conserva las funciones públicas.", error);
        restorePublicData();
        const authStatus = document.getElementById("auth-status");
        if (authStatus) authStatus.textContent = "No se pudo iniciar Firebase (" + (error.code || error.message || "sin detalle") + ").";
    } finally { initFirebase.loading = false; }
}

async function handleBookingSubmit(event) {
    event.preventDefault();

    const feedback = document.getElementById("form-feedback");
    const priceDetails = getBookingPriceDetails();
    const people = Math.max(1, Number(getValue("booking-people") || 1));
    const payload = {
        name: getValue("booking-name"),
        email: getValue("booking-email"),
        phone: getValue("booking-phone"),
        tour: getValue("booking-tour"),
        agendaId: getValue("booking-agenda-id"),
        meeting: getValue("booking-meeting"),
        date: getValue("booking-date") || "A coordinar",
        people,
        duration: getValue("booking-duration"),
        paymentMethod: "to_coord",
        paymentAlias: "",
        meetingDelivery: "after_receipt",
        pricePerPerson: priceDetails.pricePerPerson,
        priceTotal: priceDetails.total,
        priceLabel: priceDetails.label,
        source: getValue("booking-agenda-id") ? "agenda" : "recorrido",
        message: getValue("booking-message"),
        uid: state.user?.uid || null
    };

    if (!payload.name || !payload.email || !payload.phone) {
        feedback.textContent = "Completá nombre, email y WhatsApp.";
        return;
    }

    // Save pending booking and show confirmation summary inside modal
    pendingBooking = makeReservation(payload,currentScope());
    setText("booking-confirm-feedback",state.authResolved ? "" : "Sin sesión comprobada: la solicitud quedará como invitado de esta pestaña, sin vincularse a una cuenta.");

    setText("confirm-tour", payload.tour || "Recorrido a confirmar");
    setText("confirm-description", toursMap[payload.tour]?.description || "");
    setText("confirm-date", payload.date || "A coordinar");
    setText("confirm-people", String(payload.people));
    setText("confirm-duration", payload.duration || "");
    if (priceDetails.pricePerPerson) {
        const multi = buildMultiCurrencyDisplay(priceDetails, people);
        setText("confirm-price-per", multi.perText);
        setText("confirm-price-total", multi.totalText);
    } else {
        setText("confirm-price-per", priceDetails.label || "Precio a confirmar");
        setText("confirm-price-total", "");
    }
    setText("confirm-name", payload.name);
    setText("confirm-email", payload.email);
    setText("confirm-phone", payload.phone);
    setText("confirm-message", payload.message || "");

    const fields = document.getElementById("booking-fields");
    const conf = document.getElementById("booking-confirmation");
    if (fields) fields.hidden = true;
    if (conf) conf.hidden = false;
    feedback.textContent = "";
}

async function confirmReservation(channel) {
    if (!pendingBooking || bookingBusy) return;
    const booking=pendingBooking, scope=booking.scope, epoch=sessionEpoch;
    if (!ownSession(scope,epoch)) return;
    bookingBusy=true;
    const buttons=["booking-confirm-email","booking-confirm-wa","booking-confirm-cancel"].map(id=>document.getElementById(id));
    buttons.forEach(b=>{if(b)b.disabled=true;});
    try {
        await saveReservation(booking);
        if(!ownSession(scope,epoch)||pendingBooking!==booking) return;
        const subject="Solicitud de reserva: "+(booking.tour||"Recorrido a confirmar");
        const body=[
            "Referencia: "+booking.id,
            "Recorrido: "+(booking.tour||"Recorrido a confirmar"),
            "Fecha tentativa: "+(booking.date||"A coordinar"),
            "Personas: "+booking.people,
            booking.duration?"Duración: "+booking.duration:null,
            booking.priceLabel?"Precio estimado: "+booking.priceLabel:null,
            "Nombre: "+booking.name, "Email: "+booking.email, "WhatsApp: "+booking.phone,
            booking.message?"Mensaje: "+booking.message:null
        ].filter(Boolean).join("\n");
        const ownerEmail=document.querySelector('a[href^="mailto:"]')?.href.replace(/^mailto:/,"")||"ignaciomartinez21@hotmail.com";
        const mailto="mailto:"+ownerEmail+"?subject="+encodeURIComponent(subject)+"&body="+encodeURIComponent(body);
        const tel=(document.querySelector('a[href^="tel:"]')?.href.replace(/^tel:/,"")||WHATSAPP_PHONE).replace(/\D/g,"")||WHATSAPP_PHONE;
        const wa="https://wa.me/"+tel+"?text="+encodeURIComponent("Hola Ignacio, quiero coordinar la reserva.\n"+body);
        const emailLink=document.getElementById("booking-sent-email"), waLink=document.getElementById("booking-sent-wa");
        if(emailLink){emailLink.href=mailto;emailLink.hidden=false;}
        if(waLink){waLink.href=wa;waLink.hidden=false;}
        document.getElementById("booking-confirmation").hidden=true;
        document.getElementById("booking-sent").hidden=false;
        setText("sent-message","Solicitud guardada en este dispositivo. La recepción en la nube todavía no está confirmada; podés abrir el canal de contacto elegido para coordinar.");
        setText("sent-meeting-point",booking.meeting||"Punto de encuentro a confirmar");
        document.getElementById("sent-meeting").hidden=false;
        sentReference=booking.id; pendingBooking=null;
        void flushBookings(); void refreshSyncStatus();
        // Preserve the original contact action; links remain available if the browser blocks the popup.
        window.open(channel==="email"?mailto:wa,"_blank");
    } catch {
        if(ownSession(scope,epoch)) setText("booking-confirm-feedback","No se pudo guardar de forma segura. La solicitud sigue en el formulario; reintentá antes de enviarla.");
    } finally {
        bookingBusy=false;
        buttons.forEach(b=>{if(b)b.disabled=false;});
    }
}
const confirmReservationByEmail=()=>confirmReservation("email");
const confirmReservationByWhatsApp=()=>confirmReservation("whatsapp");

function openLocalReservationsModal() {
    const modal = document.getElementById('local-reservations-modal');
    const backdrop = document.getElementById('booking-modal-backdrop');
    if (!modal || !backdrop) return;
    backdrop.hidden = false;
    modal.hidden = false;
    modal.classList.add('is-open');
    document.body.classList.add('booking-modal-open');
    populateLocalReservations();
}

function closeLocalReservationsModal() {
    const modal = document.getElementById('local-reservations-modal');
    const backdrop = document.getElementById('booking-modal-backdrop');
    if (!modal || !backdrop || modal.hidden) return;
    modal.classList.remove('is-open');
    modal.hidden = true;
    backdrop.hidden = true;
    document.body.classList.remove('booking-modal-open');
}

async function populateLocalReservations() {
    const listEl = document.getElementById("local-reservations-list");
    if (!listEl) return;
    const scope=currentScope(), epoch=sessionEpoch, adminLegacy=state.authResolved&&isAdminUser(state.user);
    listEl.textContent="Comprobando reservas de esta sesión…";
    try {
        const items=(await readReservations()).filter(r=>canSee(r,scope,adminLegacy));
        if(!ownSession(scope,epoch)) return;
        if (!items.length) {
            listEl.textContent="No hay reservas locales de esta sesión. Las solicitudes de otras cuentas no se muestran.";
            return;
        }
        listEl.innerHTML = items.map(item => `
            <article class="agenda-card">
                <h4>${escapeHtml(item.tour || "Recorrido a confirmar")}</h4>
                <div><strong>Nombre:</strong> ${escapeHtml(item.name || "")}</div>
                <div><strong>WhatsApp:</strong> ${escapeHtml(item.phone || "")}</div>
                <div><strong>Fecha:</strong> ${escapeHtml(item.date || "")}</div>
                <div><strong>Personas:</strong> ${escapeHtml(String(item.people || ""))}</div>
                <div><strong>Estado:</strong> ${item.scope!==scope?"Copia de recuperación administrativa: no se reenvía automáticamente":item.schema!==2?"Copia antigua: no se reenvía automáticamente":item.syncStatus==="synced"?"Recepción en la nube confirmada":"Guardada localmente, recepción pendiente"}</div>
                <div class="button-row">${item.schema===2&&item.syncStatus==="pending"?'':`<button class="site-button site-button--small" data-delete-reservation="${escapeHtml(item.id)}">Eliminar copia local</button>`}</div>
            </article>`).join("");
        listEl.querySelectorAll("[data-delete-reservation]").forEach(btn=>btn.addEventListener("click",async()=>{
            if(!ownSession(scope,epoch))return;
            if(!await window.PWADialogs.confirm("¿Eliminar únicamente esta copia del dispositivo? No se cancela la reserva en la nube."))return;
            if(!ownSession(scope,epoch))return;
            try{await removeReservation(btn.dataset.deleteReservation,scope,adminLegacy);if(ownSession(scope,epoch))void populateLocalReservations();}
            catch{if(ownSession(scope,epoch))statusText("No se pudo eliminar la copia local.");}
        }));
        mountList(listEl,{size:4,mobileSize:3});
    } catch { if(ownSession(scope,epoch)) listEl.textContent="No se pudo leer el archivo local. No se descartaron reservas; volvé a intentar."; }
}

function parsePriceNumber(str) {
        if (!str) return null;
        const m = String(str).match(/(\d[\d.,]*)/);
        if (!m) return null;
        const raw=m[1];const normalized=/,\d{1,2}$/.test(raw)?raw.replace(/\./g,"").replace(",","."):/\.\d{1,2}$/.test(raw)?raw.replace(/,/g,""):raw.replace(/[.,]/g,"");const num=Number(normalized);
        return Number.isFinite(num) ? num : null;
    }

    function detectCurrency(str) {
        if (!str) return 'ARS';
        const s = String(str).toLowerCase();
        if (s.includes('dólar') || s.includes('dolar') || s.includes('usd')) return 'USD';
        if (s.includes('euro') || s.includes('eur')) return 'EUR';
        return 'ARS';
    }

    function formatCurrency(num, currency = 'ARS') {
        if (num == null) return '';
        if (currency === 'ARS') {
            return `$${String(num).replace(/\B(?=(\d{3})+(?!\d))/g, ".")} ARS`;
        }
        if (currency === 'USD') {
            return `$${String(num).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} USD`;
        }
        if (currency === 'EUR') {
            return `€${String(num).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} EUR`;
        }
        return `${num} ${currency}`;
    }

        function getImpliedExchangeRates() {
            const usdRatios = [];
            const eurRatios = [];
            for (const k in PRICE_BY_DURATION) {
                const p = PRICE_BY_DURATION[k];
                if (p && p.ars && p.usd) usdRatios.push(p.ars / p.usd);
                if (p && p.ars && p.eur) eurRatios.push(p.ars / p.eur);
            }
            const avg = arr => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
            return { usdARS: avg(usdRatios), eurARS: avg(eurRatios) };
        }

        function roundTo(value, digits = 2) {
            if (value == null || Number.isNaN(value)) return null;
            const factor = Math.pow(10, digits);
            return Math.round(value * factor) / factor;
        }

        function buildMultiCurrencyDisplay(details, people = 1) {
            const durationSelect = document.getElementById('booking-duration');
            const durationVal = durationSelect?.value || "";
            let perARS = null, perUSD = null, perEUR = null;

            if (!document.getElementById("booking-price")?.value && durationVal && PRICE_BY_DURATION[durationVal]) {
                const m = PRICE_BY_DURATION[durationVal];
                perARS = m.ars;
                perUSD = m.usd;
                perEUR = m.eur;
            } else {
                const per=formatCurrency(details.pricePerPerson,details.currency||"ARS"), total=formatCurrency(details.pricePerPerson*people,details.currency||"ARS");return {perText:per,totalText:total,perHtml:"<strong>Precio por persona:</strong> "+per,totalHtml:"<strong>Total:</strong> "+total};
            }

            const totalARS = perARS != null ? perARS * people : null;
            const totalUSD = perUSD != null ? perUSD * people : null;
            const totalEUR = perEUR != null ? perEUR * people : null;

            const perARSf = perARS != null ? formatCurrency(Math.round(perARS), 'ARS') : '';
            const perUSDf = perUSD != null ? formatCurrency(roundTo(perUSD, 2), 'USD') : '';
            const perEURf = perEUR != null ? formatCurrency(roundTo(perEUR, 2), 'EUR') : '';
            const totalARSf = totalARS != null ? formatCurrency(Math.round(totalARS), 'ARS') : '';
            const totalUSDf = totalUSD != null ? formatCurrency(roundTo(totalUSD, 2), 'USD') : '';
            const totalEURf = totalEUR != null ? formatCurrency(roundTo(totalEUR, 2), 'EUR') : '';

            return {
                perText: `ARS: ${perARSf} · USD: ${perUSDf} · EUR: ${perEURf}`,
                totalText: `ARS: ${totalARSf} · USD: ${totalUSDf} · EUR: ${totalEURf}`,
                perHtml: `<strong>Precio por persona:</strong> ${perARSf} · ${perUSDf} · ${perEURf}`,
                totalHtml: `<strong>Total estimado:</strong> ${totalARSf} · ${totalUSDf} · ${totalEURf}`
            };
        }

function updateBookingPriceUI(priceRaw) {
        const display = document.getElementById("booking-price-display");
        const priceInput = document.getElementById("booking-price");

        if (!display) return;
        const details = getBookingPriceDetails();
        if (!details.pricePerPerson) {
            display.hidden = true;
            if (priceInput) priceInput.value = "";
            return;
        }

        const people = Math.max(1, Number(getValue("booking-people") || 1));
        const multi = buildMultiCurrencyDisplay(details, people);
        // Use HTML in the form hint (safe content built from known values)
        display.innerHTML = `${multi.perHtml}<br>${multi.totalHtml}`;
        display.hidden = false;
    }

function updatePaymentInfo() {
    const paymentSelect = document.getElementById("booking-payment");
    const panel = document.getElementById("booking-payment-info");
    const message = document.getElementById("booking-payment-message");
    const receiptLink = document.getElementById("booking-receipt-link");
    if (!paymentSelect || !panel || !message || !receiptLink) return;

    const paymentMethod = paymentSelect.value;
    const meeting = getValue("booking-meeting") || "punto de encuentro a confirmar";
    const tour = getValue("booking-tour") || "recorrido";
    const priceDetails = getBookingPriceDetails();

    if (!paymentMethod) {
        panel.hidden = true;
        receiptLink.hidden = true;
        return;
    }

        if (paymentMethod === "cash") {
            message.textContent = `Pago en efectivo: abonás en el momento del tour. El punto de encuentro se confirmará luego de enviar la reserva.`;
            receiptLink.hidden = true;
        } else {
        message.textContent = `Pago por transferencia: alias magonacho. Enviame el comprobante por WhatsApp y después te confirmo el punto de encuentro. ${priceDetails.label}.`;
        const receiptText = [
            "Hola Ignacio, te envío el comprobante de la reserva.",
            `Recorrido: ${tour}.`,
            `Importe estimado: ${priceDetails.label}.`
        ].join("\n");
        receiptLink.href = `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(receiptText)}`;
        receiptLink.hidden = false;
    }

    panel.hidden = false;
}

function getBookingPriceDetails() {
    const priceInput = document.getElementById("booking-price");
    const durationSelect = document.getElementById("booking-duration");
    const selectedOption = durationSelect?.selectedOptions?.[0];
    const priceRaw = priceInput?.value || selectedOption?.dataset?.price || "";
    let priceNumber = parsePriceNumber(priceRaw);
    let currency = detectCurrency(priceRaw);
    const people = Math.max(1, Number(getValue("booking-people") || 1));

    // fallback: use PRICE_BY_DURATION mapping if no explicit price
    if (!priceNumber) {
        const durationVal = durationSelect?.value || "";
        if (durationVal && PRICE_BY_DURATION[durationVal]) {
            priceNumber = PRICE_BY_DURATION[durationVal].ars;
            currency = 'ARS';
        }
    }

    if (!priceNumber) {
        return {
            pricePerPerson: null,
            total: null,
            label: priceRaw ? `Precio: ${priceRaw}` : "Precio a confirmar",
            currency: null
        };
    }

    return {
        pricePerPerson: priceNumber,
        total: priceNumber * people,
        label: `${formatCurrency(priceNumber, currency)} por persona · ${formatCurrency(priceNumber * people, currency)} total`,
        currency
    };
}

async function handleSuggestionSubmit(event) {
    event.preventDefault();

    const feedback = document.getElementById("suggestion-feedback");
    const payload = {
        name: getValue("suggestion-name"),
        contact: getValue("suggestion-contact"),
        text: getValue("suggestion-text"),
        uid: state.user?.uid || null
    };

    if (!payload.name || !payload.contact || !payload.text) {
        feedback.textContent = "Completá todos los campos para enviar la sugerencia.";
        return;
    }

    if (!state.firebaseReady) {
        feedback.textContent = "Firebase no está disponible. También podés enviarla por WhatsApp.";
        openWhatsapp(`Hola Ignacio, quiero sugerir un recorrido: ${payload.text}`);
        return;
    }

    try {
        await state.firestore.addDoc(state.firestore.collection(state.db, "suggestions"), {
            ...payload,
            status: "new",
            createdAt: state.firestore.serverTimestamp()
        });
        event.target.reset();
        feedback.textContent = "Sugerencia enviada. Gracias por sumar ideas.";
    } catch (error) {
        feedback.textContent = "No se pudo enviar. Probá por WhatsApp.";
    }
}

async function handleReviewSubmit(event) {
    event.preventDefault();

    const feedback = document.getElementById("review-feedback");

    if (!state.user) {
        feedback.textContent = "Ingresá o registrate para dejar una reseña.";
        return;
    }

    if (!state.firebaseReady) {
        feedback.textContent = "Firebase no está disponible ahora.";
        return;
    }

    const text = getValue("review-text");
    if (!text) {
        feedback.textContent = "Escribí tu reseña antes de enviarla.";
        return;
    }

    try {
        const reviewerName = getValue('review-name') || state.user.displayName || state.user.email;
        await state.firestore.addDoc(state.firestore.collection(state.db, "reviews"), {
            uid: state.user.uid,
            name: reviewerName,
            stars: Number(getValue("review-stars")),
            text,
            approved: false,
            createdAt: state.firestore.serverTimestamp()
        });
        event.target.reset();
        // Re-populate reviewer name after reset for convenience
        const reviewNameInput = document.getElementById('review-name');
        if (reviewNameInput) reviewNameInput.value = reviewerName;
        feedback.textContent = "Reseña enviada. Queda pendiente de aprobación.";
    } catch (error) {
        feedback.textContent = "No se pudo guardar la reseña.";
    }
}

function autofillFromProfile(user, profile) {
    if((user?.uid||null)!==(state.user?.uid||null)) return;
    if (!user) currentProfile = null;
    else if (profile) currentProfile = profile;
    profile = currentProfile;
    const setInputValue = (id, val) => {
        const el = document.getElementById(id);
        if (el && (!el.value || !document.getElementById("booking-form")?.classList.contains("is-open"))) el.value = val ?? "";
    };

    if (!user) {
        setInputValue("review-name", "");
        return;
    }

    const name = profile?.name || user.displayName || "";
    const phone = profile?.phone || user.phoneNumber || "";
    setInputValue("booking-name", name);
    setInputValue("booking-email", user.email || "");
    setInputValue("booking-phone", phone);
    setInputValue("review-name", name || user.email || "");
}

function subscribeAgenda() {
    const { collection, onSnapshot, query, where } = state.firestore;
    const agendaQuery = query(collection(state.db, "agenda"), where("published", "==", true));

    onSnapshot(agendaQuery, snapshot => {
        const today = new Intl.DateTimeFormat("sv-SE", {timeZone:"America/Argentina/Cordoba",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
        const items = snapshot.docs
            .map(doc => ({ id: doc.id, ...doc.data() }))
            .filter(item => !/^\d{4}-\d{2}-\d{2}$/.test(item.date || "") || item.date >= today)
            .sort(compareAgendaItems);
        if(!snapshot.metadata.fromCache||items.length)publicSave("agenda",items);
        renderAgenda(items.length ? items : fallbackAgenda);
    }, error => {
        console.warn("No se pudo leer la agenda publicada.", error);
        renderAgenda(publicRead("agenda",fallbackAgenda));
        setText("selected-agenda-feedback", "No se pudo cargar la agenda publicada. Podés consultar por WhatsApp.");
    });
}

function subscribeReviews() {
    const { collection, onSnapshot, query, where } = state.firestore;
    const reviewsQuery = query(collection(state.db, "reviews"), where("approved", "==", true));

    onSnapshot(reviewsQuery, snapshot => {
        const items = snapshot.docs
            .map(doc => ({ id: doc.id, ...doc.data() }))
            .sort(compareCreatedDesc);
        if(!snapshot.metadata.fromCache||items.length)publicSave("reviews",items);
        renderReviews(items.length ? items : fallbackReviews);
    }, error => {
        console.warn("No se pudieron leer las reseñas aprobadas.", error);
        renderReviews(publicRead("reviews",fallbackReviews));
    });
}

async function loadPaymentConfig() {
    try {
        const paymentRef = state.firestore.doc(state.db, "siteConfig", "payment");
        const snap = await state.firestore.getDoc(paymentRef);
        if (!snap.exists()) return;
        const payment = snap.data();

        if (payment.details) setText("payment-details", payment.details);
        if (payment.link) {
            const link = document.getElementById("payment-link");
            link.href = payment.link;
            link.textContent = payment.label || "Abonar seña";
        }
    } catch (error) {
        console.warn("No se pudo leer configuración de seña.", error);
    }
}

function renderAgenda(items) {
    const list = document.getElementById("agenda-list");
    if (!list) return;

    list.innerHTML = items.map(item => `
        <article class="agenda-card">
            <h3>${escapeHtml(item.tour || "Salida guiada")}</h3>
            <span>${escapeHtml(formatAgendaDate(item.date))} · ${escapeHtml(item.time || "Horario a confirmar")}</span>
            <span>${escapeHtml(item.duration || "Duración a completar")} · ${escapeHtml(item.price || "Precio según duración")}</span>
            <em>${escapeHtml(item.spots || capacityLabel(item) || "Cupos a confirmar")}</em>
            ${item.id && !(Number(item.capacity) > 0 && Number(item.booked || 0) >= Number(item.capacity)) ? `<button class="site-button site-button--small" type="button" data-select-agenda="${escapeHtml(item.id)}" data-agenda-tour="${escapeHtml(item.tour || "")}" data-agenda-date="${escapeHtml(item.date || "")}" data-agenda-time="${escapeHtml(item.time || "")}" data-agenda-duration="${escapeHtml(item.duration || "")}" data-agenda-price="${escapeHtml(item.price || "")}" data-agenda-meeting="${escapeHtml(item.meeting || "")}">Sumarme a esta salida</button>` : ""}
        </article>
    `).join("");

    list.querySelectorAll("[data-select-agenda]").forEach(button => {
        button.addEventListener("click", () => selectAgendaItem(button));
    });[...list.querySelectorAll(".agenda-card")].forEach((n,i)=>{const x=items[i];n.dataset.availability=Number(x.capacity)>0&&Number(x.booked||0)>=Number(x.capacity)?"Sin cupos":"Disponible";n.dataset.sort=x.date||"";});mountList(list,{filters:{availability:"Disponibilidad"},sort:true,size:6,mobileSize:3});
}

function renderReviews(items) {
    const list = document.getElementById("reviews-list");
    if (!list) return;

    list.innerHTML = items.map(item => `
        <article class="review-card">
            <strong>${"★".repeat(safeStars(item.stars))}${"☆".repeat(5-safeStars(item.stars))}</strong>
            <h3>${escapeHtml(item.name || "Visitante")}</h3>
            <p>${escapeHtml(item.text || "")}</p>
        </article>
    `).join("");[...list.querySelectorAll(".review-card")].forEach((n,i)=>n.dataset.stars=String(safeStars(items[i].stars)));mountList(list,{filters:{stars:"Estrellas"},size:4,mobileSize:3});
}

function openWhatsapp(message) {
    const url = `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(message)}`;
    window.open(url, "_blank", "noopener");
}

async function reserveAgendaSpots(agendaId, amount) {
    const { doc, runTransaction, serverTimestamp } = state.firestore;
    const agendaRef = doc(state.db, "agenda", agendaId);

    await runTransaction(state.db, async transaction => {
        const snap = await transaction.get(agendaRef);
        if (!snap.exists()) return;

        const data = snap.data();
        const capacity = Number(data.capacity || 0);
        const booked = Number(data.booked || 0);
        const nextBooked = booked + amount;

        if (capacity && nextBooked > capacity) {
            throw new Error("capacity-exceeded");
        }

        transaction.update(agendaRef, {
            booked: nextBooked,
            spots: capacity ? `${Math.max(capacity - nextBooked, 0)} lugares disponibles` : "Cupos a confirmar",
            updatedAt: serverTimestamp()
        });
    });
}

function selectAgendaItem(button) {
    const agendaId = button.dataset.selectAgenda || "";
    const tour = button.dataset.agendaTour || "";
    const date = button.dataset.agendaDate || "";
    const time = button.dataset.agendaTime || "";
    const duration = button.dataset.agendaDuration || "";
    const price = button.dataset.agendaPrice || "";
    const meeting = button.dataset.agendaMeeting || "";

    openBookingModal();
    resetBookingContext();

    const agendaInput = document.getElementById("booking-agenda-id");
    const dateInput = document.getElementById("booking-date");
    const durationInput = document.getElementById("booking-duration");
    const priceInput = document.getElementById("booking-price");
    const durationValue = normalizeDurationString(duration) || duration || "";

    if (agendaInput) agendaInput.value = agendaId;
    if (dateInput && /^\d{4}-\d{2}-\d{2}$/.test(date)) dateInput.value = date;
    if (durationInput && (durationValue || price)) {
        const value = durationValue || "Duraci\u00f3n";
        let existing = [...durationInput.options].find(opt => opt.value === value);
        if (!existing) {
            existing = new Option(value, value);
            durationInput.add(existing);
        }
        if (price) {
            existing.dataset.price = price;
            if (!existing.dataset.originalText) existing.dataset.originalText = existing.text;
            const parsed = parsePriceNumber(price);
            const currency = detectCurrency(price);
            const displayPrice = parsed ? formatCurrency(parsed, currency) : price;
            existing.text = `${value} - ${displayPrice}`;
        } else if (existing.dataset.originalText) {
            existing.text = existing.dataset.originalText;
        }
        durationInput.value = value;
    }

    if (priceInput) priceInput.value = price || "";

    handleTourSelection(tour || "Salida especial", { meeting, duration: durationValue, price });

    setText(
        "selected-agenda-feedback",
        `Salida especial seleccionada: ${tour || "recorrido"} ${date ? `· ${date}` : ""} ${time ? `· ${time}` : ""}.`
    );
    updatePaymentInfo();
}

function peopleCount(label) {
    const firstNumber = Number(String(label || "1").match(/\d+/)?.[0] || 1);
    return Math.max(firstNumber, 1);
}

function capacityLabel(item) {
    const capacity = Number(item.capacity || 0);
    if (!capacity) return "";
    const booked = Number(item.booked || 0);
    return `${Math.max(capacity - booked, 0)} lugares disponibles`;
}

function compareAgendaItems(a, b) {
    const left = `${a.date || "9999-12-31"} ${a.time || "99:99"}`;
    const right = `${b.date || "9999-12-31"} ${b.time || "99:99"}`;
    return left.localeCompare(right);
}

function compareCreatedDesc(a, b) {
    const left = a.createdAt?.toMillis?.() || 0;
    const right = b.createdAt?.toMillis?.() || 0;
    return right - left;
}

function getValue(id) {
    return document.getElementById(id)?.value.trim() || "";
}

function normalizeEmail(value) {
    return String(value || "").trim().toLowerCase();
}

function setText(id, text) {
    const element = document.getElementById(id);
    if (element) element.textContent = text;
}

function formatAgendaDate(value) {
    if (!value || value === "A definir") return "Fecha a confirmar";
    return value;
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
    if (code.includes("auth/email-already-in-use")) return "Ese email ya está registrado.";
    if (code.includes("auth/invalid-credential") || code.includes("auth/wrong-password")) return "Email o contraseña incorrectos.";
    if (code.includes("auth/user-not-found")) return "No existe una cuenta con ese email.";
    if (code.includes("auth/invalid-email")) return "El email no tiene un formato válido.";
    if (code.includes("auth/too-many-requests")) return "Firebase bloqueó temporalmente el acceso por demasiados intentos. Probá más tarde.";
    if (code.includes("auth/network-request-failed")) return "No hay conexión con Firebase.";
    if (code.includes("auth/weak-password")) return "La contraseña debe tener al menos 6 caracteres.";
    if (code.includes("auth/operation-not-allowed")) return "El método de ingreso no está habilitado en Firebase Authentication.";
    if (code.includes("auth/unauthorized-domain")) return "El dominio de esta web no está autorizado en Firebase Authentication.";
    if (code.includes("auth/invalid-api-key")) return "La clave de configuración de Firebase es inválida.";
    if (code.includes("auth/internal-error")) return "Error interno de Google/Firebase; revisá el proveedor de Google." ;
    if (code.includes("auth/popup-blocked")) return "El navegador bloqueó la ventana de Google. Permití ventanas emergentes e intentá de nuevo.";
    if (code.includes("auth/account-exists-with-different-credential")) return "Ese email ya está registrado con otro método. Probá ingresar con email y contraseña.";
    return "No se pudo completar la operación.";
}
