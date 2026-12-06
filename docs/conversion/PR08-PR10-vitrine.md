# PR08 et PR10 — Module vitrine des offres

`js/sd-recommandations.js` expose `window.SDRecommandations`. Charger le module avant le point d’appel de la vitrine. Il n’effectue aucune requête au chargement.

- `charger({api, boutique, devis, quoteId, estCourant, signal})` utilise le corps canonique du devis affiché. `estCourant(quoteId)` doit comparer le panier, la révision, le mode et le devis courants. Le tableau est vide sur erreur, désactivation ou réponse dépassée.
- `afficher(conteneur, offres, {titre, formaterPrix, action, choisir, estCourant})` utilise les noms et la devise déjà affichés par la boutique. `choisir(offre)` doit reprendre la mutation normale du panier puis relancer le devis. Le navigateur ne réutilise pas le total du module dans le paiement. La fonction filtre les choix et les insère comme texte. Appeler avec un tableau vide au changement de panier ou de mode.
- `pilote({...options, phase, choixRecette, cartId, jeton, preuve, reservationId})` sert uniquement à une fixture de recette. Obtenir d’abord `etat: 'affecte'`, sans présentation de concession. Si le bras est `traitement`, appeler la phase `reserver` avec une clé UUID stable pour les nouvelles tentatives de la même action. Le client voit le total proposé puis décide d’appliquer l’offre de recette. Le checkout transmet la réservation, la version, le devis de départ et les montants confirmés. Le serveur vérifie la portée et lie l’engagement à la tentative.

Le panier principal appelle le module quand un devis ferme correspondant est affiché et que `SD_SITE.conversionOffers` est actif. Une suggestion contextuelle déclenche une nouvelle cotation avant mutation et quitte l’écran si le panier ou le total change. La surface du pilote requiert un hôte de bouclage et une preuve courte fournie par `SD_SITE.conversionPilotFixture`. Un témoin conserve le checkout standard. Ces réglages sont désactivés dans la configuration standard.

L’expérience reste désactivée lors du chargement. Aucune clé de signature ne doit être placée dans le navigateur. Un test ou une fixture autorisée fournit la preuve courte. L’activation commerciale et les textes restent soumis à la validation prévue.

Exécuter `node --test tests/front-pr08-pr10.test.cjs`. Les cas couvrent le devis courant, le rejet des réponses dépassées, la délégation à la mutation normale, la sortie DOM sous forme de texte et l’idempotence de la clé passée au pilote.

## Suggestions expédiées

Le drapeau vitrine `conversionShippingOffers` ouvre la voie expédiée en recette en complément de `conversionOffers`. La sélection d’un point relais apporte une attestation fournie par la recherche serveur. Pour un panier de produits frais, une vérification facultative reçoit le code postal et la ville lors d’un clic explicite. Ces données restent en mémoire dans la vitrine. Les champs sont absents lorsque la voie de recette est désactivée.

Les propositions expédiées portent un total estimé pour le mode choisi. Une réponse ancienne ou une adresse modifiée masque l’offre. Avant de modifier le panier, refaire la vérification d’offre et la cotation du panier candidat. L’adresse finale reste collectée par Stripe. `tests/front-pr08-transport.test.cjs` vérifie les parcours relais et frais et la fermeture du drapeau.
