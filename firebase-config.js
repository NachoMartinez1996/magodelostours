export const ADMIN_EMAILS = Object.freeze(["ignaciomartinez21@hotmail.com", "ignacioarielmartinez1996@gmail.com"]);
export function isAdminUser(user) {
    return user?.emailVerified === true && ADMIN_EMAILS.includes(user.email || "");
}

export const firebaseConfig = {
    apiKey: "AIzaSyDfDuDE9D-Pw2_XkV1IiSxbqo9U7Gcgphs",
    authDomain: "magoguia.firebaseapp.com",
    projectId: "magoguia",
    storageBucket: "magoguia.firebasestorage.app",
    messagingSenderId: "413305681470",
    appId: "1:413305681470:web:0f3ed674129e054123836f",
    measurementId: "G-TXDENRHPMK"
};

export const fallbackAgenda = [
    {
        date: "A definir",
        time: "Consultar",
        tour: "Próximas salidas",
        duration: "A completar",
        price: "Según duración",
        meeting: "Los horarios se publican desde el panel de Ignacio.",
        capacity: "Cupos a confirmar"
    }
];

export const fallbackReviews = [
    {
        name: "Visitantes de Rosario",
        stars: 5,
        text: "Las reseñas sincronizadas con Firebase aparecerán en este espacio."
    }
];
