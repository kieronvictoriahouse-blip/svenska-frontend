const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../js/sd-consent.js'), 'utf8');
const GA = 'G-14P3X9NYVY';
const ADS = 'AW-0001/Recette';
const STORE = 'sd_consent_v2';
const LEGACY = 'sd_consent_v1';
const MAX_AGE = 182 * 24 * 60 * 60 * 1000;
const AUDIENCE_RECEIPT = 'sd_a_' + '1'.repeat(32);
const ADS_RECEIPT = 'sd_m_' + '2'.repeat(32);

function start({ choices = {}, ads = false, cookies = '', receiptMeasurement = false } = {}) {
  const elements = new Map();
  const storage = new Map(Object.entries(choices));
  const scripts = [];
  const deletedCookies = [];
  const reports = [];
  const timers = new Map();
  let time = Date.UTC(2026, 11, 6);
  let timerIndex = 0;
  let focused;
  let document;

  function element(tag) {
    const node = new EventTarget();
    return Object.assign(node, {
      tag,
      isConnected: true,
      setAttribute() {},
      appendChild(child) {
        if (child.id) elements.set(child.id, child);
        if (child.tag === 'script') scripts.push(child);
      },
      insertBefore(child) { this.appendChild(child); },
      focus() {
        document.activeElement = this;
        focused = this;
      },
      remove() { elements.delete(this.id); this.isConnected = false; }
    });
  }
  function section() {
    const node = element('section');
    let html = '';
    let inputs = {};
    Object.defineProperty(node, 'innerHTML', {
      get: () => html,
      set(value) {
        html = value;
        inputs = {};
        for (const id of ['sdc-audience', 'sdc-ads']) {
          if (!html.includes('id="' + id + '"')) continue;
          const input = element('input');
          input.id = id;
          input.checked = html.includes('id="' + id + '" type="checkbox" checked');
          inputs['#' + id] = input;
        }
      }
    });
    node.querySelector = selector => inputs[selector] || null;
    return node;
  }
  document = new EventTarget();
  Object.assign(document, {
    head: element('head'),
    body: element('body'),
    readyState: 'complete',
    getElementById: id => elements.get(id) || null,
    createElement: tag => tag === 'section' ? section() : element(tag)
  });
  document.activeElement = document.body;
  Object.defineProperty(document, 'cookie', {
    get: () => cookies,
    set: value => deletedCookies.push(value.split('=')[0])
  });
  const window = new EventTarget();
  window.SD_SITE = { currency: 'EUR', conversionReceiptMeasurement: receiptMeasurement };
  for (const event of ['sd:consent', 'sd:consent-purposes']) {
    window.addEventListener(event, e => reports.push([event, JSON.parse(JSON.stringify(e.detail))]));
  }
  vm.runInNewContext(ads
    ? source.replace("var ADS_ID = '';", "var ADS_ID = 'AW-0001';")
      .replace("var PURCHASE_LABEL = '';", "var PURCHASE_LABEL = 'Recette';")
    : source, {
    window, document, CustomEvent,
    location: {
      hostname: 'recette.example', origin: 'https://recette.example', pathname: '/success.html',
      search: '?session_id=cs_test_secret&order_id=private', hash: '#hidden'
    },
    localStorage: {
      getItem: key => storage.get(key) || null,
      setItem: (key, val) => storage.set(key, val),
      removeItem: key => storage.delete(key)
    },
    Date: class extends Date { static now() { return time; } },
    setTimeout: (callback, delay) => {
      timerIndex += 1;
      timers.set(timerIndex, { callback, at: time + delay });
      return timerIndex;
    },
    clearTimeout: id => timers.delete(id)
  });
  function click(action) {
    const banner = document.getElementById('sd-consent');
    assert.ok(banner.innerHTML.includes('data-c="' + action + '"'));
    const target = { closest: () => ({ getAttribute: () => action }) };
    banner.dispatchEvent(Object.defineProperty(new Event('click'), 'target', { value: target }));
  }
  function choose(audience, publicite) {
    const banner = document.getElementById('sd-consent');
    if (!banner || !banner.querySelector('#sdc-audience')) window.sdCookieSettings();
    document.getElementById('sd-consent').querySelector('#sdc-audience').checked = audience;
    document.getElementById('sd-consent').querySelector('#sdc-ads').checked = publicite;
    click('save');
  }
  function advance(ms) {
    time += ms;
    for (const [id, timer] of timers) {
      if (timer.at > time) continue;
      timers.delete(id);
      timer.callback();
    }
  }
  return {
    window, document, storage, scripts, deletedCookies, reports, click, choose, advance, element,
    focused: () => focused,
    entries: () => JSON.parse(JSON.stringify(Array.from(window.dataLayer, item => Array.from(item)))),
    synchronise: () => window.dispatchEvent(Object.assign(new Event('storage'), { key: STORE }))
  };
}

