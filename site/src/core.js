// core.js : toutes les règles de calcul de Quand Rider (heures navigables, créneaux, note, marges et
// tendances par modèle, statuts, recommandation, anti-spam).
// Module pur : aucun import, aucun fetch, aucun accès au DOM, jamais Date.now()
// (l'instant courant est passé en paramètre `maintenant`, en millisecondes).
// Il tourne dans le navigateur et sous Node. Tous les seuils viennent du profil (profile.json
// et réglages du visiteur) ; seules des constantes de calendrier sont codées ici.
//
// Formes d'entrée (produites par openmeteo.js) :
//   Serie  = { lac, modele:"arome_hd"|"arpege"|"icon_eu"|"icon_global"|"ecmwf_ifs"|"gfs"|"gem",
//              decalage:0|1..7, heures:[{ t:ms, vent:nd, dir:deg, rafales?:nd, pluie?:mm, cape?:J/kg, code?:wmo, temp?:°C }] }
//            decalage 0 = run courant ; N = run d'il y a N jours (previous_dayN, vent et direction seulement).
//            valeur null = indisponible ; champ ABSENT = non fourni par ce modèle (AROME : pas de `code`).
//   Soleil = { lac, jours:{ "AAAA-MM-JJ":{ lever:ms, coucher:ms } } }
//   Balise = { lac, t:ms, vent:nd, dir:deg } | null

const HEURE_MS = 3600000;

// ---------------------------------------------------------------- calendrier

const formateurs = new Map();
// Mise en mémoire : un bilan réel appelle parties() des millions de fois pour ~240 instants
// distincts (6,1 s -> 0,6 s mesuré). Mémoire bornée pour une page restée ouverte longtemps.
const memoParties = new Map();

function parties(t, fuseau) {
  const cle = fuseau + '|' + t;
  const connu = memoParties.get(cle);
  if (connu) return connu;
  const o = calculerParties(t, fuseau);
  if (memoParties.size > 20000) memoParties.clear();
  memoParties.set(cle, o);
  return o;
}

function calculerParties(t, fuseau) {
  let f = formateurs.get(fuseau);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', hourCycle: 'h23',
    });
    formateurs.set(fuseau, f);
  }
  const o = {};
  for (const p of f.formatToParts(new Date(t))) o[p.type] = p.value;
  return o;
}

/** Jour civil local « AAAA-MM-JJ » d'un instant (gère les jours de 23 h et de 25 h). */
export function jourLocal(t, fuseau) {
  const p = parties(t, fuseau);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Heure locale (0 à 23) d'un instant. */
export function heureLocale(t, fuseau) {
  return Number(parties(t, fuseau).hour) % 24;
}

// Calcul de calendrier pur sur des dates « AAAA-MM-JJ » (sans heure, donc sans effet d'heure d'été).
export function ajouterJours(jour, n) {
  const [a, m, j] = jour.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10);
}
export function ecartJours(de, vers) {
  const num = (s) => { const [a, m, j] = s.split('-').map(Number); return Date.UTC(a, m - 1, j); };
  return Math.round((num(vers) - num(de)) / (24 * HEURE_MS));
}

const mod360 = (x) => ((x % 360) + 360) % 360;
const borner01 = (x) => Math.min(1, Math.max(0, x));
const estNombre = (x) => typeof x === 'number' && Number.isFinite(x);
const moyenne = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

// ---------------------------------------------------------------- direction et aile

/**
 * Direction (degrés, d'où vient le vent) dans un secteur favorable élargi de la tolérance.
 * Secteurs [debut, fin] dans le sens horaire, pouvant passer par 0° ; bornes incluses.
 */
export function dansSecteurs(dir, secteurs, toleranceDeg) {
  if (!estNombre(dir)) return false;
  const tol = estNombre(toleranceDeg) ? toleranceDeg : 0;
  for (const s of secteurs) {
    const largeur = mod360(s.fin - s.debut) + 2 * tol;
    if (largeur >= 360) return true;
    if (mod360(dir - (s.debut - tol)) <= largeur) return true;
  }
  return false;
}

// ---------------------------------------------------------------- rose des vents (16 points)

/** Les 16 points de la rose, du nord vers l'est (O pour ouest). Le point i est centré sur i × 22,5°. */
export const POINTS_ROSE = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
export const PAS_ROSE_DEG = 360 / POINTS_ROSE.length;

/**
 * Points de la rose (indices 0 à 15) dont le centre est dans les secteurs favorables, tolérance en plus
 * (0 par défaut : secteurs seuls). Sert à dessiner la rose et à préremplir le choix des secteurs d'un lac.
 */
export function indicesSecteurs(secteurs, toleranceDeg = 0) {
  return POINTS_ROSE.map((_, i) => i).filter((i) => dansSecteurs(i * PAS_ROSE_DEG, secteurs, toleranceDeg));
}

/** Erreur d'un choix de points de rose (liste d'indices) ou null : au moins un point, entiers de 0 à 15, sans doublon. */
export function erreurIndicesSecteurs(indices) {
  if (!Array.isArray(indices) || !indices.length) return 'au moins un secteur doit rester favorable';
  if (indices.some((i) => !Number.isInteger(i) || i < 0 || i >= POINTS_ROSE.length)) return `secteurs : entiers de 0 à ${POINTS_ROSE.length - 1} attendus`;
  if (new Set(indices).size !== indices.length) return 'secteurs en double';
  return null;
}

/**
 * Secteurs [{ nom, debut, fin }] d'un choix de points de rose : chaque série de points voisins devient un
 * secteur qui va du bord du premier point au bord du dernier (un point = 22,5° de large). Les 16 points :
 * deux demi-cercles (un secteur ne peut pas faire le tour complet). Liste invalide : tableau vide.
 */
export function secteursDepuisIndices(indices) {
  if (erreurIndicesSecteurs(indices)) return [];
  const n = POINTS_ROSE.length;
  const coches = new Set(indices);
  const demi = PAS_ROSE_DEG / 2;
  const secteur = (premier, dernier) => ({
    nom: premier === dernier ? POINTS_ROSE[premier] : `${POINTS_ROSE[premier]}–${POINTS_ROSE[dernier]}`,
    debut: mod360(premier * PAS_ROSE_DEG - demi),
    fin: mod360(dernier * PAS_ROSE_DEG + demi),
  });
  if (coches.size === n) return [secteur(0, n / 2 - 1), secteur(n / 2, n - 1)];
  const sorties = [];
  for (let i = 0; i < n; i++) {
    if (!coches.has(i) || coches.has((i + n - 1) % n)) continue; // début d'une série
    let j = i;
    while (coches.has((j + 1) % n)) j = (j + 1) % n;
    sorties.push(secteur(i, j));
  }
  return sorties;
}

/**
 * Lacs avec les secteurs choisis par le visiteur : `reglages.secteurs` = { <id du lac>: [indices de points] }.
 * Un lac sans choix (ou au choix invalide) garde ses secteurs par défaut. Ne modifie rien ; le lac modifié reçoit
 * `secteurs_personnalises: true`. Les alertes n'appellent pas cette fonction : elles gardent les secteurs par défaut.
 */
export function appliquerReglagesLacs(lacs, reglages) {
  const choix = reglages && typeof reglages === 'object' && reglages.secteurs && typeof reglages.secteurs === 'object'
    ? reglages.secteurs : {};
  return lacs.map((lac) => {
    const indices = Object.hasOwn(choix, lac.id) ? choix[lac.id] : undefined;
    if (indices === undefined || erreurIndicesSecteurs(indices)) return lac;
    return { ...lac, secteurs: secteursDepuisIndices(indices), secteurs_personnalises: true };
  });
}

// ---------------------------------------------------------------- spots (lacs du dépôt + spots personnels)

/** Préfixe des identifiants de spots personnels (ceux du dépôt n'en ont pas). */
export const PREFIXE_PERSO = 'perso-';
const IDS_DANGEREUX = new Set(['__proto__', 'constructor', 'prototype']);
const arrondi5 = (x) => Math.round(x * 1e5) / 1e5;
const MOTIF_ID_PERSO = /^perso-[a-z0-9]{1,30}$/;

/**
 * Liste effective des spots : les lacs du dépôt (dans l'ordre du dépôt), puis les spots personnels (dans l'ordre
 * de la liste). `spots` = liste enregistrée dans les réglages du visiteur :
 *  - entrée d'un lac du dépôt : { id, actif?: false, secteurs?: [indices de rose] } ;
 *  - spot personnel : { id: "perso-…", nom, lat, lon, secteurs, balise: id|null, balise_nom?, balise_km?,
 *    temps_route_min?, actif }.
 * Chaque spot rendu a `actif` (booléen). Un lac du dépôt n'est jamais retiré ; une entrée invalide est ignorée
 * (le lac garde ses valeurs par défaut). Un spot personnel sans temps de route a `temps_route_min: null`
 * (route inconnue). Ne modifie rien. Les alertes n'appellent pas cette fonction.
 */
export function lacsEffectifs(lacsDepot, spots) {
  const vus = new Set();
  const liste = [];
  for (const s of Array.isArray(spots) ? spots : []) {
    if (!s || typeof s !== 'object' || typeof s.id !== 'string' || IDS_DANGEREUX.has(s.id) || vus.has(s.id)) continue;
    vus.add(s.id); // dédoublonnage : la première entrée gagne
    liste.push(s);
  }
  const parId = new Map(liste.map((s) => [s.id, s]));
  const depot = lacsDepot.map((lac) => {
    const s = parId.get(lac.id);
    const sortie = { ...lac, actif: !(s && s.actif === false) };
    if (s && s.secteurs !== undefined && !erreurIndicesSecteurs(s.secteurs)) {
      sortie.secteurs = secteursDepuisIndices(s.secteurs);
      sortie.secteurs_personnalises = true;
    }
    return sortie;
  });
  const idsDepot = new Set(lacsDepot.map((l) => l.id));
  const persos = [];
  for (const s of liste) {
    if (idsDepot.has(s.id) || !MOTIF_ID_PERSO.test(s.id) || typeof s.nom !== 'string' || !s.nom
        || !estNombre(s.lat) || s.lat < -90 || s.lat > 90 || !estNombre(s.lon) || s.lon < -180 || s.lon > 180
        || erreurIndicesSecteurs(s.secteurs)) continue;
    const balise = Number.isInteger(s.balise) && s.balise >= 0
      ? {
        id: s.balise, nom: typeof s.balise_nom === 'string' ? s.balise_nom : null,
        distance_km: estNombre(s.balise_km) ? s.balise_km : null, url: `https://www.openwindmap.org/windbird-${s.balise}`,
      } : null;
    persos.push({
      id: s.id, nom: s.nom, coordonnees: { lat: arrondi5(s.lat), lon: arrondi5(s.lon) }, secteurs: secteursDepuisIndices(s.secteurs),
      secteurs_personnalises: true, balise, temps_route_min: estNombre(s.temps_route_min) ? s.temps_route_min : null,
      perso: true, actif: s.actif !== false,
    });
  }
  return [...depot, ...persos];
}

/**
 * Profil avec les temps de route des spots personnels (`temps_route_min` du spot) ; un spot sans temps de
 * route n'a aucune entrée (« route inconnue » : ni note de route, dernier au classement à égalité).
 * Les temps de route des lacs du dépôt viennent du profil. Ne modifie pas le profil reçu.
 */
export function profilAvecRoutes(profil, lacs) {
  const routes = { ...(profil.temps_route_min || {}) };
  for (const lac of lacs) if (lac.perso && estNombre(lac.temps_route_min)) routes[lac.id] = lac.temps_route_min;
  return { ...profil, temps_route_min: routes };
}

