/* Offres du panier. Le devis reste la source du montant appliqué au checkout. */
(function () {
  'use strict';

  var VIDE = [];
  var SHA = /^[0-9a-f]{64}$/;

  function origineApi(valeur) {
    if (typeof valeur !== 'string' || !valeur.trim()) return null;
    try {
      var url = new URL(valeur, location.origin);
      return /^(https?:)$/.test(url.protocol) && !url.username && !url.password ? url.origin : null;
    } catch (e) { return null; }
  }

  function correspond(options, resultat) {
    return resultat && resultat.quote_id === options.quoteId &&
      (!options.estCourant || options.estCourant(options.quoteId) === true);
  }

  async function requete(options, suffixe, corps) {
    var api = origineApi(options.api);
    if (!api || !SHA.test(options.quoteId || '') || (options.estCourant && !options.estCourant(options.quoteId))) return null;
    try {
      var entetes = { 'Content-Type': 'application/json' };
      if (options.boutique) entetes['X-Boutique'] = options.boutique;
      var reponse = await fetch(api + '/api/panier/recommandations' + suffixe, {
        method: 'POST', headers: entetes, body: JSON.stringify(corps), signal: options.signal,
        cache: 'no-store', credentials: 'omit'
      });
      if (!reponse.ok) return null;
      var resultat = await reponse.json();
      return correspond(options, resultat) ? resultat : null;
    } catch (e) { return null; }
  }

  function offreValide(offre) {
    return offre && typeof offre.id === 'string' && Array.isArray(offre.ajouter) &&
      offre.ajouter.length >= 1 && offre.ajouter.length <= 2 && Array.isArray(offre.retirer) &&
      /^[A-Z]{3}$/.test(offre.devise || '') && Number.isSafeInteger(offre.totalLivreMinor) && offre.totalLivreMinor >= 0;
  }

  async function charger(options) {
    var corps = options.livraison ? Object.assign({}, options.devis, { livraison: options.livraison }) : options.devis;
    var resultat = await requete(options, '', corps);
    return resultat && Array.isArray(resultat.offers) ? resultat.offers.filter(offreValide).slice(0, 2) : VIDE;
  }

  // La preuve courte vient de la fixture. La clé de signature ne circule jamais ici.
  async function pilote(options) {
    if (options.choixRecette !== true || (options.phase !== 'affecter' && options.phase !== 'reserver')) return null;
    return requete(options, '/pilote', {
      phase: options.phase, choixRecette: true, devis: options.devis, quote_id: options.quoteId, cartId: options.cartId,
      jeton: options.jeton, preuve: options.preuve, reservation_id: options.reservationId
    });
  }

  function afficher(conteneur, offres, options) {
    if (!conteneur) return;
    conteneur.replaceChildren();
    conteneur.hidden = true;
    if (!options || typeof options.titre !== 'function' || typeof options.formaterPrix !== 'function' ||
        typeof options.choisir !== 'function' || typeof options.action !== 'string') return;

    (Array.isArray(offres) ? offres : VIDE).filter(offreValide).slice(0, 2).forEach(function (offre) {
      var intitule = options.titre(offre);
      if (!intitule) return;
      var ligne = document.createElement('div');
      var titre = document.createElement('span');
      titre.textContent = intitule;
      var total = document.createElement('strong');
      total.textContent = options.formaterPrix(offre.totalLivreMinor, offre.devise, offre);
      var bouton = document.createElement('button');
      bouton.type = 'button';
      bouton.textContent = options.action;
      bouton.addEventListener('click', function () {
        if (!options.estCourant || options.estCourant() === true) options.choisir(offre);
      });
      ligne.append(titre, total, bouton);
      conteneur.append(ligne);
      conteneur.hidden = false;
    });
  }

  window.SDRecommandations = { charger: charger, afficher: afficher, pilote: pilote };
})();
