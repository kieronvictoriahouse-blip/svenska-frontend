const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createRequire } = require('node:module');
const { join } = require('node:path');
const { chromium, webkit } = createRequire(join(__dirname, 'recette', 'package.json'))('playwright');
const { fixtureQuote, product, readJson, startFixtureServer } = require('./recette/fixture-server.cjs');
const { chromiumOptions, isolatedContext } = require('./recette/browser-context.cjs');

const quoteId = 'a'.repeat(64);
const referenceOrder = 'e2010000-0000-4000-8000-000000000001';
const productB = { ...product, id: 'e1010000-0000-4000-8000-000000000002', name_fr: 'Article complémentaire' };
const recoveryToken = 'z'.repeat(43);
const json = (res, body, status = 200) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));

async function recette(t, routes, siteConfig) {
  const fixture = await startFixtureServer(routes);
  t.after(() => fixture.close());
  const browser = process.env.SC_RECETTE_BROWSER === 'webkit' ? await webkit.launch() : await chromium.launch(chromiumOptions());
  t.after(() => browser.close());
  const newContext = () => isolatedContext(browser, fixture.origin, { siteConfig, viewport: { width: 1200, height: 900 } });
  const context = await newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  return { fixture, newContext, page };
}

async function addItem(page, origin) {
  await page.goto(origin + '/produit/' + product.slug);
  await page.getByRole('heading', { name: product.name_fr, exact: true }).waitFor();
  await page.locator('#sd-consent [data-c=denied]').click();
  await page.locator('#btn-add-pdp').click();
  await page.goto(origin + '/panier.html');
  await page.locator('#cart-page-root').getByText(product.name_fr, { exact: true }).first().waitFor();
}

test('PR05 : la première mutation inscrit le panier et le checkout transmet le même identifiant', async t => {
  const inscriptions = [];
  let checkout;
  const { fixture, page } = await recette(t, new Map([
    ['POST /api/panier/enregistrement', async (req, res) => {
      inscriptions.push(await readJson(req));
      res.writeHead(204).end();
    }],
    ['POST /api/checkout', async (req, res) => {
      checkout = await readJson(req);
      json(res, { order_id: referenceOrder, url: 'http://' + req.headers.host + '/success.html?order_id=' + referenceOrder });
    }],
  ]), { conversionCartRegistration: true, conversionCheckoutAttempts: true });

  await addItem(page, fixture.origin);
  await page.getByRole('button', { name: /Click & Collect/i }).click();
  await page.locator('#checkout-email-input').fill('client-recette@example.invalid');
  await page.locator('.cart-page-summary .btn-pay').click();
  await page.waitForURL(/success\.html/);
  assert.ok(inscriptions.length >= 1);
  assert.ok(inscriptions.every(i => Object.keys(i).length === 1 && i.cartId === checkout.checkout_attempt.cartId));
});

test('PR09 : le lien demandé restaure un panier en nouvelle session après devis et confirmation', async t => {
  let sauvegarde;
  const { fixture, newContext, page } = await recette(t, new Map([
    ['POST /api/panier/reprise', async (req, res) => {
      const body = await readJson(req);
      if (body.action === 'create') {
        sauvegarde = body;
        json(res, { token: recoveryToken, expiresAt: '2026-12-13T12:00:00Z' }, 201);
      } else {
        assert.equal(body.token, recoveryToken);
        json(res, { cartId: sauvegarde.cartId, items: sauvegarde.items, country: 'FR', delivery_mode: 'pickup' });
      }
    }],
  ]), { conversionCartRecovery: true, conversionCheckoutAttempts: true });

  await addItem(page, fixture.origin);
  await page.getByRole('button', { name: 'Créer un lien de reprise' }).click();
  const anchor = page.getByRole('link', { name: 'Lien vers ce panier' });
  await anchor.waitFor();
  const url = await anchor.getAttribute('href');
  const autre = await (await newContext()).newPage();
  await autre.goto(url);
  const restaurer = autre.getByRole('button', { name: 'Restaurer ce panier' });
  await restaurer.waitFor();
  assert.equal(autre.url(), fixture.origin + '/panier.html');
  assert.equal(await autre.evaluate(() => localStorage.getItem('sd_cart')), null);
  await autre.locator('#sd-consent [data-c=denied]').click();
  await restaurer.click();
  await autre.locator('#cart-page-root').getByText(product.name_fr, { exact: true }).first().waitFor();
  assert.equal(await autre.evaluate(() => JSON.parse(localStorage.getItem('sd_conversion_cart_v1')).id), sauvegarde.cartId);
  assert.equal(sauvegarde.requested, true);
  assert.equal(sauvegarde.email, undefined);
});