/** Plus petite aile dont la plage contient le vent (bornes incluses), quel que soit l'ordre ; sinon null. */
export function aileConseillee(vent, ailes) {
  if (!estNombre(vent)) return null;
  let meilleure = null;
  for (const a of ailes) {
    if (vent >= a.vent_min_nd && vent <= a.vent_max_nd) {
      if (!meilleure || a.taille_m2 < meilleure.taille_m2) meilleure = a;
    }
  }
  return meilleure;
}

// ---------------------------------------------------------------- une heure

// Orage : CAPE >= seuil et/ou code météo d'orage. Un champ absent est ignoré ; un champ présent
// mais null laisse l'indicateur indéterminé (sauf si l'autre signale déjà un orage).
function evaluerOrage(h, profil) {
  const o = profil.orage;
  let oui = false;
  let inconnu = false;
  let sources = 0;
  if ('cape' in h) {
    sources++;
    if (!estNombre(h.cape)) inconnu = true;
    else if (h.cape >= o.cape_seuil_j_kg) oui = true;
  }
  if ('code' in h) {
    sources++;
    if (!estNombre(h.code)) inconnu = true;
    else if (o.codes_meteo_orage.includes(h.code)) oui = true;
  }
  return { oui, inconnu: !oui && (inconnu || sources === 0) };
}

/**
 * Évalue une heure. ctx = { profil, soleil } (soleil = Soleil du lac, lac inclus dans l'objet).
 * Résultat : { t, etat:"navigable"|"non_navigable"|"indisponible", aile, rafaleux, pluieForte, orage,
 *              raisons[], vent, rafales, dir, pluie }
 */
export function evaluerHeure(h, ctx) {
  const { profil } = ctx;
  const lac = ctx.lac || null;
  const r = {
    t: h.t, etat: 'indisponible', aile: null, rafaleux: false, pluieForte: false, orage: false,
    raisons: [],
    vent: estNombre(h.vent) ? h.vent : null,
    rafales: estNombre(h.rafales) ? h.rafales : null,
    dir: estNombre(h.dir) ? h.dir : null,
    pluie: estNombre(h.pluie) ? h.pluie : null,
  };

  // Sans lac, la direction ne peut pas être vérifiée : jamais navigable en silence.
  if (!lac || !Array.isArray(lac.secteurs)) {
    r.raisons.push('lac ou secteurs de vent inconnus');
    return r;
  }

  const jour = jourLocal(h.t, profil.fuseau);
  const s = ctx.soleil && ctx.soleil.jours && ctx.soleil.jours[jour];
  if (!s || !estNombre(s.lever) || !estNombre(s.coucher)) {
    r.raisons.push('lever et coucher du soleil indisponibles');
    return r;
  }
  if (h.t < s.lever || h.t > s.coucher) {
    r.etat = 'non_navigable';
    r.raisons.push('nuit');
    return r;
  }

  const orage = evaluerOrage(h, profil);
  r.orage = orage.oui;
  if (orage.oui) r.raisons.push('orage');

  // Pluie forte : alerte, bloquante seulement si le profil le demande.
  if (r.pluie !== null && r.pluie >= profil.pluie.forte_mm_par_h) {
    r.pluieForte = true;
    if (profil.pluie.bloquante) r.raisons.push('pluie forte');
  }
  // Rafaleux : l'heure reste navigable, la note baisse. Rafales inconnues : non rafaleux.
  if (r.rafales !== null && r.vent !== null
      && r.rafales - r.vent > profil.vent.ecart_rafales_rafaleux_nd) {
    r.rafaleux = true;
  }

  // Les valeurs manquantes (vent, direction, orage) rendent l'heure indisponible, sauf orage avéré.
  const manques = [];
  if (r.vent === null) manques.push('vent indisponible');
  if (r.dir === null) manques.push('direction indisponible');
  if (orage.inconnu) manques.push('orage indéterminé');
  if (!orage.oui && manques.length) {
    r.raisons.push(...manques);
    return r;
  }

  const aile = aileConseillee(r.vent, profil.ailes);
  r.aile = aile ? aile.id : null;
  if (r.vent !== null && !aile) {
    const minimum = Math.min(...profil.ailes.map((a) => a.vent_min_nd));
    r.raisons.push(r.vent < minimum ? 'vent trop faible' : 'vent hors plage');
  }
  if (r.dir !== null && !dansSecteurs(r.dir, lac.secteurs, profil.direction.tolerance_deg)) {
    r.raisons.push('direction hors secteur');
  }
  const bloquee = r.raisons.length > 0;
  r.etat = bloquee ? 'non_navigable' : 'navigable';
  return r;
}

// ---------------------------------------------------------------- créneaux

/**
 * Regroupe les heures navigables consécutives (t espacés d'une heure) en créneaux d'au moins
 * dureeMinH heures. Une heure non navigable ou indisponible coupe. Plage affichée : du début de
 * la première heure à la fin de la dernière (points 13 et 14 -> fin = 15 h), en ms.
 */
export function creneaux(evaluations, dureeMinH) {
  const triees = [...evaluations].sort((a, b) => a.t - b.t);
  const blocs = [];
  let courant = null;
  for (const e of triees) {
    if (e.etat !== 'navigable') { courant = null; continue; }
    if (courant && e.t - courant.heures[courant.heures.length - 1].t === HEURE_MS) {
      courant.heures.push(e);
    } else {
      courant = { heures: [e] };
      blocs.push(courant);
    }
  }
  return blocs
    .filter((b) => b.heures.length >= dureeMinH)
    .map((b) => ({
      debut: b.heures[0].t,
      fin: b.heures[b.heures.length - 1].t + HEURE_MS,
      duree: b.heures.length,
      heures: b.heures,
    }));
}

/**
 * Note de qualité 0..100. Chaque composante vaut 0..1 et pèse selon note_qualite.poids ; la note est
 * la moyenne pondérée, normalisée par la somme des poids des composantes calculables (une donnée
 * inconnue, par exemple des rafales null, n'est pas comptée comme bonne ni mauvaise).
 * Références (note_qualite.references) : durée pleine, écart de rafales qui annule le score,
 * écart de direction qui annule le score, pluie « sèche », temps de route maximal.
 *  - duree : durée / durée pleine ;
 *  - vent_centre_plage : 1 au centre de la plage de l'aile conseillée, 0 aux bornes ;
 *  - ecart_rafales : 1 sans écart rafales - moyenne, 0 à la référence ;
 *  - direction_stable : écart circulaire maximal à la direction moyenne du créneau ;
 *  - temps_sec : part des heures avec pluie sous le seuil « sèche » ;
 *  - temps_route : 1 pour 0 min, 0 à la route maximale (à qualité proche, le lac proche gagne).
 */
export function noterCreneau(creneau, lacId, profil) {
  const { poids, references: ref } = profil.note_qualite;
  const hs = creneau.heures;
  const valeurs = {};

  valeurs.duree = borner01(creneau.duree / ref.duree_pleine_h);

  const centres = hs.map((e) => {
    const a = profil.ailes.find((x) => x.id === e.aile);
    if (!a || !estNombre(e.vent)) return null;
    const demi = (a.vent_max_nd - a.vent_min_nd) / 2;
    if (demi <= 0) return 1;
    return borner01(1 - Math.abs(e.vent - (a.vent_min_nd + a.vent_max_nd) / 2) / demi);
  }).filter((x) => x !== null);
  if (centres.length) valeurs.vent_centre_plage = moyenne(centres);

  const ecarts = hs.filter((e) => estNombre(e.rafales) && estNombre(e.vent))
    .map((e) => borner01(1 - Math.max(0, e.rafales - e.vent) / ref.ecart_rafales_nul_nd));
  if (ecarts.length) valeurs.ecart_rafales = moyenne(ecarts);

  const dirs = hs.filter((e) => estNombre(e.dir)).map((e) => e.dir);
  if (dirs.length) {
    const rad = (d) => (d * Math.PI) / 180;
    const moy = mod360((Math.atan2(
      moyenne(dirs.map((d) => Math.sin(rad(d)))),
      moyenne(dirs.map((d) => Math.cos(rad(d)))),
    ) * 180) / Math.PI);
    const pire = Math.max(...dirs.map((d) => { const e = mod360(d - moy); return Math.min(e, 360 - e); }));
    valeurs.direction_stable = borner01(1 - pire / ref.ecart_direction_max_deg);
  }

  const pluies = hs.filter((e) => estNombre(e.pluie));
  if (pluies.length) valeurs.temps_sec = pluies.filter((e) => e.pluie < ref.pluie_seche_mm).length / pluies.length;

  const route = profil.temps_route_min && profil.temps_route_min[lacId];
  if (estNombre(route)) valeurs.temps_route = borner01(1 - route / ref.route_max_min);

  const composantes = {};
  let somme = 0;
  let total = 0;
  for (const [nom, valeur] of Object.entries(valeurs)) {
    const p = poids[nom];
    if (!estNombre(p) || p <= 0) continue;
    composantes[nom] = { valeur, poids: p };
    somme += valeur * p;
    total += p;
  }
  const note = total > 0 ? Math.round((somme / total) * 1000) / 10 : 0;
  return { note, composantes };
}

// ---------------------------------------------------------------- un jour, une série

/**
 * Analyse un jour d'une série. ctx = { profil, lac, soleil, maintenant }.
 * Jour J (celui de `maintenant`) : l'heure en cours et les suivantes comptent (t + 1 h > maintenant),
 * pour qu'une mesure de balise récente puisse tomber dans le créneau (décision du 2026-12-02).
 * `couvert` : toutes les heures de jour (restantes) sont évaluables (ni série trop courte, ni null).
 * Résultat : { jour, evaluations, creneau (meilleur, avec note) | null, creneaux, couvert, heuresRestantes }
 */
export function analyserJour(serie, jour, ctx) {
  const { profil, maintenant } = ctx;
  const fuseau = profil.fuseau;
  const estJ = estNombre(maintenant) && jourLocal(maintenant, fuseau) === jour;
  const garde = (t) => !estJ || t + HEURE_MS > maintenant;

  const evaluations = serie.heures
    .filter((h) => jourLocal(h.t, fuseau) === jour && garde(h.t))
    .map((h) => evaluerHeure(h, ctx));

  const s = ctx.soleil && ctx.soleil.jours && ctx.soleil.jours[jour];
  let couvert = false;
  let heuresRestantes = 0;
  if (s && estNombre(s.lever) && estNombre(s.coucher)) {
    const parT = new Map(evaluations.map((e) => [e.t, e]));
    const attendues = [];
    for (let t = Math.ceil(s.lever / HEURE_MS) * HEURE_MS; t <= s.coucher; t += HEURE_MS) {
      if (garde(t)) attendues.push(t);
    }
    heuresRestantes = attendues.length;
    couvert = attendues.every((t) => parT.has(t) && parT.get(t).etat !== 'indisponible');
  }

  const liste = creneaux(evaluations, profil.creneau.duree_min_h).map((c) => ({
    ...c, lac: ctx.lac ? ctx.lac.id : serie.lac, jour, ...noterCreneau(c, ctx.lac ? ctx.lac.id : serie.lac, profil),
  }));
  // Meilleur créneau : note la plus haute, puis le plus long, puis le plus tôt.
  liste.sort((a, b) => b.note - a.note || b.duree - a.duree || a.debut - b.debut);
  return { jour, evaluations, creneau: liste[0] || null, creneaux: liste, couvert, heuresRestantes };
}

/** Meilleur créneau d'un jour pour une série, ou null. */
export function meilleurCreneau(serie, jour, ctx) {
  return analyserJour(serie, jour, ctx).creneau;
}

// ---------------------------------------------------------------- marges et tendance

