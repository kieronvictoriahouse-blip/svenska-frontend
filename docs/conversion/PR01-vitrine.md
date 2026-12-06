# PR01 — Correctifs immédiats de la vitrine

## Changements

- Confirmation. La page conserve le panier tant que le serveur ne confirme pas une commande rattachée. Le checkout mémorise uniquement dans l’onglet le retour associé à la réponse `order_id` et à la révision locale envoyée. Une commande ancienne, ouverte sans attestation, ou dont le panier a changé dans un autre onglet ne provoque aucun effacement. Après règlement du panier rattaché, les informations du formulaire et de reprise sont effacées seulement si elles correspondent toujours à la tentative.
- Relais. Validation de cinq chiffres pour la France et contrôle de format pour les autres pays. Déduplication de la recherche automatique et manuelle. Annulation et neutralisation des réponses obsolètes, avec délai de douze secondes et possibilité de réessayer après erreur.
- Mobile. Le bandeau cookies prend en compte la hauteur réelle du paiement fixe. Le bouton fixe est accessible au clavier lorsqu’il est affiché. Sur les fiches produit mobiles, le panneau d’arrivage reste derrière son onglet.
- Livraison et paiement. Un rafraîchissement du panier attend la fin d’un geste sur un bouton de livraison ou de paiement. La vitrine conserve ainsi le bouton que le client vient de presser, même lorsqu’une réponse réseau déclenche un redessin. Un geste annulé débloque le rafraîchissement. Le secours après un relâchement tactile sans clic est borné à 400 ms. Le devis reste vérifié avant l’ouverture de Stripe.
- Confidentialité. Le panier fonctionnel local est préservé. Le snapshot historique `/api/paniers/live` n’est plus envoyé. L’accord newsletter reste lié à l’adresse saisie dans l’écran courant. Le texte Klarna/Scalapay est retiré tant qu’il ne s’appuie pas sur une configuration vérifiée.
- Catalogue. La réponse catalogue est utilisable avant les appels CMS et white-label. Les trois lectures ont des délais bornés et le cache reste disponible si un enrichissement manque.

## Contrat et installation future

La réponse de checkout `{ url, order_id }` ajoute l’identifiant sans retirer `url`. Sans `order_id`, la vitrine déroule la confirmation sans effacer le panier. Le statut vient du récapitulatif serveur portant le même identifiant. Le rapprochement durable par tentative et la vérification terminale appartiennent à PR04. Les versions des scripts ont été modifiées dans les pages et ressources qui les chargent afin d’éviter la coexistence d’anciens effacements avec le retour sécurisé.

Le repli garde la nouvelle confirmation conservatrice. Les correctifs d’arrivage, de présentation ou de recherche peuvent être révisés séparément. Éviter de restaurer un asset de confirmation qui vide le panier avant le verdict.

## Reproduction en recette

Depuis le dossier `tests/recette`, exécuter `npm test`. La recette navigateur utilise les produits et commandes de fixture en boucle locale. Exécuter également la cible `SC_RECETTE_BROWSER=webkit` en CI. Les cas spécifiques figurent dans `tests/front-pr01.test.cjs`. Chrome sur l’hôte a validé six tests, dont paiement différé et refusé, ancien retour, paiement rattaché, changement d’adresse, relais et mobile. Les vrais paiements, prestataires et contacts restent hors de ce jeu de tests.

Le scénario du choix de livraison contraint la réponse HTTP de cadeau à arriver entre la pression et le relâchement WebKit sur « Click & Collect ». Il vérifie que le contrôle passe à `aria-pressed=true` et que le panier affiche le devis retrait à 12,20 €. Avant la correction, le bouton était remplacé en cours de geste et restait désélectionné. La simulation ne reproduit pas le matériel tactile physique.
