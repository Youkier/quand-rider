// alertes.js : texte d'une notification ntfy (une par passage) à partir des changements de core.changements.
// Module pur : aucun DOM, aucun fetch, jamais Date.now() (`maintenant` en paramètre), aucune règle de calcul :
// tout vient du bilan de core.js et des formats de texte.js. Utilisé par scripts/alerts.mjs.
//
// Format court (choix de Mathieu, 2026-12-05) : seulement les jours, un statut par jour, une ligne par statut.
//   Titre   : « Possible : jeu. 10, ven. 11, sam. 12 »   (le meilleur statut annoncé)
//   Message : « Annulé : dim. 13 »                         (les autres statuts, s'il y en a)
//             « Aide à la décision : … Prévision : ECMWF »
// Le détail (lac, heures, vent, aile, ressenti) est sur la page, ouverte d'un toucher.

import { jourLocal, ecartJours } from './core.js';
import { libelleStatut, lienProfond, jourCourt, formatModele } from './texte.js';

export const PIED = "Aide à la décision : vérifiez une balise et les règles du plan d'eau.";

// Du meilleur au moins bon : un jour prend le meilleur statut annoncé parmi ses lacs, les lignes suivent cet ordre.
const RANG = { go: 0, probable: 1, possible: 2, doute: 3, annule: 4 };
const comparerJours = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** « aujourd'hui », « demain sam. », « lun. 14 ». */
function jourAlerte(jour, aujourdhui) {
  const e = ecartJours(aujourdhui, jour);
  if (e === 0) return "aujourd'hui";
  if (e === 1) return `demain ${jourCourt(jour).split(' ')[0]}`;
  return jourCourt(jour);
}

/**
 * Notification d'un passage. aNotifier = résultat de core.changements ; passage = « 7h30 » ou « 18h » (sans effet sur le
 * texte) ; urlPage = adresse de la page ; profil et lacs = configuration effective (lacs inutilisés : le texte ne nomme
 * plus les lacs) ; maintenant = ms ; series ignoré (gardé pour la compatibilité de l'appel) ; bilan = bilan complet du
 * passage (core.bilan), pour donner à chaque jour le meilleur statut de tous les lacs (sans lui : les seuls changements).
 * Liste vide (ou sans statut annonçable) : null. Résultat : { titre, message, priorite (4 s'il y a un Go, sinon 3), clic }.
 */
export function messageAlerte({ aNotifier, passage, urlPage, profil, lacs, maintenant, series, bilan }) {
  void passage; void lacs; void series;
  const annonces = (aNotifier || []).filter((c) => c.statut in RANG);
  if (!annonces.length) return null;
  const aujourdhui = jourLocal(maintenant, profil.fuseau);

  // Un statut par jour qui a changé : le meilleur de ce jour-là, tous lacs confondus, y compris les lacs qui n'ont pas
  // changé (bilan complet) ; sinon « Annulé : jeu. » pourrait s'afficher alors qu'un autre lac reste en Go ce jour-là.
  const toutes = [
    ...annonces.map((c) => c.case || { jour: c.jour, statut: c.statut }),
    ...(bilan && Array.isArray(bilan.lacs) ? bilan.lacs.flatMap((l) => l.cases || []) : []),
  ].filter((c) => c && c.statut in RANG);
  const parJour = new Map();
  for (const jour of new Set(annonces.map((c) => c.jour))) {
    const duJour = toutes.filter((c) => c.jour === jour);
    const meilleur = Math.min(...duJour.map((c) => RANG[c.statut]));
    parJour.set(jour, { statut: Object.keys(RANG)[meilleur], cases: duJour.filter((c) => RANG[c.statut] === meilleur) });
  }
  const lignes = Object.keys(RANG)
    .map((statut) => {
      const jours = [...parJour].filter(([, v]) => v.statut === statut).map(([j]) => j).sort(comparerJours);
      return jours.length ? `${libelleStatut(statut)} : ${jours.map((j) => jourAlerte(j, aujourdhui)).join(', ')}` : null;
    })
    .filter(Boolean);

  // Modèles des créneaux positifs affichés (règle 3 : le modèle est toujours affiché).
  const modeles = [];
  for (const { statut, cases } of parJour.values()) {
    if (RANG[statut] > RANG.possible) continue;
    for (const c of cases) {
      if (!c.creneau) continue;
      const m = formatModele(c.modele);
      if (!modeles.includes(m)) modeles.push(m);
    }
  }
  const pied = `${PIED}${modeles.length ? ` Prévision : ${modeles.join(', ')}` : ''}`;

  // Un seul lac et un seul jour : le toucher ouvre son détail ; sinon la page d'accueil (bilan de tous les lacs).
  const unique = annonces.every((c) => c.lac === annonces[0].lac && c.jour === annonces[0].jour);

  return {
    titre: lignes[0],
    message: [...lignes.slice(1), pied].join('\n'),
    priorite: annonces.some((c) => c.statut === 'go') ? 4 : 3,
    clic: unique ? lienProfond(urlPage, annonces[0].lac, annonces[0].jour) : urlPage,
  };
}