/**
 * Distance signée du vent moyen à la plage navigable : positive dans une plage (distance au bord le
 * plus proche), négative en dehors (distance à la plage la plus proche). Les plages des ailes qui se
 * touchent ou se chevauchent sont réunies (12-18 et 18-25 nd = 12-25 nd) ; un trou entre ailes
 * compte comme « dehors ». Vent inconnu : null.
 */
export function distanceSignee(vent, ailes) {
  if (!estNombre(vent) || !Array.isArray(ailes) || !ailes.length) return null;
  const plages = ailes.map((a) => [a.vent_min_nd, a.vent_max_nd]).sort((a, b) => a[0] - b[0]);
  const reunies = [];
  for (const [bas, haut] of plages) {
    const derniere = reunies[reunies.length - 1];
    if (derniere && bas <= derniere[1]) derniere[1] = Math.max(derniere[1], haut);
    else reunies.push([bas, haut]);
  }
  return Math.max(...reunies.map(([bas, haut]) => Math.min(vent - bas, haut - vent)));
}

// Heures de jour (début d'heure, en ms) attendues pour un jour : de la première heure pleine après le
// lever jusqu'au coucher ; le jour J, seulement l'heure en cours et les suivantes. null si soleil inconnu.
function heuresDeJour(jour, ctx) {
  const s = ctx.soleil && ctx.soleil.jours && ctx.soleil.jours[jour];
  if (!s || !estNombre(s.lever) || !estNombre(s.coucher)) return null;
  const { maintenant } = ctx;
  const estJ = estNombre(maintenant) && jourLocal(maintenant, ctx.profil.fuseau) === jour;
  const hs = [];
  for (let t = Math.ceil(s.lever / HEURE_MS) * HEURE_MS; t <= s.coucher; t += HEURE_MS) {
    if (!estJ || t + HEURE_MS > maintenant) hs.push(t);
  }
  return hs;
}

/**
 * Marge d'un jour pour une série : meilleure fenêtre de `creneau.duree_min_h` heures consécutives de
 * jour, toutes en secteur favorable ; marge = distanceSignee du vent moyen de la fenêtre, bornée à
 * ± tendance.plafond_marge_nd. L'orage est ignoré (pas de CAPE dans l'historique).
 * Aucune fenêtre en secteur : -plafond. Jour non couvert (heure absente, vent ou direction null) : null.
 * `debutImpose` (ms) : fenêtre imposée (jour J : même fenêtre horaire pour tous les runs) ; si la
 * direction y sort du secteur, la marge est -plafond.
 * Résultat : { marge, debut, vent } (debut et vent null s'il n'y a aucune fenêtre) ou null.
 */
export function margeJour(serie, jour, ctx, debutImpose = null) {
  const { profil, lac } = ctx;
  const attendues = heuresDeJour(jour, ctx);
  if (!attendues || !serie || !lac) return null;
  const parT = new Map(serie.heures.map((h) => [h.t, h]));
  const duree = profil.creneau.duree_min_h;
  const plafond = profil.tendance.plafond_marge_nd;
  const bornee = (x) => Math.min(plafond, Math.max(-plafond, x));
  const lisible = (h) => h && estNombre(h.vent) && estNombre(h.dir);
  const fenetre = (t0) => {
    const hs = [];
    for (let i = 0; i < duree; i++) {
      const h = parT.get(t0 + i * HEURE_MS);
      if (!lisible(h)) return null;
      hs.push(h);
    }
    return hs;
  };
  const enSecteur = (hs) => hs.every((h) => dansSecteurs(h.dir, lac.secteurs, profil.direction.tolerance_deg));
  const vue = (hs, debut) => {
    const vent = moyenne(hs.map((h) => h.vent));
    return { brute: distanceSignee(vent, profil.ailes), debut, vent };
  };

  if (estNombre(debutImpose)) {
    const hs = fenetre(debutImpose);
    if (!hs) return null;
    if (!enSecteur(hs)) return { marge: -plafond, debut: debutImpose, vent: moyenne(hs.map((h) => h.vent)) };
    const v = vue(hs, debutImpose);
    return { marge: bornee(v.brute), debut: v.debut, vent: v.vent };
  }

  if (!attendues.every((t) => lisible(parT.get(t)))) return null;
  let meilleure = null;
  for (let i = 0; i + duree <= attendues.length; i++) {
    const hs = fenetre(attendues[i]);
    if (!hs || !enSecteur(hs)) continue;
    const v = vue(hs, attendues[i]);
    if (!meilleure || v.brute > meilleure.brute) meilleure = v;
  }
  if (!meilleure) return { marge: -plafond, debut: null, vent: null };
  return { marge: bornee(meilleure.brute), debut: meilleure.debut, vent: meilleure.vent };
}

/**
 * Pente d'un modèle en nœuds par jour : (m0 - mj) / j, avec j le plus ancien run disponible parmi
 * ceux des `joursCompares` derniers jours. `marges` : tableau ou objet indexé 0 (aujourd'hui) à 3.
 * null si la marge actuelle ou tout l'historique manque.
 */
export function penteModele(marges, joursCompares) {
  const m0 = marges[0];
  if (!estNombre(m0)) return null;
  for (let j = Math.min(3, joursCompares); j >= 1; j--) {
    if (estNombre(marges[j])) return (m0 - marges[j]) / j;
  }
  return null;
}

/**
 * Tendance : moyenne des pentes disponibles (null écartées) ; hausse si >= +seuil, baisse si <= -seuil
 * (bornes incluses), sinon stable. Aucune pente : { pente: null, sens: null }.
 */
export function tendance(pentes, seuil) {
  const ok = pentes.filter(estNombre);
  if (!ok.length) return { pente: null, sens: null };
  const pente = moyenne(ok);
  // Tolérance de 1e-9 : une pente flottante 0,9999999999 pour un seuil de 1 compte comme le seuil (bornes incluses).
  const sens = pente >= seuil - 1e-9 ? 'hausse' : pente <= -seuil + 1e-9 ? 'baisse' : 'stable';
  return { pente, sens };
}

/**
 * Un modèle après l'autre, dans l'ordre de précision de previsions.modeles.
 * Le run courant (decalage 0) donne l'analyse du jour ; pour un jour J+k, le run d'il y a j jours est la
 * série de décalage k + j (j = 1 à 3). Un décalage N <= k n'est jamais lu : l'API y recopie le run courant.
 * Résultat : [{ modele, couvert, analyse|null, marges:[aujourd'hui, hier, il y a 2 j, il y a 3 j] (null =
 * indisponible), pente|null, perdu }]. `perdu` : marge d'hier >= 0 et marge du jour < 0.
 */
export function analyserModeles(seriesLac, jour, ctx) {
  const { profil, maintenant } = ctx;
  const k = ecartJours(jourLocal(maintenant, profil.fuseau), jour);
  const trouver = (modele, n) => seriesLac.find((s) => s.modele === modele && (s.decalage ?? 0) === n) || null;
  return profil.previsions.modeles.map((modele) => {
    const courante = trouver(modele, 0);
    const analyse = courante ? analyserJour(courante, jour, ctx) : null;
    const m0 = courante ? margeJour(courante, jour, ctx) : null;
    const marges = [m0 ? m0.marge : null];
    for (let j = 1; j <= 3; j++) {
      const s = trouver(modele, k + j);
      const m = s ? margeJour(s, jour, ctx, k === 0 && m0 ? m0.debut : null) : null;
      marges.push(m ? m.marge : null);
    }
    const perdu = estNombre(marges[1]) && marges[1] >= 0 && estNombre(marges[0]) && marges[0] < 0;
    return {
      modele, couvert: !!analyse && analyse.couvert, analyse, marges,
      pente: penteModele(marges, profil.tendance.jours_compares), perdu,
    };
  });
}

// ---------------------------------------------------------------- convergence des modèles

/**
 * Vent moyen d'une série sur une plage horaire d'un jour : heures locales `debutH` incluse à `finH` exclue
 * (10 à 14 = 10 h, 11 h, 12 h, 13 h, donc « 10 h-14 h »). Une heure absente ou au vent null rend la plage
 * indisponible (null) : jamais de valeur estimée. Le soleil et l'orage ne comptent pas ici (on compare des prévisions).
 */
export function ventSurPlage(serie, jour, debutH, finH, ctx) {
  if (!serie || !Array.isArray(serie.heures)) return null;
  if (!Number.isInteger(debutH) || !Number.isInteger(finH) || debutH < 0 || finH > 24 || finH <= debutH) return null;
  const fuseau = ctx.profil.fuseau;
  const valeurs = new Map();
  for (const h of serie.heures) {
    if (jourLocal(h.t, fuseau) !== jour) continue;
    const hl = heureLocale(h.t, fuseau);
    if (hl < debutH || hl >= finH) continue;
    if (!estNombre(h.vent)) return null;
    if (!valeurs.has(hl)) valeurs.set(hl, []);
    valeurs.get(hl).push(h.vent);
  }
  for (let hl = debutH; hl < finH; hl++) if (!valeurs.has(hl)) return null;
  return moyenne([...valeurs.values()].flat());
}

const mediane = (xs) => {
  const t = [...xs].sort((a, b) => a - b);
  const m = Math.floor(t.length / 2);
  return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2;
};

/**
 * Convergence des modèles pour un jour visé et une plage horaire : pour chaque modèle, le vent moyen prévu sur la
 * plage, selon le jour où la prévision a été faite. j = 0 : prévision du jour même (run courant) ; j = 1 : faite hier...
 * Pour un jour J+k, le décalage N de l'historique vaut k + j : un décalage N <= k recopie le run courant (API
 * Previous Runs) et n'entre jamais ici. Un point absent n'est pas listé (jamais interpolé).
 * Résultat : { jour, k, debutH, finH, joursMax, disponibleLe, modeles:[{ modele, points:[{ j, decalage, vent }] }] (j croissant),
 *   lecture, evolution, accord }.
 * - `lecture` : { sens:'resserre'|'ecarte'|'stable', de, ecartDe, ecartVers, nb } ou null. Compare l'écart (plus haut
 *   moins plus bas) entre les modèles qui ont une prévision à la fois à j = 0 et au j le plus ancien où au moins deux d'entre
 *   eux en ont une ; seuil : affichage.convergence_ecart_nd.
 * - `evolution` : { sens:'monte'|'baisse'|'stable', de, ventDe, ventVers, nb } ou null. Vent moyen des modèles présents
 *   à j = 0 et au j le plus ancien où l'un d'eux a une prévision ; seuil : tendance.seuil_nd_par_jour (écart total).
 * - `accord` (aujourd'hui, j = 0) : { groupe:{ nb, min, max }, isoles:[{ modele, vent }] } ou null. Un modèle est isolé
 *   quand son vent s'écarte de plus de affichage.ecart_isole_nd de la médiane des autres (au moins 3 modèles).
 * - `disponibleLe` : premier jour (AAAA-MM-JJ) où ce jour aura au moins une prévision passée archivée, ou null si
 *   aucun historique n'est chargé (décalage maximal 0).
 */
