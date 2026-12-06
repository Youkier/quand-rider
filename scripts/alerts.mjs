// Alertes ntfy : calcule les changements de statut et, avec --envoyer, envoie UNE notification.
// Node 24, aucune dépendance, fetch natif. Toute la logique de décision est dans site/src (core.js,
// alertes.js) ; ce script ne fait que charger, appeler, envoyer et écrire l'état (docs/etape6.md).
//
//   node scripts/alerts.mjs [--passage=7h30|18h] [--etat=<chemin>] [--envoyer] [--ecrire-etat] [--maintenant=<ISO>]
//
// À blanc par défaut : affiche ce qui serait envoyé, n'écrit pas l'état (sauf --ecrire-etat, pour les essais).
// Codes de sortie : 0 succès ; 1 données incomplètes, état illisible ou envoi en échec ; 2 mauvais usage.
// Le canal ntfy (NTFY_TOPIC) n'apparaît jamais dans la sortie, une erreur ou l'état ; la réponse de ntfy
// n'est jamais affichée (son code HTTP seulement).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const URL_PAGE = 'https://youkier.github.io/quand-rider/';
export const URL_NTFY = 'https://ntfy.sh/';
export const TOPIC_LONGUEUR_MIN = 20;
export const TAILLE_MAX_OCTETS = 4096; // limite des messages ntfy (docs.ntfy.sh/publish)
export const DELAI_METEO_MS = 30000;
export const DELAI_NTFY_MS = 15000;
const OPTIONS_CONNUES = new Set(['passage', 'etat', 'envoyer', 'ecrire-etat', 'maintenant']);

const racine = (chemin) => fileURLToPath(new URL(`../${chemin}`, import.meta.url));

// ---------------------------------------------------------------- options

/** argv (sans node ni script) -> { options } ou { erreur } (mauvais usage). */
export function lireOptions(argv) {
  const options = { passage: null, etat: null, envoyer: false, ecrireEtat: false, maintenant: null };
  for (const arg of argv) {
    const m = /^--([a-z-]+)(?:=(.*))?$/.exec(arg);
    if (!m || !OPTIONS_CONNUES.has(m[1])) return { erreur: `option inconnue : ${String(arg).slice(0, 40)}` };
    const [, nom, valeur] = m;
    if (nom === 'envoyer' || nom === 'ecrire-etat') {
      if (valeur !== undefined) return { erreur: `--${nom} ne prend pas de valeur` };
      if (nom === 'envoyer') options.envoyer = true; else options.ecrireEtat = true;
    } else {
      if (!valeur) return { erreur: `--${nom} demande une valeur (--${nom}=...)` };
      if (nom === 'passage') {
        if (valeur !== '7h30' && valeur !== '18h') return { erreur: '--passage vaut 7h30 ou 18h' };
        options.passage = valeur;
      } else if (nom === 'etat') {
        options.etat = valeur;
      } else {
        const t = Date.parse(valeur);
        if (!Number.isFinite(t)) return { erreur: '--maintenant demande une date ISO (2026-12-05T17:00:00Z)' };
        options.maintenant = t;
      }
    }
  }
  return { options };
}

// ---------------------------------------------------------------- petites fonctions pures

/** Sans --passage : avant 13 h (heure de Paris) = 7h30, sinon 18h. */
export function deduirePassage(maintenant, heureLocale, fuseau) {
  return heureLocale(maintenant, fuseau) < 13 ? '7h30' : '18h';
}

/**
 * Heures de silence (choix de Mathieu, 2026-12-06) : un passage planifié que GitHub lance en retard, entre
 * profil.alertes.silence_debut_h et silence_fin_h (heure de Paris), n'envoie rien et n'écrit rien ; les changements
 * partent au passage suivant. Sans réglage : pas de silence.
 */
export function enSilence(maintenant, heureLocale, profil) {
  const a = profil && profil.alertes;
  if (!a || !Number.isInteger(a.silence_debut_h) || !Number.isInteger(a.silence_fin_h)) return false;
  const h = heureLocale(maintenant, profil.fuseau);
  return a.silence_debut_h > a.silence_fin_h
    ? h >= a.silence_debut_h || h < a.silence_fin_h
    : h >= a.silence_debut_h && h < a.silence_fin_h;
}

/** Jours couverts par le passage : J pour 7h30, tous les jours du bilan (J à J+10) pour 18h. */
export function joursDuPassage(passage, joursDuBilan) {
  return passage === '7h30' ? joursDuBilan.slice(0, 1) : [...joursDuBilan];
}

