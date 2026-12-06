// texte.js : textes et formats partagés par la page et par le script d'alertes.
// Module pur : aucun accès au DOM, aucun fetch, jamais Date.now(). Les libellés de statut, de modèle,
// les formats d'heure et le lien profond d'un lac et d'un jour sont définis ici une seule fois.

import { jourLocal, heureLocale, ecartJours, POINTS_ROSE, indicesSecteurs } from './core.js';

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

/**
 * Raison de la baisse d'un cran du statut (core.statutJour, champ `baisse`) : « Statut baissé : rafales jusqu'à 31 nd »,
 * « Statut baissé : ressenti −2 °C », ou les deux reliées par « et ». Pas de baisse : null.
 */
/**
 * Causes d'une baisse de statut, une par entrée : [{ type, texte }], ex. { type: 'rafales', texte: « rafales jusqu'à
 * 36 nd » }. Partagé par phraseBaisse et resume.phraseSecurite. Pas de baisse : [].
 */
export function causesBaisse(baisse) {
  if (!baisse || !Array.isArray(baisse.causes)) return [];
  // Arrondi à l'entier, sauf s'il tombe sur le seuil (30,4 nd ne doit pas s'écrire « 30 nd ») : une décimale alors.
  const lue = (c) => {
    const r = Math.round(c.valeur);
    const surSeuil = Number.isFinite(c.seuil) && (c.type === 'rafales' ? r <= c.seuil : r >= c.seuil);
    if (!surSeuil) return null;
    const d = Math.round(c.valeur * 10) / 10;
    return `${d < 0 ? '−' : ''}${String(Math.abs(d)).replace('.', ',')}`;
  };
  return baisse.causes.map((c) => ({
    type: c.type,
    texte: c.type === 'rafales'
      ? `rafales jusqu'à ${lue(c) ?? formatNombre(c.valeur)} nd` : `ressenti ${lue(c) ? `${lue(c)} °C` : formatTemp(c.valeur)}`,
  }));
}

