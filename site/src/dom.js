// dom.js : construction d'éléments sans innerHTML. Tout texte passe par textContent / createTextNode.

/**
 * h('a', { class: 'lien', href: '…' }, 'texte', autreElement) -> élément.
 * Les attributs « on… » et « style » sont refusés (CSP : ni gestionnaire en ligne, ni style en ligne).
 */
export function h(balise, attributs = {}, ...enfants) {
  const el = document.createElement(balise);
  for (const [nom, valeur] of Object.entries(attributs || {})) {
    if (valeur === null || valeur === undefined || valeur === false) continue;
    if (/^on/i.test(nom) || nom.toLowerCase() === 'style') throw new Error(`attribut refusé : ${nom}`);
    if (nom === 'class') el.className = valeur;
    else el.setAttribute(nom, valeur === true ? '' : String(valeur));
  }
  ajouter(el, enfants);
  return el;
}

export function ajouter(el, enfants) {
  for (const e of enfants.flat(Infinity)) {
    if (e === null || e === undefined || e === false) continue;
    el.append(e instanceof Node ? e : document.createTextNode(String(e)));
  }
  return el;
}

/** Vide un élément puis y met les enfants. */
export function remplacer(el, ...enfants) {
  el.replaceChildren();
  return ajouter(el, enfants);
}

const NS_SVG = 'http://www.w3.org/2000/svg';

/** Comme h(), pour un élément SVG (createElementNS). Mêmes refus : ni « on… » ni « style ». */
export function s(balise, attributs = {}, ...enfants) {
  const el = document.createElementNS(NS_SVG, balise);
  for (const [nom, valeur] of Object.entries(attributs || {})) {
    if (valeur === null || valeur === undefined || valeur === false) continue;
    if (/^on/i.test(nom) || nom.toLowerCase() === 'style') throw new Error(`attribut refusé : ${nom}`);
    el.setAttribute(nom, valeur === true ? '' : String(valeur));
  }
  ajouter(el, enfants);
  return el;
}
