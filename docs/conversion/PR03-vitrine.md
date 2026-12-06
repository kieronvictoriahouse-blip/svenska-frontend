# PR03 · Devis et confirmation dans la vitrine

## Montants affichés

La fiche produit et sa barre mobile, le tiroir, le mini-panier du catalogue et le panier utilisent les lignes et options de `POST /api/panier/devis`. La fiche cote le produit et sa quantité vers le pays par défaut de la boutique. Le panier indique le total du mode et du pays choisis. Le libellé affiche le mode et le pays du devis. Les frais de base et le supplément frais sont des montants distincts. L’offre de port de base ne supprime pas le supplément frais.

`SDDevis` partage en mémoire les demandes identiques d’une page et garde une réponse pendant une minute. Une demande dépassée ne déclenche aucun nouveau rendu du devis plus récent. La demande contient les références, quantités, variantes, éventuels cadeaux et code promo, mode et pays. L’adresse, l’e-mail et le point relais restent dans le parcours de paiement. La vitrine continue d’afficher les prix du catalogue si un devis manque et signale que la livraison est à confirmer. Les boutons de paiement attendent un total valide. Le client peut relancer le calcul.

Les anciennes suggestions calculées par le tiroir et le panier sont retirées conformément à I02. Les promotions existantes, les choix de cadeau, la sélection d’un point relais et la navigation dans les packs restent accessibles. Les refus de stock et de promo reçus sur le devis passent par les mêmes mécanismes de correction et de message que le checkout.

## Confirmation du paiement

Les deux boutons Payer envoient le même `devis_accepte`, en unités monétaires mineures. Un retour `QUOTE_CHANGED` actualise les lignes et les montants à partir de la réponse du serveur, puis attend une deuxième action du client. Changer les données qui déterminent le devis invalide cette confirmation. `STRIPE_DEVIS_MISMATCH` garde le client sur le panier et affiche le message d’échec du démarrage du paiement. Les états de retour payé, en attente et refusé suivent les protections PR01.

## Contre-audit et recette

Examiner `js/app.js` pour la couche de devis et le tiroir, `js/catalog-v3.js` pour le mini-panier, `js/sd-produit.js` pour la fiche et `js/sd-panier.js` pour le contrat de paiement et les cas d’erreur. Les versions des ressources des gabarits et fiches générées ont été incrémentées. Aucun service supplémentaire n’est requis.

Exécuter `npm --prefix tests/recette test` après installation des dépendances de recette et du navigateur Playwright. `tests/front-pr03.test.cjs` vérifie la même estimation sur les quatre écrans, la révision du devis et sa confirmation séparée, la reprise après indisponibilité, le supplément frais au franco sur mobile et la correction du stock avant Stripe. Les fixtures HTTP isolées simulent les réponses serveur. Les paramètres réels Stripe et la parité fiscale de la sandbox restent à vérifier en recette séparée.

## Repli

Déployer ensemble la vitrine et l’API du devis lors d’une mise en service autorisée. En cas d’indisponibilité du devis, garder l’achat en attente du rétablissement de l’API et conserver les paniers. En cas d’écart Stripe, suspendre les nouvelles sessions concernées et vérifier les sessions déjà ouvertes. Le repli coordonné conserve PR01 et rétablit une confirmation serveur du devis avant Stripe. Il exclut les anciennes suggestions incohérentes et maintient le rapprochement des sessions valides.

## Suivi de lisibilité

Le tiroir et le mini-panier détaillent la remise du devis. Leur total est identifié comme une estimation quand le serveur le signale. La barre du mini-panier mobile affiche ce total livré, ou un tiret pendant le calcul. La fiche laisse son repère de franco masqué tant que le devis ne fournit pas de seuil applicable. La recette vérifie ces quatre affichages ainsi que l’absence de promesse de franco dans le HTML initial.
