// vue-spots.js : écran « Mes spots » (liste cochable) et formulaire d'ajout / de modification d'un spot.
// Aucune règle de calcul ici : la liste effective vient de core.lacsEffectifs, les modifications de reglages.js,
// la recherche de lieux et de balises de openmeteo.js (injecté dans `e.api`, doublures fictives en mode exemple).

import { h, remplacer } from './dom.js';
import { POINTS_ROSE, PAS_ROSE_DEG, indicesSecteurs } from './core.js';
import { roseChoix } from './composants.js';
import { resumeSpot, lienCarte, formatKm, mesureBalise, formatNombre } from './texte.js';
import {
  definirActif, definirActifTous, enregistrerSpot, supprimerSpot, nouvelIdPerso, indicesParDefaut, NOM_SPOT_MAX, SPOTS_MAX,
  NOM_GROUPE_MAX, GROUPES_MAX, groupeCorrespondant, appliquerGroupe, enregistrerGroupe, renommerGroupe, supprimerGroupe,
} from './reglages.js';

const LIEN = { target: '_blank', rel: 'noopener noreferrer' };
const nomsPoints = (indices) => [...indices].sort((a, b) => a - b).map((i) => POINTS_ROSE[i]).join(', ');

/** Zone de message (même présentation que les réglages). */
function zoneMessage() {
  const zone = h('div', { class: 'message', role: 'status', 'aria-live': 'polite', tabindex: '-1' });
  const montrer = (titre, lignes = [], erreur = false) => {
    zone.replaceChildren();
    zone.className = `message${erreur ? ' message--erreur' : titre ? ' message--ok' : ''}`;
    if (titre) zone.append(h('p', {}, h('strong', {}, titre)));
    if (lignes.length) zone.append(h('ul', {}, lignes.map((l) => h('li', {}, l))));
  };
  return { zone, montrer };
}

function retour(e, texte = '← Mes spots') {
  return e.a(e.hrefSpots(), { class: 'retour' }, texte);
}

// ---------------------------------------------------------------- liste

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const MOTS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];

