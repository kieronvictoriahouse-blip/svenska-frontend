/* Fiche produit (cœur commun) : déplacé tel quel de produit.html, même ordre
   d'exécution. Les pages produit/<slug>.html, générées depuis produit.html,
   chargent ce fichier au même endroit. Adresse du site, marque, devise et API
   viennent de SD_SITE (js/app.js) : valeurs Swedish Cravings par défaut. */
let pdpQtyVal = 1;
let selectedVariant = null;
let isWished = false;
let pdpProduct = null;
let _pdpFavId = null;

initPage('shop');

function onLangChange() { if (pdpProduct) renderPDP(pdpProduct); }

const _T = (fr, en, sv) => LANG === 'en' ? en : LANG === 'sv' ? sv : fr;
// Repli de langue : si le champ est vide dans la langue courante, on montre le français,
// puis l'anglais, puis le suédois — pour ne jamais laisser une zone vide sur la fiche.
const _pick = (o) => { if (!o || typeof o !== 'object') return o || ''; return o[LANG] || o.fr || o.en || o.sv || ''; };
const _abs = (u) => !u ? '' : /^https?:/.test(u) ? u : SD_SITE.siteUrl + (u.charAt(0) === '/' ? '' : '/') + u;

/* Mentions publiées sur la fiche : seulement celles utiles au client, dans
   sa langue. Les tags internes (box, cadeau, format:…) restent cachés. */
const TAG_LABELS = {
  'vegan': ['Vegan', 'Vegan', 'Vegansk'], 'vegetalien': ['Vegan', 'Vegan', 'Vegansk'],
  'vegetarien': ['Végétarien', 'Vegetarian', 'Vegetarisk'],
  'sans lactose': ['Sans lactose', 'Lactose free', 'Laktosfri'], 'laktosfri': ['Sans lactose', 'Lactose free', 'Laktosfri'],
  'sans gluten': ['Sans gluten', 'Gluten free', 'Glutenfri'], 'glutenfri': ['Sans gluten', 'Gluten free', 'Glutenfri'],
  'sans sucre': ['Sans sucre', 'Sugar free', 'Sockerfri'], 'sockerfri': ['Sans sucre', 'Sugar free', 'Sockerfri'],
  'bio': ['Bio', 'Organic', 'Ekologisk'], 'ekologisk': ['Bio', 'Organic', 'Ekologisk'],
  'sans huile de palme': ['Sans huile de palme', 'Palm oil free', 'Utan palmolja'],
};

