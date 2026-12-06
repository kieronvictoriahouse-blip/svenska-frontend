const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseArgs } = require('node:util');

const source = path.resolve(__dirname, '..');
const liveApi = 'https://admin.swedishcravings.fr';
const liveSites = ['https://www.swedishcravings.fr', 'https://swedishcravings.fr'];
const localHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);
const liveHostsSuffix = '.swedishcravings.fr';
const brandAssets = [
  'apple-touch-icon.png', 'favicon.png', 'sc-logo-horizontal.jpg', 'sc-logo-vertfond.jpg',
  'sc-logo-vertical.jpg', 'sc-monogramme-96.png', 'sc-monogramme.png',
];

function fixtureOrigin(value, name, liveHosts) {
  const url = new URL(value);
  const host = url.hostname.replace(/\.$/, '');
  if (value !== url.origin || liveHosts.has(host) || host.endsWith(liveHostsSuffix) ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && url.port && localHosts.has(host)))) {
    throw new Error(name + ' doit être une origine de recette dédiée en HTTPS ou en HTTP sur boucle locale avec port.');
  }
  return value;
}

function newOutput(outDir) {
  if (!outDir) return fs.mkdtempSync(path.join(os.tmpdir(), 'swedish-cravings-recette-'));
  const requested = path.resolve(outDir);
  const output = path.join(fs.realpathSync(path.dirname(requested)), path.basename(requested));
  const relative = path.relative(fs.realpathSync(source), output);
  if (!relative || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep))) {
    throw new Error('Choisir un nouveau répertoire hors du dépôt pour la recette.');
  }
  fs.mkdirSync(output);
  return output;
}

function offlineConsent(contents) {
  const fontLoader = /\(function \(\) \{[\s\S]*?\n\}\)\(\);/;
  const loader = contents.match(fontLoader)?.[0];
  if (!loader?.includes('fonts.googleapis.com')) throw new Error('Chargeur de polices introuvable dans sd-consent.js.');
  contents = contents.replace(loader, '');
  for (const name of ['GA4_ID', 'ADS_ID', 'PURCHASE_LABEL']) {
    const declaration = new RegExp('\\bvar ' + name + " = '[^'\\r\\n]*';");
    if (!declaration.test(contents)) throw new Error('Déclaration absente de sd-consent.js : ' + name);
    contents = contents.replace(declaration, 'var ' + name + " = '';");
  }
  return contents;
}

function offlineApp(contents) {
  const meta = /window\.SD_META_PIXEL_ID = [\s\S]*?(?=function _sdGaPrice)/;
  const pixel = contents.match(meta)?.[0];
  if (!pixel?.includes('connect.facebook.net')) throw new Error('Chargeur Meta introuvable dans app.js.');
  return contents.replace(pixel, "window.SD_META_PIXEL_ID = '';\n");
}