function liste(e) {
  const { zone, montrer } = zoneMessage();
  if (e.message) {
    montrer(e.message.titre, e.message.lignes, e.message.erreur);
    e.message = null;
  }
  const lienAccueil = e.a(e.hrefAccueil(), { class: 'bouton lien-accueil', id: 'voir-accueil', role: 'status', 'aria-live': 'polite' });
  const cases = new Map();
  const majCompteur = () => {
    const n = e.lacs.filter((l) => l.actif).length;
    remplacer(lienAccueil, n ? `Voir l'accueil (${pluriel(n, 'spot')} coché${n > 1 ? 's' : ''})` : 'Voir l\'accueil (aucun spot coché)');
  };
  const confirmation = h('p', { class: 'aide groupes-confirmation', role: 'status', 'aria-live': 'polite' });
  const rangee = h('div', { class: 'groupes-rangee', role: 'group', 'aria-label': 'Groupes de spots' });
  const gestion = h('div', { class: 'groupes-gestion' });
  const nouveau = h('div', { class: 'groupe-nouveau' });
  const synchroniser = () => { for (const l of e.lacs) { const c = cases.get(l.id); if (c) c.checked = l.actif; } };

  const appliquer = (r, apres) => {
    if (r.erreurs.length) { montrer('Modification refusée', r.erreurs, true); return false; }
    const persiste = e.appliquerEcarts(r.ecarts);
    if (!persiste) montrer('', ['Le navigateur refuse d\'enregistrer : ce choix ne tiendra que jusqu\'à la fermeture de la page.'], true);
    else montrer('');
    if (apres) apres();
    majCompteur();
    dessinerGroupes();
    return true;
  };

  // --- groupes
  function dessinerGroupes() {
    const courant = groupeCorrespondant(e.ecarts, e.lacsBase);
    const groupes = e.ecarts.groupes || [];
    remplacer(rangee, groupes.length ? groupes.map((g) => {
      const b = h('button', { type: 'button', class: 'bouton bouton--secondaire groupe-bouton', 'aria-pressed': g.id === courant ? 'true' : 'false' }, g.nom);
      b.addEventListener('click', () => {
        const ok = appliquer(appliquerGroupe(e.ecarts, e.lacsBase, g.id), synchroniser);
        if (ok) remplacer(confirmation, `Groupe ${g.nom} appliqué : ${pluriel(e.lacs.filter((l) => l.actif).length, 'spot')}`);
      });
      return b;
    }) : h('p', { class: 'aide' }, 'Aucun groupe : cochez des spots, puis enregistrez la sélection comme groupe.'));
    remplacer(gestion, groupes.map(ligneGroupe));
    gestion.parentElement && (gestion.parentElement.hidden = !groupes.length);
  }

  function ligneGroupe(g) {
    const ligne = h('div', { class: 'groupe-ligne' });
    const normal = () => {
      const ren = h('button', { type: 'button', class: 'bouton bouton--secondaire', 'aria-label': `Renommer le groupe ${g.nom}` }, 'Renommer');
      const maj = h('button', { type: 'button', class: 'bouton bouton--secondaire', 'aria-label': `Mettre à jour le groupe ${g.nom} avec la sélection actuelle` }, 'Mettre à jour');
      const sup = h('button', { type: 'button', class: 'bouton bouton--secondaire bouton--danger', 'aria-label': `Supprimer le groupe ${g.nom}` }, 'Supprimer');
      ren.addEventListener('click', renommer);
      maj.addEventListener('click', () => {
        if (appliquer(enregistrerGroupe(e.ecarts, e.lacsBase, { id: g.id }))) remplacer(confirmation, `Groupe ${g.nom} mis à jour avec la sélection actuelle.`);
      });
      sup.addEventListener('click', confirmer);
      remplacer(ligne, h('p', { class: 'groupe-nom' }, h('strong', {}, g.nom), ` · ${pluriel(g.spots.length, 'spot')}`),
        h('div', { class: 'actions' }, ren, maj, sup));
    };
    const renommer = () => {
      const champ = h('input', { type: 'text', maxlength: NOM_GROUPE_MAX, value: g.nom, 'aria-label': `Nouveau nom du groupe ${g.nom}`, class: 'champ-groupe' });
      const ok = h('button', { type: 'submit', class: 'bouton' }, 'Enregistrer le nom');
      const non = h('button', { type: 'button', class: 'bouton bouton--secondaire' }, 'Annuler');
      non.addEventListener('click', normal);
      const f = h('form', { class: 'groupe-form', novalidate: true }, champ, ok, non);
      f.addEventListener('submit', (ev) => {
        ev.preventDefault();
        if (appliquer(renommerGroupe(e.ecarts, e.lacsBase, g.id, champ.value))) remplacer(confirmation, `Groupe renommé : ${champ.value.trim()}.`);
      });
      remplacer(ligne, f);
      champ.focus();
    };
    const confirmer = () => {
      const oui = h('button', { type: 'button', class: 'bouton bouton--danger-plein' }, 'Oui, supprimer');
      const non = h('button', { type: 'button', class: 'bouton bouton--secondaire' }, 'Non, garder');
      oui.addEventListener('click', () => {
        if (appliquer(supprimerGroupe(e.ecarts, e.lacsBase, g.id))) remplacer(confirmation, `Groupe ${g.nom} supprimé (vos spots restent cochés comme avant).`);
      });
      non.addEventListener('click', normal);
      remplacer(ligne, h('p', { class: 'spot-confirme', role: 'alert' }, `Supprimer le groupe « ${g.nom} » ?`), h('div', { class: 'actions' }, oui, non));
      non.focus();
    };
    normal();
    return ligne;
  }

  const enregistrerSelection = () => {
    if ((e.ecarts.groupes || []).length >= GROUPES_MAX) { remplacer(confirmation, `Au plus ${GROUPES_MAX} groupes : supprimez-en un d'abord.`); return; }
    const champ = h('input', { id: 'nom-groupe', type: 'text', maxlength: NOM_GROUPE_MAX, autocomplete: 'off', class: 'champ-groupe' });
    const ok = h('button', { type: 'submit', class: 'bouton' }, 'Enregistrer le groupe');
    const non = h('button', { type: 'button', class: 'bouton bouton--secondaire' }, 'Annuler');
    non.addEventListener('click', () => { remplacer(nouveau); bGroupe.focus(); });
    const f = h('form', { class: 'groupe-form', novalidate: true },
      h('label', { for: 'nom-groupe', class: 'champ-libelle' }, 'Nom du groupe (la sélection actuelle y sera enregistrée)'), champ, ok, non);
    f.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const nom = champ.value.trim();
      if (appliquer(enregistrerGroupe(e.ecarts, e.lacsBase, { nom }))) { remplacer(nouveau); remplacer(confirmation, `Groupe ${nom} enregistré : ${pluriel(e.lacs.filter((l) => l.actif).length, 'spot')}.`); }
    });
    remplacer(nouveau, f);
    champ.focus();
  };
  const bGroupe = h('button', { type: 'button', class: 'bouton bouton--secondaire', id: 'enregistrer-groupe' }, 'Enregistrer la sélection comme groupe');
  bGroupe.addEventListener('click', enregistrerSelection);
  const repliGestion = h('details', { class: 'repli' }, h('summary', {}, 'Gérer les groupes'), h('div', { class: 'repli-corps' }, gestion));

  // --- spots
  const ligne = (lac) => {
    const entree = h('input', { id: `spot-${lac.id}`, type: 'checkbox', name: `spot-${lac.id}` });
    entree.checked = lac.actif;
    cases.set(lac.id, entree);
    entree.addEventListener('change', () => {
      if (!appliquer(definirActif(e.ecarts, e.lacsBase, lac.id, entree.checked))) entree.checked = !entree.checked;
    });
    const li = h('li', { class: 'spot' });
    const pied = h('div', { class: 'spot-pied' });
    const resume = h('p', { class: 'aide spot-resume' }, lac.perso ? h('span', { class: 'etiquette-spot' }, 'Mon spot') : null,
      resumeSpot(lac, e.profil.temps_route_min[lac.id]));
    const boutons = () => {
      remplacer(pied, resume);
      if (!lac.perso) return;
      const sup = h('button', { type: 'button', class: 'bouton bouton--secondaire bouton--danger', 'aria-label': `Supprimer ${lac.nom}` }, 'Supprimer');
      sup.addEventListener('click', () => {
        const oui = h('button', { type: 'button', class: 'bouton bouton--danger-plein' }, 'Oui, supprimer');
        const non = h('button', { type: 'button', class: 'bouton bouton--secondaire' }, 'Non, garder');
        oui.addEventListener('click', () => {
          appliquer(supprimerSpot(e.ecarts, e.lacsBase, lac.id), () => { cases.delete(lac.id); li.remove(); });
          document.getElementById('titre-spots').focus();
        });
        non.addEventListener('click', () => { boutons(); pied.querySelector('button').focus(); });
        remplacer(pied, h('p', { class: 'spot-confirme', role: 'alert' }, `Supprimer « ${lac.nom} » ? Le spot disparaît de ce téléphone.`), oui, non);
        non.focus();
      });
      pied.append(sup);
    };
    boutons();
    remplacer(li,
      h('div', { class: 'spot-tete' },
        h('div', { class: 'case-a-cocher' }, entree, h('label', { for: `spot-${lac.id}` }, lac.nom)),
        e.a(e.hrefSpots(lac.id), { class: 'bouton bouton--secondaire', 'aria-label': `Modifier ${lac.nom}` }, 'Modifier')),
      pied);
    return li;
  };

  const toutCocher = (valeur) => () => appliquer(definirActifTous(e.ecarts, e.lacsBase, valeur), synchroniser);
  const bCocher = h('button', { type: 'button', class: 'bouton bouton--secondaire', id: 'tout-cocher' }, 'Tout cocher');
  const bDecocher = h('button', { type: 'button', class: 'bouton bouton--secondaire', id: 'tout-decocher' }, 'Tout décocher');
  bCocher.addEventListener('click', toutCocher(true));
  bDecocher.addEventListener('click', toutCocher(false));

  const items = e.lacs.map(ligne);
  majCompteur();
  const plein = e.lacs.length >= SPOTS_MAX;
  const nb = e.defauts.lacs.length;
  const section = h('section', { class: 'detail spots-vue', 'aria-labelledby': 'titre-spots' },
    e.a(e.hrefAccueil(), { class: 'retour' }, '← Accueil'),
    h('h2', { id: 'titre-spots', tabindex: '-1' }, 'Mes spots'),
    h('p', { class: 'aide' }, 'Cochez les spots où vous naviguez : seuls ceux-là sont chargés et affichés.'),
    zone,
    h('section', { class: 'groupes', 'aria-labelledby': 'titre-groupes' },
      h('h3', { id: 'titre-groupes' }, 'Groupes'), rangee, confirmation,
      h('div', { class: 'actions' }, bGroupe), nouveau, repliGestion),
    h('div', { class: 'actions' },
      plein ? h('span', { class: 'aide' }, `Liste pleine (${SPOTS_MAX} spots) : supprimez un spot personnel pour en ajouter.`)
        : e.a(e.hrefSpots('nouveau'), { class: 'bouton', id: 'ajouter-spot' }, 'Ajouter un spot'),
      bCocher, bDecocher),
    h('ul', { class: 'liste-spots' }, items),
    h('p', { class: 'aide' }, `Les alertes (bientôt) porteront sur les ${MOTS[nb] || nb} spots du dépôt, pas sur cette liste. `
      + 'Sauvegarde de la liste : export et import dans les ', e.a(e.hrefReglages(), {}, 'réglages'), '.'),
    h('div', { class: 'barre-accueil' }, lienAccueil));
  dessinerGroupes();
  return section;
}