export function phraseBaisse(baisse) {
  const causes = causesBaisse(baisse);
  return causes.length ? `Statut baissé : ${causes.map((c) => c.texte).join(' et ')}` : null;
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

const POINTS = POINTS_ROSE;

/** Point cardinal (16 points, O pour ouest) d'où vient le vent ; « indisponible » si la direction manque. */
export function formatDirection(deg) {
  if (typeof deg !== 'number' || !Number.isFinite(deg)) return 'indisponible';
  return POINTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

// ---------------------------------------------------------------- commentaire d'analyse

const SECTEURS_VENT = [
  ['du nord', 'le nord'], ['du nord-est', 'le nord-est'], ["de l'est", "l'est"], ['du sud-est', 'le sud-est'],
  ['du sud', 'le sud'], ['du sud-ouest', 'le sud-ouest'], ["de l'ouest", "l'ouest"], ['du nord-ouest', 'le nord-ouest'],
];
const secteurVent = (deg) => SECTEURS_VENT[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
const signe = (x, d = 1) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${formatNombre(Math.abs(x), d)}`;
const NIVEAUX_PRESSION = {
  tres_basse: 'très basse pression', basse: 'basse pression', moyenne: 'pression moyenne',
  haute: 'haute pression', forte: 'haute pression marquée',
};
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

function nomsModeles(ids) { return ids.map(formatModeleCourt).join(', '); }

/** « de 14 h à 18 h » (heure locale, bornes en ms). */
function deA(debut, fin, fuseau) { return `de ${formatHeure(debut, fuseau)} à ${formatHeure(fin, fuseau)}`; }

/** Partie « pluie » de la première phrase : qui l'annonce, quand, et par rapport au créneau ; null si aucune pluie. */
function textePluie(a) {
  const ph = a.pluieHeures;
  if (ph) {
    let t = `pluie annoncée par ${ph.avec} modèle${ph.avec > 1 ? 's' : ''} sur ${ph.nb}, ${deA(ph.debut, ph.fin, a.fuseau)}`;
    if (ph.creneau) {
      const cr = formatPlage(ph.creneau.debut, ph.creneau.fin, a.fuseau);
      t += ph.pendantCreneau ? `, pendant votre créneau (${cr})` : `, en dehors de votre créneau (${cr})`;
    }
    return t;
  }
  if (a.pluie && a.pluie.avec > 0) return `pluie annoncée par ${a.pluie.avec} modèle${a.pluie.avec > 1 ? 's' : ''} sur ${a.pluie.nb}`;
  return null;
}

/**
 * Commentaire d'analyse en langage simple (1 à 3 phrases), à partir des éléments de core.analyseSituation.
 * Toujours « Analyse automatique : ... » ; null si aucun modèle ne couvre le jour ; « Analyse indisponible : ... » si
 * aucune pression n'est fournie. Les chiffres de pression et les modèles sont dans detailAnalyse. Formulations prudentes :
 * jamais de front, de tempête, de coup de vent ni d'orage tirés de la pression ; le vent cité est le vent prévu
 * (docs/sources-commentaire.md, section 4).
 */
export function phraseAnalyse(a) {
  if (!a || typeof a !== 'object') return null;
  if (!a.disponible) {
    return a.raison === 'pas_de_pression'
      ? 'Analyse indisponible : aucun des modèles qui couvrent ce jour ne fournit la pression.' : null;
  }
  const pluie = textePluie(a);
  const phrases = [];
  const calme = a.ventFaible ? 'calme et stable' : 'stable';
  if (a.perturbe) {
    phrases.push(`Le temps se dégrade : un passage perturbé est ${a.perturbe.niveau}, avec ${pluie || `pluie annoncée par ${a.perturbe.avec} modèle${a.perturbe.avec > 1 ? 's' : ''} sur ${a.perturbe.nb}`}.`);
  } else if (pluie) {
    phrases.push(`${pluie.replace(/^./, (c) => c.toUpperCase())}.`);
  } else if (a.pluie && a.pluie.avec === 0) {
    const sec = a.pression.niveau !== 'basse' && a.pression.niveau !== 'tres_basse';
    const baisse = a.tendance24 && a.tendance24.sens === 'baisse';
    if (baisse) phrases.push('Pression en baisse, mais pas de pluie annoncée.');
    else if (sec) phrases.push(`Temps ${calme}${a.anticyclone ? ' (anticyclone)' : ''}, pas de pluie annoncée.`);
    else phrases.push('Pas de pluie annoncée.');
  } else {
    phrases.push('Pluie : donnée indisponible pour les modèles qui couvrent ce jour.');
  }

  const B = [];
  if (a.rotation) B.push(`vent qui tourne ${secteurVent(a.rotation.de)[0]} vers ${secteurVent(a.rotation.vers)[1]} par rapport à la veille`);
  if (a.remontee) B.push('après la baisse, remontée de pression le lendemain');
  if (a.ventFaible && a.vent) {
    B.push(a.vent.nb >= 2
      ? `vent faible prévu (${formatIntervalle(a.vent.min, a.vent.max, 'nd')})`
      : `vent faible prévu (${formatValeur(a.vent.mediane, 'nd')}, ${nomsModeles(a.vent.modeles)})`);
  }
  if (B.length) phrases.push(`${B.join(' ; ').replace(/^./, (c) => c.toUpperCase())}.`);

  if (a.accord === 'desaccord') {
    // La pluie est déjà dite dans la première phrase ; le désaccord dit toujours sur quoi il porte.
    const sujets = [];
    if (a.causesDesaccord.includes('vent') && a.vent) sujets.push({ nom: 'le vent', chiffre: `de ${formatNombre(a.vent.min)} à ${formatNombre(a.vent.max)} nd selon le modèle` });
    if (a.causesDesaccord.includes('pression')) sujets.push({ nom: 'la pression', chiffre: null });
    if (a.causesDesaccord.includes('pluie') && !pluie) sujets.push({ nom: 'la pluie', chiffre: null });
    if (sujets.length === 1 && sujets[0].chiffre) phrases.push(`Les modèles ne sont pas d'accord sur ${sujets[0].nom} : ${sujets[0].chiffre}.`);
    else if (sujets.length) {
      phrases.push(`Les modèles ne sont pas d'accord sur ${sujets.map((x) => (x.chiffre ? `${x.nom} (${x.chiffre})` : x.nom)).join(' ni sur ')}.`);
    }
  } else if (a.accord === 'accord') phrases.push('Les modèles sont d\'accord.');
  return `Analyse automatique : ${phrases.join(' ')}`;
}

/**
 * Détail chiffré de l'analyse (liste de phrases) : niveau de pression à l'heure retenue, tendances en hPa, modèles utilisés,
 * origine des règles. Vide si l'analyse est indisponible.
 */
export function detailAnalyse(a) {
  if (!a || !a.disponible) return [];
  const p = a.pression;
  const lignes = [];
  const qui = p.nb >= 2
    ? `${p.nb} modèles entre ${formatNombre(p.min, 1)} et ${formatNombre(p.max, 1)} hPa`
    : `selon ${nomsModeles(p.modeles)}`;
  lignes.push(`Pression à ${a.heurePression} h : ${NIVEAUX_PRESSION[p.niveau] || 'pression'}, ${formatNombre(p.mediane)} hPa (${qui}).`);
  const t = a.tendance24;
  if (t) {
    const valeur = t.nb >= 2 && signe(t.min) !== signe(t.max) ? `${signe(t.min)} à ${signe(t.max)}` : signe(t.delta);
    lignes.push(t.sens === 'stable' ? `Sur 24 h : pression stable (${valeur} hPa).`
      : `Sur 24 h : pression en ${t.sens === 'baisse' ? 'baisse' : 'hausse'}${t.marquee ? ' marquée' : ''} (${valeur} hPa).`);
  }
  if (a.tendance3h) {
    const c = a.tendance3h;
    lignes.push(c.sensible ? `Sur ${a.tendanceCourteH} h : ${c.sens === 'baisse' ? 'baisse' : 'hausse'} sensible (${signe(c.delta)} hPa).`
      : `Sur ${a.tendanceCourteH} h : pression stable (${signe(c.delta)} hPa).`);
  }
  lignes.push(`Modèles utilisés pour la pression : ${nomsModeles(p.modeles)}.`);
  lignes.push('Règles basées sur Météo-France et le Met Office, seuils réglables. '
    + "C'est un commentaire, pas une raison de naviguer ou de renoncer : vérifiez une balise en temps réel et les règles du plan d'eau.");
  return lignes;
}

// ---------------------------------------------------------------- météo visuelle

const LIBELLES_CIEL = {
  orage: 'Orage', neige: 'Neige', pluie: 'Pluie', bruine: 'Bruine', brouillard: 'Brouillard', nuageux: 'Nuageux', clair: 'Dégagé',
};

/** Mot du ciel (« Dégagé », « Pluie »...) ; ciel inconnu : « ciel indisponible ». */
export function libelleCiel(ciel) {
  return LIBELLES_CIEL[ciel] || 'ciel indisponible';
}

const PALIERS = {
  doux: { nom: 'Doux', message: 'Prévoir combi légère' },
  frais: { nom: 'Frais', message: 'Prévoir combi 4/3' },
  caille: { nom: 'Ça caille', message: 'Prévoir gants et cagoule' },
  gele: { nom: 'Gelé', message: 'Prévoir combi épaisse, gants, cagoule et chaussons' },
};

/** Nom du palier de froid (« Ça caille ») ; inconnu : « froid n/d ». */
export function libellePalier(palier) {
  return PALIERS[palier] ? PALIERS[palier].nom : 'froid n/d';
}
/** Nom du palier pour une ligne étroite : le nom entier, la pastille passe à la ligne si besoin. */
export function libellePalierCourt(palier) {
  return libellePalier(palier);
}
/** Message du palier (« Prévoir gants et cagoule ») ; inconnu : chaîne vide. */
export function messagePalier(palier) {
  return PALIERS[palier] ? PALIERS[palier].message : '';
}

/** Température « 4 °C » avec un vrai signe moins ; inconnue : « n/d ». */
export function formatTemp(x) {
  if (typeof x !== 'number' || !Number.isFinite(x)) return 'n/d';
  const r = Math.round(x);
  return `${r < 0 ? '\u2212' : ''}${Math.abs(r)} °C`;
}

/** Intervalle de températures « 4–8 °C » (une seule valeur si égales) ; inconnues : « n/d ». */
export function formatTempIntervalle(min, max) {
  if (typeof min !== 'number' || typeof max !== 'number') return 'n/d';
  const a = formatTemp(min);
  const b = formatTemp(max);
  if (a === b) return a;
  // Une borne négative : « de −2 à −1 °C » (« −2–−1 » se lit comme une soustraction).
  if (a.startsWith('−') || b.startsWith('−')) return `de ${a.replace(' °C', '')} à ${b}`;
  return `${a.replace(' °C', '')}–${b}`;
}

/**
 * Textes de la météo d'un créneau (résultat de core.meteoCreneau) :
 * { ciel: « Dégagé » | « Averse vers 14 h » | « ciel indisponible » | null (ciel inconnu et masquerCiel : accueil), temp: « 4–8 °C » | « température n/d », ressenti: « ressenti 1 °C » | null,
 *   palier: « Gelé » | null, message, pluie: « pluie 2,4 mm » | null, modele: « Météo : AROME HD » + « · ciel : ARPEGE » si emprunté,
 *   inconnues: « 2 heures sans donnée » | null, texte: phrase complète }.
 */
export function phraseMeteo(m, fuseau, { masquerCiel = false } = {}) {
  if (!m) return null;
  let ciel = m.ciel === null && masquerCiel ? null : libelleCiel(m.ciel);
  if (m.averseVers !== null && m.averseVers !== undefined) ciel = `Averse vers ${formatHeure(m.averseVers, fuseau)}`;
  const temp = m.tempMin === null ? 'température n/d' : formatTempIntervalle(m.tempMin, m.tempMax);
  const ressenti = m.ressentiMin === null ? null : `ressenti ${formatTemp(m.ressentiMin)}`;
  const palier = m.palier ? libellePalier(m.palier) : null;
  const message = m.palier ? messagePalier(m.palier) : '';
  const cumul = typeof m.pluieCumul === 'number' && formatNombre(m.pluieCumul, 1) !== '0' ? `pluie ${formatNombre(m.pluieCumul, 1)} mm` : null;
  const nb = (m.heuresInconnues || []).length;
  let modele = `Météo : ${formatModele(m.modele)}`;
  if (m.ciel !== null && m.cielEmprunte) modele += ` · ciel : ${formatModele(m.cielModele)}`;
  const tete = [ciel, [temp, ressenti].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  const froid = palier ? ` : ${palier}${message ? ` · ${message}` : ''}` : '';
  // Version compacte : le ressenti (c'est lui qui fixe le palier), sauf s'il égale l'air : alors seule la température.
  const compact = m.tempMin === null ? 'température n/d'
    : (m.ressentiMin === null || m.ressentiMin === m.tempMin ? temp : ressenti);
  return {
    ciel, temp, ressenti, compact, palier, message, pluie: cumul, modele,
    inconnues: nb ? `${nb} heure${nb > 1 ? 's' : ''} sans donnée` : null,
    texte: `${tete}${froid}${cumul ? ` · ${cumul}` : ''}`,
  };
}

// ---------------------------------------------------------------- spots

/** Lien « Voir sur la carte » (OpenStreetMap) d'un point, ou null si les coordonnées sont invalides. */
export function lienCarte(lat, lon) {
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)
      || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const a = Math.round(lat * 1e5) / 1e5;
  const o = Math.round(lon * 1e5) / 1e5;
  return `https://www.openstreetmap.org/?mlat=${a}&mlon=${o}#map=14/${a}/${o}`;
}

/** Distance d'une balise : « 4,2 km » (une décimale sous 10 km), ou « distance inconnue ». */
export function formatKm(km) {
  if (typeof km !== 'number' || !Number.isFinite(km)) return 'distance inconnue';
  return `${formatNombre(km < 10 ? Math.round(km * 10) / 10 : Math.round(km), km < 10 ? 1 : 0).replace(',0', '')} km`;
}

/**
 * Résumé d'un spot de la liste : « 6 directions · balise à 4,2 km · 45 min » (« route inconnue » sans temps de route).
 * `lac` = spot effectif (core.lacsEffectifs) ; `route` = temps de route en minutes ou undefined/null (inconnu).
 */
export function resumeSpot(lac, route) {
  const n = indicesSecteurs(lac.secteurs).length;
  const parts = [`${n} direction${n > 1 ? 's' : ''}`];
  if (!lac.balise) parts.push('pas de balise');
  else if (typeof lac.balise.distance_km === 'number') parts.push(`balise à ${formatKm(lac.balise.distance_km)}`);
  else parts.push(`balise ${lac.balise.nom || ''}`.trim());
  parts.push(typeof route === 'number' && Number.isFinite(route) ? formatDuree(route) : 'route inconnue');
  return parts.join(' · ');
}

/** Date et heure d'une dernière mesure de balise (ms) ou « aucune mesure ». */
export function mesureBalise(t, maintenant, fuseau) {
  if (typeof t !== 'number' || !Number.isFinite(t)) return 'aucune mesure connue';
  const age = Math.max(0, maintenant - t);
  if (age < 3600000) return `mesure il y a ${Math.max(1, Math.round(age / 60000))} min`;
  if (age < 48 * 3600000) return `mesure il y a ${Math.round(age / 3600000)} h`;
  return `dernière mesure le ${formatDateHeure(t, fuseau)}`;
}
