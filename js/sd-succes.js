/* LANG vient d'app.js (let global, chargé juste au-dessus). Le redéclarer
   ici jetait « Identifier 'LANG' has already been declared » : tout ce bloc
   mourait — récapitulatif jamais affiché, conversion `purchase` jamais
   envoyée à GA4. 17 commandes payées, zéro conversion mesurée (constat du
   09/09/2026). Ne JAMAIS redéclarer LANG au niveau global d'une page. */
const T_SUCCESS = {
  title:    { fr: 'Commande <em>confirmée</em>', en: 'Order <em>confirmed</em>', sv: 'Beställningen är <em>bekräftad</em>' },
  titleUnknown: { fr: 'Paiement à <em>vérifier</em>', en: 'Check your <em>payment</em>', sv: 'Kontrollera din <em>betalning</em>' },
  titleFailed: { fr: 'Paiement non <em>confirmé</em>', en: 'Payment not <em>confirmed</em>', sv: 'Betalningen är inte <em>bekräftad</em>' },
  subFailed: { fr: 'Votre panier est conservé. Vous pouvez retourner au panier pour réessayer.', en: 'Your cart is saved. You can return to it to try again.', sv: 'Din kundvagn är sparad. Du kan gå tillbaka till den och försöka igen.' },
  subUnknown: { fr: 'Le statut de cette commande est indisponible pour le moment. Votre panier est conservé.', en: 'Your order status is unavailable right now. Your cart is saved.', sv: 'Orderstatusen går inte att kontrollera just nu. Din kundvagn är sparad.' },
  backToCart: { fr: 'Revenir au panier', en: 'Return to cart', sv: 'Tillbaka till kundvagnen' },
  titlePending: { fr: 'Paiement en cours de <em>confirmation</em>', en: 'Payment being <em>confirmed</em>', sv: 'Betalningen <em>bekräftas</em>' },
  sub:      { fr: 'Merci pour votre commande ! Un e-mail de confirmation arrive dans quelques minutes.', en: 'Thank you for your order! A confirmation email is on its way.', sv: 'Tack för din beställning! Ett bekräftelsemejl kommer inom några minuter.' },
  /* Rien ne prévient le client quand la commande est prête : on ne promet
     donc pas qu'elle l'est déjà, on dit comment le retrait se fixe (CGV). */
  subPickup:{ fr: 'Merci pour votre commande ! Nous la préparons et vous contactons pour convenir d’un créneau de retrait à notre atelier d’Étoile-sur-Rhône. Un e-mail de confirmation arrive dans quelques minutes.', en: 'Thank you! We are preparing your order and will contact you to arrange a pickup time at our workshop in Étoile-sur-Rhône. A confirmation email is on its way.', sv: 'Tack! Vi förbereder din beställning och kontaktar dig för att boka en upphämtningstid i vår ateljé i Étoile-sur-Rhône. Ett bekräftelsemejl är på väg.' },
  subPending:{ fr: 'Votre paiement est en cours de vérification. Vous recevrez l’e-mail de confirmation dès qu’il est validé. Si rien n’arrive d’ici une heure, écrivez-nous.', en: 'Your payment is being checked. You will receive the confirmation email as soon as it is approved. If nothing arrives within an hour, please write to us.', sv: 'Din betalning kontrolleras. Du får bekräftelsemejlet så snart den har godkänts. Om inget kommer inom en timme, skriv till oss.' },
  pickup:   { fr: 'Retrait à l’atelier (sur rendez-vous)', en: 'Workshop pickup (by appointment)', sv: 'Upphämtning i ateljén (efter överenskommelse)' },
  items:    { fr: 'Articles', en: 'Items', sv: 'Artiklar' },
  subtotal: { fr: 'Sous-total', en: 'Subtotal', sv: 'Delsumma' },
  discount: { fr: 'Réduction', en: 'Discount', sv: 'Rabatt' },
  shipping: { fr: 'Livraison en point relais', en: 'Pickup-point delivery', sv: 'Leverans till utlämningsställe' },
  free:     { fr: 'Offerte', en: 'Free', sv: 'Gratis' },
  freePickup:{ fr: 'Gratuit', en: 'Free', sv: 'Gratis' },
  total:    { fr: 'Total', en: 'Total', sv: 'Totalt' },
  order:    { fr: 'Commande', en: 'Order', sv: 'Beställning' },
  shop:     { fr: 'Continuer mes achats', en: 'Continue shopping', sv: 'Fortsätt handla' },
  track:    { fr: 'Suivre ma commande', en: 'Track my order', sv: 'Följ min beställning' },
  next:     { fr: 'Et maintenant ?', en: 'What happens next?', sv: 'Vad händer nu?' },
  loading:  { fr: 'Chargement de votre commande…', en: 'Loading your order…', sv: 'Laddar din beställning…' },
  noRecap:  { fr: 'Si vous avez déjà payé, vérifiez l’e-mail de confirmation avant de réessayer.', en: 'If you have already paid, check your confirmation email before trying again.', sv: 'Om du redan har betalat, kontrollera bekräftelsemejlet innan du försöker igen.' },
  stepsRelay: {
    fr: ['Un e-mail de confirmation récapitule votre commande et son numéro.', 'Nous préparons et expédions votre colis sous 24 à 48 h ouvrées.', 'Dès l’expédition, vous recevez le numéro de suivi par e-mail. Le transporteur vous prévient quand le colis arrive au point relais.'],
    en: ['A confirmation email sums up your order and its number.', 'We pack and ship your parcel within 24 to 48 working hours.', 'As soon as it ships, you receive the tracking number by email. The carrier lets you know when the parcel reaches the pickup point.'],
    sv: ['Ett bekräftelsemejl sammanfattar din beställning och dess nummer.', 'Vi packar och skickar ditt paket inom 24–48 timmar (vardagar).', 'När paketet skickas får du spårningsnumret via e-post. Transportören meddelar dig när paketet har kommit till utlämningsstället.']
  },
  stepsPickup: {
    fr: ['Un e-mail de confirmation récapitule votre commande et son numéro.', 'Nous préparons votre commande avec soin.', 'Nous vous contactons pour convenir d’un créneau de retrait à notre atelier d’Étoile-sur-Rhône (Drôme).'],
    en: ['A confirmation email sums up your order and its number.', 'We prepare your order with care.', 'We contact you to arrange a pickup time at our workshop in Étoile-sur-Rhône (Drôme).'],
    sv: ['Ett bekräftelsemejl sammanfattar din beställning och dess nummer.', 'Vi förbereder din beställning omsorgsfullt.', 'Vi kontaktar dig för att boka en tid för upphämtning i vår ateljé i Étoile-sur-Rhône (Drôme).']
  },

};
const PAID = ['paid', 'confirmed', 'preparing', 'partial', 'shipped', 'delivered'];
const FAILED = ['cancelled', 'failed', 'expired', 'payment_failed', 'abandoned'];
var _scOrder = null, _scState = 'loading';
function _t(o) { return o[LANG] || o.fr; }
/* Montants de la commande : affichés dans la devise où elle a été réglée, quelle que soit la langue.
   Euro : format historique inchangé. Autre devise (autre vitrine) : Intl. */
