/**
 * Sistema de usuarios — auth, perfil, reservas y reseñas sincronizadas.
 */

import { mountList,clearList,safeStars,reservationStatus } from "./list-ui.js";
import { isAdminUser } from "./firebase-config.js";

export function initAuthSystem(deps) {
    const {
        getState,
        getValue,
        setText,
        normalizeEmail,
        getFirebaseMessage,
        escapeHtml,
        initPasswordToggles,
        onProfileLoaded
    } = deps;

    let authMode = "login";
    let userProfile = null;
    let unsubProfile = null;
    let unsubBookings = null;
    let unsubReviews = null;
    let activePanel = "account";
    let subscriptionEpoch = 0;
    const owns = (uid,epoch) => getState().user?.uid === uid && subscriptionEpoch === epoch;

    const els = {
        guest: document.getElementById("auth-guest-panel"),
        dashboard: document.getElementById("auth-dashboard"),
        authForm: document.getElementById("auth-form"),
        authNameField: document.querySelector(".auth-name-field"),
        authName: document.getElementById("auth-name"),
        authEmail: document.getElementById("auth-email"),
        authPassword: document.getElementById("auth-password"),
        authStatus: document.getElementById("auth-status"),
        authSubmit: document.getElementById("auth-submit-btn"),
        authForgot: document.getElementById("auth-forgot-btn"),
        googleBtn: document.getElementById("google-signin-btn"),
        passwordStrength: document.getElementById("password-strength"),
        logoutBtn: document.getElementById("logout-user-btn"),
        verifyBanner: document.getElementById("email-verify-banner"),
        resendVerify: document.getElementById("resend-verify-btn"),
        headerChip: document.getElementById("header-user-chip"),
        headerAvatar: document.getElementById("header-user-avatar"),
        headerName: document.getElementById("header-user-name"),
        profileAvatar: document.getElementById("profile-avatar"),
        profileName: document.getElementById("profile-display-name"),
        profileEmail: document.getElementById("profile-display-email"),
        profileSince: document.getElementById("profile-member-since"),
        statBookings: document.getElementById("stat-bookings"),
        statReviews: document.getElementById("stat-reviews"),
        statGames: document.getElementById("stat-games"),
        profileForm: document.getElementById("profile-edit-form"),
        profileFeedback: document.getElementById("profile-edit-feedback"),
        bookingsList: document.getElementById("profile-bookings-list"),
        reviewsList: document.getElementById("profile-reviews-list"),
        navPerfil: document.querySelector('[data-view-link="perfil"]')
    };

    bindEvents();
    initPasswordToggles?.();
    setAuthTab("login");

    function bindEvents() {
        document.querySelectorAll("[data-auth-tab]").forEach(btn => {
            btn.addEventListener("click", () => setAuthTab(btn.dataset.authTab));
        });

        els.authForm?.addEventListener("submit", async event => {
            event.preventDefault();
            if (authMode === "register") await handleRegister();
            else await handleLogin();
        });

        els.authPassword?.addEventListener("input", updatePasswordStrength);

        els.authForgot?.addEventListener("click", handlePasswordReset);
        els.googleBtn?.addEventListener("click", handleGoogleSignIn);
        els.logoutBtn?.addEventListener("click", () => {
            const { authFns, auth } = getState();
            authFns?.signOut(auth);
        });
        els.resendVerify?.addEventListener("click", handleResendVerification);

        document.querySelectorAll("[data-profile-tab]").forEach(btn => {
            btn.addEventListener("click", () => showProfilePanel(btn.dataset.profileTab));
        });

        els.profileForm?.addEventListener("submit", handleProfileSave);
    }

    function setAuthTab(mode) {
        authMode = mode === "register" ? "register" : "login";
        document.querySelectorAll("[data-auth-tab]").forEach(btn => {
            btn.classList.toggle("is-active", btn.dataset.authTab === authMode);
            btn.setAttribute("aria-selected", btn.dataset.authTab === authMode ? "true" : "false");
        });
        if (els.authNameField) els.authNameField.hidden = authMode !== "register";
        if (els.passwordStrength) els.passwordStrength.hidden = authMode !== "register";
        if (els.authSubmit) els.authSubmit.textContent = authMode === "register" ? "Crear cuenta" : "Ingresar";
        if (els.authPassword) els.authPassword.autocomplete = authMode === "register" ? "new-password" : "current-password";
        setAuthFeedback("");
    }

    function setAuthFeedback(message, type = "") {
        if (!els.authStatus) return;
        els.authStatus.textContent = message;
        els.authStatus.dataset.tone = type;
        els.authStatus.classList.toggle("is-error", type === "error");
        els.authStatus.classList.toggle("is-success", type === "success");
    }

    function setProfileFeedback(message, type = "") {
        if (!els.profileFeedback) return;
        els.profileFeedback.textContent = message;
        els.profileFeedback.classList.toggle("is-error", type === "error");
        els.profileFeedback.classList.toggle("is-success", type === "success");
    }

    function updatePasswordStrength() {
        if (!els.passwordStrength || authMode !== "register") return;
        const password = els.authPassword?.value || "";
        const { score, label } = scorePassword(password);
        els.passwordStrength.hidden = !password;
        els.passwordStrength.dataset.score = String(score);
        const labelEl = els.passwordStrength.querySelector(".password-strength__label");
        if (labelEl) labelEl.textContent = password ? label : "";
    }

    function scorePassword(password) {
        if (!password) return { score: 0, label: "" };
        let score = 0;
        if (password.length >= 8) score++;
        if (password.length >= 12) score++;
        if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
        if (/\d/.test(password)) score++;
        if (/[^A-Za-z0-9]/.test(password)) score++;
        const labels = ["Muy débil", "Débil", "Regular", "Buena", "Excelente"];
        return { score: Math.min(score, 4), label: labels[Math.min(score, 4)] };
    }

    async function handleRegister() {
        const state = getState();
        if (!state.firebaseReady) {
            setAuthFeedback("Firebase no está disponible ahora.", "error");
            return;
        }

        const name = getValue("auth-name");
        const email = normalizeEmail(getValue("auth-email"));
        const password = getValue("auth-password");

        if (!name || !email || !password) {
            setAuthFeedback("Completá nombre, email y contraseña.", "error");
            return;
        }
        if (password.length < 6) {
            setAuthFeedback("La contraseña debe tener al menos 6 caracteres.", "error");
            return;
        }

        setAuthFeedback("Creando tu cuenta...");
        setSubmitting(true);

        try {
            const credential = await state.authFns.createUserWithEmailAndPassword(state.auth, email, password);
            await state.authFns.updateProfile(credential.user, { displayName: name });
            await ensureUserDoc(credential.user, { name, email });
            try {
                await state.authFns.sendEmailVerification(credential.user);
            } catch (_) {}
            setAuthFeedback("¡Cuenta creada! Revisá tu email para verificarla.", "success");
            setAuthTab("login");
        } catch (error) {
            setAuthFeedback(getFirebaseMessage(error), "error");
        } finally {
            setSubmitting(false);
        }
    }

    async function handleLogin() {
        const state = getState();
        if (!state.firebaseReady) {
            setAuthFeedback("Firebase no está disponible ahora.", "error");
            return;
        }

        setAuthFeedback("Ingresando...");
        setSubmitting(true);

        try {
            const credential = await state.authFns.signInWithEmailAndPassword(
                state.auth,
                normalizeEmail(getValue("auth-email")),
                getValue("auth-password")
            );
            await touchLastLogin(credential.user);
            setAuthFeedback("");
        } catch (error) {
            setAuthFeedback(getFirebaseMessage(error), "error");
        } finally {
            setSubmitting(false);
        }
    }

    async function handleGoogleSignIn() {
        const state = getState();
        if (!state.firebaseReady) {
            setAuthFeedback("Firebase no está disponible ahora.", "error");
            return;
        }

        setAuthFeedback("Conectando con Google...");
        if (els.googleBtn) els.googleBtn.disabled = true;

        try {
            const provider = new state.authFns.GoogleAuthProvider();
            provider.setCustomParameters({ prompt: "select_account" });
            const credential = await state.authFns.signInWithPopup(state.auth, provider);
            const user = credential.user;
            try { await ensureUserDoc(user,{name:user.displayName||"Explorador",email:user.email,photoURL:user.photoURL||""}); await touchLastLogin(user); } catch (e) { console.warn("Perfil no sincronizado",e);setProfileFeedback("Ingresaste con Google, pero el perfil no se sincronizó ("+(e.code||"error de conexión")+").","error"); }
            setAuthFeedback("");
        } catch (error) {
            if (error?.code !== "auth/popup-closed-by-user") {
                console.warn("Google sign-in:", error);
                setAuthFeedback(getFirebaseMessage(error) + (error?.code ? " [" + error.code + "]" : ""), "error");
            } else {
                setAuthFeedback("La ventana de Google se cerró sin completar el ingreso.", "error");
            }
        } finally {
            if (els.googleBtn) els.googleBtn.disabled = false;
        }
    }

    async function handlePasswordReset() {
        const state = getState();
        const email = normalizeEmail(getValue("auth-email"));
        if (!email) {
            setAuthFeedback("Escribí tu email para recibir el enlace de recuperación.", "error");
            return;
        }

        try {
            await state.authFns.sendPasswordResetEmail(state.auth, email);
            setAuthFeedback(`Te enviamos un enlace a ${email}.`, "success");
        } catch (error) {
            setAuthFeedback(getFirebaseMessage(error), "error");
        }
    }

    async function handleResendVerification() {
        const state = getState();
        const user = state.user;
        if (!user) return;

        try {
            await state.authFns.sendEmailVerification(user);
            setText("verify-banner-text", "Email de verificación reenviado. Revisá tu bandeja.");
        } catch (error) {
            setText("verify-banner-text", getFirebaseMessage(error));
        }
    }

    async function handleProfileSave(event) {
        event.preventDefault();
        const state = getState();
        const user = state.user;
        if (!user || !state.firebaseReady) return;

        const epoch=subscriptionEpoch;
        const name = getValue("profile-name");
        const phone = getValue("profile-phone");
        const city = getValue("profile-city");

        if (!name) {
            setProfileFeedback("El nombre no puede quedar vacío.", "error");
            return;
        }

        setProfileFeedback("Guardando cambios...");

        try {
            await state.authFns.updateProfile(user, { displayName: name });
            if(!owns(user.uid,epoch))return;
            const { doc, setDoc, serverTimestamp } = state.firestore;
            await setDoc(doc(state.db, "users", user.uid), {
                name,
                phone,
                city,
                email: user.email,
                updatedAt: serverTimestamp()
            }, { merge: true });

            if(!owns(user.uid,epoch))return;
            userProfile = { ...userProfile, name, phone, city };
            renderDashboard(user, userProfile);

            onProfileLoaded?.(user, userProfile);
            setProfileFeedback("Perfil actualizado.", "success");
        } catch (error) {
            setProfileFeedback(getFirebaseMessage(error), "error");
        }
    }

    async function ensureUserDoc(user, extra = {}) {
        const state = getState();
        const { doc, getDoc, setDoc, serverTimestamp } = state.firestore;
        const ref = doc(state.db, "users", user.uid);
        const snap = await getDoc(ref);

        if (!snap.exists()) {
            await setDoc(ref, {
                name: extra.name || user.displayName || "",
                email: user.email || extra.email || "",
                phone: extra.phone || "",
                city: extra.city || "",
                photoURL: extra.photoURL || user.photoURL || "",
                createdAt: serverTimestamp(),
                lastLoginAt: serverTimestamp(),
                stats: { bookings: 0, reviews: 0 }
            });
        } else if (extra.photoURL && !snap.data().photoURL) {
            await setDoc(ref, { photoURL: extra.photoURL, updatedAt: serverTimestamp() }, { merge: true });
        }
    }

    async function touchLastLogin(user) {
        const state = getState();
        try {
            const { doc, setDoc, serverTimestamp } = state.firestore;
            await setDoc(doc(state.db, "users", user.uid), {
                lastLoginAt: serverTimestamp()
            }, { merge: true });
        } catch (_) {}
    }

    function cleanupSubscriptions() {
        subscriptionEpoch++;
        unsubProfile?.();
        unsubBookings?.();
        unsubReviews?.();
        unsubProfile = unsubBookings = unsubReviews = null;
        clearList("profile-bookings-list");clearList("profile-reviews-list");
        els.bookingsList?.replaceChildren(); els.reviewsList?.replaceChildren();
        userProfile = null;
        for(const el of [els.profileAvatar,els.headerAvatar,els.profileName,els.headerName,els.profileEmail,els.profileSince,els.statBookings,els.statReviews,els.statGames]) if(el) el.textContent="";
        for(const id of ["profile-name","profile-phone","profile-city"]) {const el=document.getElementById(id);if(el)el.value="";}
        setText("profile-bookings-status","");
    }

    async function loadUserData(user) {
        cleanupSubscriptions();
        const state = getState();
        if (!state.firebaseReady || !user) return;

        const epoch=subscriptionEpoch;
        const { doc, onSnapshot } = state.firestore;
        renderDashboard(user,{});
        unsubProfile = onSnapshot(doc(state.db, "users", user.uid), snap => {
            if(!owns(user.uid,epoch))return;
            userProfile = snap.exists() ? snap.data() : {};
            renderDashboard(user, userProfile);

            onProfileLoaded?.(user, userProfile);
        }, () => {
            if(!owns(user.uid,epoch))return;
            if(!userProfile)renderDashboard(user,{});
        });

        subscribeUserBookings(user.uid,epoch);
        subscribeUserReviews(user.uid,epoch);
    }

    function subscribeUserBookings(uid,epoch) {
        const state = getState();
        const { collection, onSnapshot, query, where, orderBy } = state.firestore;

        try {
            const q = query(
                collection(state.db, "registrations"),
                where("uid", "==", uid)
            );
            setText("profile-bookings-status","Comprobando reservas con el servidor…");
            unsubBookings = onSnapshot(q, {includeMetadataChanges:true}, snapshot => {
                if(!owns(uid,epoch))return;
                const items=snapshot.docs.map(d=>({id:d.id,...d.data()})).filter(r=>r.uid===uid);
                if(snapshot.metadata?.fromCache && !items.length){setText("profile-bookings-status","Sin confirmación del servidor. No se puede asegurar que la lista esté vacía.");return;}
                renderBookings(items.sort((a,b)=>(b.createdAt?.toMillis?.()||0)-(a.createdAt?.toMillis?.()||0)));
                if (els.statBookings) els.statBookings.textContent = String(items.length);
                setText("profile-bookings-status",snapshot.metadata?.fromCache||snapshot.metadata?.hasPendingWrites?"Última información disponible; pendiente de confirmar con el servidor.":"Lista confirmada por el servidor.");
            }, () => {if(owns(uid,epoch))setText("profile-bookings-status","No se pudieron consultar las reservas; se conserva la última lista de esta cuenta.");});
        } catch (_) {
            if(owns(uid,epoch))setText("profile-bookings-status","No se pudieron consultar las reservas.");
        }
    }

    function subscribeUserReviews(uid,epoch) {
        const state = getState();
        const { collection, onSnapshot, query, where, orderBy } = state.firestore;

        try {
            const q = query(
                collection(state.db, "reviews"),
                where("uid", "==", uid)
            );
            unsubReviews = onSnapshot(q, snapshot => {
                if(!owns(uid,epoch))return;
                const items=snapshot.docs.map(d=>({id:d.id,...d.data()})).filter(r=>r.uid===uid);
                if(snapshot.metadata?.fromCache&&!items.length)return;
                renderUserReviews(items.sort((a,b)=>(b.createdAt?.toMillis?.()||0)-(a.createdAt?.toMillis?.()||0)));
                if (els.statReviews) els.statReviews.textContent = String(items.length);
            }, () => {if(owns(uid,epoch)&&els.reviewsList&&!els.reviewsList.children.length)els.reviewsList.textContent="No se pudieron consultar las reseñas.";});
        } catch (_) { if(owns(uid,epoch)&&els.reviewsList)els.reviewsList.textContent="No se pudieron consultar las reseñas."; }
    }

    function renderBookings(items) {
        if (!els.bookingsList) return;
        if (!items.length) {
            els.bookingsList.innerHTML = `<article class="profile-empty-card"><p>Todavía no tenés reservas sincronizadas. Cuando confirmes una salida estando logueado, aparecerá acá.</p></article>`;
            mountList(els.bookingsList,{selector:".profile-booking-card",filters:{status:"Estado"},size:6,mobileSize:3});return;
        }

        els.bookingsList.innerHTML = items.map(item => `
            <article class="profile-booking-card">
                <div class="profile-booking-card__head">
                    <strong>${escapeHtml(item.tour || "Recorrido")}</strong>
                    <span class="profile-badge profile-badge--${escapeHtml(item.status || "pending")}">${statusLabel(item.status)}</span>
                </div>
                <span>${escapeHtml(item.date || "Fecha a coordinar")} · ${escapeHtml(String(item.people || 1))} persona(s)</span>
                <span>${escapeHtml(item.duration || "")}${item.priceLabel ? ` · ${escapeHtml(item.priceLabel)}` : ""}</span>
                ${item.deposit === "received" ? '<em class="profile-deposit-ok">Seña recibida</em>' : ""}
            </article>
         `).join("");[...els.bookingsList.children].forEach((n,i)=>n.dataset.status=reservationStatus(items[i]));mountList(els.bookingsList,{selector:".profile-booking-card",filters:{status:"Estado"},size:6,mobileSize:3});
    }

    function renderUserReviews(items) {
        if (!els.reviewsList) return;
        if (!items.length) {
            els.reviewsList.innerHTML = `<article class="profile-empty-card"><p>No dejaste reseñas todavía. Visitá la sección Comunidad para contar tu experiencia.</p></article>`;
            mountList(els.reviewsList,{selector:".profile-review-card",filters:{status:"Estado"},size:6,mobileSize:3});return;
        }

        els.reviewsList.innerHTML = items.map(item => `
            <article class="profile-review-card">
                <div class="profile-booking-card__head">
                    <strong>${"★".repeat(safeStars(item.stars))}</strong>
                    <span class="profile-badge profile-badge--${item.approved ? "confirmed" : "pending"}">${item.approved ? "Publicada" : "En revisión"}</span>
                </div>
                <p>${escapeHtml(item.text || "")}</p>
            </article>
         `).join("");[...els.reviewsList.children].forEach((n,i)=>n.dataset.status=items[i].approved?"Publicada":"En revisión");mountList(els.reviewsList,{selector:".profile-review-card",filters:{status:"Estado"},size:6,mobileSize:3});
    }

    function statusLabel(status) {
        if (status === "confirmed") return "Confirmada";
        if (status === "cancelled") return "Cancelada";
        return "Pendiente de seña";
    }

    function initials(name, email) {
        const source = (name || email || "?").trim();
        const parts = source.split(/\s+/).filter(Boolean);
        if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
        return source.slice(0, 2).toUpperCase();
    }

    function avatarHtml(user, profile) {
        const photo = profile?.photoURL || user.photoURL;
        const name = profile?.name || user.displayName || user.email;
        if (photo) {
            return `<img src="${escapeHtml(photo)}" alt="" referrerpolicy="no-referrer">`;
        }
        return `<span aria-hidden="true">${escapeHtml(initials(name, user.email))}</span>`;
    }

    function formatMemberSince(profile) {
        const ts = profile?.createdAt;
        if (!ts?.toDate) return "Miembro de la comunidad";
        const date = ts.toDate();
        return `Miembro desde ${date.toLocaleDateString("es-AR", { month: "long", year: "numeric" })}`;
    }

    function countGameScores() {
        const uid=getState().user?.uid; if(!uid)return 0;
        try{return ["memory","challenge"].reduce((n,game)=>{
            const rows=JSON.parse(localStorage.getItem("magodelostours:scores:"+encodeURIComponent(uid)+":"+game)||"[]");
            return n+rows.filter(r=>r.uid===uid).length;
        },0);}catch{return 0;}
    }

    function renderDashboard(user, profile = {}) {
        const name = profile.name || user.displayName || user.email?.split("@")[0] || "Explorador";
        const avatar = avatarHtml(user, profile);

        if (els.profileAvatar) els.profileAvatar.innerHTML = avatar;
        if (els.headerAvatar) els.headerAvatar.innerHTML = avatar;
        if (els.profileName) els.profileName.textContent = name;
        if (els.headerName) els.headerName.textContent = name.split(" ")[0];
        if (els.profileEmail) els.profileEmail.textContent = user.email || "";
        if (els.profileSince) els.profileSince.textContent = formatMemberSince(profile);
        if (els.statGames) els.statGames.textContent = String(countGameScores());

        const nameInput = document.getElementById("profile-name");
        const phoneInput = document.getElementById("profile-phone");
        const cityInput = document.getElementById("profile-city");
        if (nameInput && !nameInput.matches(":focus")) nameInput.value = name || "";
        if (phoneInput && !phoneInput.matches(":focus")) phoneInput.value = profile.phone || "";
        if (cityInput && !cityInput.matches(":focus")) cityInput.value = profile.city || "";

        if (els.verifyBanner) {
            const needsVerify = user.providerData?.some(p => p.providerId === "password") && !user.emailVerified;
            els.verifyBanner.hidden = !needsVerify;
        }
    }

    function showProfilePanel(panel) {
        activePanel = panel;
        document.querySelectorAll("[data-profile-tab]").forEach(btn => {
            btn.classList.toggle("is-active", btn.dataset.profileTab === panel);
        });
        document.getElementById("profile-panel-account")?.toggleAttribute("hidden", panel !== "account");
        document.getElementById("profile-panel-bookings")?.toggleAttribute("hidden", panel !== "bookings");
        document.getElementById("profile-panel-reviews")?.toggleAttribute("hidden", panel !== "reviews");
    }

    function setSubmitting(isSubmitting) {
        if (els.authSubmit) els.authSubmit.disabled = isSubmitting;
        if (els.googleBtn) els.googleBtn.disabled = isSubmitting;
    }

    function updateAuthUI(user) {
        const isLoggedIn = Boolean(user);
        const adminLink = document.getElementById("admin-profile-link");
        if (adminLink) adminLink.hidden = !isAdminUser(user);
        const roleLabel = document.getElementById("profile-role-label");
        if (roleLabel) roleLabel.textContent = isAdminUser(user) ? "Administrador" : "Explorador rosarino";

        if (els.guest) els.guest.hidden = isLoggedIn;
        if (els.dashboard) els.dashboard.hidden = !isLoggedIn;
        if (els.headerChip) els.headerChip.hidden = !isLoggedIn;
        if (els.navPerfil) els.navPerfil.hidden = isLoggedIn;

        if (user) {
            loadUserData(user);
            showProfilePanel(activePanel);
        } else {
            cleanupSubscriptions();
            if (els.headerChip) els.headerChip.hidden = true;
            if (els.navPerfil) els.navPerfil.hidden = false;

            setAuthTab("login");
        }
    }

    return { updateAuthUI };
}