// ---------------------------------------------------------------- choix des secteurs

/** Rose cliquable + liste de cases en repli. `coches` (ensemble d'indices) est modifié sur place. */
function choixSecteurs(prefixe, titre, coches, defaut = null) {
  const zoneRose = h('div', { class: 'rose-choix' });
  const etat = h('p', { class: 'secteurs-etat', role: 'status', 'aria-live': 'polite' });
  const cases = POINTS_ROSE.map((nom, i) => {
    const entree = h('input', { id: `${prefixe}-${i}`, type: 'checkbox', name: `${prefixe}-${i}` });
    entree.addEventListener('change', () => basculer(i, false, entree.checked));
    return { entree, element: h('div', { class: 'case-a-cocher' }, entree, h('label', { for: `${prefixe}-${i}` }, `${nom} (${PAS_ROSE_DEG * i}°)`)) };
  });
  const dessiner = (refocaliser = null) => {
    remplacer(zoneRose, roseChoix({ coches, surBascule: (i) => basculer(i, true), titre }));
    cases.forEach((c, i) => { c.entree.checked = coches.has(i); });
    const n = coches.size;
    etat.classList.toggle('secteurs-etat--vide', !n);
    remplacer(etat, n ? `${n} direction${n > 1 ? 's' : ''} favorable${n > 1 ? 's' : ''} : ${nomsPoints(coches)}`
      : [h('span', { 'aria-hidden': 'true' }, '⚠ '), 'Aucune direction cochée : cochez-en au moins une.']);
    if (refocaliser !== null) {
      const g = zoneRose.querySelector(`[data-i="${refocaliser}"]`);
      if (g) g.focus();
    }
  };
  function basculer(i, depuisRose, valeur) {
    const voulu = valeur === undefined ? !coches.has(i) : valeur;
    if (voulu) coches.add(i); else coches.delete(i);
    dessiner(depuisRose ? i : null);
  }
  dessiner();
  let retourDefaut = null;
  if (defaut) {
    retourDefaut = h('button', { type: 'button', class: 'bouton bouton--secondaire', id: 'secteurs-defaut' }, 'Revenir aux directions par défaut');
    retourDefaut.addEventListener('click', () => { coches.clear(); for (const i of defaut) coches.add(i); dessiner(); });
  }
  return h('div', { class: 'choix-secteurs' },
    h('p', { class: 'aide' }, "Cochez les directions d'où le vent arrive bien sur votre mise à l'eau. "
      + "Évitez le vent qui part de la rive vers le large : en cas de chute, il vous éloigne du bord."),
    zoneRose, etat,
    h('details', { class: 'repli' }, h('summary', {}, 'Choisir dans une liste'),
      h('div', { class: 'repli-corps secteurs-liste' }, cases.map((c) => c.element))),
    retourDefaut ? h('div', { class: 'actions' }, retourDefaut) : null);
}

