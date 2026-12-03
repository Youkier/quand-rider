// exemple.js : mode exemple de la page, pour des captures stables. Chargé seulement sur 127.0.0.1 / localhost,
// jamais sur le site publié.
//  ?exemple=1 : réponses réelles enregistrées le 3 déc. 2026 (copies de tests/fixtures/), deux lacs, jours calmes.
//  ?exemple=2 : scénario FICTIF (vent inventé, six lacs, onze jours) qui montre tous les statuts ; la page affiche
//               le bandeau « DONNÉES FICTIVES ». Les marges varient d'un run à l'autre pour que la grille des modèles
//               soit parlante.
// Aucune donnée sensible : réponses publiques d'Open-Meteo et d'OpenWindMap.

import { normaliser, normaliserBalise } from './openmeteo.js';
import { jourLocal } from './core.js';

// « Maintenant » figé : 3 déc. 2026, 9 h (Paris), premier jour des réponses enregistrées.
export const MAINTENANT_EXEMPLE = Date.parse('2026-12-03T08:00:00Z');
export const LACS_EXEMPLE_REEL = ['aydat', 'vichy'];
const H = 3600000;
const JOUR = 24 * H;
const NB_JOURS = 11;

async function lireJson(chemin) {
  const r = await fetch(chemin);
  if (!r.ok) throw new Error(`HTTP ${r.status} (${chemin})`);
  return r.json();
}

// ---------------------------------------------------------------- scénario fictif

// Pour chaque lac, un élément par jour (0 = aujourd'hui) : null (calme) ou { r: [aujourd'hui, hier, il y a 2 j,
// il y a 3 j] } = vent moyen (nœuds) du créneau 10 h-17 h dans le run correspondant ; `dis` = vent imposé à
// certains modèles dans tous leurs runs ; `orage` = heures locales d'orage (tous modèles).
const SC = (r, plus = {}) => ({ r, ...plus });
const SCENARIO = {
  aydat: [
    SC([16, 15, 14, 14]), SC([15, 13, 11, 10], { dis: { gfs: 9 } }), null, SC([14, 14, 14, 14], { dis: { arome_hd: 7, arpege: 7, icon_eu: 7, icon_global: 7, gfs: 7, gem: 7 } }), null, null, null,
    SC([15, 15, 15, 15]), SC([14, 14, 14, 14]), null, null,
  ],
  vichy: [
    null, SC([7, 13, 13, 12]), SC([13, 14.5, 16, 17]),
    SC([14, 14, 14, 14], { dis: { arpege: 7, icon_eu: 7, icon_global: 7, gfs: 7, gem: 7 } }),
    SC([12.5, 14, 16, 17]), null, null, SC([14, 14, 14, 14]), null, null, null,
  ],
  bort: [
    null, SC([15, 13, 11, 10]), null, null, SC([12.5, 14, 16, 17]), null, null, null, null, null, null,
  ],
  mallet: [
    SC([14, 14, 14, 14], { dis: { arome_hd: 7 } }), null,
    SC([14, 14, 14, 14], { dis: { arpege: 7, icon_eu: 7, icon_global: 7, gfs: 7, gem: 7, arome_hd: 7 } }),
    null, null, null, null, null, null, null, null,
  ],
  naussac: [
    null, null, SC([14, 14, 14, 14], { orage: [15, 16] }), null, null, null, null, null, null, null, null,
  ],
  pareloup: [
    null, null, null, null, null, null, null, null, null, null, null,
  ],
};
// Jusqu'à quel jour (inclus) chaque modèle couvre, comme dans les mesures réelles (docs/refonte-tendances.md).
const PORTEE_MODELE = { arome_hd: 2, arpege: 4, icon_eu: 5, icon_global: 7, ecmwf_ifs: 9, gfs: 9, gem: 9 };
const SANS_ARCHIVE = ['arome_hd'];
const ECART_MODELE = { arome_hd: 0.5, arpege: -0.5, icon_eu: 0, icon_global: 0.5, ecmwf_ifs: -0.5, gfs: 0.5, gem: -1 };
const CALME = 5;

function heureParis(t) { return (new Date(t).getUTCHours() + 1) % 24; } // décembre : UTC+1, pas de changement d'heure

function secteurCentre(lac) {
  const s = lac.secteurs[0];
  return (s.debut + ((((s.fin - s.debut) % 360) + 360) % 360) / 2) % 360;
}