export function convergence(seriesLac, jour, debutH, finH, ctx) {
  const { profil, maintenant } = ctx;
  const k = ecartJours(jourLocal(maintenant, profil.fuseau), jour);
  const modeles = profil.previsions.modeles.map((modele) => {
    const points = [];
    if (k >= 0) {
      for (const s of seriesLac) {
        if (s.modele !== modele) continue;
        const n = s.decalage ?? 0;
        if (n !== 0 && n <= k) continue;
        const vent = ventSurPlage(s, jour, debutH, finH, ctx);
        if (vent !== null) points.push({ j: n === 0 ? 0 : n - k, decalage: n, vent });
      }
    }
    points.sort((a, b) => a.j - b.j);
    return { modele, points };
  });
  const joursMax = Math.max(0, ...modeles.flatMap((m) => m.points.map((p) => p.j)));
  const decalageMax = Math.max(0, ...seriesLac.map((x) => x.decalage ?? 0));
  const disponibleLe = decalageMax >= 1 ? ajouterJours(jour, -(decalageMax - 1)) : null;

  const vent = (m, j) => { const p = m.points.find((x) => x.j === j); return p ? p.vent : null; };
  const ecart = (ms, j) => { const v = ms.map((m) => vent(m, j)); return Math.max(...v) - Math.min(...v); };
  const aujourdhui = modeles.filter((m) => vent(m, 0) !== null);

  let lecture = null;
  for (let j = joursMax; j >= 1 && !lecture; j--) {
    const communs = aujourdhui.filter((m) => vent(m, j) !== null);
    if (communs.length < 2) continue;
    const ecartDe = ecart(communs, j);
    const ecartVers = ecart(communs, 0);
    const seuil = profil.affichage.convergence_ecart_nd;
    const diff = ecartDe - ecartVers;
    const sens = diff >= seuil ? 'resserre' : diff <= -seuil ? 'ecarte' : 'stable';
    lecture = { sens, de: j, ecartDe, ecartVers, nb: communs.length };
  }

  let evolution = null;
  for (let j = joursMax; j >= 1 && !evolution; j--) {
    const communs = aujourdhui.filter((m) => vent(m, j) !== null);
    if (!communs.length) continue;
    const ventDe = moyenne(communs.map((m) => vent(m, j)));
    const ventVers = moyenne(communs.map((m) => vent(m, 0)));
    const diff = ventVers - ventDe;
    const seuil = profil.tendance.seuil_nd_par_jour;
    evolution = { sens: diff >= seuil ? 'monte' : diff <= -seuil ? 'baisse' : 'stable', de: j, ventDe, ventVers, nb: communs.length };
  }

  let accord = null;
  if (aujourdhui.length) {
    const v0 = aujourdhui.map((m) => ({ modele: m.modele, vent: vent(m, 0) }));
    let isoles = aujourdhui.length >= 3
      ? v0.filter((x) => Math.abs(x.vent - mediane(v0.filter((y) => y !== x).map((y) => y.vent))) > profil.affichage.ecart_isole_nd)
      : [];
    if (isoles.length === v0.length) isoles = []; // deux camps égaux : personne n'est « à l'écart »
    const reste = v0.filter((x) => !isoles.includes(x)).map((x) => x.vent);
    accord = { groupe: { nb: reste.length, min: Math.min(...reste), max: Math.max(...reste) }, isoles };
  }
  return { jour, k, debutH, finH, joursMax, disponibleLe, modeles, lecture, evolution, accord };
}

// ---------------------------------------------------------------- statut d'un jour

// Verdict de la balise sur un créneau : ne compte que si sa mesure tombe dans le créneau.
function verdictBalise(creneau, balise, profil) {
  if (!balise || !estNombre(balise.vent) || !estNombre(balise.t)) return { compte: false };
  if (balise.t < creneau.debut || balise.t >= creneau.fin) return { compte: false };
  const h = creneau.heures.find((e) => balise.t >= e.t && balise.t < e.t + HEURE_MS);
  const dansPlage = aileConseillee(balise.vent, profil.ailes) !== null;
  const proche = h && Math.abs(balise.vent - h.vent) <= profil.statuts.balise_tolerance_go_nd;
  return { compte: true, ok: dansPlage && !!proche, vent: balise.vent, prevu: h ? h.vent : null };
}

// Accord : plus longue suite d'heures où au moins `modeles_min_probable` modèles (couverts) ont l'heure
// dans un de leurs créneaux. Renvoie { accord:{debut,fin,duree,modeles}|null, heures: Map modèle -> Map t -> évaluation }.
function calculerAccord(couverts, profil) {
  const heures = new Map();
  const compte = new Map();
  for (const m of couverts) {
    const parT = new Map();
    for (const c of m.analyse.creneaux) for (const e of c.heures) parT.set(e.t, e);
    heures.set(m.modele, parT);
    for (const t of parT.keys()) compte.set(t, (compte.get(t) || 0) + 1);
  }
  const min = profil.statuts.modeles_min_probable;
  const ts = [...compte.keys()].filter((t) => compte.get(t) >= min).sort((a, b) => a - b);
  let meilleur = null;
  let courant = null;
  for (const t of ts) {
    if (courant && t - courant.fin === 0) courant.fin = t + HEURE_MS;
    else { courant = { debut: t, fin: t + HEURE_MS }; }
    if (!meilleur || courant.fin - courant.debut > meilleur.fin - meilleur.debut) meilleur = courant;
  }
  if (!meilleur) return { accord: null, heures };
  const modeles = couverts.filter((m) => {
    const parT = heures.get(m.modele);
    for (let t = meilleur.debut; t < meilleur.fin; t += HEURE_MS) if (parT.has(t)) return true;
    return false;
  }).map((m) => m.modele);
  return {
    accord: { debut: meilleur.debut, fin: meilleur.fin, duree: (meilleur.fin - meilleur.debut) / HEURE_MS, modeles },
    heures,
  };
}

// Créneau réduit à l'accord : pour chaque heure, l'évaluation du modèle le plus précis qui l'a navigable.
function creneauDeAccord(accord, heures, lacId, jour, profil) {
  const hs = [];
  for (let t = accord.debut; t < accord.fin; t += HEURE_MS) {
    for (const m of accord.modeles) {
      const e = heures.get(m).get(t);
      if (e) { hs.push(e); break; }
    }
  }
  const c = { debut: accord.debut, fin: accord.fin, duree: hs.length, heures: hs };
  return { ...c, lac: lacId, jour, ...noterCreneau(c, lacId, profil) };
}

/**
 * Statut d'un lac pour un jour. seriesLac : séries de ce lac. ctx = { profil, lac, soleil, balise, maintenant }.
 * Résultat : { statut, modele (de référence), creneau, accord, tendance:{pente,sens}, parModele, raisons }
 * (annule : + anciensModeles, les modèles qui voyaient un créneau hier)
 * parModele : [{ modele, couvert, creneau (meilleur du modèle | null), marges[4], pente, perdu }].
 * Statuts : go, probable, possible, doute, annule, aucun, indisponible (règles : docs/refonte-tendances.md).
 * Conditions extrêmes (décision de Mathieu, 2026-12-05) : voir abaisserStatut ; `baisse` = { de, causes } ou null.
 */
export function statutJour(seriesLac, jour, ctx) {
  return abaisserStatut(statutJourBrut(seriesLac, jour, ctx), seriesLac, ctx);
}

const STATUT_INFERIEUR = { go: 'probable', probable: 'possible' };

/** Valeur arrondie avec un vrai signe moins, pour les raisons (« −2 », « 31 »). */
const entierSigne = (x) => { const r = Math.round(x); return `${r < 0 ? '−' : ''}${Math.abs(r)}`; };

/**
 * Conditions extrêmes : le statut baisse d'UN cran (go -> probable, probable -> possible ; possible, doute, annulé, aucun et
 * indisponible ne bougent pas) si, sur le créneau affiché et d'après son modèle de référence, (a) la rafale maximale dépasse de
 * plus de statuts.rafales_au_dessus_plage_nd le haut de la plage totale des ailes (strictement), ou (b) le ressenti le plus bas
 * est sous statuts.ressenti_min_c (strictement). Un seul cran même si les deux causes se cumulent. Une valeur inconnue ne baisse
 * rien. Les heures restent navigables (règle n° 5) : seul le statut change. Ajoute `baisse` = { de, causes:[{ type:'rafales',
 * valeur, seuil } | { type:'froid', valeur, seuil }] } (null sinon) et les raisons lisibles.
 */
function abaisserStatut(res, seriesLac, ctx) {
  const { profil } = ctx;
  const sortie = { ...res, baisse: null };
  const inferieur = STATUT_INFERIEUR[res.statut];
  if (!inferieur || !res.creneau || !res.modele) return sortie;
  const { debut, fin } = res.creneau;
  const causes = [];

  const haut = Math.max(...profil.ailes.map((a) => a.vent_max_nd));
  const seuilRafales = haut + profil.statuts.rafales_au_dessus_plage_nd;
  const serie = (seriesLac || []).find((x) => x.modele === res.modele && (x.decalage ?? 0) === 0);
  const rafales = serie ? serie.heures.filter((x) => x.t >= debut && x.t < fin && estNombre(x.rafales)).map((x) => x.rafales) : [];
  const rafaleMax = rafales.length ? Math.max(...rafales) : null;
  if (rafaleMax !== null && rafaleMax > seuilRafales) causes.push({ type: 'rafales', valeur: rafaleMax, seuil: seuilRafales });

  const m = meteoCreneau(seriesLac, res.modele, debut, fin, { profil, emprunterCiel: false });
  if (m.ressentiMin !== null && m.ressentiMin < profil.statuts.ressenti_min_c) {
    causes.push({ type: 'froid', valeur: m.ressentiMin, seuil: profil.statuts.ressenti_min_c });
  }
  if (!causes.length) return sortie;

  // Arrondi à l'entier, sauf s'il tombe sur le seuil (30,4 nd ne doit pas s'écrire « 30 nd ») : une décimale alors.
  const valeurLue = (c) => {
    const r = Math.round(c.valeur);
    const surSeuil = c.type === 'rafales' ? r <= c.seuil : r >= c.seuil;
    if (!surSeuil) return entierSigne(c.valeur);
    const d = Math.round(c.valeur * 10) / 10;
    return `${d < 0 ? '−' : ''}${String(Math.abs(d)).replace('.', ',')}`;
  };
  const raisons = causes.map((c) => (c.type === 'rafales'
    ? `rafales jusqu'à ${valeurLue(c)} nd` : `ressenti ${valeurLue(c)} °C`));
  return { ...sortie, statut: inferieur, raisons: [...res.raisons, ...raisons], baisse: { de: res.statut, causes } };
}

