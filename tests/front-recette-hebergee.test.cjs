const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { createRequire } = require('node:module');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { chromium, webkit } = createRequire(require.resolve('./recette/package.json'))('playwright');
const { assembleRecette } = require('../scripts/assemble-recette.cjs');
const { chromiumOptions } = require('./recette/browser-context.cjs');
const { product, startFixtureServer } = require('./recette/fixture-server.cjs');

async function workspace(t) {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'sc-recette-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

const origins = { apiOrigin: 'https://api.swedish-cravings-recette.example', siteOrigin: 'https://swedish-cravings-recette.example' };

test('assemblage recette reproductible, distinct et sans références de production', async t => {
  const root = await workspace(t);
  const first = assembleRecette({ ...origins, outDir: path.join(root, 'first') });
  const second = assembleRecette({ ...origins, outDir: path.join(root, 'second') });
  const files = (await fs.readdir(first, { recursive: true, withFileTypes: true }))
    .filter(entry => entry.isFile())
    .map(entry => path.relative(first, path.join(entry.parentPath, entry.name)));
  assert.ok(files.includes('produit.html'));
  for (const file of files) {
    const data = await fs.readFile(path.join(first, file));
    assert.deepEqual(data, await fs.readFile(path.join(second, file)), file);
    if (['.html', '.js', '.css'].includes(path.extname(file))) {
      assert.doesNotMatch(data.toString(), /https:\/\/(?:admin|www)\.swedishcravings\.fr|https:\/\/swedishcravings\.fr|fdagtzhodyxulhqbkkoz\.supabase\.co/);
    }
    if (file.endsWith('.html')) {
      assert.match(data.toString(), /<head>\s*<meta http-equiv="Content-Security-Policy"/);
      assert.match(data.toString(), /<script src="\/js\/sd-recette-config\.js"><\/script>/);
      assert.doesNotMatch(data.toString(), /rel=["'](?:preconnect|dns-prefetch)["']/i);
    }
  }
  for (const missing of ['media', 'produit', 'google-shopping.xml', 'sitemap.xml', 'scripts', 'emails', '.github']) {
    await assert.rejects(fs.access(path.join(first, missing)), { code: 'ENOENT' });
  }
  const manifest = JSON.parse(await fs.readFile(path.join(first, 'vercel.json')));
  assert.equal(manifest.buildCommand, '');
  assert.ok(manifest.rewrites.some(rule => rule.source === '/produit/:slug'));
  assert.ok(manifest.rewrites.every(rule => !rule.source.startsWith('/media') && rule.destination.startsWith('/')));
  const headers = Object.fromEntries(manifest.headers[0].headers.map(({ key, value }) => [key, value]));
  assert.match(headers['Content-Security-Policy'], /connect-src 'self' https:\/\/api\.swedish-cravings-recette\.example;/);
  assert.match(headers['Content-Security-Policy'], /img-src 'self' data: blob:;/);
  assert.equal(headers['X-Robots-Tag'], 'noindex, nofollow, noarchive');
  assert.equal(headers['Cache-Control'], 'no-store');
  assert.equal(headers['Referrer-Policy'], 'no-referrer');
  assert.match(await fs.readFile(path.join(first, 'robots.txt'), 'utf8'), /Disallow: \//);
  const config = await fs.readFile(path.join(first, 'js/sd-recette-config.js'), 'utf8');
  assert.match(config, /"conversionCheckoutAttempts": false/);
  assert.match(config, /"conversionOffers": false/);
  assert.match(config, /"conversionReceiptMeasurement": false/);
  assert.doesNotMatch(await fs.readFile(path.join(first, 'js/app.js'), 'utf8'), /connect\.facebook\.net/);
  assert.doesNotMatch(await fs.readFile(path.join(first, 'js/sd-consent.js'), 'utf8'), /G-14P3X9NYVY|fonts\.googleapis\.com/);
});

test('assemblage refuse les origines live, la réutilisation d’une origine et l’écrasement', async t => {
  const root = await workspace(t);
  for (const apiOrigin of [
    'https://admin.swedishcravings.fr', 'https://www.swedishcravings.fr',
    'https://fdagtzhodyxulhqbkkoz.supabase.co', 'https://recette.swedishcravings.fr',
    'https://back.example/', 'https://back.example/path', 'https://user@back.example',
    'http://back.example:3000', 'http://127.0.0.1',
  ]) {
    assert.throws(() => assembleRecette({ ...origins, apiOrigin }), /origine de recette/);
  }
  assert.throws(() => assembleRecette({ ...origins, apiOrigin: origins.siteOrigin }), /distinctes/);
  assert.throws(() => assembleRecette({ ...origins, outDir: root }), { code: 'EEXIST' });
  assert.throws(() => assembleRecette({ ...origins, outDir: path.join(__dirname, 'protected') }), /hors du dépôt/);
});

async function serveArtifact(t) {
  const root = await workspace(t);
  const types = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8' };
  let output;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    let file = url.pathname.substring(1);
    if (file.startsWith('produit/')) file = 'produit.html';
    if (!/^(?:[\w-]+\/)?[\w][\w.-]+$/.test(file)) return res.writeHead(404).end();
    try {
      const contents = await fs.readFile(path.join(output, file));
      res.writeHead(200, {
        'Content-Type': types[path.extname(file)] || 'application/octet-stream',
      }).end(contents);
    } catch {
      res.writeHead(404).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  const origin = 'http://127.0.0.1:' + server.address().port;
  return {
    origin,
    build: apiOrigin => {
      output = assembleRecette({ apiOrigin, siteOrigin: origin, outDir: path.join(root, 'bundle'), conversion: true });
    },
  };
}

test('la vitrine assemblée charge devis et catalogue sur son API, sans acquisition ni média d’origine tierce', async t => {
  const remoteImage = 'https://admin.swedishcravings.fr/immutable-image.png';
  const fixture = await startFixtureServer(new Map([
    ['GET /api/products', { products: [{ ...product, image_url: remoteImage }] }],
  ]));
  t.after(() => fixture.close());
  const front = await serveArtifact(t);
  front.build(fixture.origin);
  const browser = process.env.SC_RECETTE_BROWSER === 'webkit'
    ? await webkit.launch() : await chromium.launch(chromiumOptions());
  t.after(() => browser.close());
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
  const blockedOrigins = [];
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === front.origin) return route.continue();
    if (url.origin === fixture.origin) {
      const cors = { 'Access-Control-Allow-Origin': front.origin, 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const response = await route.fetch({ maxRedirects: 0 });
      return route.fulfill({ response, headers: { ...response.headers(), ...cors } });
    }
    blockedOrigins.push(url.href);
    return route.abort('blockedbyclient');
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.fixturePolicyViolations = [];
    document.addEventListener('securitypolicyviolation', event => {
      window.fixturePolicyViolations.push({ directive: event.effectiveDirective, uri: event.blockedURI });
    });
  });
  await page.goto(front.origin + '/produit/' + product.slug);
  await page.locator('#pdp-name').filter({ hasText: product.name_fr }).waitFor({ timeout: 8000 });
  assert.match(await page.locator('#sd-recette-notice').textContent(), /^Recette privée/);
  const imageLoaded = await page.evaluate(async origin => {
    const catalogue = await fetch(origin + '/api/products').then(response => response.json());
    const image = new Image();
    return new Promise(resolve => {
      image.addEventListener('load', () => resolve(true), { once: true });
      image.addEventListener('error', () => resolve(false), { once: true });
      image.src = catalogue.products[0].image_url;
      document.body.append(image);
    });
  }, fixture.origin);
  assert.equal(imageLoaded, false);
  const quote = await page.evaluate(({ id, origin }) => fetch(origin + '/api/panier/devis', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: [{ id, quantity: 1 }], delivery_mode: 'pickup', country: 'FR' }),
  }).then(response => response.json()), { id: product.id, origin: fixture.origin });
  assert.equal(quote.selected.totalMinor, 1220);
  await page.locator('#sd-consent [data-c=granted]').click();
  await page.locator('#sd-consent').waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => ({
    api: window.SD_SITE.api,
    registration: window.SD_SITE.conversionCartRegistration,
    recovery: window.SD_SITE.conversionCartRecovery,
    receiptTracking: window.SD_SITE.conversionReceiptMeasurement,
    trackingTags: document.querySelectorAll('script[src*="googletagmanager"],script[src*="facebook"],link[href*="fonts.googleapis"]').length,
  })), { api: fixture.origin, registration: true, recovery: true, receiptTracking: false, trackingTags: 0 });
  assert.equal(await page.evaluate(() => fetch('https://admin.swedishcravings.fr/api/products')
    .then(() => true, () => false)), false);
  const violations = await page.evaluate(() => window.fixturePolicyViolations);
  for (const directive of ['img-src', 'connect-src']) {
    assert.ok(violations.some(violation =>
      violation.directive === directive && violation.uri.startsWith('https://admin.swedishcravings.fr')),
    JSON.stringify(violations));
  }
  assert.ok(fixture.apiRequests.includes('GET /api/products'));
  assert.ok(fixture.apiRequests.includes('POST /api/panier/devis'));
  assert.deepEqual(blockedOrigins, []);
  assert.deepEqual(errors, []);
});