function renderPDP(p) {
  const nouveau = !pdpProduct || String(pdpProduct.uuid || pdpProduct.id) !== String(p.uuid || p.id);
  pdpProduct = p;
  if (typeof sdTrackViewItem === 'function') sdTrackViewItem(p);
  const name = _pick(p.name);
  const _bn = (window.SD_WL && window.SD_WL.brand_name) || SD_SITE.brand;
  document.title = name + ' | ' + _bn;
  document.getElementById('bc-name').textContent = name;

  // Photo (servie par /media du site, jamais en direct par le stockage)
  const mainPhoto = document.getElementById('main-photo');
  const mainEmoji = document.getElementById('main-emoji');
  if (p.photo) {
    mainEmoji.style.display = 'none';
    mainPhoto.style.display = 'block';
    mainPhoto.alt = name;
    if (mainPhoto.getAttribute('src') !== p.photo && !(mainPhoto.src || '').endsWith(p.photo)) _pdpSetMain(p.photo);
    mainPhoto.onerror = function () {
      /* Version redimensionnée indisponible : on retombe sur l'original */
      if (mainPhoto.getAttribute('srcset')) { mainPhoto.removeAttribute('srcset'); return; }
      mainPhoto.style.display = 'none'; mainEmoji.style.display = 'block'; mainEmoji.textContent = name.charAt(0);
    };
  } else {
    mainPhoto.style.display = 'none';
    mainEmoji.style.display = 'block';
    mainEmoji.textContent = name.charAt(0);
  }

  const catLbl = (p.category && (p.category[LANG] || p.category.fr)) || CAT_LABELS[p.cat]?.[LANG] || p.cat || '';
  document.getElementById('pdp-cat').textContent = catLbl;
  _renderBreadcrumb(p, catLbl);

  // Pays d'origine réel (Finlande, Danemark…), plus « Suède » pour tout le monde
  const originEl = document.getElementById('gallery-origin');
  /* Une box est composée ici, d'origines mêlées : pas de pays sur la photo */
  const isBoxP = (p.tags || []).some(t => String(t).toLowerCase() === 'box');
  const originTxt = isBoxP ? _T('Box cadeau', 'Gift box', 'Presentlåda') : _pick(p.origin);
  const trustOrigin = document.getElementById('trust-origin');
  if (trustOrigin) trustOrigin.textContent = isBoxP
    ? _T('Composée et emballée à la main', 'Assembled and packed by hand', 'Ihopsatt och packad för hand')
    : _T('Importé depuis la Suède', 'Imported from Sweden', 'Importerat från Sverige');
  if (originEl) { originEl.textContent = originTxt; originEl.hidden = !originTxt; }

  document.getElementById('pdp-name').textContent = name;
  document.getElementById('pdp-sub').textContent = _pick(p.subtitle);
  document.getElementById('pdp-desc').textContent = _pick(p.desc);
  _renderBox(p);
  chargerAvis(p.uuid || p.id);

  // Quantité nette : « 16 × 21 g (336 g) » plutôt que « 21 g »
  const weightEl = document.getElementById('pdp-weight');
  const wTxt = _netLabel(p.weight);
  if (weightEl) { weightEl.textContent = wTxt; weightEl.style.display = wTxt ? '' : 'none'; }

  // Retrait uniquement (produit frais / non expédiable)
  const pickupNoteEl = document.getElementById('pdp-pickup-note');
  if (pickupNoteEl) {
    /* Produit frais (migration 070) : expédié, mais seulement à domicile en
       Chronopost, avec le supplément ; « retrait uniquement » l'emporte. */
    const _frais = !p.pickup_only && !!p.frais;
    pickupNoteEl.textContent = p.pickup_only ? _T(
      'Retrait à l’atelier uniquement : ce produit frais ne peut pas être expédié. Commandez-le en Click & Collect.',
      'Workshop pickup only: this fresh item cannot be shipped. Order it via Click & Collect.',
      'Endast upphämtning i ateljén: denna färskvara kan inte skickas. Beställ via Click & Collect.')
      : _frais ? _T(
      'Produit frais : livré à domicile par Chronopost en 24 h après l’expédition (supplément produits frais, même port offert), ou à retirer à l’atelier. Pas d’envoi en point relais.',
      'Fresh product: Chronopost delivers it to your home within 24 h of dispatch (fresh-product supplement, even with free shipping), or collect it at the workshop. No pickup-point delivery.',
      'Färskvara: Chronopost levererar hem till dig inom 24 h efter avsändning (tillägg för färskvaror, även vid fri frakt), eller hämta i ateljén. Inte till utlämningsställen.') : '';
    pickupNoteEl.style.display = (p.pickup_only || _frais) ? '' : 'none';
  }
  // Stock : épuisé, stock limité ou en stock — jamais « Coming soon »
  const out = sdIsOut(p);
  /* Pré-commande (migration 065) : vendue sans stock, expédiée à partir d'une date */
  const pre = typeof sdPreorder === 'function' && sdPreorder(p);
  const preShip = pre ? sdPreorderShipText(p) : '';
  const stockBadgeEl = document.getElementById('pdp-stock-badge');
  if (stockBadgeEl) {
    const tracked = p.trackStock && p.stock != null;
    const [cls, txt] = pre ? ['psb-pre', sdPreorderLabel() + (preShip ? ' · ' + preShip : '')]
      : out ? ['psb-out', _T('Épuisé', 'Sold out', 'Slut i lager')]
      : (tracked && p.stock <= 2) ? ['psb-low', _T('Stock limité', 'Limited stock', 'Begränsat lager')]
      : ['psb-ok', _T('En stock', 'In stock', 'I lager')];
    stockBadgeEl.innerHTML = `<span class="prod-stock-badge ${cls}" style="position:static;display:inline-block;padding:5px 14px;">${txt}</span>`;
  }
  [document.getElementById('btn-add-pdp'), document.querySelector('.sticky-atc-btn')].forEach(function (b) {
    if (!b) return;
    b.disabled = out;
    b.textContent = out ? _T('Épuisé', 'Sold out', 'Slut i lager')
      : pre ? _T('Pré-commander', 'Pre-order', 'Förbeställ')
      : _T('Ajouter au panier', 'Add to cart', 'Lägg i korgen');
  });
  const outNote = document.getElementById('pdp-out-note');
  if (outNote) {
    outNote.textContent = out ? _T('Bientôt de retour. En attendant, d’autres produits du même rayon vous attendent plus bas.',
      'Back soon. Meanwhile, similar products are waiting further down.', 'Tillbaka snart. Under tiden finns liknande produkter längre ner.')
      : pre ? (function () {
          const d = sdPreorderDate(p);
          return _T('Produit en pré-commande : vous le réservez maintenant, nous l’expédions ' + (d ? 'à partir du ' + d : 'dès sa réception') + '. Les autres articles de la même commande partent avec lui.',
            'Pre-order item: reserve it now, we ship it ' + (d ? 'from ' + d : 'as soon as it arrives') + '. Other items in the same order ship with it.',
            'Förbeställning: reservera nu, vi skickar den ' + (d ? 'från ' + d : 'så snart den kommer') + '. Övriga varor i samma beställning skickas samtidigt.');
        })()
      : '';
    outNote.hidden = !out && !pre;
  }
  /* Épuisé : ni quantité ni bouton grisé, mais l'alerte de retour en stock */
  const addRow = document.querySelector('.add-row');
  if (addRow) addRow.hidden = out;
  const alertForm = document.getElementById('pdp-alert');
  if (alertForm) {
    if (alertForm.dataset.pid !== String(p.uuid || p.id)) {
      alertForm.dataset.pid = String(p.uuid || p.id);
      document.getElementById('pdp-alert-msg').textContent = '';
      alertForm.classList.remove('is-done');
    }
    alertForm.hidden = !out;
  }

  selectedVariant = p.variants[0] || { label: '', price: p.price };
  updatePrice();

  // Variants (données de la base : jamais injectées telles quelles dans le HTML)
  const vb = document.getElementById('variants-block');
  const vl = document.getElementById('variants-list');
  if (p.variants.length > 1) {
    vb.style.display = 'block';
    vl.innerHTML = p.variants.map((v, i) =>
      `<button type="button" class="var-btn${i === 0 ? ' active' : ''}" data-i="${i}" aria-pressed="${i === 0}">${_sdAttr(v.label)} — ${fmtPrice(v.price)}</button>`).join('');
    vl.querySelectorAll('.var-btn').forEach(b => b.addEventListener('click', () => selectVar(b, p.variants[+b.dataset.i])));
  } else {
    vb.style.display = 'none';
  }
  _sdRenderFormats(p);

  // Pastilles : promotion et mentions traduites
  const _pdpSale = !!(window.SDPrice && SDPrice.active(p));
  const _pdpSaleLabel = _pdpSale
    ? (p.discountType === 'percent' ? `−${p.discountValue} %` : `−${fmtPrice(parseFloat(p.discountValue) || 0)}`)
    : '';
  const li = LANG === 'en' ? 1 : LANG === 'sv' ? 2 : 0;
  const tags = [...new Set((p.tags || []).map(t => TAG_LABELS[sdNorm(t)]).filter(Boolean).map(l => l[li]))];
  document.getElementById('pdp-pills').innerHTML =
    (_pdpSale ? `<span class="pdp-pill promo-pill">${_T('Offre spéciale', 'Special offer', 'Erbjudande')} ${_pdpSaleLabel}</span>` : '') +
    tags.map(t => `<span class="pdp-pill">${_sdAttr(t)}</span>`).join('') +
    (p.badge && getBadgeLabel(p.badge) ? `<span class="pdp-pill copper-pill">${getBadgeLabel(p.badge)}</span>` : '');

  // Vignettes : seulement de vraies images, et rien s'il n'y en a qu'une
  const thumbsEl = document.getElementById('gallery-thumbs');
  const allImgs = [p.photo, ...(p.extra_images || [])].filter(Boolean);
  if (allImgs.length <= 1) {
    thumbsEl.style.display = 'none';
  } else {
    thumbsEl.style.display = '';
    thumbsEl.innerHTML = allImgs.map((url, i) =>
      `<button type="button" class="g-thumb${i === 0 ? ' active' : ''}" data-i="${i}" aria-label="${_T('Photo', 'Photo', 'Bild')} ${i + 1}"><img src="${_sdAttr(sdThumb(url, 300))}" alt="" style="width:100%;height:100%;object-fit:contain;padding:4px;background:var(--cream);"></button>`).join('');
    thumbsEl.querySelectorAll('.g-thumb').forEach(b => b.addEventListener('click', () => selectThumbImg(b, allImgs[+b.dataset.i])));
  }

  _renderAccordion(p);
  renderRelated(p);

  if (nouveau) { pdpQtyVal = 1; document.getElementById('pdp-qty').textContent = 1; }
  _pdpFavId = p.uuid || p.id;
  isWished = typeof _favorites !== 'undefined' && _favorites.includes(String(_pdpFavId));
  const btnWishEl = document.getElementById('btn-wish');
  if (btnWishEl) {
    btnWishEl.setAttribute('data-fav-id', String(_pdpFavId));
    btnWishEl.classList.toggle('liked', isWished);
    btnWishEl.setAttribute('aria-pressed', String(isWished));
    btnWishEl.setAttribute('aria-label', _T('Ajouter aux favoris', 'Save to favourites', 'Spara som favorit'));
  }
  document.querySelectorAll('.qty-ctrl button').forEach((b, i) => b.setAttribute('aria-label', i === 0
    ? _T('Retirer un', 'One less', 'En mindre') : _T('Ajouter un', 'One more', 'En till')));

  // Barre collante — prix effectif (remise appliquée), cohérent avec l'affichage
  const _basePrice = selectedVariant ? selectedVariant.price : p.price;
  const price = _pdpSale ? SDPrice.effective(_basePrice, p) : _basePrice;
  initStickyAtc(name, price);
  const _stOldEl = document.getElementById('sticky-atc-price-old');
  const _stPriceEl = document.getElementById('sticky-atc-price');
  if (_stOldEl && _stPriceEl) {
    if (_pdpSale) { _stOldEl.textContent = fmtPrice(_basePrice); _stOldEl.style.display = ''; _stPriceEl.classList.add('pdp-price--sale'); }
    else { _stOldEl.style.display = 'none'; _stPriceEl.classList.remove('pdp-price--sale'); }
  }

  _majReferencement(p, name, price, out);
  renderPdpDevis();
  initScrollReveal();
}

