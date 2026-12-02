export const DEFAULT_TOURS=[
  {
    "id": "tour-1",
    "title": "Carbonero de Ilusiones",
    "category": "Fútbol y barrio",
    "description": "El recorrido natal por el barrio de Angelito Di María: infancia, club, pertenencia y sueños que salieron de Rosario al mundo.",
    "duration": "1 hora",
    "meeting": "Cavia y Baigorria",
    "image": "Recorridos/carbonero.jpg",
    "alt": "Club El Torito",
    "published": true
  },
  {
    "id": "tour-2",
    "title": "Casco Histórico y Monumento Histórico Nacional a la Bandera",
    "category": "Centro histórico",
    "description": "Una lectura del corazón fundacional de Rosario y su vínculo con el Monumento, la plaza cívica y los edificios históricos.",
    "duration": "2 horas",
    "meeting": "Córdoba y Laprida",
    "image": "Recorridos/cascohistorico.jpg",
    "alt": "Plaza 25 de Mayo",
    "published": true
  },
  {
    "id": "tour-3",
    "title": "De La Bajada al Olimpo",
    "category": "Fútbol y origen",
    "description": "Recorrido por el barrio natal de Lio Messi, entre relatos de infancia, potrero, club y memoria popular.",
    "duration": "2 horas",
    "meeting": "Ayacucho 4800",
    "image": "Recorridos/bajada.png",
    "alt": "Barrio La Bajada",
    "published": true
  },
  {
    "id": "tour-4",
    "title": "De pueblo a barriazo",
    "category": "Patrimonio barrial",
    "description": "La rica historia y el patrimonio cultural de Alberdi, antiguo pueblo con una historia vibrante y única, a casi un siglo y medio de transformaciones.",
    "duration": "1 hora y media",
    "meeting": "Bv. Rondeau 1776",
    "image": "Recorridos/Villa%20Hortensia%20-%20Barrio%20Alberdi.jpg",
    "alt": "Villa Hortensia en barrio Alberdi",
    "published": true
  },
  {
    "id": "tour-5",
    "title": "Del Rosariazo a nuestros días",
    "category": "Memoria reciente",
    "description": "Del estallido social del Rosariazo a los juicios que todavía se siguen llevando adelante por los hechos de la última dictadura.",
    "duration": "1 hora y media",
    "meeting": "Plaza San Martín (Córdoba y Moreno)",
    "image": "Recorridos/rosariazo.png",
    "alt": "Recorrido guiado con participantes junto al río",
    "published": true
  },
  {
    "id": "tour-6",
    "title": "Monumento Histórico Nacional a la Bandera",
    "category": "Símbolo nacional",
    "description": "La historia viva del Monumento: secretos, arquitectura y el legado de quienes lo soñaron y construyeron.",
    "duration": "1 hora",
    "meeting": "Pasaje Juramento (Buenos Aires 750)",
    "image": "Recorridos/Patria%20Abanderada%20-%20Monumento%20Hist%C3%B3rico%20Nacional%20a%20la%20Bandera.png",
    "alt": "Monumento Histórico Nacional a la Bandera",
    "published": true
  },
  {
    "id": "tour-7",
    "title": "Oroño, el espejo de una época",
    "category": "Arquitectura",
    "description": "Palacetes, bulevares, esculturas y rastros de una Rosario que quiso mostrarse moderna, elegante y pujante.",
    "duration": "1 hora y media",
    "meeting": "Córdoba y Oroño",
    "image": "Recorridos/Boulevar%20Oro%C3%B1o.JPG",
    "alt": "Bulevar Oroño en Rosario",
    "published": true
  },
  {
    "id": "tour-8",
    "title": "Parque Field, el barrio jardín de Rosario",
    "category": "Barrios",
    "description": "Una caminata por trazas, pasajes y vida cotidiana para entender una zona pensada como barrio jardín.",
    "duration": "1 hora",
    "meeting": "Baigorria y Gambartes",
    "image": "Recorridos/ParqueField.jpg",
    "alt": "Espacio verde de Rosario",
    "published": true
  },
  {
    "id": "tour-9",
    "title": "Paseo del Siglo",
    "category": "Ciudad elegante",
    "description": "Casonas, tiendas, cafés, instituciones y detalles arquitectónicos de una de las postales urbanas más queridas.",
    "duration": "1 hora y media",
    "meeting": "Córdoba y Corrientes",
    "image": "Recorridos/Paseo%20del%20Siglo%20II.jpeg",
    "alt": "Paseo del Siglo en Rosario",
    "published": true
  },
  {
    "id": "tour-10",
    "title": "Pichincha: mafia, trata y capocómicos",
    "category": "Historia urbana",
    "description": "Historias del barrio Pichincha, hoy Alberto Olmedo: vida nocturna, transformaciones urbanas y personajes inolvidables.",
    "duration": "1 hora y media",
    "meeting": "Avenida del Valle y Callao",
    "image": "Recorridos/pichincha.jpg",
    "alt": "Arquitectura patrimonial de Rosario",
    "published": true
  },
  {
    "id": "tour-11",
    "title": "Rosario en clave femenina",
    "category": "Historia y memoria",
    "description": "Un recorrido para descubrir mujeres que dejaron huella en la identidad política, cultural y social de la ciudad.",
    "duration": "1 hora y media",
    "meeting": "Pasaje Juramento (Buenos Aires 750)",
    "image": "Recorridos/Rosario%20en%20clave%20femenina.png",
    "alt": "Retratos de mujeres históricas de Rosario",
    "published": true
  }
];
export const DEFAULT_RATES={"1 hora":{"ars":10000,"usd":10,"eur":10},"1 hora y media":{"ars":15000,"usd":13,"eur":13},"2 horas":{"ars":20000,"usd":15,"eur":15}};
export const DURATIONS=Object.keys(DEFAULT_RATES);
export function validRates(r){return DURATIONS.every(d=>["ars","usd","eur"].every(c=>Number.isFinite(r?.[d]?.[c])&&r[d][c]>0));}
export function safeImage(p){try{const u=new URL(p,location.href);return u.protocol==="https:"||(u.protocol==="http:"&&u.origin===location.origin)?u.href:"";}catch{return "";}}