test('PR06 refuse par défaut et ne rejoue aucun événement d’avant le choix', () => {
  const r = start();
  assert.equal(r.window.sdConsent(), null);
  assert.equal(r.window.gtag('event', 'add_to_cart', { value: 12 }), false);
  assert.equal(r.window.gtag('config', GA, {}), false);
  assert.deepEqual(r.entries(), []);
  assert.equal(r.scripts.length, 0);
  r.click('granted');
  assert.deepEqual(r.entries().filter(entry => entry[0] === 'event').map(entry => entry[1]), ['page_view']);
  assert.equal(r.window.gtag('event', 'payment_status_changed', { value: 12 }), false);
});

test('PR06 conserve les anciens refus sans reconduire les accords groupés ou expirés', () => {
  const now = Date.UTC(2026, 11, 6);
  const oldNo = start({ choices: { [LEGACY]: JSON.stringify({ v: 'denied', ts: now - 1000 }) } });
  assert.equal(oldNo.window.sdConsent('audience'), 'denied');
  assert.equal(oldNo.window.sdConsent('publicite'), 'denied');
  assert.equal(oldNo.storage.has(STORE), false);
  assert.equal(oldNo.document.getElementById('sd-consent'), null);
  for (const record of [
    { v: 'granted', ts: now - 1000 }, { v: 'denied', ts: now - MAX_AGE }, { v: 'denied', ts: now + 1000 }
  ]) {
    const r = start({ choices: { [LEGACY]: JSON.stringify(record) } });
    assert.equal(r.window.sdConsent(), null);
    assert.ok(r.document.getElementById('sd-consent'));
    assert.equal(r.scripts.length, 0);
  }
  const invalid = start({ choices: { [STORE]: JSON.stringify({ audience: 'granted', ts: now - 1000 }) } });
  assert.equal(invalid.window.sdConsent('audience'), null);
  assert.deepEqual(invalid.entries(), []);
});

test('PR06 routes et propriétés des événements sont bornées par finalité', () => {
  const r = start({ ads: true });
  r.choose(true, false);
  assert.equal(r.window.sdConsent('audience'), 'granted');
  assert.equal(r.window.sdConsent('publicite'), 'denied');
  assert.deepEqual(r.reports[0], ['sd:consent', 'denied']);
  assert.deepEqual(r.reports[1], ['sd:consent-purposes', { audience: 'granted', publicite: 'denied' }]);
  assert.equal(r.scripts[0].src, 'https://www.googletagmanager.com/gtag/js?id=' + GA);
  assert.equal(r.entries().find(entry => entry[0] === 'config')[1], GA);
  assert.equal(r.window.gtag('event', 'conversion', { send_to: ADS, transaction_id: ADS_RECEIPT }), false);
  assert.equal(r.window.gtag('event', 'view_item', {
    send_to: ADS, email: 'private@example.test', transaction_id: 'ORDER-1',
    items: [{ item_id: 'catalog-1', address: 'private' }]
  }), true);
  assert.deepEqual(r.entries().at(-1), ['event', 'view_item', {
    items: [{ item_id: 'catalog-1' }], send_to: GA, page_location: 'https://recette.example/success', page_referrer: ''
  }]);
});

test('PR06 choix publicité seul sans destination ne déclenche aucune balise Google', () => {
  const r = start();
  r.choose(false, true);
  assert.equal(r.window.sdConsent('audience'), 'denied');
  assert.equal(r.window.sdConsent('publicite'), 'granted');
  assert.equal(r.window.SD_ADS.id, '');
  assert.equal(r.scripts.length, 0);
  assert.equal(r.window.gtag('event', 'add_to_cart', { value: 10 }), false);
  assert.deepEqual(r.entries(), []);
});

test('PR06 l’achat exclut les identifiants opérationnels et les jetons d’une autre finalité', () => {
  const r = start({ ads: true });
  r.choose(false, true);
  assert.equal(r.scripts[0].src, 'https://www.googletagmanager.com/gtag/js?id=AW-0001');
  assert.deepEqual(r.entries().filter(entry => entry[0] === 'config').map(entry => entry[1]), ['AW-0001']);
  assert.equal(r.window.gtag('event', 'purchase', { transaction_id: AUDIENCE_RECEIPT }), false);
  for (const id of ['ORDER-12', 'cs_test_secret', AUDIENCE_RECEIPT]) {
    assert.equal(r.window.gtag('event', 'conversion', { send_to: ADS, transaction_id: id }), false);
  }
  assert.equal(r.window.gtag('event', 'conversion', { send_to: ADS, transaction_id: ADS_RECEIPT, value: 0 }), true);
  r.choose(true, true);
  for (const id of ['ORDER-12', 'cs_test_secret', ADS_RECEIPT, [AUDIENCE_RECEIPT]]) {
    assert.equal(r.window.gtag('event', 'purchase', { transaction_id: id }), false);
  }
  assert.equal(r.window.gtag('event', 'purchase', { transaction_id: AUDIENCE_RECEIPT, value: 0 }), true);
  assert.equal(r.entries().at(-1)[2].send_to, GA);
});

