// Mode historique, avec les paniers opérationnels désactivés.
// La mesure anonyme et le détail sous accord partent dans deux requêtes.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createRequire } = require('node:module');
const { join } = require('node:path');
const { product, startFixtureServer } = require('./recette/fixture-server.cjs');
const { chromiumOptions, isolatedContext } = require('./recette/browser-context.cjs');

const { chromium, webkit } = createRequire(join(__dirname, 'recette', 'package.json'))('playwright');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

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
  // Ancien détail sous accord : il ne sert que lorsque les paniers en direct sont fermés.
  const context = await isolatedContext(browser, fixture.origin, { viewport: { width: 1280, height: 900 }, siteConfig: { paniersOperationnels: '' } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  return { fixture, page, envois };
}

const attendreEnvoi = async (page, envois, filtre) => {
  const fin = Date.now() + 10000;
  while (Date.now() < fin) { const e = envois.find(filtre); if (e) return e; await page.waitForTimeout(200); }
  throw new Error('envoi attendu absent : ' + JSON.stringify(envois));
};
const mesures = envois => envois.filter(x => x.mesure);

async function ficheProduit(page, fixture, choix) {
  await page.goto(fixture.origin + '/produit/' + product.slug);
  await page.getByRole('heading', { name: product.name_fr, exact: true }).waitFor();
  if (choix) await page.locator(`#sd-consent [data-c=${choix}]`).click();
}

test('Sans accord : mesure anonyme seule, identifiant propre au panier, aucun détail ni adresse de page', async t => {
  const { fixture, page, envois } = await ouvrir(t);
  await page.addInitScript(() => { if (!sessionStorage.getItem('init')) { localStorage.setItem('sd_cart_sid', 'ancien-suivi-1'); sessionStorage.setItem('init', '1'); } });
  await ficheProduit(page, fixture, 'denied');
  await page.locator('#btn-add-pdp').click();
  const e = await attendreEnvoi(page, envois, x => x.mesure && x.mesure.lignes && x.mesure.lignes[product.id]);
  assert.equal(e.v, 3);
  assert.equal(e.mesure.action, 'etat');
  assert.match(e.mesure.mid, UUID);
  assert.deepEqual(e.mesure.lignes, { [product.id]: 1 });
  assert.deepEqual(Object.keys(e).sort(), ['mesure', 'v'], 'ni prix, ni page, ni langue, ni appareil');
  assert.ok(envois.every(x => !x.panier && !x.evenements));
  assert.ok(!JSON.stringify(envois).includes('/produit/'), 'aucune adresse de page envoyée');
  const stockage = await page.evaluate(() => [localStorage.getItem('sd_cart_sid'), localStorage.getItem('sd_panier_suivi'), JSON.parse(localStorage.getItem('sd_mesure_panier')).mid]);
  assert.deepEqual(stockage, [null, null, e.mesure.mid]);
});

test('Un ajout suivi d’un changement de page immédiat est mesuré, sous le même identifiant', async t => {
  const { fixture, page, envois } = await ouvrir(t);
  await ficheProduit(page, fixture, 'denied');
  await page.locator('#btn-add-pdp').click();
  await page.goto(fixture.origin + '/panier.html');
  const e = await attendreEnvoi(page, envois, x => x.mesure && x.mesure.lignes && x.mesure.lignes[product.id]);
  await page.waitForTimeout(2000);
  assert.ok(mesures(envois).every(x => x.mesure.mid === e.mesure.mid), 'un seul identifiant pour ce panier');
  assert.ok(mesures(envois).every(x => x.mesure.lignes[product.id] === 1), 'état absolu, pas de double comptage');
});

test('Panier vidé : un dernier état vide, puis l’identifiant est oublié ; le panier suivant en reçoit un autre', async t => {
  const { fixture, page, envois } = await ouvrir(t);
  await ficheProduit(page, fixture, 'denied');
  await page.locator('#btn-add-pdp').click();
  const e = await attendreEnvoi(page, envois, x => x.mesure && x.mesure.lignes && x.mesure.lignes[product.id]);
  await page.evaluate(() => { cart = {}; saveCart(); });
  const vide = await attendreEnvoi(page, envois, x => x.mesure && x.mesure.mid === e.mesure.mid && Object.keys(x.mesure.lignes || {}).length === 0);
  assert.equal(vide.mesure.action, 'etat');
  assert.equal(await page.evaluate(() => localStorage.getItem('sd_mesure_panier')), null);
  // Le tiroir du panier, ouvert par le premier ajout, recouvre le bouton : même action que le bouton.
  await page.evaluate(() => pdpAdd());
  const suivant = await attendreEnvoi(page, envois, x => x.mesure && x.mesure.mid !== e.mesure.mid && x.mesure.lignes && x.mesure.lignes[product.id]);
  assert.match(suivant.mesure.mid, UUID);
});

test('Opposition depuis le panneau Cookies : état effacé, plus aucune mesure ; la politique l’affiche', async t => {
  const { fixture, page, envois } = await ouvrir(t);
  await ficheProduit(page, fixture, null);
  await page.locator('#sd-consent [data-c=customise]').click();
  assert.match(await page.locator('#sd-consent').innerText(), /anonyme/);
  await page.locator('#sd-consent [data-c=denied]').click();
  await page.locator('#btn-add-pdp').click();
  const e = await attendreEnvoi(page, envois, x => x.mesure && x.mesure.lignes && x.mesure.lignes[product.id]);
  await page.evaluate(() => window.sdCookieSettings());
  await page.locator('#sd-consent [data-c=opposition]').click();
  const eff = await attendreEnvoi(page, envois, x => x.mesure && x.mesure.action === 'effacer');
  assert.equal(eff.mesure.mid, e.mesure.mid);
  assert.equal(await page.locator('#sd-consent [data-c=opposition]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => [localStorage.getItem('sd_mesure_panier'), localStorage.getItem('sd_mesure_opposition_v1')].join('|')), '|1');
  const avant = mesures(envois).length;
  await page.evaluate(() => { cart[Object.keys(cart)[0]] += 1; saveCart(); });
  await page.waitForTimeout(2500);
  assert.equal(mesures(envois).length, avant, 'aucune mesure après opposition');
  await page.goto(fixture.origin + '/confidentialite.html');
  const bouton = page.locator('[data-sd-mesure-opposition]');
  assert.equal(await bouton.getAttribute('aria-pressed'), 'true');
  await bouton.click();
  assert.equal(await page.evaluate(() => localStorage.getItem('sd_mesure_opposition_v1')), null);
  await attendreEnvoi(page, envois, x => x.mesure && x.mesure.action === 'etat' && x.mesure.mid !== e.mesure.mid);
});

test('Signal Global Privacy Control : aucune mesure', async t => {
  const { fixture, page, envois } = await ouvrir(t);
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }));
  await ficheProduit(page, fixture, 'denied');
  await page.locator('#btn-add-pdp').click();
  await page.waitForTimeout(2500);
  assert.equal(mesures(envois).length, 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('sd_mesure_panier')), null);
});

