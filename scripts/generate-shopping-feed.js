/**
 * Génère google-shopping.xml — flux produit Google Merchant Center (RSS 2.0 + namespace g:).
 * À soumettre dans Merchant Center (Produits → Flux) avec l'URL :
 *   https://www.swedishcravings.fr/google-shopping.xml
 * Régénéré à chaque déploiement par scripts/build.js (et par le rafraîchissement programmé).
 */
const https = require('https');
const fs = require('fs');

const BASE = process.env.SD_API_URL || 'https://admin.swedishcravings.fr';
const SITE = 'https://www.swedishcravings.fr';

function get(url) {
  return new Promise((resolve) => {
    /* setEncoding : un caractère accentué coupé entre deux paquets
       donnait un « � » dans un titre du flux. */
    https.get(url, (res) => { let d = ''; res.setEncoding('utf8'); res.on('data', c => d += c); res.on('end', () => { try { resolve(JSON.parse(d)); } catch { resolve(null); } }); }).on('error', () => resolve(null));
  });
}
const lib = require('./lib/produits');
const { sdUnitBase, sdLot } = require('./lib/quantites');
const { slugify } = lib;
const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/* La marque réelle (lib/produits). Les coffrets composés par la boutique ont
   « Swedish Cravings » ; sans marque connue, la balise est omise : donner la
   marque de la boutique à un produit tiers crée une incohérence GTIN/marque. */
const brandOf = p => lib.brandOf(p.name_fr, p);
/* Décalage horaire de Paris (« +01:00 » l'hiver, « +02:00 » l'été) à un instant donné. */
function parisOffset(ms) {
  const tz = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', timeZoneName: 'shortOffset' })
    .formatToParts(new Date(ms)).find(x => x.type === 'timeZoneName');
  const m = tz && tz.value.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  return m ? `${m[1]}${m[2].padStart(2, '0')}:${m[3] || '00'}` : '+01:00';
}
// 00:00 heure de Paris un jour donné (« AAAA-MM-JJ ») : décalage d'avant un éventuel changement d'heure de la nuit.
const debutParis = day => `${day}T00:00${parisOffset(Date.parse(day + 'T00:00:00Z') - 2 * 3600e3)}`;
// 23:59 heure de Paris : décalage d'après le changement d'heure de la nuit.
const finParis = day => `${day}T23:59${parisOffset(Date.parse(day + 'T21:00:00Z'))}`;
/* ── Titre Shopping ─────────────────────────────────────────────
   Google Shopping n'a pas de mots-clés : il compare la recherche au TITRE.
   Forme visée : « Marque + nom + type recherché, poids ». On ne réécrit que
   le flux (la fiche produit garde son nom) et on n'invente rien :
   - la marque n'est ajoutée que si on la connaît (BRANDS / SUB_BRANDS) ;
   - « suédois » seulement pour une marque suédoise, sinon « importé de Suède »
     (Fazer est finlandais, Törsleff/Odense danois, Marimekko finlandais…). */
const SWEDISH_BRANDS = ['OLW', 'Ahlgrens', 'Läkerol', 'Malaco', 'Marabou', 'Polly', 'Santa Maria',
  'Piffi', 'Ballerina', 'Cloetta', "O'boy", 'Wasa', "Dave & Jon's", 'Estrella', 'Kockens', 'Blå Band',
  'Delicato', 'Dansukker', 'Korkat'];
