// page.js : point d'entrée de la page. Charge la configuration, les réglages du visiteur et les prévisions,
// puis affiche le bilan, le détail d'un lac et d'un jour, ou les réglages. Aucune règle de calcul ici :
// tout vient de core.js ; aucun innerHTML (textContent et createElement uniquement).

import { bilan, recommander, validerConfig, jourLocal } from './core.js';
import { charger, cacheStockage } from './openmeteo.js';
import { lienProfond, lireLienProfond, formatDateHeure, formatModeleResolution } from './texte.js';
import { lireReglages, ecrireReglages, construireProfil, lacsVisibles, ecartsVides } from './reglages.js';
import { h, remplacer } from './dom.js';
import { vueBilan } from './vue-bilan.js';
import { vueDetail } from './vue-detail.js';
import { vueReglages } from './vue-reglages.js';

const racine = document.getElementById('app');
const params = new URLSearchParams(location.search);
// Mode exemple : seulement en local (127.0.0.1, localhost), jamais sur le site publié.
const hoteLocal = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
const exemple = hoteLocal && (params.get('exemple') === '1' || params.get('exemple') === '2') ? params.get('exemple') : null;

function stockageLocal() {
  try { return window.localStorage; } catch { return null; }
}

async function lireJson(chemin) {
  const r = await fetch(chemin);
  if (!r.ok) throw new Error(`HTTP ${r.status} pour ${chemin}`);
  return r.json();
}

// ---------------------------------------------------------------- état

const e = {
  defauts: null, lacs: [], ecarts: ecartsVides(), profil: null, lacsAffiches: [],
  donnees: { series: [], soleil: [], balises: [], meta: { horodatage: {}, historiqueIndisponible: false, erreurs: [] } },
  maintenant: Date.now(), aujourdhui: '', bilan: null, reco: null, message: null, exemple,
  chargement: true, erreursConfig: [],
};

const suffixeExemple = exemple ? `exemple=${exemple}` : '';
e.hrefAccueil = () => (suffixeExemple ? `./?${suffixeExemple}` : './');
e.hrefReglages = () => `./?reglages=1${suffixeExemple ? `&${suffixeExemple}` : ''}`;
e.hrefDetail = (lac, jour) => lienProfond('./', lac, jour) + (suffixeExemple ? `&${suffixeExemple}` : '');

/** Lien interne : vrai lien (clic droit, nouvel onglet), mais la navigation reste dans la page. */
e.a = (href, attributs, ...enfants) => {
  const a = h('a', { href, ...attributs }, ...enfants);
  a.addEventListener('click', (ev) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault();
    aller(href);
  });
  return a;
};

function aller(href) {
  history.pushState(null, '', href);
  rendreVue(true);
}
e.aller = aller;
e.rendreVue = () => rendreVue(false);

// ---------------------------------------------------------------- calcul

function recalculer() {
  const r = construireProfil(e.defauts.profil, e.lacs, e.ecarts);
  e.profil = r.profil;
  if (r.erreurs.length) e.erreursConfig = r.erreurs;
  e.lacsAffiches = lacsVisibles(e.lacs, e.ecarts);
  e.aujourdhui = jourLocal(e.maintenant, e.profil.fuseau);
  const { series, soleil, balises } = e.donnees;
  e.bilan = bilan({ lacs: e.lacsAffiches, profil: e.profil, series, soleil, balises, maintenant: e.maintenant });
  e.reco = recommander(e.bilan, e.profil);
}

e.appliquerEcarts = (ecarts) => {
  e.ecarts = ecarts;
  const persiste = exemple ? true : ecrireReglages(stockageLocal(), ecarts);
  recalculer();
  return persiste;
};

// ---------------------------------------------------------------- affichage

const NOMS_SOURCES = { courant: 'Prévisions des modèles', historique: 'Historique des prévisions (tendances)' };

function nomSource(src) {
  if (NOMS_SOURCES[src]) return NOMS_SOURCES[src];
  if (src.startsWith('balise:')) {
    const lac = e.lacs.find((l) => l.id === src.slice(7));
    return `Balise de ${lac ? lac.nom : src.slice(7)}`;
  }
  return src;
}

