# PR04 — Récapitulatif de paiement

Le parcours avec tentative créée par le serveur retourne l’identifiant de commande et le jeton de vue via le fragment de la page de retour Stripe. Le fragment est retiré avant le chargement du consentement. La page conserve les valeurs dans l’état de son entrée d’historique pour les rechargements et présente le jeton uniquement à l’API du récapitulatif via Authorization. La réponse est privée côté navigateur et n’est pas mise en cache par le serveur. Les anciens retours utilisent encore leur format historique.

Le bouton de retour au panier et les protections de révision de PR01 restent actifs. En recette automatisée, vérifier la disparition du fragment, le rechargement, les statuts différés et refusés et la préservation des modifications effectuées dans un autre onglet.

Le parcours de tentative côté vitrine nécessite `SD_SITE.conversionCheckoutAttempts === true`. La vitrine conserve des identifiants aléatoires dépourvus de coordonnées pour réutiliser l’essai sur la même révision, y compris au rechargement. Une réponse ambiguë conserve le panier et l’essai. Un refus terminal explicite autorise la création d’un autre essai au prochain clic. L’interrupteur est absent de la configuration standard.

Au rollback, arrêter les nouveaux parcours avec tentative et préserver le code de récapitulatif jusqu’à expiration des liens déjà émis. Conserver le secret de vue pendant la même durée.
