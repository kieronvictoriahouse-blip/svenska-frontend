/**
 * Quantités des produits pour les scripts de build (fiches pré-générées,
 * flux Shopping) : le bloc <sd-quantites> de js/app.js, exécuté tel quel.
 * Une seule écriture de la règle pour le site et les fichiers publiés ;
 * elle ne lit que les colonnes calculées par la base (back, migration
 * 20261207200000), jamais le texte « weight » (poids brut pour un lot).
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DEBUT = '/* <sd-quantites> */';
const FIN = '/* </sd-quantites> */';

/** Fonctions du bloc, exécutées sans DOM (français, prix en euros). */
function chargerQuantites(src = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'app.js'), 'utf8')) {
  const i = src.indexOf(DEBUT), j = src.indexOf(FIN);
  if (i < 0 || j < i) throw new Error('Bloc <sd-quantites> introuvable dans js/app.js');
  const ctx = { LANG: 'fr', fmtPrice: n => (Math.round((+n || 0) * 100) / 100).toFixed(2).replace('.', ',') + ' €' };
  vm.runInNewContext(src.slice(i, j + FIN.length), ctx, { filename: 'js/app.js#sd-quantites' });
  const { sdQtyFmt, sdLot, sdNet, sdNetLabel, sdUnitBase, sdUnitPrice, sdLotLignes } = ctx;
  return { sdQtyFmt, sdLot, sdNet, sdNetLabel, sdUnitBase, sdUnitPrice, sdLotLignes };
}

module.exports = { chargerQuantites, ...chargerQuantites() };
