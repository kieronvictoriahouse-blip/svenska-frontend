const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

/* Quantités des produits côté site et fichiers publiés (fiche, boutique,
   pages pré-générées, flux Shopping) : une seule règle, le bloc
   <sd-quantites> de js/app.js, sur les colonnes calculées par la base
   (back, migration 20261207200000). Conditions du contre-audit Conversion
   du 7/12 : prix au kilo et unit_pricing depuis quantite_prix_unitaire
   seulement ; aucune lecture du texte « weight » ; lot de produits
   différents : contenu article par article, sans total ni prix au kilo. */

const racine = path.join(__dirname, '..');
const lire = (f) => fs.readFileSync(path.join(racine, f), 'utf8');
const { chargerQuantites } = require(path.join(racine, 'scripts', 'lib', 'quantites.js'));
const Q = chargerQuantites();
const { titleOf, unitPricingOf } = require(path.join(racine, 'scripts', 'generate-shopping-feed.js'));

// Produits fictifs, valeurs telles que l'API les rend (numeric en nombre ou en texte).
const simple = { id: 'aaaaaaaa-1', name_fr: 'Bonbons fictifs', weight: '16x21g', quantite_nette: 336, quantite_unite: 'g', quantite_origine: 'fiche', quantite_prix_unitaire: 336, prix_unitaire_motif: null };
const conserve = { id: 'bbbbbbbb-1', name_fr: 'Conserve fictive', weight: '125 g (79 g égoutté)', quantite_nette: '125', quantite_unite: 'g', quantite_origine: 'fiche', quantite_prix_unitaire: '79', prix_unitaire_motif: null };
const boisson = { id: 'cccccccc-1', name_fr: 'Boisson fictive', weight: '33 cl', quantite_nette: 330, quantite_unite: 'ml', quantite_origine: 'fiche', quantite_prix_unitaire: 330, prix_unitaire_motif: null };
const approx = { id: 'dddddddd-1', name_fr: 'Fromage fictif', weight: 'ca 1,1 kg', quantite_nette: null, quantite_unite: null, quantite_origine: null, quantite_prix_unitaire: null, prix_unitaire_motif: 'approximatif' };
// Box de Noël fictive : texte = poids brut, aucune quantité nette, lot de produits différents.
const julBox = { id: 'eeeeeeee-1', name_fr: 'Box de Noël fictive', weight: '1650 g', tags: ['box'], bundle_items: [{ product_id: 'x', qty: 1 }],
  quantite_nette: null, quantite_unite: null, quantite_origine: null, quantite_prix_unitaire: null, prix_unitaire_motif: 'lot_heterogene' };
// Lot dont la base a calculé un total depuis la composition : jamais affiché.
const boxTotal = { ...julBox, id: 'ffffffff-1', quantite_nette: 1633, quantite_unite: 'g', quantite_origine: 'composition' };

test('format : g, kg, cl, ml, l, décimales à la virgule', () => {
  const f = Q.sdQtyFmt;
  assert.equal(f(336, 'g'), '336 g');
  assert.equal(f(0.5, 'g'), '0,5 g');
  assert.equal(f(1650, 'g'), '1,65 kg');
  assert.equal(f(1000, 'g'), '1 kg');
  assert.equal(f(330, 'ml'), '33 cl');
  assert.equal(f(335, 'ml'), '335 ml');
  assert.equal(f(1000, 'ml'), '1 l');
  assert.equal(f(1500, 'ml'), '1,5 l');
  for (const [q, u] of [[0, 'g'], [null, 'g'], ['abc', 'g'], [100, 'kg'], [100, null]]) assert.equal(f(q, u), '', `${q} ${u}`);
});

test('produit simple : quantité nette et prix au kilo depuis les colonnes', () => {
  assert.deepEqual({ ...Q.sdNet(simple) }, { q: 336, u: 'g' });
  assert.equal(Q.sdNetLabel(simple), '336 g');
  assert.equal(Q.sdUnitPrice(6.72, simple), '20,00 €/kg');
  assert.equal(Q.sdNetLabel(conserve), '125 g');
  assert.equal(Q.sdUnitPrice(3.95, conserve), '50,00 €/kg', 'conserve : prix au kilo égoutté (quantite_prix_unitaire)');
  assert.equal(Q.sdNetLabel(boisson), '33 cl');
  assert.equal(Q.sdUnitPrice(1.65, boisson), '5,00 €/l');
});

test('prix au kilo seulement depuis quantite_prix_unitaire, jamais depuis la quantité nette', () => {
  const sansBase = { ...simple, quantite_prix_unitaire: null, prix_unitaire_motif: 'ambigu' };
  assert.equal(Q.sdNetLabel(sansBase), '336 g');
  assert.equal(Q.sdUnitPrice(6.72, sansBase), '');
  assert.equal(Q.sdUnitBase(sansBase), null);
  assert.equal(Q.sdUnitPrice(0, simple), '');
  assert.equal(Q.sdUnitPrice(null, simple), '');
});

test('aucune lecture du texte : sans colonnes, le texte saisi est affiché tel quel, sans calcul', () => {
  assert.equal(Q.sdNet(approx), null);
  assert.equal(Q.sdNetLabel(approx), 'ca 1,1 kg');
  assert.equal(Q.sdUnitPrice(9.9, approx), '');
  const ancien = { name_fr: 'Ancienne réponse', weight: '500 g' }; // colonnes absentes (cache)
  assert.equal(Q.sdNet(ancien), null);
  assert.equal(Q.sdUnitPrice(5, ancien), '');
  const bloc = lire('js/app.js').split('/* <sd-quantites> */')[1].split('/* </sd-quantites> */')[0];
  assert.doesNotMatch(bloc, /\.match\(|parseFloat|weight\)?\s*\.(toLowerCase|replace)/, 'le bloc ne découpe aucun texte');
});