function _netLabel(w) {
  const q = sdNetQty(w);
  if (!q) return w || '';
  if (q.count < 2) return q.label;
  const t = q.per === 'kg'
    ? (q.total < 1 ? Math.round(q.total * 1000) + ' g' : String(+q.total.toFixed(3)).replace('.', ',') + ' kg')
    : (q.total < 1 ? Math.round(q.total * 100) + ' cl' : String(+q.total.toFixed(2)).replace('.', ',') + ' l');
  return q.label + ' (' + t + ')';
}

/* Fil d'Ariane : Accueil / Boutique / Rayon / Produit. Les articles de la
   maison (art de la table) remontent vers la page Maison. */
function _renderBreadcrumb(p, catLbl) {
  const bc = document.getElementById('bc-cat-link');
  const rayon = document.getElementById('bc-rayon');
  const sep = document.getElementById('bc-rayon-sep');
  if (!bc) return;
  if (sdIsHomeProduct(p)) {
    bc.href = '/maison';
    bc.textContent = _T('Maison', 'Home', 'Hem');
    if (rayon) rayon.hidden = true; if (sep) sep.hidden = true;
    return;
  }
  bc.href = '/boutique';
  bc.textContent = _T('Boutique', 'Shop', 'Butiken');
  const slug = p.category && p.category.slug;
  if (rayon && slug) {
    rayon.href = _sdRayonUrl(slug);
    rayon.textContent = catLbl;
    rayon.hidden = false; if (sep) sep.hidden = false;
  }
}

/* Box : la liste de ce qu'il y a dedans, chaque article menant à sa fiche
   (ses ingrédients et allergènes y sont). Construite en nœuds DOM. */
