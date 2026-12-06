const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '../js/sd-recommandations.js'), 'utf8');
const quoteId = 'a'.repeat(64);
const devis = { items: [{ id: 'fixt', quantity: 1 }], delivery_mode: 'pickup', revision: 3 };
const offre = {
  id: 'fixt', motif: 'recette', ajouter: [{ id: 'fixt2', quantity: 1 }], retirer: [],
  totalLivreMinor: 1200, devise: 'EUR',
};

function noeud(nom) {
  const element = new EventTarget();
  return Object.assign(element, {
    nom, enfants: [], hidden: true, textContent: '',
    append(...ajouts) { this.enfants.push(...ajouts); },
    replaceChildren() { this.enfants = []; },
  });
}

function chargerClient(retour) {
  const appels = [];
  const window = {};
  vm.runInNewContext(source, {
    window, URL, location: { origin: 'http://127.0.0.1:4123' },
    document: { createElement: noeud },
    fetch: async (url, options) => {
      appels.push({ url, options });
      return retour(url);
    },
  });
  return { client: window.SDRecommandations, appels };
}

test('PR08 vitrine combine une offre courante et une mutation de panier déléguée', async () => {
  const { client, appels } = chargerClient(async () => ({ ok: true, json: async () => ({ quote_id: quoteId, offers: [offre] }) }));
  let courant = true;
  const offres = await client.charger({ api: 'http://127.0.0.1:4123', boutique: 'sc', devis, quoteId, estCourant: () => courant });
  assert.equal(appels[0].url, 'http://127.0.0.1:4123/api/panier/recommandations');
  assert.equal(appels[0].options.credentials, 'omit');
  assert.equal(appels[0].options.headers['X-Boutique'], 'sc');
  assert.deepEqual(JSON.parse(appels[0].options.body), devis);

  let choix;
  const conteneur = noeud('section');
  client.afficher(conteneur, offres, {
    titre: () => '<Produit>', formaterPrix: (montant, devise) => montant + ' ' + devise,
    choisir: selection => { choix = selection; }, action: 'Ajouter', estCourant: () => courant,
  });
  assert.equal(conteneur.hidden, false);
  assert.equal(conteneur.enfants[0].enfants[0].textContent, '<Produit>');
  assert.equal(conteneur.enfants[0].enfants[1].textContent, '1200 EUR');
  conteneur.enfants[0].enfants[2].dispatchEvent(new Event('click'));
  assert.equal(choix.id, offre.id);

  choix = null;
  courant = false;
  conteneur.enfants[0].enfants[2].dispatchEvent(new Event('click'));
  assert.equal(choix, null);
  client.afficher(conteneur, []);
  assert.equal(conteneur.hidden, true);
  assert.equal(conteneur.enfants.length, 0);
});

test('PR08 vitrine écarte les réponses tardives ou étrangères au devis, sans secours', async () => {
  let resoudre;
  let courant = true;
  const { client } = chargerClient(() => new Promise(resolve => { resoudre = resolve; }));
  const options = { api: 'http://127.0.0.1:4123', devis, quoteId, estCourant: () => courant };
  const promesse = client.charger(options);
  courant = false;
  resoudre({ ok: true, json: async () => ({ quote_id: quoteId, offers: [offre] }) });
  assert.equal((await promesse).length, 0);

  const autre = chargerClient(async () => ({ ok: true, json: async () => ({ quote_id: 'b'.repeat(64), offers: [offre] }) }));
  assert.equal((await autre.client.charger({ ...options, estCourant: undefined })).length, 0);
  assert.equal((await autre.client.charger({ ...options, api: undefined })).length, 0);
});

test('PR10 vitrine transmet uniquement la preuve courte et répète la clé de réservation fournie', async () => {
  const { client, appels } = chargerClient(async () => ({
    ok: true, json: async () => ({ etat: 'reserve_en_recette', quote_id: quoteId }),
  }));
  const options = {
    api: 'http://127.0.0.1:4123', devis, quoteId, phase: 'reserver', cartId: 'cart-fixture', jeton: 'jeton-fixture',
    preuve: 'preuve-courte-fixture', reservationId: 'reservation-stable',
  };
  assert.equal(await client.pilote(options), null);
  assert.equal(appels.length, 0);
  await client.pilote({ ...options, choixRecette: true });
  await client.pilote({ ...options, choixRecette: true });
  assert.equal(appels[0].url, 'http://127.0.0.1:4123/api/panier/recommandations/pilote');
  const attendue = { phase: 'reserver', choixRecette: true, devis, quote_id: quoteId, cartId: 'cart-fixture',
    jeton: 'jeton-fixture', preuve: 'preuve-courte-fixture', reservation_id: 'reservation-stable' };
  assert.deepEqual(JSON.parse(appels[0].options.body), attendue);
  assert.deepEqual(appels[1].options, appels[0].options);
});
