// Enregistre des réponses réelles Open-Meteo / OpenWindMap dans tests/fixtures/ (GET en lecture seule).
// Réponses réduites à 2 lacs (Aydat, Vichy), < 100 Ko par fichier : prévision courante sur 6 jours,
// historique sur 4 jours (les 7 décalages previous_day1..7 sont conservés).
// Chaque fichier : { source, enregistre, note, reponse } (URL et date d'enregistrement dedans).
// Usage : node tools/enregistrer-fixtures.mjs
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
  return { cout: r.headers.get('x-ratelimit-cost'), json: await r.json() };
}

function ecrire(nom, source, note, reponse) {
  const contenu = JSON.stringify({ source, enregistre: new Date().toISOString(), note, reponse });
  if (contenu.length > LIMITE) throw new Error(`${nom} : ${contenu.length} octets (limite ${LIMITE})`);
  writeFileSync(new URL(nom, dossier), contenu + '\n');
  console.log(`${nom} : ${contenu.length} octets`);
}

mkdirSync(dossier, { recursive: true });

// Prévision en cours (R1, 7 modèles) et historique (R2, 6 modèles, previous_day1..7).
const urls = construireUrls(lacsFixture, profil, { jours: 6, joursHistorique: 4 });
const courant = await obtenir(urls.courant);
ecrire('openmeteo-courant.json', urls.courant,
  'R1 : 7 modèles, Aydat et Vichy, 6 jours. weather_code d\'AROME = null et cape de GEM nulle au-delà de 24-48 h (constaté).',
  courant.json);
const historique = await obtenir(urls.historique);
ecrire('openmeteo-historique.json', urls.historique,
  'R2 (previous-runs) : 6 modèles sans AROME, vent et direction previous_day1..7, Aydat et Vichy, 4 jours. '
  + 'previous_dayN recopie le run courant quand T - N jours est futur.',
  historique.json);

// Passage à l'heure d'hiver : dimanche 25 octobre 2026 (journée de 25 h à Paris). Données passées acceptées par l'API.
const dst = construireUrls(lacsFixture, profil, { debut: '2026-10-24', fin: '2026-10-26' });
ecrire('openmeteo-courant-dst.json', dst.courant,
  'R1 sur le changement d\'heure du 2026-10-25 (journée de 25 h), 7 modèles.',
  (await obtenir(dst.courant)).json);

// Balise de Vichy (id lu dans lakes.json).
const vichy = lacs.find((l) => l.id === 'vichy');
const urlB = urlBalise(vichy.balise.id);
ecrire('openwindmap-balise.json', urlB, 'Balise OpenWindMap de Vichy : vitesses en km/h.', (await obtenir(urlB)).json);
