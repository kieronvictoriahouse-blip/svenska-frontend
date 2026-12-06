// Paniers en cours, version conforme : compteurs anonymes pour tous,
// détail seulement avec l'accord donné devant le bandeau qui le mentionne.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createRequire } = require('node:module');
const { join } = require('node:path');
const { product, startFixtureServer } = require('./recette/fixture-server.cjs');
const { chromiumOptions, isolatedContext } = require('./recette/browser-context.cjs');

const { chromium, webkit } = createRequire(join(__dirname, 'recette', 'package.json'))('playwright');

async function ouvrir(t) {
  const envois = [];
  const fixture = await startFixtureServer(new Map([
    ['POST /api/paniers/live', async (req, res) => {
      let brut = '';
      for await (const morceau of req) brut += morceau;
      envois.push(JSON.parse(brut));
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}');
    }],
  ]));
  t.after(() => fixture.close());
  const browser = process.env.SC_RECETTE_BROWSER === 'webkit' ? await webkit.launch() : await chromium.launch(chromiumOptions());
  t.after(() => browser.close());
  const context = await isolatedContext(browser, fixture.origin, { viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  return { fixture, page, envois };
}

const attendreEnvoi = (page, envois, filtre) => page.waitForFunction(() => true).then(async () => {
  const fin = Date.now() + 10000;
  while (Date.now() < fin) { const e = envois.find(filtre); if (e) return e; await page.waitForTimeout(200); }
  throw new Error('envoi attendu absent : ' + JSON.stringify(envois));
});

test('Paniers : sans accord, compteurs anonymes seulement, ancien identifiant retiré', async t => {
  const { fixture, page, envois } = await ouvrir(t);
  await page.addInitScript(() => { if (!sessionStorage.getItem('init')) { localStorage.setItem('sd_cart_sid', 'ancien-suivi-1'); sessionStorage.setItem('init', '1'); } });
  await page.goto(fixture.origin + '/produit/' + product.slug);
  await page.getByRole('heading', { name: product.name_fr, exact: true }).waitFor();
  await page.locator('#sd-consent [data-c=denied]').click();
  await page.locator('#btn-add-pdp').click();
  const e = await attendreEnvoi(page, envois, x => x.evenements);
  assert.equal(e.v, 2);
  assert.equal(e.evenements.demarre, true);
  assert.deepEqual(e.evenements.lignes, [{ id: product.id, ajouts: 1, retraits: 0 }]);
  assert.equal(e.panier, undefined);
  assert.ok(!JSON.stringify(envois).includes('/produit/'), 'aucune adresse de page envoyée');
  const stockage = await page.evaluate(() => [localStorage.getItem('sd_cart_sid'), localStorage.getItem('sd_panier_suivi')]);
  assert.deepEqual(stockage, [null, null]);
});

test('Paniers : un ajout suivi d’un changement de page immédiat est compté', async t => {
  const { fixture, page, envois } = await ouvrir(t);
  await page.goto(fixture.origin + '/produit/' + product.slug);
  await page.getByRole('heading', { name: product.name_fr, exact: true }).waitFor();
  await page.locator('#sd-consent [data-c=denied]').click();
  await page.locator('#btn-add-pdp').click();
  await page.goto(fixture.origin + '/panier.html');
  const e = await attendreEnvoi(page, envois, x => x.evenements);
  assert.deepEqual(e.evenements.lignes, [{ id: product.id, ajouts: 1, retraits: 0 }]);
  assert.equal(envois.filter(x => x.evenements).length, 1, 'compté une seule fois');
});

test('Paniers : un accord ancien (Google Analytics seul) ne déclenche pas le détail', async t => {
  const { fixture, page, envois } = await ouvrir(t);
  await page.addInitScript(() => localStorage.setItem('sd_consent_v2', JSON.stringify({ audience: 'granted', publicite: 'denied', ts: Date.now() })));
  await page.goto(fixture.origin + '/produit/' + product.slug);
  await page.getByRole('heading', { name: product.name_fr, exact: true }).waitFor();
  await page.locator('#btn-add-pdp').click();
  await attendreEnvoi(page, envois, x => x.evenements);
  assert.ok(envois.every(x => !x.panier));
});

test('Paniers : accord donné devant le nouveau bandeau → détail sans adresse, puis effacement au retrait', async t => {
  const { fixture, page, envois } = await ouvrir(t);
  await page.goto(fixture.origin + '/produit/' + product.slug);
  await page.getByRole('heading', { name: product.name_fr, exact: true }).waitFor();
  assert.match(await page.locator('#sd-consent').innerText(), /panier en cours/);
  await page.locator('#sd-consent [data-c=granted]').click();
  await page.locator('#btn-add-pdp').click();
  const d = await attendreEnvoi(page, envois, x => x.panier && x.panier.items);
  assert.match(d.panier.sid, /^[A-Za-z0-9-]{8,64}$/);
  assert.equal(d.panier.page_type, 'produit');
  assert.equal(d.panier.statut, 'en_cours');
  assert.deepEqual(d.panier.items.map(i => [i.id, i.qty]), [[product.id, 1]]);
  assert.ok(!('page' in d.panier) && !('email' in d.panier));
  const sid = d.panier.sid;
  // Retrait de l'accord depuis la page : effacement demandé, identifiant oublié.
  await page.evaluate(() => {
    localStorage.setItem('sd_consent_v2', JSON.stringify({ audience: 'denied', publicite: 'denied', ts: Date.now() }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'sd_consent_v2' }));
  });
  const eff = await attendreEnvoi(page, envois, x => x.panier && x.panier.effacer);
  assert.equal(eff.panier.sid, sid);
  assert.equal(await page.evaluate(() => localStorage.getItem('sd_panier_suivi')), null);
});