test('Un accord ancien (Google Analytics seul) ne déclenche pas le détail', async t => {
  const { fixture, page, envois } = await ouvrir(t);
  await page.addInitScript(() => localStorage.setItem('sd_consent_v2', JSON.stringify({ audience: 'granted', publicite: 'denied', ts: Date.now() })));
  await ficheProduit(page, fixture, null);
  await page.locator('#btn-add-pdp').click();
  await attendreEnvoi(page, envois, x => x.mesure);
  await page.waitForTimeout(1500);
  assert.ok(envois.every(x => !x.panier));
});

test('Accord donné devant le bandeau : détail dans sa propre requête, autre identifiant, effacé au retrait', async t => {
  const { fixture, page, envois } = await ouvrir(t);
  await ficheProduit(page, fixture, null);
  assert.match(
    await page.locator('#sd-consent .sdc-text').first().innerText(),
    /Même sans votre accord, nous enregistrons le contenu de votre panier en cours pour gérer la boutique \(jamais pour la publicité\), et vous pouvez vous y opposer dans « Personnaliser »\./,
  );
  await page.locator('#sd-consent [data-c=customise]').click();
  assert.match(await page.locator('#sd-consent .sdc-note').innerText(), /Même sans votre accord, nous enregistrons le contenu de votre panier en cours/);
  await page.locator('#sd-consent [data-c=granted]').click();
  await page.locator('#btn-add-pdp').click();
  const d = await attendreEnvoi(page, envois, x => x.panier && x.panier.items);
  const m = await attendreEnvoi(page, envois, x => x.mesure && x.mesure.lignes && x.mesure.lignes[product.id]);
  assert.ok(envois.every(x => !(x.mesure && x.panier)), 'jamais les deux voies dans une même requête');
  assert.notEqual(d.panier.sid, m.mesure.mid);
  assert.equal(d.v, 3);
  assert.match(d.panier.sid, /^[A-Za-z0-9-]{8,64}$/);
  assert.equal(d.panier.page_type, 'produit');
  assert.equal(d.panier.statut, 'en_cours');
  assert.deepEqual(d.panier.items.map(i => [i.id, i.qty]), [[product.id, 1]]);
  assert.ok(!('page' in d.panier) && !('email' in d.panier));
  const sid = d.panier.sid;
  await page.evaluate(() => {
    localStorage.setItem('sd_consent_v2', JSON.stringify({ audience: 'denied', publicite: 'denied', ts: Date.now() }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'sd_consent_v2' }));
  });
  const eff = await attendreEnvoi(page, envois, x => x.panier && x.panier.effacer);
  assert.equal(eff.panier.sid, sid);
  assert.equal(await page.evaluate(() => localStorage.getItem('sd_panier_suivi')), null);
  // Le retrait de l'accord n'est pas une opposition : la mesure anonyme continue.
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('sd_mesure_panier')).mid), m.mesure.mid);
});
