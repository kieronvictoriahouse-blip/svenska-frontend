# PR07A · Raccourci de commande depuis la fiche produit

Le bouton « Commander ce produit » transmet la variante et la quantité affichées au panier existant lorsque le devis produit est disponible. Un panier vide passe directement à l’étape de validation et de livraison. Un panier déjà rempli propose deux choix explicites. Le client peut ajouter la sélection au panier ou consulter son panier actuel. Le clic d’ouverture ne modifie aucun article. Si la quantité demandée dépasse le stock disponible après fusion, la quantité reste au choix du client et le panier est conservé.

Le raccourci utilise `addToCart` avec la vérification de quantité et sans ouvrir le tiroir. Le parcours ordinaire reste accessible depuis la fiche. Le panier recalcule le devis et applique les validations normales avant Stripe, dont le choix du relais si applicable. La vitrine ne mémorise aucun nouveau renseignement par ce raccourci.

## Activation et contrôles

Le code lit `SD_SITE.conversionDirectPurchase === true`. La configuration par défaut n’active pas le bouton. Pour le retirer après activation autorisée, remettre la valeur à `false`. Les articles déjà mis au panier et les sessions de paiement restent gérés par le checkout standard.

`tests/front-pr07.test.cjs` vérifie le parcours ordinaire, le raccourci pour une variante avec deux unités, la consultation du panier existant, la fusion choisie et sa limite de stock. Les fixtures vérifient que l’ouverture du panier n’appelle jamais l’API de paiement. La CI recette prévoit Chromium et WebKit.

Le réachat authentifié dépend d’une preuve d’accès à la commande. L’API historique `/api/customer/orders` est désactivée et `compte.html` sert au suivi invité. La préférence de relais et sa suppression, les réglages Stripe et Merchant ainsi que la mesure des saisies sur un réachat restent dans la suite de PR07.
