const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createRequire } = require('node:module');
const { join } = require('node:path');
const { fixtureQuote, product, readJson, startFixtureServer } = require('./recette/fixture-server.cjs');
const { chromiumOptions, isolatedContext } = require('./recette/browser-context.cjs');

const { chromium, webkit } = createRequire(join(__dirname, 'recette', 'package.json'))('playwright');
const ORDER = 'e2010000-0000-4000-8000-000000000075';
const OTHER = 'e1010000-0000-4000-8000-000000000088';
const TOKEN = '1777777777.' + 'A'.repeat(43);

async function setup(t, overrides, siteConfig = { conversionReorder: true }) {
  const fixture = await startFixtureServer(overrides);
  t.after(() => fixture.close());
  const browser = process.env.SC_RECETTE_BROWSER === 'webkit'
    ? await webkit.launch() : await chromium.launch(chromiumOptions());
  t.after(() => browser.close());
  const context = await isolatedContext(browser, fixture.origin, {
    viewport: { width: 390, height: 844 }, siteConfig,
  });
  const errors = [];
  context.on('page', page => page.on('pageerror', err => errors.push(err.message)));
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  return { fixture, page, errors };
}

const orderRoute = 'GET /api/orders/' + ORDER + '/public';
const signed = '/success.html#order_id=' + ORDER + '&order_view=' + TOKEN;
const receipt = {
  id: ORDER, order_number: 'RECETTE-REACHAT', status: 'paid',
  delivery_mode: 'pickup', total: 999, subtotal: 999, customer_email: 'ancien@example.invalid',
  promo_code: 'ANCIEN', lines: [{ product_id: OTHER, name: 'Cadeau ancien', price: 0, qty: 1 }],
  reorder_lines: [{ product_id: product.id, quantity: 3, variant: null }],
};

function json(res, body, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
}

test('le réachat de reçu signé annonce la disponibilité partielle et fusionne sur confirmation', async t => {
  const requests = [];
  const { fixture, page, errors } = await setup(t, new Map([
    [orderRoute, (req, res) => {
      assert.equal(req.headers.authorization, 'Bearer ' + TOKEN);
      json(res, { order: receipt });
    }],
    ['GET /api/products', { products: [product, { ...product, id: OTHER, name_fr: 'Produit du panier courant' }] }],
    ['POST /api/panier/devis', async (req, res) => {
      const body = await readJson(req);
      requests.push(body);
      const index = body.items.findIndex(item => item.id === product.id && item.quantity > 1);
      if (index >= 0) json(res, { code: 'OUT_OF_STOCK', ajustements: [{ index, max: 1 }] }, 409);
      else json(res, fixtureQuote(body));
    }],
  ]));
  await page.goto(fixture.origin + signed);
  await page.locator('#sd-consent [data-c=denied]').click();
  const old = { [OTHER]: 1 };
  await page.evaluate(cart => localStorage.setItem('sd_cart', JSON.stringify(cart)), old);
  await page.getByRole('button', { name: 'Racheter ces articles' }).click();
  await page.locator('#sc-reorder-status').getByText(/Disponibilité partielle.*1 article.*29,30/).waitFor();
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('sd_cart'))), old);
  assert.deepEqual(requests[0], { items: [{ id: OTHER, quantity: 1 }, { id: product.id, quantity: 3 }], country: 'FR' });
  assert.deepEqual(requests[1], { items: [{ id: OTHER, quantity: 1 }, { id: product.id, quantity: 1 }], country: 'FR' });
  await page.getByRole('button', { name: 'Ajouter les articles et voir le devis' }).click();
  await page.waitForURL(/panier\.html/);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('sd_cart'))), { ...old, [product.id]: 1 });
  assert.equal(await page.locator('#checkout-email-input').inputValue(), '');
  assert.equal(fixture.apiRequests.includes('POST /api/checkout'), false);
  assert.deepEqual(errors, []);
});

test('la vitrine ne propose pas le réachat depuis un ancien reçu sans preuve d’accès', async t => {
  const { fixture, page, errors } = await setup(t, new Map([[orderRoute, { order: receipt }]]));
  await page.goto(fixture.origin + '/success.html?order_id=' + ORDER);
  await page.locator('#sc-title').getByText(/confirmée/).waitFor();
  assert.equal(await page.locator('#sc-reorder-review').count(), 0);
  assert.equal(fixture.apiRequests.includes('POST /api/panier/devis'), false);
  assert.deepEqual(errors, []);
});

test('aucun réachat depuis un reçu signé si la configuration est désactivée', async t => {
  const { fixture, page, errors } = await setup(t, new Map([[orderRoute, { order: receipt }]]), {});
  await page.goto(fixture.origin + signed);
  await page.locator('#sc-title').getByText(/confirmée/).waitFor();
  assert.equal(await page.locator('#sc-reorder-review').count(), 0);
  assert.deepEqual(errors, []);
});

test('une nouvelle révision du panier impose un recalcul avant la fusion', async t => {
  const { fixture, page, errors } = await setup(t, new Map([[orderRoute, { order: receipt }]]));
  await page.goto(fixture.origin + signed);
  await page.locator('#sd-consent [data-c=denied]').click();
  await page.getByRole('button', { name: 'Racheter ces articles' }).click();
  await page.locator('#sc-reorder-status').getByText(/3 article/).waitFor();
  const newer = { [OTHER]: 2 };
  await page.evaluate(cart => localStorage.setItem('sd_cart', JSON.stringify(cart)), newer);
  await page.getByRole('button', { name: 'Ajouter les articles et voir le devis' }).click();
  await page.locator('#sc-reorder-status').getByText(/Votre panier a changé/).waitFor();
  assert.match(page.url(), /success\.html/);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('sd_cart'))), newer);
  assert.deepEqual(errors, []);
});
