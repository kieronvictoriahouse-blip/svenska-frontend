/* ═══════════════════════════════════════════════════════════════
   ARRIVAGE — la carte « nouveautés et retours en stock »

   Chargé par app.js sur toutes les pages. Lit /api/arrivage (rempli tout
   seul par les tickets de caisse et les réceptions du back-office) et
   montre, en bas à gauche, les produits rentrés : nouveautés et retours.

   — S'ouvre une fois par arrivage et par visiteur (localStorage
     sd_arrivage_vu = clé de l'arrivage), après le choix cookies, sans
     prendre le focus ni bloquer la page.
   — Fermée, elle se range en onglet « Nouvel arrivage · N » pour la
     session ; le petit × de l'onglet la fait disparaître.
   — Rien sur le panier ni la confirmation de commande.
   — Noms, photos et prix viennent du catalogue déjà chargé
     (window.PRODUCTS) ; un produit reparti à zéro sort de la liste.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window._sdArrivage) return; window._sdArrivage = true;
  if (/\/(panier|success|succes|compte)(\.html)?\/?$/i.test(location.pathname)) return;

  var VU = 'sd_arrivage_vu', ETAT = 'sd_arrivage_etat';
  var data = null, items = [], root = null, built = false, timer = null;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function ssGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  function T(fr, en, sv) { return typeof _sdT === 'function' ? _sdT(fr, en, sv) : fr; }
  function esc(s) { return typeof _sdAttr === 'function' ? _sdAttr(s) : String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function lang() { return typeof LANG === 'string' ? LANG : 'fr'; }

  var reduit = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── Données ─────────────────────────────────────────────────── */
  function api() { return (window.SD_SITE && SD_SITE.api) || window.SD_API_URL || 'https://admin.swedishcravings.fr'; }

  function charger() {
    fetch(api() + '/api/arrivage', { credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        var a = d && d.arrivage;
        if (!a || !a.cle || !a.produits || !a.produits.length) return;
        data = a;
        if (ssGet(ETAT) === 'off:' + a.cle) return;      // onglet retiré cette session
        preparer();
      })
      .catch(function () {});
  }

  /* Catalogue prêt ? (sd-api-client.js le charge après app.js) */
  function catalogue() { return Array.isArray(window.PRODUCTS) && window.PRODUCTS.length ? window.PRODUCTS : null; }

  function relier() {
    var cat = catalogue(); if (!cat || !data) return [];
    var parId = {};
    cat.forEach(function (p) { parId[String(p.uuid || p.id)] = p; });
    return data.produits.map(function (x) {
      var p = parId[String(x.id)];
      if (!p || !p.photo) return null;
      if (typeof sdIsOut === 'function' && sdIsOut(p)) return null;
      return { p: p, type: x.type === 'retour' ? 'retour' : 'nouveau' };
    }).filter(Boolean);
  }

  function preparer() {
    if (catalogue()) return lancer();
    window.addEventListener('sdapi:ready', function once() {
      if (!catalogue()) return;
      window.removeEventListener('sdapi:ready', once);
      lancer();
    });
  }

  /* ── Quand se montrer ─────────────────────────────────────────── */
  /* Téléphone (même seuil que la feuille de style) : la carte ne s'ouvre
     jamais d'elle-même, elle masquait la grille et les prix (CCRB 13/12) ;
     seul l'onglet apparaît. Sur une fiche produit, rien : l'onglet
     couvrait le prix au premier écran. */
  function petitEcran() { return !!(window.matchMedia && matchMedia('(max-width: 767px)').matches); }
  function ficheMobile() { return /\/produit(?:\.html|\/|$)/i.test(location.pathname) && petitEcran(); }

  function lancer() {
    items = relier();
    if (!items.length) return;
    if (ficheMobile()) return;
    var vu = lsGet(VU) === data.cle;
    var etat = ssGet(ETAT);
    if (vu && etat !== 'tab:' + data.cle) return;          // déjà vu lors d'une visite précédente
    construire();
    if (vu) montrerOnglet();
    else attendre(function () { if (petitEcran()) montrerOnglet(); else ouvrir(true); });
    window.addEventListener('sdapi:ready', rafraichir);     // prix et stock à jour
    window.addEventListener('sd:lang', function () { if (built) { remplir(); } });
  }

  /* Après le choix cookies, sans surcouche ouverte, page visible, et sur
     l'accueil une fois le premier écran passé : la carte cacherait le
     bouton du bandeau. Sans scroll, elle attendra la page suivante. */
  function attendre(fn) {
    (function tour() {
      var b = document.body.classList;
      var consent = typeof window.sdConsent !== 'function' || window.sdConsent() != null;
      var libre = !b.contains('sd-layer-open') && !b.contains('sd-hero-visible') && document.visibilityState !== 'hidden';
      if (consent && libre) {
        timer = setTimeout(function () {
          var b2 = document.body.classList;
          if (b2.contains('sd-layer-open') || b2.contains('sd-hero-visible')) return tour();
          fn();
        }, 1400);
        return;
      }
      timer = setTimeout(tour, 500);
    })();
  }

  /* ── Rendu ────────────────────────────────────────────────────── */
  var ICON_X = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="1" y1="1" x2="13" y2="13"/><line x1="13" y1="1" x2="1" y2="13"/></svg>';
  var ICON_X_SM = '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true" focusable="false"><line x1="1" y1="1" x2="9" y2="9"/><line x1="9" y1="1" x2="1" y2="9"/></svg>';
  var ICON_PLUS = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true" focusable="false"><line x1="7" y1="1" x2="7" y2="13"/><line x1="1" y1="7" x2="13" y2="7"/></svg>';
  var ICON_FLECHE = '<svg width="16" height="10" viewBox="0 0 16 10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><line x1="1" y1="5" x2="15" y2="5"/><polyline points="11 1 15 5 11 9"/></svg>';

  function feuilleDeStyle() {
    if (document.getElementById('sd-arrivage-css')) return;
    var l = document.createElement('link');
    l.id = 'sd-arrivage-css'; l.rel = 'stylesheet'; l.href = '/css/sd-arrivage.css?v=1';
    document.head.appendChild(l);
  }

  function construire() {
    if (built) return; built = true;
    feuilleDeStyle();
    root = document.createElement('div');
    root.id = 'sd-arrivage';
    root.className = 'sda';
    root.innerHTML =
      '<section class="sda-card" id="sda-card" role="region" aria-labelledby="sda-title" hidden>'
      + '<h2 class="sda-title" id="sda-title" tabindex="-1"></h2>'
      + '<p class="sda-lead"></p>'
      + '<ul class="sda-rail" role="list"></ul>'
      + '<a class="sda-all" href="/boutique"></a>'
      + '<button type="button" class="sda-close"></button>'
      + '</section>'
      + '<div class="sda-tab" hidden>'
      + '<button type="button" class="sda-tab-open" aria-controls="sda-card" aria-expanded="false"></button>'
      + '<button type="button" class="sda-tab-x"></button>'
      + '</div>';
    document.body.appendChild(root);
    remplir();

    root.querySelector('.sda-close').addEventListener('click', function () { replier(true); });
    root.querySelector('.sda-tab-open').addEventListener('click', function () { ouvrir(false, true); });
    root.querySelector('.sda-tab-x').addEventListener('click', retirer);
    root.querySelector('.sda-rail').addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-sda-add]');
      if (!b) return;
      e.preventDefault();
      if (typeof addToCart !== 'function') return;
      addToCart(b.getAttribute('data-sda-add'));
      /* La boutique tient son propre panier à l'écran : elle se relit sur
         cet événement (comme pour un ajout fait dans un autre onglet). */
      try { window.dispatchEvent(new StorageEvent('storage', { key: 'sd_cart' })); } catch (x) {}
    });
    /* Échap, focus dans la carte : on la range (le panier, au-dessus, garde la priorité) */
    root.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !root.querySelector('.sda-card').contains(document.activeElement)) return;
      if (typeof _sdTopLayer === 'function' && _sdTopLayer()) return;
      e.preventDefault(); replier(true);
    });
  }

  function dateCourte() {
    var l = lang();
    try {
      return new Date(data.date).toLocaleDateString(l === 'sv' ? 'sv-SE' : l === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' });
    } catch (e) { return ''; }
  }

  /* « Deux nouveautés et deux retours en stock. » */
  function chapeau() {
    var n = items.filter(function (x) { return x.type === 'nouveau'; }).length;
    var r = items.length - n;
    var l = lang();
    var M = {
      fr: { N: ['', 'Une', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six', 'Sept', 'Huit'], m: ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit'], M: ['', 'Un', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six', 'Sept', 'Huit'] },
      en: { N: ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'], m: ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'] },
      sv: { N: ['', 'En', 'Två', 'Tre', 'Fyra', 'Fem', 'Sex', 'Sju', 'Åtta'], m: ['', 'en', 'två', 'tre', 'fyra', 'fem', 'sex', 'sju', 'åtta'] }
    }[l] || null;
    var w = function (arr, k) { return (M && arr[k]) || String(k); };
    if (l === 'en') {
      if (n && r) return w(M.N, n) + ' new ' + (n > 1 ? 'arrivals' : 'arrival') + ' and ' + w(M.m, r) + ' ' + (r > 1 ? 'products' : 'product') + ' back in stock.';
      if (n) return w(M.N, n) + ' new ' + (n > 1 ? 'arrivals' : 'arrival') + ' on the shelf.';
      return w(M.N, r) + ' ' + (r > 1 ? 'products' : 'product') + ' back in stock.';
    }
    if (l === 'sv') {
      if (n && r) return w(M.N, n) + ' ' + (n > 1 ? 'nyheter' : 'nyhet') + ' och ' + w(M.m, r) + ' ' + (r > 1 ? 'produkter' : 'produkt') + ' tillbaka i lager.';
      if (n) return w(M.N, n) + ' ' + (n > 1 ? 'nyheter' : 'nyhet') + ' på hyllan.';
      return w(M.N, r) + ' ' + (r > 1 ? 'produkter' : 'produkt') + ' tillbaka i lager.';
    }
    if (n && r) return w(M.N, n) + ' ' + (n > 1 ? 'nouveautés' : 'nouveauté') + ' et ' + w(M.m, r) + ' ' + (r > 1 ? 'retours' : 'retour') + ' en stock.';
    if (n) return w(M.N, n) + ' ' + (n > 1 ? 'nouveautés' : 'nouveauté') + ' en rayon.';
    return w(M.M, r) + ' ' + (r > 1 ? 'produits de retour' : 'produit de retour') + ' en stock.';
  }

  /* « Daim Minis – mini Daim emballés… » → « Daim Minis » */
  function nomCourt(p) {
    var n = (p.name && (p.name[lang()] || p.name.fr)) || '';
    var c = n.split(/\s+[–—-]\s+/)[0];
    return c.length >= 4 ? c : n;
  }

  function tuile(x, i) {
    var p = x.p, id = String(p.uuid || p.id), nom = nomCourt(p);
    var promo = !!(window.SDPrice && SDPrice.active && SDPrice.active(p));
    var prix = typeof fmtPrice === 'function'
      ? (promo ? '<span class="sda-old">' + fmtPrice(p.price || 0) + '</span> <span class="sda-sale">' + fmtPrice(SDPrice.effective(p.price, p)) + '</span>' : fmtPrice(p.price || 0))
      : '';
    var img = typeof sdThumb === 'function' ? sdThumb(p.photo, 300) : p.photo;
    var badge = x.type === 'retour' ? T('De retour', 'Back', 'Tillbaka') : T('Nouveau', 'New', 'Nyhet');
    var url = typeof sdProductUrl === 'function' ? sdProductUrl(p) : '/boutique';
    var add = T('Ajouter au panier : ', 'Add to cart: ', 'Lägg i korgen: ') + nom;
    return '<li class="sda-item" style="--i:' + i + '">'
      + '<div class="sda-img"><img src="' + esc(img) + '" alt="" width="300" height="300" loading="lazy" decoding="async">'
      + '<span class="sda-badge sda-badge--' + x.type + '">' + esc(badge) + '</span>'
      + '<button type="button" class="sda-add" data-sda-add="' + esc(id) + '" aria-label="' + esc(add) + '">' + ICON_PLUS + '</button></div>'
      + '<a class="sda-link" href="' + esc(url) + '">' + esc(nom) + '</a>'
      + '<span class="sda-price">' + prix + '</span>'
      + '</li>';
  }

  function remplir() {
    if (!root) return;
    var c = root.querySelector('.sda-card');
    var d = dateCourte();
    var l = lang();
    var titre = l === 'en' ? 'New in, <em>' + esc(d) + '</em>'
      : l === 'sv' ? 'Nyinkommet <em>' + esc(d) + '</em>'
      : 'L’arrivage du <em>' + esc(d) + '</em>';
    c.querySelector('.sda-title').innerHTML = titre;
    c.querySelector('.sda-lead').textContent = chapeau();
    c.querySelector('.sda-rail').innerHTML = items.map(tuile).join('');
    c.querySelector('.sda-rail').setAttribute('aria-label', T('Produits de l’arrivage', 'Products in this delivery', 'Produkter i leveransen'));
    var all = c.querySelector('.sda-all');
    all.innerHTML = '<span>' + esc(T('Toute la boutique', 'The whole shop', 'Hela butiken')) + '</span>' + ICON_FLECHE;
    var x = c.querySelector('.sda-close');
    x.innerHTML = ICON_X;
    x.setAttribute('aria-label', T('Fermer l’arrivage', 'Close new arrivals', 'Stäng nyinkommet'));

    var o = root.querySelector('.sda-tab-open');
    var vignettes = items.slice(0, 3).map(function (it) {
      return '<img src="' + esc(typeof sdThumb === 'function' ? sdThumb(it.p.photo, 100) : it.p.photo) + '" alt="" width="28" height="28" decoding="async">';
    }).join('');
    o.innerHTML = '<span class="sda-tab-pics" aria-hidden="true">' + vignettes + '</span>'
      + '<span class="sda-tab-txt">' + esc(T('Nouvel arrivage', 'New in', 'Nyinkommet')) + '<span class="sda-tab-n"> · ' + items.length + '</span></span>';
    o.setAttribute('aria-label', T('Voir le nouvel arrivage, ', 'See what’s new in, ', 'Visa nyinkommet, ') + items.length + ' ' + T('produits', 'products', 'produkter'));
    var tx = root.querySelector('.sda-tab-x');
    tx.innerHTML = ICON_X_SM;
    tx.setAttribute('aria-label', T('Masquer l’onglet de l’arrivage', 'Hide the new arrivals tab', 'Dölj fliken för nyinkommet'));
  }

  /* Catalogue rechargé (cache puis réseau) : on ne redessine que si la
     liste ou un prix a changé, pour ne pas perdre le focus ni le défilement. */
  function signature(list) { return list.map(function (x) { return (x.p.uuid || x.p.id) + ':' + x.p.price + ':' + (window.SDPrice && SDPrice.active && SDPrice.active(x.p) ? 1 : 0); }).join('|'); }
  function rafraichir() {
    if (!built || !root) return;
    var avant = signature(items);
    items = relier();
    if (!items.length) { root.remove(); root = null; document.body.classList.remove('sd-arrivage-open'); built = false; return; }
    if (signature(items) !== avant) remplir();
  }

  /* ── États : carte ouverte, onglet, rien ──────────────────────── */
  function ouvrir(auto, focus) {
    if (!root) return;
    var c = root.querySelector('.sda-card'), t = root.querySelector('.sda-tab');
    t.hidden = true;
    root.querySelector('.sda-tab-open').setAttribute('aria-expanded', 'true');
    c.hidden = false;
    document.body.classList.add('sd-arrivage-open');
    if (!reduit) { c.classList.remove('is-in'); void c.offsetWidth; }
    c.classList.add('is-in');
    if (auto) { lsSet(VU, data.cle); ssSet(ETAT, 'tab:' + data.cle); }
    if (focus) setTimeout(function () { var h = c.querySelector('.sda-title'); if (h) h.focus({ preventScroll: true }); }, 30);
  }

  function replier(rendreFocus) {
    if (!root) return;
    var c = root.querySelector('.sda-card'), t = root.querySelector('.sda-tab');
    var dedans = c.contains(document.activeElement);
    document.body.classList.remove('sd-arrivage-open');
    var fin = function () {
      c.hidden = true; c.classList.remove('is-out', 'is-in');
      montrerOnglet();
      if (rendreFocus && dedans) root.querySelector('.sda-tab-open').focus({ preventScroll: true });
    };
    if (reduit) return fin();
    c.classList.add('is-out');
    setTimeout(fin, 200);
  }

  function montrerOnglet() {
    if (!root) return;
    var t = root.querySelector('.sda-tab');
    root.querySelector('.sda-tab-open').setAttribute('aria-expanded', 'false');
    t.hidden = false;
    lsSet(VU, data.cle); ssSet(ETAT, 'tab:' + data.cle);
  }

  function retirer() {
    ssSet(ETAT, 'off:' + data.cle);
    clearTimeout(timer);
    var t = root.querySelector('.sda-tab');
    t.classList.add('is-out');
    setTimeout(function () { if (root) root.remove(); root = null; built = false; }, reduit ? 0 : 180);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', charger);
  else charger();
})();
