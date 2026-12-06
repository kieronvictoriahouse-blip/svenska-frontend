const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createRequire } = require('node:module');
const { join } = require('node:path');
const { fixtureQuote, product, readJson, startFixtureServer } = require('./recette/fixture-server.cjs');
const { chromiumOptions, isolatedContext } = require('./recette/browser-context.cjs');

const { chromium, webkit } = createRequire(join(__dirname, 'recette', 'package.json'))('playwright');
const QUOTE = 'POST /api/panier/devis';
const REFERENCE = 'e2010000-0000-4000-8000-000000000003';

async function setup(t, overrides) {
  const fixture = await startFixtureServer(overrides);
  t.after(() => fixture.close());
  const browser = process.env.SC_RECETTE_BROWSER === 'webkit'
    ? await webkit.launch() : await chromium.launch(chromiumOptions());
  t.after(() => browser.close());
  const context = await isolatedContext(browser, fixture.origin, { viewport: { width: 1440, height: 900 } });
  const errors = [];
  context.on('page', page => page.on('pageerror', err => errors.push(err.message)));
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(fixture.origin + '/produit/' + product.slug);
  await page.getByRole('heading', { name: product.name_fr, exact: true }).waitFor();
  await page.locator('#sd-consent [data-c=denied]').click();
  return { fixture, page, errors };
}

function json(res, body, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
}

test('la fiche, le tiroir, le mini-panier du catalogue et le panier affichent la même estimation canonique', async t => {
  const calls = [];
  const { fixture, page, errors } = await setup(t, new Map([
    [QUOTE, async (req, res) => {
      const body = await readJson(req);
      calls.push(body);
      json(res, fixtureQuote(body, 1376));
    }],
  ]));
  await page.locator('#pdp-ship').getByText(/18,66/).waitFor();
  await page.locator('#pdp-price').getByText(/13,76/).waitFor();
  await page.locator('#btn-add-pdp').click();
  await page.locator('#cart-grand-total').getByText(/18,66/).waitFor();
  await page.goto(fixture.origin + '/boutique');
  await page.locator('#c3-cart .c3-total').getByText(/18,66/).waitFor();
  await page.goto(fixture.origin + '/panier.html');
  await page.locator('.cart-page-summary .total').getByText(/18,66/).waitFor();
  assert.ok(calls.every(body => body.items[0].id === product.id && body.items[0].quantity === 1));
  assert.ok(calls.every(body => !('customer_email' in body) && !('relay_point_id' in body)));
  assert.deepEqual(errors, []);
});

test('la hausse vérifiée au paiement impose une nouvelle confirmation et retransmet le montant affiché', async t => {
  const submitted = [];
  const { fixture, page, errors } = await setup(t, new Map([
    ['POST /api/checkout', async (req, res) => {
      const body = await readJson(req);
      submitted.push(body);
      if (submitted.length === 1) {
        const { selected, currency, lines } = fixtureQuote({
          items: body.items, delivery_mode: 'pickup', country: 'FR',
        }, 1320);
        json(res, { code: 'QUOTE_CHANGED', devis: { ...selected, currency }, lines }, 409);
      } else {
        json(res, { order_id: REFERENCE, url: 'http://' + req.headers.host + '/success.html?order_id=' + REFERENCE });
      }
    }],
  ]));
  await page.locator('#btn-add-pdp').click();
  await page.goto(fixture.origin + '/panier.html');
  await page.getByRole('button', { name: /Click & Collect/i }).click();
  await page.getByRole('button', { name: /Click & Collect/i, pressed: true }).waitFor();
  await page.locator('#checkout-email-input').fill('client-recette@example.invalid');
  const pay = page.locator('.cart-page-summary .btn-pay');
  await pay.click();
  await page.getByText('Le montant a changé.', { exact: false }).waitFor();
  await page.locator('.cart-page-summary .total').getByText(/13,20/).waitFor();
  await page.locator('.cpr-price').getByText(/13,20/).waitFor();
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].devis_accepte.totalMinor, 1220);
  assert.equal(submitted[0].devis_accepte.mode, 'pickup');
  await Promise.all([
    page.waitForURL(/success\.html/, { waitUntil: 'commit' }),
    pay.click(),
  ]);
  assert.equal(submitted.length, 2);
  assert.deepEqual(submitted[1].devis_accepte, {
    currency: 'EUR', mode: 'pickup', pays: 'FR', subtotalMinor: 1320, discountMinor: 0,
    portBaseMinor: 0, supplementFraisMinor: 0, shippingMinor: 0, totalMinor: 1320,
  });
  assert.deepEqual(errors, []);
});

