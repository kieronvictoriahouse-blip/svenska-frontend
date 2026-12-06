const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createRequire } = require('node:module');
const { join } = require('node:path');
const { product, startFixtureServer } = require('./recette/fixture-server.cjs');
const { chromiumOptions, isolatedContext } = require('./recette/browser-context.cjs');

const { chromium, webkit } = createRequire(join(__dirname, 'recette', 'package.json'))('playwright');
const id = 'e2010000-0000-4000-8000-000000000057';
const token = '1777777777.' + 'A'.repeat(43);
const audience = 'sd_a_' + '1'.repeat(32);
const publicite = 'sd_m_' + '2'.repeat(32);
const route = 'GET /api/orders/' + id + '/public';
const receipt = {
  id, order_number: 'RECETTE-ACHAT', status: 'paid', currency: 'EUR', total: 17.10, shipping: 4.90,
  lines: [{ product_id: product.id, name: 'libellé privé simulé', qty: 1, price: 12.20 }],
  reorder_lines: [{ product_id: product.id, quantity: 1, variant: null }],
  purchase_measurement: { audience, publicite },
};

const link = (origin, durable = false) => origin + '/success.html#order_id=' + id + '&order_view=' + (durable ? 'r.' : '') + token;

async function setup(t, config = { conversionReceiptMeasurement: true, conversionReorder: true }) {
  const calls = [];
  const fixture = await startFixtureServer(new Map([
    [route, (req, res) => {
      calls.push({ authorization: req.headers.authorization, purposes: req.headers['x-sd-purchase-purposes'] });
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ order: receipt }));
    }],
  ]));
  t.after(() => fixture.close());
  const browser = process.env.SC_RECETTE_BROWSER === 'webkit'
    ? await webkit.launch() : await chromium.launch(chromiumOptions());
  t.after(() => browser.close());
  const context = await isolatedContext(browser, fixture.origin, { siteConfig: config });
  const errors = [];
  context.on('page', page => page.on('pageerror', err => errors.push(err.message)));
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  return { fixture, context, page, errors, calls };
}

async function consent(context) {
  await context.addInitScript(() => {
    if (location.protocol !== 'http:') return;
    if (!localStorage.getItem('sd_consent_v2')) {
      localStorage.setItem('sd_consent_v2', JSON.stringify({
        audience: 'granted', publicite: 'denied', ts: Date.now(),
      }));
    }
  });
}

const events = page => page.evaluate(() => (window.dataLayer || []).filter(
  row => row[0] === 'event' && (row[1] === 'purchase' || row[1] === 'conversion'),
).map(row => row[2]));

test('PR06 : le reçu court consenti émet une seule mesure d’audience dans deux onglets et après rechargement', async t => {
  const { fixture, context, page, errors, calls } = await setup(t);
  await consent(context);
  const other = await context.newPage();
  await Promise.all([page.goto(link(fixture.origin)), other.goto(link(fixture.origin))]);
  await Promise.all([page, other].map(tab => tab.waitForFunction(() => window._scState === 'ok')));
  await page.waitForFunction(() => !!localStorage.getItem('sd_purchases_audience_v1'));
  const all = [...await events(page), ...await events(other)];
  assert.equal(all.length, 1);
  assert.equal(all[0].transaction_id, audience);
  assert.equal(all[0].currency, 'EUR');
  assert.equal(all[0].value.toFixed(2), '12.20');
  assert.equal(all[0].page_location, fixture.origin + '/success');
  assert.deepEqual(all[0].items, [{ item_id: product.id, quantity: 1 }]);
  assert.ok(calls.every(call => call.authorization === 'Bearer ' + token && call.purposes === 'audience'));
  await page.reload();
  await page.waitForFunction(() => window._scState === 'ok');
  assert.deepEqual(await events(page), []);
  assert.equal(await page.evaluate(() => localStorage.getItem('sd_purchases_publicite_v1')), null);
  assert.deepEqual(errors, []);
});

test('PR06 : le consentement donné après affichage du reçu ne déclenche aucun achat antérieur', async t => {
  const { fixture, page, errors, calls } = await setup(t);
  await page.goto(link(fixture.origin));
  await page.waitForFunction(() => window._scState === 'ok');
  await page.locator('#sd-consent [data-c=granted]').click();
  assert.ok(calls.every(call => call.purposes === undefined));
  assert.deepEqual(await events(page), []);
  assert.equal(await page.evaluate(() => localStorage.getItem('sd_purchases_audience_v1')), null);
  assert.deepEqual(errors, []);
});

test('PR07 : le lien durable détache le secret avant les requêtes et conserve le panier même lors d’un retour payé', async t => {
  const { fixture, context, page, errors, calls } = await setup(t);
  await consent(context);
  const cart = { [product.id]: 1 };
  await context.addInitScript(({ cart, id }) => {
    if (location.protocol !== 'http:') return;
    localStorage.setItem('sd_cart', JSON.stringify(cart));
    localStorage.setItem('sd_cart_revision', 'revision');
    sessionStorage.setItem('sd_checkout_return_v1', JSON.stringify({ orderId: id, revision: 'revision', cart: JSON.stringify(cart) }));
  }, { cart, id });
  await page.goto(link(fixture.origin, true));
  await page.getByRole('button', { name: 'Racheter ces articles' }).waitFor();
  assert.equal(page.url(), fixture.origin + '/success.html');
  assert.ok(calls.every(call => call.authorization === 'Bearer r.' + token && call.purposes === undefined));
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('sd_cart'))), cart);
  assert.deepEqual(await events(page), []);
  await page.reload();
  await page.getByRole('button', { name: 'Racheter ces articles' }).waitFor();
  assert.ok(fixture.apiRequests.every(request => !request.includes(token)));
  assert.deepEqual(errors, []);
});
