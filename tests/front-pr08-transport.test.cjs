const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createHash } = require('node:crypto');
const { createRequire } = require('node:module');
const { join } = require('node:path');
const { fixtureQuote, product, readJson, startFixtureServer } = require('./recette/fixture-server.cjs');
const { chromiumOptions, isolatedContext } = require('./recette/browser-context.cjs');

const { chromium, webkit } = createRequire(join(__dirname, 'recette', 'package.json'))('playwright');
const idAjout = 'e1010000-0000-4000-8000-000000000022';
const carrierUuid = 'e1010000-0000-4000-8000-000000004000';
const preuve = 'preuve-du-relais-de-recette';

function json(res, body) {
  res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
}

function devisFixture(panier, frais) {
  const quote = fixtureQuote(panier, 1220, frais);
  quote.quote_id = createHash('sha256').update(JSON.stringify(panier)).digest('hex');
  return quote;
}

async function setup(t, frais, actif = true) {
  const demandes = [];
  const panier = frais ? { ...product, frais: true } : product;
  const ajout = { ...product, id: idAjout, name_fr: 'Assortiment de recette' };
  const fixture = await startFixtureServer(new Map([
    ['GET /api/products', { products: [panier, ajout] }],
    ['GET /api/logspher/relay-points', {
      points: [{ id: 'relay-recette', name: 'Relais validé en recette', pays: 'FR', adresse: 'Rue du test', ville: 'Paris',
        cp: '75001', preuve_conversion: preuve, carrier_uuid: carrierUuid }],
    }],
    ['POST /api/panier/devis', async (req, res) => json(res, devisFixture(await readJson(req), frais))],
    ['POST /api/panier/recommandations', async (req, res) => {
      const { livraison, ...devis } = await readJson(req);
      demandes.push({ livraison, devis });
      const courant = devisFixture(devis, frais);
      const cible = devisFixture({ ...devis, items: [...devis.items, { id: idAjout, quantity: 1 }] }, frais);
      const offre = { id: 'test-transport', indicatif: true, ajouter: [{ id: idAjout, quantity: 1 }], retirer: [],
        devise: 'EUR', totalLivreMinor: cible.selected.totalMinor };
      return json(res, { quote_id: courant.quote_id, offers: devis.items.length === 1 && livraison ? [offre] : [] });
    }],
  ]));
  t.after(() => fixture.close());
  const browser = process.env.SC_RECETTE_BROWSER === 'webkit'
    ? await webkit.launch() : await chromium.launch(chromiumOptions());
  t.after(() => browser.close());
  const context = await isolatedContext(browser, fixture.origin, {
    viewport: { width: 820, height: 900 },
    siteConfig: { conversionOffers: true, conversionShippingOffers: actif },
  });
  const errors = [];
  context.on('page', page => page.on('pageerror', err => errors.push(err.message)));
  await context.addInitScript(({ id, origin }) => {
    if (window !== window.top || location.origin !== origin) return;
    localStorage.setItem('sd_cart', JSON.stringify({ [id]: 1 }));
  }, { id: panier.id, origin: fixture.origin });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(fixture.origin + '/panier.html');
  await page.locator('#sd-consent [data-c=denied]').click();
  await page.locator('#cart-page-root').getByText(panier.name_fr, { exact: true }).waitFor();
  return { page, errors, fixture, demandes };
}

test('PR08 vitrine relaie uniquement le point sélectionné et revérifie avant d’ajouter', async t => {
  const { page, demandes, errors, fixture } = await setup(t, false);
  assert.equal(demandes.length, 0);
  await page.locator('#relay-cp-input').fill('75001');
  await page.locator('#relay-cp-input').press('Enter');
  await page.getByText('Relais validé en recette', { exact: true }).click();
  const offres = page.locator('#sd-cart-offers');
  await offres.getByText(/Total estimé/).waitFor();
  assert.deepEqual(demandes[0].livraison, { preuveRelais: preuve, pointId: 'relay-recette', transporteur: carrierUuid });
  assert.doesNotMatch(await page.evaluate(() => sessionStorage.getItem('sd_checkout_state_v1')), /preuve_conversion/);
  await offres.getByRole('button', { name: 'Vérifier cette option' }).click();
  await page.locator('#cart-page-root').getByText('Assortiment de recette', { exact: true }).waitFor();
  assert.ok(demandes.length >= 2);
  assert.equal(fixture.apiRequests.includes('POST /api/checkout'), false);
  assert.deepEqual(errors, []);
});

test('PR08 vitrine frais attend la validation explicite de la destination et masque un résultat dépassé', async t => {
  const { page, demandes, errors, fixture } = await setup(t, true);
  await page.locator('#sd-offres-frais-cp').fill('75001');
  await page.locator('#sd-offres-frais-ville').fill('Paris');
  assert.equal(demandes.length, 0);
  await page.getByRole('button', { name: 'Vérifier les suggestions' }).click();
  const offres = page.locator('#sd-cart-offers');
  await offres.getByText(/Total estimé/).waitFor();
  assert.deepEqual(demandes[0].livraison, { codePostal: '75001', ville: 'Paris' });
  assert.equal(demandes[0].devis.delivery_mode, 'domicile_frais');
  await page.locator('#sd-offres-frais-ville').fill('Autre destination');
  assert.equal(await offres.isVisible(), false);
  assert.equal(demandes.length, 1);
  assert.equal(fixture.apiRequests.includes('POST /api/checkout'), false);
  assert.deepEqual(errors, []);
});

test('PR08 vitrine frais garde les champs masqués sans le drapeau transport', async t => {
  const { page, errors, demandes } = await setup(t, true, false);
  assert.equal(await page.locator('#sd-offres-frais-cp').count(), 0);
  assert.equal(demandes.length, 0);
  assert.deepEqual(errors, []);
});