const TYPE_BY_CAT = {
  confiseries: 'bonbons suédois', chocolat: 'chocolat suédois', dips: 'dip suédois',
  epices: 'épices suédoises', sauces: 'sauce suédoise', 'snacks-chips': 'snack suédois',
  'patisserie-basics': 'pâtisserie suédoise', boissons: 'boisson suédoise',
};
/* Titres à la main pour les produits d'appel saisonniers (clé = 8 premiers car. de l'id). */
const TITLE_OVERRIDES = {
  '10adc88a': 'Sucre perlé suédois (pärlsocker) pour kanelbullar – brioches à la cannelle, 500 g',
  // Produit anglais (Lakeland) : le titre par défaut dirait « importé de Suède ».
  'eaa240de': 'Papier cuisson doublé d’aluminium Lakeland 30 cm × 10 m – four 220 °C et congélateur',
  // « Daim » reconnu comme marque : la règle générale retirerait « Daim » de « mini Daim ».
  '0e790d95': 'Daim Minis – mini Daim emballés un par un, sachet – importé de Suède, 200 g',
};
function titleOf(p) {
  const ov = TITLE_OVERRIDES[String(p.id || '').slice(0, 8)];
  if (ov) return ov;
  const brand = brandOf(p);
  const known = !!lib.brandOf(p.name_fr, p);
  let name = (p.name_fr || '').replace(/\s+/g, ' ').trim();
  /* Un lot (box, composition) n'a pas de poids dans le titre : son texte est
     le poids brut, emballage compris (règle du titulaire), et se lirait comme
     le contenu. Produit simple : le texte saisi, en libellé, sans calcul. */
  const weight = sdLot(p) ? '' : String(p.weight || '').replace(/\s*gram(s)?$/i, ' g').replace(/(\d)\s*g$/i, '$1 g').trim();
  // Poids déjà dans le nom (« … 180g ») : on le retire pour le remettre au format commun en fin de titre.
  if (weight) name = name.replace(new RegExp('\\s*' + weight.replace(/\s/g, '').replace(/(\d+)/, '$1\\s*') + '\\s*$', 'i'), '').trim();
  // Marque en tête, une seule fois (« Pastilles … sans sucre Läkerol » → « Läkerol Pastilles … sans sucre »).
  if (known) {
    const re = new RegExp('\\s*\\b' + brand.replace(/[.*+?^${}()|[\]\\']/g, '\\$&') + '\\b\\s*', 'gi');
    const rest = name.replace(re, ' ').replace(/\s+/g, ' ').replace(/^[\s-]+|[\s-]+$/g, '').trim();
    name = brand + ' ' + rest;
  }
  const cat = (p.categories && p.categories.slug) || '';
  let type = '';
  if (!/su[eé]d/i.test(name)) {
    if (brand === 'Läkerol') type = 'pastilles suédoises';
    else if (known && SWEDISH_BRANDS.includes(brand) && TYPE_BY_CAT[cat]) type = TYPE_BY_CAT[cat];
    else if (cat !== 'art-de-la-table') type = 'importé de Suède';
  }
  const out = name + (type ? ' – ' + type : '') + (weight ? ', ' + weight : '');
  return out.slice(0, 150);
}

function descOf(p) {
  const d = (p.desc_fr || '').trim();
  if (d) return d.replace(/\s+/g, ' ').slice(0, 500);
  const cat = p.categories && p.categories.name_fr ? p.categories.name_fr.toLowerCase() : 'produit suédois';
  return `${p.name_fr} — ${cat} suédois authentique, importé et livré en France par Swedish Cravings.`;
}
function googleCat(p) {
  const slug = (p.categories && p.categories.slug) || '';
  if (slug === 'art-de-la-table' || slug === 'maison-deco')
    return 'Home & Garden > Kitchen & Dining > Tableware';
  return 'Food, Beverages & Tobacco > Food Items';
}

/* ── Remise → g:sale_price ─────────────────────────────────────
   Même règle que SDPrice (front) / product-price.ts (back) : remise produit
   prioritaire, sinon remise de la catégorie ; bornes incluses. Merchant
   applique la fenêtre g:sale_price_effective_date lui-même, le flux n'a
   donc pas besoin d'être régénéré le jour où la promo commence ou finit. */
function discountOf(p) {
  const own = { type: p.discount_type, value: p.discount_value, start: p.discount_start, end: p.discount_end };
  const c = p.categories || {};
  const cat = { type: c.discount_type, value: c.discount_value, start: c.discount_start, end: c.discount_end };
  const ok = d => (d.type === 'percent' || d.type === 'fixed') && parseFloat(d.value) > 0;
  const d = ok(own) ? own : ok(cat) ? cat : null;
  if (!d) return null;
  const today = new Date().toISOString().slice(0, 10);
  const end = String(d.end || '').slice(0, 10);
  if (end && end < today) return null;
  const base = parseFloat(p.price) || 0;
  const v = parseFloat(d.value);
  const sale = Math.max(0, Math.round((d.type === 'percent' ? base * (1 - v / 100) : base - v) * 100) / 100);
  if (!(sale > 0 && sale < base)) return null;
  const start = String(d.start || '').slice(0, 10);
  // Format ISO 8601 attendu par Merchant : début/fin séparés par « / ».
  const window = (start || end)
    ? `${debutParis(start || today)}/${finParis(end || '2099-12-31')}`
    : '';
  return { sale: sale.toFixed(2), window };
}

/* ── Étiquettes personnalisées (pilotage Google Ads) ─────────────
   custom_label_0 : libre. Il portait la tranche de marge, ce qui la rendait
     publique dans ce fichier ; elle n'y figure plus (aucune campagne payante).
   custom_label_1 = tranche de prix → un produit à 2 € ne paie pas un clic à 0,50 €
   custom_label_2 = mise en avant (bestseller / nouveauté)
   custom_label_3 = catégorie (slug) */
function priceLabel(p) {
  const x = parseFloat(p.price) || 0;
  return x < 3 ? 'prix-moins-3' : x < 6 ? 'prix-3-6' : x < 15 ? 'prix-6-15' : 'prix-15-plus';
}
function pushLabel(p) {
  return p.is_bestseller ? 'bestseller' : p.is_new ? 'nouveaute' : 'standard';
}

/* ── Prix à l'unité (g:unit_pricing_measure / _base_measure) ────────
   Seulement quand la base donne la quantité de référence du prix à l'unité
   (quantite_prix_unitaire, poids égoutté compris ; migration 20261207200000) :
   jamais depuis la quantité nette ni le texte. Lot de produits différents,
   poids approximatif, ambigu ou absent : rien, Google ne calcule rien. */
function unitPricingOf(p) {
  const b = sdUnitBase(p);
  if (!b) return null;
  return { measure: `${Math.round(b.q * 100) / 100}${b.u}`, base: b.u === 'ml' ? '1l' : '1kg' };
}

async function main() {
  const data = await get(`${BASE}/api/products`);
  /* Art de la table compris (serviettes Marimekko, IHR…) : la marque est
     recherchée sur Google, c'est un point d'entrée pour vendre ces articles.
     Catégorie Google « Tableware » (googleCat). */
  const products = (data && data.products || []).filter(p => p.is_active && p.image_url && (parseFloat(p.price) || 0) > 0);
  if (!products.length) { console.log('Aucun produit éligible — flux ignoré'); return; }

  const items = products.map(p => {
    const url = `${SITE}/produit/${lib.slugOf(p)}`;
    /* Pré-commande (back : migration 065) : « preorder » + date de disponibilité, exigée par Google. */
    const pre = lib.isPreorder(p);
    const avail = pre ? 'preorder' : lib.isOut(p) ? 'out_of_stock' : 'in_stock';
    const dispoLe = pre && /^\d{4}-\d{2}-\d{2}/.test(String(p.preorder_ship_date || '')) ? debutParis(String(p.preorder_ship_date).slice(0, 10)) : '';
    const price = (parseFloat(p.price) || 0).toFixed(2);
    const disc = discountOf(p);
    const catName = (p.categories && p.categories.name_fr) || '';
    const up = unitPricingOf(p);
    const extra = [
      disc ? `    <g:sale_price>${disc.sale} EUR</g:sale_price>` : '',
      disc && disc.window ? `    <g:sale_price_effective_date>${disc.window}</g:sale_price_effective_date>` : '',
      up ? `    <g:unit_pricing_measure>${up.measure}</g:unit_pricing_measure>\n    <g:unit_pricing_base_measure>${up.base}</g:unit_pricing_base_measure>` : '',
      catName ? `    <g:product_type>${esc(googleCat(p).startsWith('Home') ? 'Maison' : 'Épicerie')} &gt; ${esc(catName)}</g:product_type>` : '',
      `    <g:custom_label_1>${priceLabel(p)}</g:custom_label_1>`,
      `    <g:custom_label_2>${pushLabel(p)}</g:custom_label_2>`,
      `    <g:custom_label_3>${esc((p.categories && p.categories.slug) || 'sans-categorie')}</g:custom_label_3>`,
    ].filter(Boolean).join('\n');
    return `  <item>
    <g:id>${esc(p.id)}</g:id>
    <g:title>${esc(titleOf(p))}</g:title>
    <g:description>${esc(descOf(p))}</g:description>
    <g:link>${url}</g:link>
    <g:image_link>${esc((p.image_url || '').replace(/^https?:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/svenska-media\//i, `${SITE}/media/`))}</g:image_link>
    <g:availability>${avail}</g:availability>
${dispoLe ? `    <g:availability_date>${dispoLe}</g:availability_date>
` : ''}    <g:price>${price} EUR</g:price>
${brandOf(p) ? `    <g:brand>${esc(brandOf(p))}</g:brand>
` : ''}    <g:condition>new</g:condition>
    ${/^\d{8,14}$/.test(String(p.ean || '').trim()) ? `<g:gtin>${esc(String(p.ean).trim())}</g:gtin>` : '<g:identifier_exists>no</g:identifier_exists>'}
    <g:google_product_category>${esc(googleCat(p))}</g:google_product_category>
${extra}
  </item>`;
  }).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
  <title>Swedish Cravings — épicerie &amp; maison suédoises</title>
  <link>${SITE}</link>
  <description>Produits suédois authentiques livrés en France.</description>
${items}
</channel>
</rss>
`;
  fs.writeFileSync('google-shopping.xml', xml);
  console.log(`✓ Flux Google Shopping généré : ${products.length} produits → google-shopping.xml`);
}
if (require.main === module) main().catch(e => { console.error('generate-shopping-feed failed:', e.message); process.exit(0); });
module.exports = { titleOf, unitPricingOf };