// Heures d'un jour k pour un modèle, avec le vent du run `j` (0 = courant).
function heuresDuJour(lac, modele, k, spec, j, complet) {
  const debut = Date.parse('2026-12-02T23:00:00Z') + k * JOUR; // minuit de Paris
  const sortie = [];
  for (let i = 0; i < 24; i++) {
    const t = debut + i * H;
    const hl = heureParis(t);
    const navig = spec && hl >= 10 && hl <= 17;
    const imp = spec && spec.dis && modele in spec.dis ? spec.dis[modele] : null;
    const base = navig ? (imp ?? spec.r[j] + ECART_MODELE[modele]) : CALME;
    const vent = base + (navig && imp === null ? [0, 0.5, -0.5][hl % 3] : 0);
    const o = { t, vent, dir: secteurCentre(lac) + (navig ? (hl % 3) * 2 : 0) };
    if (complet) {
      const orage = spec && spec.orage && spec.orage.includes(hl);
      Object.assign(o, { rafales: vent + 4, temp: 3 + Math.max(0, hl - 8) / 2, pluie: 0, cape: orage ? 1500 : 0 });
      if (modele !== 'arome_hd') o.code = 0;
    }
    sortie.push(o);
  }
  return sortie;
}

function scenarioFictif(lacs, soleilFixture) {
  const series = [];
  const jour0 = jourLocal(MAINTENANT_EXEMPLE, 'Europe/Paris');
  const ref = soleilFixture.jours[jour0];
  const soleil = lacs.map((lac) => {
    const jours = {};
    for (let k = 0; k < NB_JOURS; k++) {
      const d = new Date(Date.UTC(2026, 11, 3 + k)).toISOString().slice(0, 10);
      jours[d] = { lever: ref.lever + k * JOUR, coucher: ref.coucher + k * JOUR };
    }
    return { lac: lac.id, jours };
  });
  for (const lac of lacs) {
    const sc = SCENARIO[lac.id] || [];
    for (const modele of Object.keys(PORTEE_MODELE)) {
      const jours = [];
      for (let k = 0; k <= PORTEE_MODELE[modele] && k < NB_JOURS; k++) jours.push(k);
      series.push({
        lac: lac.id, modele, decalage: 0,
        heures: jours.flatMap((k) => heuresDuJour(lac, modele, k, sc[k] || null, 0, true)),
      });
      if (SANS_ARCHIVE.includes(modele)) continue;
      // Anciens runs : décalage N (<= 7) = run d'il y a N - k jours pour le jour k ; vent et direction seulement.
      for (let n = 1; n <= 7; n++) {
        const heures = jours.filter((k) => n - k >= 1 && n - k <= 3)
          .flatMap((k) => heuresDuJour(lac, modele, k, sc[k] || null, n - k, false));
        if (heures.length) series.push({ lac: lac.id, modele, decalage: n, heures });
      }
    }
  }
  return { series, soleil };
}

// ---------------------------------------------------------------- chargement

/** Même forme que openmeteo.charger : { series, soleil, balises, meta } (+ `lacs` : les lacs montrés). */
export async function chargerExemple(mode, lacsTous, profil) {
  const [courant, historique, bal] = await Promise.all([
    lireJson('exemple/openmeteo-courant.json'),
    lireJson('exemple/openmeteo-historique.json'),
    lireJson('exemple/openwindmap-balise.json'),
  ]);
  const t0 = MAINTENANT_EXEMPLE - 25 * 60000; // « récupéré il y a 25 minutes »
  const meta = { horodatage: { courant: t0, historique: t0, balises: t0 }, historiqueIndisponible: false, erreurs: [] };
  if (mode === '2') {
    const reels = lacsTous.filter((l) => LACS_EXEMPLE_REEL.includes(l.id));
    const ref = normaliser({ courant: courant.reponse }, reels, profil.fuseau).soleil[0];
    const { series, soleil } = scenarioFictif(lacsTous, ref);
    return { series, soleil, balises: [], lacs: lacsTous, meta: { ...meta, horodatage: { ...meta.horodatage, balises: null } } };
  }
  const lacs = lacsTous.filter((l) => LACS_EXEMPLE_REEL.includes(l.id));
  const { series, soleil } = normaliser({ courant: courant.reponse, historique: historique.reponse }, lacs, profil.fuseau);
  // La mesure enregistrée date du soir de l'enregistrement : pour rester cohérente avec l'heure figée, elle est
  // ramenée 10 minutes avant « maintenant » (la valeur du vent est celle de la réponse réelle).
  const balises = [normaliserBalise(bal.reponse, 'vichy')].filter(Boolean).map((b) => ({ ...b, t: MAINTENANT_EXEMPLE - 10 * 60000 }));
  return { series, soleil, balises, lacs, meta };
}
