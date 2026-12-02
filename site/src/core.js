// core.js : toutes les règles de calcul de Quand Rider (heures navigables, créneaux, note,
// probabilité d'ensemble, statuts, recommandation, anti-spam).
// Module pur : aucun import, aucun fetch, aucun accès au DOM, jamais Date.now()
// (l'instant courant est passé en paramètre `maintenant`, en millisecondes).
// Il tourne dans le navigateur et sous Node. Tous les seuils viennent du profil (profile.json
// et réglages du visiteur) ; seules des constantes de calendrier sont codées ici.
//
// Formes d'entrée (produites par openmeteo.js) :
//   Serie  = { lac, modele:"arome_hd"|"arpege"|"ecmwf_ens"|"gfs_ens", membre:null|entier, run:ms|null,
//              heures:[{ t:ms, vent:nd, rafales:nd, dir:deg, pluie:mm, cape:J/kg, code:wmo, ressenti:°C }] }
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

// ---------------------------------------------------------------- ensembles

/**
 * Probabilité d'un créneau navigable : part des membres valides (jour entièrement évaluable)
 * qui donnent un créneau, ECMWF et GFS à voix égale membre par membre. Si les membres valides
 * sont moins nombreux que membres_valides_min_pct du total, la probabilité est indisponible (pct null).
 */
export function probabilite(seriesMembres, jour, ctx) {
  const parModele = {};
  let valides = 0;
  let avecCreneau = 0;
  for (const m of seriesMembres) {
    const pm = parModele[m.modele] || (parModele[m.modele] = { avecCreneau: 0, valides: 0, total: 0, pct: null });
    pm.total++;
    const a = analyserJour(m, jour, ctx);
    if (!a.couvert) continue;
    pm.valides++;
    valides++;
    if (a.creneau) { pm.avecCreneau++; avecCreneau++; }
  }
  for (const pm of Object.values(parModele)) pm.pct = pm.valides ? (100 * pm.avecCreneau) / pm.valides : null;
  const total = seriesMembres.length;
  const assez = total > 0 && valides > 0 && (100 * valides) / total >= ctx.profil.statuts.membres_valides_min_pct;
  return { pct: assez ? (100 * avecCreneau) / valides : null, avecCreneau, valides, total, parModele };
}

// ---------------------------------------------------------------- statut d'un jour

const DETERMINISTES = ['arome_hd', 'arpege'];

// Verdict de la balise sur un créneau : ne compte que si sa mesure tombe dans le créneau.
function verdictBalise(creneau, balise, profil) {
  if (!balise || !estNombre(balise.vent) || !estNombre(balise.t)) return { compte: false };
  if (balise.t < creneau.debut || balise.t >= creneau.fin) return { compte: false };
  const h = creneau.heures.find((e) => balise.t >= e.t && balise.t < e.t + HEURE_MS);
  const dansPlage = aileConseillee(balise.vent, profil.ailes) !== null;
  const proche = h && Math.abs(balise.vent - h.vent) <= profil.statuts.balise_tolerance_go_nd;
  return { compte: true, ok: dansPlage && !!proche, vent: balise.vent, prevu: h ? h.vent : null };
}

/**
 * Statut d'un lac pour un jour. seriesLac : séries de ce lac. ctx = { profil, lac, soleil, balise, maintenant }.
 * Modèle selon l'échéance et la couverture (jour J et au plus deterministe_jusqu_a_j jours : AROME s'il
 * couvre toutes les heures de jour, sinon ARPEGE ; au-delà : ensembles ; sans modèle déterministe
 * couvrant, repli sur les ensembles).
 * Statuts : go, probable (créneau du modèle précis), possible (ensemble >= seuil), annule (l'échelon
 * précédent donnait un créneau, le modèle le plus précis n'en donne plus), aucun, indisponible.
 */
