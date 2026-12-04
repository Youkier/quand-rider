// texte.js : textes et formats partagés par la page et par le script d'alertes.
// Module pur : aucun accès au DOM, aucun fetch, jamais Date.now(). Les libellés de statut, de modèle,
// les formats d'heure et le lien profond d'un lac et d'un jour sont définis ici une seule fois.

import { jourLocal, heureLocale, ecartJours } from './core.js';

// ---------------------------------------------------------------- lien profond

const MOTIF_JOUR = /^(\d{4})-(\d{2})-(\d{2})$/;
const MOTIF_LAC = /^[a-z0-9_-]{1,40}$/;

/** Vrai si `jour` est une date « AAAA-MM-JJ » qui existe. */
export function jourValide(jour) {
  const m = typeof jour === 'string' ? MOTIF_JOUR.exec(jour) : null;
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === jour;
}

/**
 * Lien profond vers le détail d'un lac et d'un jour : `<base>?lac=<id>&jour=AAAA-MM-JJ`.
 * Format stable : il est lu par la page (lireLienProfond) et écrit dans les notifications.
 * Toute requête ou ancre déjà présente dans `base` est retirée.
 */
export function lienProfond(base, lacId, jour) {
  const nettoye = String(base).split(/[?#]/)[0];
  return `${nettoye}?lac=${encodeURIComponent(lacId)}&jour=${encodeURIComponent(jour)}`;
}

/** Lit `?lac=…&jour=…` (chaîne de requête) : { lac, jour } ou null si l'un manque ou est invalide. */
export function lireLienProfond(recherche) {
  const p = new URLSearchParams(String(recherche || ''));
  const lac = p.get('lac');
  const jour = p.get('jour');
  if (!lac || !MOTIF_LAC.test(lac) || !jourValide(jour)) return null;
  return { lac, jour };
}

// ---------------------------------------------------------------- statuts et modèles

export const LIBELLES_STATUT = {
  go: 'Go',
  probable: 'Probable',
  possible: 'Possible',
  doute: 'Doute',
  annule: 'Annulé',
  aucun: 'Aucun',
  indisponible: 'Indisponible',
};

/** Libellé court d'un statut ; un statut inconnu s'affiche « Indisponible ». */
export function libelleStatut(statut) {
  return LIBELLES_STATUT[statut] || LIBELLES_STATUT.indisponible;
}

/** Une phrase par statut, pour la légende. */
export function definitionStatut(statut) {
  switch (statut) {
    case 'go': return 'confirmé le jour même par AROME (et la balise quand elle mesure dans le créneau)';
    case 'probable': return "au moins deux modèles voient le même créneau, et la prévision tient ou s'améliore";
    case 'possible': return "au moins un modèle voit un créneau, sans assez d'accord ou de recul";
    case 'doute': return 'un créneau existe mais la prévision se dégrade';
    case 'annule': return 'un créneau annoncé a disparu';
    case 'aucun': return 'rien de navigable';
    default: return 'prévision absente ou incomplète';
  }
}

/** Précision courte d'un statut, donnée dans le détail (jamais seule : le statut reste écrit). */
export function precisionStatut(statut) {
  switch (statut) {
    case 'go': return 'AROME confirme';
    case 'probable': return 'Les modèles concordent';
    case 'possible': return 'Un modèle voit un créneau';
    case 'doute': return 'Ça se dégrade';
    case 'annule': return 'Plus aucun créneau';
    case 'aucun': return 'Rien de navigable';
    default: return 'Prévision indisponible';
  }
}

const LIBELLES_MODELE = {
  arome_hd: 'AROME HD',
  arpege: 'ARPEGE',
  icon_eu: 'ICON-EU',
  icon_global: 'ICON',
  ecmwf_ifs: 'ECMWF',
  gfs: 'GFS',
  gem: 'GEM',
};

const RESOLUTIONS_MODELE = {
  arome_hd: '1,5 km',
  arpege: '11 km',
  icon_eu: '6,5 km',
  icon_global: '13 km',
  ecmwf_ifs: '9 km',
  gfs: '13 km',
  gem: '15 km',
};

/** Nom du modèle de prévision ; absent ou inconnu : « modèle indisponible ». */
export function formatModele(modele) {
  return LIBELLES_MODELE[modele] || 'modèle indisponible';
}

const DESCRIPTIONS_MODELE = {
  arome_hd: 'Météo-France, 1,5 km',
  arpege: 'Météo-France, 11 km',
  icon_eu: 'allemand, 6,5 km',
  icon_global: 'allemand, 13 km',
  ecmwf_ifs: 'européen, 9 km',
  gfs: 'américain, 13 km',
  gem: 'canadien, 15 km',
};

/** Courte description du modèle (« européen, 9 km »), ou chaîne vide si inconnu. */
export function descriptionModele(modele) {
  return DESCRIPTIONS_MODELE[modele] || '';
}

/** Résolution du modèle (« 1,5 km »), ou chaîne vide si le modèle est inconnu. */
export function resolutionModele(modele) {
  return RESOLUTIONS_MODELE[modele] || '';
}

/** Nom du modèle avec sa résolution : « ECMWF 9 km » ; inconnu : « modèle indisponible ». */
export function formatModeleResolution(modele) {
  return LIBELLES_MODELE[modele] ? `${LIBELLES_MODELE[modele]} ${RESOLUTIONS_MODELE[modele]}` : 'modèle indisponible';
}

/** Nom très court du modèle, pour une case ou une ligne étroite ; absent : chaîne vide. */
export function formatModeleCourt(modele) {
  if (modele === 'arome_hd') return 'AROME';
  return LIBELLES_MODELE[modele] || '';
}

// ---------------------------------------------------------------- tendance

const LIBELLES_TENDANCE = { hausse: "s'améliore", stable: 'stable', baisse: 'se dégrade' };
const SYMBOLES_TENDANCE = { hausse: '↗', stable: '→', baisse: '↘' };

/** « s'améliore », « stable », « se dégrade » ; tendance inconnue (null) : chaîne vide. Jamais « haussière ». */
export function libelleTendance(sens) {
  return LIBELLES_TENDANCE[sens] || '';
}

/** Flèche de tendance (↗ → ↘) ; tendance inconnue : chaîne vide (pas de flèche). */
export function symboleTendance(sens) {
  return SYMBOLES_TENDANCE[sens] || '';
}

/** Marge en nœuds avec son signe : « +3 », « 0 », « −2 » (vrai signe moins) ; manquante : « n/d ». */
export function formatMarge(marge) {
  if (typeof marge !== 'number' || !Number.isFinite(marge)) return 'n/d';
  const arrondi = Math.round(marge * 10) / 10;
  if (arrondi === 0) return '0';
  return `${arrondi > 0 ? '+' : '−'}${formatNombre(Math.abs(arrondi), 1)}`;
}

// ---------------------------------------------------------------- nombres

/** Nombre à la française (virgule), `decimales` au plus ; « indisponible » si la valeur manque. */
export function formatNombre(x, decimales = 0) {
  if (typeof x !== 'number' || !Number.isFinite(x)) return 'indisponible';
  const arrondi = Number(x.toFixed(decimales));
  return String(arrondi).replace('.', ',');
}

/** Valeur avec son unité (« 14 nd »), ou « indisponible ». */
export function formatValeur(x, unite, decimales = 0) {
  if (typeof x !== 'number' || !Number.isFinite(x)) return 'indisponible';
  return `${formatNombre(x, decimales)} ${unite}`;
}

/** Intervalle « 14–17 nd » (une seule valeur si les deux bornes arrondies sont égales). */
export function formatIntervalle(min, max, unite, decimales = 0) {
  if (typeof min !== 'number' || typeof max !== 'number') return 'indisponible';
  const a = formatNombre(min, decimales);
  const b = formatNombre(max, decimales);
  return a === b ? `${a} ${unite}` : `${a}–${b} ${unite}`;
}

/** Durée en minutes : « 40 min », « 1 h », « 1 h 25 ». */
export function formatDuree(minutes) {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes)) return 'indisponible';
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes - h * 60);
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- heures et jours

