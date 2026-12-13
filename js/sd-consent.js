/**
 * Consentement de la vitrine. Charger avant app.js.
 * L'audience et la publicité sont refusées par défaut. La façade gtag ne
 * conserve aucun événement sans accord explicite pour sa destination.
 */

/* Polices de la marque. Ce script est le seul du <head> commun à toutes les pages :
   il lance le chargement des polices tout de suite, en parallèle de style.css (qui les
   importait auparavant, en cascade, après son propre téléchargement). */
(function () {
  try {
    if (document.getElementById('sd-fonts')) return;
    var h = document.head || document.getElementsByTagName('head')[0];
    var pc = document.createElement('link');
    pc.rel = 'preconnect'; pc.href = 'https://fonts.gstatic.com'; pc.crossOrigin = 'anonymous';
    h.appendChild(pc);
    var f = document.createElement('link');
    f.id = 'sd-fonts'; f.rel = 'stylesheet';
    f.href = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,600;1,300;1,400;1,600&family=Jost:wght@300;400;500;600&family=Crimson+Pro:ital,wght@0,300;0,400;1,300;1,400&display=swap';
    h.appendChild(f);
  } catch (e) {}
})();

(function () {
  var GA4_ID = 'G-14P3X9NYVY';
  var ADS_ID = '';
  var PURCHASE_LABEL = '';
  var ADS_DESTINATION = ADS_ID && PURCHASE_LABEL ? ADS_ID + '/' + PURCHASE_LABEL : '';
  var STORE_KEY = 'sd_consent_v2';
  var LEGACY_KEY = 'sd_consent_v1';
  var MAX_AGE = 1000 * 60 * 60 * 24 * 182;
  var MAX_TIMEOUT = 2147483647;
  var PURCHASE_AGE = 8 * 24 * 60 * 60 * 1000;
  var PURCHASE_KEYS = { audience: 'sd_purchases_audience_v1', publicite: 'sd_purchases_publicite_v1' };
  var purchasesInDocument = { audience: new Set(), publicite: new Set() };
  var AUDIENCE_EVENTS = ['page_view', 'view_item', 'add_to_cart', 'remove_from_cart', 'view_cart',
    'begin_checkout', 'add_shipping_info', 'purchase'];
  var DENIED = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' };
  var choice = readChoice();
  var expiryTimer;
  var googleStarted = false;
  var googleReady = false;
  var configured = {};
  var queuedWhileLoading = [];
  var queuedConsent;
  var pageViewSent = false;

  function validChoice(value) {
    return value === 'granted' || value === 'denied';
  }

  function currentTimestamp(record) {
    var now = Date.now();
    return record && Number.isSafeInteger(record.ts) && record.ts > 0 && record.ts <= now && now - record.ts < MAX_AGE;
  }

  function readChoice() {
    try {
      var stored = localStorage.getItem(STORE_KEY);
      var record = JSON.parse(stored || localStorage.getItem(LEGACY_KEY) || 'null');
      if (!currentTimestamp(record)) return null;
      if (stored) {
        return validChoice(record.audience) && validChoice(record.publicite) ? record : null;
      }
      // Un refus antérieur reste applicable jusqu'à sa date initiale. Un accord groupé est redemandé.
      return record.v === 'denied' ? { audience: 'denied', publicite: 'denied', ts: record.ts } : null;
    } catch (e) { return null; }
  }

  function allowed(purpose) {
    return currentTimestamp(choice) && choice[purpose] === 'granted';
  }

  window.sdConsent = function (purpose) {
    if (!currentTimestamp(choice)) return null;
    // L'appel sans argument est utilisé par le raccord Meta existant.
    if (purpose === undefined) return choice.publicite;
    return purpose === 'audience' || purpose === 'publicite' ? choice[purpose] : null;
  };
  window.SD_ADS = { id: ADS_DESTINATION ? ADS_ID : '', purchaseLabel: ADS_DESTINATION ? PURCHASE_LABEL : '' };

  /* Mesure anonyme des paniers (exemptée de consentement, voir app.js) :
     ce n'est pas un accord mais un droit d'opposition, ouvert par défaut.
     Le signal Global Privacy Control du navigateur vaut opposition. */
  var OPPOSITION_KEY = 'sd_mesure_opposition_v1';
  function gpc() { try { return navigator.globalPrivacyControl === true; } catch (e) { return false; } }
  window.sdMesureOpposee = function () {
    try { return gpc() || localStorage.getItem(OPPOSITION_KEY) === '1'; } catch (e) { return true; }
  };
  window.sdMesureOpposer = function (oppose) {
    try {
      if (oppose) localStorage.setItem(OPPOSITION_KEY, '1');
      else localStorage.removeItem(OPPOSITION_KEY);
    } catch (e) {}
    window.dispatchEvent(new CustomEvent('sd:mesure-opposition', { detail: window.sdMesureOpposee() }));
    majBoutonsOpposition();
  };
  // Boutons de la politique de confidentialité (data-sd-mesure-opposition).
  function majBoutonsOpposition() {
    try {
      var opposee = window.sdMesureOpposee();
      Array.prototype.forEach.call(document.querySelectorAll('[data-sd-mesure-opposition]'), function (b) {
        b.textContent = gpc() ? 'Votre navigateur s’y oppose déjà (signal Global Privacy Control)'
          : opposee ? 'Vous vous y êtes opposé : ne plus m’y opposer' : 'Je m’oppose à cette mesure';
        b.setAttribute('aria-pressed', opposee ? 'true' : 'false');
        b.disabled = gpc();
      });
    } catch (e) {}
  }
  document.addEventListener('click', function (event) {
    var b = event.target && event.target.closest && event.target.closest('[data-sd-mesure-opposition]');
    if (b && !gpc()) window.sdMesureOpposer(!window.sdMesureOpposee());
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', majBoutonsOpposition);
  else majBoutonsOpposition();
  window.dataLayer = window.dataLayer || [];

  function enqueue() {
    window.dataLayer.push(arguments);
    return arguments;
  }

  /* Trafic interne déjà configuré dans GA4. Cette préférence ne vaut pas consentement. */
  var internal = false;
  try {
    var qi = /[?&]interne=([01])/.exec(location.search);
    if (qi) localStorage.setItem('sd_internal', qi[1]);
    internal = localStorage.getItem('sd_internal') === '1';
  } catch (e) {}
  window.sdInternal = internal;

  /* Adresse et provenance envoyées à GA4 (correctif 13/12/2026, audit P0 v2).
     Depuis PR06, chaque page était réduite à une route générique et la provenance
     vidée : tout le trafic apparaissait en « Direct » et les campagnes disparaissaient.
     On envoie maintenant le vrai chemin, plus les seuls paramètres de campagne. Les
     autres paramètres (numéro de commande, jeton de reprise, e-mail…) et le fragment
     ne partent jamais. La provenance n'est gardée que pour un site extérieur, réduite
     à son origine et son chemin. Stripe est exclu : le retour de paiement ne doit pas
     devenir la source de la visite. */
  var CAMPAIGN_PARAM = /^(utm_(source|medium|campaign|term|content|id)|gclid|gbraid|wbraid|gad_source|gad_campaignid|srsltid|fbclid|msclkid)$/;
  function pageLocation() {
    var path = location.pathname || '/';
    var kept = [];
    try {
      new URLSearchParams(location.search).forEach(function (value, key) {
        if (CAMPAIGN_PARAM.test(key)) kept.push(encodeURIComponent(key) + '=' + encodeURIComponent(value).slice(0, 200));
      });
    } catch (e) {}
    return location.origin + path + (kept.length ? '?' + kept.join('&') : '');
  }
  function pageReferrer() {
    try {
      if (!document.referrer) return '';
      var ref = new URL(document.referrer);
      if (ref.origin === location.origin) return '';
      if (/(^|\.)stripe\.com$/i.test(ref.hostname)) return '';
      if (ref.protocol !== 'https:' && ref.protocol !== 'http:') return '';
      return ref.origin + ref.pathname;
    } catch (e) { return ''; }
  }

  function selectedFields(source, keys) {
    var result = {};
    keys.forEach(function (key) {
      var value = source && source[key];
      if (typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) result[key] = value;
    });
    return result;
  }

  window.gtag = function (command, event, parameters) {
    if (command !== 'event') return false;
    var params = parameters || {};
    var audience = AUDIENCE_EVENTS.indexOf(event) !== -1;
    var ads = event === 'conversion' && ADS_DESTINATION && params.send_to === ADS_DESTINATION;
    if (audience ? !allowed('audience') || !GA4_ID : !ads || !allowed('publicite')) return false;
    // Un achat utilise exclusivement l’identifiant propre à sa destination.
    var transactionId = typeof params.transaction_id === 'string' ? params.transaction_id : '';
    if (event === 'purchase' && !/^sd_a_[\da-f]{32}$/.test(transactionId)) return false;
    if (ads && !/^sd_m_[\da-f]{32}$/.test(transactionId)) return false;

    var data = selectedFields(params, ['currency', 'value', 'shipping', 'shipping_tier', 'transaction_id']);
    if (event !== 'purchase' && !ads) delete data.transaction_id;
    if (audience && Array.isArray(params.items)) {
      data.items = params.items.map(function (item) {
        return selectedFields(item, ['item_id', 'item_name', 'item_category', 'item_variant', 'quantity', 'price']);
      });
    }
    data.send_to = audience ? GA4_ID : ADS_DESTINATION;
    data.page_location = pageLocation();
    data.page_referrer = pageReferrer();
    if (!googleReady) {
      queuedWhileLoading.push({ purpose: audience ? 'audience' : 'publicite', entry: enqueue('event', event, data) });
    } else {
      enqueue('event', event, data);
    }
    return true;
  };


  window.sdReceiptPurchasePurposes = function () {
    if (window.SD_SITE?.conversionReceiptMeasurement !== true) return [];
    var purposes = [];
    if (GA4_ID && allowed('audience')) purposes.push('audience');
    if (ADS_DESTINATION && allowed('publicite')) purposes.push('publicite');
    return purposes;
  };

  function sendReceiptPurchase(purpose, event, parameters) {
    var id = parameters.transaction_id;
    /* Renvoie true si l'achat vient d'être émis par ce document. */
    var deliver = function () {
      if (!window.sdReceiptPurchasePurposes().includes(purpose) || purchasesInDocument[purpose].has(id)) return false;
      var now = Date.now();
      var key = PURCHASE_KEYS[purpose];
      var seen = {};
      try {
        var stored = JSON.parse(localStorage.getItem(key) || '{}');
        Object.entries(stored).forEach(function (entry) {
          if (/^sd_[am]_[\da-f]{32}$/.test(entry[0]) && Number.isSafeInteger(entry[1]) && entry[1] > now) {
            seen[entry[0]] = entry[1];
          }
        });
      } catch (e) {}
      if (seen[id] || !window.gtag('event', event, parameters)) return false;
      purchasesInDocument[purpose].add(id);
      seen[id] = now + PURCHASE_AGE;
      try { localStorage.setItem(key, JSON.stringify(seen)); } catch (e) {}
      return true;
    };
    var locks = window.navigator && window.navigator.locks;
    if (locks && typeof locks.request === 'function') {
      /* Deux onglets peuvent ouvrir le même reçu au même instant. Chrome
         propage localStorage entre processus de façon asynchrone : l'onglet
         servi en second par un verrou relâché pouvait encore lire l'ancienne
         valeur et compter l'achat une seconde fois (test PR06 « deux onglets »,
         3 échecs sur 20). Le verrou porte donc sur l'achat lui-même et reste
         détenu par l'onglet qui l'a émis jusqu'à sa fermeture : un onglet qui
         le trouve occupé n'émet rien. Après fermeture, localStorage a eu tout
         le temps de se propager et prend le relais. */
      return new Promise(function (resolve) {
        locks.request('sd-purchase-' + purpose + '-' + id, { ifAvailable: true }, function (lock) {
          var sent = false;
          if (lock) { try { sent = deliver(); } catch (e) {} }
          resolve();
          return sent ? new Promise(function () {}) : undefined;
        }).catch(function () { try { deliver(); } catch (e) {} resolve(); });
      });
    }
    deliver();
    return Promise.resolve();
  }

  window.sdRecordReceiptPurchase = function (order, requested) {
    var ids = order?.purchase_measurement;
    if (!ids || order.total == null || !Array.isArray(requested)) return Promise.resolve();
    var currency = String(order.currency || window.SD_SITE?.currency || '').toUpperCase();
    var shipping = Number(order.shipping || 0);
    var total = Number(order.total);
    if (!/^[A-Z]{3}$/.test(currency) || !Number.isFinite(total) || !Number.isFinite(shipping)
        || shipping < 0 || total < shipping) return Promise.resolve();
    var precision = new Intl.NumberFormat('en', { style: 'currency', currency: currency }).resolvedOptions().maximumFractionDigits;
    var value = Number((total - shipping).toFixed(precision));
    var pending = [];
    if (requested.includes('audience') && /^sd_a_[\da-f]{32}$/.test(ids.audience || '')) {
      var lines = [];
      try { lines = typeof order.lines === 'string' ? JSON.parse(order.lines) : order.lines; } catch (e) {}
      var items = (Array.isArray(lines) ? lines : []).filter(function (line) {
        return line && /^[\da-f-]{36}$/i.test(line.product_id || '')
          && Number.isSafeInteger(line.qty) && line.qty > 0 && Number(line.price) > 0;
      }).map(function (line) { return { item_id: line.product_id, quantity: line.qty }; });
      pending.push(sendReceiptPurchase('audience', 'purchase', {
        transaction_id: ids.audience, value: value, shipping: shipping, currency: currency, items: items,
      }));
    }
    if (requested.includes('publicite') && /^sd_m_[\da-f]{32}$/.test(ids.publicite || '')) {
      pending.push(sendReceiptPurchase('publicite', 'conversion', {
        transaction_id: ids.publicite, value: value, currency: currency, send_to: ADS_DESTINATION,
      }));
    }
    return Promise.all(pending);
  };

  function configure(purpose, id, params) {
    if (configured[id]) return;
    configured[id] = true;
    var entry = enqueue('config', id, params);
    if (!googleReady) queuedWhileLoading.push({ purpose: purpose, entry: entry });
  }

  function purgePending() {
    queuedWhileLoading = queuedWhileLoading.filter(function (pending) {
      if (allowed(pending.purpose)) return true;
      var index = window.dataLayer.indexOf(pending.entry);
      if (index !== -1) window.dataLayer.splice(index, 1);
      if (pending.entry[0] === 'config') delete configured[pending.entry[1]];
      if (pending.entry[1] === 'page_view') pageViewSent = false;
      return false;
    });
  }

  function applyGoogleChoice() {
    var audience = GA4_ID && allowed('audience');
    var ads = ADS_DESTINATION && allowed('publicite');
    if (GA4_ID) window['ga-disable-' + GA4_ID] = !audience;
    if (!googleReady) purgePending();
    if (!googleStarted && !audience && !ads) return;
    if (!googleStarted) {
      enqueue('consent', 'default', DENIED);
      enqueue('set', 'ads_data_redaction', true);
      enqueue('js', new Date());
    }
    var consent = {
      analytics_storage: audience ? 'granted' : 'denied',
      ad_storage: ads ? 'granted' : 'denied',
      ad_user_data: ads ? 'granted' : 'denied',
      ad_personalization: ads ? 'granted' : 'denied'
    };
    if (!googleReady && queuedConsent) queuedConsent[2] = consent;
    else queuedConsent = enqueue('consent', 'update', consent);
    var pageContext = { page_location: pageLocation(), page_referrer: pageReferrer() };
    if (audience) {
      var audienceSettings = Object.assign({
        send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false
      }, pageContext);
      if (internal) audienceSettings.traffic_type = 'internal';
      configure('audience', GA4_ID, audienceSettings);
      if (!pageViewSent) pageViewSent = window.gtag('event', 'page_view');
    }
    if (ads) configure('publicite', ADS_ID, Object.assign({ send_page_view: false }, pageContext));
    if (googleStarted) return;

    googleStarted = true;
    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(audience ? GA4_ID : ADS_ID);
    script.addEventListener('load', function () {
      googleReady = true;
      queuedWhileLoading = [];
      queuedConsent = null;
    });
    (document.head || document.documentElement).appendChild(script);
  }

  function clearDeniedCookies() {
    Object.keys(PURCHASE_KEYS).forEach(function (purpose) {
      if (allowed(purpose)) return;
      purchasesInDocument[purpose].clear();
      try { localStorage.removeItem(PURCHASE_KEYS[purpose]); } catch (e) {}
    });
    try {
      var host = location.hostname, parts = host.split('.'), domains = ['', host];
      for (var i = 1; i < parts.length - 1; i++) domains.push('.' + parts.slice(i).join('.'));
      document.cookie.split(';').forEach(function (cookie) {
        var name = cookie.split('=')[0].trim();
        var audience = /^(_ga(?:_|$)|_gid$|_gat(?:_|$))/.test(name);
        var ads = /^(_gcl_|_fb[pc]$)/.test(name);
        if (!(audience && !allowed('audience')) && !(ads && !allowed('publicite'))) return;
        domains.forEach(function (domain) {
          document.cookie = name + '=; Max-Age=0; path=/' + (domain ? '; domain=' + domain : '');
        });
      });
    } catch (e) {}
  }

  function notifyChoice(previous) {
    var current = window.sdConsent();
    if (previous !== current) window.dispatchEvent(new CustomEvent('sd:consent', { detail: current }));
    window.dispatchEvent(new CustomEvent('sd:consent-purposes', {
      detail: { audience: window.sdConsent('audience'), publicite: window.sdConsent('publicite') }
    }));
  }

  function scheduleExpiry() {
    clearTimeout(expiryTimer);
    if (!currentTimestamp(choice)) return;
    expiryTimer = setTimeout(function () {
      if (currentTimestamp(choice)) {
        scheduleExpiry();
        return;
      }
      var previous = choice.publicite;
      choice = null;
      applyGoogleChoice();
      clearDeniedCookies();
      notifyChoice(previous);
      if (document.body) showBanner(false);
    }, Math.min(choice.ts + MAX_AGE - Date.now(), MAX_TIMEOUT));
  }

  function updateChoice(next) {
    var previous = choice ? choice.publicite : null;
    choice = next;
    applyGoogleChoice();
    clearDeniedCookies();
    scheduleExpiry();
    notifyChoice(previous);
  }

  var opener = null;
  function save(audience, publicite) {
    var next = { audience: audience, publicite: publicite, ts: Date.now() };
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(next));
      localStorage.removeItem(LEGACY_KEY);
    } catch (e) {}
    updateChoice(next);
    var banner = document.getElementById('sd-consent');
    if (banner) banner.remove();
    if (opener && opener.isConnected) { try { opener.focus({ preventScroll: true }); } catch (e) {} }
    opener = null;
  }

  var TXT = {
    fr: {
      title: 'Cookies',
      description: 'Avec votre accord, Google Analytics mesure l’utilisation du site. Vous pouvez choisir séparément les cookies publicitaires, utilisés pour mesurer les annonces et les personnaliser lorsque les services publicitaires sont activés. Modifiez votre choix via « Cookies » en bas de page. Même sans votre accord, nous enregistrons le contenu de votre panier en cours pour gérer la boutique (jamais pour la publicité), et vous pouvez vous y opposer dans « Personnaliser ».',
      accept: 'Tout accepter', refuse: 'Tout refuser', details: 'En savoir plus', customise: 'Personnaliser',
      save: 'Enregistrer mes choix', audience: 'Mesure d’audience (Google Analytics)', ads: 'Publicité (Google Ads si activé)',
      mesure: 'Même sans votre accord, nous enregistrons le contenu de votre panier en cours (articles, quantités, prix, heures), sans lien avec vous ni avec votre commande, pour gérer la boutique et le stock, et nous en tirons des statistiques anonymes. Après la dernière activité, nous conservons le détail du panier 7 jours au plus et son état anonyme, utilisé pour les statistiques, 30 jours au plus. Ces données ne servent jamais à la publicité. Vous pouvez vous y opposer.',
      opposer: 'Je m’y oppose', reprendre: 'Ne plus m’y opposer', gpc: 'Votre navigateur s’y oppose (Global Privacy Control).'
    },
    en: {
      title: 'Cookies',
      description: 'With your permission, Google Analytics measures how the site is used. You can make a separate choice about cookies for measuring and personalising ads when advertising services are enabled. Change your choice using “Cookies” at the bottom of the page. Even without your permission, we record the contents of your current basket to run the shop (never for advertising), and you can object under “Customise”.',
      accept: 'Accept all', refuse: 'Decline all', details: 'Learn more', customise: 'Customise',
      save: 'Save my choices', audience: 'Analytics (Google Analytics)', ads: 'Advertising (Google Ads if enabled)',
      mesure: 'Even without your permission, we record the contents of your current basket (items, quantities, prices, times), not linked to you or your order, to run the shop and manage stock, and we draw anonymous statistics from it. After the last activity, we keep the basket details for up to 7 days and the anonymous basket snapshot for up to 30 days to compile statistics. We never use this data for advertising. You can object.',
      opposer: 'I object', reprendre: 'Stop objecting', gpc: 'Your browser objects (Global Privacy Control).'
    },
    sv: {
      title: 'Cookies',
      description: 'Med ditt samtycke mäter Google Analytics hur webbplatsen används. Du kan välja separat om kakor får användas för att mäta och anpassa annonser när annonstjänsterna är aktiverade. Ändra ditt val via ”Cookies” längst ner på sidan. Även utan ditt samtycke registrerar vi innehållet i din pågående kundvagn för att sköta butiken (aldrig för annonsering), och du kan invända under ”Anpassa”.',
      accept: 'Acceptera alla', refuse: 'Avböj alla', details: 'Läs mer', customise: 'Anpassa',
      save: 'Spara mina val', audience: 'Besöksstatistik (Google Analytics)', ads: 'Annonsering (Google Ads om aktiverat)',
      mesure: 'Även utan ditt samtycke registrerar vi innehållet i din pågående kundvagn (varor, antal, priser, tider), utan koppling till dig eller din beställning, för att sköta butiken och lagret, och vi tar fram anonym statistik. Efter den senaste aktiviteten sparar vi den detaljerade informationen om kundvagnen i högst 7 dagar och de anonyma kundvagnsuppgifterna för statistik i högst 30 dagar. Uppgifterna används aldrig för annonsering. Du kan invända.',
      opposer: 'Jag motsätter mig', reprendre: 'Sluta motsätta mig', gpc: 'Din webbläsare motsätter sig (Global Privacy Control).'
    }
  };

  function lang() {
    var value = 'fr';
    try { value = localStorage.getItem('sd_lang') || 'fr'; } catch (e) {}
    return Object.prototype.hasOwnProperty.call(TXT, value) ? value : 'fr';
  }


  /* Styles aux couleurs de la marque (variables de style.css, avec repli) */
  function injectStyle() {
    if (document.getElementById('sd-consent-style')) return;
    var st = document.createElement('style');
    st.id = 'sd-consent-style';
    st.textContent =
      '#sd-consent{position:fixed;left:16px;right:16px;bottom:calc(16px + var(--sd-pay-bar-offset,0px));max-height:calc(100vh - var(--sd-pay-bar-offset,0px) - 32px);overflow:auto;z-index:10000;max-width:560px;margin:0 auto;background:var(--warm-white,#FEFCF7);color:var(--midnight,#1B2118);border:1px solid var(--linen,#DDD3BE);border-radius:2px;box-shadow:var(--shadow-lg,0 16px 56px rgba(27,33,24,.16));padding:20px 20px 18px;font-family:var(--font-body,Georgia,serif);font-size:15px;line-height:1.55;}'
      + '#sd-consent .sdc-title{font-family:var(--font-ui,sans-serif);font-size:11px;font-weight:600;letter-spacing:2px;text-transform:uppercase;margin:0 0 8px;}'
      + '#sd-consent .sdc-text{margin:0 0 14px;}'
      + '#sd-consent .sdc-options{border:0;padding:0;margin:0 0 14px;}'
      + '#sd-consent .sdc-options label{display:flex;align-items:center;gap:8px;min-height:44px;cursor:pointer;}'
      + '#sd-consent .sdc-preferences{background:none;border:0;text-decoration:underline;padding:8px 0;min-height:44px;cursor:pointer;color:inherit;font:inherit;}'
      + '#sd-consent .sdc-note{font-size:13px;line-height:1.5;}'
      + '#sd-consent a{color:inherit;text-decoration:underline;text-underline-offset:2px;}'
      + '#sd-consent .sdc-actions{display:flex;gap:10px;flex-wrap:wrap;}'
      + '#sd-consent .sdc-btn{flex:1 1 140px;min-height:44px;padding:12px 16px;background:var(--midnight,#1B2118);color:var(--snow,#fff);border:1px solid var(--midnight,#1B2118);border-radius:1px;font-family:var(--font-ui,sans-serif);font-size:12px;letter-spacing:2px;text-transform:uppercase;cursor:pointer;}'
      + '#sd-consent .sdc-btn:hover{background:var(--slate,#3A4636);}'
      + '#sd-consent :focus-visible{outline:2px solid var(--lingon,#4E6651);outline-offset:3px;}'
      + '@media(max-width:480px){#sd-consent{left:8px;right:8px;bottom:calc(8px + var(--sd-pay-bar-offset,0px));max-height:calc(100dvh - var(--sd-pay-bar-offset,0px) - 16px);padding:16px 16px 14px;font-size:14px;line-height:1.5;}}';
    (document.head || document.documentElement).appendChild(st);
  }

  function render(el, draft) {
    var t = TXT[lang()];
    el.innerHTML =
      '<h2 class="sdc-title" id="sd-consent-t">' + t.title + '</h2>' +
      '<p class="sdc-text">' + t.description + ' <a href="/confidentialite#cookies">' + t.details + '</a></p>' +
      (draft
        ? '<fieldset class="sdc-options" aria-labelledby="sd-consent-t">' +
          '<label><input id="sdc-audience" type="checkbox"' + (draft.audience ? ' checked' : '') + '> ' + t.audience + '</label>' +
          '<label><input id="sdc-ads" type="checkbox"' + (draft.publicite ? ' checked' : '') + '> ' + t.ads + '</label>' +
          '<button type="button" class="sdc-btn" data-c="save">' + t.save + '</button></fieldset>' +
          '<p class="sdc-text sdc-note">' + t.mesure + ' ' + (gpc() ? t.gpc
            : '<button type="button" class="sdc-preferences" data-c="opposition" aria-pressed="' + (window.sdMesureOpposee() ? 'true' : 'false') + '">'
              + (window.sdMesureOpposee() ? t.reprendre : t.opposer) + '</button>') + '</p>'
        : '') +
      '<div class="sdc-actions">' +
        '<button type="button" class="sdc-btn" data-c="denied">' + t.refuse + '</button>' +
        '<button type="button" class="sdc-btn" data-c="granted">' + t.accept + '</button>' +
      '</div>' +
      (draft ? '' : '<button type="button" class="sdc-preferences" data-c="customise">' + t.customise + '</button>');
  }

  function showBanner(reopened) {
    var el = document.getElementById('sd-consent');
    if (!el) {
      injectStyle();
      el = document.createElement('section');
      el.id = 'sd-consent';
      el.setAttribute('aria-labelledby', 'sd-consent-t');
      el.addEventListener('click', function (event) {
        var button = event.target && event.target.closest && event.target.closest('[data-c]');
        if (!button) return;
        var action = button.getAttribute('data-c');
        if (action === 'customise') {
          render(el, { audience: allowed('audience'), publicite: allowed('publicite') });
          el.querySelector('#sdc-audience').focus();
        } else if (action === 'opposition') {
          // Droit d'opposition, distinct des accords : enregistré tout de suite, cases inchangées.
          var cases = { audience: el.querySelector('#sdc-audience').checked, publicite: el.querySelector('#sdc-ads').checked };
          window.sdMesureOpposer(!window.sdMesureOpposee());
          render(el, cases);
          var bouton = el.querySelector('[data-c=opposition]');
          if (bouton) bouton.focus();
        } else if (action === 'save') {
          save(el.querySelector('#sdc-audience').checked ? 'granted' : 'denied',
            el.querySelector('#sdc-ads').checked ? 'granted' : 'denied');
        } else if (validChoice(action)) {
          save(action, action);
        }
      });
      document.body.insertBefore(el, document.body.firstChild);
    }
    render(el, reopened ? { audience: allowed('audience'), publicite: allowed('publicite') } : null);
    if (reopened) el.querySelector('#sdc-audience').focus();
  }

  window.sdCookieSettings = function () {
    opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    if (document.body) showBanner(true);
  };
  window.addEventListener('sd:lang', function () {
    var el = document.getElementById('sd-consent');
    if (!el) return;
    var audienceInput = el.querySelector('#sdc-audience');
    render(el, audienceInput ? { audience: audienceInput.checked, publicite: el.querySelector('#sdc-ads').checked } : null);
  });
  window.addEventListener('storage', function (event) {
    if (event.key !== STORE_KEY && event.key !== null) return;
    updateChoice(readChoice());
    var banner = document.getElementById('sd-consent');
    if (banner) render(banner, banner.querySelector('#sdc-audience') ? {
      audience: allowed('audience'), publicite: allowed('publicite')
    } : null);
    else if (!choice && document.body) showBanner(false);
  });

  applyGoogleChoice();
  clearDeniedCookies();
  scheduleExpiry();
  if (!choice) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { if (!choice) showBanner(false); });
    } else showBanner(false);
  }
})();