function _renderBox(p) {
  const el = document.getElementById('pdp-box');
  if (!el) return;
  el.textContent = '';
  const items = p.lotContenu || [];
  if (!items.length) { el.style.display = 'none'; return; }
  const titre = document.createElement('div');
  titre.className = 'opt-label';
  titre.textContent = _T('Dans cette box', 'In this box', 'I lådan');
  const ul = document.createElement('ul');
  ul.className = 'pdp-box-list';
  for (const it of items) {
    const li = document.createElement('li');
    const nm = (LANG === 'sv' ? it.name_sv : LANG === 'en' ? it.name_en : it.name_fr) || it.name_fr || '';
    if (it.image_url) {
      const img = document.createElement('img');
      const u = String(it.image_url), k = u.indexOf('/storage/v1/object/public/svenska-media/');
      img.src = (u.indexOf('.supabase.co') > 0 && k > 0) ? sdThumb('/media/' + u.slice(k + '/storage/v1/object/public/svenska-media/'.length), 300) : u;
      img.alt = ''; img.loading = 'lazy'; img.width = 40; img.height = 40;
      li.appendChild(img);
    }
    const b = document.createElement('b');
    b.textContent = (Number(it.qty) || 1) + ' × ';
    const pid = it.product_id || it.id;
    let lien;
    /* Article masqué du site (vendu seulement dans la box) : nom sans lien, sa fiche n'existe pas. */
    if (pid && it.name_fr && it.is_active !== false) {
      lien = document.createElement('a');
      lien.href = sdProductUrl((window.PRODUCTS || []).find(x => String(x.uuid || x.id) === String(pid)) || { name_fr: it.name_fr, id: pid });
      lien.textContent = nm;
    } else lien = document.createTextNode(nm);
    const span = document.createElement('span');
    span.appendChild(b); span.appendChild(lien);
    li.appendChild(span);
    ul.appendChild(li);
  }
  const note = document.createElement('p');
  note.className = 'pdp-box-note';
  const _tousEnLigne = items.every(it => it.is_active !== false);
  note.textContent = !_tousEnLigne ? _T('Ingrédients et allergènes de chaque article ci-dessous.', 'Ingredients and allergens for each item below.', 'Ingredienser och allergener för varje vara nedan.')
    : _T('Ingrédients et allergènes de chaque article sur sa fiche.', 'Ingredients and allergens for each item on its own page.', 'Ingredienser och allergener för varje vara på dess sida.');
  el.appendChild(titre); el.appendChild(ul); el.appendChild(note);
  el.style.display = '';
}

/* Informations alimentaires (règlement 1169/2011) : ingrédients avec les
   allergènes en gras, valeurs nutritionnelles, quantité nette, prix au
   kilo, origine, fabricant. Les champs vides ne s'affichent pas. */
function _renderAccordion(p) {
  const sections = [];
  const usage = _pick(p.usage), ingr = _pick(p.ingredients), allerg = _pick(p.allergens), stor = _pick(p.storage);
  if (ingr || allerg) sections.push({
    label: _T('Ingrédients et allergènes', 'Ingredients and allergens', 'Ingredienser och allergener'),
    html: (ingr ? `<div class="acc-content">${sdBoldAllergens(ingr)}</div>` : '') +
      (allerg ? `<div style="padding-bottom:16px"><div class="allergen-box">${_sdAttr(allerg)}</div></div>` : ''),
  });
  const n = p.nutrition || {};
  const nutriRows = [
    ['energie', _T('Énergie', 'Energy', 'Energi'), false],
    ['graisses', _T('Matières grasses', 'Fat', 'Fett'), false],
    ['dont_satures', _T('dont acides gras saturés', 'of which saturates', 'varav mättat fett'), true],
    ['glucides', _T('Glucides', 'Carbohydrate', 'Kolhydrater'), false],
    ['dont_sucres', _T('dont sucres', 'of which sugars', 'varav sockerarter'), true],
    ['fibres', _T('Fibres alimentaires', 'Fibre', 'Kostfiber'), false],
    ['proteines', _T('Protéines', 'Protein', 'Protein'), false],
    ['sel', _T('Sel', 'Salt', 'Salt'), false],
  ].filter(([k]) => n[k]);
  if (nutriRows.length) {
    const per100 = _T('Pour 100 g', 'Per 100 g', 'Per 100 g');
    const portion = n.portion ? ` — ${_T('portion', 'serving', 'portion')} : ${_sdAttr(n.portion)}` : '';
    const rows = nutriRows.map(([k, label, isSub]) => `<tr class="${isSub ? 'sub' : ''}"><td>${label}</td><td>${_sdAttr(n[k])}</td></tr>`).join('');
    sections.push({
      label: _T('Valeurs nutritionnelles', 'Nutrition facts', 'Näringsvärde'),
      html: `<div style="padding-bottom:16px"><table class="nutri-table"><caption>${per100}${portion}</caption><thead><tr><th scope="col">${_T('Nutriment', 'Nutrient', 'Näring')}</th><th scope="col">${per100}</th></tr></thead><tbody>${rows}</tbody></table></div>`,
    });
  }
  if (usage) sections.push({ label: _T('Utilisation', 'How to use', 'Användning'), html: `<div class="acc-content">${_sdAttr(usage)}</div>` });
  if (stor) sections.push({ label: _T('Conservation', 'Storage', 'Förvaring'), html: `<div class="acc-content">${_sdAttr(stor)}</div>` });
  const infos = [];
  const net = _netLabel(p.weight);
  if (net) infos.push([_T('Quantité nette', 'Net quantity', 'Nettokvantitet'), net]);
  const eff = window.SDPrice ? SDPrice.effective(p.price, p) : p.price;
  const up = sdUnitPrice(eff, p.weight);
  if (up) infos.push([_T('Prix au kilo', 'Unit price', 'Jämförpris'), up]);
  const orig = _pick(p.origin);
  if (orig) infos.push([_T('Origine', 'Origin', 'Ursprung'), orig]);
  if (p.manufacturer) infos.push([_T('Fabricant', 'Manufacturer', 'Tillverkare'), p.manufacturer]);
  if (infos.length) sections.push({
    label: _T('Informations', 'Product details', 'Produktinformation'),
    html: `<dl class="pdp-infos">${infos.map(([k, v]) => `<dt>${k}</dt><dd>${_sdAttr(v)}</dd>`).join('')}</dl>`,
  });
  document.getElementById('accordion').innerHTML = sections.map((s, i) => `
    <div class="acc-item">
      <h2 class="acc-h"><button type="button" class="acc-trigger${i === 0 ? ' open' : ''}" aria-expanded="${i === 0}" aria-controls="acc-${i}" id="acc-t-${i}" onclick="toggleAcc(this)">
        <span>${s.label}</span>
        <span class="acc-arrow" aria-hidden="true">▾</span>
      </button></h2>
      <div class="acc-body${i === 0 ? ' open' : ''}" id="acc-${i}" role="region" aria-labelledby="acc-t-${i}">
        ${s.html}
      </div>
    </div>`).join('');
}