function _eur(n) {
  var c = String((_scOrder && _scOrder.currency) || (window.SD_SITE && SD_SITE.currency) || 'EUR').toUpperCase();
  if (c !== 'EUR') { try { return new Intl.NumberFormat((window.SD_SITE && SD_SITE.locale) || 'fr-FR', { style: 'currency', currency: c }).format(+n || 0); } catch (e) { return (+n || 0).toFixed(2) + ' ' + c; } }
  n = (+n || 0).toFixed(2); return LANG === 'en' ? '€' + n : n.replace('.', ',') + ' €';
}
function _esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

function _scRender() {
  var o = _scOrder, pickup = !!(o && o.delivery_mode === 'pickup');
  const copy = {
    loading: [T_SUCCESS.titlePending, T_SUCCESS.loading],
    pending: [T_SUCCESS.titlePending, T_SUCCESS.subPending],
    failed: [T_SUCCESS.titleFailed, T_SUCCESS.subFailed],
    error: [T_SUCCESS.titleUnknown, T_SUCCESS.subUnknown],
    ok: [T_SUCCESS.title, pickup ? T_SUCCESS.subPickup : T_SUCCESS.sub],
  }[_scState];
  document.getElementById('sc-title').innerHTML = _t(copy[0]);
  document.getElementById('sc-sub').textContent = _t(copy[1]);
  document.getElementById('sc-next-t').textContent = _t(T_SUCCESS.next);
  document.getElementById('sc-shop').textContent = _t(T_SUCCESS.shop);
  const track = document.getElementById('sc-track');
  const confirmed = _scState === 'ok';
  track.textContent = _t(confirmed ? T_SUCCESS.track : T_SUCCESS.backToCart);
  track.href = confirmed ? '/compte?commande=' + encodeURIComponent(o.order_number || '') : '/panier.html';
  const heading = document.getElementById('sc-next-t');
  heading.hidden = !confirmed;
  const steps = pickup ? T_SUCCESS.stepsPickup : T_SUCCESS.stepsRelay;
  // Pause des expéditions (app.js, SD_PAUSE) : l'étape « sous 24 à 48 h » dit la date d'envoi.
  const pause = !pickup && typeof sdPauseActive === 'function' && sdPauseActive();
  document.getElementById('sc-steps').innerHTML = confirmed
    ? _t(steps).map(function (s, i) { return '<li>' + _esc(pause && i === 1 ? sdPauseTexte('etape') : s) + '</li>'; }).join('') : '';

  var recap = document.getElementById('sc-recap');
  if (_scState === 'loading') {
    recap.innerHTML = '<div class="sc-card" aria-busy="true"><div class="sc-sec"><span class="sc-vh">' + _t(T_SUCCESS.loading) + '</span><div class="sc-skel" style="width:60%"></div><div class="sc-skel" style="width:80%"></div><div class="sc-skel" style="width:40%"></div></div></div>';
    return;
  }
  if (_scState === 'error') { recap.innerHTML = '<p class="sc-note">' + _esc(_t(T_SUCCESS.noRecap)) + '</p>'; return; }
  if (!o) { recap.innerHTML = ''; return; }

  var lines = [];
  try { lines = typeof o.lines === 'string' ? JSON.parse(o.lines) : (o.lines || []); } catch (e) {}
  /* Une éventuelle ligne de frais de port n'est pas un article */
  lines = lines.filter(function (l) { return l && (l.product_id || !/frais de (livraison|port)|^livraison|shipping|frakt/i.test(String(l.name || l.desc || ''))); });
  var shipping = parseFloat(o.shipping) || 0, discount = parseFloat(o.discount) || 0, total = parseFloat(o.total) || 0;
  var subtotal = parseFloat(o.subtotal);
  if (!(subtotal > 0)) subtotal = lines.reduce(function (s, l) { return s + (parseFloat(l.price) || 0) * (parseInt(l.qty, 10) || 1); }, 0);
  var locale = LANG === 'sv' ? 'sv-SE' : LANG === 'en' ? 'en-GB' : 'fr-FR';
  var dateStr = o.created_at ? new Date(o.created_at).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) : '';

  recap.innerHTML = '<div class="sc-card">'
    + '<div class="sc-card-head"><span class="sc-num">' + _t(T_SUCCESS.order) + ' ' + _esc(o.order_number || '') + '</span><span class="sc-date">' + _esc(dateStr) + '</span></div>'
    + '<div class="sc-sec"><p class="sc-sec-t">' + _t(T_SUCCESS.items) + '</p>'
    + lines.map(function (l) {
        var q = parseInt(l.qty, 10) || 1, p = (parseFloat(l.price) || 0) * q || parseFloat(l.total) || 0;
        return '<div class="sc-line"><span class="sc-line-name">' + _esc(l.name || '') + '</span><span class="sc-line-qty">× ' + q + '</span><span class="sc-line-price">' + _eur(p) + '</span></div>';
      }).join('')
    + '<div class="sc-totals">'
    + '<div class="sc-row"><span>' + _t(T_SUCCESS.subtotal) + '</span><span>' + _eur(subtotal) + '</span></div>'
    + (discount > 0 ? '<div class="sc-row disc"><span>' + _t(T_SUCCESS.discount) + '</span><span>−' + _eur(discount) + '</span></div>' : '')
    + '<div class="sc-row"><span>' + _t(pickup ? T_SUCCESS.pickup : T_SUCCESS.shipping) + '</span><span>' + (shipping > 0 ? _eur(shipping) : _t(pickup ? T_SUCCESS.freePickup : T_SUCCESS.free)) + '</span></div>'
    + '<div class="sc-row grand"><span>' + _t(T_SUCCESS.total) + '</span><span>' + _eur(total) + '</span></div>'
    + '</div></div></div>';
  if (confirmed) _scOfferReorder(recap, o);
}
function onLangChange() { _scRender(); }