/**
 * Données incomplètes (docs/etape6.md) : erreur de la source courante ou historique, tendances
 * indisponibles ou modèle indisponible pour un lac. Une panne de balise ne compte pas.
 * Rend la liste des raisons (vide = complet), sans aucune donnée sensible.
 */
export function raisonsIncompletes(charge) {
  const meta = (charge && charge.meta) || {};
  const raisons = [];
  for (const e of meta.erreurs || []) {
    if (/^(courant|historique)/.test(e.source)) raisons.push(`source ${e.source} en échec (${e.message})`);
  }
  if (meta.historiqueIndisponible && !raisons.some((r) => r.startsWith('source historique'))) {
    raisons.push('historique indisponible');
  }
  for (const m of meta.modelesIndisponibles || []) raisons.push(`modèle ${m.modele} indisponible pour ${m.lac}`);
  if (!charge || !charge.series || !charge.series.length) raisons.push('aucune série reçue');
  return raisons;
}

/** JSON lisible, clés triées à tous les niveaux. */
export function jsonTrie(valeur) {
  const trier = (v) => {
    if (Array.isArray(v)) return v.map(trier);
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.keys(v).sort().map((k) => [k, trier(v[k])]));
    }
    return v;
  };
  return `${JSON.stringify(trier(valeur), null, 2)}\n`;
}

/** Corps JSON pour ntfy (docs.ntfy.sh/publish, « Publish as JSON ») : le canal est dans le corps, jamais dans l'URL. */
export function corpsNtfy(topic, { titre, message, priorite, clic }) {
  return JSON.stringify({ topic, title: titre, message, priority: priorite, click: clic });
}

// ---------------------------------------------------------------- dépendances (importées à la demande)

async function dependancesParDefaut() {
  const [reglages, core, alertes, openmeteo] = await Promise.all([
    import('../site/src/reglages.js'),
    import('../site/src/core.js'),
    import('../site/src/alertes.js'),
    import('../site/src/openmeteo.js'),
  ]);
  return {
    configurationEffective: reglages.configurationEffective,
    ecartsVides: reglages.ecartsVides,
    bilan: core.bilan,
    changements: core.changements,
    heureLocale: core.heureLocale,
    messageAlerte: alertes.messageAlerte,
    charger: openmeteo.charger,
  };
}

const avecDelai = (fetchFn, ms) => (url, opts = {}) => fetchFn(url, { ...opts, signal: AbortSignal.timeout(ms) });

// ---------------------------------------------------------------- exécution (testable)

/**
 * Exécute un passage. Tout ce qui touche au monde extérieur est injecté.
 * - lireFichier(chemin) -> texte, ou null si le fichier n'existe pas ;
 * - ecrireFichier(chemin, texte) ;
 * - journal(ligne) ; maintenant : ms (surchargé par --maintenant) ; deps : doublures facultatives (tests).
 * Rend le code de sortie (0, 1 ou 2).
 */
