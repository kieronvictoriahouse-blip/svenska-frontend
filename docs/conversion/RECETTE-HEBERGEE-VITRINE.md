# Artefact isolé de la vitrine de recette

L'assemblage local fabrique une vitrine statique à partir du candidat Git. Il nécessite Node.js 20.19 ou plus récent et les deux origines réelles **de recette**, sur un domaine distinct de `swedishcravings.fr`. L'assemblage ne contacte aucun service et ne lit aucune variable de fournisseur.

```powershell
node scripts/assemble-recette.cjs --api-origin https://api.recette.example --site-origin https://vitrine.recette.example --conversion
```

Remplacer les deux origines d'exemple par celles approuvées pour la recette. Ni slash final, ni chemin. Deux ports distincts sur la boucle locale sont acceptés pour les tests. La commande imprime le chemin du répertoire temporaire généré. L'option `--out <nouveau-répertoire>` choisit un dossier vide à créer hors du dépôt, sous un parent existant. L'assemblage refuse d'écraser un dossier existant. Conserver le SHA Git et les deux origines non secrètes pour reproduire l'artefact.

L'option `--conversion` rend disponibles le suivi des tentatives, l'enregistrement et la reprise du panier, l'achat rapide et le réachat depuis un reçu. Ces parcours requièrent un backend de recette configuré pour répondre sur l'origine prévue. Les offres, la mesure du reçu et l'envoi de reprise réservé aux tests locaux restent désactivés dans les deux modes. La bannière de consentement reste testable. Les identifiants de mesure Google sont vides et le chargeur Meta est supprimé dans l'artefact.

Les scripts et styles du dépôt, les pages dynamiques, les logos et les icônes locales sont assemblés sans lancer le build de production. Les fiches pré-rendues, médias du catalogue, redirections Supabase, plan de site, flux Shopping, modèles d'e-mail et automatisations de dépôt sont absents. Utiliser uniquement des images fictives rendues depuis l'origine de la vitrine pour les tests visuels. Les polices distantes laissent place aux polices de repli du thème. La CSP n'autorise les connexions réseau automatiques qu'à la vitrine et à l'API dédiées et les images qu'en local, en `data:` ou `blob:`.

## Condition d'hébergement

- Utiliser un projet de recette privé, avec protection d'accès active sur toutes ses URL. Choisir le préréglage statique **Other** et pointer la racine sur l'artefact généré. Le `vercel.json` inclus spécifie des rewrites locaux, le blocage de l'indexation, le cache désactivé et les en-têtes CSP. La recette protégée doit renvoyer les mêmes en-têtes après authentification. [Configuration du build Vercel](https://vercel.com/docs/builds/configure-a-build)
- Retirer les balises injectées par la plateforme et laisser Web Analytics, Speed Insights, pixels et flux de produits inactifs dans le projet de recette. Vérifier la négociation CORS sur le backend dédié avec l'origine exacte de la vitrine. Si une protection d'API redirige les appels du navigateur vers la page d'authentification, résoudre cet accès dans la plateforme sans placer un secret de contournement dans l'artefact.
- Vérifier l'identité des deux projets et leurs dépendances avant le test. Le filtrage des noms de domaines live connus ne vérifie pas ce qui se trouve derrière une nouvelle adresse. Le backend de recette doit utiliser une base et un stockage séparés, un catalogue synthétique, Stripe en test, une boîte fictive et des clés de recette. Configurer `CONVERSION_CART_ALLOWED_ORIGIN` sur l'origine exacte de la vitrine. Les scripts ne permettent pas de prouver cette séparation à partir du nom des hôtes.
- La CSP filtre les chargements automatiques dans la vitrine. Une navigation volontaire vers Stripe utilise le mode choisi par le backend. Vérifier ce mode avant le parcours. La recette d'envois utilise uniquement des adresses fictives et un transport de test. L'activation de fournisseurs, l'ouverture de l'accès hébergé et les opérations engageantes suivent l'autorisation du propriétaire.

## Vérification reproductible

```powershell
npm --prefix tests/recette ci
npm --prefix tests/recette exec -- playwright install chromium webkit
node --test tests/front-recette-hebergee.test.cjs
$env:SC_RECETTE_BROWSER = 'webkit'
node --test tests/front-recette-hebergee.test.cjs
```

La suite lance deux serveurs sur boucle locale et un navigateur neuf. Elle vérifie la reproductibilité, le refus d'écrasement, l'absence de fichiers de production et le refus des origines live connues. Dans le navigateur, elle charge une fiche et demande un devis à l'API distincte. Elle vérifie aussi qu'une image et un appel API de production injectés sont bloqués par la CSP et qu'accepter le consentement ne charge aucune balise. Les contrôles d'hébergement, d'authentification et de configuration du fournisseur restent à consigner avec les preuves de la première recette hébergée.
