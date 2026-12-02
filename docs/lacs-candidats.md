# Lacs candidats (recherche du 2026-12-02)

> **Décision de Mathieu (2026-12-02) : aucun de ces lacs n'est ajouté (jugés pas intéressants).** Ce fichier reste comme trace de la recherche.

Recherche en ligne, lecture seule. Rien n'est ajouté à `lakes.json` ni au cadrage. Légende : **source dit** = trouvé dans la source citée ; **déduction** = mon raisonnement, non sourcé.

Limites de la recherche : les moteurs ont renvoyé peu de contenu sur ces lacs. Plusieurs PDF (arrêtés, dépliants) n'ont pas pu être lus (compressés). Let's Kite : les listes régionales sont paginées, seules certaines pages ont été lues ; aucun de ces lacs n'y a été vu, ce qui ne prouve pas leur absence. Aucun site de forum de pratiquants n'a donné de retour sur ces lacs.

## Tableau de synthèse

| Lac | Pratique wing / windsurf / kite constatée | Vents favorables (source) | Avis |
|---|---|---|---|
| Fades-Besserve (63) | Non (ski nautique, motonautisme, bateaux sans permis, paddle) | Aucune source | À tester (faible priorité) |
| Chambon (63) | Non (pédalo, canoë, paddle) | Aucune source | Peu adapté |
| Guéry (63) | Non : « canotage interdit » | Sans objet | Peu adapté (interdit) |
| Saint-Rémy-sur-Durolle (63) | Windsurf en location (un seul annuaire, 2024) ; pas de wing | Aucune source | Peu adapté en l'état |
| Villerest (42) | Pas de pratique voile trouvée ; base nautique orientée aviron/kayak | Aucune source | À tester, après lecture de l'arrêté |
| Vassivière (87/23) | Voile sportive et windsurf oui ; wing/kite non cités | Aucune source (vent « changeant ») | À tester |
| Saint-Étienne-Cantalès (15) | Oui : voile, windsurf, **Wing Foil** au menu du club | Aucune source | Intéressant |
| Sarrans (12/15) | Rien trouvé | Aucune source | Peu adapté en l'état (non documenté) |

Aucune balise OpenWindMap utilisable pour aucun de ces lacs (tout > 15 km, souvent un site de parapente en crête).

## Méthode des balises

`https://api.openwindmap.org/v1/live/all` lu le 2026-12-02 (450 Ko), distances à vol d'oiseau (haversine) depuis le point de référence indiqué. Âge = ancienneté de la dernière mesure.

---

## Lac des Fades-Besserve (63)

- **Pratique** : source dit : « Ski Motonautisme des Fades-Besserve » avec cale de mise à l'eau et mouillages ([auvergne-destination](https://auvergne-destination.com/en/fiches/ski-motonautisme-des-fades-besserve), titre de fiche seulement) ; base Auvergne Loisirs à Confolant : parc sportif sur le lac, location de bateaux sans permis, paddle, pédalos, canoës ([auvergnerhonealpes-tourisme](https://www.auvergnerhonealpes-tourisme.com/fiches/base-de-loisirs-nautiques-auvergne-loisirs-confolant/), via résumé de recherche). Windsurf, voile, kite, wing : **aucune mention trouvée**. OpenStreetMap : « Aqua Loisirs » (`sports_centre`, `swimming;sailing;canoe`) à 45.91219, 2.75671 ; pas confirmé par une autre source (Overpass, 2026-12-02).
- **Vents favorables** : aucune source. Déduction : lac de vallée encaissée (Sioule), à vérifier sur carte ; pas de donnée.
- **Retours** : source dit : le lac est une retenue ; des lâchers d'eau baissent le niveau, « appeler le prestataire » pour savoir si l'activité est possible (même fiche de tourisme). Un annuaire de pêche indique « navigation de nuit interdite » (carpcircle, page non relue : introuvable le jour même, à vérifier).
- **Règlement** : aucun arrêté trouvé pour la voile ou le foil. Barrage EDF (déduction, non vérifiée).
- **Mise à l'eau** : cales OSM (Overpass) : 45.91173, 2.75742 ; 45.91212, 2.75752 ; 45.90631, 2.75707 ; 45.92512, 2.77506 ; 45.92952, 2.76793. Barrage : 45.97295, 2.79867 (Nominatim). Le point près d'« Aqua Loisirs » (45.9117, 2.7574) est le plus plausible, mais non vérifié sur le terrain.
- **Balise** : `null`. Plus proches : « Puy-de-Dôme Nord » (id 2208) et « Puy-de-Dôme Sud » (id 2209), ~26 km depuis le barrage, au sommet du puy (non représentatives).
- **Avis : à tester (faible priorité).** Seule pratique documentée : motonautique. Rien sur le vent ni sur le foil ; marnage par lâchers. À n'ajouter qu'après un appel à Auvergne Loisirs.

