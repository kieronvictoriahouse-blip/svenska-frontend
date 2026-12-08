// Paniers en direct (voie 3) : fermée par défaut ; en mode « accord », seulement
// avec l'accord ; en mode « tous », aussi sans accord sauf opposition ou GPC.
// Sa propre requête, son propre identifiant, quantités seules, envoi au
// changement seulement ; l'ancien détail sous accord est effacé et remplacé.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createRequire } = require('node:module');
const { join } = require('node:path');
const { product, startFixtureServer } = require('./recette/fixture-server.cjs');
const { chromiumOptions, isolatedContext } = require('./recette/browser-context.cjs');

const { chromium, webkit } = createRequire(join(__dirname, 'recette', 'package.json'))('playwright');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

async function ouvrir(t, siteConfig) {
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
  const context = await isolatedContext(browser, fixture.origin, { viewport: { width: 1280, height: 900 }, siteConfig });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  return { fixture, page, envois };
}

const attendreEnvoi = async (page, envois, filtre) => {
  const fin = Date.now() + 10000;
  while (Date.now() < fin) { const e = envois.find(filtre); if (e) return e; await page.waitForTimeout(200); }
  throw new Error('envoi attendu absent : ' + JSON.stringify(envois));
};
const ops = envois => envois.filter(x => x.op);

async function ficheProduit(page, fixture, choix) {
  await page.goto(fixture.origin + '/produit/' + product.slug);
  await page.getByRole('heading', { name: product.name_fr, exact: true }).waitFor();
  if (choix) await page.locator(`#sd-consent [data-c=${choix}]`).click();
}

test('Voie fermée (\'\') : aucun envoi op, mesure et détail sous accord inchangés', async t => {
  const { fixture, page, envois } = await ouvrir(t, { paniersOperationnels: '' });
  await ficheProduit(page, fixture, 'granted');
  await page.locator('#btn-add-pdp').click();
  await attendreEnvoi(page, envois, x => x.panier && x.panier.items);
  await attendreEnvoi(page, envois, x => x.mesure && x.mesure.lignes && x.mesure.lignes[product.id]);
  await page.waitForTimeout(1500);
  assert.equal(ops(envois).length, 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('sd_panier_op')), null);
});

test('Voie refermée (réglage vide, retour arrière) : un identifiant resté dans le navigateur est oublié et son panier effacé', async t => {
  const { fixture, page, envois } = await ouvrir(t, { paniersOperationnels: '' });
  const PID = '0b0b0b0b-1234-4abc-8def-0123456789ab';
  await page.addInitScript(pid => {
    if (!sessionStorage.getItem('init')) {
      localStorage.setItem('sd_panier_op', JSON.stringify({ pid, t: Date.now(), e: 'accord|{}', n: 4 }));
      sessionStorage.setItem('init', '1');
    }
  }, PID);
  await ficheProduit(page, fixture, 'granted');
  const eff = await attendreEnvoi(page, envois, x => x.op && x.op.action === 'effacer');
  assert.deepEqual(eff.op, { pid: PID, action: 'effacer' });
  assert.equal(await page.evaluate(() => localStorage.getItem('sd_panier_op')), null);
  await page.locator('#btn-add-pdp').click();
  await attendreEnvoi(page, envois, x => x.panier && x.panier.items);
  await page.waitForTimeout(1500);
  assert.equal(ops(envois).length, 1, 'rien d’autre par la voie fermée');
});

test('Mode « accord », refus : ni op ni détail, mesure anonyme seule', async t => {
  const { fixture, page, envois } = await ouvrir(t, { paniersOperationnels: 'accord' });
  await ficheProduit(page, fixture, 'denied');
  await page.locator('#btn-add-pdp').click();
  await attendreEnvoi(page, envois, x => x.mesure && x.mesure.lignes && x.mesure.lignes[product.id]);
  await page.waitForTimeout(1500);
  assert.ok(envois.every(x => !x.op && !x.panier));
});