/* Produits similaires : même rayon d'abord, en stock, jamais la fiche
   elle-même, et jamais une serviette à côté d'un paquet de bonbons. Tant
   que le catalogue n'est pas chargé, on garde les liens pré-générés. */
function renderRelated(p) {
  const grid = document.getElementById('related-grid');
  const all = (window.PRODUCTS || []).filter(x => x && x.price > 0);
  if (!grid || !all.length) return;
  const self = String(p.uuid || p.id);
  const home = sdIsHomeProduct(p);
  const ok = x => String(x.uuid || x.id) !== self && !sdIsOut(x) && sdIsHomeProduct(x) === home;
  const rang = x => (x.bestseller ? 0 : 1);
  const meme = all.filter(x => ok(x) && x.cat === p.cat).sort((a, b) => rang(a) - rang(b));
  const autres = all.filter(x => ok(x) && x.cat !== p.cat).sort((a, b) => rang(a) - rang(b));
  const list = [...meme, ...autres].slice(0, 4);
  if (list.length) grid.innerHTML = list.map(productCardHTML).join('');
}

/* Référencement : la page pré-générée porte déjà le bon JSON-LD (marque,
   GTIN, origine, livraison) ; on n'y met à jour que le prix et la
   disponibilité. Sans page pré-générée, on écrit un JSON-LD minimal. */
function _majReferencement(p, name, price, out) {
  const _cleanUrl = SD_SITE.siteUrl + sdProductUrl(p);
  const canon = document.getElementById('canonical-link');
  if (canon) canon.setAttribute('href', _cleanUrl);
  const ogUrl = document.querySelector('meta[property="og:url"]');
  if (ogUrl) ogUrl.setAttribute('content', _cleanUrl);
  const ogTitle = document.getElementById('og-title');
  if (ogTitle) ogTitle.content = document.title;
  const desc = _pick(p.desc);
  const ogDesc = document.getElementById('og-desc');
  if (ogDesc && desc) ogDesc.content = desc.slice(0, 160);
  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc && desc) metaDesc.setAttribute('content', desc.slice(0, 160));
  const ogImg = document.getElementById('og-image');
  if (ogImg && p.photo) ogImg.content = _abs(p.photo);
  const ldProd = document.getElementById('ld-product');
  if (!ldProd) return;
  const avail = out ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock';
  let ld = null;
  try { ld = JSON.parse(ldProd.textContent); } catch (e) {}
  if (ld && ld.offers && ld.sku) {
    ld.offers.price = (+price || 0).toFixed(2);
    ld.offers.availability = avail;
  } else {
    ld = { '@context': 'https://schema.org', '@type': 'Product', name, description: desc, image: _abs(p.photo),
      offers: { '@type': 'Offer', price: (+price || 0).toFixed(2), priceCurrency: SD_SITE.currency, availability: avail, url: _cleanUrl } };
  }
  ldProd.textContent = JSON.stringify(ld);
}

function renderPdpDevis() {
  const product = pdpProduct;
  const ship = document.getElementById('pdp-ship');
  const trust = document.getElementById('trust-ship');
  const trustShipping = document.getElementById('pdp-trust-shipping');
  if (!product || !ship) return;
  const stickyBar = document.getElementById('sticky-atc');
  let stickyQuote = document.getElementById('sticky-atc-devis');
  if (stickyBar && !stickyQuote) {
    stickyQuote = document.createElement('span');
    stickyQuote.id = stickyQuote.className = 'sticky-atc-devis';
    stickyBar.appendChild(stickyQuote);
  }
  if (stickyQuote) stickyQuote.hidden = true;
  const direct = showPdpDirectPurchase();
  if (trustShipping) trustShipping.hidden = true;
  if (trust) trust.textContent = '';
  if (sdIsOut(product)) {
    ship.textContent = '';
    return;
  }
  const item = { id: product.uuid || product.id, quantity: pdpQtyVal };
  if (selectedVariant?.label) item.variant = selectedVariant.label;
  const quote = SDDevis.watch('product', { items: [item], country: SD_SITE.defaultCountry }, renderPdpDevis);
  const preferred = product.pickup_only ? 'pickup' : product.frais ? 'domicile_frais' : 'mondial_relay';
  const option = SDDevis.select(quote, preferred);
  if (!option) { ship.textContent = SDDevis.status(quote); return; }
  const line = SDDevis.line(quote, String(item.id), item.variant);
  if (line) {
    const price = SDDevis.amount(line.unitMinor);
    document.getElementById('pdp-price').textContent = price;
    const sticky = document.getElementById('sticky-atc-price');
    if (sticky) sticky.textContent = price;
  }
  if (direct) direct.hidden = false;
  const detail = SDDevis.method(option);
  const total = SDDevis.amount(option.totalMinor);
  const shipping = SDDevis.amount(option.shippingMinor);
  ship.textContent = _T(
    'Total estimé : ' + total + ' · ' + detail + ' (' + shipping + ' de livraison)',
    'Estimated total: ' + total + ' · ' + detail + ' (' + shipping + ' shipping)',
    'Beräknat totalpris: ' + total + ' · ' + detail + ' (' + shipping + ' i frakt)',
  );
  if (stickyQuote) {
    stickyQuote.textContent = _T('Estimé : ', 'Estimated: ', 'Beräknat: ') + total + ' · ' + detail;
    stickyQuote.hidden = false;
  }
  if (trust && option.seuilFrancoMinor > 0 && option.mode !== 'pickup') {
    trust.textContent = _T('Port de base offert dès ', 'Free standard shipping from ', 'Fri grundfrakt från ')
      + SDDevis.amount(option.seuilFrancoMinor);
    if (trustShipping) trustShipping.hidden = false;
  }
}

