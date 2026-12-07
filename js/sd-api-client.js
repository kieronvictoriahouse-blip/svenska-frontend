/**
 * API Client Bridge v2
 * Connecte le front Netlify/Vercel au back-end Vercel
 */
(function () {
  if (window._sdApiInitialized) return;
  window._sdApiInitialized = true;

  const BASE = (window.SD_SITE && window.SD_SITE.api) || window.SD_API_URL || 'https://admin.swedishcravings.fr';
  /* Appels API via sdFetch (app.js) : ?boutique=<id> pour une autre vitrine ; fetch seul en repli */
  const apiFetch = (url, opts) => (window.sdFetch || fetch)(url, opts);

  /* ── Remise par article ─────────────────────────────────────────
     Miroir EXACT de src/lib/product-price.ts côté serveur. Le prix
     effectif est recalculé pour l'affichage et le panier ; le checkout
     serveur refait foi sur le montant facturé. Dates comparées en
     YYYY-MM-DD, bornes incluses (« du 10 au 12 » = 10, 11 et 12). */
  window.SDPrice = window.SDPrice || {
    /* Jour de PARIS, comme le serveur (src/lib/product-price.ts) et _sdToday
       d'app.js : en UTC, une promo « jusqu'au 31 » courait le 1er jusqu'à 1-2 h. */
    _today() {
      try { return new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' }); }
      catch (e) { return new Date().toISOString().slice(0, 10); }
    },
    active(p, today) {
      if (!p) return false;
      const type = p.discountType || p.discount_type;
      if (type !== 'percent' && type !== 'fixed') return false;
      const val = parseFloat(p.discountValue != null ? p.discountValue : p.discount_value);
      if (!(val > 0)) return false;
      const t = today || this._today();
      const s = String(p.discountStart || p.discount_start || '').slice(0, 10);
      const e = String(p.discountEnd || p.discount_end || '').slice(0, 10);
      if (s && t < s) return false;
      if (e && t > e) return false;
      return true;
    },
    // Prix TTC après remise pour un prix de base donné (produit OU variante).
    effective(base, p, today) {
      const b = parseFloat(base) || 0;
      if (!this.active(p, today)) return Math.round(b * 100) / 100;
      const type = p.discountType || p.discount_type;
      const val = parseFloat(p.discountValue != null ? p.discountValue : p.discount_value);
      const out = type === 'percent' ? b * (1 - val / 100) : b - val;
      return Math.max(0, Math.round(out * 100) / 100);
    },
  };

  // sessionStorage cache — produits + CMS + white-label, évite tout flash entre pages
  const CACHE_KEY = 'sd_full_v1';
  const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

  function tryCache() {
    try {
      const raw = sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const { ts, products, cms, wl } = JSON.parse(raw);
      if (Date.now() - ts > CACHE_TTL) return null;
      return { products, cms: cms || null, wl: wl || null };
    } catch { return null; }
  }

  function setCache(products, cms, wl) {
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), products, cms: cms || null, wl: wl || null })); } catch { }
  }

  function productFingerprint(arr) {
    return (arr || []).map(p => p.uuid || p.id).sort().join(',');
  }

  const CAT_EMOJI = {
    'Épices': '🌶️', 'Flocons & Céréales': '🌾', 'Baies séchées': '🫐',
    'Sucres & Sirops': '🍯', 'Thés & Tisanes': '🫖', 'Farines & Graines': '🌻',
    'Mélanges': '🎄', 'Chips & Snacks': '🍟', 'Basics suédois': '🇸🇪',
    'Confiseries': '🍬', 'Fika & Boulangerie': '🧁'
  };

  // Noms DB → clé attendue par le front (au cas où la DB utilise des noms légèrement différents)
  const CAT_NORMALIZE = {
    'epices': 'Épices', 'épices': 'Épices', 'epices & aromates': 'Épices', 'épices & aromates': 'Épices',
    'chips & snacks': 'Chips & Snacks', 'snacks-chips': 'Chips & Snacks', 'snacks & chips': 'Chips & Snacks',
    'confiseries': 'Confiseries', 'konfektyr': 'Confiseries',
    'basics suédois': 'Basics suédois', 'svenska baser': 'Basics suédois',
    'fika & boulangerie': 'Fika & Boulangerie', 'fika & bakning': 'Fika & Boulangerie',
    'mélanges': 'Mélanges', 'mélanges suédois': 'Mélanges', 'blandningar': 'Mélanges',
    'thés & tisanes': 'Thés & Tisanes', 'tés & tisanes': 'Thés & Tisanes',
    'baies séchées': 'Baies séchées',
    'flocons & céréales': 'Flocons & Céréales',
    'farines & graines': 'Farines & Graines',
    'sucres & sirops': 'Sucres & Sirops',
  };

  function normalizeCat(raw) {
    if (!raw) return '';
    return CAT_NORMALIZE[raw.toLowerCase()] || raw;
  }

  function guessCatFromName(nameFr) {
    const n = (nameFr || '').toLowerCase();
    if (n.includes('chips') || n.includes('olw') || n.includes('snack')) return 'Chips & Snacks';
    if (n.includes('daim') || n.includes('bilar') || n.includes('fish') || n.includes('lakrits') || n.includes('skipper')) return 'Confiseries';
    if (n.includes('kanelbulle') || n.includes('semla') || n.includes('chokladboll') || n.includes('vaniljsocker') || n.includes('kardemummabulle')) return 'Fika & Boulangerie';
    if (n.includes('kanel') || n.includes('kardemumma') || n.includes('glögg') || n.includes('dill') || n.includes('peppar') || n.includes('santa maria') || n.includes('allkrydda') || n.includes('kebab') || n.includes('anis')) return 'Épices';
    if (n.includes('lingon') || n.includes('fläder') || n.includes('nypon') || n.includes('sureau')) return 'Baies séchées';
    if (n.includes('te ') || n.includes('tisane') || n.includes('skogste') || n.includes('örtte')) return 'Thés & Tisanes';
    if (n.includes('pärlsocker') || n.includes('sirap') || n.includes('farin')) return 'Sucres & Sirops';
    if (n.includes('havregryn') || n.includes('müsli') || n.includes('musli') || n.includes('flingor')) return 'Flocons & Céréales';
    if (n.includes('mjöl') || n.includes('vallmo') || n.includes('lin') || n.includes('pumpa')) return 'Farines & Graines';
    if (n.includes('lussekatt') || n.includes('midsommar') || n.includes('blandning')) return 'Mélanges';
    if (n.includes('wasa') || n.includes('kaviar') || n.includes('kavring') || n.includes('lingonsylt')) return 'Basics suédois';
    return '';
  }

  function mapProduct(p) {
    // Catégorie : DB join → normalisation → devinette par nom
    const rawCat =
      p.categories?.name_fr ||
      p.category?.name_fr ||
      p.cat_name || p.cat || '';
    const cat = normalizeCat(rawCat) || guessCatFromName(p.name_fr) || 'Épices';

    // Catégorie RÉELLE de la base (source de vérité du catalogue « front = admin »).
    // On garde le nom exact saisi en admin + le slug + l'ordre, dans les 3 langues.
    const _cRaw = p.categories || p.category || null;
    const category = _cRaw ? {
      fr:   _cRaw.name_fr || rawCat,
      sv:   _cRaw.name_sv || _cRaw.name_fr || rawCat,
      en:   _cRaw.name_en || _cRaw.name_fr || rawCat,
      slug: _cRaw.slug || '',
      sort: (typeof _cRaw.sort_order === 'number' ? _cRaw.sort_order : 999)
    } : null;

    // Variants : normalise le format DB → {label, price}
    const variants = (p.product_variants || p.variants || [])
      .filter(v => v && v.price != null)
      .map(v => ({ label: v.label || p.weight || '', price: parseFloat(v.price) }));

    // Champ multilingue : on construit l'objet dès qu'AU MOINS une langue est remplie,
    // et on comble les langues vides par le français (puis anglais, puis suédois).
    // Évite le bug où un produit sans traduction suédoise perdait aussi son nom français.
    const ml = (sv, fr, en, fallback) => {
      sv = sv || ''; fr = fr || ''; en = en || '';
      if (!sv && !fr && !en) return fallback || { sv: '', fr: '', en: '' };
      const base = fr || en || sv;
      return { sv: sv || base, fr: fr || base, en: en || base };
    };

    // Sert les images du Storage Supabase via le domaine du site (/media/…)
    // pour que le CDN Vercel + le cache navigateur absorbent les vues répétées
    // (réduit fortement le « Cached Egress » Supabase). Voir rewrite dans vercel.json.
    const SUPA_MEDIA = /^https?:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/svenska-media\//i;
    const mediaUrl = (u) => (typeof u === 'string' ? u.replace(SUPA_MEDIA, '/media/') : u);

    /* Remise : celle du produit d'abord, sinon celle de sa catégorie
       (migration 052) — même précédence que resolveDiscount() côté serveur.
       Sans cela, une promo « −10 % sur les bonbons » n'apparaissait qu'au
       paiement, et le flux Shopping annonçait un prix que la fiche taisait. */
    const own = { discountType: p.discount_type, discountValue: p.discount_value, discountStart: p.discount_start, discountEnd: p.discount_end };
    const cd = _cRaw || {};
    const catDisc = { discountType: cd.discount_type, discountValue: cd.discount_value, discountStart: cd.discount_start, discountEnd: cd.discount_end };
    const disc = (!window.SDPrice.active(own) && window.SDPrice.active(catDisc)) ? catDisc : own;

    return {
      id:          p.sort_order || p.id,
      uuid:        p.id,
      cat,
      category,
      emoji:       CAT_EMOJI[cat] || '🛒',
      badge:       p.badge || '',
      rating:      parseFloat(p.rating) || 4.5,
      reviews:     p.reviews_count || 0,
      photo:       mediaUrl(p.image_url || p.photo || ''),
      extra_images: Array.isArray(p.extra_images) ? p.extra_images.map(mediaUrl) : undefined,
      name:        ml(p.name_sv, p.name_fr, p.name_en, p.name),
      subtitle:    ml(p.subtitle_sv, p.subtitle_fr, p.subtitle_en, p.subtitle),
      origin:      ml(p.origin_sv, p.origin_fr, p.origin_en, p.origin),
      desc:        ml(p.desc_sv, p.desc_fr, p.desc_en, p.desc),
      usage:       ml(p.usage_sv, p.usage_fr, p.usage_en, p.usage),
      ingredients: ml(p.ingredients_sv, p.ingredients_fr, p.ingredients_en, p.ingredients),
      storage:     ml(p.storage_sv, p.storage_fr, p.storage_en, p.storage),
      price:       parseFloat(p.price) || 0,
      // Remise par article (migration 049) — champs bruts ; le prix effectif
      // se calcule via window.SDPrice.effective() (gère aussi les variantes).
      discountType:  disc.discountType || null,
      discountValue: disc.discountValue != null ? parseFloat(disc.discountValue) : null,
      discountStart: disc.discountStart || null,
      discountEnd:   disc.discountEnd || null,
      weight:      p.weight || '',
      // Quantités calculées par la base (migration 20261207200000), lues par
      // sdNet / sdNetLabel / sdUnitPrice (app.js). Jamais le poids brut.
      quantite_nette:         p.quantite_nette ?? null,
      quantite_unite:         p.quantite_unite ?? null,
      quantite_origine:       p.quantite_origine ?? null,
      quantite_prix_unitaire: p.quantite_prix_unitaire ?? null,
      prix_unitaire_motif:    p.prix_unitaire_motif ?? null,
      // Informations obligatoires avant achat (règlement 1169/2011, art. 9 et 14)
      allergens:   ml(p.allergens_sv, p.allergens_fr, p.allergens_en, p.allergens),
      nutrition:   (p.nutrition && typeof p.nutrition === 'object') ? p.nutrition : {},
      manufacturer: p.manufacturer || '',
      ean:         p.ean || '',
      // Box (migration 054) : ce qu'il y a dedans
      lotContenu:  Array.isArray(p.lot_contenu) ? p.lot_contenu : [],
      bundleItems: Array.isArray(p.bundle_items) ? p.bundle_items : [],
      tags:        Array.isArray(p.tags) ? p.tags : [],
      variants,
      bestseller:  !!(p.is_bestseller ?? p.bestseller),
      isNew:       !!(p.is_new ?? p.isNew),
      stock:       typeof p.stock === 'number' ? p.stock : null,
      trackStock:  !!(p.track_stock),
      pickup_only: !!(p.pickup_only),
      // Produit frais (migration 070) : Chronopost à domicile ou retrait, jamais en point relais
      frais:       !!(p.frais),
      // Pré-commande (migration 065) : vendable sans stock jusqu'à preorderEnd (incluse)
      preorder:     !!p.preorder,
      preorderShip: p.preorder_ship_date || null,
      preorderEnd:  p.preorder_end || null,
      createdAt:   p.created_at || null,
      // Adresse figée en base (produits.slug) : un renommage ne change plus l'URL
      slug:        typeof p.slug === 'string' ? p.slug : '',
    };
  }

  const SDApi = {
    async getProducts(params = {}, options) {
      const qs = new URLSearchParams(params).toString();
      const res = await apiFetch(`${BASE}/api/products${qs ? '?' + qs : ''}`, options);
      if (!res.ok) throw new Error('API error ' + res.status);
      const data = await res.json();
      return Array.isArray(data) ? data : (data.products || data.data || []);
    },
    async getProduct(id) {
      const res = await apiFetch(`${BASE}/api/products/${id}`);
      if (!res.ok) throw new Error('API error ' + res.status);
      return res.json();
    },
    async getCategories() {
      const res = await apiFetch(`${BASE}/api/categories`);
      if (!res.ok) throw new Error('API error ' + res.status);
      return res.json();
    },
    async getHomepage() {
      const res = await apiFetch(`${BASE}/api/homepage`);
      if (!res.ok) throw new Error('API error ' + res.status);
      return res.json();
    },
    async getCms(options) {
      const res = await apiFetch(`${BASE}/api/cms`, options);
      if (!res.ok) throw new Error('API error ' + res.status);
      return res.json();
    },
    async getWhiteLabel(options) {
      const res = await apiFetch(`${BASE}/api/white-label`, options);
      if (!res.ok) throw new Error('API error ' + res.status);
      return res.json();
    },
    async login(email, password) {
      const res = await apiFetch(`${BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) throw new Error('Login failed');
      return res.json();
    },
  };

  window.SDApi = SDApi;
  window.SDApi.isReady = false;
  window.SDApi.BASE = BASE;
  // Même mise en forme partout (boutique, fiche, panier) : la fiche ne refait plus la sienne.
  window.SDApi.mapProduct = mapProduct;

  function applyWhiteLabel(cfg) {
    if (!cfg || !cfg.id) return; // config vide = pas de white-label configuré
    try { localStorage.setItem('sd_wl_v1', JSON.stringify(cfg)); } catch {}
    const root = document.documentElement;

    // Couleurs → variables CSS
    if (cfg.color_primary) {
      root.style.setProperty('--heather', cfg.color_primary);
      // Variantes dérivées (légèrement plus claires)
      root.style.setProperty('--heather-mid', cfg.color_primary + 'CC');
    }
    if (cfg.color_secondary) {
      root.style.setProperty('--lingon', cfg.color_secondary);
      root.style.setProperty('--lingon-mid', cfg.color_secondary + 'CC');
    }
    if (cfg.color_bg)   root.style.setProperty('--cream', cfg.color_bg);
    if (cfg.color_text) root.style.setProperty('--midnight', cfg.color_text);

    // Polices → injection d'un <style>
    if (cfg.font_display || cfg.font_body || cfg.font_ui) {
      const fonts = [cfg.font_display, cfg.font_body, cfg.font_ui].filter(Boolean);
      const googleUrl = 'https://fonts.googleapis.com/css2?family=' +
        fonts.map(f => f.replace(/ /g, '+') + ':wght@300;400;600').join('&family=') + '&display=swap';
      if (!document.querySelector(`link[href="${googleUrl}"]`)) {
        const link = document.createElement('link');
        link.rel = 'stylesheet'; link.href = googleUrl;
        document.head.appendChild(link);
      }
      if (cfg.font_display) root.style.setProperty('--font-display', `'${cfg.font_display}', Georgia, serif`);
      if (cfg.font_body)    root.style.setProperty('--font-body', `'${cfg.font_body}', Georgia, serif`);
      if (cfg.font_ui)      root.style.setProperty('--font-ui', `'${cfg.font_ui}', sans-serif`);
    }

    // Mise à jour SD_WL + re-rendu header/footer
    if (typeof window.SD_WL !== 'undefined') {
      var _n = cfg.site_name || window.SD_WL.brand_name;
      window.SD_WL = {
        brand_name: _n,
        brand_tagline: cfg.site_slogan || window.SD_WL.brand_tagline,
        contact_email: cfg.email || window.SD_WL.contact_email,
        instagram: cfg.instagram !== undefined ? cfg.instagram : window.SD_WL.instagram,
        facebook: cfg.facebook !== undefined ? cfg.facebook : window.SD_WL.facebook,
        pinterest: cfg.pinterest !== undefined ? cfg.pinterest : window.SD_WL.pinterest,
        free_shipping_threshold: cfg.free_shipping_threshold || window.SD_WL.free_shipping_threshold,
        announcement: {
          sv: cfg.announcement_sv || window.SD_WL.announcement.sv,
          fr: cfg.announcement_fr || window.SD_WL.announcement.fr,
          en: cfg.announcement_en || window.SD_WL.announcement.en,
        },
        footer_desc: {
          sv: cfg.footer_desc_sv || window.SD_WL.footer_desc.sv,
          fr: cfg.footer_desc_fr || window.SD_WL.footer_desc.fr,
          en: cfg.footer_desc_en || window.SD_WL.footer_desc.en,
        },
        footer_tagline: {
          sv: cfg.footer_tagline_sv || window.SD_WL.footer_tagline.sv,
          fr: cfg.footer_tagline_fr || window.SD_WL.footer_tagline.fr,
          en: cfg.footer_tagline_en || window.SD_WL.footer_tagline.en,
        },
        copyright: {
          sv: '© 2026 ' + _n + ' · Alla rättigheter förbehållna',
          fr: '© 2026 ' + _n + ' · Tous droits réservés',
          en: '© 2026 ' + _n + ' · All rights reserved',
        },
      };
      if (typeof renderHeader === 'function') {
        var _hr = document.getElementById('header-root');
        if (_hr) {
          _hr.innerHTML = renderHeader(window._activePage || '');
          if (typeof updateCartBadge === 'function') updateCartBadge();
          _hr.classList.add('wl-ready');
        }
        var _fr = document.getElementById('footer-root');
        if (_fr) { _fr.innerHTML = renderFooter(); _fr.classList.add('wl-ready'); }
        if (typeof setLang === 'function') setLang(window.LANG || localStorage.getItem('sd_lang') || (window.SD_SITE && window.SD_SITE.defaultLang) || 'fr');
      }
    }

    // Mise à jour <title> et balises meta Open Graph / Twitter
    var _siteName = cfg.site_name;
    if (_siteName) {
      var _curSN = document.querySelector('meta[property="og:site_name"]');
      var _oldBrand = _curSN ? (_curSN.getAttribute('content') || '') : '';
      /* Sans og:site_name, _oldBrand est vide : replace('', nom) collait le nom
         devant le titre (« Swedish CravingsRecettes… »). */
      if (_oldBrand && _oldBrand !== _siteName) {
        document.title = document.title.replace(_oldBrand, _siteName);
      }
      var _qm = function(s) { return document.querySelector(s); };
      var _me;
      _me = _qm('meta[property="og:title"]');
      if (_me && _oldBrand) _me.setAttribute('content', (_me.getAttribute('content') || '').replace(_oldBrand, _siteName));
      if (_curSN) _curSN.setAttribute('content', _siteName);
      _me = _qm('meta[name="twitter:title"]');
      if (_me && _oldBrand) _me.setAttribute('content', (_me.getAttribute('content') || '').replace(_oldBrand, _siteName));
      _me = _qm('meta[property="og:url"]');
      if (_me) _me.setAttribute('content', location.href);
      /* Seul le bloc qui décrit la boutique porte son nom. Viser « le premier
         JSON-LD de la page » renommait le Product des fiches (et l'ItemList
         de la boutique) en « Swedish Cravings » dans le DOM lu par Google. */
      document.querySelectorAll('script[type="application/ld+json"]').forEach(function(_jld) {
        try {
          var _d = JSON.parse(_jld.textContent);
          if (['OnlineStore', 'Store', 'GroceryStore', 'Organization', 'WebSite'].indexOf(_d['@type']) === -1) return;
          if (_d.name !== undefined) _d.name = _siteName;
          if (cfg.email && _d.email !== undefined) _d.email = cfg.email;
          if (_d.url !== undefined) _d.url = location.origin;
          _jld.textContent = JSON.stringify(_d);
        } catch(e) {}
      });
    }

    if (cfg.email) window._contactEmail = cfg.email;
    window.SDApi.whiteLabel = cfg;
    console.log('[SDApi] White-label appliqué :', cfg.site_name || '—');
  }

  async function readStorePart(load, deadline) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let timer;
    try {
      return await Promise.race([
        load({ signal: controller?.signal }),
        new Promise(resolve => {
          timer = setTimeout(() => {
            resolve(null);
            if (controller) controller.abort();
          }, deadline);
        }),
      ]);
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function initFromApi() {
    const cached = tryCache();
    if (cached) {
      if (cached.cms) { window.SDApi.cms = cached.cms; applyCms(cached.cms, true); }
      if (cached.wl) { applyWhiteLabel(cached.wl); if (typeof updateCartBadge === 'function') updateCartBadge(); }
      if (cached.products) {
        window.PRODUCTS = cached.products;
        window._SD_STATIC = cached.products;
        window.SDApi.isReady = true;
        window.SDApi.products = cached.products;
      }
      window.dispatchEvent(new CustomEvent('sdapi:ready', { detail: { products: cached.products, fromCache: true } }));
    }

    // Le catalogue doit pouvoir s'afficher même si un contenu d'habillage bloque.
    const cmsRequest = readStorePart(options => SDApi.getCms(options), 3000);
    const wlRequest = readStorePart(options => SDApi.getWhiteLabel(options), 3000);
    try {
      const productsData = await readStorePart(options => SDApi.getProducts({}, options), 7000);
      const mapped = (productsData && productsData.length > 0) ? productsData.map(mapProduct) : null;
      if (mapped) {
        window.PRODUCTS = mapped;
        window._SD_STATIC = mapped;
        window.SDApi.isReady = true;
        window.SDApi.products = mapped;

        // Populate sd_cart_products for any cart items missing product data
        try {
          var _cartKeys = Object.keys(JSON.parse(localStorage.getItem('sd_cart') || '{}'));
          var _cp = JSON.parse(localStorage.getItem('sd_cart_products') || '{}');
          var _dirty = false;
          _cartKeys.forEach(function(key) {
            var ri = key.indexOf('_'); var idStr = ri === -1 ? key : key.slice(0, ri);
            if (_cp[idStr]) return;
            var idInt = parseInt(idStr);
            var p = mapped.find(function(x) { return String(x.uuid || x.id) === idStr || (/^\d+$/.test(idStr) && x.id === idInt); });
            if (p) { _cp[idStr] = {name:p.name,photo:p.photo,price:p.price,weight:p.weight,variants:p.variants||[],preorder:!!p.preorder,preorderShip:p.preorderShip||null,preorderEnd:p.preorderEnd||null}; _dirty = true; }
          });
          if (_dirty) localStorage.setItem('sd_cart_products', JSON.stringify(_cp));
        } catch(e) {}

        if (!cached || productFingerprint(cached.products) !== productFingerprint(mapped)) {
          window.dispatchEvent(new CustomEvent('sdapi:ready', { detail: { products: mapped } }));
        }
      } else if (!cached) {
        window.dispatchEvent(new CustomEvent('sdapi:ready', { detail: { fallback: true } }));
      }

      const [cmsData, wlData] = await Promise.all([cmsRequest, wlRequest]);
      const cms = cmsData?.cms ? Object.fromEntries(cmsData.cms.map(i => [i.key, i])) : null;
      const wl = wlData?.config || null;
      const cmsChanged = !!cms && JSON.stringify(cached?.cms) !== JSON.stringify(cms);
      const wlChanged = !!wl && JSON.stringify(cached?.wl) !== JSON.stringify(wl);
      if (cms) { window.SDApi.cms = cms; applyCms(cms); }
      if (wl && wlChanged) { applyWhiteLabel(wl); if (typeof updateCartBadge === 'function') updateCartBadge(); }
      else if (wl) { window.SDApi.whiteLabel = wl; }
      setCache(mapped || cached?.products || [], cms || cached?.cms, wl || cached?.wl);
      if (cmsChanged || wlChanged) {
        window.dispatchEvent(new CustomEvent('sdapi:ready', { detail: { products: mapped || cached?.products } }));
      }
    } catch (e) {
      console.warn('[SDApi] Fallback sur données locales :', e.message);
      if (!cached && !window.SDApi.isReady) {
        window.dispatchEvent(new CustomEvent('sdapi:ready', { detail: { fallback: true } }));
      }
    } finally {
      var _hr = document.getElementById('header-root');
      var _fr = document.getElementById('footer-root');
      if (_hr && !_hr.classList.contains('wl-ready')) { if (typeof updateCartBadge === 'function') updateCartBadge(); _hr.classList.add('wl-ready'); }
      if (_fr && !_fr.classList.contains('wl-ready')) _fr.classList.add('wl-ready');
    }
  }

  function applyCms(cms, fromCache) {
    if (!fromCache) { try { localStorage.setItem('sd_cms_v1', JSON.stringify(cms)); } catch {} }
    try {
      const LANG = localStorage.getItem('sd_lang') || 'fr';
      const l = LANG === 'sv' ? 'value_sv' : LANG === 'en' ? 'value_en' : 'value_fr';
      if (cms.hero_title) {
        const h1 = document.querySelector('.hero h1');
        if (h1) {
          if (cms.hero_title[l]) h1.innerHTML = cms.hero_title[l];
          if (cms.hero_title.value_sv) h1.setAttribute('data-sv', cms.hero_title.value_sv);
          if (cms.hero_title.value_fr) h1.setAttribute('data-fr', cms.hero_title.value_fr);
          if (cms.hero_title.value_en) h1.setAttribute('data-en', cms.hero_title.value_en);
        }
      }
      if (cms.hero_subtitle) {
        const sub = document.querySelector('.hero-sub');
        if (sub) {
          if (cms.hero_subtitle[l]) sub.textContent = cms.hero_subtitle[l];
          if (cms.hero_subtitle.value_sv) sub.setAttribute('data-sv', cms.hero_subtitle.value_sv);
          if (cms.hero_subtitle.value_fr) sub.setAttribute('data-fr', cms.hero_subtitle.value_fr);
          if (cms.hero_subtitle.value_en) sub.setAttribute('data-en', cms.hero_subtitle.value_en);
        }
      }
      if (!fromCache) {
        if (cms.hero_image && cms.hero_image.value_fr) {
          const img = document.querySelector('.hero-media img');
          if (img) img.src = cms.hero_image.value_fr;
        }
        if (cms.editorial_image && cms.editorial_image.value_fr) {
          const img = document.querySelector('.ei-image img');
          if (img) img.src = cms.editorial_image.value_fr;
        }
        if (cms.feature_image && cms.feature_image.value_fr) {
          const img = document.querySelector('.feat-band-img img');
          if (img) img.src = cms.feature_image.value_fr;
        }
        if (cms.about_image && cms.about_image.value_fr) {
          const img = document.querySelector('.about-split-img img');
          if (img) img.src = cms.about_image.value_fr;
        }
      }
      /* Le bandeau de saison ne lit plus que les clés season_* (appliquées par
         index.html) : les anciennes clés feat_* le réécrivaient selon l'ordre
         de chargement, d'où un titre qui changeait d'une visite à l'autre. */
    } catch (e) { /* CMS apply silently fails */ }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initFromApi);
  } else {
    initFromApi();
  }
})();