test('PR06 retrait sélectif purge les événements en attente et les cookies visés', () => {
  const r = start({ ads: true, cookies: '_ga=1; _ga_X=1; _gid=1; _gcl_aw=1; _fbp=1; sd_cart=1' });
  assert.equal(r.deletedCookies.includes('sd_cart'), false);
  r.choose(true, true);
  assert.equal(r.window.gtag('event', 'add_to_cart', { value: 10 }), true);
  assert.equal(r.window.gtag('event', 'conversion', { send_to: ADS, transaction_id: ADS_RECEIPT }), true);
  r.deletedCookies.length = 0;
  r.choose(false, true);
  assert.deepEqual([...new Set(r.deletedCookies)].sort(), ['_ga', '_ga_X', '_gid']);
  assert.deepEqual(r.entries().filter(entry => entry[0] === 'event').map(entry => entry[1]), ['conversion']);
  assert.deepEqual(r.entries().filter(entry => entry[0] === 'config').map(entry => entry[1]), ['AW-0001']);
  assert.equal(r.window['ga-disable-' + GA], true);
  assert.equal(r.window.gtag('event', 'begin_checkout'), false);
  r.window.sdCookieSettings();
  r.click('denied');
  assert.equal(r.window.gtag('event', 'conversion', { send_to: ADS, transaction_id: ADS_RECEIPT }), false);
  assert.equal(r.entries().some(entry => entry[0] === 'event'), false);
});

test('PR06 retrait après chargement coupe les nouveaux événements sans seconde page vue au réaccord', () => {
  const r = start({ ads: true });
  r.choose(true, true);
  r.scripts[0].dispatchEvent(new Event('load'));
  r.choose(false, true);
  assert.equal(r.window.gtag('event', 'view_item'), false);
  assert.equal(r.window.gtag('event', 'conversion', { send_to: ADS, transaction_id: ADS_RECEIPT }), true);
  const lastConsent = r.entries().filter(entry => entry[0] === 'consent').at(-1);
  assert.equal(lastConsent[2].analytics_storage, 'denied');
  assert.equal(lastConsent[2].ad_storage, 'granted');
  r.choose(true, false);
  assert.equal(r.window.gtag('event', 'view_item'), true);
  assert.equal(r.scripts.length, 1);
  assert.equal(r.entries().filter(entry => entry[0] === 'event' && entry[1] === 'page_view').length, 1);
});


test('PR06 réglages au clavier, synchronisation entre onglets et expiration', () => {
  const r = start();
  const trigger = r.element('button');
  trigger.focus();
  r.window.sdCookieSettings();
  assert.equal(r.focused().id, 'sdc-audience');
  r.choose(true, false);
  assert.equal(r.focused(), trigger);
  const { ts } = JSON.parse(r.storage.get(STORE));
  r.storage.set(STORE, JSON.stringify({ audience: 'denied', publicite: 'denied', ts }));
  r.synchronise();
  assert.equal(r.window.gtag('event', 'view_cart'), false);
  r.advance(MAX_AGE);
  assert.equal(r.window.sdConsent('audience'), null);
  assert.ok(r.document.getElementById('sd-consent'));
});

test('PR06 déduplique chaque destination consentie et efface uniquement ses marqueurs au retrait', async () => {
  const r = start({ ads: true, receiptMeasurement: true });
  const order = {
    total: 17, shipping: 5, lines: [], purchase_measurement: { audience: AUDIENCE_RECEIPT, publicite: ADS_RECEIPT },
  };
  r.choose(true, false);
  assert.deepEqual(Array.from(r.window.sdReceiptPurchasePurposes()), ['audience']);
  await r.window.sdRecordReceiptPurchase(order, ['audience', 'publicite']);
  await r.window.sdRecordReceiptPurchase(order, ['audience', 'publicite']);
  r.choose(true, true);
  assert.deepEqual(Array.from(r.window.sdReceiptPurchasePurposes()), ['audience', 'publicite']);
  await r.window.sdRecordReceiptPurchase(order, ['audience', 'publicite']);
  const purchases = () => r.entries().filter(entry => ['purchase', 'conversion'].includes(entry[1]));
  assert.deepEqual(purchases().map(entry => entry[2].transaction_id), [AUDIENCE_RECEIPT, ADS_RECEIPT]);
  assert.equal(r.storage.has('sd_purchases_audience_v1'), true);
  assert.equal(r.storage.has('sd_purchases_publicite_v1'), true);
  r.choose(false, true);
  assert.deepEqual(purchases().map(entry => entry[2].transaction_id), [ADS_RECEIPT]);
  assert.equal(r.storage.has('sd_purchases_audience_v1'), false);
  assert.equal(r.storage.has('sd_purchases_publicite_v1'), true);
});