function _scOfferReorder(recap, order) {
  if (SD_SITE.conversionReorder !== true || typeof SDDevis === 'undefined'
      || history.state?.orderView?.id !== order.id
      || !Array.isArray(order.reorder_lines)) return;
  const requested = order.reorder_lines.filter(line => line && typeof line.product_id === 'string'
    && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(line.product_id)
    && Number.isInteger(line.quantity) && line.quantity > 0 && line.quantity <= 999
    && (line.variant == null || (typeof line.variant === 'string' && line.variant.length <= 255)));
  if (!requested.length) return;

  const panel = document.createElement('section');
  panel.className = 'sc-sec';
  panel.innerHTML = '<button type="button" class="btn-outline-dark" id="sc-reorder-review"></button>'
    + '<p id="sc-reorder-status" role="status"></p>'
    + '<button type="button" class="btn-outline-dark" id="sc-reorder-confirm" disabled></button> '
    + '<a href="/panier.html" id="sc-reorder-cart"></a>';
  recap.querySelector('.sc-card')?.appendChild(panel);
  const review = panel.querySelector('#sc-reorder-review');
  const confirm = panel.querySelector('#sc-reorder-confirm');
  const status = panel.querySelector('#sc-reorder-status');
  const current = panel.querySelector('#sc-reorder-cart');
  review.textContent = _sdT('Racheter ces articles', 'Buy these items again', 'Köp de här varorna igen');
  confirm.textContent = _sdT('Ajouter les articles et voir le devis', 'Add items and review the quote', 'Lägg till varorna och visa priset');
  current.textContent = _sdT('Consulter mon panier', 'Review my current cart', 'Visa min varukorg');
  confirm.style.display = 'none';
  current.style.display = 'none';

  const readCart = function () {
    try { cart = localStorage.getItem('sd_cart') === null ? {} : _sdLSGet('sd_cart', cart); } catch (e) {}
    return JSON.stringify(cart);
  };
  review.addEventListener('click', () => {
    const snapshot = readCart();
    let rows = sdLignesPanier().map(({ key, item }) => ({ key, item, initial: item.quantity }));
    current.style.display = rows.length ? '' : 'none';
    for (const { product_id, quantity, variant } of requested) {
      const row = rows.find(entry => entry.item.id === product_id
        && (entry.item.variant || '') === (variant || ''));
      if (row) row.item.quantity += quantity;
      else rows.push({
        key: variant ? product_id + '_' + variant : product_id,
        item: { id: product_id, quantity, ...(variant ? { variant } : {}) },
        initial: 0,
      });
    }
    let partial = false;
    confirm.disabled = review.disabled = true;
    confirm.style.display = 'none';
    status.textContent = _sdT('Vérification des articles et du devis…', 'Checking items and the quote…', 'Kontrollerar varor och pris…');

    const update = function () {
      if (!panel.isConnected) return;
      if (readCart() !== snapshot) {
        review.disabled = false;
        confirm.disabled = true;
        status.textContent = _sdT('Votre panier a changé. Vérifiez le nouveau devis.', 'Your cart changed. Check the new quote.', 'Din varukorg har ändrats. Kontrollera det nya priset.');
        return;
      }
      const state = SDDevis.watch('reorder', {
        items: rows.map(row => row.item), country: SD_SITE.defaultCountry,
      }, update);
      if (state?.status === 'loading') return;
      const fault = state?.fault;
      if (!partial && fault?.code === 'OUT_OF_STOCK' && Array.isArray(fault.ajustements)) {
        const limits = new Map(fault.ajustements.filter(Boolean).map(({ index, max }) => [index, max]));
        const available = rows.map((row, index) => {
          const max = limits.get(index);
          if (!Number.isInteger(max) || max < 0) return row;
          return { ...row, item: { ...row.item, quantity: Math.min(max, row.item.quantity) } };
        });
        if (available.every(row => row.item.quantity >= row.initial)
            && available.some(row => row.item.quantity > row.initial)
            && available.some((row, index) => row.item.quantity < rows[index].item.quantity)) {
          partial = true;
          rows = available.filter(row => row.item.quantity > 0);
          update();
          return;
        }
      }
      review.disabled = false;
      const option = SDDevis.select(state, 'mondial_relay');
      if (!option) {
        status.textContent = _sdT('Le réachat est indisponible pour ces articles.', 'These items are unavailable to buy again.', 'De här varorna går inte att köpa igen just nu.');
        return;
      }
      const count = rows.reduce((total, row) => total + row.item.quantity - row.initial, 0);
      status.textContent = (partial ? _sdT('Disponibilité partielle. ', 'Partial availability. ', 'Delvis tillgängligt. ') : '')
        + count + _sdT(' article(s) à ajouter. ', ' item(s) to add. ', ' vara/or att lägga till. ')
        + _sdT('Total estimé du panier', 'Estimated cart total', 'Beräknat totalpris')
        + ' · ' + SDDevis.method(option) + ' · ' + SDDevis.amount(option.totalMinor);
      confirm.style.display = '';
      confirm.disabled = false;
      confirm.onclick = () => {
        if (readCart() !== snapshot) { update(); return; }
        for (const row of rows) {
          if (row.item.quantity > row.initial) cart[row.key] = row.item.quantity;
        }
        confirm.disabled = true;
        saveCart();
        updateCartBadge();
        location.assign('/panier.html');
      };
    };
    update();
  });
}

