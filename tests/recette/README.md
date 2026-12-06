# PR00 · Recette vitrine

Depuis la racine du worktree avec Node.js 24 et npm :

```sh
npm ci --ignore-scripts --prefix tests/recette
cd tests/recette
npx --no-install playwright install chromium
npm test
```

Sous Linux, ajouter `--with-deps` si les bibliothèques système des navigateurs sont absentes. Pour WebKit, installer `webkit`, puis lancer `SC_RECETTE_BROWSER=webkit npm test` (PowerShell : `$env:SC_RECETTE_BROWSER='webkit'; npm test`). Un Chrome local peut servir à la vérification en fixant `SC_RECETTE_CHROMIUM_CHANNEL=chrome`. La CI teste Chromium et WebKit.

- `startFixtureServer` sert les fichiers du worktree sur un port aléatoire lié à `127.0.0.1` et un catalogue synthétique. Chaque route d'API est déclarée, les autres répondent 404. Pour un parcours supplémentaire, passer une `Map` dont les clés sont `MÉTHODE /api/chemin` et dont les valeurs sont un objet JSON ou une fonction `(req, res, url)`.
- `isolatedContext` fixe la configuration de la boutique avant les scripts. Playwright bloque les requêtes vers une autre origine, les workers de service et les WebSockets. Chromium désactive aussi la résolution DNS externe et son trafic d’arrière-plan. Les tests utilisent uniquement des identités et moyens fictifs.
- Le test de non-régression charge une fiche du catalogue fictif, ajoute le produit au panier et vérifie que le panier est conservé sur la page suivante. Un autre teste l’isolation HTTP. Les suites fonctionnelles PR01 et suivantes sont exécutées avec le même lanceur de tests.
- Le workflow `recette-conversion.yml` n'utilise ni identifiant de service ni hook de déploiement. Le workflow de rafraîchissement de production suit son propre circuit.

### Audit et suite de la recette

Vérifier le catalogue synthétique dans `fixture-server.cjs`, les limites réseau dans `browser-context.cjs`, puis reproduire `npm test`. Le parcours vérifié ici utilise des réponses HTTP fictives. Les tests Stripe, transport, mail et l’intégration réelle avec le backend attendent les accès distincts de recette.

Retour arrière PR00 : retirer le workflow et ses fichiers de test. L’installation de l’application et ses variables d’environnement de production n’utilisent pas ce dossier.