test('PR08 et PR10 : proposition recotée et pilote de recette sans coupon au checkout', async t => {
  const actions = [];
  const { fixture, page } = await recette(t, new Map([
    ['GET /api/products', { products: [product, productB] }],
    ['POST /api/panier/devis', async (req, res) => json(res, { ...fixtureQuote(await readJson(req)), quote_id: quoteId })],
    ['POST /api/panier/recommandations', async (req, res) => {
      const body = await readJson(req);
      json(res, { quote_id: quoteId, offers: body.items.length === 1 ? [{
        id: 'recette-complement', ajouter: [{ id: productB.id, quantity: 1 }], retirer: [],
        devise: 'EUR', totalLivreMinor: 2440,
      }] : [] });
    }],
    ['POST /api/panier/recommandations/pilote', async (req, res) => {
      const body = await readJson(req);
      actions.push(body);
      json(res, body.phase === 'affecter' ? { etat: 'affecte', quote_id: quoteId, bras: 'expose' }
        : { etat: 'reserve_en_recette', quote_id: quoteId, offre: { id: 'fictive', totalMinor: 1120 } });
    }],
  ]), { conversionOffers: true, conversionPilotFixture: { jeton: 'preuve-fixture', preuve: 'fixture' } });

  await addItem(page, fixture.origin);
  await page.getByRole('button', { name: /Click & Collect/i }).click();
  await page.getByRole('button', { name: 'Tester le pilote de recette' }).click();
  await page.getByText('Offre fictive réservée', { exact: false }).waitFor();
  assert.deepEqual(actions.map(action => action.phase), ['affecter', 'reserver']);
  assert.ok(actions[1].reservation_id);
  await page.getByRole('button', { name: 'Vérifier cette option' }).click();
  await page.locator('#cart-page-root').getByText('Article complémentaire', { exact: true }).first().waitFor();
  assert.equal(fixture.apiRequests.includes('POST /api/checkout'), false);
});

test('PR10 : remise réservée transmise au checkout de recette après confirmation explicite', async t => {
  const traces = {};
  const { fixture, page } = await recette(t, new Map([
    ['POST /api/panier/devis', async (req, res) => json(res, { ...fixtureQuote(await readJson(req)), quote_id: quoteId })],
    ['POST /api/panier/recommandations', (_req, res) => json(res, { quote_id: quoteId, offers: [] })],
    ['POST /api/panier/recommandations/pilote', async (req, res) => {
      const body = await readJson(req);
      if (body.phase === 'affecter') return json(res, { etat: 'affecte', quote_id: quoteId, bras: 'expose' });
      traces.reservation = body;
      return json(res, { etat: 'reserve_en_recette', quote_id: quoteId, version: 'v1',
        offre: { id: 'fictive', totalMinor: 1120, remiseMinor: 100 } });
    }],
    ['POST /api/checkout', async (req, res) => {
      traces.checkout = await readJson(req);
      json(res, { order_id: referenceOrder, url: 'http://' + req.headers.host + '/success.html?order_id=' + referenceOrder });
    }],
  ]), { conversionOffers: true, conversionCheckoutAttempts: true, conversionPilotFixture: { jeton: 'preuve-fixture', preuve: 'fixture' } });

  await addItem(page, fixture.origin);
  await page.getByRole('button', { name: /Click & Collect/i }).click();
  await page.getByRole('button', { name: 'Tester le pilote de recette' }).click();
  const appliquer = page.getByRole('button', { name: 'Appliquer l’offre de recette' });
  await appliquer.waitFor();
  assert.equal(fixture.apiRequests.includes('POST /api/checkout'), false);
  await appliquer.click();
  await page.locator('.cart-page-summary .total').getByText(/11,20/).waitFor();
  await page.locator('#checkout-email-input').fill('client-recette@example.invalid');
  await page.locator('.cart-page-summary .btn-pay').click();
  await page.waitForURL(/success\.html/);
  assert.equal(traces.checkout.checkout_attempt.cartId, traces.reservation.cartId);
  assert.deepEqual(traces.checkout.conversion_pilot, { reservationId: traces.reservation.reservation_id, version: 'v1', quoteId });
  assert.equal(traces.checkout.devis_accepte.discountMinor, 100);
});
