// alertes.js : texte d'une notification ntfy (une par passage) à partir des changements de core.changements.
// Module pur : aucun DOM, aucun fetch, jamais Date.now() (`maintenant` en paramètre), aucune règle de calcul :
// tout vient du bilan de core.js (dont meteoCreneau pour le ressenti) et des formats de texte.js.
// Utilisé par scripts/alerts.mjs.

import { jourLocal, ecartJours, meteoCreneau } from './core.js';
import {
  libelleStatut, lienProfond, jourCourt, formatPlage, formatIntervalle, formatNombre, formatDirection,
  formatModele, formatTemp, libellePalier, precisionStatut,
} from './texte.js';
import { resumeCreneau, nomAile } from './resume.js';

export const LIGNES_MAX = 6;
export const OCTETS_MAX = 4096;
export const PIED = "Aide à la décision : vérifiez une balise et les règles du plan d'eau.";

const POSITIFS = { go: 3, probable: 2, possible: 1 };
// Ordre des lignes : un créneau retenu qui tombe d'abord, puis du meilleur au moins bon.
const ORDRE = { annule: 0, doute: 1, go: 2, probable: 3, possible: 4 };
const octets = (texte) => new TextEncoder().encode(texte).length;
const comparerJours = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** « aujourd'hui », « demain sam. », « lun. 14 ». */
function jourAlerte(jour, aujourdhui) {
  const e = ecartJours(aujourdhui, jour);
  if (e === 0) return "aujourd'hui";
  if (e === 1) return `demain ${jourCourt(jour).split(' ')[0]}`;
  return jourCourt(jour);
}

/** « Go demain sam. · Aydat 13 h–17 h » (créneau absent : le lac seul). */
function entete(c, nomLac, profil, aujourdhui) {
  const plage = c.case && c.case.creneau ? ` ${formatPlage(c.case.creneau.debut, c.case.creneau.fin, profil.fuseau)}` : '';
  return `${libelleStatut(c.statut)} ${jourAlerte(c.jour, aujourdhui)} · ${nomLac}${plage}`;
}

/** Raison courte d'un Doute, d'après les données de la case (tendance, modèle qui a perdu le créneau). */
function raisonDoute(cas) {
  if (cas.tendance && cas.tendance.sens === 'baisse') return precisionStatut('doute').toLowerCase();
  if ((cas.parModele || []).some((m) => m.perdu)) return 'un modèle a perdu le créneau';
  return precisionStatut('doute').toLowerCase();
}

/** « baissé (rafales fortes) », « baissé (froid) » ou les deux. */
function motBaisse(baisse) {
  const types = baisse && Array.isArray(baisse.causes) ? baisse.causes.map((c) => c.type) : [];
  const mots = [];
  if (types.includes('rafales')) mots.push('rafales fortes');
  if (types.includes('froid')) mots.push('froid');
  return mots.length ? `baissé (${mots.join(', ')})` : null;
}

/** Partie utile d'un changement : vent, aile, ressenti, baisse (Go, Probable, Possible) ; raison (Doute) ; « plus de créneau » (Annulé). */
function details(c, profil, seriesLac) {
  const cas = c.case || {};
  if (c.statut === 'annule') return 'plus de créneau';
  if (c.statut === 'doute') return raisonDoute(cas);
  if (!cas.creneau) return 'créneau indisponible';
  const r = resumeCreneau(cas.creneau, null, profil);
  const dir = r.dir === null ? 'direction indisponible' : formatDirection(r.dir);
  const raf = r.rafalesMax === null ? 'raf. indisponibles' : `raf. ${formatNombre(r.rafalesMax)}`;
  const parties = [
    `${formatIntervalle(r.ventMin, r.ventMax, 'nd')} ${dir}, ${raf}`,
    r.ailes.length
      ? `${r.ailes.length > 1 ? 'ailes' : 'aile'} ${r.ailes.map((id) => nomAile(profil, id)).join(' puis ')}`
      : 'aile indisponible',
  ];
  if (seriesLac && cas.modele) {
    const m = meteoCreneau(seriesLac, cas.modele, cas.creneau.debut, cas.creneau.fin, { profil, emprunterCiel: false });
    if (m.ressentiMin !== null) parties.push(`ressenti ${formatTemp(m.ressentiMin)}${m.palier ? ` (${libellePalier(m.palier)})` : ''}`);
  }
  const baisse = motBaisse(cas.baisse);
  if (baisse) parties.push(baisse);
  return parties.join(' · ');
}

