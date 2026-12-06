// page.js : point d'entrée de la page. Charge la configuration, les réglages du visiteur et les prévisions,
// puis affiche le bilan, le détail d'un lac et d'un jour, ou les réglages. Aucune règle de calcul ici :
// tout vient de core.js ; aucun innerHTML (textContent et createElement uniquement).

import { bilan, recommander, validerConfig, jourLocal } from './core.js';
import * as openmeteo from './openmeteo.js';
import { lienProfond, lireLienProfond, formatDateHeure, formatModeleResolution, formatModele } from './texte.js';
import { lireReglages, ecrireReglages, configurationEffective, lacsVisibles, ecartsVides } from './reglages.js';
import { h, remplacer } from './dom.js';
import { vueBilan } from './vue-bilan.js';
import { vueDetail } from './vue-detail.js';
import { vueReglages } from './vue-reglages.js';
import { vueSpots } from './vue-spots.js';

const { charger, cacheStockage } = openmeteo;

const racine = document.getElementById('app');
const params = new URLSearchParams(location.search);
// Mode exemple : seulement en local (127.0.0.1, localhost), jamais sur le site publié.
const hoteLocal = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
const exemple = hoteLocal && (params.get('exemple') === '1' || params.get('exemple') === '2') ? params.get('exemple') : null;
// Essai du chargement en deux temps, en mode exemple seulement : `historique=attente` (l'historique n'arrive jamais,
// pour les captures) ou `historique=lent` (il arrive après 1,5 s).
const essaiHistorique = exemple ? params.get('historique') : null;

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
  defauts: null, lacsBase: [], lacs: [], ecarts: ecartsVides(), profil: null, lacsAffiches: [],
  donnees: { series: [], soleil: [], balises: [], meta: { horodatage: {}, historiqueIndisponible: false, erreurs: [] } },
  maintenant: Date.now(), aujourdhui: '', bilan: null, reco: null, message: null, exemple,
  chargement: true, tendancesEnAttente: false, tendancesChargees: false, erreursConfig: [], rechargement: false,
  api: openmeteo, cache: null,
};

const suffixeExemple = exemple ? `exemple=${exemple}` : '';
e.hrefAccueil = () => (suffixeExemple ? `./?${suffixeExemple}` : './');
e.hrefReglages = () => `./?reglages=1${suffixeExemple ? `&${suffixeExemple}` : ''}`;
/** Liste des spots (sans argument), formulaire d'ajout (« nouveau ») ou de modification (identifiant du spot). */
e.hrefSpots = (cible) => `./?spots=1${cible ? `&spot=${encodeURIComponent(cible)}` : ''}${suffixeExemple ? `&${suffixeExemple}` : ''}`;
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

// Le nom « Quand Rider » de l'en-tête est un lien vers l'accueil (vue bilan, sans paramètre de détail).
document.getElementById('lien-accueil').addEventListener('click', (ev) => {
  if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
  ev.preventDefault();
  aller(e.hrefAccueil());
});
e.rendreVue = () => rendreVue(false);

// ---------------------------------------------------------------- calcul

function recalculer() {
  const r = configurationEffective(e.defauts.profil, e.lacsBase, e.ecarts);
  if (r.erreurs.length) e.erreursConfig = r.erreurs;
  // Spots effectifs : lacs du dépôt + spots personnels du visiteur, cochés ou non (les alertes gardent le dépôt).
  e.lacs = r.lacs;
  e.lacsAffiches = lacsVisibles(e.lacs);
  e.profil = r.profil;
  e.aujourdhui = jourLocal(e.maintenant, e.profil.fuseau);
  const { series, soleil, balises } = e.donnees;
  e.bilan = bilan({ lacs: e.lacsAffiches, profil: e.profil, series, soleil, balises, maintenant: e.maintenant });
  e.reco = recommander(e.bilan, e.profil);
}

e.appliquerEcarts = (ecarts) => {
  e.ecarts = ecarts;
  const persiste = exemple ? true : ecrireReglages(stockageLocal(), ecarts);
  recalculer();
  planifierRecharge();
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
  if (src.startsWith('courant:')) {
    const lac = e.lacs.find((l) => l.id === src.slice(8));
    return `Prévisions de ${lac ? lac.nom : src.slice(8)}`;
  }
  return src;
}

