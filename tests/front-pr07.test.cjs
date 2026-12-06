const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createRequire } = require('node:module');
const { join } = require('node:path');
const { product, startFixtureServer } = require('./recette/fixture-server.cjs');
const { chromiumOptions, isolatedContext } = require('./recette/browser-context.cjs');

const { chromium, webkit } = createRequire(join(__dirname, 'recette', 'package.json'))('playwright');
const OTHER_ID = 'e1010000-0000-4000-8000-000000000008';

async function setup(t, enabled) {
  const withVariants = { ...product, variants: [{ label: '100 g', price: 12.20 }, { label: '200 g', price: 22.00 }] };
  const fixture = await startFixtureServer(new Map([
    ['GET /api/products', { products: [withVariants, { ...product, id: OTHER_ID, name_fr: 'Autre produit' }] }],
    ['GET /api/products/' + product.id, { product: withVariants }],
  ]));
  t.after(() => fixture.close());
  const browser = process.env.SC_RECETTE_BROWSER === 'webkit'
    ? await webkit.launch() : await chromium.launch(chromiumOptions());
  t.after(() => browser.close());
  const context = await isolatedContext(browser, fixture.origin, {
    viewport: { width: 390, height: 844 },
    siteConfig: enabled ? { conversionDirectPurchase: true } : {},
  });
  const errors = [];
  context.on('page', page => page.on('pageerror', err => errors.push(err.message)));
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(fixture.origin + '/produit/' + product.slug);
  await page.getByRole('heading', { name: product.name_fr, exact: true }).waitFor();
  await page.locator('#sd-consent [data-c=denied]').click();
  await page.locator('#pdp-ship').getByText(/Total estimé/).waitFor();
  return { fixture, page, errors };
}

const persistedCart = page => page.evaluate(() => JSON.parse(localStorage.getItem('sd_cart') || '{}'));

test('le raccourci est désactivé par défaut et le bouton habituel conserve le tiroir', async t => {
  const { page, errors } = await setup(t, false);
  assert.equal(await page.locator('#pdp-direct').count(), 0);
  await page.locator('#btn-add-pdp').click();
  await page.locator('#cart-drawer.open').waitFor();
  assert.match(page.url(), /\/produit\//);
  assert.deepEqual(errors, []);
});

test('la commande directe d’une variante ouvre le devis sans passer par le tiroir ou Stripe', async t => {
  const { fixture, page, errors } = await setup(t, true);
  await page.getByRole('button', { name: '200 g' }).click();
  await page.getByRole('button', { name: 'Ajouter un', exact: true }).click();
  await page.getByRole('button', { name: 'Commander ce produit' }).click();
  await page.waitForURL(/panier\.html/);
  await page.locator('#cart-page-root').getByText('200 g', { exact: true }).waitFor();
  assert.deepEqual(await persistedCart(page), { [product.id + '_200 g']: 2 });
  assert.equal(fixture.apiRequests.includes('POST /api/checkout'), false);
  assert.deepEqual(errors, []);
});

test('un panier existant peut être consulté seul ou complété après un choix explicite', async t => {
  const { fixture, page, errors } = await setup(t, true);
  const old = { [OTHER_ID]: 1 };
  await page.evaluate(cart => localStorage.setItem('sd_cart', JSON.stringify(cart)), old);
  await page.getByRole('button', { name: 'Commander ce produit' }).click();
  assert.deepEqual(await persistedCart(page), old);
  await page.getByRole('link', { name: 'Continuer avec mon panier' }).click();
  await page.waitForURL(/panier\.html/);
  assert.deepEqual(await persistedCart(page), old);
  await page.goto(fixture.origin + '/produit/' + product.slug);
  await page.getByRole('button', { name: 'Commander ce produit' }).click();
  await page.getByRole('button', { name: 'Ajouter au panier et voir le devis' }).click();
  await page.waitForURL(/panier\.html/);
  assert.deepEqual(await persistedCart(page), { ...old, [product.id + '_100 g']: 1 });
  assert.equal(fixture.apiRequests.includes('POST /api/checkout'), false);
  assert.deepEqual(errors, []);
});

test('une fusion au-delà du stock conserve la quantité existante et demande une correction', async t => {
  const { page, errors } = await setup(t, true);
  const old = { [product.id + '_100 g']: 8 };
  await page.evaluate(cart => localStorage.setItem('sd_cart', JSON.stringify(cart)), old);
  await page.getByRole('button', { name: 'Commander ce produit' }).click();
  await Promise.all([
    page.locator('#toast').getByText(/Quantité maximale/).waitFor(),
    page.getByRole('button', { name: 'Ajouter au panier et voir le devis' }).click(),
  ]);
  assert.match(page.url(), /\/produit\//);
  assert.deepEqual(await persistedCart(page), old);
  assert.deepEqual(errors, []);
});
