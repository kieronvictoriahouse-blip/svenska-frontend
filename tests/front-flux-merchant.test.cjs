const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

/* Merchant § 2 (7/12) : liens du pied de page écrits au build (pages
   « non indexées »). Le prix à l'unité du flux vient de la source commune
   en base (décision du titulaire du 7/12, migration 20261207200000). */

const racine = path.join(__dirname, '..');
const { liensPied, blocPied, injecterPied } = require(path.join(racine, 'scripts', 'lib', 'pied-statique.js'));

test('pied statique : les liens viennent de renderFooter (app.js), dans l\'ordre', () => {
  const liens = liensPied(fs.readFileSync(path.join(racine, 'js', 'app.js'), 'utf8'));
  const hrefs = liens.map(l => l.href);
  for (const h of ['/boutique', '/noel', '/recettes', '/olw', '/livraison', '/faq']) assert.ok(hrefs.includes(h), h);
  assert.equal(new Set(hrefs).size, hrefs.length, 'sans doublon');
  assert.ok(hrefs.indexOf('/boutique') < hrefs.indexOf('/recettes'));
  assert.equal(liens.find(l => l.href === '/noel').fr, 'Noël suédois');
});

test('pied statique : seul un footer-root vide est rempli, avec les classes du vrai pied', () => {
  const liens = [{ href: '/noel', fr: 'Noël suédois' }, { href: '/boutique?rayon=patisserie-basics', fr: 'Bake &amp; Fika' }];
  const html = '<body><div id="header-root"></div><main></main><div id="footer-root"></div></body>';
  const out = injecterPied(html, liens);
  assert.match(out, /<div id="footer-root"><footer><div class="footer-inner"><div class="footer-grid"><nav class="footer-col" aria-label="Plan du site"><ul>/);
  assert.match(out, /<a href="\/noel">Noël suédois<\/a>/);
  assert.match(out, /<a href="\/boutique\?rayon=patisserie-basics">Bake &amp; Fika<\/a>/);
  assert.equal(injecterPied(out, liens), out, 'idempotent');
  assert.equal(injecterPied('<div id="footer-root" class="x"></div>', liens), '<div id="footer-root" class="x"></div>');
  assert.equal(injecterPied(html, []), html);
  assert.equal(blocPied([]), '');
});

test('pied statique : un lien externe ou étrange n\'est jamais recopié', () => {
  const src = "_sdFLink('https://evil.example','a','b','c')+_sdFLink('/ok','a','OK','c')+_sdFLink('javascript:x','a','b','c')+_sdFLink('/ok','a','OK2','c')";
  assert.deepEqual(liensPied(src), [{ href: '/ok', fr: 'OK' }]);
});

test('le flux reste importable sans appel réseau', () => {
  const src = fs.readFileSync(path.join(racine, 'scripts', 'generate-shopping-feed.js'), 'utf8');
  assert.match(src, /if \(require\.main === module\) main\(\)/);
  // Prix à l'unité : depuis la colonne de la base seulement (tests/front-quantites.test.cjs).
  assert.match(src, /const b = sdUnitBase\(p\);/);
  assert.match(src, /res\.setEncoding\('utf8'\)/);
});

test('le footer-root reste invisible tant que le rendu ne l\'a pas remplacé', () => {
  const css = fs.readFileSync(path.join(racine, 'css', 'style.css'), 'utf8');
  assert.match(css, /#header-root, #footer-root \{ opacity:0; pointer-events:none;/);
  const build = fs.readFileSync(path.join(racine, 'scripts', 'build.js'), 'utf8');
  assert.ok(build.indexOf("etape('scripts/pied-statique.js')") < build.indexOf("etape('scripts/prerender-products.js')"),
    'avant les fiches produit, qui héritent de produit.html');
});