function bandeaux() {
  const bandes = [];
  if (exemple === '1') {
    bandes.push(h('p', { class: 'bandeau bandeau--exemple' }, 'Mode exemple : réponses réelles enregistrées le 3 déc. 2026, heure figée à 9 h. Deux spots, 6 jours de prévision.'));
  }
  if (exemple === '2') {
    bandes.push(h('p', { class: 'bandeau bandeau--exemple' }, 'DONNÉES FICTIVES : vent inventé pour voir tous les statuts. Ne pas se fier à ces prévisions.'));
  }
  for (const m of e.erreursConfig) bandes.push(h('p', { class: 'bandeau bandeau--erreur' }, `Réglages : ${m}`));
  if (e.rechargement) {
    bandes.push(h('p', { class: 'bandeau bandeau--attente', role: 'status' },
      'Chargement des prévisions des spots cochés… Un spot ajouté reste « indisponible » le temps de son arrivée.'));
  }
  // Emplacement de hauteur fixe : le message d'attente puis « Tendances à jour » (rien ne saute quand il change).
  // État normal : rien à afficher (seuls le chargement en cours et les erreurs ont un bandeau).
  if (!vueEnSaisie() && e.tendancesEnAttente) {
    bandes.push(h('p', { class: 'bandeau bandeau--attente bandeau--emplacement', role: 'status' },
      'Tendances en cours de chargement : les statuts affichés sont provisoires (au plus Possible).'));
  }
  if (!e.chargement && e.donnees.meta.historiqueIndisponible) {
    bandes.push(h('p', { class: 'bandeau bandeau--erreur', role: 'status' },
      "Tendances indisponibles : l'historique des prévisions n'a pas pu être chargé. Probable et Doute ne peuvent pas être calculés, les créneaux annoncés restent Possible."));
  }
  for (const m of e.donnees.meta.modelesIndisponibles || []) {
    const lac = e.lacs.find((l) => l.id === m.lac);
    if (!lac || !lac.actif) continue;
    bandes.push(h('p', { class: 'bandeau bandeau--attente' }, `${formatModele(m.modele)} indisponible ici (${lac.nom}) : ce modèle ne couvre pas ce point.`));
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

/** Écran de chargement : dit ce qui se passe, avec un squelette léger à la place de l'accueil. */
/** Écrans où l'on saisit : jamais redessinés par l'arrivée de nouvelles données. */
function vueEnSaisie() {
  const p = new URLSearchParams(location.search);
  return p.get('reglages') === '1' || p.get('spots') === '1';
}

/** Ligne discrète de l'accueil quand tous les spots ne sont pas cochés. */
function ligneSpots() {
  const n = e.lacsAffiches.length;
  const t = e.lacs.length;
  if (n >= t) return null;
  return h('p', { class: 'ligne-spots' }, `${n} spot${n > 1 ? 's' : ''} affiché${n > 1 ? 's' : ''} sur ${t} · `,
    e.a(e.hrefSpots(), {}, 'Mes spots'));
}

function vueAucunSpot() {
  return h('section', { class: 'detail' },
    h('h2', { id: 'titre-reco', tabindex: '-1' }, 'Aucun spot coché'),
    h('p', { class: 'vide' }, 'Cochez au moins un spot pour voir les prévisions.'),
    e.a(e.hrefSpots(), { class: 'bouton' }, 'Ouvrir Mes spots'));
}

function ecranChargement() {
  return h('section', { class: 'chargement', 'aria-labelledby': 'titre-chargement' },
    h('p', { class: 'chargement-titre', id: 'titre-chargement', role: 'status' }, 'Chargement des prévisions…'),
    h('p', { class: 'aide' }, 'Six spots, dix jours, plusieurs modèles météo : quelques secondes.'),
    h('ul', { class: 'squelette', 'aria-hidden': 'true' }, h('li'), h('li'), h('li')));
}

/** État à garder quand on redessine la même vue avec de nouvelles données : « Plus d'infos » ouverts, listes de choix. */
function capturerEtat() {
  const compte = new Map();
  const cle = (d) => {
    const t = (d.querySelector('summary') || { textContent: '' }).textContent.trim();
    const n = compte.get(t) || 0;
    compte.set(t, n + 1);
    return `${t}#${n}`;
  };
  const ouverts = new Set([...racine.querySelectorAll('details')].filter((d) => d.open).map(cle));
  const choix = {};
  for (const sel of racine.querySelectorAll('select[id]')) if (sel.id !== 'choix-lac') choix[sel.id] = sel.value;
  return { ouverts, choix, y: window.scrollY };
}

function restaurerEtat(etat) {
  const compte = new Map();
  for (const d of racine.querySelectorAll('details')) {
    const t = (d.querySelector('summary') || { textContent: '' }).textContent.trim();
    const n = compte.get(t) || 0;
    compte.set(t, n + 1);
    if (etat.ouverts.has(`${t}#${n}`)) d.open = true;
  }
  for (const [id, valeur] of Object.entries(etat.choix)) {
    const sel = document.getElementById(id);
    if (sel && sel.value !== valeur && [...sel.options].some((o) => o.value === valeur)) {
      sel.value = valeur;
      sel.dispatchEvent(new Event('change'));
    }
  }
  window.scrollTo(0, etat.y);
}

/** `conserver` : nouvelles données pour la même vue (position de défilement et éléments ouverts gardés). */
function rendreVue(remonter, conserver = false) {
  if (!e.defauts) return;
  const p = new URLSearchParams(location.search);
  const etat = conserver && !e.chargementAffiche ? capturerEtat() : null;
  document.body.classList.toggle('exemple', !!exemple);
  let contenu;
  let titre = 'Quand Rider – où et quand naviguer';
  if (p.get('reglages') === '1') {
    contenu = vueReglages(e);
    titre = 'Réglages – Quand Rider';
  } else if (p.get('spots') === '1') {
    contenu = vueSpots(e, p.get('spot'));
    titre = 'Mes spots – Quand Rider';
  } else if (e.chargement) {
    contenu = ecranChargement();
  } else {
    const lien = lireLienProfond(location.search);
    if (lien) {
      contenu = vueDetail(e, lien);
      const lac = e.lacs.find((l) => l.id === lien.lac);
      titre = `${lac ? lac.nom : lien.lac}, ${lien.jour} – Quand Rider`;
    } else if (!e.lacsAffiches.length) {
      contenu = vueAucunSpot();
    } else {
      contenu = [ligneSpots(), vueBilan(e)];
    }
  }
  remplacer(racine, bandeaux(), contenu);
  e.chargementAffiche = e.chargement && !vueEnSaisie();
  document.title = titre;
  document.getElementById('lien-accueil').setAttribute('href', e.hrefAccueil());
  document.getElementById('lien-reglages').setAttribute('href', e.hrefReglages());
  document.getElementById('lien-spots').setAttribute('href', e.hrefSpots());
  if (remonter) {
    window.scrollTo(0, 0);
    const titreVue = racine.querySelector('h2[tabindex="-1"]') || racine;
    titreVue.focus({ preventScroll: true });
  }
  if (etat) restaurerEtat(etat);
  majPied();
}

/** Nouvelles données (prévision courante seule, puis avec l'historique) : calcul puis affichage de la vue en cours. */
function afficherDonnees(donnees, enAttente) {
  e.donnees = donnees;
  if (e.tendancesEnAttente && !enAttente) e.tendancesChargees = true;
  e.tendancesEnAttente = enAttente;
  e.chargement = false;
  e.rechargement = false;
  recalculer();
  // Pas de redessin sous les réglages ni sous « Mes spots » : un formulaire en cours de saisie ne doit pas être effacé.
  if (vueEnSaisie()) { majPied(); return; }
  rendreVue(false, true);
}

// ---------------------------------------------------------------- chargement des prévisions

const DONNEES_VIDES = { series: [], soleil: [], balises: [], meta: { horodatage: {}, historiqueIndisponible: false, erreurs: [], modelesIndisponibles: [] } };
let jeton = 0;
let minuterie = null;
let signatures = new Map(); // id du spot -> signature (point + balise) des données chargées
let visees = new Map(); // signatures du dernier chargement LANCÉ (même s'il n'est pas fini) : référence du rechargement
let enCours = false;

const signatureDe = (l) => JSON.stringify([l.coordonnees.lat, l.coordonnees.lon, l.balise ? l.balise.id : null]);

/** Charge les spots cochés (deux temps : prévision courante, puis tendances). Un chargement plus récent annule le précédent. */
async function chargerDonnees() {
  const mon = ++jeton;
  const lacs = e.lacsAffiches;
  const nouvelles = new Map(lacs.map((l) => [l.id, signatureDe(l)]));
  visees = nouvelles;
  enCours = true;
  // Les données d'un spot dont le point ou la balise a changé ne sont plus valables : retirées, jamais gardées en silence.
  const valables = (x) => signatures.get(x.lac) === nouvelles.get(x.lac);
  e.donnees = {
    series: e.donnees.series.filter(valables), soleil: e.donnees.soleil.filter(valables), balises: e.donnees.balises.filter(valables),
    meta: e.donnees.meta,
  };
  signatures = new Map([...nouvelles].filter(([id]) => signatures.get(id) === nouvelles.get(id)));
  if (!lacs.length) { enCours = false; afficherDonnees(DONNEES_VIDES, false); return; }
  try {
    const final = await charger({
      lacs, profil: e.profil, cache: e.cache, maintenant: e.maintenant,
      surCourant: (partiel) => { if (mon === jeton) { signatures = nouvelles; afficherDonnees(partiel, true); } },
    });
    if (mon !== jeton) return;
    signatures = nouvelles;
    afficherDonnees(final, false);
  } catch (err) {
    if (mon === jeton) {
      visees = new Map(signatures); // rien de neuf n'est chargé : un nouveau changement de liste relancera le chargement
      afficherDonnees({ ...DONNEES_VIDES, meta: { horodatage: {}, historiqueIndisponible: true, erreurs: [{ source: 'chargement', message: err.message }], modelesIndisponibles: [] } }, false);
    }
  } finally {
    if (mon === jeton) enCours = false;
  }
}

/** Après une modification de la liste : recharge (une seule fois, après une courte pause) si les spots chargés ont changé. */
function planifierRecharge() {
  if (exemple || !e.defauts) return;
  // Comparaison avec le dernier chargement lancé, pas avec le dernier terminé : décocher puis recocher un spot
  // pendant qu'un chargement sans lui est en cours doit relancer un chargement avec lui.
  const change = e.lacsAffiches.length !== visees.size
    || e.lacsAffiches.some((l) => visees.get(l.id) !== signatureDe(l));
  clearTimeout(minuterie);
  if (!change) {
    if (!enCours) e.rechargement = false; // sinon le bandeau « Chargement… » resterait affiché pour rien
    return;
  }
  e.rechargement = true;
  minuterie = setTimeout(() => { e.maintenant = Date.now(); chargerDonnees(); }, 700);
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
  e.lacsBase = lacs;
  e.lacs = lacs;
  const stockage = stockageLocal();
  e.cache = stockage ? cacheStockage(stockage) : null;
  const lus = lireReglages(exemple ? null : stockage, profil, lacs);
  e.ecarts = lus.ecarts;
  e.erreursConfig = lus.erreurs;
  e.maintenant = Date.now();
  let modeleExemple = null;
  if (exemple) {
    // Mode exemple : doublures fictives de la recherche de lieux et de balises ; un spot personnel fictif en mode 2.
    modeleExemple = await import('./exemple.js');
    e.api = modeleExemple.apiExemple;
    e.cache = null;
    e.maintenant = modeleExemple.MAINTENANT_EXEMPLE;
    if (exemple === '2') e.ecarts = { ...e.ecarts, spots: [modeleExemple.SPOT_EXEMPLE] };
    if (exemple) e.ecarts = { ...e.ecarts, groupes: modeleExemple.GROUPES_EXEMPLE };
  }
  recalculer();
  rendreVue(false);
  window.addEventListener('popstate', () => rendreVue(true));

  // Deux temps : la prévision courante s'affiche dès qu'elle arrive, les tendances (historique) ensuite.
  try {
    if (exemple) {
      const { chargerExemple } = modeleExemple;
      const complet = await chargerExemple(exemple, e.lacsAffiches, profil);
      const ids = new Set(complet.lacs.map((l) => l.id));
      e.lacsBase = lacs.filter((l) => ids.has(l.id));
      if (essaiHistorique === 'attente' || essaiHistorique === 'lent') {
        afficherDonnees({
          ...complet, series: complet.series.filter((x) => !(x.decalage > 0)),
          meta: { ...complet.meta, historiqueIndisponible: false, historiqueEnAttente: true },
        }, true);
        if (essaiHistorique === 'attente') return;
        await new Promise((ok) => setTimeout(ok, 1500));
      }
      afficherDonnees(complet, false);
      return;
    }
    await chargerDonnees();
  } catch (err) {
    afficherDonnees({ ...DONNEES_VIDES, meta: { horodatage: {}, historiqueIndisponible: true, erreurs: [{ source: 'chargement', message: err.message }], modelesIndisponibles: [] } }, false);
  }
}

demarrer();
