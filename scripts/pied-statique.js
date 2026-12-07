/**
 * Étape de build : liens du pied de page écrits dans chaque page HTML
 * (voir scripts/lib/pied-statique.js). Lancé avant prerender-products.js :
 * les fiches produit, générées à partir de produit.html, en héritent.
 * Aucun appel réseau.
 */
const fs = require('fs');
const { liensPied, injecterPied } = require('./lib/pied-statique');

const liens = liensPied(fs.readFileSync('js/app.js', 'utf8'));
if (!liens.length) {
  console.log('Pied de page statique : aucun lien trouvé dans js/app.js, pages inchangées');
  process.exit(0);
}
let n = 0;
for (const f of fs.readdirSync('.').filter(x => x.endsWith('.html'))) {
  const html = fs.readFileSync(f, 'utf8');
  const neuf = injecterPied(html, liens);
  if (neuf !== html) { fs.writeFileSync(f, neuf); n++; }
}
console.log(`✓ Pied de page statique : ${liens.length} liens écrits dans ${n} pages`);