export function statutJour(seriesLac, jour, ctx) {
  const { profil, maintenant } = ctx;
  const d = ecartJours(jourLocal(maintenant, profil.fuseau), jour);
  const sortie = (statut, plus) => ({
    statut, modele: null, creneau: null, probabilite: null, raisons: [], ...plus,
  });
  if (d < 0) return sortie('aucun', { raisons: ['jour passé'] });

  const membres = seriesLac.filter((s) => s.modele === 'ecmwf_ens' || s.modele === 'gfs_ens');
  const proba = membres.length ? probabilite(membres, jour, ctx) : null;
  const seuil = profil.statuts.seuil_probabilite_possible_pct;
  const ensembleOk = !!proba && proba.pct !== null && proba.pct >= seuil;

  let precis = null;
  let analyse = null;
  if (d <= profil.previsions.deterministe_jusqu_a_j) {
    for (const modele of DETERMINISTES) {
      const serie = seriesLac.find((s) => s.modele === modele && s.membre === null);
      if (!serie) continue;
      const a = analyserJour(serie, jour, ctx);
      if (a.couvert) { precis = modele; analyse = a; break; }
    }
  }

  if (precis) {
    if (analyse.heuresRestantes === 0) {
      return sortie('aucun', { modele: precis, probabilite: proba, raisons: ["plus d'heure de jour à venir"] });
    }
    if (analyse.creneau) {
      const c = analyse.creneau;
      if (d === 0 && precis === 'arome_hd') {
        const v = verdictBalise(c, ctx.balise, profil);
        if (v.compte && !v.ok) {
          return sortie('probable', {
            modele: precis, creneau: c, probabilite: proba,
            raisons: [`la balise mesure ${v.vent} nd (prévu ${v.prevu} nd) : Go non confirmé`],
          });
        }
        return sortie('go', {
          modele: precis, creneau: c, probabilite: proba,
          raisons: [v.compte ? 'confirmé par AROME et par la balise' : 'confirmé par AROME'],
        });
      }
      return sortie('probable', { modele: precis, creneau: c, probabilite: proba });
    }
    // Pas de créneau avec le modèle le plus précis : Annulé si l'échelon précédent en annonçait un.
    let precedent = ensembleOk ? 'ensemble' : null;
    if (precis === 'arome_hd') {
      const arpege = seriesLac.find((s) => s.modele === 'arpege' && s.membre === null);
      if (arpege) {
        const a = analyserJour(arpege, jour, ctx);
        if (a.couvert && a.creneau) precedent = 'arpege';
      }
    }
    if (precedent) {
      return sortie('annule', {
        modele: precis, probabilite: proba,
        raisons: [`le créneau annoncé (${precedent === 'arpege' ? 'ARPEGE' : 'ensembles'}) a disparu`],
      });
    }
    return sortie('aucun', { modele: precis, probabilite: proba });
  }

  // Ensembles
  if (!proba || proba.pct === null) {
    return sortie('indisponible', { probabilite: proba, raisons: ['prévision indisponible'] });
  }
  return sortie(ensembleOk ? 'possible' : 'aucun', { modele: 'ensemble', probabilite: proba });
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
  for (let i = 0; i < profil.previsions.ensemble_portee_jours; i++) jours.push(ajouterJours(aujourdhui, i));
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

const RANG = { go: 3, probable: 2, possible: 1 };

/**
 * Recommandation : statut (Go > Probable > Possible), puis note du créneau, puis probabilité,
 * puis route la plus courte, puis jour le plus proche. Principal + au plus 2 replis,
 * chacun sur un autre couple (lac, jour).
 */
export function recommander(leBilan, profil) {
  const route = (id) => (profil.temps_route_min && estNombre(profil.temps_route_min[id])
    ? profil.temps_route_min[id] : Infinity);
  const candidates = leBilan.lacs.flatMap((l) => l.cases).filter((c) => RANG[c.statut]);
  candidates.sort((a, b) =>
    RANG[b.statut] - RANG[a.statut]
    || (b.creneau ? b.creneau.note : -1) - (a.creneau ? a.creneau.note : -1)
    || ((b.probabilite && b.probabilite.pct) || 0) - ((a.probabilite && a.probabilite.pct) || 0)
    || route(a.lac) - route(b.lac)
    || (a.jour < b.jour ? -1 : a.jour > b.jour ? 1 : 0));
  return { principal: candidates[0] || null, replis: candidates.slice(1, 3) };
}

// ---------------------------------------------------------------- anti-spam

const NOTIFIABLES = new Set(['go', 'probable', 'possible', 'annule']);

/**
 * Compare le bilan à l'état précédent ({ "lac|jour": statut }, un statut absent vaut « aucun »).
 * Notifie un changement vers go / probable / possible, ou vers annule si quelque chose avait été
 * annoncé. « indisponible » ne change rien (une panne n'efface pas l'état). Relancé avec le
 * nouvel état, il ne renvoie plus rien. Les jours passés disparaissent de l'état.
 */
export function changements(etatPrecedent, leBilan) {
  const avant = etatPrecedent || {};
  const nouvelEtat = {};
  const aNotifier = [];
  for (const l of leBilan.lacs) {
    for (const c of l.cases) {
      const cle = `${c.lac}|${c.jour}`;
      const prec = avant[cle] || 'aucun';
      const statut = c.statut === 'indisponible' ? prec : c.statut;
      if (statut !== 'aucun') nouvelEtat[cle] = statut;
      if (statut === prec) continue;
      const annonce = prec === 'go' || prec === 'probable' || prec === 'possible';
      if (NOTIFIABLES.has(statut) && (statut !== 'annule' || annonce)) {
        aNotifier.push({ cle, lac: c.lac, jour: c.jour, avant: prec, statut, case: c });
      }
    }
  }
  return { aNotifier, nouvelEtat };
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
  for (const k of ['seuil_probabilite_possible_pct', 'membres_valides_min_pct']) {
    if (!estNombre(st[k]) || st[k] < 0 || st[k] > 100) e.push(`statuts.${k} invalide`);
  }
  if (!positifOuNul(st.balise_tolerance_go_nd)) e.push('statuts.balise_tolerance_go_nd invalide');
  const or = profil.orage || {};
  if (!positif(or.cape_seuil_j_kg)) e.push('orage.cape_seuil_j_kg invalide');
  if (!Array.isArray(or.codes_meteo_orage)) e.push('orage.codes_meteo_orage invalide');
  if (!profil.pluie || !positif(profil.pluie.forte_mm_par_h)) e.push('pluie.forte_mm_par_h invalide');
  const pr = profil.previsions || {};
  if (!Number.isInteger(pr.ensemble_portee_jours) || pr.ensemble_portee_jours < 1) e.push('previsions.ensemble_portee_jours invalide');
  if (!Number.isInteger(pr.deterministe_jusqu_a_j) || pr.deterministe_jusqu_a_j < 0) e.push('previsions.deterministe_jusqu_a_j invalide');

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
