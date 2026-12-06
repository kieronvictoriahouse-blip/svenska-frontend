# PR08 et PR10 — Module vitrine des offres

`js/sd-recommandations.js` expose `window.SDRecommandations`. Charger le module avant le point d’appel de la vitrine. Il n’effectue aucune requête au chargement.

- `charger({api, boutique, devis, quoteId, estCourant, signal})` utilise le corps canonique du devis affiché. `estCourant(quoteId)` doit comparer le panier, la révision, le mode et le devis courants. Le tableau est vide sur erreur, désactivation ou réponse dépassée.
- `afficher(conteneur, offres, {titre, formaterPrix, action, choisir, estCourant})` utilise les noms et la devise déjà affichés par la boutique. `choisir(offre)` doit reprendre la mutation normale du panier puis relancer le devis. Le navigateur ne réutilise pas le total du module dans le paiement. La fonction filtre les choix et les insère comme texte. Appeler avec un tableau vide au changement de panier ou de mode.
- `pilote({...options, phase, choixRecette, cartId, jeton, preuve, reservationId})` sert uniquement à une fixture de recette. Obtenir d’abord `etat: 'affecte'`, sans présentation de concession. Si le bras est `traitement`, appeler la phase `reserver` avec une clé UUID stable pour les nouvelles tentatives de la même action. Une réponse `reserve_en_recette` présente un total hypothétique de recette. Elle ne modifie aucun champ du checkout.

L’expérience reste désactivée lors du chargement. Aucune clé de signature ne doit être placée dans le navigateur. Un test ou une fixture autorisée fournit la preuve courte. L’activation commerciale et les textes restent soumis à la validation prévue.

Exécuter `node --test tests/front-pr08-pr10.test.cjs`. Les cas couvrent le devis courant, le rejet des réponses dépassées, la délégation à la mutation normale, la sortie DOM sous forme de texte et l’idempotence de la clé passée au pilote.
