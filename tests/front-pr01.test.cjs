
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createRequire } = require('node:module');
const { join } = require('node:path');
const { product, startFixtureServer } = require('./recette/fixture-server.cjs');
const { chromiumOptions, isolatedContext } = require('./recette/browser-context.cjs');

const { chromium, webkit } = createRequire(join(__dirname, 'recette', 'package.json'))('playwright');

const ORDER_ID = 'e2010000-0000-4000-8000-000000000001';
const RECEIPT_ROUTE = '/api/orders/' + ORDER_ID + '/public';
const RELAY_ROUTE = '/api/logspher/relay-points';

async function openRecette(t, overrides) {
  const fixture = await startFixtureServer(overrides);
  t.after(() => fixture.close());
  const browser = process.env.SC_RECETTE_BROWSER === 'webkit'
    ? await webkit.launch() : await chromium.launch(chromiumOptions());
  t.after(() => browser.close());
  const context = await isolatedContext(browser, fixture.origin, { viewport: { width: 390, height: 844 } });
  const errors = [];
  context.on('page', page => page.on('pageerror', err => errors.push(err.message)));
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  return { fixture, context, page, errors };
}

async function startCart(page, origin, decideConsent = true) {
  await page.goto(origin + '/produit/' + product.slug);
  await page.getByRole('heading', { name: product.name_fr, exact: true }).waitFor();
  if (decideConsent) await page.locator('#sd-consent [data-c=denied]').click();
  await page.locator('#btn-add-pdp').click();
  await page.goto(origin + '/panier.html');
  await page.locator('#cart-page-root').getByText(product.name_fr, { exact: true }).first().waitFor();
}

function receipt(status) {
  return { order: {
    id: ORDER_ID, order_number: 'RECETTE-01', status, delivery_mode: 'pickup', lines: [],
    subtotal: product.price, total: product.price,
  } };
}

function json(res, body) {
  res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
}

async function bodyOf(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return JSON.parse(raw);
}

async function orderAsPickup(page, address) {
  await page.getByRole('button', { name: /Click & Collect/i }).click();
  await page.locator('#checkout-email-input').fill(address);
  await page.locator('#cart-page-root .btn-pay').click();
  await page.waitForURL(/success\.html/);
}

const countInCart = (page) => page.evaluate(
  id => JSON.parse(localStorage.getItem('sd_cart') || '{}')[id], product.id,
);

test('un paiement différé ou refusé ne vide pas le panier et un retour ancien préserve une nouvelle révision', async t => {
  let status = 'pending';
  const { fixture, page, context, errors } = await openRecette(t, new Map([
    ['POST /api/checkout', (req, res) => json(res, {
      url: 'http://' + req.headers.host + '/success.html?order_id=' + ORDER_ID,
      order_id: ORDER_ID,
    })],
    ['GET ' + RECEIPT_ROUTE, (_req, res) => json(res, receipt(status))],
  ]));
  await startCart(page, fixture.origin);
  await orderAsPickup(page, 'client-recette@example.invalid');
  await page.waitForFunction(() => window._scState === 'pending');
  assert.equal(await countInCart(page), 1);
  assert.match(await page.locator('#sc-track').getAttribute('href'), /panier/);

  status = 'cancelled';
  await page.reload();
  await page.waitForFunction(() => window._scState === 'failed');
  assert.equal(await countInCart(page), 1);

  const other = await context.newPage();
  await other.goto(fixture.origin + '/produit/' + product.slug);
  await other.getByRole('heading', { name: product.name_fr, exact: true }).waitFor();
  await other.locator('#btn-add-pdp').click();
  assert.equal(await countInCart(other), 2);

  status = 'paid';
  await page.reload();
  await page.waitForFunction(() => window._scState === 'ok');
  assert.equal(await countInCart(page), 2);
  assert.deepEqual(errors, []);
});