const pluriel = (n, un, plusieurs) => `${n} ${n === 1 ? un : plusieurs}`;

/**
 * Notification d'un passage. aNotifier = résultat de core.changements ; passage = « 7h30 » ou « 18h » (sans effet sur le
 * texte) ; urlPage = adresse de la page (le lien profond s'y ajoute) ; profil et lacs = configuration effective ;
 * maintenant = ms ; series (facultatif) = séries de prévision du passage, pour le ressenti (sans elles, il n'est pas écrit).
 * Liste vide (ou sans statut annonçable) : null. Résultat : { titre, message, priorite (4 s'il y a un Go, sinon 3), clic }.
 */
export function messageAlerte({ aNotifier, passage, urlPage, profil, lacs, maintenant, series }) {
  void passage;
  const annonces = (aNotifier || []).filter((c) => c.statut in ORDRE);
  if (!annonces.length) return null;
  const aujourdhui = jourLocal(maintenant, profil.fuseau);
  const nom = (id) => ((lacs || []).find((l) => l.id === id) || {}).nom || id;

  const tries = [...annonces].sort((a, b) => ORDRE[a.statut] - ORDRE[b.statut] || comparerJours(a.jour, b.jour));
  // Titre : le meilleur créneau positif (puis le plus proche) ; sinon l'Annulé ou le Doute le plus proche.
  const positifs = annonces.filter((c) => POSITIFS[c.statut])
    .sort((a, b) => POSITIFS[b.statut] - POSITIFS[a.statut] || comparerJours(a.jour, b.jour));
  const premier = positifs[0] || [...annonces].sort((a, b) => comparerJours(a.jour, b.jour) || ORDRE[a.statut] - ORDRE[b.statut])[0];

  const autres = annonces.filter((c) => c !== premier);
  const annules = autres.filter((c) => c.statut === 'annule').length;
  const doutes = autres.filter((c) => c.statut === 'doute').length;
  const dont = [annules ? pluriel(annules, 'annulé', 'annulés') : null, doutes ? `${doutes} en doute` : null].filter(Boolean);
  const suite = autres.length ? ` (+${autres.length}${dont.length ? `, dont ${dont.join(', ')}` : ''})` : '';
  const titre = `${entete(premier, nom(premier.lac), profil, aujourdhui)}${suite}`;

  const seriesDe = (c) => (series ? series.filter((s) => s.lac === c.lac) : null);
  const ligne = (c) => (annonces.length === 1
    ? details(c, profil, seriesDe(c))
    : `${entete(c, nom(c.lac), profil, aujourdhui)} · ${details(c, profil, seriesDe(c))}`);
  const lignes = tries.map(ligne);

  const corps = (n) => {
    const l = lignes.slice(0, n);
    if (lignes.length > n) l.push(`et ${lignes.length - n} ${lignes.length - n === 1 ? 'autre' : 'autres'}`);
    const affichees = new Set([...tries.slice(0, n), premier]);
    const modeles = [];
    for (const c of affichees) {
      if (c.statut === 'annule' || c.statut === 'doute' || !(c.case && c.case.creneau)) continue;
      const m = formatModele(c.case.modele);
      if (!modeles.includes(m)) modeles.push(m);
    }
    return `${l.join('\n')}\n\n${PIED}${modeles.length ? ` Prévision : ${modeles.join(', ')}` : ''}`;
  };
  let gardees = Math.min(lignes.length, LIGNES_MAX);
  let message = corps(gardees);
  while (octets(message) > OCTETS_MAX - 200 && gardees > 1) message = corps(--gardees);

  return {
    titre,
    message,
    priorite: annonces.some((c) => c.statut === 'go') ? 4 : 3,
    clic: lienProfond(urlPage, premier.lac, premier.jour),
  };
}
