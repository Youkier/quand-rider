// vue-reglages.js : réglages du visiteur (écarts enregistrés dans le navigateur) : mes ailes, lacs, avancés, sauvegarde.

import { h, remplacer } from './dom.js';
import { formatNombre } from './texte.js';
import { nomAile } from './resume.js';
import { iconeAile, roseChoix } from './composants.js';
import { POINTS_ROSE, PAS_ROSE_DEG } from './core.js';
import {
  ecartsDepuisSaisie, validerEcarts, construireProfil, exporterReglages, importerReglages, ecartsVides, indicesParDefaut,
} from './reglages.js';

function champ(id, libelle, attributs, aide) {
  const entree = h('input', { id, name: id, type: 'number', inputmode: 'decimal', ...attributs });
  return h('div', { class: 'champ' }, h('label', { for: id }, libelle), entree,
    aide ? h('p', { class: 'aide', id: `${id}-aide` }, aide) : null);
}

/** Lit le formulaire : { saisie, manques } (manques = libellés des champs obligatoires vides). */
function lireFormulaire(form, e, choix) {
  const manques = [];
  const nombre = (id, libelle) => {
    const v = form.elements[id].valueAsNumber;
    if (!Number.isFinite(v)) { manques.push(libelle); return NaN; }
    return v;
  };
  const ailes = {};
  for (const a of e.defauts.profil.ailes) {
    const n = nomAile(e.defauts.profil, a.id);
    ailes[a.id] = { min: nombre(`aile-${a.id}-min`, `aile ${n}, vent minimum`), max: nombre(`aile-${a.id}-max`, `aile ${n}, vent maximum`) };
  }
  const masques = [];
  for (const l of e.lacsBase) {
    if (!form.elements[`afficher-${l.id}`].checked) masques.push(l.id);
  }
  const secteurs = {};
  for (const l of e.lacsBase) {
    const coches = [...choix.get(l.id)].sort((a, b) => a - b);
    if (!coches.length) manques.push(`au moins un secteur favorable pour ${l.nom}`);
    secteurs[l.id] = coches;
  }
  return {
    saisie: {
      ailes, masques, secteurs,
      tolerance: nombre('tolerance', 'tolérance de direction'),
      duree: nombre('duree', 'durée minimale'),
    },
    manques,
  };
}

function remplir(form, e) {
  const { profil } = e; // valeurs en vigueur (défauts + écarts)
  for (const a of profil.ailes) {
    form.elements[`aile-${a.id}-min`].value = a.vent_min_nd;
    form.elements[`aile-${a.id}-max`].value = a.vent_max_nd;
  }
  form.elements.tolerance.value = profil.direction.tolerance_deg;
  form.elements.duree.value = profil.creneau.duree_min_h;
  const masques = new Set(e.ecarts.lacs_masques || []);
  for (const l of e.lacsBase) form.elements[`afficher-${l.id}`].checked = !masques.has(l.id);
}

const nomsPoints = (indices) => [...indices].sort((a, b) => a - b).map((i) => POINTS_ROSE[i]).join(', ');
const memesPoints = (a, b) => a.size === b.size && [...a].every((i) => b.has(i));

/**
 * Choix des secteurs favorables d'un lac : rose cliquable (repliée par défaut), liste de cases à cocher en repli,
 * retour aux secteurs par défaut. L'état est dans `choix` (un ensemble d'indices par lac), lu à l'enregistrement.
 */