test('Mode « accord », accord donné : sa propre requête, son propre identifiant, quantités seules ; ancien détail effacé', async t => {
  const { fixture, page, envois } = await ouvrir(t, { paniersOperationnels: 'accord' });
  await page.addInitScript(() => { if (!sessionStorage.getItem('init')) { localStorage.setItem('sd_panier_suivi', 'ancien-detail-1'); sessionStorage.setItem('init', '1'); } });
  await ficheProduit(page, fixture, 'granted');
  await page.locator('#btn-add-pdp').click();
  const o = await attendreEnvoi(page, envois, x => x.op && x.op.lignes && x.op.lignes[product.id]);
  const m = await attendreEnvoi(page, envois, x => x.mesure && x.mesure.lignes && x.mesure.lignes[product.id]);
  assert.deepEqual(Object.keys(o).sort(), ['op', 'v']);
  assert.deepEqual(Object.keys(o.op).sort(), ['action', 'base', 'lignes', 'pid', 'seq'], 'ni prix, ni page, ni langue, ni appareil');
  assert.equal(o.op.seq, 1, 'premier envoi de ce panier');
  assert.equal(o.op.base, 'accord');
  assert.equal(o.op.action, 'etat');
  assert.deepEqual(o.op.lignes, { [product.id]: 1 });
  assert.match(o.op.pid, UUID);
  assert.notEqual(o.op.pid, m.mesure.mid);
  assert.ok(envois.every(x => [x.mesure, x.panier, x.op].filter(Boolean).length === 1), 'une seule voie par requête');
  // L'ancien détail sous accord est effacé, et plus jamais envoyé.
  const eff = await attendreEnvoi(page, envois, x => x.panier && x.panier.effacer);
  assert.equal(eff.panier.sid, 'ancien-detail-1');
  assert.ok(!envois.some(x => x.panier && x.panier.items));
  const stockage = await page.evaluate(() => [localStorage.getItem('sd_panier_suivi'), JSON.parse(localStorage.getItem('sd_panier_op')).pid,
    (JSON.parse(localStorage.getItem('sd_conversion_cart_v1') || 'null') || {}).id || null]);
  assert.equal(stockage[0], null);
  assert.equal(stockage[1], o.op.pid);
  assert.notEqual(stockage[2], o.op.pid);

  // Nouvelle page, panier inchangé : rien de neuf n'est envoyé.
  await page.waitForTimeout(500);
  const avant = ops(envois).length;
  await page.goto(fixture.origin + '/panier.html');
  await page.waitForTimeout(2500);
  assert.equal(ops(envois).length, avant, 'une page vue ne laisse aucune trace');

  // Changement de quantité : nouvel état, même identifiant.
  await page.evaluate(() => { cart[Object.keys(cart)[0]] += 1; saveCart(); });
  const deux = await attendreEnvoi(page, envois, x => x.op && x.op.lignes && x.op.lignes[product.id] === 2);
  assert.equal(deux.op.pid, o.op.pid);
  assert.ok(deux.op.seq > o.op.seq, 'numéro d’envoi croissant, gardé d’une page à l’autre');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('sd_panier_op')).n), deux.op.seq);

  // Accord retiré : panier effacé côté serveur, identifiant oublié.
  await page.evaluate(() => {
    localStorage.setItem('sd_consent_v2', JSON.stringify({ audience: 'denied', publicite: 'denied', ts: Date.now() }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'sd_consent_v2' }));
  });
  const retrait = await attendreEnvoi(page, envois, x => x.op && x.op.action === 'effacer');
  assert.equal(retrait.op.pid, o.op.pid);
  assert.equal(await page.evaluate(() => localStorage.getItem('sd_panier_op')), null);
});