function updatePrice() {
  if (!selectedVariant) return;
  const base = selectedVariant.price;
  const onSale = !!(window.SDPrice && pdpProduct && SDPrice.active(pdpProduct));
  const eff = onSale ? SDPrice.effective(base, pdpProduct) : base;
  const priceEl = document.getElementById('pdp-price');
  const oldEl = document.getElementById('pdp-price-old');
  priceEl.textContent = fmtPrice(eff);
  priceEl.classList.toggle('pdp-price--sale', onSale);
  const sekEl = document.getElementById('pdp-sek');
  if (sekEl) { sekEl.setAttribute('data-eur', String(eff)); sekEl.textContent = sdSekHint(eff); }
  if (oldEl) {
    if (onSale) { oldEl.textContent = fmtPrice(base); oldEl.style.display = ''; }
    else { oldEl.style.display = 'none'; }
  }
  document.getElementById('pdp-per').textContent = selectedVariant.label || '';
  const perKg = document.getElementById('pdp-per-kg');
  if (perKg) perKg.textContent = sdUnitPrice(eff, selectedVariant.label || (pdpProduct && pdpProduct.weight));
}

function selectVar(btn, v) {
  document.querySelectorAll('.var-btn').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
  btn.classList.add('active'); btn.setAttribute('aria-pressed', 'true');
  selectedVariant = { label: v.label, price: v.price };
  updatePrice();
  renderPdpDevis();
}

/* Photo principale : l'original en src, et des versions redimensionnées
   (600 / 1000 / 1600 px) pour que l'écran Retina ou le mobile ne l'étirent
   pas. Le srcset doit suivre chaque changement de src, sinon il l'emporte. */
const PDP_MAIN_SIZES = '(max-width:1024px) 100vw, 560px';
function _pdpSetMain(url) {
  const img = document.getElementById('main-photo');
  if (!img) return;
  const u = String(url || '');
  if (u.indexOf('/media/') === 0) {
    img.srcset = [600, 1000, 1600].map(w => sdThumb(u, w) + ' ' + w + 'w').join(', ');
    img.sizes = PDP_MAIN_SIZES;
  } else {
    img.removeAttribute('srcset');
  }
  img.src = u;
}

function selectThumbImg(el, url) {
  document.querySelectorAll('.g-thumb').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  _pdpSetMain(url);
  document.getElementById('main-photo').style.display = 'block';
  document.getElementById('main-emoji').style.display = 'none';
}

function changeQtyPdp(d) {
  // Plafonne la quantité au stock réel (produits en suivi de stock).
  const _stock = (pdpProduct && !(typeof sdPreorder === 'function' && sdPreorder(pdpProduct)) && pdpProduct.trackStock && pdpProduct.stock != null) ? pdpProduct.stock : Infinity;
  pdpQtyVal = Math.max(1, pdpQtyVal + d);
  if (_stock !== Infinity) pdpQtyVal = Math.min(pdpQtyVal, Math.max(1, _stock));
  document.getElementById('pdp-qty').textContent = pdpQtyVal;
  renderPdpDevis();
}

/* Alerte « retour en stock » : un e-mail unique quand le produit revient. */
async function pdpAlertSubmit(e) {
  e.preventDefault();
  const form = e.target, msg = document.getElementById('pdp-alert-msg');
  const input = document.getElementById('pdp-alert-email'), btn = form.querySelector('button[type="submit"]');
  const email = (input.value || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    msg.textContent = _T('Adresse e-mail invalide.', 'Invalid email address.', 'Ogiltig e-postadress.');
    input.focus();
    return false;
  }
  btn.disabled = true;
  try {
    const res = await sdFetch(SD_SITE.api + '/api/stock-alerts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_id: form.dataset.pid, email, lang: LANG, website: form.website.value }),
    });
    if (!res.ok) throw new Error(String(res.status));
    form.classList.add('is-done');
    msg.textContent = _T('C’est noté : vous recevrez un e-mail dès son retour.',
      'Noted: you’ll get an email as soon as it’s back.', 'Noterat: du får ett mejl så snart den är tillbaka.');
  } catch (err) {
    msg.textContent = _T('L’inscription n’a pas abouti. Réessayez dans un instant.',
      'That didn’t work. Please try again in a moment.', 'Det gick inte. Försök igen om en stund.');
  } finally {
    btn.disabled = false;
  }
  return false;
}

function addPdpToCart(options) {
  if (!pdpProduct || sdIsOut(pdpProduct)) return 0;
  const id = String(pdpProduct.uuid || pdpProduct.id);
  /* Fiche ouverte avant le chargement du catalogue : conserver le contrôle
     de stock et le prix de l’article lors de la mise en panier. */
  if (Array.isArray(window.PRODUCTS) && !_sdFindProd(id)) window.PRODUCTS.push(pdpProduct);
  return addToCart(id, pdpQtyVal, selectedVariant?.label || null, options);
}

function pdpAdd() {
  addPdpToCart();
}

function showPdpDirectPurchase() {
  if (SD_SITE.conversionDirectPurchase !== true) return null;
  let section = document.getElementById('pdp-direct');
  if (!section) {
    section = document.createElement('div');
    section.id = 'pdp-direct';
    section.className = 'pdp-direct';
    section.innerHTML = '<button type="button" class="btn-outline-dark" id="pdp-direct-open" aria-expanded="false" aria-controls="pdp-direct-options"></button>'
      + '<div id="pdp-direct-options" hidden>'
      + '<button type="button" class="btn-outline-dark" id="pdp-direct-merge"></button>'
      + '<a href="/panier.html" id="pdp-direct-existing"></a></div>';
    document.querySelector('.add-row')?.after(section);
    const open = section.querySelector('#pdp-direct-open');
    const choices = section.querySelector('#pdp-direct-options');
    const merge = section.querySelector('#pdp-direct-merge');
    const toggle = function (expanded) {
      choices.hidden = !expanded;
      open.setAttribute('aria-expanded', String(expanded));
      if (expanded) merge.focus();
    };
    const checkout = function (mergeRequested) {
      // Relire le panier après un changement éventuel dans un autre onglet.
      try { cart = localStorage.getItem('sd_cart') === null ? {} : _sdLSGet('sd_cart', cart); } catch (e) {}
      if (!mergeRequested && _sdCartCount()) { toggle(true); return; }
      if (addPdpToCart({ drawer: false, fullQuantity: true })) location.assign('/panier.html');
    };
    open.addEventListener('click', () => {
      if (choices.hidden) checkout(false);
      else toggle(false);
    });
    merge.addEventListener('click', () => checkout(true));
    section.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || choices.hidden) return;
      toggle(false);
      open.focus();
    });
  }
  section.querySelector('#pdp-direct-open').textContent = _T('Commander ce produit', 'Buy this product', 'Beställ den här varan');
  section.querySelector('#pdp-direct-merge').textContent = _T('Ajouter au panier et voir le devis', 'Add to my cart and review the quote', 'Lägg i korgen och visa priset');
  section.querySelector('#pdp-direct-existing').textContent = _T('Continuer avec mon panier', 'Continue with my cart', 'Fortsätt med min varukorg');
  section.hidden = true;
  return section;
}

