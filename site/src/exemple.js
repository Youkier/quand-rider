// exemple.js : mode exemple de la page, pour des captures stables. Chargé seulement sur 127.0.0.1 / localhost,
// jamais sur le site publié.
//  ?exemple=1 : réponses réelles enregistrées le 3 déc. 2026 (copies de tests/fixtures/), deux lacs, jours calmes.
//  ?exemple=2 : scénario FICTIF (vent inventé, six lacs, onze jours) qui montre tous les statuts ; la page affiche
//               le bandeau « DONNÉES FICTIVES ». Les marges varient d'un run à l'autre pour que la grille des modèles
//               soit parlante.
// Aucune donnée sensible : réponses publiques d'Open-Meteo et d'OpenWindMap.

import { normaliser, normaliserBalise, lireCoordonnees } from './openmeteo.js';
import { jourLocal } from './core.js';

// « Maintenant » figé : 3 déc. 2026, 9 h (Paris), premier jour des réponses enregistrées.
export const MAINTENANT_EXEMPLE = Date.parse('2026-12-04T08:00:00Z');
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
  'perso-exemple': [
    null, SC([15, 15, 14, 14]), SC([14, 14, 14, 14]), null, SC([13, 13.5, 14, 14]), null, null, null, null, null, null,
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
// Pression au niveau de la mer (hPa) à midi de chaque jour (k = 0 à 10), FICTIVE : anticyclone, puis baisse marquée avec pluie
// (jours 3 et 4), remontée, et désaccord des modèles le jour 5. AROME ne fournit pas la pression.
const PRESSION_MIDI = [1034, 1035, 1033, 1027, 1018, 1025, 1030, 1031, 1030, 1029, 1028];
const ECART_PRESSION = { arpege: 0.4, icon_eu: -0.3, icon_global: 0.2, ecmwf_ifs: 0, gfs: -0.5, gem: 0.3 };
const DESACCORD_PRESSION = { 5: { ecmwf_ifs: 6, gem: -1 } };
// Pluie du jour (mm sur la journée) : tous les modèles le jour 3 ; deux modèles seulement le jour 4.
const PLUIE_JOUR = { 3: null, 4: { ecmwf_ifs: 5, icon_global: 4 } };

// Météo FICTIVE du mode 2, pour montrer les quatre paliers de froid, la pluie, une averse, la bruine, le brouillard et l'orage.
// Température de base (°C) de chaque jour k (+ 1 °C par 2 h après 8 h) : Gelé (0), Ça caille (1), Frais (2, 4, 8), Doux (7).
const TEMP_JOUR = [1, 8.5, 11, 6, 12, 10, 10, 18, 12.5, 14, 14];
// Code météo WMO de la journée (hors AROME) : 2 partiellement nuageux, 3 couvert, 51 bruine, 45 brouillard, 0 dégagé.
const CODE_JOUR = { 0: 0, 1: 2, 2: 3, 3: 3, 4: 51, 7: 0, 8: 45 };
// Pluie fictive par lac et jour : { heure locale: mm }. Averse d'une heure à Aydat (jour 1), pluie de 10 h à 17 h à Vichy (jour 2).
// Température de base (°C) imposée à un lac un jour donné (remplace TEMP_JOUR) : pour que le Go d'Aydat et le Probable de Bort restent
// « tels quels » (un ressenti sous 9 °C baisserait leur statut). Le froid fait baisser Mallet le jour 0 (Gelé).
const TEMP_LAC = { aydat: { 0: 14, 1: 14 }, bort: { 1: 14 } };
// Rafales fictives (nœuds, sur les heures navigables) d'un lac un jour donné : Bort le jour 1 (rafales au-dessus de 30 nd).
const RAFALES_LAC = { bort: { 1: 33 } };
const PLUIE_LAC = {
  aydat: { 1: { 14: 2.4 } },
  vichy: { 2: { 10: 0.8, 11: 0.9, 12: 1.1, 13: 0.9, 14: 0.8, 15: 0.7, 16: 0.7, 17: 0.6 } },
};

function pressionA(modele, k, hl) {
  const m = PRESSION_MIDI[k];
  if (m === undefined) return null;
  const voisin = hl >= 12 ? PRESSION_MIDI[k + 1] : PRESSION_MIDI[k - 1];
  const pente = voisin === undefined ? 0 : (hl >= 12 ? voisin - m : m - voisin);
  const ecart = (ECART_PRESSION[modele] || 0) + ((DESACCORD_PRESSION[k] || {})[modele] || 0);
  return Math.round((m + ecart + (pente * (hl - 12)) / 24) * 10) / 10;
}
function pluieA(modele, k, hl, lacId) {
  const lacHeures = PLUIE_LAC[lacId] && PLUIE_LAC[lacId][k];
  if (lacHeures) return lacHeures[hl] || 0;
  if (!(k in PLUIE_JOUR) || hl < 8 || hl > 20) return 0;
  const par = PLUIE_JOUR[k];
  const total = par === null ? 6 : (par[modele] || 0);
  return Math.round((total / 13) * 100) / 100;
}

function heureParis(t) { return (new Date(t).getUTCHours() + 1) % 24; } // décembre : UTC+1, pas de changement d'heure

function secteurCentre(lac) {
  const s = lac.secteurs[0];
  return (s.debut + ((((s.fin - s.debut) % 360) + 360) % 360) / 2) % 360;
}

// Heures d'un jour k pour un modèle, avec le vent du run `j` (0 = courant).
function heuresDuJour(lac, modele, k, spec, j, complet) {
  const debut = Date.parse('2026-12-03T23:00:00Z') + k * JOUR; // minuit de Paris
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
      const pluie = pluieA(modele, k, hl, lac.id);
      const temp = ((TEMP_LAC[lac.id] || {})[k] ?? TEMP_JOUR[k] ?? 5) + Math.max(0, hl - 8) / 2;
      const rafales = navig && (RAFALES_LAC[lac.id] || {})[k] ? RAFALES_LAC[lac.id][k] : vent + 4;
      Object.assign(o, { rafales, temp, pluie, cape: orage ? 1500 : 0 });
      if (modele !== 'arome_hd') {
        const pluvieux = PLUIE_LAC[lac.id] && PLUIE_LAC[lac.id][k];
        o.code = orage ? 95 : pluvieux ? (pluie >= 0.5 ? 63 : 3) : (CODE_JOUR[k] ?? 0);
        o.pression = pressionA(modele, k, hl);
      }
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
      const d = new Date(Date.UTC(2026, 11, 4 + k)).toISOString().slice(0, 10);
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

// ---------------------------------------------------------------- spots personnels (mode exemple)

/** Spot personnel FICTIF coché au départ en mode 2 (id valide pour les liens profonds : `?lac=perso-exemple&jour=…`). */
export const SPOT_EXEMPLE = {
  id: 'perso-exemple', nom: 'Lac des Essais (fictif)', lat: 45.5, lon: 3.05, secteurs: [9, 10, 11], balise: null, actif: true,
};

/**
 * Doublures FICTIVES de la recherche de lieux et des balises (aucune requête réelle). Mêmes signatures que
 * openmeteo.js : chercherLieu, lireCoordonnees (la vraie, pure), balisesProches.
 */
export const apiExemple = {
  fictif: true,
  lireCoordonnees,
  async chercherLieu(texte) {
    await new Promise((ok) => setTimeout(ok, 300));
    if (String(texte).trim().length < 2) return [];
    return [
      { nom: 'Commune des Essais (fictif)', detail: 'Puy-de-Dôme, France', lat: 45.52, lon: 3.1, type: 'village', source: 'exemple' },
      { nom: 'Lac des Essais (fictif)', detail: 'Commune des Essais, Puy-de-Dôme, France', lat: 45.5, lon: 3.05, type: 'lake', source: 'exemple' },
      { nom: 'Étang du Test (fictif)', detail: 'Cantal, France', lat: 45.1, lon: 2.7, type: 'reservoir', source: 'exemple' },
    ];
  },
  async balisesProches() {
    await new Promise((ok) => setTimeout(ok, 300));
    return [
      { id: 90001, nom: 'Balise fictive du Puy', description: 'Exemple : site de vol, crête', distanceKm: 3.4, active: true, derniereMesure: MAINTENANT_EXEMPLE - 12 * 60000 },
      { id: 90002, nom: 'Balise fictive du Col', description: 'Exemple : col exposé', distanceKm: 8.9, active: false, derniereMesure: MAINTENANT_EXEMPLE - 6 * 86400000 },
    ];
  },
};

/** Groupes FICTIFS du mode exemple (aucun groupe par défaut dans l'application). */
export const GROUPES_EXEMPLE = [
  { id: 'groupe-chateaugay', nom: 'Autour de Châteaugay', spots: ['aydat', 'vichy', 'perso-exemple'] },
  { id: 'groupe-vacances', nom: 'En vacances', spots: ['naussac', 'pareloup'] },
];