// ---------------------------------------------------------------- formulaire

const motLienCourt = /(maps\.app\.goo\.gl|goo\.gl\/maps)/i;
const typeEau = (t) => /lake|reservoir|water|basin|pond|bay|lagoon/i.test(String(t || ''));

function nombreSaisi(texte) {
  const t = String(texte).trim().replace(',', '.');
  return t === '' ? NaN : Number(t);
}

function formulaire(e, cible) {
  const nouveau = cible === 'nouveau';
  const lac = nouveau ? null : e.lacs.find((l) => l.id === cible);
  if (!nouveau && !lac) {
    return h('section', { class: 'detail' }, retour(e),
      h('p', { class: 'vide' }, 'Ce spot n\'existe pas dans la liste de ce téléphone.'));
  }
  const perso = nouveau || lac.perso;
  const etat = {
    coches: new Set(lac ? indicesSecteurs(lac.secteurs) : []),
    balise: lac && lac.balise ? { id: Number(lac.balise.id), nom: lac.balise.nom || `Balise ${lac.balise.id}`, distanceKm: lac.balise.distance_km, courante: true } : null,
    balises: null,
  };
  const api = e.api || {};
  const fictif = !!api.fictif;
  const { zone, montrer } = zoneMessage();
  const profilBalise = e.defauts.profil.balise;
  const rayon = profilBalise && typeof profilBalise.rayon_max_km === 'number' ? profilBalise.rayon_max_km : null;

  // --- point du spot (champs, carte)
  const nom = h('input', { id: 'spot-nom', name: 'spot-nom', type: 'text', maxlength: NOM_SPOT_MAX, autocomplete: 'off', required: true });
  const lat = h('input', { id: 'spot-lat', name: 'spot-lat', type: 'text', inputmode: 'decimal', autocomplete: 'off', required: true });
  const lon = h('input', { id: 'spot-lon', name: 'spot-lon', type: 'text', inputmode: 'decimal', autocomplete: 'off', required: true });
  const route = h('input', { id: 'spot-route', name: 'spot-route', type: 'number', inputmode: 'numeric', min: 0, max: 1440, step: 1 });
  if (lac) {
    nom.value = lac.nom;
    lat.value = lac.coordonnees.lat;
    lon.value = lac.coordonnees.lon;
    if (perso && typeof lac.temps_route_min === 'number') route.value = lac.temps_route_min;
  }
  const carte = h('p', { class: 'spot-carte' });
  const majCarte = () => {
    const url = lienCarte(nombreSaisi(lat.value), nombreSaisi(lon.value));
    remplacer(carte, url ? h('a', { href: url, ...LIEN }, 'Voir sur la carte (nouvel onglet)') : 'Carte : saisissez des coordonnées valides.');
  };
  lat.addEventListener('input', majCarte);
  lon.addEventListener('input', majCarte);
  majCarte();

  // --- balises proches
  const zoneBalise = h('div', { class: 'balises' });
  const etatBalise = h('p', { class: 'aide', role: 'status', 'aria-live': 'polite' });
  const dessinerBalises = () => {
    const options = [];
    const choisie = etat.balise ? String(etat.balise.id) : '';
    const radio = (valeur, libelle, detail, id) => {
      const entree = h('input', { id, type: 'radio', name: 'balise', value: valeur });
      entree.checked = valeur === choisie;
      entree.addEventListener('change', () => {
        if (valeur === '') etat.balise = null;
        else etat.balise = (etat.balises || []).find((b) => String(b.id) === valeur) || etat.balise;
      });
      return h('div', { class: 'case-a-cocher case-a-cocher--haute' }, entree,
        h('label', { for: id }, h('strong', {}, libelle), detail ? h('span', { class: 'balise-detail' }, detail) : null));
    };
    options.push(radio('', 'Aucune balise', 'Le statut Go reposera sur AROME seul.', 'balise-aucune'));
    const liste = etat.balises || (etat.balise ? [etat.balise] : []);
    for (const b of liste) {
      const infos = [typeof b.distanceKm === 'number' ? `à ${formatKm(b.distanceKm)}` : null,
        b.courante ? 'balise enregistrée' : (b.active ? 'en service' : 'HORS SERVICE'),
        b.courante ? null : mesureBalise(b.derniereMesure, e.maintenant, e.profil.fuseau)].filter(Boolean).join(' · ');
      options.push(radio(String(b.id), b.nom, [infos, b.description ? ` — ${b.description}` : ''].join(''), `balise-${b.id}`));
    }
    remplacer(zoneBalise, options);
  };
  let rechercheBalise = 0;
  const chercherBalises = async () => {
    const lt = nombreSaisi(lat.value);
    const ln = nombreSaisi(lon.value);
    if (!Number.isFinite(lt) || !Number.isFinite(ln)) { remplacer(etatBalise, 'Saisissez d\'abord des coordonnées valides.'); return; }
    if (typeof api.balisesProches !== 'function' || rayon === null) { remplacer(etatBalise, 'Recherche de balises indisponible.'); return; }
    const mon = ++rechercheBalise;
    remplacer(etatBalise, 'Recherche des balises proches…');
    try {
      const trouvees = await api.balisesProches(lt, ln, { cache: e.cache, rayonKm: rayon, maintenant: e.maintenant });
      if (mon !== rechercheBalise) return;
      etat.balises = [...trouvees].sort((a, b) => a.distanceKm - b.distanceKm);
      // Une balise déjà choisie qui n'est plus proche est abandonnée : jamais gardée en silence.
      if (etat.balise && !etat.balises.some((b) => String(b.id) === String(etat.balise.id))) etat.balise = null;
      else if (etat.balise) etat.balise = etat.balises.find((b) => String(b.id) === String(etat.balise.id));
      dessinerBalises();
      majResumeOptions();
      remplacer(etatBalise, etat.balises.length
        ? `${etat.balises.length} balise${etat.balises.length > 1 ? 's' : ''} à moins de ${formatNombre(rayon)} km. Une balise de crête ou éloignée peut ne pas représenter le plan d'eau : vérifiez avant de la choisir.`
        : `Aucune balise à moins de ${formatNombre(rayon)} km.`);
    } catch (err) {
      if (mon === rechercheBalise) remplacer(etatBalise, `Balises indisponibles pour le moment (${err.message}).`);
    }
  };
  const bBalises = h('button', { type: 'button', class: 'bouton bouton--secondaire', id: 'chercher-balises' }, 'Chercher les balises proches');
  bBalises.addEventListener('click', chercherBalises);
  const coordonneesChangees = () => {
    if (!perso || (!etat.balises && !etat.balise)) return;
    etat.balises = null;
    etat.balise = null;
    rechercheBalise++;
    dessinerBalises();
    remplacer(etatBalise, 'Coordonnées modifiées : relancez « Chercher les balises proches ».');
  };
  lat.addEventListener('change', coordonneesChangees);
  lon.addEventListener('change', coordonneesChangees);
  dessinerBalises();

  const appliquerPoint = (point, nomPropose) => {
    lat.value = Math.round(point.lat * 1e5) / 1e5;
    lon.value = Math.round(point.lon * 1e5) / 1e5;
    if (nomPropose && !nom.value.trim()) nom.value = nomPropose.slice(0, NOM_SPOT_MAX);
    majCarte();
    etat.balise = null;
    etat.balises = null;
    dessinerBalises();
    majResumeOptions();
    chercherBalises();
  };

  // --- recherche (formulaire à part : pas d'imbrication de formulaires)
  const champRecherche = h('input', { id: 'recherche', name: 'recherche', type: 'text', autocomplete: 'off', placeholder: 'Lac d\'Aydat, ou 45.6652, 2.9859' });
  const bChercher = h('button', { type: 'submit', class: 'bouton bouton--secondaire', id: 'chercher' }, 'Chercher');
  const etatRecherche = h('p', { class: 'aide', role: 'status', 'aria-live': 'polite' });
  const resultats = h('ul', { class: 'resultats' });
  const sommaireRecherche = h('summary', {}, nouveau ? 'Trouver le lieu' : 'Changer de lieu (facultatif)');
  const repliRecherche = h('details', { class: 'repli groupe-repli', open: nouveau, id: 'recherche-lieu' });
  /** Après le choix d'un lieu, le bloc de recherche se replie : « Lieu choisi : X · changer ». */
  const replierRecherche = (texte) => { remplacer(sommaireRecherche, `${texte} · changer`); repliRecherche.open = false; };
  const formRecherche = h('form', { class: 'recherche', id: 'form-recherche', novalidate: true });
  formRecherche.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    remplacer(resultats);
    const texte = champRecherche.value.trim();
    if (texte.length < 2) { remplacer(etatRecherche, 'Tapez au moins 2 caractères.'); return; }
    if (motLienCourt.test(texte)) {
      remplacer(etatRecherche, 'Ce lien court ne peut pas être lu. Ouvrez-le, puis collez le lien complet de la barre d\'adresse ou les coordonnées (clic long sur la carte).');
      return;
    }
    const point = typeof api.lireCoordonnees === 'function' ? api.lireCoordonnees(texte) : null;
    if (point) {
      remplacer(etatRecherche, `Coordonnées reconnues : ${formatNombre(point.lat, 5)}, ${formatNombre(point.lon, 5)}. Donnez un nom au spot ci-dessous.`);
      appliquerPoint(point, null);
      replierRecherche('Coordonnées reconnues');
      return;
    }
    if (typeof api.chercherLieu !== 'function') { remplacer(etatRecherche, 'Recherche de lieux indisponible : saisissez les coordonnées.'); return; }
    bChercher.disabled = true;
    remplacer(etatRecherche, 'Recherche en cours…');
    try {
      const trouves = await api.chercherLieu(texte, { cache: e.cache });
      const tries = [...trouves.filter((r) => typeEau(r.type)), ...trouves.filter((r) => !typeEau(r.type))];
      if (!tries.length) {
        remplacer(etatRecherche, 'Aucun résultat. Essayez le nom d\'une commune proche, ou saisissez les coordonnées.');
      } else {
        remplacer(etatRecherche, `${tries.length} résultat${tries.length > 1 ? 's' : ''} : choisissez le bon lieu.`);
        remplacer(resultats, tries.map((r, i) => {
          const b = h('button', { type: 'button', class: 'resultat', id: `resultat-${i}` },
            h('strong', {}, r.nom), h('span', { class: 'resultat-detail' }, [r.detail, typeEau(r.type) ? 'plan d\'eau' : r.type].filter(Boolean).join(' · ')));
          b.addEventListener('click', () => {
            nom.value = String(r.nom).slice(0, NOM_SPOT_MAX);
            appliquerPoint(r, r.nom);
            remplacer(etatRecherche, `Lieu choisi : ${r.nom}. Vérifiez le point et donnez-lui le bon nom ci-dessous.`);
            remplacer(resultats);
            replierRecherche(`Lieu choisi : ${r.nom}`);
            nom.focus();
          });
          return h('li', {}, b);
        }));
      }
    } catch (err) {
      remplacer(etatRecherche, `${err.message}. Vous pouvez saisir les coordonnées à la main.`);
    } finally { bChercher.disabled = false; }
  });
  formRecherche.append(
    h('label', { for: 'recherche', class: 'champ-libelle' }, 'Nom ou coordonnées'),
    h('div', { class: 'recherche-ligne' }, champRecherche, bChercher),
    h('p', { class: 'aide' }, "Nom d'un lieu, coordonnées ou lien de carte complet."),
    etatRecherche, resultats,
    h('p', { class: 'aide' }, 'Recherche de lieux : ', h('a', { href: 'https://www.openstreetmap.org/copyright', ...LIEN }, '© contributeurs OpenStreetMap (ODbL)'), '.'),
    fictif ? h('p', { class: 'bandeau bandeau--exemple' }, 'MODE EXEMPLE : résultats de recherche et balises FICTIFS (aucune requête réelle).') : null);

  // --- formulaire du spot
  const form = h('form', { class: 'reglages', id: 'form-spot', novalidate: true });
  const champ = (id, libelle, entree, aide) => h('div', { class: 'champ' }, h('label', { for: id }, libelle), entree,
    aide ? h('p', { class: 'aide' }, aide) : null);
  const secteurs = choixSecteurs('spot-sect', `Directions favorables de ${lac ? lac.nom : 'ce spot'}`, etat.coches,
    lac && !lac.perso ? indicesParDefaut(e.lacsBase.find((l) => l.id === lac.id) || lac) : null);

  if (perso) {
    form.append(
      h('section', { class: 'groupe', 'aria-labelledby': 'titre-point' },
        h('h3', { id: 'titre-point' }, 'Nom et point'),
        champ('spot-nom', 'Nom du spot', nom, `${NOM_SPOT_MAX} caractères au plus.`),
        h('div', { class: 'duo' }, champ('spot-lat', 'Latitude', lat), champ('spot-lon', 'Longitude', lon)),
        h('p', { class: 'aide' }, 'Le centre d\'un plan d\'eau n\'est pas forcément la mise à l\'eau : corrige le point si besoin.'),
        carte));
  } else {
    form.append(h('section', { class: 'groupe' }, h('h3', {}, lac.nom),
      h('p', { class: 'aide' }, 'Spot du dépôt : le nom et le point ne se modifient pas. Vous pouvez changer les directions favorables, ou le décocher dans la liste.'),
      h('p', { class: 'spot-carte' }, h('a', { href: lienCarte(lac.coordonnees.lat, lac.coordonnees.lon), ...LIEN }, 'Voir sur la carte (nouvel onglet)'))));
  }
  form.append(h('section', { class: 'groupe', 'aria-labelledby': 'titre-secteurs-spot' },
    h('h3', { id: 'titre-secteurs-spot' }, 'Directions de vent favorables'), secteurs));
  const resumeOptions = h('span', { class: 'repli-sous' });
  const options = h('details', { class: 'repli groupe-repli', id: 'options-spot' },
    h('summary', {}, h('span', {}, h('span', { class: 'repli-titre' }, 'Options (facultatif)'), resumeOptions)),
    h('div', { class: 'repli-corps' },
      h('section', { 'aria-labelledby': 'titre-balise' },
        h('h3', { id: 'titre-balise' }, 'Balise de vent'),
        h('p', { class: 'aide' }, 'Une balise mesure le vent réel : elle sert à confirmer un Go. Données : ',
          h('a', { href: 'https://openwindmap.org', ...LIEN }, '© contributeurs du réseau OpenWindMap'), '.'),
        h('div', { class: 'actions' }, bBalises), etatBalise, h('div', { role: 'radiogroup', 'aria-label': 'Balise du spot' }, zoneBalise)),
      h('section', { 'aria-labelledby': 'titre-route' },
        h('h3', { id: 'titre-route' }, 'Temps de route'),
        champ('spot-route', 'Minutes depuis chez vous', route,
          'Sert à départager deux spots de même qualité. Sans temps de route : « route inconnue ».'))));
  const majResumeOptions = () => {
    remplacer(resumeOptions, `${etat.balise ? `balise ${etat.balise.nom}` : 'aucune balise'} · ${route.value.trim() === '' ? 'route inconnue' : `${route.value} min`}`);
  };
  route.addEventListener('input', majResumeOptions);
  zoneBalise.addEventListener('change', majResumeOptions);
  majResumeOptions();
  if (perso) form.append(options);

  const refuser = (erreurs) => {
    montrer('Spot refusé', erreurs, true);
    if (erreurs.some((m) => /route|balise/.test(m))) options.open = true;
    zone.scrollIntoView({ block: 'center' });
    zone.focus({ preventScroll: true });
  };
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    let spot;
    if (perso) {
      const rt = route.value.trim() === '' ? null : Number(route.value);
      spot = {
        id: nouveau ? nouvelIdPerso(e.lacs.map((l) => l.id)) : lac.id,
        nom: nom.value, lat: nombreSaisi(lat.value), lon: nombreSaisi(lon.value),
        secteurs: [...etat.coches].sort((a, b) => a - b), balise: etat.balise ? Number(etat.balise.id) : null,
        actif: lac ? lac.actif : true,
      };
      if (!Number.isInteger(spot.balise)) spot.balise = null;
      if (spot.balise !== null) {
        if (etat.balise.nom) spot.balise_nom = String(etat.balise.nom).slice(0, NOM_SPOT_MAX);
        if (typeof etat.balise.distanceKm === 'number') spot.balise_km = Math.round(etat.balise.distanceKm * 10) / 10;
      }
      if (rt !== null) spot.temps_route_min = rt;
      if (rt !== null && !Number.isFinite(rt)) { refuser(['temps de route : un nombre de minutes']); return; }
    } else {
      spot = { id: lac.id, secteurs: [...etat.coches].sort((a, b) => a - b) };
    }
    const r = enregistrerSpot(e.ecarts, e.lacsBase, spot);
    if (r.erreurs.length) { refuser(r.erreurs); return; }
    const persiste = e.appliquerEcarts(r.ecarts);
    e.message = {
      titre: nouveau ? 'Spot ajouté et coché.' : 'Spot modifié.', erreur: false,
      lignes: persiste ? [] : ['Le navigateur refuse d\'enregistrer : ce spot ne tiendra que jusqu\'à la fermeture de la page.'],
    };
    e.aller(e.hrefSpots());
  });

  // Mode exemple seulement (captures) : `recherche=<texte>` lance la recherche, `choix=<n>` choisit le n-ième résultat.
  if (e.exemple) {
    const p = new URLSearchParams(location.search);
    const q = p.get('recherche');
    if (q) {
      champRecherche.value = q;
      setTimeout(() => formRecherche.requestSubmit(), 0);
      const c = p.get('choix');
      if (c !== null) setTimeout(() => { const b = document.getElementById(`resultat-${c}`); if (b) b.click(); }, 900);
    }
  }

  return h('section', { class: 'detail reglages-vue', 'aria-labelledby': 'titre-editeur' },
    retour(e),
    h('h2', { id: 'titre-editeur', tabindex: '-1' }, nouveau ? 'Ajouter un spot' : `Modifier ${lac.nom}`),
    perso ? remplacer(repliRecherche, sommaireRecherche, h('div', { class: 'repli-corps' }, formRecherche)) : null,
    zone, form,
    h('div', { class: 'barre-actions' },
      h('button', { type: 'submit', form: 'form-spot', class: 'bouton' }, 'Enregistrer'),
      e.a(e.hrefSpots(), { class: 'bouton bouton--secondaire' }, 'Annuler')));
}

/** `cible` : null (liste), « nouveau » ou l'identifiant d'un spot. */
export function vueSpots(e, cible) {
  return cible ? formulaire(e, cible) : liste(e);
}