test('Mode « accord » : passage au paiement, panier payé, panier vidé', async t => {
  const { fixture, page, envois } = await ouvrir(t, { paniersOperationnels: 'accord' });
  await ficheProduit(page, fixture, 'granted');
  await page.locator('#btn-add-pdp').click();
  const o = await attendreEnvoi(page, envois, x => x.op && x.op.action === 'etat');
  await page.evaluate(() => _sdSuiviEnvoi('paiement'));
  const p = await attendreEnvoi(page, envois, x => x.op && x.op.action === 'paiement');
  assert.equal(p.op.pid, o.op.pid);
  assert.equal(p.op.seq, o.op.seq + 1);
  await page.evaluate(() => _sdSuiviPaye());
  const paye = await attendreEnvoi(page, envois, x => x.op && x.op.action === 'paye');
  assert.deepEqual(paye.op, { pid: o.op.pid, action: 'paye' });
  assert.equal(await page.evaluate(() => localStorage.getItem('sd_panier_op')), null);
  // Panier suivant, puis vidé : un autre identifiant ; au vidage, un dernier état sans article
  // (étape « vide » côté serveur, Paniers en cours du 8/12), puis l'identifiant est oublié.
  await page.evaluate(() => pdpAdd());
  const suivant = await attendreEnvoi(page, envois, x => x.op && x.op.action === 'etat' && x.op.pid !== o.op.pid);
  assert.equal(suivant.op.seq, 1, 'nouveau panier, numérotation repartie de 1');
  await page.evaluate(() => { Object.keys(cart).forEach(k => delete cart[k]); saveCart(); });
  const vide = await attendreEnvoi(page, envois, x => x.op && x.op.pid === suivant.op.pid && x.op.lignes && !Object.keys(x.op.lignes).length);
  assert.deepEqual(vide.op, { pid: suivant.op.pid, base: 'accord', action: 'etat', lignes: {}, seq: suivant.op.seq + 1 });
  assert.equal(await page.evaluate(() => localStorage.getItem('sd_panier_op')), null);
  assert.ok(!envois.some(x => x.op && x.op.pid === suivant.op.pid && x.op.action === 'effacer'), 'un panier vidé n’est plus effacé');
});

test('Mode « tous », refus des cookies : base sans accord ; l’opposition efface et arrête', async t => {
  const { fixture, page, envois } = await ouvrir(t, { paniersOperationnels: 'tous' });
  await ficheProduit(page, fixture, 'denied');
  await page.locator('#btn-add-pdp').click();
  const o = await attendreEnvoi(page, envois, x => x.op && x.op.lignes && x.op.lignes[product.id]);
  assert.equal(o.op.base, 'sans_accord');
  assert.ok(envois.every(x => !x.panier), 'aucun détail sous accord');
  await page.evaluate(() => window.sdCookieSettings());
  await page.locator('#sd-consent [data-c=opposition]').click();
  const eff = await attendreEnvoi(page, envois, x => x.op && x.op.action === 'effacer');
  assert.equal(eff.op.pid, o.op.pid);
  const avant = ops(envois).length;
  await page.evaluate(() => { cart[Object.keys(cart)[0]] += 1; saveCart(); });
  await page.waitForTimeout(2500);
  assert.equal(ops(envois).length, avant, 'plus rien après opposition');
});

test('Mode « tous », cookies acceptés : l’opposition efface et arrête aussi (audience gardée)', async t => {
  const { fixture, page, envois } = await ouvrir(t, { paniersOperationnels: 'tous' });
  await ficheProduit(page, fixture, 'granted');
  await page.locator('#btn-add-pdp').click();
  const o = await attendreEnvoi(page, envois, x => x.op && x.op.lignes && x.op.lignes[product.id]);
  assert.equal(o.op.base, 'accord');
  await page.evaluate(() => window.sdCookieSettings());
  await page.locator('#sd-consent [data-c=opposition]').click();
  const eff = await attendreEnvoi(page, envois, x => x.op && x.op.action === 'effacer');
  assert.equal(eff.op.pid, o.op.pid);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('sd_consent_v2')).audience), 'granted', 'l’accord audience reste tel quel');
  assert.equal(await page.evaluate(() => localStorage.getItem('sd_panier_op')), null);
  const avant = ops(envois).length;
  await page.evaluate(() => { cart[Object.keys(cart)[0]] += 1; saveCart(); });
  await page.waitForTimeout(2500);
  assert.equal(ops(envois).length, avant, 'plus rien après opposition, même avec l’audience acceptée');
});

test('Réglage livré : mode « tous » (Paniers en cours, après décision écrite du titulaire)', async t => {
  const { fixture, page } = await ouvrir(t);
  await ficheProduit(page, fixture);
  assert.equal(await page.evaluate(() => _sdOpMode()), 'tous');
});

test('Mode « tous », signal Global Privacy Control : aucun envoi op', async t => {
  const { fixture, page, envois } = await ouvrir(t, { paniersOperationnels: 'tous' });
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }));
  await ficheProduit(page, fixture, 'denied');
  await page.locator('#btn-add-pdp').click();
  await page.waitForTimeout(2500);
  assert.equal(ops(envois).length, 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('sd_panier_op')), null);
});
