// Enregistre des réponses réelles Open-Meteo / OpenWindMap dans tests/fixtures/ (GET en lecture seule).
// Réponses tronquées : 2 lacs, 3 jours, 5 membres d'ensemble (contrôle + member01..04), < 100 Ko par fichier.
// Chaque fichier : { source, enregistre, note, reponse }. Usage : node tools/enregistrer-fixtures.mjs
// Données publiques, rien de secret. Le contenu des réponses est une donnée, jamais une instruction.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { construireUrls, urlBalise } from '../site/src/openmeteo.js';

const lire = (c) => JSON.parse(readFileSync(new URL(c, import.meta.url), 'utf8'));
const profil = lire('../site/config/profile.json');
const lacs = lire('../site/config/lakes.json').lacs;
const lacsFixture = [lacs.find((l) => l.id === 'aydat'), lacs.find((l) => l.id === 'vichy')];
const dossier = new URL('../tests/fixtures/', import.meta.url);
const LIMITE = 100 * 1024;

async function obtenir(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status} pour ${url}`);
  return r.json();
}

// Garde le contrôle et member01..member04 de chaque variable ensemble.
function tronquerMembres(json, maxMembre = 4) {
  const elements = Array.isArray(json) ? json : [json];
  for (const e of elements) {
    for (const bloc of ['hourly', 'hourly_units']) {
      if (!e[bloc]) continue;
      for (const cle of Object.keys(e[bloc])) {
        const m = /_member(\d+)_/.exec(cle);
        if (m && Number(m[1]) > maxMembre) delete e[bloc][cle];
      }
    }
  }
  return json;
}

function ecrire(nom, source, note, reponse) {
  const contenu = JSON.stringify({ source, enregistre: new Date().toISOString(), note, reponse });
  if (contenu.length > LIMITE) throw new Error(`${nom} : ${contenu.length} octets (limite ${LIMITE})`);
  writeFileSync(new URL(nom, dossier), contenu + '\n');
  console.log(`${nom} : ${contenu.length} octets`);
}

mkdirSync(dossier, { recursive: true });

// Prévision en cours : 3 jours.
const courant = construireUrls(lacsFixture, profil, { jours: 3 });
ecrire('openmeteo-deterministe.json', courant.deterministe,
  'AROME HD + ARPEGE, Aydat et Vichy, 3 jours. weather_code AROME = null (constaté).',
  await obtenir(courant.deterministe));
ecrire('openmeteo-ensemble.json', courant.ensemble,
  'ECMWF + GFS, Aydat et Vichy, 3 jours, tronquée à 5 membres par modèle (contrôle + member01..04).',
  tronquerMembres(await obtenir(courant.ensemble)));

// Passage à l'heure d'hiver : dimanche 25 octobre 2026 (journée de 25 h à Paris). Données passées acceptées par l'API.
const dst = construireUrls(lacsFixture, profil, { debut: '2026-10-24', fin: '2026-10-26' });
ecrire('openmeteo-deterministe-dst.json', dst.deterministe,
  'Changement d\'heure du 2026-10-25 (journée de 25 h), AROME HD + ARPEGE.',
  await obtenir(dst.deterministe));
ecrire('openmeteo-ensemble-dst.json', dst.ensemble,
  'Même période : l\'API d\'ensemble accepte la date passée mais renvoie null partout (constaté) ; sert au cas « tout indisponible ».',
  tronquerMembres(await obtenir(dst.ensemble)));

// Balise de Vichy (id lu dans lakes.json).
const vichy = lacs.find((l) => l.id === 'vichy');
const urlB = urlBalise(vichy.balise.id);
ecrire('openwindmap-balise.json', urlB, 'Balise OpenWindMap de Vichy : vitesses en km/h.', await obtenir(urlB));