function toggleWish() {
  if (_pdpFavId !== null) {
    toggleFavorite(_pdpFavId);
    isWished = typeof _favorites !== 'undefined' ? _favorites.includes(String(_pdpFavId)) : !isWished;
  } else {
    isWished = !isWished;
  }
  const b = document.getElementById('btn-wish');
  if (b) { b.classList.toggle('liked', isWished); b.setAttribute('aria-pressed', String(isWished)); }
}

function toggleAcc(trigger) {
  const open = !trigger.classList.contains('open');
  trigger.classList.toggle('open', open);
  trigger.setAttribute('aria-expanded', String(open));
  document.getElementById(trigger.getAttribute('aria-controls'))?.classList.toggle('open', open);
}

/* Formats d'un même produit (100 g / 130 g…) : des fiches DISTINCTES,
   chacune avec son stock, son coût et son prix, reliées par une étiquette
   « format:<groupe> » posée dans le back-office. Ce ne sont pas des
   product_variants : ceux-là partagent un seul stock. On propose ici de
   passer d'une fiche à l'autre. */
function _sdRenderFormats(p) {
  const box = document.getElementById('formats-block');
  if (!box) return;
  const grp = (p.tags || []).find(t => /^format:/.test(t));
  const all = window.PRODUCTS || [];
  const freres = grp ? all.filter(x => (x.tags || []).indexOf(grp) > -1) : [];
  if (freres.length < 2) { box.style.display = 'none'; return; }
  const self = String(p.uuid || p.id);
  const poids = w => (sdNetQty(w) || { total: parseFloat(String(w || '').replace(',', '.')) || 0 }).total;
  freres.sort((a, b) => poids(a.weight) - poids(b.weight));
  document.getElementById('formats-list').innerHTML = freres.map(x => {
    const prix = window.SDPrice ? SDPrice.effective(x.price, x) : x.price;
    const label = `${_sdAttr(_netLabel(x.weight) || x.weight)} — ${fmtPrice(prix)}`;
    const suffixe = sdIsOut(x) ? ` · ${_T('épuisé', 'sold out', 'slut')}` : '';
    if (String(x.uuid) === self) return `<span class="var-btn active" aria-current="true">${label}${suffixe}</span>`;
    return `<a class="var-btn" href="${sdProductUrl(x)}">${label}${suffixe}</a>`;
  }).join('');
  box.style.display = 'block';
}

/* ── Quel produit afficher ? ───────────────────────────────────────
   Page pré-générée : l'id et la fiche sont dans la page. Sinon, dans
   l'ordre : ?id=<uuid>, ?id=<8 caractères> (liens des recettes), ?id=<n°>
   (anciens liens), ou /produit/<slug> sans page générée (les 8 derniers
   caractères du slug sont le début de l'identifiant). */
function _sdWanted() {
  if (window.__PRODUCT_ID) return { uuid: String(window.__PRODUCT_ID) };
  const q = (new URLSearchParams(location.search).get('id') || '').trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q)) return { uuid: q.toLowerCase() };
  if (/^\d{1,6}$/.test(q)) return { num: parseInt(q, 10) };
  if (/^[0-9a-f]{8}$/i.test(q)) return { prefix: q.toLowerCase() };
  const m = location.pathname.match(/\/produit\/[^/]*?([0-9a-f]{8})\/?$/i);
  if (m) return { prefix: m[1].toLowerCase() };
  return {};
}
function _sdFindLocal(w) {
  return (window.PRODUCTS || []).find(x => w.uuid ? String(x.uuid) === w.uuid
    : w.prefix ? String(x.uuid || '').toLowerCase().indexOf(w.prefix) === 0
    : w.num != null ? x.id === w.num : false) || null;
}
function _sdCatalogue(w) {
  const now = _sdFindLocal(w);
  if (now || (window.SDApi && window.SDApi.isReady)) return Promise.resolve(now);
  return new Promise(resolve => {
    const t = setTimeout(() => resolve(null), 10000);
    window.addEventListener('sdapi:ready', () => { clearTimeout(t); resolve(_sdFindLocal(w)); }, { once: true });
  });
}
async function _sdFetchOne(uuid) {
  const res = await sdFetch(SD_SITE.api + '/api/products/' + encodeURIComponent(uuid));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const d = await res.json();
  const raw = d && (d.product || d);
  return raw && raw.id && raw.is_active !== false ? raw : null;
}