function statutJourBrut(seriesLac, jour, ctx) {
  const { profil, maintenant } = ctx;
  const lacId = ctx.lac ? ctx.lac.id : (seriesLac[0] ? seriesLac[0].lac : null);
  const d = ecartJours(jourLocal(maintenant, profil.fuseau), jour);
  const sortie = (statut, plus) => ({
    statut, modele: null, creneau: null, accord: null, tendance: { pente: null, sens: null },
    parModele: [], raisons: [], ...plus,
  });
  if (d < 0) return sortie('aucun', { raisons: ['jour passé'] });
  const restantes = heuresDeJour(jour, ctx);
  if (d === 0 && restantes && restantes.length === 0) {
    return sortie('aucun', { raisons: ["plus d'heure de jour à venir"] });
  }

  const modeles = analyserModeles(seriesLac, jour, ctx);
  const couverts = modeles.filter((m) => m.couvert);
  const tend = tendance(couverts.map((m) => m.pente), profil.tendance.seuil_nd_par_jour);
  const parModele = modeles.map((m) => ({
    modele: m.modele, couvert: m.couvert, creneau: m.analyse ? m.analyse.creneau : null,
    marges: m.marges, pente: m.pente, perdu: m.perdu,
  }));
  const base = { tendance: tend, parModele };
  if (!couverts.length) return sortie('indisponible', { ...base, raisons: ['prévision indisponible'] });

  const { accord, heures } = calculerAccord(couverts, profil);
  const raisons = [];

  // Go : AROME (modele_go) couvre et donne un créneau, le jour J ; la balise ne compte que dans le créneau.
  if (d === 0) {
    const go = couverts.find((m) => m.modele === profil.previsions.modele_go);
    if (go && go.analyse.creneau) {
      const c = go.analyse.creneau;
      const v = verdictBalise(c, ctx.balise, profil);
      if (v.compte && !v.ok) {
        raisons.push(`la balise mesure ${v.vent} nd (prévu ${v.prevu} nd) : Go non confirmé`);
      } else {
        return sortie('go', {
          ...base, modele: go.modele, creneau: c, accord,
          raisons: [v.compte ? 'confirmé par AROME et par la balise' : 'confirmé par AROME'],
        });
      }
    }
  }

  const avecCreneau = couverts.filter((m) => m.analyse.creneau);
  if (!avecCreneau.length) {
    const avaient = couverts.filter((m) => estNombre(m.marges[1]) && m.marges[1] >= 0);
    const avait = avaient[0];
    if (avait) {
      return sortie('annule', {
        ...base, modele: avait.modele, accord, anciensModeles: avaient.map((m) => m.modele),
        raisons: [...raisons, 'le créneau annoncé hier a disparu'],
      });
    }
    return sortie('aucun', { ...base, accord, raisons });
  }

  const sens = tend.sens;
  const probable = !!accord && accord.duree >= profil.statuts.chevauchement_min_h
    && (sens === 'hausse' || sens === 'stable');
  const doute = sens === 'baisse' || (!probable && couverts.some((m) => m.perdu));
  const statut = probable ? 'probable' : doute ? 'doute' : 'possible';

  if (statut === 'probable') {
    raisons.push(`${accord.modeles.length} modèles d'accord sur ${accord.duree} h`);
    return sortie(statut, {
      ...base, modele: accord.modeles[0], creneau: creneauDeAccord(accord, heures, lacId, jour, profil),
      accord, raisons,
    });
  }
  if (sens === 'baisse') raisons.push('tendance à la baisse');
  else if (statut === 'doute') raisons.push('un modèle a perdu le créneau');
  if (!accord) raisons.push("pas d'accord entre modèles");
  else if (accord.duree < profil.statuts.chevauchement_min_h) raisons.push("accord entre modèles trop court");
  else if (sens === null) raisons.push('tendance inconnue');
  const reference = (accord ? avecCreneau.find((m) => m.modele === accord.modeles[0]) : null) || avecCreneau[0];
  return sortie(statut, {
    ...base, modele: reference.modele, creneau: reference.analyse.creneau, accord, raisons,
  });
}

// ---------------------------------------------------------------- bilan et recommandation

/**
 * Bilan : une case par lac et par jour (J à J + portée - 1).
 * lacs = tableau de lakes.json ; series = toutes les Serie ; soleil = tableau de Soleil ;
 * balises = tableau de Balise (ou null).
 */
export function bilan({ lacs, profil, series, soleil, balises, maintenant }) {
  const aujourdhui = jourLocal(maintenant, profil.fuseau);
  const jours = [];
  for (let i = 0; i < profil.previsions.portee_jours; i++) jours.push(ajouterJours(aujourdhui, i));
  return {
    maintenant,
    jours,
    lacs: lacs.map((lac) => {
      const seriesLac = (series || []).filter((s) => s.lac === lac.id);
      const soleilLac = (soleil || []).find((s) => s && s.lac === lac.id) || null;
      const balise = (balises || []).find((b) => b && b.lac === lac.id) || null;
      const cases = jours.map((jour) => ({
        lac: lac.id,
        jour,
        ...statutJour(seriesLac, jour, { profil, lac, soleil: soleilLac, balise, maintenant }),
      }));
      return { id: lac.id, nom: lac.nom, cases };
    }),
  };
}

const RANG_RECO = { go: 4, probable: 3, possible: 2, doute: 1 };

/**
 * Recommandation : d'abord les créneaux sans rafales au-dessus du seuil de baisse, qu'ils aient été baissés ou non
 * (décisions de Mathieu, 2026-12-06 : un tel créneau ne passe en tête que s'il n'y a rien d'autre), puis statut
 * (Go > Probable > Possible > Doute), note du créneau, pente de la tendance, nombre de modèles d'accord, route la plus
 * courte, jour le plus proche.
 * Principal + au plus 2 replis, chacun sur un autre couple (lac, jour).
 */
export function recommander(leBilan, profil) {
  const route = (id) => (profil.temps_route_min && estNombre(profil.temps_route_min[id])
    ? profil.temps_route_min[id] : Infinity);
  const note = (c) => (c.creneau ? c.creneau.note : -1);
  const pente = (c) => (c.tendance && estNombre(c.tendance.pente) ? c.tendance.pente : -Infinity);
  const nbAccord = (c) => (c.accord ? c.accord.modeles.length : 0);
  // Rafales au-dessus du seuil de baisse (haut des ailes + statuts.rafales_au_dessus_plage_nd), quel que soit le statut
  // (décision de Mathieu, 2026-12-06 : un Possible à 31 nd de rafales ne passe pas devant un créneau calme).
  const seuilRafales = Math.max(...profil.ailes.map((a) => a.vent_max_nd)) + profil.statuts.rafales_au_dessus_plage_nd;
  const rafaleux = (c) => {
    if (c.baisse && Array.isArray(c.baisse.causes) && c.baisse.causes.some((x) => x.type === 'rafales')) return 1;
    const raf = c.creneau && Array.isArray(c.creneau.heures) ? c.creneau.heures.map((x) => x.rafales).filter(estNombre) : [];
    return raf.length && Math.max(...raf) > seuilRafales ? 1 : 0;
  };
  const candidates = leBilan.lacs.flatMap((l) => l.cases).filter((c) => RANG_RECO[c.statut]);
  const cmp = (x, y) => (x === y ? 0 : x < y ? -1 : 1);
  candidates.sort((a, b) =>
    rafaleux(a) - rafaleux(b)
    || RANG_RECO[b.statut] - RANG_RECO[a.statut]
    || cmp(note(b), note(a))
    || cmp(pente(b), pente(a))
    || nbAccord(b) - nbAccord(a)
    || route(a.lac) - route(b.lac)
    || cmp(a.jour, b.jour));
  return { principal: candidates[0] || null, replis: candidates.slice(1, 3) };
}

// ---------------------------------------------------------------- anti-spam

// Rang d'annonce : ce que Mathieu a déjà lu. Possible et Doute sont au même rang (échange silencieux).
const RANG_ANNONCE = { aucun: 0, annule: 0, possible: 1, doute: 1, probable: 2, go: 3 };
export const VERSION_ETAT = 2;

/** État vide de l'anti-spam. */
export const etatVide = () => ({ version: VERSION_ETAT, cases: {} });

/**
 * Lit un état enregistré. Forme 2 : { version: 2, cases: { "lac|jour": { s, plafond } } }. Ancienne forme
 * { "lac|jour": statut } : migrée, le plafond valant le rang du dernier statut. Tout le reste : état vide.
 */
function lireEtat(brut) {
  const sortie = {};
  const sain = (o) => o && typeof o === 'object' && !Array.isArray(o);
  if (!sain(brut)) return sortie;
  const source = brut.version === VERSION_ETAT && sain(brut.cases) ? brut.cases : brut;
  const ancien = source === brut;
  for (const [cle, v] of Object.entries(source)) {
    if (!/^[^|]+\|\d{4}-\d{2}-\d{2}$/.test(cle)) continue;
    if (ancien) {
      if (typeof v === 'string' && v in RANG_ANNONCE) sortie[cle] = { s: v, plafond: RANG_ANNONCE[v] };
    } else if (sain(v) && v.s in RANG_ANNONCE) {
      sortie[cle] = { s: v.s, plafond: Number.isInteger(v.plafond) && v.plafond >= 0 && v.plafond <= 3 ? v.plafond : RANG_ANNONCE[v.s] };
    }
  }
  return sortie;
}

/**
 * Compare le bilan à l'état précédent et dit quoi notifier (docs/etape6.md). Par (lac, jour), l'état garde le dernier
 * statut vu `s` et un `plafond` : le plus haut rang déjà annoncé (possible 1, probable 2, go 3).
 * - Une montée vers possible, probable ou go n'est notifiée que si son rang dépasse le plafond (Go -> Probable -> Go : rien).
 * - Doute (seulement après probable ou go) et Annulé (seulement après un rang >= 1) sont notifiés et remettent le plafond à 0.
 * - Possible <-> Doute : silencieux. « indisponible » ne change rien. Une baisse (y compris par rafales ou froid) n'est jamais notifiée.
 * `jours` : jours couverts par ce passage ; les autres clés restent inchangées. Les clés de jours passés sont purgées.
 * Relancé avec le nouvel état et le même bilan, il ne renvoie rien.
 * Résultat : { aNotifier: [{ lac, jour, statut, avant, case }], etat }.
 */
export function changements(etatPrecedent, leBilan, { jours } = {}) {
  const cases = lireEtat(etatPrecedent);
  const rang = (s) => RANG_ANNONCE[s] ?? 0;
  const touches = jours ? new Set(jours) : null;
  const aNotifier = [];
  const debut = (leBilan.jours && leBilan.jours[0])
    || leBilan.lacs.flatMap((l) => l.cases.map((c) => c.jour)).sort()[0] || null;
  for (const l of leBilan.lacs) {
    for (const c of l.cases) {
      if (touches && !touches.has(c.jour)) continue;
      if (c.statut === 'indisponible') continue;
      const cle = `${c.lac}|${c.jour}`;
      const prec = cases[cle] || { s: 'aucun', plafond: 0 };
      const statut = c.statut;
      let plafond = prec.plafond;
      let notifier = false;
      if (statut === 'doute') {
        notifier = prec.s === 'go' || prec.s === 'probable';
        if (notifier) plafond = 0;
      } else if (statut === 'annule') {
        notifier = rang(prec.s) >= 1;
        if (notifier) plafond = 0;
      } else if (rang(statut) > plafond) {
        notifier = true;
        plafond = rang(statut);
      }
      if (notifier) aNotifier.push({ lac: c.lac, jour: c.jour, statut, avant: prec.s, case: c });
      if (statut === 'aucun' && plafond === 0) delete cases[cle];
      else cases[cle] = { s: statut, plafond };
    }
  }
  if (debut) for (const cle of Object.keys(cases)) if (cle.slice(cle.indexOf('|') + 1) < debut) delete cases[cle];
  return { aNotifier, etat: { version: VERSION_ETAT, cases } };
}

// ---------------------------------------------------------------- commentaire d'analyse (pression, tendance, passage perturbé)

const arrondir2 = (x) => Math.round(x * 100) / 100;

/** Valeur numérique de `champ` à l'heure locale `h` du jour, ou null (absent, null, heure manquante). */
function valeurA(serie, jour, h, champ, fuseau) {
  for (const x of serie.heures) {
    if (heureLocale(x.t, fuseau) === h && jourLocal(x.t, fuseau) === jour) return estNombre(x[champ]) ? x[champ] : null;
  }
  return null;
}

/** Vent moyen et direction moyenne (moyenne vectorielle pondérée par le vent) de [debutH, finH[ ; null si une heure manque. */
function ventEtDirection(serie, jour, debutH, finH, fuseau) {
  const parHeure = new Map();
  for (const x of serie.heures) {
    if (jourLocal(x.t, fuseau) !== jour) continue;
    const hl = heureLocale(x.t, fuseau);
    if (hl < debutH || hl >= finH) continue;
    if (!estNombre(x.vent) || !estNombre(x.dir)) return null;
    if (!parHeure.has(hl)) parHeure.set(hl, x);
  }
  let somme = 0; let u = 0; let v = 0;
  for (let hl = debutH; hl < finH; hl++) {
    const x = parHeure.get(hl);
    if (!x) return null;
    somme += x.vent;
    u += x.vent * Math.sin((x.dir * Math.PI) / 180);
    v += x.vent * Math.cos((x.dir * Math.PI) / 180);
  }
  const n = finH - debutH;
  const dir = u === 0 && v === 0 ? null : mod360((Math.atan2(u, v) * 180) / Math.PI);
  return { vent: somme / n, dir };
}

