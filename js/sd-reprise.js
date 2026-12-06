(function () {
  const root = document.getElementById('sd-cart-recovery');
  if (!root || SD_SITE.conversionCartRecovery !== true) return;
  const save = root.querySelector('#sd-recovery-save');
  const mail = root.querySelector('#sd-recovery-recipe-mail');
  const confirm = root.querySelector('#sd-recovery-apply');
  const link = root.querySelector('#sd-recovery-link');
  const status = root.querySelector('[role=status]');
  let token = history.state?.cartRecovery;
  let decision = null;
  const validId = /^[a-f0-9-]{36}$/i;
  const hasCart = () => Object.values(cart).some(qty => qty > 0);
  const revision = () => JSON.stringify([localStorage.getItem(SD_CART_REVISION_KEY), cart]);
  function refresh() {
    save.hidden = !hasCart();
    root.hidden = !hasCart() && !token;
  }
  async function post(path, body) {
    const res = await sdFetch(SD_SITE.api + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: window.AbortSignal?.timeout?.(7000),
    });
    if (!res.ok) throw new Error('Panier indisponible');
    return res.json();
  }
  const recovery = body => post('/api/panier/reprise', body);
  save.textContent = _sdT('Créer un lien de reprise', 'Create a link to this cart', 'Skapa en länk till kundvagnen');
  refresh();
  window.addEventListener('sd:panier-modifie', refresh);

  save.addEventListener('click', async () => {
    if (!hasCart()) return;
    save.disabled = true;
    link.hidden = true;
    mail.hidden = true;
    status.textContent = '';
    try {
      const cartId = _sdLSGet(SD_OPERATIONAL_CART_KEY, null)?.id || sdCheckoutAttempt(sdCheckoutCartSnapshot())?.cartId;
      if (!cartId) throw new Error('Panier indisponible');
      const saved = await recovery({
        action: 'create', requested: true, cartId,
        items: sdLignesPanier().map(line => line.item),
        country: window._relayCountry || SD_SITE.defaultCountry,
        ...(window._deliveryMode ? { delivery_mode: window._deliveryMode } : {}),
      });
      if (!/^[\w-]{30,80}$/.test(saved.token)) throw new Error('Lien indisponible');
      const url = new URL('/panier.html', location.origin);
      url.hash = 'reprise=' + saved.token;
      link.href = url.href;
      link.textContent = _sdT('Lien vers ce panier', 'Link to this cart', 'Länk till kundvagnen');
      link.hidden = false;
      if (SD_SITE.conversionRecoveryEmailFixture === true && location.protocol === 'http:' &&
          ['127.0.0.1', '[::1]'].includes(location.hostname)) {
        mail.hidden = false;
        mail.onclick = async () => {
          mail.disabled = true;
          try {
            const response = await sdFetch(SD_SITE.api + '/api/panier/reprise', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'email', requested: true, token: saved.token }),
            });
            status.textContent = response.status === 204 ? 'Courriel de recette collecté'
              : response.status === 202 ? 'Collecte en cours' : 'Collecte indisponible';
          } catch { status.textContent = 'Collecte indisponible'; }
          finally { mail.disabled = false; }
        };
      }
      status.textContent = _sdT('Votre lien de reprise est prêt.', 'Your cart link is ready.', 'Din kundvagnslänk är klar.');
    } catch {
      status.textContent = _sdT('Le lien est temporairement indisponible.', 'The link is temporarily unavailable.', 'Länken är tillfälligt otillgänglig.');
    } finally { save.disabled = false; }
  });

  async function prepare() {
    confirm.hidden = true;
    decision = null;
    const before = revision();
    const empty = !hasCart();
    try {
      const saved = await recovery({ action: 'open', token });
      if (!Array.isArray(saved.items) || !validId.test(saved.cartId)) throw new Error('Panier indisponible');
      const cle = ligne => {
        const produit = _sdFindProd(ligne.id);
        const id = String(produit?.uuid || ligne.id);
        return id + (ligne.variant ? '_' + ligne.variant : '');
      };
      const next = {};
      for (const { item } of sdLignesPanier()) {
        const key = cle(item);
        next[key] = (next[key] || 0) + item.quantity;
      }
      for (const line of saved.items) {
        if ((!validId.test(line.id) && !/^\d{1,9}$/.test(line.id)) || !Number.isSafeInteger(line.quantity) ||
            line.quantity < 1 || line.quantity > 999 || (line.variant != null && typeof line.variant !== 'string')) {
          throw new Error('Article indisponible');
        }
        const key = cle(line);
        next[key] = Math.max(next[key] || 0, line.quantity);
      }
      const items = Object.entries(next).filter(([, qty]) => qty > 0).map(([key, quantity]) => {
        const i = key.indexOf('_');
        return { id: i < 0 ? key : key.slice(0, i), quantity, ...(i >= 0 ? { variant: key.slice(i + 1) } : {}) };
      });
      const mode = empty ? saved.delivery_mode : window._deliveryMode;
      const country = empty ? saved.country : (window._relayCountry || SD_SITE.defaultCountry);
      const quote = await post('/api/panier/devis', { items, country, ...(mode ? { delivery_mode: mode } : {}) });
      const option = mode ? quote.selected : SDDevis.select({ response: quote });
      if (!option || (mode && option.mode !== mode) || !Number.isSafeInteger(option.totalMinor) ||
          quote.currency !== SD_SITE.currency || before !== revision()) {
        throw new Error('Devis indisponible');
      }
      decision = { next, empty, before, saved };
      status.textContent = _sdT('Total actuel estimé ', 'Current estimated total ', 'Beräknad totalsumma ') + SDDevis.amount(option.totalMinor);
      confirm.textContent = empty ? _sdT('Restaurer ce panier', 'Restore this cart', 'Återställ kundvagnen')
        : _sdT('Fusionner avec mon panier', 'Merge with my current cart', 'Lägg till i min kundvagn');
      confirm.hidden = false;
    } catch {
      status.textContent = _sdT('Ce panier ou son devis est indisponible. Votre panier actuel est conservé.',
        'This cart or its quote is unavailable. Your current cart is saved.', 'Kundvagnen eller priset är inte tillgängligt. Din kundvagn är sparad.');
    }
  }
  if (token) void prepare();
  confirm.addEventListener('click', () => {
    if (!decision) return;
    if (decision.before !== revision()) { void prepare(); return; }
    const { next, empty, saved } = decision;
    if (empty) {
      localStorage.setItem(SD_OPERATIONAL_CART_KEY, JSON.stringify({ id: saved.cartId, pending: false }));
      localStorage.removeItem(SD_CHECKOUT_ATTEMPT_KEY);
      sessionStorage.removeItem('sd_reprise');
      window._reprise = null;
      if (saved.country) window._relayCountry = saved.country;
    }
    cart = next;
    saveCart();
    updateCartBadge();
    renderCartDrawer();
    if (empty && saved.delivery_mode) setDeliveryMode(saved.delivery_mode);
    renderCartPageFull();
    history.replaceState(Object.assign({}, history.state, { cartRecovery: null }), '', location.pathname + location.search);
    confirm.hidden = true;
    decision = null;
    token = null;
    status.textContent = _sdT('Panier restauré.', 'Cart restored.', 'Kundvagnen har återställts.');
    refresh();
  });
}());