function _sdNotFound() {
  pdpProduct = null;
  const titre = _T('Ce produit n’est plus disponible', 'This product is no longer available', 'Den här produkten finns inte längre');
  document.title = titre + ' | ' + SD_SITE.brand;
  let rob = document.querySelector('meta[name="robots"]');
  if (!rob) { rob = document.createElement('meta'); rob.name = 'robots'; document.head.appendChild(rob); }
  rob.content = 'noindex';
  document.getElementById('bc-name').textContent = titre;
  document.getElementById('sticky-atc')?.remove();
  document.getElementById('ld-product')?.remove();
  document.getElementById('pdp-layout').innerHTML = `<div class="pdp-missing">
    <h1>${titre}</h1>
    <p>${_T('Le lien est peut-être ancien, ou le produit a été retiré. Toute l’épicerie est dans la boutique.',
      'The link may be old, or the product was removed. The whole shop is one click away.',
      'Länken kan vara gammal, eller så har produkten tagits bort. Hela sortimentet finns i butiken.')}</p>
    <a class="btn-moss" href="/boutique">${_T('Voir la boutique', 'Browse the shop', 'Till butiken')}</a></div>`;
  const grid = document.getElementById('related-grid');
  const best = (window.PRODUCTS || []).filter(x => !sdIsOut(x) && !sdIsHomeProduct(x)).sort((a, b) => (b.bestseller ? 1 : 0) - (a.bestseller ? 1 : 0)).slice(0, 4);
  if (grid && best.length) grid.innerHTML = best.map(productCardHTML).join('');
  else document.querySelector('.related-bg')?.setAttribute('hidden', '');
}

function _sdLoadError() {
  if (pdpProduct) return;   // la fiche pré-générée reste affichée
  document.getElementById('pdp-layout').innerHTML = `<div class="pdp-missing">
    <h1>${_T('Ce produit n’a pas pu être chargé', 'This product could not be loaded', 'Produkten kunde inte laddas')}</h1>
    <p>${_T('Vérifiez votre connexion, puis réessayez.', 'Check your connection and try again.', 'Kontrollera anslutningen och försök igen.')}</p>
    <button type="button" class="btn-moss" onclick="location.reload()">${_T('Réessayer', 'Try again', 'Försök igen')}</button></div>`;
}

async function _sdBoot() {
  const w = _sdWanted();
  const map = raw => window.SDApi.mapProduct(raw);
  // 1. Affichage immédiat : la fiche cuite dans la page, ou le catalogue en cache
  if (window.__SD_PRODUCT && window.__SD_PRODUCT.id) renderPDP(map(window.__SD_PRODUCT));
  else { const loc = _sdFindLocal(w); if (loc) renderPDP(loc); }
  // 2. Identifiant complet, au besoin retrouvé dans le catalogue
  let uuid = w.uuid || (pdpProduct && pdpProduct.uuid);
  if (!uuid && (w.prefix || w.num != null)) { const f = await _sdCatalogue(w); uuid = f && f.uuid; }
  if (!uuid) return _sdNotFound();
  // 3. La fiche à jour (stock, prix, contenu des box) fait foi
  try {
    const raw = await _sdFetchOne(uuid);
    if (!raw) return _sdNotFound();
    renderPDP(map(raw));
  } catch (e) {
    console.warn('[PDP] API indisponible :', e.message);
    _sdLoadError();
  }
}
// sd-api-client.js (fin de page) fournit SDApi.mapProduct : on démarre une fois la page lue.
if (window.SDApi && window.SDApi.mapProduct) _sdBoot();
else document.addEventListener('DOMContentLoaded', _sdBoot);

// Couronnes arrivées (visiteur suédois) : prix, prix au kilo et livraison redessinés
window.addEventListener('sd:currency', () => { if (pdpProduct) renderPDP(pdpProduct); });
// Catalogue chargé : suggestions, formats et barre de stock à jour
window.addEventListener('sdapi:ready', () => {
  if (!pdpProduct) return;
  renderRelated(pdpProduct);
  _sdRenderFormats(pdpProduct);
});
/* Badge panier redessiné quand l'en-tête est réécrit */
(function(){var _hr=document.getElementById("header-root");if(_hr&&typeof MutationObserver!=="undefined")new MutationObserver(function(){if(typeof updateCartBadge==="function")updateCartBadge();}).observe(_hr,{childList:true});})();
/* ── Avis clients vérifiés ───────────────────────────────────────────
   Alimentés par /api/reviews : un avis n'existe que s'il est rattaché à
   une commande payée contenant le produit. Aucun avis = aucun bloc. La
   note s'écrit en chiffres (« 4,8/5 »), pas en étoiles. */
var _avisCache = {};
async function chargerAvis(productId) {
  if (!productId) return;
  var sect = document.getElementById('avis-section');
  var liste = document.getElementById('avis-liste');
  var bloc = document.querySelector('.pdp-rating');
  var T = function (fr, en, sv) { return LANG === 'en' ? en : LANG === 'sv' ? sv : fr; };
  var note = function (x) { return (+x).toFixed(1).replace('.', LANG === 'en' ? '.' : ',') + '/5'; };
  try {
    if (!_avisCache[productId]) {
      _avisCache[productId] = sdFetch(SD_SITE.api + '/api/reviews?product_id=' + encodeURIComponent(productId))
        .then(function (r) { return r.ok ? r.json() : null; });
    }
    var d = await _avisCache[productId];
    if (!d || !d.count) return;

    if (bloc) {
      document.getElementById('pdp-stars').textContent = note(d.rating);
      document.getElementById('pdp-rev').textContent = d.count + ' ' + (d.count > 1
        ? T('avis vérifiés', 'verified reviews', 'verifierade omdömen')
        : T('avis vérifié', 'verified review', 'verifierat omdöme'));
      bloc.style.display = '';
    }

    var esc = function (t) {
      return String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    };
    var avecTexte = (d.reviews || []).filter(function (a) { return a.comment; });
    if (!avecTexte.length || !sect || !liste) return;

    liste.innerHTML = avecTexte.slice(0, 8).map(function (a) {
      return '<div class="avis-carte">' +
        '<div class="avis-tete">' +
          '<span class="avis-note">' + esc(a.rating) + '/5</span>' +
          '<span class="avis-auteur">' + esc(a.author) + '</span>' +
          '<span class="avis-verifie">' + T('Achat vérifié', 'Verified purchase', 'Verifierat köp') + '</span>' +
        '</div>' +
        '<p class="avis-texte">' + esc(a.comment) + '</p>' +
      '</div>';
    }).join('');
    sect.style.display = '';
  } catch (e) {}
}
