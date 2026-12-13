import { mountList,safeStars } from "./list-ui.js";
import { fallbackAgenda, fallbackReviews, firebaseConfig } from "./firebase-config.js";
import { initAuthSystem, saveRegistrationToCloud } from "./auth-system.js";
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
    firebaseReady: false
};

let authUI = null;

// Map of tour title -> { description, duration }
let toursMap = {};
let pendingBooking = null;
let currentProfile = null;

initViews();
initPwaInstallPrompt();
registerServiceWorker();
initForms();
initShareTools();
restorePublicData();
const gallery=document.querySelector(".gallery-grid");if(gallery)mountList(gallery,{selector:"img",search:false,size:6,mobileSize:3});
initFirebase();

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
    document.getElementById("check-update")?.addEventListener("click",async()=>{try{const reg=await navigator.serviceWorker.getRegistration("./");if(!reg)return;await reg.update();if(reg.waiting){reg.waiting.postMessage({type:"SKIP_WAITING"});setText("version-feedback","Aplicando actualización…");}else setText("version-feedback","Comprobación realizada. Si está descargando, volvé a comprobar.");}catch{setText("version-feedback","No se pudo comprobar.");}});
    let controlled=Boolean(navigator.serviceWorker.controller);navigator.serviceWorker.addEventListener("controllerchange",()=>{if(controlled)location.reload();controlled=true;});

    window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js").catch(error => {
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
    document.getElementById("copy-share-message")?.addEventListener("click", () => copyShareUrl(input,message+"\n"+SHARE_URL));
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