## Lac Chambon (63)

- **Pratique** : source dit : lac de barrage aménagé pour la baignade et les sports nautiques ; Sancy Loisirs loue pédalos, paddles, canoës, kayaks ; location de « stand up paddle with foil » citée dans la fiche de contact ([sancy.com](https://www.sancy.com/equipement-loisirs/sancy-loisirs)), pas de planche à voile. Pas de club de voile trouvé.
- **Vents favorables** : aucune source.
- **Retours** : aucun trouvé. Déduction : petit plan d'eau de montagne, entouré de relief (taille et exposition non sourcées).
- **Règlement** : rien trouvé ; la préfecture ou la mairie de Chambon-sur-Lac/Murol est à interroger.
- **Mise à l'eau** : plage de Murol (Domaine du Lac Chambon, Allée de la Plage) 45.5712, 2.9298 (Nominatim). Pas de cale trouvée.
- **Balise** : `null`. Plus proche : « Pic d'Ysson » (id 2388), 18,7 km ; « Puy-de-Dôme Sud » 22 km.
- **Avis : peu adapté.** Aucune pratique de glisse constatée, usage orienté baignade, aucune donnée de vent.

## Lac de Guéry (63)

- **Pratique** : source dit : « Baignade, plongée et canotage interdits sur le lac » ([sancy.com](https://www.sancy.com/fr/fiche/patrimoine-naturel/lac-du-guery-mont-dore_TFO4637597/)). Site pêche et randonnée ; altitude 1 244–1 250 m selon les sources.
- **Vents favorables** : sans objet.
- **Règlement** : voir ci-dessus. Déduction : le foil entre très probablement dans l'interdiction de naviguer (texte de l'arrêté non lu).
- **Mise à l'eau** : lac 45.6153, 2.8221 (Nominatim) ; aucune mise à l'eau.
- **Balise** : `null` (Puy-de-Dôme Sud ~20 km).
- **Avis : peu adapté (interdit).**

## Lac de Saint-Rémy-sur-Durolle (63), plan d'eau des Prades

- **Pratique** : source dit : base nautique, canoë, pédalo, paddle, SUP en location ([auvergne-livradois-forez](https://www.auvergne-livradois-forez.com/en/im-here/moving-and-visiting/all-activities/base-nautique-de-saint-remy-sur-durolle-saint-remy-sur-durolle-en-4618999)), sans planche à voile ; un annuaire ([citizenkid](https://www.citizenkid.com/sortie/plan-eau-prades-clermont-fd-a1051726), 2024) cite « voile » et location de planches à voile. Contradiction entre les deux : à confirmer. Pas de wing/kite trouvé.
- **Vents favorables / retours** : aucun.
- **Règlement** : non trouvé. Baignade surveillée du 1er juillet à fin août (même fiche), Pavillon Bleu.
- **Mise à l'eau** : plan d'eau des Prades 45.8952, 3.6007 (Nominatim) ; pas de cale trouvée.
- **Balise** : `null`. « VERNET VICHYPARAPENTE » (id 2011) 25,6 km (déjà associée à Vichy).
- **Avis : peu adapté en l'état** : base de loisirs familiale, aucune pratique du vent documentée, taille non sourcée.

## Lac de Villerest (42)

- **Pratique** : aucune pratique voile/wing/kite trouvée. Source dit : Base nautique de la Loire à Cordelle (presqu'île de Mars, 45.912802, 4.057963) : aviron, canoë-kayak, paddle, pédalos, ouverte au public en juillet-août ([roannais-tourisme](https://www.roannais-tourisme.com/en/equipment/nautical-base-of-the-Loire/)). Windy possède un « spot » de prévision « Lac de villerest » ([windy.app](https://windy.app/forecast2/spot/424966/Lac++villerest)) : ce n'est pas une preuve de pratique.
- **Vents favorables** : aucune source. Windfinder : pas de statistiques exploitables (Roanne : « no statistic data »).
- **Règlement** : source dit : règlement particulier de police n° DT-14-763 du 28 août 2014 (navigation de plaisance et activités sportives sur la retenue) ; contenu **non lu**. Source dit (été 2026) : arrêté préfectoral interdisant temporairement les activités nautiques susceptibles d'entraîner une immersion (planche à voile, paddle, pédalo, jet-ski nommés ; kite et wing non nommés), pour pollution, jusqu'au 24 août ; référence DT-26-0555 puis DT-26-0576 ([vvanat.fr](https://vvanat.fr/blog/lac-de-villerest-sports-nautiques-et-baignades/), [commune de Commelle-Vernay](https://www.mairie-commelle-vernay.fr/img/documents/2026/08/82ba102434d2fd7800c09c4b3f39bf8c31087908.pdf), PDF illisible ici). Dates incohérentes dans la page vvanat : **état actuel (décembre 2026) inconnu**.
- **Retours** : aucun trouvé. Marnage : non documenté (retenue de barrage : déduction).
- **Mise à l'eau** : Cordelle 45.9128, 4.0580 (page tourisme) ; « Villerest Plage » (arrêt de bus) 45.9845, 4.0362 (Nominatim).
- **Balise** : `null`. « Modèle Club Haut Beaujolais » (id 1680) 24,5 km ; « Tour Matagrin » (id 371) 26 km.
- **Avis : à tester**, uniquement après lecture de l'arrêté DT-14-763 (kite/wing autorisés ?). Intérêt supposé : grand plan d'eau, mais rien ne le prouve.

## Lac de Vassivière (87/23)

- **Pratique** : source dit : voile sportive (régates hebdomadaires), club nautique à Port Crozat, École de voile à Auphelle (dériveur, catamaran, planche à voile), Cercle de voile de Broussas ([actunautique](https://www.actunautique.com/2025/07/cap-vers-le-lac-de-vassiviere-un-paradis-nautique-au-coeur-du-limousin.html), [bateaux.com](https://www.bateaux.com/article/38462/le-lac-de-vassiviere-cabotage-et-exploration-pour-marins-d-eau-pas-si-douce)). Espace dédié à la planche à voile sur les rives du Sournet, côté Broussas. Location d'e-foil et de vélo à foil à Auphelle. Wing et kite : **non mentionnés**.
- **Vents favorables** : aucune source. Source dit : « les courants et veines de vent sont particulièrement changeants et peuvent surprendre » ; le vent du plateau de Millevaches attire les régatiers.
- **Retours** : 1 000 ha, 45 km de rives. « Vassivière n'est pas un lac facile ». Niveau d'eau : non documenté.
- **Règlement** : source dit : « navigation autorisée sur l'ensemble du plan d'eau », libre et gratuite ; permis côtier pour les bateaux à moteur, vitesse limitée à 20 km/h hors zones de ski, zones de quiétude pour les oiseaux ; un règlement particulier de police existe (texte non lu). Interdiction ou autorisation du wing : inconnue.
- **Mise à l'eau** : Auphelle (office de tourisme) 45.8068, 1.8431 (Nominatim). Point de Broussas/Sournet non géocodé.
- **Balise** : `null`. Plus proche : « Base ULM Chansèves » (id 1785) ~80 km. Windfinder : « no statistical weather data ».
- **Avis : à tester.** Grand plan d'eau, vent de plateau, voile active ; mais très loin (distance non calculée ; déduction : environ 3 h de route) et aucun usage wing documenté.

## Lac de Saint-Étienne-Cantalès (15)

- **Pratique** : source dit : le Club Nautique du Pays d'Aurillac (presqu'île du Puech des Ouilhes, Lacapelle-Viescamp) propose dériveur, catamaran, windsurf, **Wing Foil** (au menu du site, sans détail), SUP, canoë ; moniteurs de mai à septembre ([cnpa-ecoledevoile.fr](https://www.cnpa-ecoledevoile.fr)). Kitesurf non mentionné. Location planches, catamarans, paddles ([iaurillac](https://www.iaurillac.com/en/selection/57839/offer/4672154/)).
- **Vents favorables** : aucune source ; le club ne donne aucune information de vent.
- **Retours** : aucun. Niveau d'eau : non documenté (retenue).
- **Règlement** : rien trouvé sur le foil. Mises à l'eau libres et gratuites à Puech des Ouilhes, Rénac, Espinet, Ribeyrès (source dit : fiches de tourisme auvergnerhonealpes-tourisme.com).
- **Mise à l'eau** : Puech des Ouilhes **44.9125460, 2.2467823** (Nominatim ; localité) ; centre du lac 44.9230, 2.2470.
- **Balise** : `null`. « Base ULM Chansèves » (id 1785) ~36 km ; « Vic sur Cère » (id 525) 33 km, mais sans mesure depuis 607 h.
- **Avis : intéressant.** Seul candidat avec un club affichant le wing foil ; à confirmer par un appel (clubnautiquepaysaurillac@orange.fr, indiqué sur [iaurillac](https://www.iaurillac.com/en/selection/57839/offer/4672154/)). Route : déduction, environ 2 h 30.

## Lac de Sarrans (12/15)

- **Pratique** : rien trouvé (aucun club, base ou spot) ; les résultats pointent vers le lac de Pont-de-Salars (autre lac). Aucun retour de kite, wing ou windsurf.
- **Vents favorables / retours / règlement** : aucune source. Déduction : retenue de la Truyère, vallée encaissée, EDF ; sans source.
- **Mise à l'eau** : barrage 44.8291, 2.7406 ; lac 44.8561, 2.7775 (Aveyron) et 44.8886, 2.9341 (Cantal), Nominatim. Aucune cale trouvée (Overpass indisponible ce jour pour cette requête).
- **Balise** : `null`. « Brezons » (id 1613, 45.0072, 2.8124) à 16–17 km du lac, 20 km du barrage ; mesure récente mais site non vérifié.
- **Avis : peu adapté en l'état** : rien de documenté ; ne mérite un essai que si un club local confirme une pratique.

---

## Points d'attention

- **Réglementation** : aucun texte de navigation n'a pu être lu (Villerest DT-14-763, Vassivière, Fades, Chambon). Interdiction temporaire de l'été 2026 à Villerest (immersion, pollution) : rappelle qu'un arrêté peut fermer un lac du jour au lendemain. Guéry : canotage interdit.
- **Marnage** : Fades (lâchers d'eau, source dit) ; les autres retenues (Villerest, Cantalès, Sarrans, Vassivière) : non documenté.
- **Lacs non adaptés à ajouter sans plus d'information** : Chambon, Guéry, Saint-Rémy, Sarrans.

## À vérifier avant tout ajout

1. Cantalès : appeler le CNPA (wing foil réel ? règles ? vent d'après le club).
2. Villerest : lire DT-14-763 (préfecture de la Loire) et l'état de l'arrêté de pollution.
3. Vassivière : règlement particulier (Syndicat mixte du lac) ; wing autorisé ?
4. Fades : appeler Auvergne Loisirs à Confolant (voile, wing, niveau d'eau).
5. Orientations de vent des six lacs : aucune source ; seuls un rodage ou un témoignage de club peuvent les fixer.