/** Cumul de pluie (mm) entre lever et coucher ; null si le soleil est inconnu ou si une heure de jour n'a pas de pluie. */
function pluieDuJour(serie, jour, ctx) {
  const s = ctx.soleil && ctx.soleil.jours && ctx.soleil.jours[jour];
  if (!s || !estNombre(s.lever) || !estNombre(s.coucher)) return null;
  const fuseau = ctx.profil.fuseau;
  let total = 0; let n = 0;
  for (const x of serie.heures) {
    if (jourLocal(x.t, fuseau) !== jour || x.t < s.lever || x.t > s.coucher) continue;
    if (!estNombre(x.pluie)) return null;
    total += x.pluie; n++;
  }
  return n ? total : null;
}

/** Séries du run courant (decalage 0), dans l'ordre du profil, qui couvrent toutes les heures de jour. */
function seriesCouvrantes(seriesLac, jour, ctx) {
  const courantes = (seriesLac || []).filter((x) => (x.decalage ?? 0) === 0);
  const sortie = [];
  for (const id of ctx.profil.previsions.modeles) {
    const s = courantes.find((x) => x.modele === id);
    if (s && analyserJour(s, jour, ctx).couvert) sortie.push(s);
  }
  return sortie;
}

/**
 * Pluie annoncée pendant le jour : heures de jour où au moins la moitié des modèles couvrants (qui ont une valeur cette
 * heure-là) donnent une pluie >= note_qualite.references.pluie_seche_mm. Heures consécutives = un bloc ; on garde le bloc
 * qui touche le créneau (ctx.creneau = { debut, fin } en ms, facultatif), sinon le plus long. Jour J : heures passées ignorées.
 * Résultat : { debut, fin, avec, nb, pendantCreneau:boolean|null, creneau:{debut,fin}|null } ou null.
 * `avec` = modèles qui voient de la pluie dans le bloc ; `nb` = modèles qui ont une valeur de pluie dans le bloc.
 */
export function pluieAnnoncee(seriesLac, jour, ctx) {
  const { profil, maintenant } = ctx;
  const fuseau = profil.fuseau;
  const seuil = profil.note_qualite.references.pluie_seche_mm;
  const sol = ctx.soleil && ctx.soleil.jours && ctx.soleil.jours[jour];
  if (!sol || !estNombre(sol.lever) || !estNombre(sol.coucher)) return null;
  const estJ = estNombre(maintenant) && jourLocal(maintenant, fuseau) === jour;
  const series = seriesCouvrantes(seriesLac, jour, ctx);
  const parHeure = new Map(); // t -> [{ modele, mm }]
  for (const s of series) {
    for (const x of s.heures) {
      if (jourLocal(x.t, fuseau) !== jour || x.t < sol.lever || x.t > sol.coucher || !estNombre(x.pluie)) continue;
      if (estJ && x.t + HEURE_MS <= maintenant) continue;
      if (!parHeure.has(x.t)) parHeure.set(x.t, []);
      parHeure.get(x.t).push({ modele: s.modele, mm: x.pluie });
    }
  }
  const pluvieuses = [...parHeure.keys()].sort((a, b) => a - b)
    .filter((t) => { const l = parHeure.get(t); return l.filter((x) => x.mm >= seuil).length * 2 >= l.length && l.some((x) => x.mm >= seuil); });
  const blocs = [];
  for (const t of pluvieuses) {
    const b = blocs[blocs.length - 1];
    if (b && t === b.fin) b.fin = t + HEURE_MS; else blocs.push({ debut: t, fin: t + HEURE_MS });
  }
  if (!blocs.length) return null;
  const cr = ctx.creneau && estNombre(ctx.creneau.debut) && estNombre(ctx.creneau.fin) ? ctx.creneau : null;
  const touche = (b) => !!cr && b.debut < cr.fin && b.fin > cr.debut;
  const plusLong = (l) => l.slice().sort((a, b) => (b.fin - b.debut) - (a.fin - a.debut) || a.debut - b.debut)[0];
  const bloc = plusLong(blocs.filter(touche)) || plusLong(blocs);
  const dedans = [...parHeure.entries()].filter(([t]) => t >= bloc.debut && t < bloc.fin).flatMap(([, l]) => l);
  const modeles = new Set(dedans.map((x) => x.modele));
  const avec = new Set(dedans.filter((x) => x.mm >= seuil).map((x) => x.modele));
  return { debut: bloc.debut, fin: bloc.fin, avec: avec.size, nb: modeles.size, pendantCreneau: cr ? touche(bloc) : null, creneau: cr ? { debut: cr.debut, fin: cr.fin } : null };
}

const etendue = (xs) => (xs.length ? { min: Math.min(...xs), max: Math.max(...xs) } : null);

/** Écart angulaire (0 à 180) entre deux directions. */
const ecartAngle = (a, b) => { const d = Math.abs(mod360(a) - mod360(b)); return d > 180 ? 360 - d : d; };

/**
 * Éléments structurés du commentaire d'analyse d'un lac et d'un jour. Aucun texte : voir texte.js `phraseAnalyse`.
 * Entrées : séries du lac (run courant, decalage 0), jour « AAAA-MM-JJ », ctx = { profil, lac, soleil, maintenant }.
 * Seuls les modèles qui couvrent toutes les heures de jour comptent ; la pression vient de ceux qui la fournissent
 * (champ `pression` en hPa, absent ou null = non fourni : AROME HD) ; rien n'est estimé ni complété.
 * Résultat : { disponible:false, raison:'aucun_modele'|'pas_de_pression' }
 *   ou { disponible:true, jour, modeles:[ids couvrants], pression:{ mediane, min, max, nb, modeles, niveau },
 *     tendance24:{ delta, min, max, nb, sens:'baisse'|'hausse'|'stable', marquee }|null,
 *     tendance3h:{ delta, nb, sens, sensible }|null, pluie:{ nb, avec, max }|null,
 *     perturbe:{ niveau:'probable'|'possible', avec, nb }|null, vent:{ mediane, min, max, nb, modeles }|null,
 *     rotation:{ de, vers, ecart }|null, accord:'accord'|'desaccord'|null, causesDesaccord:[], remontee:{ delta }|null,
 *     anticyclone:boolean, ventFaible:boolean, heurePression, tendanceCourteH, pluieHeures (voir pluieAnnoncee) }.
 * ctx.creneau = { debut, fin } (facultatif) situe la pluie par rapport au créneau du jour.
 * `niveau` : 'tres_basse' | 'basse' | 'moyenne' | 'haute' | 'forte'.
 */
export function analyseSituation(seriesLac, jour, ctx) {
  const { profil, maintenant } = ctx;
  const cm = profil.commentaire;
  const fuseau = profil.fuseau;
  const couvrants = seriesCouvrantes(seriesLac, jour, ctx);
  if (!couvrants.length) return { disponible: false, raison: 'aucun_modele' };

  const veille = ajouterJours(jour, -1);
  const lendemain = ajouterJours(jour, 1);
  const hp = cm.heure_pression_h;
  // Un modèle exclu (AROME HD) n'est jamais lu pour la pression, même si une valeur apparaît dans ses données.
  const parModele = couvrants.filter((s) => !cm.modeles_sans_pression.includes(s.modele)).map((s) => ({
    s,
    p0: valeurA(s, jour, hp, 'pression', fuseau),
    pVeille: valeurA(s, veille, hp, 'pression', fuseau),
    pLendemain: valeurA(s, lendemain, hp, 'pression', fuseau),
    p9: valeurA(s, jour, hp - cm.tendance_courte_h, 'pression', fuseau),
  }));
  const avecP = parModele.filter((m) => m.p0 !== null);
  if (!avecP.length) return { disponible: false, raison: 'pas_de_pression' };

  const ps = avecP.map((m) => m.p0);
  const med = mediane(ps);
  const niveau = med < cm.pression_tres_basse_hpa ? 'tres_basse' : med < cm.pression_basse_hpa ? 'basse'
    : med >= cm.pression_forte_hpa ? 'forte' : med >= cm.pression_haute_hpa ? 'haute' : 'moyenne';
  const pression = { mediane: med, ...etendue(ps), nb: ps.length, modeles: avecP.map((m) => m.s.modele), niveau };

  // Tendance sur 24 h : même heure (midi) la veille, modèle par modèle.
  let tendance24 = null;
  const d24 = avecP.filter((m) => m.pVeille !== null).map((m) => arrondir2(m.p0 - m.pVeille));
  if (d24.length) {
    const d = mediane(d24);
    tendance24 = {
      delta: d, ...etendue(d24), nb: d24.length,
      sens: d <= -cm.tendance_24h_hpa ? 'baisse' : d >= cm.tendance_24h_hpa ? 'hausse' : 'stable',
      marquee: Math.abs(d) >= cm.tendance_24h_marquee_hpa,
    };
  }

  // Tendance sur 3 h (3 h avant l'heure de la pression) : seulement jusqu'à J+N, où les modèles ont un pas horaire.
  let tendance3h = null;
  if (estNombre(maintenant)) {
    const k = ecartJours(jourLocal(maintenant, fuseau), jour);
    const d3 = avecP.filter((m) => m.p9 !== null).map((m) => arrondir2(m.p0 - m.p9));
    if (k >= 0 && k <= cm.tendance_3h_jusqu_a_jour && d3.length) {
      const d = mediane(d3);
      tendance3h = {
        delta: d, nb: d3.length, sens: d < 0 ? 'baisse' : d > 0 ? 'hausse' : 'stable',
        sensible: Math.abs(d) >= cm.tendance_3h_sensible_hpa,
      };
    }
  }

  // Pluie du jour : modèles couvrants dont toutes les heures de jour ont une valeur de pluie.
  const pluies = couvrants.map((s) => ({ modele: s.modele, mm: pluieDuJour(s, jour, ctx) })).filter((x) => x.mm !== null);
  const avecPluie = pluies.filter((x) => x.mm >= cm.perturbe_pluie_mm);
  const pluie = pluies.length ? { nb: pluies.length, avec: avecPluie.length, max: Math.max(...pluies.map((x) => x.mm)) } : null;

  let perturbe = null;
  if (tendance24 && tendance24.sens === 'baisse' && pluie && pluie.nb >= cm.perturbe_modeles_min && pluie.avec >= 1) {
    const niveauP = (pluie.avec / pluie.nb) * 100 > cm.perturbe_majorite_pct ? 'probable' : 'possible'; // majorité stricte
    perturbe = { niveau: niveauP, avec: pluie.avec, nb: pluie.nb };
  }

  // Vent prévu, moyenné sur la plage de jour ; direction comparée à la veille (mêmes modèles).
  const fen = couvrants.map((s) => ({
    modele: s.modele,
    j: ventEtDirection(s, jour, cm.plage_vent_debut_h, cm.plage_vent_fin_h, fuseau),
    v: ventEtDirection(s, veille, cm.plage_vent_debut_h, cm.plage_vent_fin_h, fuseau),
  }));
  const ventsJ = fen.filter((x) => x.j);
  const vent = ventsJ.length
    ? { mediane: mediane(ventsJ.map((x) => x.j.vent)), ...etendue(ventsJ.map((x) => x.j.vent)), nb: ventsJ.length, modeles: ventsJ.map((x) => x.modele) }
    : null;

  let rotation = null;
  const deux = fen.filter((x) => x.j && x.v && x.j.dir !== null && x.v.dir !== null);
  if (deux.length) {
    const moy = (cle) => {
      let u = 0; let v = 0;
      for (const x of deux) { u += x[cle].vent * Math.sin((x[cle].dir * Math.PI) / 180); v += x[cle].vent * Math.cos((x[cle].dir * Math.PI) / 180); }
      return mod360((Math.atan2(u, v) * 180) / Math.PI);
    };
    const ventJ = mediane(deux.map((x) => x.j.vent));
    const ventV = mediane(deux.map((x) => x.v.vent));
    const de = moy('v');
    const vers = moy('j');
    const ecart = ecartAngle(de, vers);
    if (ventJ >= cm.rotation_vent_min_nd && ventV >= cm.rotation_vent_min_nd && ecart >= cm.rotation_deg) {
      rotation = { de, vers, ecart, nb: deux.length };
    }
  }

  // Accord des modèles : au moins deux modèles pour en juger.
  const causesDesaccord = [];
  let accord = null;
  if (ps.length >= 2 || (vent && vent.nb >= 2) || (pluie && pluie.nb >= 2)) {
    if (ps.length >= 2 && pression.max - pression.min >= cm.desaccord_pression_hpa) causesDesaccord.push('pression');
    if (vent && vent.nb >= 2 && vent.max - vent.min >= cm.desaccord_vent_nd) causesDesaccord.push('vent');
    if (pluie && pluie.nb >= 2 && pluie.avec > 0 && pluie.avec < pluie.nb) causesDesaccord.push('pluie');
    accord = causesDesaccord.length ? 'desaccord' : 'accord';
  }

  // Remontée le lendemain, après une baisse.
  let remontee = null;
  if (tendance24 && tendance24.sens === 'baisse') {
    const dl = avecP.filter((m) => m.pLendemain !== null).map((m) => arrondir2(m.pLendemain - m.p0));
    if (dl.length) {
      const d = mediane(dl);
      if (d >= cm.remontee_hpa) remontee = { delta: d, nb: dl.length };
    }
  }

  const anticyclone = med >= cm.pression_forte_hpa && !!tendance24 && tendance24.sens === 'stable' && !!pluie && pluie.avec === 0;
  const ventFaible = !!vent && vent.mediane < cm.vent_faible_nd && (niveau === 'haute' || niveau === 'forte');
  return {
    disponible: true, jour, heurePression: hp, tendanceCourteH: cm.tendance_courte_h, fuseau,
    pluieHeures: pluieAnnoncee(seriesLac, jour, ctx),
    modeles: couvrants.map((s) => s.modele), pression, tendance24, tendance3h, pluie, perturbe,
    vent, rotation, accord, causesDesaccord, remontee, anticyclone, ventFaible,
  };
}