test('la confirmation rattachée vide seulement la révision payée et ne réutilise pas un accord newsletter', async t => {
  let checkout;
  const { fixture, page, errors } = await openRecette(t, new Map([
    ['POST /api/checkout', async (req, res) => {
      checkout = await bodyOf(req);
      json(res, {
        url: 'http://' + req.headers.host + '/success.html?order_id=' + ORDER_ID,
        order_id: ORDER_ID,
      });
    }],
    ['GET ' + RECEIPT_ROUTE, receipt('paid')],
  ]));
  await startCart(page, fixture.origin);
  await page.evaluate(() => localStorage.setItem('test_other_preference', 'conserver'));
  const email = page.locator('#checkout-email-input');
  await email.fill('premier@example.invalid');
  await page.locator('#checkout-optin').check();
  await email.fill('second@example.invalid');
  assert.equal(await page.locator('#checkout-optin').isChecked(), false);
  await orderAsPickup(page, 'second@example.invalid');
  await page.waitForFunction(() => window._scState === 'ok');
  assert.equal(await countInCart(page), undefined);
  assert.equal(checkout.newsletter_optin, false);
  assert.equal(checkout.customer_email, 'second@example.invalid');
  assert.deepEqual(await page.evaluate(() => ({
    preference: localStorage.getItem('test_other_preference'),
    form: sessionStorage.getItem('sd_checkout_state_v1'),
  })), { preference: 'conserver', form: null });
  assert.deepEqual(errors, []);
});

test('un ancien retour sans attestation conserve le panier même pour une commande payée', async t => {
  const { fixture, page, errors } = await openRecette(t, new Map([
    ['GET ' + RECEIPT_ROUTE, receipt('paid')],
  ]));
  await startCart(page, fixture.origin);
  await page.goto(fixture.origin + '/success.html?order_id=' + ORDER_ID);
  await page.waitForFunction(() => window._scState === 'ok');
  assert.equal(await countInCart(page), 1);
  assert.deepEqual(errors, []);
});

test('la recherche relais valide le code et ignore les requêtes identiques ou dépassées', async t => {
  const postalRequests = [];
  const { fixture, page, errors } = await openRecette(t, new Map([
    ['GET ' + RELAY_ROUTE, (req, res, url) => {
      const cp = url.searchParams.get('cp');
      postalRequests.push(cp);
      setTimeout(() => {
        if (res.destroyed) return;
        json(res, {
          points: [{
            id: 'relay-' + cp, name: 'Relais de recette ' + cp, adresse: 'Adresse de test',
            cp, ville: 'Ville de recette', pays: 'FR',
          }],
        });
      }, cp === '75001' ? 350 : 30);
    }],
  ]));
  await startCart(page, fixture.origin);
  const input = page.locator('#relay-cp-input');
  await input.fill('7500');
  await page.locator('.relay-search-btn').click();
  assert.deepEqual(postalRequests, []);
  assert.match(await page.locator('#relay-input-error').innerText(), /5 chiffres/);
  const firstSearch = page.waitForRequest(req => req.url().includes('cp=75001'));
  await input.fill('75001');
  await page.evaluate(() => {
    searchRelayPoints('75001');
    searchRelayPoints('75001');
  });
  await firstSearch;
  await input.fill('75002');
  await page.getByRole('button', { name: /Relais de recette 75002/ }).waitFor();
  assert.equal(await page.getByRole('button', { name: /Relais de recette 75001/ }).count(), 0);
  assert.deepEqual(postalRequests, ['75001', '75002']);
  assert.deepEqual(errors, []);
});

test('sur mobile le bandeau cookies laisse libre le bouton de la barre de paiement', async t => {
  const { fixture, page, errors } = await openRecette(t);
  await startCart(page, fixture.origin, false);
  const banner = page.locator('#sd-consent');
  await banner.waitFor({ state: 'visible' });
  await page.waitForFunction(() => document.getElementById('pay-bar').getAttribute('aria-hidden') === 'false');
  const bar = await page.locator('#pay-bar').boundingBox();
  const consent = await banner.boundingBox();
  assert.ok(consent.y + consent.height <= bar.y, { bar, consent });
  assert.equal(await page.locator('#pay-bar-btn').getAttribute('tabindex'), '0');
  assert.deepEqual(errors, []);
});

test('le catalogue s’affiche sans attendre le CMS', async t => {
  let releaseCms;
  const cmsPaused = new Promise(resolve => { releaseCms = resolve; });
  let cmsResponded = false;
  const { fixture, page, errors } = await openRecette(t, new Map([
    ['GET /api/cms', async (_req, res) => {
      await cmsPaused;
      cmsResponded = true;
      if (!res.destroyed) json(res, { cms: [] });
    }],
  ]));
  t.after(() => releaseCms());
  await page.goto(fixture.origin + '/produit/' + product.slug, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.SDApi?.isReady);
  assert.equal(cmsResponded, false);
  releaseCms();
  assert.deepEqual(errors, []);
});
