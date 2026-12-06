const assert = require('node:assert/strict');
const { test } = require('node:test');
const { chromium, webkit } = require('playwright');
const { product, startFixtureServer } = require('./fixture-server.cjs');
const { chromiumOptions, isolatedContext } = require('./browser-context.cjs');

const useWebKit = process.env.SC_RECETTE_BROWSER === 'webkit';

test('la vitrine charge le catalogue fictif et conserve le panier entre deux pages', async t => {
  const fixture = await startFixtureServer();
  t.after(() => fixture.close());
  const browser = useWebKit ? await webkit.launch() : await chromium.launch(chromiumOptions());
  t.after(() => browser.close());

  const context = await isolatedContext(browser, fixture.origin, { viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const failures = [];
  page.on('pageerror', error => failures.push(error.message));

  await page.goto(fixture.origin + '/produit/' + product.slug);
  await page.locator('#pdp-name').filter({ hasText: product.name_fr }).waitFor({ timeout: 8000 });
  await page.locator('#sd-consent [data-c=denied]').click({ timeout: 5000 });
  await page.locator('#btn-add-pdp').click();
  assert.equal(await page.evaluate(id => JSON.parse(localStorage.getItem('sd_cart'))?.[id], product.id), 1);

  await page.goto(fixture.origin + '/panier.html');
  await page.locator('#cart-page-root').getByText(product.name_fr, { exact: true }).first().waitFor();
  assert.equal(await page.evaluate(id => JSON.parse(localStorage.getItem('sd_cart'))?.[id], product.id), 1);

  assert.ok(fixture.apiRequests.includes('GET /api/products'));
  assert.deepEqual(failures, []);
});

test('la recette interdit un appel HTTP hors de son origine', async t => {
  const fixture = await startFixtureServer();
  t.after(() => fixture.close());
  const browser = useWebKit ? await webkit.launch() : await chromium.launch(chromiumOptions());
  t.after(() => browser.close());

  const context = await isolatedContext(browser, fixture.origin);
  const page = await context.newPage();
  await page.goto(fixture.origin + '/panier.html');
  const sent = page.waitForEvent('requestfailed', { predicate: req => req.url().includes('external.invalid') });
  const accepted = await page.evaluate(async () => {
    try {
      await fetch('https://external.invalid/recette');
      return true;
    } catch {
      return false;
    }
  });
  assert.equal(accepted, false);
  assert.match((await sent).failure().errorText, /BLOCKED|interrompu|blocked|cancelled/i);
});