// Solo textos voluntarios en la pestaña. No copiar datos de identidad ni pago.
function restorePublicDrafts() {
    for (const id of ['review','suggestion']) {
        const form = document.getElementById(id+'-form');
        if (!form) continue;
        document.getElementById(id+'-text').value = '';
        window.PWADrafts.attach(form,['tours',state.user?.uid||null,id],[id+'-text'],true);
    }
}
function bookingDraft(tour) {
    const form = document.getElementById('booking-form');
    const agenda = getValue('booking-agenda-id');
    document.getElementById('booking-message').value = '';
    window.PWADrafts.attach(form,['tours',state.user?.uid||null,'reserva',agenda,tour],
        ['booking-message','booking-people'],true);
}
function initForms() {
    restorePublicDrafts();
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
    // Open local reservations listing (owner)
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

    bookingDraft(tour);
    updateBookingPriceUI();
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
    try {
        const [appMod, authMod, firestoreMod] = await Promise.all([
            import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`),
            import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-auth.js`),
            import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`)
        ]);

        state.app = appMod.initializeApp(firebaseConfig);
        state.auth = authMod.getAuth(state.app);
        state.db = firestoreMod.getFirestore(state.app);
        state.firestore = firestoreMod;
        state.authFns = authMod;
        state.firebaseReady = true;

        import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-analytics.js`).then(async m=>{if(await m.isSupported())state.analytics=m.getAnalytics(state.app);}).catch(()=>{});

        authMod.onAuthStateChanged(state.auth, user => {
            const changed = state.user?.uid !== user?.uid;
            state.user = user;
            if (changed) {
                document.getElementById('suggestion-form')?.reset();
                document.getElementById('review-form')?.reset();
                restorePublicDrafts();
                window.PWADrafts.detach(document.getElementById('booking-form'));
                pendingBooking = null;
                resetBookingContext();
                closeBookingModal();
            }
            authUI?.updateAuthUI(user);
            autofillFromProfile(user);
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
    }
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
    pendingBooking = payload;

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

async function submitPendingBooking() {
    if (!pendingBooking) return;
    const feedback = document.getElementById("form-feedback");
    feedback.textContent = "Procesando reserva...";

    try {
        // Save reservation locally (IndexedDB preferred, fallback to localStorage)
        try {
            await saveReservationLocal(pendingBooking);
            window.PWADrafts.clear(document.getElementById("booking-form"));
        } catch (e) {
            console.warn("No se pudo guardar la reserva localmente.", e);
        }

        // Prepare UI for coordination by email/WhatsApp
        const meetingPoint = pendingBooking.meeting || "Punto de encuentro a confirmar";
        feedback.textContent = "Reserva preparada. Podés enviarme un e-mail o un mensaje por WhatsApp para coordinar fecha, horario y forma de pago.";

        const conf = document.getElementById("booking-confirmation");
        const sent = document.getElementById("booking-sent");
        if (conf) conf.hidden = true;
        if (sent) {
            setText("sent-message", "Reserva preparada. Podés enviarme un e-mail o un mensaje por WhatsApp para coordinar fecha, horario y forma de pago.");
            const meetingSpan = document.getElementById("sent-meeting-point");
            if (meetingSpan) meetingSpan.textContent = meetingPoint;
            const sentMeeting = document.getElementById("sent-meeting");
            if (sentMeeting) sentMeeting.hidden = false;

            // Prepare contact links (mailto from page and WhatsApp)
            const ownerEmailAnchor = document.querySelector('a[href^="mailto:"]');
            const ownerEmail = ownerEmailAnchor ? ownerEmailAnchor.href.replace(/^mailto:/, '') : '';
            const emailAnchor = document.getElementById('booking-sent-email');
            const waAnchor = document.getElementById('booking-sent-wa');

            const subject = `Coordinación reserva: ${pendingBooking.tour || 'Recorrido a confirmar'}`;
            const bodyLines = [
                `Recorrido: ${pendingBooking.tour || 'Recorrido a confirmar'}`,
                `Fecha tentativa: ${pendingBooking.date || 'A coordinar'}`,
                `Personas: ${pendingBooking.people}`,
                `Nombre: ${pendingBooking.name}`,
                `WhatsApp: ${pendingBooking.phone}`,
                `Mensaje: ${pendingBooking.message || ''}`,
                `Punto de encuentro: ${meetingPoint}`
            ];
            const body = bodyLines.join('\n');

            if (emailAnchor && ownerEmail) {
                emailAnchor.href = `mailto:${ownerEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
                emailAnchor.hidden = false;
            } else if (emailAnchor) {
                emailAnchor.hidden = true;
            }

            if (waAnchor) {
                const waUrl = `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent('Hola Ignacio, quiero coordinar la reserva.\n' + body)}`;
                waAnchor.href = waUrl;
                waAnchor.hidden = false;
            }

            sent.hidden = false;
        }
    } catch (error) {
        console.warn("Error al procesar la reserva localmente.", error);
        feedback.textContent = "No se pudo procesar la reserva. Probá de nuevo.";
    } finally {
        pendingBooking = null;
    }
}

async function confirmReservationByEmail() {
    if (!pendingBooking) return;
    const buttons=["booking-confirm-email","booking-confirm-wa"].map(id=>document.getElementById(id));buttons.forEach(b=>{if(b)b.disabled=true;});
    try {
        await saveReservationLocal(pendingBooking);
        window.PWADrafts.clear(document.getElementById("booking-form"));
        if(navigator.onLine) await saveRegistrationToCloud(state, pendingBooking);
    } catch (e) {
        console.warn('No se pudo guardar localmente antes de enviar por e-mail', e);
    }

    const ownerEmailAnchor = document.querySelector('a[href^="mailto:"]');
    const ownerEmail = ownerEmailAnchor ? ownerEmailAnchor.href.replace(/^mailto:/, '') : 'ignaciomartinez21@hotmail.com';
    const subject = `Confirmación reserva: ${pendingBooking.tour || 'Recorrido a confirmar'}`;
    const priceLabel = pendingBooking.priceLabel || '';
    const bodyLines = [
        `Recorrido: ${pendingBooking.tour || 'Recorrido a confirmar'}`,
        `Fecha tentativa: ${pendingBooking.date || 'A coordinar'}`,
        `Personas: ${pendingBooking.people}`,
        pendingBooking.duration ? `Duración: ${pendingBooking.duration}` : null,
        priceLabel ? `Precio estimado: ${priceLabel}` : null,
        `Nombre: ${pendingBooking.name}`,
        `Email: ${pendingBooking.email}`,
        `WhatsApp: ${pendingBooking.phone}`,
        pendingBooking.message ? `Mensaje: ${pendingBooking.message}` : null
    ].filter(Boolean);
    const body = bodyLines.join('\n');

    const mailto = `mailto:${ownerEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.open(mailto, '_blank');

    // Close booking modal and clear pending booking (no modal/panel shown)
    try {
        closeBookingModal();
    } catch (e) {
        console.warn('No se pudo cerrar el modal tras enviar por e-mail', e);
    }
    pendingBooking = null;
}

async function confirmReservationByWhatsApp() {
    if (!pendingBooking) return;
    const buttons=["booking-confirm-email","booking-confirm-wa"].map(id=>document.getElementById(id));buttons.forEach(b=>{if(b)b.disabled=true;});
    try {
        await saveReservationLocal(pendingBooking);
        window.PWADrafts.clear(document.getElementById("booking-form"));
        if(navigator.onLine) await saveRegistrationToCloud(state, pendingBooking);
    } catch (e) {
        console.warn('No se pudo guardar localmente antes de enviar por WhatsApp', e);
    }

    const telAnchor = document.querySelector('a[href^="tel:"]');
    let ownerTel = telAnchor ? telAnchor.href.replace(/^tel:/, '') : WHATSAPP_PHONE;
    ownerTel = String(ownerTel).replace(/\D/g, '');
    if (!ownerTel) ownerTel = WHATSAPP_PHONE;

    const priceLabel = pendingBooking.priceLabel || '';
    const bodyLines = [
        `Recorrido: ${pendingBooking.tour || 'Recorrido a confirmar'}`,
        `Fecha tentativa: ${pendingBooking.date || 'A coordinar'}`,
        `Personas: ${pendingBooking.people}`,
        pendingBooking.duration ? `Duración: ${pendingBooking.duration}` : null,
        priceLabel ? `Precio estimado: ${priceLabel}` : null,
        `Nombre: ${pendingBooking.name}`,
        `Email: ${pendingBooking.email}`,
        `WhatsApp: ${pendingBooking.phone}`,
        pendingBooking.message ? `Mensaje: ${pendingBooking.message}` : null
    ].filter(Boolean);
    const body = bodyLines.join('\n');

    const waUrl = `https://wa.me/${ownerTel}?text=${encodeURIComponent('Hola Ignacio, quiero coordinar la reserva.\n' + body)}`;
    window.open(waUrl, '_blank');

    // Close booking modal and clear pending booking (no modal/panel shown)
    try {
        closeBookingModal();
    } catch (e) {
        console.warn('No se pudo cerrar el modal tras enviar por WhatsApp', e);
    }
    pendingBooking = null;
}

// --- Local storage / IndexedDB helpers for reservations ---
function openLocalDB() {
    return new Promise(resolve => {
        if (!('indexedDB' in window)) return resolve(null);
        const req = indexedDB.open('magodelostours', 1);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains('reservations')) {
                db.createObjectStore('reservations', { keyPath: 'id' });
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
    });
}

async function saveReservationLocal(reservation) {
    const record = Object.assign({}, reservation, {
        id: reservation.id || (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)),
        savedAt: new Date().toISOString()
    });

    const db = await openLocalDB();
    if (db) {
        return new Promise((resolve, reject) => {
            try {
                const tx = db.transaction('reservations', 'readwrite');
                const store = tx.objectStore('reservations');
                store.put(record);
                tx.oncomplete = () => {
                    db.close();
                    resolve(record.id);
                };
                tx.onerror = () => {
                    db.close();
                    reject(tx.error);
                };
            } catch (e) {
                try { db.close(); } catch (er) {}
                reject(e);
            }
        });
    }

    // fallback to localStorage
    try {
        const key = 'magodelostours_reservations';
        const list = JSON.parse(localStorage.getItem(key) || '[]');
        list.push(record);
        localStorage.setItem(key, JSON.stringify(list));
        return record.id;
    } catch (e) {
        throw e;
    }
}

async function getLocalReservations() {
    const db = await openLocalDB();
    if (db) {
        return new Promise(resolve => {
            try {
                const tx = db.transaction('reservations', 'readonly');
                const store = tx.objectStore('reservations');
                const req = store.getAll();
                req.onsuccess = () => {
                    db.close();
                    resolve(req.result || []);
                };
                req.onerror = () => {
                    db.close();
                    resolve([]);
                };
            } catch (e) {
                try { db.close(); } catch (er) {}
                resolve([]);
            }
        });
    }
    try {
        const key = 'magodelostours_reservations';
        return JSON.parse(localStorage.getItem(key) || '[]');
    } catch (e) {
        return [];
    }
}

async function deleteLocalReservation(id) {
    const db = await openLocalDB();
    if (db) {
        return new Promise((resolve, reject) => {
            try {
                const tx = db.transaction('reservations', 'readwrite');
                const store = tx.objectStore('reservations');
                store.delete(id);
                tx.oncomplete = () => { db.close(); resolve(); };
                tx.onerror = () => { db.close(); reject(tx.error); };
            } catch (e) { try { db.close(); } catch (er) {} ; reject(e); }
        });
    }
    try {
        const key = 'magodelostours_reservations';
        const list = JSON.parse(localStorage.getItem(key) || '[]');
        const filtered = list.filter(r => r.id !== id);
        localStorage.setItem(key, JSON.stringify(filtered));
    } catch (e) {}
}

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
    const listEl = document.getElementById('local-reservations-list');
    if (!listEl) return;
    const items = await getLocalReservations();
    if (!items || !items.length) {
        listEl.innerHTML = '<p>No hay reservas guardadas en este dispositivo.</p>';mountList(listEl,{size:4,mobileSize:3});
        return;
    }
    listEl.innerHTML = items.map(item => {
        return `
            <article class="agenda-card">
                <h4>${escapeHtml(item.tour || 'Recorrido a confirmar')}</h4>
                <div><strong>Nombre:</strong> ${escapeHtml(item.name || '')}</div>
                <div><strong>WhatsApp:</strong> ${escapeHtml(item.phone || '')}</div>
                <div><strong>Fecha tentativa:</strong> ${escapeHtml(item.date || '')}</div>
                <div><strong>Personas:</strong> ${escapeHtml(String(item.people || ''))}</div>
                <div><strong>Guardada:</strong> ${escapeHtml(String(item.savedAt || ''))}</div>
                <div class="button-row">
                    <button class="site-button site-button--small" data-delete-reservation="${escapeHtml(item.id)}">Eliminar</button>
                </div>
            </article>
        `;
    }).join('');

    listEl.querySelectorAll('[data-delete-reservation]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = btn.dataset.deleteReservation;
            await deleteLocalReservation(id);
            populateLocalReservations();
        });
    });mountList(listEl,{size:4,mobileSize:3});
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
        window.PWADrafts.clear(event.target);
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
        window.PWADrafts.clear(event.target);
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
    if (!user) currentProfile = null;
    else if (profile) currentProfile = profile;
    profile = currentProfile;
    const setInputValue = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val ?? "";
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