// ---------------------------------------------------------------- météo visuelle (température, froid, ciel, pluie)

const KMH_PAR_ND = 1.852;

/**
 * Ressenti de l'air (°C) : refroidissement éolien d'Environnement Canada, R = 13,12 + 0,6215·T − 11,37·V^0,16 + 0,3965·T·V^0,16
 * (V en km/h = nd × 1,852, vent moyen). Appliqué seulement si T <= meteo.ressenti.temp_max_c et V >= meteo.ressenti.vent_min_kmh ;
 * sinon R = T. Température inconnue : null. Vent inconnu alors que la formule s'appliquerait : null (rien n'est estimé).
 * L'eau n'est pas prise en compte.
 */
export function ressenti(temp, ventNd, profil) {
  if (!estNombre(temp)) return null;
  const m = profil.meteo.ressenti;
  if (temp > m.temp_max_c) return temp;
  if (!estNombre(ventNd)) return null;
  const v = ventNd * KMH_PAR_ND;
  if (v < m.vent_min_kmh) return temp;
  const p = Math.pow(v, 0.16);
  return 13.12 + 0.6215 * temp - 11.37 * p + 0.3965 * temp * p;
}

/**
 * Palier de froid d'après le ressenti (arrondi à l'entier, comme à l'affichage) : 'doux' (>= 17), 'frais' (11 à < 17),
 * 'caille' (5 à < 11), 'gele' (< 5) ; seuils : meteo.paliers_ressenti_c. Ressenti inconnu : null.
 */
export function palierFroid(valeur, profil) {
  if (!estNombre(valeur)) return null;
  const p = profil.meteo.paliers_ressenti_c;
  const r = Math.round(valeur);
  if (r >= p.doux) return 'doux';
  if (r >= p.frais) return 'frais';
  if (r >= p.caille) return 'caille';
  return 'gele';
}

// Codes météo WMO (Open-Meteo `weather_code`) -> ciel. Un code absent de la table ou null : ciel inconnu (null).
//   0, 1 : clair (ciel dégagé, peu nuageux)      2, 3 : nuageux (partiellement nuageux, couvert)
//   45, 48 : brouillard (et brouillard givrant)   51, 53, 55, 56, 57 : bruine (y compris bruine verglaçante)
//   61, 63, 65, 66, 67 : pluie (y compris pluie verglaçante)   80, 81, 82 : pluie (averses)
//   71, 73, 75, 77 : neige (y compris grains)      85, 86 : neige (averses)
//   95, 96, 97, 99 : orage (lus dans profil.orage.codes_meteo_orage)
const CIEL_PAR_CODE = new Map([
  [0, 'clair'], [1, 'clair'], [2, 'nuageux'], [3, 'nuageux'], [45, 'brouillard'], [48, 'brouillard'],
  [51, 'bruine'], [53, 'bruine'], [55, 'bruine'], [56, 'bruine'], [57, 'bruine'],
  [61, 'pluie'], [63, 'pluie'], [65, 'pluie'], [66, 'pluie'], [67, 'pluie'], [80, 'pluie'], [81, 'pluie'], [82, 'pluie'],
  [71, 'neige'], [73, 'neige'], [75, 'neige'], [77, 'neige'], [85, 'neige'], [86, 'neige'],
]);
// Du pire au meilleur ; clair et nuageux sont au même rang (départagés à la majorité).
const RANG_CIEL = { orage: 5, neige: 4, pluie: 3, bruine: 2, brouillard: 1, nuageux: 0, clair: 0 };

/**
 * Ciel d'une heure : 'orage' | 'neige' | 'pluie' | 'bruine' | 'brouillard' | 'nuageux' | 'clair' | null.
 * Vient du `code` WMO (table ci-dessus). Si la pluie de l'heure est connue et que le code dit clair, nuageux ou brouillard,
 * elle l'emporte : >= meteo.pluie_mm.pluie -> 'pluie', >= meteo.pluie_mm.bruine -> 'bruine'. Sans `code` (AROME) : null,
 * sauf orage : une CAPE >= orage.cape_seuil_j_kg donne 'orage', comme la règle de navigabilité (evaluerOrage).
 */
export function cielHeure(heure, profil) {
  if (heure && estNombre(heure.cape) && heure.cape >= profil.orage.cape_seuil_j_kg) return 'orage';
  if (!heure || !estNombre(heure.code)) return null;
  let ciel = null;
  if (profil.orage.codes_meteo_orage.includes(heure.code)) ciel = 'orage';
  else ciel = CIEL_PAR_CODE.get(heure.code) || null;
  if (ciel === null) return null;
  if (RANG_CIEL[ciel] <= 1 && estNombre(heure.pluie)) {
    const pl = profil.meteo.pluie_mm;
    if (heure.pluie >= pl.pluie) return 'pluie';
    if (heure.pluie >= pl.bruine) return 'bruine';
  }
  return ciel;
}

/**
 * Météo d'une heure d'après le modèle `modele` : { t, temp, vent, pluie, ressenti, ciel, cielModele, cielEmprunte, inconnue }.
 * Température, vent et pluie viennent de ce modèle (run courant). Le ciel vient de son `code` ; s'il n'en a pas (AROME) et que
 * ctx.emprunterCiel n'est pas false, on prend le premier autre modèle (ordre previsions.modeles) qui a un `code` pour la même
 * heure, et `cielEmprunte` est vrai (`cielModele` le nomme). Rien n'est estimé : pas de code, ciel null.
 */
export function meteoHeure(seriesLac, modele, t, ctx) {
  const { profil } = ctx;
  const courantes = (seriesLac || []).filter((x) => (x.decalage ?? 0) === 0);
  const aLHeure = (id) => {
    const s = courantes.find((x) => x.modele === id);
    return s ? s.heures.find((x) => x.t === t) || null : null;
  };
  const ref = aLHeure(modele);
  const temp = ref && estNombre(ref.temp) ? ref.temp : null;
  const vent = ref && estNombre(ref.vent) ? ref.vent : null;
  const pluie = ref && estNombre(ref.pluie) ? ref.pluie : null;
  let ciel = null;
  let cielModele = null;
  const candidats = ctx.emprunterCiel === false ? [modele] : [modele, ...profil.previsions.modeles.filter((id) => id !== modele)];
  for (const id of candidats) {
    const x = id === modele ? ref : aLHeure(id);
    if (!x) continue;
    const c = cielHeure({ code: x.code, pluie, cape: id === modele ? x.cape : undefined }, profil);
    if (c !== null) { ciel = c; cielModele = id; break; }
  }
  const r = ressenti(temp, vent, profil);
  return {
    t, temp, vent, pluie, ressenti: r, ciel, cielModele, cielEmprunte: ciel !== null && cielModele !== modele,
    inconnue: temp === null && pluie === null && ciel === null,
  };
}

/**
 * Météo d'un créneau (ou de toute plage [debut, fin[ en ms) d'après le modèle `modele`, heure par heure (voir meteoHeure).
 * Résultat : { ciel, cielModele, cielEmprunte, tempMin, tempMax, ressentiMin, palier, pluieCumul, heuresPluie, averseVers,
 *   heuresInconnues, modele }.
 *  - ciel : le pire des heures (orage > neige > pluie > bruine > brouillard > nuageux > clair), sauf clair/nuageux
 *    départagés à la majorité des heures (égalité : nuageux) ; heures sans ciel ignorées ; aucune : null ;
 *  - cielModele : modèle qui fournit le plus d'heures de ciel ; cielEmprunte : au moins une heure empruntée ;
 *  - tempMin/tempMax/ressentiMin/pluieCumul : sur les heures connues, null si aucune ; palier = palierFroid(ressentiMin) ;
 *  - heuresPluie : heures (ms) comptées en pluie (>= meteo.pluie_mm.pluie, ou ciel 'pluie') ;
 *    averseVers : début de la première, si 1 ou 2 heures seulement sont pluvieuses sur une plage plus longue, sinon null ;
 *  - heuresInconnues : heures (ms) sans aucune donnée (ni température, ni pluie, ni ciel).
 * ctx = { profil, emprunterCiel? } (emprunterCiel: false sur l'accueil : le ciel d'AROME reste inconnu).
 */
export function meteoCreneau(seriesLac, modele, debut, fin, ctx) {
  const { profil } = ctx;
  const heures = [];
  for (let t = debut; t < fin; t += HEURE_MS) heures.push(meteoHeure(seriesLac, modele, t, ctx));
  const temps = heures.map((x) => x.temp).filter(estNombre);
  const ressentis = heures.map((x) => x.ressenti).filter(estNombre);
  const pluies = heures.map((x) => x.pluie).filter(estNombre);
  const avecCiel = heures.filter((x) => x.ciel !== null);
  let ciel = null;
  if (avecCiel.length) {
    const pire = Math.max(...avecCiel.map((x) => RANG_CIEL[x.ciel]));
    if (pire > 0) ciel = avecCiel.find((x) => RANG_CIEL[x.ciel] === pire).ciel;
    else {
      const clairs = avecCiel.filter((x) => x.ciel === 'clair').length;
      ciel = clairs > avecCiel.length - clairs ? 'clair' : 'nuageux';
    }
  }
  const parModele = new Map();
  for (const x of avecCiel) parModele.set(x.cielModele, (parModele.get(x.cielModele) || 0) + 1);
  let cielModele = null;
  for (const [id, n] of parModele) if (cielModele === null || n > parModele.get(cielModele)) cielModele = id;
  const seuilPluie = profil.meteo.pluie_mm.pluie;
  const heuresPluie = heures.filter((x) => (estNombre(x.pluie) && x.pluie >= seuilPluie) || x.ciel === 'pluie').map((x) => x.t);
  const ressentiMin = ressentis.length ? Math.min(...ressentis) : null;
  return {
    ciel,
    cielModele,
    cielEmprunte: avecCiel.some((x) => x.cielEmprunte),
    tempMin: temps.length ? Math.min(...temps) : null,
    tempMax: temps.length ? Math.max(...temps) : null,
    ressentiMin,
    palier: palierFroid(ressentiMin, profil),
    pluieCumul: pluies.length ? pluies.reduce((a, b) => a + b, 0) : null,
    heuresPluie,
    averseVers: heuresPluie.length >= 1 && heuresPluie.length <= 2 && heuresPluie.length < heures.length ? heuresPluie[0] : null,
    heuresInconnues: heures.filter((x) => x.inconnue).map((x) => x.t),
    modele,
  };
}

