const { createServer } = require('node:http');
const { readFile, realpath } = require('node:fs/promises');
const { extname, isAbsolute, relative, resolve, sep } = require('node:path');
const { once } = require('node:events');

const root = resolve(__dirname, '../..');
const product = Object.freeze({
  id: 'e1010000-0000-4000-8000-000000000001',
  slug: 'crackers-recette-e1010000',
  name_fr: 'Crackers de recette',
  name_sv: 'Testkex',
  name_en: 'Fixture crackers',
  price: 12.20,
  stock: 8,
  track_stock: true,
  is_active: true,
  categories: { slug: 'snacks', name_fr: 'Chips & Snacks' },
});
async function readJson(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
  return JSON.parse(body);
}

function fixtureQuote(body, unitMinor = 1220, fresh = false) {
  const lines = body.items.filter(item => !item.gift).map(item => ({
    product_id: item.id, quantity: item.quantity, variant: item.variant ?? null,
    unitMinor, totalMinor: unitMinor * item.quantity,
  }));
  const subtotalMinor = lines.reduce((acc, item) => acc + item.totalMinor, 0);
  const delivery = fresh ? 'domicile_frais' : 'mondial_relay';
  const options = [delivery, 'pickup'].map(mode => {
    const pays = body.country || 'FR';
    const portBaseMinor = mode === 'pickup' || subtotalMinor >= 2900 ? 0 : 490;
    const supplementFraisMinor = mode === 'domicile_frais' ? 699 : 0;
    const shippingMinor = portBaseMinor + supplementFraisMinor;
    return {
      mode, pays, international: false, status: mode === 'pickup' ? 'firm' : 'estimate',
      requires: mode === 'pickup' ? [] : ['DELIVERY_ADDRESS_REQUIRED'],
      subtotalMinor, discountMinor: 0, portBaseMinor, supplementFraisMinor, shippingMinor,
      totalMinor: subtotalMinor + shippingMinor, seuilFrancoMinor: 2900,
      manqueFrancoMinor: Math.max(0, 2900 - subtotalMinor), portBaseOffert: portBaseMinor === 0,
    };
  });
  const selected = options.find(option => option.mode === body.delivery_mode) || null;
  return { quote_id: 'quote-fixture', currency: 'EUR', lines, options, selected, status: selected?.status, requires: selected?.requires || [] };
}
const routes = new Map([
  ['GET /api/products', { products: [product] }],
  ['GET /api/products/' + product.id, { product }],
  ['GET /api/cms', { cms: [] }],
  ['GET /api/white-label', { config: { free_shipping_threshold: 29 } }],
  ['GET /api/public-config', { suspendu: false }],
  ['GET /api/homepage', { sections: [] }],
  ['GET /api/gift-offer', { offer: null, offers: [] }],
  ['GET /api/arrivage', { products: [] }],
  ['POST /api/panier/devis', async (req, res) => {
    const body = await readJson(req);
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(fixtureQuote(body)));
  }],
]);
const types = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
});
const asset = /^(?:css|js|img|media)\//;

async function storefront(pathname, filesRoot) {
  const clean = pathname.replace(/^\/+/, '');
  const pages = new Map([
    ['', 'index.html'],
    ['boutique', 'boutique.html'],
    ['panier', 'panier.html'],
    ['success', 'success.html'],
    ['compte', 'compte.html'],
  ]);
  let file = pages.get(clean) || clean;
  if (clean.startsWith('produit/')) file = 'produit.html';

  const type = types[extname(file)];
  if (!type || !(asset.test(file) || /^[\w-]+\.html$/.test(file))) return null;

  const path = await realpath(resolve(filesRoot, file)).catch(() => null);
  if (!path) return null;
  const fromRoot = relative(filesRoot, path);
  if (fromRoot === '..' || fromRoot.startsWith('..' + sep) || isAbsolute(fromRoot)) return null;

  return { type, body: await readFile(path) };
}

async function startFixtureServer(overrides = new Map()) {
  const filesRoot = await realpath(root);
  const apiRequests = [];
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const pathname = decodeURIComponent(url.pathname);
      if (pathname.startsWith('/api/')) {
        const key = req.method + ' ' + pathname;
        apiRequests.push(key);
        const handler = overrides.get(key) ?? routes.get(key);
        if (handler === undefined) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Route absente des fixtures de recette' }));
          return;
        }

        if (typeof handler === 'function') {
          return await handler(req, res, url);
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(handler));
        return;
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return;
      }

      const result = await storefront(pathname, filesRoot);
      if (!result) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { 'Content-Type': result.type }).end(req.method === 'HEAD' ? undefined : result.body);
    } catch {
      res.writeHead(400).end();
    }
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    apiRequests,
    origin: 'http://127.0.0.1:' + server.address().port,
    close: () => new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    }),
  };
}

module.exports = { fixtureQuote, product, readJson, startFixtureServer };