function bandeaux() {
  const bandes = [];
  if (exemple === '1') {
    bandes.push(h('p', { class: 'bandeau bandeau--exemple' }, 'Mode exemple : réponses réelles enregistrées le 3 déc. 2026, heure figée à 9 h. Deux lacs, 6 jours de prévision.'));
  }
  if (exemple === '2') {
    bandes.push(h('p', { class: 'bandeau bandeau--exemple' }, 'DONNÉES FICTIVES : vent inventé pour voir tous les statuts. Ne pas se fier à ces prévisions.'));
  }
  for (const m of e.erreursConfig) bandes.push(h('p', { class: 'bandeau bandeau--erreur' }, `Réglages : ${m}`));
  if (!e.chargement && e.donnees.meta.historiqueIndisponible) {
    bandes.push(h('p', { class: 'bandeau bandeau--erreur', role: 'status' },
      "Tendances indisponibles : l'historique des prévisions n'a pas pu être chargé. Probable et Doute ne peuvent pas être calculés, les créneaux annoncés restent Possible."));
  }
  for (const er of e.donnees.meta.erreurs) {
    bandes.push(h('p', { class: 'bandeau bandeau--erreur' }, `${nomSource(er.source)} : indisponible pour le moment (${er.message}). Les cases concernées affichent « indisponible ».`));
  }
  return bandes;
}

function majPied() {
  const el = document.getElementById('maj');
  const hd = e.donnees.meta.horodatage || {};
  const f = e.profil ? e.profil.fuseau : 'Europe/Paris';
  const ligne = (nom, t) => `${nom} : ${typeof t === 'number' ? formatDateHeure(t, f) : 'indisponible'}`;
  const lignes = [ligne('Prévisions des modèles', hd.courant), ligne('Historique des prévisions', hd.historique)];
  if (e.lacs.some((l) => l.balise)) lignes.push(ligne('Balises', hd.balises));
  remplacer(el, lignes.map((l) => h('li', {}, l)));
  const modeles = document.getElementById('modeles');
  const ids = e.profil ? e.profil.previsions.modeles : [];
  remplacer(modeles, ids.map((m) => h('li', {}, formatModeleResolution(m))));
}

function rendreVue(remonter) {
  if (!e.defauts) return;
  const p = new URLSearchParams(location.search);
  document.body.classList.toggle('exemple', !!exemple);
  let contenu;
  let titre = 'Quand Rider – où et quand naviguer';
  if (e.chargement) {
    contenu = h('p', { class: 'vide', role: 'status' }, 'Chargement des prévisions…');
  } else if (p.get('reglages') === '1') {
    contenu = vueReglages(e);
    titre = 'Réglages – Quand Rider';
  } else {
    const lien = lireLienProfond(location.search);
    if (lien) {
      contenu = vueDetail(e, lien);
      const lac = e.lacs.find((l) => l.id === lien.lac);
      titre = `${lac ? lac.nom : lien.lac}, ${lien.jour} – Quand Rider`;
    } else {
      contenu = vueBilan(e);
    }
  }
  remplacer(racine, bandeaux(), contenu);
  document.title = titre;
  const lienReglages = document.getElementById('lien-reglages');
  lienReglages.setAttribute('href', e.hrefReglages());
  if (remonter) {
    window.scrollTo(0, 0);
    const titreVue = racine.querySelector('h2[tabindex="-1"]') || racine;
    titreVue.focus({ preventScroll: true });
  }
  majPied();
}

// ---------------------------------------------------------------- démarrage

function erreurFatale(message) {
  remplacer(racine, h('p', { class: 'bandeau bandeau--erreur', role: 'alert' }, message));
}

async function demarrer() {
  let profil;
  let lacs;
  try {
    [profil, { lacs }] = await Promise.all([lireJson('config/profile.json'), lireJson('config/lakes.json')]);
  } catch (err) {
    erreurFatale(`Configuration illisible (${err.message}). La page ne peut pas calculer de prévision.`);
    return;
  }
  const erreurs = validerConfig(profil, lacs);
  if (erreurs.length) { erreurFatale(`Configuration invalide : ${erreurs.join(' ; ')}`); return; }

  e.defauts = { profil, lacs };
  e.lacs = lacs;
  const lus = lireReglages(exemple ? null : stockageLocal(), profil, lacs);
  e.ecarts = lus.ecarts;
  e.erreursConfig = lus.erreurs;
  e.maintenant = Date.now();
  recalculer();
  rendreVue(false);
  window.addEventListener('popstate', () => rendreVue(true));

  // Prévisions : toujours pour tous les lacs (même requête, même cache) ; le masquage se fait à l'affichage.
  try {
    if (exemple) {
      const { chargerExemple, MAINTENANT_EXEMPLE } = await import('./exemple.js');
      e.maintenant = MAINTENANT_EXEMPLE;
      e.donnees = await chargerExemple(exemple, lacs, profil);
      e.lacs = e.donnees.lacs;
    } else {
      const stockage = stockageLocal();
      e.donnees = await charger({
        lacs, profil: e.profil, cache: stockage ? cacheStockage(stockage) : null, maintenant: e.maintenant,
      });
    }
  } catch (err) {
    e.donnees = { series: [], soleil: [], balises: [], meta: { horodatage: {}, historiqueIndisponible: true, erreurs: [{ source: 'chargement', message: err.message }] } };
  }
  e.chargement = false;
  recalculer();
  rendreVue(false);
}

demarrer();
