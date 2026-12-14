/* Bon de commande B2B : lecture, signature en ligne, puis acompte par
 * virement (coordonnées du bon, le client annonce l'avoir fait) ou par
 * carte (Stripe).
 *
 * Le contenu du bon (client, lignes, prix) n'est jamais dans ce dépôt : la
 * page le lit sur /api/bon-commande avec le jeton du lien (?t=…). Les
 * montants affichés et payés sont ceux calculés par le serveur ; la page
 * n'en envoie aucun. Tout texte venant du bon ou du signataire est posé en
 * textContent, jamais en HTML.
 */
(function () {
  'use strict';

  var params = new URLSearchParams(location.search);
  var jeton = params.get('t') || '';
  var retour = params.get('paiement'); // 'ok' | 'annule' au retour de Stripe
  var local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var API = (local && params.get('api')) || (typeof SD_API_URL !== 'undefined' ? SD_API_URL : 'https://admin.swedishcravings.fr');
  var page = document.getElementById('page');
  var CONTACT = 'contact@swedishcravings.fr';

  /* Le paramètre de retour Stripe ne doit pas rester dans l'adresse
     (un rechargement ne doit pas réafficher « paiement interrompu »). */
  if (retour) {
    params.delete('paiement');
    history.replaceState(null, '', location.pathname + '?' + params.toString());
  }

  /* ── Petits outils ─────────────────────────────────────────────── */
  function h(tag, attrs, enfants) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    (enfants || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }
  var eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
  function fmt(n) { return eur.format(Number(n) || 0); }
  function fmtPct(p) { return String(p).replace('.', ',') + ' %'; }
  function fmtQte(n) { return new Intl.NumberFormat('fr-FR').format(n); }
  function fmtDate(iso, heure) {
    if (!iso) return '';
    var d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + 'T12:00:00') : new Date(iso);
    var o = { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' };
    if (heure) { o.hour = '2-digit'; o.minute = '2-digit'; }
    return d.toLocaleString('fr-FR', o).replace(':', ' h ');
  }
  function liste(arr) { return Array.isArray(arr) ? arr : []; }
  function puce(item) {
    if (item && typeof item === 'object') return h('li', null, [h('b', { text: item.t || '' }), item.x ? ' ' + item.x : '']);
    return h('li', { text: String(item || '') });
  }

  function vider() { while (page.firstChild) page.removeChild(page.firstChild); }
  function bandeau(type, titre, texte) {
    return h('div', { class: 'bandeau' + (type ? ' ' + type : ''), role: type === 'alerte' ? 'alert' : 'status' }, [
      titre ? h('span', { class: 'titre-b', text: titre }) : null,
      texte ? h('span', { text: texte }) : null,
    ]);
  }
  function erreurPage(titre, texte) {
    vider();
    page.appendChild(bandeau('alerte', titre, texte));
  }

  async function lire() {
    var r = await fetch(API + '/api/bon-commande?t=' + encodeURIComponent(jeton), { cache: 'no-store' });
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok) { var e = new Error(d.error || 'Erreur'); e.status = r.status; throw e; }
    return d;
  }

  /* ── Le document ───────────────────────────────────────────────── */
  function rendreDocument(bon) {
    var doc = bon.document || {};
    var m = bon.montants || {};
    var em = doc.emetteur || {};
    var cl = doc.client || {};
    var lignesM = liste(m.lignes);

    var corps = liste(doc.lignes).map(function (l, i) {
      var mm = lignesM[i] || {};
      return h('tr', null, [
        h('td', null, [h('span', { class: 'des', text: l.designation || '' }), l.detail ? h('span', { class: 'det', text: l.detail }) : null]),
        h('td', { 'data-l': 'Format', text: l.format || '' }),
        h('td', { 'data-l': 'DLUO février 2028' }, [l.dluo ? h('span', { class: 'badge', text: l.dluo }) : null]),
        h('td', { class: 'n', 'data-l': 'Quantité', text: fmtQte(l.quantite) }),
        h('td', { class: 'n', 'data-l': 'P.U. HT' }, [h('span', { class: 'prix', text: fmt(mm.pu_ht) })]),
        h('td', { class: 'n', 'data-l': 'Total HT' }, [h('span', { class: 'tot', text: fmt(mm.total_ht) })]),
      ]);
    });

    var pct = bon.acompte_pct;
    return h('article', { class: 'doc', 'aria-label': 'Bon de commande ' + bon.reference }, [
      h('div', { class: 'doc-in' }, [
        h('header', { class: 'ent' }, [
          h('img', { class: 'logo', src: '/img/sc-logo-horizontal.jpg', alt: 'Swedish Cravings' }),
          h('div', { class: 'ent-titre' }, [
            h('h1', { text: doc.titre || 'Bon de commande' }),
            h('dl', { class: 'meta' }, [
              h('dt', { text: 'N°' }), h('dd', { text: bon.reference }),
              h('dt', { text: 'Date' }), h('dd', { text: fmtDate(doc.date) }),
              doc.devis ? h('dt', { text: 'Devis' }) : null, doc.devis ? h('dd', { text: doc.devis }) : null,
            ]),
          ]),
        ]),
        h('section', { class: 'parties' }, [
          h('div', { class: 'partie' }, [h('div', { class: 'etiq', text: 'Fournisseur' }), h('div', { class: 'nom', text: em.nom || '' })]
            .concat(liste(em.lignes).map(function (t) { return h('p', { text: t }); }))),
          h('div', { class: 'partie client' }, [h('div', { class: 'etiq', text: 'Client' }), h('div', { class: 'nom', text: cl.nom || '' })]
            .concat(liste(cl.lignes).map(function (t) { return h('p', { text: t }); }))),
        ]),
        h('section', { class: 'objet' }, [
          h('div', null, [h('div', { class: 'etiq', text: 'Objet' }), h('h2', { text: doc.objet || '' }), doc.sous_titre ? h('p', { text: doc.sous_titre }) : null]),
          h('div', { class: 'pastille' }, [h('b', { text: fmt(m.total_ht) }), h('span', { text: 'HT · ' + (doc.mention_tva_courte || 'TVA non applicable') })]),
        ]),
        h('table', { class: 'lignes' }, [
          h('thead', null, [h('tr', null, [
            h('th', { scope: 'col', text: 'Produit' }), h('th', { scope: 'col', text: 'Format' }), h('th', { scope: 'col', text: 'DLUO fév. 2028' }),
            h('th', { scope: 'col', class: 'n', text: 'Qté' }), h('th', { scope: 'col', class: 'n', text: 'P.U. HT' }), h('th', { scope: 'col', class: 'n', text: 'Total HT' }),
          ])]),
          h('tbody', null, corps),
        ]),
        h('section', { class: 'bas' }, [
          h('p', { class: 'legende', text: doc.legende || '' }),
          h('div', null, [
            h('div', { class: 'totaux' }, [
              h('div', null, [h('span', { text: 'Total HT' }), h('span', { text: fmt(m.total_ht) })]),
              h('div', null, [h('span', { text: 'TVA' }), h('span', { text: 'non applicable' })]),
              h('div', { class: 'net' }, [h('span', { text: 'Net à payer' }), h('span', { text: fmt(m.total_ht) })]),
              h('div', { class: 'acompte' }, [h('span', { text: 'Acompte ' + fmtPct(pct) + ' à la commande' }), h('span', { text: fmt(m.acompte) })]),
              h('div', { class: 'solde' }, [h('span', { text: 'Solde ' + fmtPct(Math.round((100 - pct) * 100) / 100) + ' à la livraison' }), h('span', { text: fmt(m.solde) })]),
            ]),
            h('p', { class: 'tva', text: doc.mention_tva || '' }),
          ]),
        ]),
        doc.livraison ? h('p', { class: 'livraison' }, [h('b', { text: 'Livraison prévue : ' }), doc.livraison]) : null,
        h('section', { class: 'blocs' }, [
          h('div', null, [h('div', { class: 'etiq', text: 'Inclus dans la commande' }), h('ul', null, liste(doc.inclus).map(puce))]),
          h('div', null, [h('div', { class: 'etiq', text: 'Conditions' }), h('ul', null, liste(doc.conditions).map(puce))]),
        ]),
        h('section', { class: 'accord', id: 'accord', 'aria-labelledby': 'accord-t' }, [
          h('div', { class: 'etiq', id: 'accord-t', text: 'Bon pour accord · ' + (cl.nom || 'le client') }),
        ]),
        h('div', { class: 'merci' }, [
          h('div', null, [h('em', { text: doc.merci || 'Merci pour votre confiance.' }), em.signataire ? h('small', { text: em.signataire }) : null]),
        ]),
        h('footer', { class: 'pied' }, [h('span', { text: doc.pied || em.nom || '' }), h('span', { text: 'Bon de commande ' + bon.reference + (doc.contact ? ' · ' + doc.contact : '') })]),
      ]),
    ]);
  }

  /* ── Bloc signé ────────────────────────────────────────────────── */
  function rendreSigne(bon, zone) {
    var s = bon.signature || {};
    zone.appendChild(h('div', { class: 'signe' }, [
      h('div', null, [
        h('p', { class: 'mention-s', text: '« ' + (s.mention || 'Bon pour accord') + ' »' }),
        h('p', null, [h('b', { text: s.nom || '' }), s.fonction ? ', ' + s.fonction : '']),
        h('p', { text: 'Signé électroniquement le ' + fmtDate(s.signe_le, true) + (s.email ? ' · ' + s.email : '') }),
        s.adresse_livraison ? h('p', { text: 'Livraison : ' + s.adresse_livraison.replace(/\n+/g, ', ') }) : null,
        s.reference_client ? h('p', { text: 'Votre référence : ' + s.reference_client }) : null,
      ]),
      s.image ? h('img', { src: s.image, alt: 'Signature de ' + (s.nom || 'le signataire') }) : null,
    ]));
    if (bon.empreinte_document) {
      zone.appendChild(h('p', { class: 'empreinte', text: 'Empreinte du document signé (SHA-256) : ' + bon.empreinte_document }));
    }
  }

  /* ── Règlement de l'acompte (bon signé) ────────────────────────── */
  function virementDe(bon) {
    var v = ((bon.document || {}).paiement || {}).virement;
    return v && v.iban ? v : null;
  }

  function copierTexte(texte, btn) {
    navigator.clipboard.writeText(texte).then(function () {
      btn.textContent = 'Copié ✓';
      setTimeout(function () { btn.textContent = 'Copier'; }, 2000);
    }, function () { /* copie refusée : l'IBAN reste lisible et sélectionnable */ });
  }

  /* Coordonnées du virement : imprimées avec le bon signé. */
  function coordonnees(bon, v) {
    var m = bon.montants || {};
    var copier = null;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      copier = h('button', { type: 'button', class: 'lien copier', text: 'Copier', 'aria-label': 'Copier l’IBAN' });
      copier.addEventListener('click', function () { copierTexte(v.iban.replace(/\s+/g, ''), copier); });
    }
    var lignes = [
      ['Titulaire', h('dd', { text: v.titulaire || '' })],
      ['IBAN', h('dd', null, [h('span', { class: 'iban', text: v.iban }), copier])],
      ['BIC', h('dd', { text: v.bic || '' })],
      v.banque ? ['Banque', h('dd', { text: v.banque })] : null,
      ['Montant', h('dd', null, [h('span', { class: 'montant', text: fmt(m.acompte) })])],
      ['Libellé à indiquer', h('dd', null, [h('b', { text: bon.reference })])],
    ];
    var enfants = [];
    lignes.forEach(function (l) { if (l) enfants.push(h('dt', { text: l[0] }), l[1]); });
    return h('dl', { class: 'coord' }, enfants);
  }

  function zonePaiement(bon, zone) {
    var m = bon.montants || {};
    var v = virementDe(bon);
    var err = h('p', { class: 'erreur', role: 'alert', hidden: true });
    var carte = h('button', { class: v ? 'btn btn-sec' : 'btn', type: 'button', text: (v ? 'Payer par carte · ' : 'Payer l’acompte · ') + fmt(m.acompte) });
    carte.addEventListener('click', function () { envoyer({ t: jeton, paiement: 'carte' }, carte, err, 'Ouverture du paiement…'); });

    var blocs = [h('h3', { text: 'Régler l’acompte de ' + fmt(m.acompte) })];
    if (v) {
      var vir = h('button', { class: 'btn', type: 'button', text: 'J’ai effectué le virement' });
      vir.addEventListener('click', function () { envoyer({ t: jeton, paiement: 'virement' }, vir, err, 'Enregistrement…'); });
      blocs.push(
        h('div', { class: 'option' }, [
          h('div', { class: 'option-t', text: 'Par virement bancaire' }),
          coordonnees(bon, v),
          h('div', { class: 'payer' }, [
            vir,
            h('p', { class: 'securise', text: 'Cliquez une fois le virement passé : cette page affichera « Acompte reçu » dès son arrivée sur notre compte.' }),
          ]),
        ]),
        h('p', { class: 'ou no-print', text: 'ou' }),
        h('div', { class: 'option no-print' }, [
          h('div', { class: 'option-t', text: 'Par carte bancaire' }),
          h('div', { class: 'payer' }, [carte, h('p', { class: 'securise', text: 'Paiement sécurisé par Stripe.' })]),
        ]));
    } else {
      blocs.push(h('div', { class: 'payer' }, [carte, h('p', { class: 'securise', text: 'Paiement sécurisé par Stripe.' })]));
    }
    blocs.push(err, h('p', { class: 'securise solde-n', text: 'Le solde de ' + fmt(m.solde) + ' sera facturé à la livraison.' }));
    zone.appendChild(h('div', { class: 'reglement' }, blocs));
  }

  function zoneVirementAnnonce(bon, zone) {
    var m = bon.montants || {};
    var v = virementDe(bon);
    zone.appendChild(h('div', { class: 'reglement' }, [
      h('h3', { text: 'Virement de l’acompte annoncé' }),
      h('p', { class: 'securise', text: 'Indiqué le ' + fmtDate(bon.virement_annonce_le, true) + '. Le solde de ' + fmt(m.solde) + ' sera facturé à la livraison.' }),
      v ? h('div', { class: 'option' }, [h('div', { class: 'option-t', text: 'Rappel des coordonnées' }), coordonnees(bon, v)]) : null,
    ]));
  }

  async function envoyer(corps, btn, err, attente) {
    var libelle = btn.textContent;
    btn.disabled = true; btn.textContent = attente;
    err.hidden = true;
    try {
      var r = await fetch(API + '/api/bon-commande', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps),
      });
      var d = await r.json().catch(function () { return {}; });
      if (r.ok && d.url) { location.href = d.url; return; }
      /* Signé, ou virement annoncé : on réaffiche le bon à jour, à
         l'endroit du règlement. */
      if (r.ok) {
        await charger();
        var reg = page.querySelector('.reglement');
        if (reg) reg.scrollIntoView({ block: 'start' });
        return;
      }
      /* Signé mais paiement pas parti : on réaffiche le bon signé, avec
         ses moyens de paiement, et le message d'erreur en tête. */
      if (d.signe) { await charger(d.error || 'Le paiement n’a pas pu démarrer.'); return; }
      err.textContent = d.error || 'Une erreur est survenue, réessayez.';
      err.hidden = false;
    } catch (e) {
      err.textContent = 'Connexion impossible. Vérifiez votre réseau et réessayez.';
      err.hidden = false;
    }
    btn.disabled = false; btn.textContent = libelle;
  }

  /* ── Formulaire de signature ───────────────────────────────────── */
  function zoneSignature(bon, zone) {
    var cl = (bon.document || {}).client || {};
    var sug = cl.signataire || {};
    var m = bon.montants || {};
    /* Avec un virement proposé, on signe d'abord puis on choisit le moyen
       de paiement ; sans virement, la signature mène droit à Stripe. */
    var v = virementDe(bon);

    function champ(id, label, attrs, large, opt) {
      var input = h(attrs.tag || 'input', Object.assign({ id: id, name: id }, attrs, { tag: null }));
      return h('div', { class: 'champ' + (large ? ' large' : '') + (id === 'mention' ? ' mention' : '') }, [
        h('label', { for: id }, [label, opt ? h('i', { text: ' (facultatif)' }) : null]), input,
      ]);
    }
    var f = h('form', { class: 'form-accord', novalidate: true }, [
      h('div', { class: 'grille' }, [
        champ('nom', 'Nom et prénom', { type: 'text', autocomplete: 'name', required: true, maxlength: 120, value: sug.nom || '' }),
        champ('fonction', 'Fonction', { type: 'text', autocomplete: 'organization-title', required: true, maxlength: 120, value: sug.fonction || '' }),
        champ('email', 'E-mail', { type: 'email', autocomplete: 'email', required: true, maxlength: 200, value: sug.email || '' }),
        champ('reference_client', 'Votre n° de commande interne', { type: 'text', maxlength: 80 }, false, true),
        champ('adresse_livraison', 'Adresse de livraison', { tag: 'textarea', rows: 4, required: true, maxlength: 500 }, true),
        champ('mention', 'Recopiez la mention « Bon pour accord »', { type: 'text', required: true, maxlength: 40, autocomplete: 'off', autocapitalize: 'sentences', spellcheck: 'false' }, true),
      ]),
      h('div', { class: 'champ large', style: 'margin-top:14px' }, [
        h('label', { id: 'sig-l', text: 'Signature' }),
        h('div', { class: 'zone-sig', id: 'zone-sig' }, [
          h('canvas', { id: 'sig', role: 'img', 'aria-labelledby': 'sig-l', tabindex: '0' }),
          h('div', { class: 'ligne-sig' }), h('span', { class: 'invite', text: 'Signez ici avec la souris ou le doigt' }),
        ]),
        h('div', { class: 'sig-actions' }, [h('span', { text: 'La signature est enregistrée avec la date et l’heure.' }), h('button', { type: 'button', class: 'lien', id: 'sig-effacer', text: 'Effacer' })]),
      ]),
      h('label', { class: 'case' }, [
        h('input', { type: 'checkbox', id: 'accepte', required: true }),
        h('span', { text: 'J’accepte le présent bon de commande, ses prix et ses conditions au nom de ' + (cl.nom || 'la société cliente') + ', et je certifie être habilité(e) à l’engager.' }),
      ]),
      h('input', { type: 'text', name: 'website', tabindex: '-1', autocomplete: 'off', class: 'vh', 'aria-hidden': 'true' }),
      h('p', { class: 'erreur', id: 'form-err', role: 'alert', hidden: true }),
      h('div', { class: 'payer' }, [
        h('button', { class: 'btn', type: 'submit', id: 'signer', text: v ? 'Signer le bon de commande' : 'Signer et payer l’acompte · ' + fmt(m.acompte) }),
        h('p', { class: 'securise', text: v
          ? 'Vous réglerez ensuite l’acompte de ' + fmt(m.acompte) + ' par virement ou par carte. Le solde de ' + fmt(m.solde) + ' sera facturé à la livraison.'
          : 'Vous serez dirigé(e) vers le paiement sécurisé Stripe. Le solde de ' + fmt(m.solde) + ' sera facturé à la livraison.' }),
      ]),
    ]);
    zone.appendChild(f);
    f.querySelector('#adresse_livraison').value = cl.adresse_livraison || '';

    var pad = tablette(f.querySelector('#sig'), f.querySelector('#zone-sig'));
    f.querySelector('#sig-effacer').addEventListener('click', pad.effacer);
    /* Un champ corrigé perd son rouge ; le message part à la correction suivante. */
    f.addEventListener('input', function (ev) {
      if (ev.target.getAttribute('aria-invalid') === 'true') ev.target.setAttribute('aria-invalid', 'false');
    });

    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var err = f.querySelector('#form-err');
      var v = function (id) { return f.querySelector('#' + id).value.trim(); };
      var manque = null;
      ['nom', 'fonction', 'email', 'adresse_livraison', 'mention'].forEach(function (id) {
        var el = f.querySelector('#' + id);
        var ko = !el.value.trim() || (id === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(el.value.trim()))
          || (id === 'mention' && !mentionOk(el.value));
        el.setAttribute('aria-invalid', ko ? 'true' : 'false');
        if (ko && !manque) manque = el;
      });
      var msg = null;
      if (manque) msg = manque.id === 'mention' ? 'Recopiez exactement la mention « Bon pour accord ».' : 'Complétez les champs en rouge.';
      else if (!pad.aEncre()) msg = 'Signez dans le cadre prévu.';
      else if (!f.querySelector('#accepte').checked) msg = 'Cochez la case d’acceptation pour signer.';
      if (msg) {
        err.textContent = msg; err.hidden = false;
        (manque || (!pad.aEncre() ? f.querySelector('#sig') : f.querySelector('#accepte'))).focus();
        return;
      }
      envoyer({
        t: jeton, nom: v('nom'), fonction: v('fonction'), email: v('email'), reference_client: v('reference_client'),
        adresse_livraison: v('adresse_livraison'), mention: v('mention'), accepte: true, image: pad.image(),
        website: f.querySelector('[name=website]').value, paiement: v ? undefined : 'carte',
      }, f.querySelector('#signer'), err, 'Signature en cours…');
    });
  }

  function mentionOk(s) {
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[«»"'“”.!:]/g, ' ').replace(/\s+/g, ' ').trim() === 'bon pour accord';
  }

  /* Tablette de signature : tracé lissé, aux pixels de l'écran, exporté
     en PNG de 600 px de large au plus (quelques Ko). */
  function tablette(canvas, cadre) {
    var ctx = canvas.getContext('2d');
    var traits = [], courant = null;
    function taille() {
      var r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dessiner(ctx, r.width);
    }
    function dessiner(c, larg) {
      c.clearRect(0, 0, c.canvas.width, c.canvas.height);
      c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = '#1B2118';
      c.lineWidth = Math.max(1.6, Math.min(2.6, larg / 260));
      traits.forEach(function (t) {
        c.beginPath();
        c.moveTo(t[0].x, t[0].y);
        if (t.length === 1) c.lineTo(t[0].x + 0.1, t[0].y + 0.1);
        for (var i = 1; i < t.length - 1; i++) {
          var mx = (t[i].x + t[i + 1].x) / 2, my = (t[i].y + t[i + 1].y) / 2;
          c.quadraticCurveTo(t[i].x, t[i].y, mx, my);
        }
        if (t.length > 1) c.lineTo(t[t.length - 1].x, t[t.length - 1].y);
        c.stroke();
      });
    }
    function pt(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    canvas.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      courant = [pt(e)]; traits.push(courant);
      cadre.classList.add('encre');
      dessiner(ctx, canvas.getBoundingClientRect().width);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!courant) return;
      courant.push(pt(e));
      dessiner(ctx, canvas.getBoundingClientRect().width);
    });
    function fin() { courant = null; }
    canvas.addEventListener('pointerup', fin);
    canvas.addEventListener('pointercancel', fin);
    window.addEventListener('resize', taille);
    taille();
    return {
      aEncre: function () { return traits.some(function (t) { return t.length > 2; }); },
      effacer: function () { traits = []; cadre.classList.remove('encre'); taille(); },
      image: function () {
        var r = canvas.getBoundingClientRect();
        var k = Math.min(1, 600 / r.width);
        var o = document.createElement('canvas');
        o.width = Math.round(r.width * k); o.height = Math.round(r.height * k);
        var c = o.getContext('2d');
        c.setTransform(k, 0, 0, k, 0, 0);
        dessiner(c, r.width);
        return o.toDataURL('image/png');
      },
    };
  }

  /* ── Assemblage selon le statut ────────────────────────────────── */
  function afficher(bon, message) {
    vider();
    var m = bon.montants || {};
    if (bon.est_test) page.appendChild(h('div', { class: 'test', text: 'Bon de test · paiement en mode test Stripe, aucun débit réel' }));

    if (bon.statut === 'acompte_paye') {
      page.appendChild(bandeau('ok', 'Acompte reçu, merci !',
        'Nous avons bien reçu votre acompte de ' + fmt(bon.acompte_montant_paye != null ? bon.acompte_montant_paye : m.acompte)
        + (bon.acompte_paye_le ? ' le ' + fmtDate(bon.acompte_paye_le) : '')
        + '. Nous lançons la commande auprès de nos fournisseurs et vous confirmons la date de livraison par e-mail.'));
    } else if (bon.statut === 'paiement_en_cours') {
      page.appendChild(bandeau('', 'Paiement en cours de validation',
        'Votre paiement a bien été transmis. Il sera confirmé dès que votre banque l’aura validé : nous vous écrirons à ce moment-là.'));
    } else if (bon.statut === 'virement_annonce') {
      page.appendChild(bandeau('ok', 'Merci, virement noté',
        'Vous avez indiqué avoir fait le virement de l’acompte de ' + fmt(m.acompte) + '. Cette page affichera « Acompte reçu » dès son arrivée sur notre compte.'));
    } else if (message) {
      page.appendChild(bandeau('alerte', null, message));
    } else if (bon.statut === 'signe') {
      page.appendChild(bandeau('', 'Bon de commande signé',
        'Votre signature est enregistrée. Il reste à régler l’acompte de ' + fmt(m.acompte)
        + (virementDe(bon) ? ', par virement ou par carte (en bas de page),' : '') + ' pour lancer la commande.'));
    } else if (bon.expire) {
      page.appendChild(bandeau('alerte', 'Ce bon de commande a expiré', 'Écrivez-nous à ' + CONTACT + ' : nous vous en enverrons un nouveau.'));
    }

    var article = rendreDocument(bon);
    page.appendChild(article);
    var zone = article.querySelector('#accord');

    if (bon.statut === 'a_signer' && !bon.expire) {
      zoneSignature(bon, zone);
    } else if (bon.signature) {
      rendreSigne(bon, zone);
      if (bon.statut === 'signe') zonePaiement(bon, zone);
      else if (bon.statut === 'virement_annonce') zoneVirementAnnonce(bon, zone);
    }

    if (bon.statut === 'signe' || bon.statut === 'virement_annonce' || bon.statut === 'acompte_paye' || bon.statut === 'paiement_en_cours') {
      page.appendChild(h('div', { class: 'actions-doc' }, [
        h('button', { class: 'btn btn-sec', type: 'button', text: 'Imprimer / enregistrer en PDF', onclick: function () { window.print(); } }),
      ]));
    }
  }

  async function charger(message) {
    try {
      var bon = await lire();
      if (bon.statut === 'annule') { erreurPage('Bon de commande annulé', 'Ce bon de commande n’est plus valable. Pour toute question : ' + CONTACT + '.'); return; }
      afficher(bon, message);
      return bon;
    } catch (e) {
      if (e.status === 404) erreurPage('Lien non valide', 'Ce lien de bon de commande n’est pas valide. Vérifiez qu’il est complet, ou écrivez-nous à ' + CONTACT + '.');
      else erreurPage('Bon de commande indisponible', 'Le bon de commande n’a pas pu être chargé. Rechargez la page dans un instant, ou écrivez-nous à ' + CONTACT + '.');
    }
  }

  /* Retour de Stripe : le webhook confirme le paiement en quelques
     secondes ; on relit le bon jusqu'à le voir payé (30 s au plus). */
  async function attendrePaiement() {
    var bon = await charger();
    var essais = 0;
    while (bon && bon.statut === 'signe' && essais < 15) {
      if (essais === 0) {
        var b = page.querySelector('.bandeau');
        var neuf = bandeau('', 'Paiement reçu, confirmation en cours…', 'Cette page se met à jour toute seule dans quelques secondes.');
        if (b) b.replaceWith(neuf); else page.insertBefore(neuf, page.firstChild);
      }
      await new Promise(function (r) { setTimeout(r, 2000); });
      essais++;
      try { var d = await lire(); if (d.statut !== 'signe') { bon = d; afficher(d); } } catch (e) { /* on réessaie */ }
    }
    if (bon && bon.statut === 'signe' && essais >= 15) {
      afficher(bon, 'La confirmation de votre paiement prend plus de temps que prévu. Inutile de repayer : vous recevrez notre confirmation par e-mail. En cas de doute, écrivez-nous à ' + CONTACT + '.');
    }
  }

  if (!jeton) { erreurPage('Lien incomplet', 'Ouvrez le lien complet reçu par e-mail, ou écrivez-nous à ' + CONTACT + '.'); return; }
  if (retour === 'ok') attendrePaiement();
  else charger(retour === 'annule' ? 'Paiement par carte interrompu : votre signature est bien enregistrée, vous pouvez régler l’acompte en bas de page.' : null);
})();