export async function executer({
  argv = [], env = {}, fetchFn = globalThis.fetch, lireFichier, ecrireFichier,
  maintenant = Date.now(), journal = () => {}, deps = null,
}) {
  const topic = typeof env.NTFY_TOPIC === 'string' ? env.NTFY_TOPIC : '';
  // Défense en profondeur : même par accident, le canal ne sort jamais dans une ligne de journal.
  const dire = (ligne) => journal(topic ? String(ligne).split(topic).join('***') : String(ligne));
  const echec = (ligne) => dire(`ERREUR : ${ligne}`);

  const { options, erreur } = lireOptions(argv);
  if (erreur) { echec(erreur); return 2; }
  const t = options.maintenant ?? maintenant;
  const cheminEtat = options.etat || racine('state.json');

  if (options.envoyer && topic.length < TOPIC_LONGUEUR_MIN) {
    echec(`NTFY_TOPIC manquant ou trop court (au moins ${TOPIC_LONGUEUR_MIN} caractères) : aucun envoi possible.`);
    return 1;
  }

  const d = deps || await dependancesParDefaut();
  let defauts; let lacsDepot; let etatPrecedent;
  try {
    defauts = JSON.parse(lireFichier(racine('site/config/profile.json')));
    lacsDepot = JSON.parse(lireFichier(racine('site/config/lakes.json'))).lacs;
    const brut = lireFichier(cheminEtat);
    etatPrecedent = brut === null || brut === undefined || brut.trim() === '' ? null : JSON.parse(brut);
  } catch (e) {
    echec(`configuration ou état illisible (${e && e.name ? e.name : 'erreur'}) : rien n'est envoyé ni écrit.`);
    return 1;
  }

  const config = d.configurationEffective(defauts, lacsDepot, d.ecartsVides ? d.ecartsVides() : { version: 4 });
  if (config.erreurs && config.erreurs.length) {
    echec(`configuration invalide : ${config.erreurs.join(' ; ')}`);
    return 1;
  }
  const { profil, lacs } = config;
  // Passage planifié (sans --passage) lancé pendant les heures de silence : rien n'est envoyé ni écrit.
  if (!options.passage && enSilence(t, d.heureLocale, profil)) {
    dire(`Heures de silence (${profil.alertes.silence_debut_h} h – ${profil.alertes.silence_fin_h} h, heure de Paris) : passage en retard, rien n'est envoyé ni écrit ; le passage suivant annoncera les changements.`);
    return 0;
  }
  const passage = options.passage || deduirePassage(t, d.heureLocale, profil.fuseau);

  let charge;
  try {
    charge = await d.charger({ lacs, profil, fetchFn: avecDelai(fetchFn, DELAI_METEO_MS), cache: null, maintenant: t });
  } catch (e) {
    echec(`chargement des prévisions impossible (${e && e.name ? e.name : 'erreur'}) : rien n'est envoyé ni écrit.`);
    return 1;
  }
  for (const e of (charge.meta && charge.meta.erreurs) || []) {
    if (/^balise/.test(e.source)) dire(`Balise indisponible (${e.source}) : ${e.message}`);
  }
  const raisons = raisonsIncompletes(charge);
  if (raisons.length) {
    echec(`données incomplètes, ni envoi ni écriture de l'état :\n- ${raisons.join('\n- ')}`);
    return 1;
  }

  const leBilan = d.bilan({ lacs, profil, series: charge.series, soleil: charge.soleil, balises: charge.balises, maintenant: t });
  const jours = joursDuPassage(passage, leBilan.jours);
  const { aNotifier, etat } = d.changements(etatPrecedent, leBilan, { jours });
  const message = d.messageAlerte({ aNotifier, passage, urlPage: URL_PAGE, profil, lacs, maintenant: t, series: charge.series, bilan: leBilan });
  dire(`Passage ${passage} : ${jours.length} jour(s) examiné(s), ${aNotifier.length} changement(s) à notifier.`);

  let envoye = false;
  if (message) {
    dire(`Titre : ${message.titre}`);
    dire(`Priorité : ${message.priorite}`);
    dire(`Clic : ${message.clic}`);
    dire(`Message :\n${message.message}`);
    if (!options.envoyer) {
      dire('À blanc : rien n\'est envoyé (--envoyer pour un envoi réel).');
    } else {
      const octets = Buffer.byteLength(message.message, 'utf8');
      if (octets >= TAILLE_MAX_OCTETS) {
        echec(`message de ${octets} octets (limite ntfy : ${TAILLE_MAX_OCTETS}) : rien n'est envoyé ni écrit.`);
        return 1;
      }
      let statut;
      try {
        const reponse = await fetchFn(URL_NTFY, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: corpsNtfy(topic, message),
          redirect: 'error',
          signal: AbortSignal.timeout(DELAI_NTFY_MS),
        });
        statut = reponse.status;
        // La réponse de ntfy n'est jamais lue ni affichée (elle peut contenir le canal).
        if (reponse.body && typeof reponse.body.cancel === 'function') reponse.body.cancel().catch(() => {});
      } catch (e) {
        echec(`envoi à ntfy impossible (${e && e.name ? e.name : 'erreur'}) : l'état n'est pas écrit.`);
        return 1;
      }
      if (!(statut >= 200 && statut < 300)) {
        echec(`ntfy a répondu HTTP ${statut} : l'état n'est pas écrit.`);
        return 1;
      }
      dire(`ntfy : HTTP ${statut}, notification envoyée.`);
      envoye = true;
    }
  } else {
    dire('Rien à envoyer.');
  }

  if (envoye || (!message && options.envoyer) || options.ecrireEtat) {
    ecrireFichier(cheminEtat, jsonTrie(etat));
    dire('État écrit.');
  } else {
    dire('État non écrit.');
  }
  return 0;
}

// ---------------------------------------------------------------- point d'entrée mince

async function main() {
  const code = await executer({
    argv: process.argv.slice(2),
    env: process.env,
    fetchFn: globalThis.fetch,
    lireFichier: (chemin) => {
      try { return readFileSync(chemin, 'utf8'); } catch (e) { if (e && e.code === 'ENOENT') return null; throw e; }
    },
    ecrireFichier: (chemin, texte) => writeFileSync(chemin, texte, 'utf8'),
    maintenant: Date.now(),
    journal: (ligne) => console.log(ligne),
  });
  process.exitCode = code;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
