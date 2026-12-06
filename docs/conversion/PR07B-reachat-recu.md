# PR07B · Réachat depuis le reçu signé

Le bouton se limite au reçu de commande payé et ouvert avec la preuve d’accès de PR04. La réponse autorisée fournit `order.reorder_lines` pour les articles payants éligibles. L’entrée historique par numéro de commande ne propose pas ce raccourci.

L’ouverture du réachat ne modifie aucun article. La vitrine transmet au devis courant le panier existant et les références, variantes et quantités de la sélection. Une disponibilité partielle issue des ajustements serveur réduit uniquement les ajouts proposés. Si le panier courant serait touché par les ajustements ou si le devis ne peut pas valider une variante, la fusion attend une correction ou le client peut consulter son panier. La confirmation explicite ajoute les articles validés et ouvre le checkout. Une modification dans un autre onglet force une nouvelle lecture avant fusion.

Le prix historique, le mode de livraison, le relais, les cadeaux, le code promo et l’e-mail du reçu ne sont pas repris. Les choix déjà présents dans le panier courant suivent le checkout normal. Aucune session Stripe n’est créée depuis le reçu.

`SD_SITE.conversionReorder === true` active la capacité. La configuration par défaut la laisse désactivée. Le repli consiste à ramener la valeur à `false`. Le reçu signé et le panier courant restent utilisables. Le réachat historique et la persistance d’une préférence de livraison exigent un contrat distinct.

Les tests isolés simulent un reçu signé et le devis, vérifient l’ajustement partiel sans mutation avant confirmation, la fusion, l’invalidation d’un devis après une modification du panier, l’absence d’envoi à Stripe, l’absence de reprise d’e-mail et l’absence de bouton depuis l’ancien lien ou sans activation. La recette intégrée doit vérifier le reçu du backend et les changements de stock en conditions réelles de sandbox.