test('un devis indisponible affiche un état neutre et rend le paiement impossible jusqu’à son recalcul', async t => {
  let available = false;
  const { fixture, page, errors } = await setup(t, new Map([
    [QUOTE, async (req, res) => {
      const body = await readJson(req);
      if (available) json(res, fixtureQuote(body));
      else json(res, { code: 'QUOTE_UNAVAILABLE' }, 503);
    }],
  ]));
  assert.equal(await page.locator('#pdp-trust-shipping').isHidden(), true);
  assert.doesNotMatch(await (await fetch(fixture.origin + '/produit/' + product.slug)).text(), /id="trust-ship">Livraison offerte/);
  await page.locator('#btn-add-pdp').click();
  await page.goto(fixture.origin + '/panier.html');
  const retry = page.getByRole('button', { name: 'Recalculer le devis' });
  await retry.waitFor();
  assert.equal(await page.locator('.cart-page-summary .btn-pay').isDisabled(), true);
  assert.doesNotMatch(await page.locator('.cart-page-summary').innerText(), /4,90|6,99|17,10/);
  assert.equal(fixture.apiRequests.filter(request => request === 'POST /api/checkout').length, 0);
  available = true;
  await retry.click();
  await page.locator('.cart-page-summary .total').getByText(/17,10/).waitFor();
  assert.equal(await page.locator('.cart-page-summary .btn-pay').isDisabled(), false);
  assert.deepEqual(errors, []);
});

test('un montant en devise différente du site ne peut pas être accepté', async t => {
  const { fixture, page, errors } = await setup(t, new Map([
    [QUOTE, async (req, res) => json(res, { ...fixtureQuote(await readJson(req)), currency: 'SEK' })],
  ]));
  await page.locator('#btn-add-pdp').click();
  await page.goto(fixture.origin + '/panier.html');
  await page.getByRole('button', { name: 'Recalculer le devis' }).waitFor();
  assert.equal(await page.locator('.cart-page-summary .btn-pay').isDisabled(), true);
  assert.equal(fixture.apiRequests.includes('POST /api/checkout'), false);
  assert.deepEqual(errors, []);
});

test('le franco conserve le supplément frais et le devis figure sur la barre mobile', async t => {
  const fresh = { ...product, frais: true };
  const { page, errors } = await setup(t, new Map([
    ['GET /api/products', { products: [fresh] }],
    ['GET /api/products/' + product.id, { product: fresh }],
    [QUOTE, async (req, res) => json(res, fixtureQuote(await readJson(req), 3400, true))],
  ]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#pdp-ship').getByText(/40,99.*Chronopost.*6,99/).waitFor();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.locator('#sticky-atc-devis').getByText(/40,99.*Chronopost/).waitFor();
  assert.deepEqual(errors, []);
});

test('la réponse de stock du devis recale les quantités avant toute demande Stripe', async t => {
  const { fixture, page, errors } = await setup(t, new Map([
    [QUOTE, async (req, res) => {
      const body = await readJson(req);
      if (body.delivery_mode && body.items[0].quantity > 1) {
        json(res, {
          code: 'OUT_OF_STOCK', ajustements: [{ index: 0, max: 1, nom: { fr: product.name_fr } }],
        }, 409);
      } else {
        json(res, fixtureQuote(body));
      }
    }],
  ]));
  await page.evaluate(id => {
    localStorage.setItem('sd_cart', JSON.stringify({ [id]: 2 }));
  }, product.id);
  await page.goto(fixture.origin + '/panier.html');
  await page.locator('#sd-recalage').getByText(/ramenée à 1/).waitFor();
  await page.locator('.cart-page-summary .total').getByText(/17,10/).waitFor();
  assert.equal(fixture.apiRequests.includes('POST /api/checkout'), false);
  assert.deepEqual(errors, []);
});

test('le tiroir et le mini-panier détaillent la remise et la barre mobile affiche le total livré estimé', async t => {
  const { fixture, page, errors } = await setup(t, new Map([
    [QUOTE, async (req, res) => {
      const body = await readJson(req);
      const quote = fixtureQuote(body);
      for (const option of quote.options) {
        option.discountMinor = 245;
        option.totalMinor -= 245;
      }
      json(res, quote);
    }],
  ]));
  await page.locator('#btn-add-pdp').click();
  await page.locator('#cart-discount-row').getByText(/−2,45/).waitFor();
  await page.locator('#cart-grand-total').getByText(/14,65/).waitFor();
  assert.equal(await page.locator('#cart-grand-label').textContent(), 'Total estimé');
  await page.goto(fixture.origin + '/boutique');
  await page.locator('#c3-cart .c3-discount').getByText(/−2,45/).waitFor();
  await page.locator('#c3-cart .c3-total').getByText(/14,65/).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.c3-mobar-total').getByText(/14,65/).waitFor();
  assert.deepEqual(errors, []);
});