function assembleRecette({ apiOrigin, siteOrigin, outDir, conversion = false } = {}) {
  const liveConfig = JSON.parse(fs.readFileSync(path.join(source, 'vercel.json'), 'utf8'));
  const mediaOrigins = [...new Set(liveConfig.rewrites
    .filter(rule => rule.source.startsWith('/media'))
    .map(rule => new URL(rule.destination).origin))];
  const liveHosts = new Set([liveApi, ...liveSites, ...mediaOrigins].map(url => new URL(url).hostname));
  apiOrigin = fixtureOrigin(apiOrigin, '--api-origin', liveHosts);
  siteOrigin = fixtureOrigin(siteOrigin, '--site-origin', liveHosts);
  if (apiOrigin === siteOrigin) throw new Error('Les origines vitrine et API de recette doivent être distinctes.');

  const robots = 'noindex, nofollow, noarchive';
  const csp = [
    "default-src 'self'", "connect-src 'self' " + apiOrigin, "img-src 'self' data: blob:",
    "style-src 'self' 'unsafe-inline'", "script-src 'self' 'unsafe-inline'", "font-src 'self' data:",
    "object-src 'none'", "frame-src 'none'", "form-action 'self'", "base-uri 'self'",
  ].join('; ');
  const config = {
    api: apiOrigin,
    siteUrl: siteOrigin,
    conversionCheckoutAttempts: conversion,
    conversionCartRegistration: conversion,
    conversionCartRecovery: conversion,
    conversionDirectPurchase: conversion,
    conversionReorder: conversion,
    conversionReceiptMeasurement: false,
    conversionRecoveryEmailFixture: false,
    conversionOffers: false,
    conversionShippingOffers: false,
    waNumber: '',
  };
  const recipeConfig = {
    framework: null,
    buildCommand: '',
    installCommand: '',
    outputDirectory: '.',
    cleanUrls: true,
    trailingSlash: false,
    rewrites: liveConfig.rewrites.filter(rule => ['/a-propos', '/produit/:slug', '/compte/:path*'].includes(rule.source)),
    headers: [{
      source: '/(.*)',
      headers: [
        { key: 'Content-Security-Policy', value: csp + "; frame-ancestors 'none'" },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Robots-Tag', value: robots },
        { key: 'X-DNS-Prefetch-Control', value: 'off' },
        { key: 'Cache-Control', value: 'no-store' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
      ],
    }],
  };
  if (recipeConfig.rewrites.some(rule => !/^\/[\w/-]+$/.test(rule.destination))) {
    throw new Error('Une réécriture retenue en recette ne vise plus une page locale.');
  }

  const head = [
    '<meta http-equiv="Content-Security-Policy" content="' + csp + '">',
    '<meta name="robots" content="' + robots + '">',
    '<meta name="referrer" content="no-referrer">',
    '<script src="/js/sd-recette-config.js"></script>',
  ].join('\n');
  const notice = '<p id="sd-recette-notice" style="margin:0;padding:0.6em;text-align:center;background:#212529;color:#fff">Recette privée · Données fictives</p>';
  const transform = contents => {
    contents = contents.replaceAll(liveApi, apiOrigin);
    for (const url of [...liveSites, ...mediaOrigins]) contents = contents.replaceAll(url, siteOrigin);
    return contents;
  };
  const files = new Map([
    ['robots.txt', 'User-agent: *\nDisallow: /\n'],
    ['vercel.json', JSON.stringify(recipeConfig, null, 2) + '\n'],
    ['js/sd-recette-config.js', 'window.SD_SITE = ' + JSON.stringify(config, null, 2) + ';\n'],
  ]);
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.html')) continue;
    let html = fs.readFileSync(path.join(source, entry.name), 'utf8');
    if (!/<head>/i.test(html) || !/<body\b[^>]*>/i.test(html)) throw new Error('Structure HTML absente : ' + entry.name);
    html = html.replace(/<link\b(?=[^>]*\brel=["'](?:preconnect|dns-prefetch)["'])[^>]*>/gi, '');
    html = html.replace(/<body\b[^>]*>/i, '$&\n' + notice);
    files.set(entry.name, transform(html).replace(/<head>/i, '$&\n' + head));
  }
  for (const [dir, extension] of [['js', '.js'], ['css', '.css']]) {
    for (const entry of fs.readdirSync(path.join(source, dir), { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(extension)) continue;
      let contents = fs.readFileSync(path.join(source, dir, entry.name), 'utf8');
      if (entry.name === 'sd-consent.js') contents = offlineConsent(contents);
      if (entry.name === 'app.js') contents = offlineApp(contents);
      files.set(dir + '/' + entry.name, transform(contents));
    }
  }
  for (const file of brandAssets) {
    const asset = path.join(source, 'img', file);
    if (!fs.lstatSync(asset).isFile()) throw new Error('Logo ou icône de recette invalide : ' + file);
    files.set('img/' + file, fs.readFileSync(asset));
  }

  const output = newOutput(outDir);
  for (const dir of ['js', 'css', 'img']) fs.mkdirSync(path.join(output, dir));
  for (const [file, contents] of files) fs.writeFileSync(path.join(output, file), contents, { flag: 'wx' });
  return output;
}

if (require.main === module) {
  try {
    const { values } = parseArgs({ options: {
      'api-origin': { type: 'string' },
      'site-origin': { type: 'string' },
      out: { type: 'string' },
      conversion: { type: 'boolean' },
    } });
    process.stdout.write(assembleRecette({
      apiOrigin: values['api-origin'],
      siteOrigin: values['site-origin'],
      outDir: values.out,
      conversion: values.conversion,
    }) + '\n');
  } catch (error) {
    process.stderr.write('Assemblage recette impossible : ' + error.message + '\n');
    process.exitCode = 1;
  }
}

module.exports = { assembleRecette };