// ---------------------------------------------------------------- réglages et validation

/** Fusion profonde : objets fusionnés, tableaux et valeurs simples remplacés. Ne modifie rien. */
export function appliquerReglages(defauts, reglages) {
  const copie = structuredClone(defauts);
  const fusion = (cible, source) => {
    for (const [k, v] of Object.entries(source)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype' || v === undefined) continue;
      const objet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
      if (objet(v) && objet(cible[k])) fusion(cible[k], v);
      else cible[k] = structuredClone(v);
    }
  };
  if (reglages && typeof reglages === 'object' && !Array.isArray(reglages)) fusion(copie, reglages);
  return copie;
}

/** Contrôle la configuration (profil et lacs) ; renvoie la liste des erreurs, vide si tout va bien. */
export function validerConfig(profil, lacs) {
  const e = [];
  const liste = Array.isArray(lacs) ? lacs : (lacs && lacs.lacs) || [];
  if (!profil || typeof profil !== 'object') return ['profil absent'];

  try { new Intl.DateTimeFormat('fr-FR', { timeZone: profil.fuseau }); } catch { e.push('fuseau invalide'); }

  const ailes = profil.ailes;
  if (!Array.isArray(ailes) || !ailes.length) e.push('aucune aile');
  else {
    for (const a of ailes) {
      if (!a.id) e.push('aile sans id');
      if (!estNombre(a.taille_m2) || a.taille_m2 <= 0) e.push(`aile ${a.id} : taille invalide`);
      if (!estNombre(a.vent_min_nd) || !estNombre(a.vent_max_nd) || a.vent_min_nd >= a.vent_max_nd) {
        e.push(`aile ${a.id} : plage de vent invalide`);
      }
    }
    if (new Set(ailes.map((a) => a.id)).size !== ailes.length) e.push('ids d\'ailes en double');
  }
  const positif = (v) => estNombre(v) && v > 0;
  const positifOuNul = (v) => estNombre(v) && v >= 0;
  if (!positifOuNul(profil.vent && profil.vent.ecart_rafales_rafaleux_nd)) e.push('vent.ecart_rafales_rafaleux_nd invalide');
  if (!positifOuNul(profil.direction && profil.direction.tolerance_deg)) e.push('direction.tolerance_deg invalide');
  const duree = profil.creneau && profil.creneau.duree_min_h;
  if (!Number.isInteger(duree) || duree < 1) e.push('creneau.duree_min_h invalide');
  const st = profil.statuts || {};
  for (const k of ['modeles_min_probable', 'chevauchement_min_h']) {
    if (!Number.isInteger(st[k]) || st[k] < 1) e.push(`statuts.${k} invalide`);
  }
  if (!positifOuNul(st.rafales_au_dessus_plage_nd)) e.push('statuts.rafales_au_dessus_plage_nd invalide');
  if (!estNombre(st.ressenti_min_c)) e.push('statuts.ressenti_min_c invalide');
  const af = profil.affichage || {};
  for (const k of ['proche_haut_aile_nd', 'ecart_confortable_nd', 'age_donnees_max_h', 'convergence_ecart_nd', 'ecart_isole_nd']) {
    if (!positif(af[k])) e.push(`affichage.${k} invalide`);
  }
  const td = profil.tendance || {};
  if (!positif(td.plafond_marge_nd)) e.push('tendance.plafond_marge_nd invalide');
  if (!positif(td.seuil_nd_par_jour)) e.push('tendance.seuil_nd_par_jour invalide');
  if (!Number.isInteger(td.jours_compares) || td.jours_compares < 1 || td.jours_compares > 3) {
    e.push('tendance.jours_compares invalide (1 à 3)');
  }
  if (!positifOuNul(st.balise_tolerance_go_nd)) e.push('statuts.balise_tolerance_go_nd invalide');
  if (!positif(profil.balise && profil.balise.rayon_max_km)) e.push('balise.rayon_max_km invalide');
  const or = profil.orage || {};
  if (!positif(or.cape_seuil_j_kg)) e.push('orage.cape_seuil_j_kg invalide');
  if (!Array.isArray(or.codes_meteo_orage)) e.push('orage.codes_meteo_orage invalide');
  if (!profil.pluie || !positif(profil.pluie.forte_mm_par_h)) e.push('pluie.forte_mm_par_h invalide');
  const me = profil.meteo || {};
  const pa = me.paliers_ressenti_c || {};
  for (const k of ['doux', 'frais', 'caille']) if (!estNombre(pa[k])) e.push(`meteo.paliers_ressenti_c.${k} invalide`);
  if (estNombre(pa.doux) && estNombre(pa.frais) && estNombre(pa.caille) && !(pa.caille < pa.frais && pa.frais < pa.doux)) {
    e.push('meteo.paliers_ressenti_c : seuils dans le désordre (caille < frais < doux)');
  }
  const pm = me.pluie_mm || {};
  if (!positif(pm.bruine)) e.push('meteo.pluie_mm.bruine invalide');
  if (!positif(pm.pluie)) e.push('meteo.pluie_mm.pluie invalide');
  if (positif(pm.bruine) && positif(pm.pluie) && pm.bruine >= pm.pluie) e.push('meteo.pluie_mm : bruine >= pluie');
  if (!estNombre(me.ressenti && me.ressenti.temp_max_c)) e.push('meteo.ressenti.temp_max_c invalide');
  if (!positifOuNul(me.ressenti && me.ressenti.vent_min_kmh)) e.push('meteo.ressenti.vent_min_kmh invalide');
  const pr = profil.previsions || {};
  if (!Number.isInteger(pr.portee_jours) || pr.portee_jours < 1) e.push('previsions.portee_jours invalide');
  if (!Array.isArray(pr.modeles) || !pr.modeles.length || pr.modeles.some((m) => typeof m !== 'string' || !m)
      || new Set(pr.modeles).size !== pr.modeles.length) {
    e.push('previsions.modeles invalide');
  } else if (!pr.modeles.includes(pr.modele_go)) e.push('previsions.modele_go absent de previsions.modeles');

  const cm = profil.commentaire || {};
  for (const k of ['pression_haute_hpa', 'pression_forte_hpa', 'pression_basse_hpa', 'pression_tres_basse_hpa',
    'tendance_24h_hpa', 'tendance_24h_marquee_hpa', 'tendance_3h_sensible_hpa', 'vent_faible_nd', 'perturbe_pluie_mm',
    'rotation_deg', 'rotation_vent_min_nd', 'desaccord_pression_hpa', 'desaccord_vent_nd', 'remontee_hpa']) {
    if (!positif(cm[k])) e.push(`commentaire.${k} invalide`);
  }
  for (const k of ['heure_pression_h', 'plage_vent_debut_h', 'plage_vent_fin_h', 'perturbe_modeles_min', 'tendance_3h_jusqu_a_jour', 'tendance_courte_h']) {
    if (!Number.isInteger(cm[k]) || cm[k] < 0) e.push(`commentaire.${k} invalide`);
  }
  if (Number.isInteger(cm.heure_pression_h) && (cm.heure_pression_h < 3 || cm.heure_pression_h > 23)) e.push('commentaire.heure_pression_h invalide (3 à 23)');
  if (Number.isInteger(cm.plage_vent_debut_h) && Number.isInteger(cm.plage_vent_fin_h)
      && (cm.plage_vent_fin_h <= cm.plage_vent_debut_h || cm.plage_vent_fin_h > 24)) e.push('commentaire.plage_vent invalide (début < fin <= 24)');
  if (Number.isInteger(cm.tendance_courte_h) && cm.tendance_courte_h < 1) e.push('commentaire.tendance_courte_h invalide');
  if (Number.isInteger(cm.tendance_courte_h) && Number.isInteger(cm.heure_pression_h) && cm.tendance_courte_h >= cm.heure_pression_h) e.push('commentaire.tendance_courte_h trop longue');
  if (!Array.isArray(cm.modeles_sans_pression) || cm.modeles_sans_pression.some((m) => typeof m !== 'string')) e.push('commentaire.modeles_sans_pression invalide');
  if (Number.isInteger(cm.perturbe_modeles_min) && cm.perturbe_modeles_min < 1) e.push('commentaire.perturbe_modeles_min invalide');
  if (!estNombre(cm.perturbe_majorite_pct) || cm.perturbe_majorite_pct < 0 || cm.perturbe_majorite_pct >= 100) {
    e.push('commentaire.perturbe_majorite_pct invalide (0 à 99)');
  }
  if (!(cm.pression_tres_basse_hpa < cm.pression_basse_hpa && cm.pression_basse_hpa <= cm.pression_haute_hpa
      && cm.pression_haute_hpa <= cm.pression_forte_hpa)) e.push('commentaire : seuils de pression dans le désordre');
  if (!(cm.tendance_24h_marquee_hpa > cm.tendance_24h_hpa)) e.push('commentaire : tendance marquée <= tendance');

  const nq = profil.note_qualite || {};
  const poids = nq.poids || {};
  for (const k of ['duree', 'vent_centre_plage', 'ecart_rafales', 'direction_stable', 'temps_sec', 'temps_route']) {
    if (!positif(poids[k])) e.push(`note_qualite.poids.${k} doit être positif`);
  }
  const ref = nq.references || {};
  for (const k of ['duree_pleine_h', 'ecart_rafales_nul_nd', 'ecart_direction_max_deg', 'pluie_seche_mm', 'route_max_min']) {
    if (!positif(ref[k])) e.push(`note_qualite.references.${k} doit être positif`);
  }

  const ids = new Set();
  for (const lac of liste) {
    const id = lac.id;
    if (!id) { e.push('lac sans id'); continue; }
    if (ids.has(id)) e.push(`lac ${id} : id en double`);
    ids.add(id);
    const c = lac.coordonnees || {};
    if (!estNombre(c.lat) || c.lat < -90 || c.lat > 90) e.push(`lac ${id} : latitude invalide`);
    if (!estNombre(c.lon) || c.lon < -180 || c.lon > 180) e.push(`lac ${id} : longitude invalide`);
    if (!Array.isArray(lac.secteurs) || !lac.secteurs.length) e.push(`lac ${id} : aucun secteur`);
    else {
      for (const s of lac.secteurs) {
        for (const k of ['debut', 'fin']) {
          if (!estNombre(s[k]) || s[k] < 0 || s[k] >= 360) e.push(`lac ${id} : secteur ${s.nom} ${k} hors [0, 360[`);
        }
        if (s.debut === s.fin) e.push(`lac ${id} : secteur ${s.nom} de largeur nulle`);
      }
    }
    if (!profil.temps_route_min || !positifOuNul(profil.temps_route_min[id])) e.push(`lac ${id} : temps de route absent du profil`);
  }
  return e;
}