/** Heure locale entière : « 13 h ». */
export function formatHeure(t, fuseau) {
  return `${heureLocale(t, fuseau)} h`;
}

const formateursMinute = new Map();
/** Heure locale avec minutes : « 7 h 52 » (minutes omises si elles valent 0). */
export function formatHeureMinute(t, fuseau) {
  let f = formateursMinute.get(fuseau);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone: fuseau, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    formateursMinute.set(fuseau, f);
  }
  const o = {};
  for (const p of f.formatToParts(new Date(t))) o[p.type] = p.value;
  const h = Number(o.hour) % 24;
  return o.minute === '00' ? `${h} h` : `${h} h ${o.minute}`;
}

/** Plage d'un créneau : « 13 h–15 h » (début de la première heure, fin de la dernière). */
export function formatPlage(debut, fin, fuseau) {
  return `${formatHeure(debut, fuseau)}–${formatHeure(fin, fuseau)}`;
}

const JOURS_COURTS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const JOURS_LONGS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const MOIS_LONGS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre',
  'octobre', 'novembre', 'décembre'];

function composantes(jour) {
  const [a, m, j] = jour.split('-').map(Number);
  return { m, j, joursem: new Date(Date.UTC(a, m - 1, j)).getUTCDay() };
}

/** « sam. 13 » */
export function jourCourt(jour) {
  const c = composantes(jour);
  return `${JOURS_COURTS[c.joursem]} ${c.j}`;
}
/** « sam. 13 déc. » */
export function jourMoyen(jour) {
  const c = composantes(jour);
  return `${JOURS_COURTS[c.joursem]} ${c.j} ${MOIS_COURTS[c.m - 1]}`;
}
/** « samedi 13 décembre » */
export function jourLong(jour) {
  const c = composantes(jour);
  return `${JOURS_LONGS[c.joursem]} ${c.j === 1 ? '1er' : c.j} ${MOIS_LONGS[c.m - 1]}`;
}
/** « aujourd'hui », « demain », sinon « sam. 13 déc. ». */
export function jourRelatif(jour, aujourdhui) {
  const e = ecartJours(aujourdhui, jour);
  if (e === 0) return "aujourd'hui";
  if (e === 1) return 'demain';
  return jourMoyen(jour);
}

/** Distance d'un jour à aujourd'hui, en toutes lettres : « aujourd'hui », « demain », « dans 8 jours », « hier ». */
export function distanceJour(jour, aujourdhui) {
  const e = ecartJours(aujourdhui, jour);
  if (e === 0) return "aujourd'hui";
  if (e === 1) return 'demain';
  if (e === -1) return 'hier';
  return e > 0 ? `dans ${e} jours` : `il y a ${-e} jours`;
}

/** « sam. 13 déc. à 14 h 05 » : jour et heure locaux d'un instant. */
export function formatDateHeure(t, fuseau) {
  return `${jourMoyen(jourLocal(t, fuseau))} à ${formatHeureMinute(t, fuseau)}`;
}

// ---------------------------------------------------------------- direction

const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];

/** Point cardinal (16 points, O pour ouest) d'où vient le vent ; « indisponible » si la direction manque. */
export function formatDirection(deg) {
  if (typeof deg !== 'number' || !Number.isFinite(deg)) return 'indisponible';
  return POINTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}