test('lot de produits différents (Jul Box) : ni quantité totale, ni prix au kilo, jamais le poids brut', () => {
  for (const b of [julBox, boxTotal, { ...julBox, tags: [], bundleItems: [{ product_id: 'x', qty: 1 }], bundle_items: undefined }]) {
    assert.equal(Q.sdLot(b), true);
    assert.equal(Q.sdNet(b), null);
    assert.equal(Q.sdNetLabel(b), '', 'pas « 1650 g » : c’est le poids brut');
    assert.equal(Q.sdUnitPrice(39.9, b), '');
    assert.equal(unitPricingOf(b), null);
  }
});

test('contenu d’un lot : article inactif, article sans quantité, ml et g mêlés', () => {
  const items = [
    { product_id: 'p1', qty: 2, name_fr: 'Soda fictif', name_en: 'Fictional soda', is_active: true, quantite_nette: 330, quantite_unite: 'ml', weight: '33 cl' },
    { product_id: 'p2', qty: 1, name_fr: 'Chocolat fictif', is_active: true, quantite_nette: '200', quantite_unite: 'g', weight: '200 g' },
    { product_id: 'p3', qty: 1, name_fr: 'Biscuits vendus dans la box', is_active: false, quantite_nette: 0.5, quantite_unite: 'g' },
    { product_id: 'p4', qty: 3, name_fr: 'Serviettes fictives', is_active: true, quantite_nette: null, quantite_unite: null, weight: '20 st' },
  ];
  const l = Q.sdLotLignes(items).map(x => ({ ...x }));
  assert.deepEqual(l.map(x => `${x.qty} × ${x.nom}${x.quantite ? ' — ' + x.quantite : ''}`), [
    '2 × Soda fictif — 33 cl',
    '1 × Chocolat fictif — 200 g',
    '1 × Biscuits vendus dans la box — 0,5 g',
    '3 × Serviettes fictives',
  ]);
  assert.deepEqual(l.map(x => x.enLigne), [true, true, false, true], 'article inactif : sans lien');
  assert.ok(!l.some(x => /20 st/.test(x.quantite)), 'quantité inconnue : jamais le texte');
  // La fiche n'en fait pas de total : aucune somme dans _renderBox.
  const rendu = lire('js/sd-produit.js').split('function _renderBox')[1].split('\nfunction ')[0];
  assert.match(rendu, /sdLotLignes\(items\)/);
  assert.doesNotMatch(rendu, /reduce\(|sdUnitPrice|total/i);
});

test('anglais : point décimal', () => {
  const src = lire('js/app.js');
  const i = src.indexOf('/* <sd-quantites> */'), j = src.indexOf('/* </sd-quantites> */');
  const ctx = { LANG: 'en', fmtPrice: n => '€' + n.toFixed(2) };
  require('node:vm').runInNewContext(src.slice(i, j), ctx);
  assert.equal(ctx.sdQtyFmt(0.5, 'g'), '0.5 g');
  assert.equal(ctx.sdQtyFmt(1500, 'ml'), '1.5 l');
  assert.equal(ctx.sdLotLignes([{ qty: 1, name_fr: 'Soda', name_en: 'Fictional soda', quantite_nette: 330, quantite_unite: 'ml' }])[0].nom, 'Fictional soda');
});

test('flux Shopping : unit_pricing depuis quantite_prix_unitaire seulement ; lot sans poids dans le titre', () => {
  assert.deepEqual(unitPricingOf(simple), { measure: '336g', base: '1kg' });
  assert.deepEqual(unitPricingOf(conserve), { measure: '79g', base: '1kg' });
  assert.deepEqual(unitPricingOf(boisson), { measure: '330ml', base: '1l' });
  assert.equal(unitPricingOf(approx), null);
  assert.equal(unitPricingOf({ ...simple, quantite_prix_unitaire: null }), null);
  assert.match(titleOf({ ...simple, name_fr: 'Bonbons fictifs', weight: '100 g' }), /, 100 g$/, 'produit simple : le texte en libellé');
  const t = titleOf({ ...julBox, name_fr: 'Box de Noël fictive' });
  assert.doesNotMatch(t, /1650|kg|\d+\s*g\b/, t);
  const src = lire('scripts/generate-shopping-feed.js');
  assert.match(src, /<g:unit_pricing_measure>\$\{up\.measure\}/);
});

test('plus aucun lecteur de texte de poids dans le site ni les scripts', () => {
  for (const f of ['js/app.js', 'js/sd-produit.js', 'js/catalog-v3.js', 'js/sd-api-client.js', 'scripts/lib/produits.js', 'scripts/prerender-products.js', 'scripts/generate-shopping-feed.js']) {
    assert.doesNotMatch(lire(f), /sdNetQty|_netLabel|netQty\(/, f);
  }
  const pre = lire('scripts/prerender-products.js');
  assert.match(pre, /const q = sdNet\(p\);/);
  assert.match(pre, /const libQte = sdNetLabel\(p\);/);
  assert.doesNotMatch(pre, /escHtml\(String\(p\.weight\)\)/, 'la fiche statique n’affiche plus le texte brut');
  const api = lire('js/sd-api-client.js');
  for (const k of ['quantite_nette', 'quantite_unite', 'quantite_origine', 'quantite_prix_unitaire', 'prix_unitaire_motif']) {
    assert.match(api, new RegExp(`${k}:\\s+p\\.${k} \\?\\? null`), k);
  }
  assert.doesNotMatch(api, /poids_brut_g/, 'la logistique reste au back');
});