initPage('');

(async function () {
  var view = history.state && history.state.orderView;
  var orderId = view ? view.id : new URLSearchParams(location.search).get('order_id');
  var durableView = !!view && view.token.startsWith('r.');
  var options = view ? { headers: { Authorization: 'Bearer ' + view.token }, credentials: 'omit' } : undefined;
  var priorConsent = view && !durableView && window.sdReceiptPurchasePurposes ? window.sdReceiptPurchasePurposes() : [];
  var requested = [];
  if (!orderId) { _scState = 'error'; _scRender(); return; }
  _scState = 'loading'; _scRender();

  // Jusqu'à 8 essais : le webhook Stripe peut mettre quelques secondes à passer la commande en « payée »
  var order = null;
  for (var attempt = 0; attempt < 8; attempt++) {
    if (attempt > 0) await new Promise(function (r) { setTimeout(r, 1500); });
    try {
      if (options && priorConsent.length) {
        const currentConsent = window.sdReceiptPurchasePurposes();
        requested = priorConsent.filter(purpose => currentConsent.includes(purpose));
        if (requested.length) options.headers['X-SD-Purchase-Purposes'] = requested.join(',');
        else delete options.headers['X-SD-Purchase-Purposes'];
      }
      /* Repli sur fetch si un ancien app.js est encore en cache : sinon l'erreur,
         avalée par le catch, tuerait le récapitulatif et la conversion « achat ». */
      var res = await (window.sdFetch || fetch)(((window.SD_SITE && SD_SITE.api) || SD_API_URL) + '/api/orders/' + encodeURIComponent(orderId) + '/public', options);
      if (res.ok) {
        var d = await res.json();
        if (d.order && d.order.id === orderId) {
          order = d.order;
          if (PAID.includes(order.status) || FAILED.includes(order.status)) break;
        }
      } else if (res.status === 404) break;
    } catch (e) {}
  }
  if (!order) { _scState = 'error'; _scRender(); return; }
  _scOrder = order;
  _scState = PAID.includes(order.status) ? 'ok' : FAILED.includes(order.status) ? 'failed' : 'pending';
  if (_scState === 'ok' && !durableView && typeof sdClearPaidCheckoutCart === 'function') sdClearPaidCheckoutCart(orderId);
  _scRender();

  try { localStorage.removeItem('sd_purch_' + orderId); } catch (e) {}
  if (_scState === 'ok' && requested.length && typeof window.sdRecordReceiptPurchase === 'function') {
    await window.sdRecordReceiptPurchase(order, requested);
  } else if (_scState === 'ok' && !view && !order.purchase_measurement
      && typeof window.sdRecordReceiptPurchase === 'function' && window.sdReceiptPurchasePurposes
      && window.sdReceiptPurchasePurposes().includes('audience')) {
    /* Correctif 13/12/2026 (audit P0 v2) : en production, le retour Stripe arrive en
       ?order_id=<uuid>, sans le jeton court de PR06. Le serveur ne fournit alors aucun
       pseudonyme, et GA4 n'avait enregistré aucun achat depuis le 7/12. On dérive le
       pseudonyme dans le navigateur : SHA-256 de l'identifiant interne (un UUID), donc
       stable par commande (pas de double compte) et sans numéro de commande envoyé.
       Seule la finalité « audience » est concernée, et seulement avec l'accord du visiteur. */
    try {
      var bytes = new Uint8Array(await crypto.subtle.digest('SHA-256',
        new TextEncoder().encode('receipt-purchase-v1|audience|' + order.id)));
      var hex = Array.prototype.map.call(bytes, function (b) { return b.toString(16).padStart(2, '0'); }).join('').slice(0, 32);
      await window.sdRecordReceiptPurchase(Object.assign({}, order, { purchase_measurement: { audience: 'sd_a_' + hex } }), ['audience']);
    } catch (e) {}
  }
}());