function blocSecteurs(lac, lacBase, choix, ouvert = false) {
  const coches = choix.get(lac.id);
  const defaut = new Set(indicesParDefaut(lacBase));
  const zoneRose = h('div', { class: 'rose-choix' });
  const etat = h('p', { class: 'secteurs-etat', role: 'status', 'aria-live': 'polite' });
  const resumeTexte = h('span', { class: 'repli-sous' });
  const cases = POINTS_ROSE.map((nom, i) => {
    const entree = h('input', { id: `sect-${lac.id}-${i}`, type: 'checkbox', name: `sect-${lac.id}-${i}` });
    entree.addEventListener('change', () => { basculer(i, false, entree.checked); });
    return { entree, element: h('div', { class: 'case-a-cocher' }, entree,
      h('label', { for: `sect-${lac.id}-${i}` }, `${nom} (${PAS_ROSE_DEG * i}°)`)) };
  });

  const dessiner = (refocaliser = null) => {
    remplacer(zoneRose, roseChoix({ coches, surBascule: (i) => basculer(i, true), titre: `Secteurs favorables de ${lac.nom}` }));
    cases.forEach((c, i) => { c.entree.checked = coches.has(i); });
    const n = coches.size;
    const modifie = !memesPoints(coches, defaut);
    const phrase = n ? `${n} secteur${n > 1 ? 's' : ''} favorable${n > 1 ? 's' : ''} : ${nomsPoints(coches)}` : 'Aucun secteur favorable : cochez-en au moins un';
    remplacer(etat, phrase, modifie ? ' · différent des valeurs par défaut' : ' · valeurs par défaut');
    remplacer(resumeTexte, `${n} secteur${n > 1 ? 's' : ''}${modifie ? ', modifié' : ''}`);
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

  const retour = h('button', { type: 'button', class: 'bouton bouton--secondaire', id: `sect-defaut-${lac.id}` }, 'Revenir aux secteurs par défaut');
  retour.addEventListener('click', () => {
    coches.clear();
    for (const i of defaut) coches.add(i);
    dessiner();
  });
  dessiner();
  return h('details', { class: 'repli groupe-repli secteurs-lac', open: ouvert },
    h('summary', {}, h('span', {}, h('span', { class: 'repli-titre' }, lac.nom), resumeTexte)),
    h('div', { class: 'repli-corps' },
      h('p', { class: 'aide' }, "Touchez un secteur pour le cocher ou le décocher : le vent doit venir d'un secteur coché (la tolérance de direction s'y ajoute)."),
      zoneRose, etat,
      h('details', { class: 'repli' }, h('summary', {}, 'Choisir dans une liste'),
        h('div', { class: 'repli-corps secteurs-liste' }, cases.map((c) => c.element))),
      h('div', { class: 'actions' }, retour)));
}

export function vueReglages(e) {
  const d = e.defauts.profil;
  // Secteurs cochés par lac, au départ ceux en vigueur (valeurs par défaut + choix enregistrés).
  const choix = new Map(e.lacsBase.map((l) => {
    const effectif = e.lacs.find((x) => x.id === l.id) || l;
    return [l.id, new Set(indicesParDefaut(effectif))];
  }));
  const zoneMessage = h('div', { class: 'message', role: 'status', 'aria-live': 'polite' });
  const montrer = (titre, lignes = [], erreur = false) => {
    zoneMessage.replaceChildren();
    zoneMessage.className = `message${erreur ? ' message--erreur' : titre ? ' message--ok' : ''}`;
    if (titre) zoneMessage.append(h('p', {}, h('strong', {}, titre)));
    if (lignes.length) zoneMessage.append(h('ul', {}, lignes.map((l) => h('li', {}, l))));
  };
  if (e.message) {
    montrer(e.message.titre, e.message.lignes, e.message.erreur);
    e.message = null;
    // Le bouton Enregistrer est en bas : on ramène la confirmation à l'écran.
    requestAnimationFrame(() => zoneMessage.scrollIntoView({ block: 'center' }));
  }

  const form = h('form', { class: 'reglages', id: 'form-reglages', novalidate: true });

  const appliquer = (ecarts, titre) => {
    const test = validerEcarts(ecarts, d, e.lacsBase);
    const profil = construireProfil(d, e.lacsBase, test.ecarts);
    if (test.erreurs.length || profil.erreurs.length) {
      montrer('Réglages refusés', [...test.erreurs, ...profil.erreurs], true);
      return false;
    }
    const persiste = e.appliquerEcarts(test.ecarts);
    e.message = {
      titre, erreur: false,
      lignes: persiste ? [] : ['Le navigateur refuse d\'enregistrer : ces réglages ne tiendront que jusqu\'à la fermeture de la page.'],
    };
    e.rendreVue();
    return true;
  };

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const { saisie, manques } = lireFormulaire(form, e, choix);
    if (manques.length) { montrer('Valeurs manquantes', manques.map((m) => `À renseigner : ${m}`), true); return; }
    appliquer(ecartsDepuisSaisie(saisie, d, e.lacsBase), 'Réglages enregistrés. Les prévisions sont à jour.');
  });

  const carteAile = (a) => h('fieldset', { class: 'carte-aile' },
    h('legend', {}, iconeAile(), ` Aile ${nomAile(d, a.id)}`),
    h('div', { class: 'duo' },
      champ(`aile-${a.id}-min`, 'Vent min. (nd)', { min: 0, max: 60, step: 0.5, required: true }),
      champ(`aile-${a.id}-max`, 'Vent max. (nd)', { min: 0, max: 60, step: 0.5, required: true })));

  const lacs = e.lacsBase.map((l) => h('div', { class: 'case-a-cocher' },
    h('input', { id: `afficher-${l.id}`, name: `afficher-${l.id}`, type: 'checkbox' }),
    h('label', { for: `afficher-${l.id}` }, l.nom)));

  form.append(
    h('section', { class: 'groupe', 'aria-labelledby': 'titre-ailes' },
      h('h3', { id: 'titre-ailes' }, 'Mes ailes'),
      h('p', { class: 'aide' }, 'Plage de vent moyen où chaque aile convient, bornes incluses. Les rafales ne comptent jamais.'),
      h('div', { class: 'ailes' }, d.ailes.map(carteAile))),
    h('section', { class: 'groupe', 'aria-labelledby': 'titre-lacs' },
      h('h3', { id: 'titre-lacs' }, 'Lacs'),
      h('p', { class: 'aide' }, 'Un lac décoché disparaît du bilan et des recommandations.'),
      h('div', { class: 'lacs-cases' }, lacs)),
    h('section', { class: 'groupe', 'aria-labelledby': 'titre-secteurs' },
      h('h3', { id: 'titre-secteurs' }, 'Secteurs de vent favorables'),
      h('p', { class: 'aide' }, "Pour chaque lac, d'où le vent doit venir. Les alertes utilisent les secteurs par défaut."),
      e.lacsBase.map((l, i) => blocSecteurs(l, l, choix, !!e.exemple && i === 0 && new URLSearchParams(location.search).get('ouvrir') === 'secteurs'))),
    h('details', { class: 'repli groupe-repli' },
      h('summary', {}, h('span', {}, h('span', { class: 'repli-titre' }, 'Réglages avancés'), h('span', { class: 'repli-sous' }, "Tolérance de direction, durée minimale d'un créneau"))),
      h('div', { class: 'repli-corps' },
        champ('tolerance', 'Tolérance de direction (°)', { min: 0, max: 90, step: 0.5, required: true },
          `Élargit les secteurs favorables de chaque lac. Par défaut : ${formatNombre(d.direction.tolerance_deg, 1)}°.`),
        champ('duree', 'Durée minimale d\'un créneau (heures)', { min: 1, max: 6, step: 1, required: true },
          `Heures navigables consécutives. Par défaut : ${d.creneau.duree_min_h} h.`))));

  remplir(form, e);

  const choixFichier = h('input', { id: 'import', type: 'file', accept: 'application/json,.json', class: 'sr-fichier' });
  choixFichier.addEventListener('change', async () => {
    const fichier = choixFichier.files && choixFichier.files[0];
    choixFichier.value = '';
    if (!fichier) return;
    if (fichier.size > 20000) { montrer('Import refusé', ['Fichier trop volumineux.'], true); return; }
    let texte;
    try { texte = await fichier.text(); } catch { montrer('Import refusé', ['Fichier illisible.'], true); return; }
    const r = importerReglages(texte, d, e.lacsBase);
    if (r.erreurs.length) { montrer('Import refusé', r.erreurs, true); return; }
    appliquer(r.ecarts, 'Réglages importés et enregistrés.');
  });

  const exporter = () => {
    const blob = new Blob([exporterReglages(e.ecarts)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: 'quand-rider-reglages.json' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const boutonDefauts = h('button', { type: 'button', class: 'bouton bouton--secondaire', id: 'defauts' }, 'Valeurs par défaut');
  boutonDefauts.addEventListener('click', () => appliquer(ecartsVides(), 'Valeurs par défaut rétablies.'));

  const boutonExport = h('button', { type: 'button', class: 'bouton bouton--secondaire', id: 'exporter' }, 'Exporter les réglages (fichier JSON)');
  boutonExport.addEventListener('click', exporter);

  return h('section', { class: 'detail reglages-vue', 'aria-labelledby': 'titre-reglages' },
    e.a(e.hrefAccueil(), { class: 'retour' }, '← Retour'),
    h('h2', { id: 'titre-reglages', tabindex: '-1' }, 'Réglages'),
    h('p', { class: 'aide' }, 'Ces réglages restent sur ce téléphone. Les alertes sur téléphone utilisent les réglages par défaut, pas ceux de cette page.'),
    zoneMessage,
    form,
    h('details', { class: 'repli groupe-repli' },
      h('summary', {}, h('span', {}, h('span', { class: 'repli-titre' }, 'Sauvegarde'), h('span', { class: 'repli-sous' }, 'Exporter ou importer vos réglages (fichier)'))),
      h('div', { class: 'repli-corps' },
        h('p', { class: 'aide' }, 'Le fichier ne contient que vos écarts par rapport aux valeurs par défaut.'),
        h('div', { class: 'actions' }, boutonExport,
          h('label', { class: 'bouton bouton--secondaire bouton--fichier' }, 'Importer des réglages (fichier JSON)', choixFichier)))),
    h('div', { class: 'barre-actions' },
      h('button', { type: 'submit', form: 'form-reglages', class: 'bouton' }, 'Enregistrer'),
      boutonDefauts));
}
