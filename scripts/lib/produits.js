/**
 * Règles produit partagées par les scripts de build (prerender, flux
 * Shopping, liens des recettes). Côté navigateur, js/app.js a les mêmes :
 * sdProductSlug, sdIsHomeProduct, sdNetQty — à garder identiques.
 */

// Adresse d'une fiche : /produit/<slug>. Identique à sdProductSlug() (js/app.js).
function slugify(nameFr, id) {
  const base = (nameFr || 'produit').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return base + '-' + String(id || '').slice(0, 8);
}
/* Adresse figée en base (produits.slug) quand elle existe : renommer un
   produit ne change plus son URL. Même règle que sdProductUrl (js/app.js). */
const SLUG_OK = /^[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{8}$/;
const slugOf = p => (p && SLUG_OK.test(String(p.slug || ''))) ? p.slug : slugify(p && p.name_fr, p && p.id);

// Art de la table (serviettes…) : univers « Maison », présenté à part de l'épicerie.
const HOME_CATS = ['art-de-la-table', 'maison-deco'];
const isHome = p => HOME_CATS.includes((p.categories && p.categories.slug) || '');
const isBox = p => (p.tags || []).includes('box') || (Array.isArray(p.bundle_items) && p.bundle_items.length > 0);
/* Pré-commande (back : migration 065) : vendable sans stock jusqu'à preorder_end incluse. */
const isPreorder = p => !!(p && p.preorder === true
  && (!p.preorder_end || new Date().toISOString().slice(0, 10) <= String(p.preorder_end).slice(0, 10)));
const isOut = p => !isPreorder(p) && p.track_stock === true && (p.stock || 0) <= 0;

// La marque réelle, pas un fourre-tout.
const BRANDS = ['Marimekko', 'IHR', 'Ihr', 'OLW', 'Ahlgrens', 'Läkerol', 'Lakerol', 'Kavli', 'Fazer',
  'Odense', 'Törsleff', 'Torsleff', "Dave & Jon's", 'Santa Maria', 'Polly', 'Ballerina', 'Wasa',
  'Piffi', 'Marabou', 'P Design', 'Malaco', 'Estrella', 'Kockens', 'Blå Band', 'Finn Crisp',
  'Delicato', 'Dansukker', 'Cloetta', 'Korkat',
  // Marques tierces qui retombaient sur « Swedish Cravings » dans le flux Merchant (6 décembre 2026).
  'Bubs', 'Daim', 'Annas', "Johnny's", 'Zoégas', 'Zoegas', 'Leksands', 'Björnekulla', 'Bjornekulla',
  'Gevalia', 'Dr Oetker', 'Grebbestads'];
// Graphies sans accent ramenées à la marque déposée.
const BRAND_NAMES = { Lakerol: 'Läkerol', Torsleff: 'Törsleff', Ihr: 'IHR', Zoegas: 'Zoégas', Bjornekulla: 'Björnekulla' };
// Sous-marques → fabricant (le nom produit porte la sous-marque, pas le fabricant).
const SUB_BRANDS = { 'Kexchoklad': 'Cloetta', 'Center': 'Cloetta', 'Djungelvrål': 'Malaco', 'Gott & Blandat': 'Malaco', 'Tyrkisk Peber': 'Fazer', 'Dumle': 'Fazer', "O'boy": "O'boy" };
/* Le nom ne dit pas tout : la marque se lit aussi dans le fabricant saisi au
   back-office (« Estrella AB, Angered… » pour des dips vendus sans marque
   dans leur nom). Une box est composée par la boutique : sa marque, c'est elle. */
const FABRICANTS = [[/estrella/i, 'Estrella'], [/kockens|culinar/i, 'Kockens'], [/blå band|europe foods/i, 'Blå Band'],
  [/santa maria/i, 'Santa Maria'], [/lantmännen|finn crisp/i, 'Finn Crisp'], [/delicato/i, 'Delicato'],
  [/dansukker|nordic sugar/i, 'Dansukker'], [/redhead/i, 'Korkat']];
function brandOf(nameFr, p) {
  const n = (nameFr || '').toLowerCase();
  for (const b of BRANDS) if (n.includes(b.toLowerCase())) return BRAND_NAMES[b] || b;
  for (const [k, v] of Object.entries(SUB_BRANDS)) if (n.includes(k.toLowerCase())) return v;
  if (p && isBox(p)) return 'Swedish Cravings';
  const fab = String((p && p.manufacturer) || '');
  for (const [re, b] of FABRICANTS) if (re.test(fab)) return b;
  return '';
}

// Pays d'origine saisi en français → code ISO (JSON-LD countryOfOrigin).
const PAYS = { 'suède': 'SE', 'finlande': 'FI', 'danemark': 'DK', 'norvège': 'NO', 'islande': 'IS', 'pérou': 'PE', 'allemagne': 'DE', 'pays-bas': 'NL', 'belgique': 'BE', 'france': 'FR' };
const isoPays = o => PAYS[String(o || '').trim().toLowerCase()] || '';

/* Quantité nette : « 16x21g » = 16 × 21 g, soit 336 g. Identique à sdNetQty(). */
function netQty(w) {
  const s = String(w || '').toLowerCase().replace(',', '.');
  let m = s.replace(/\s+/g, '').match(/^(?:(\d+)[x×*])?(\d+(?:\.\d+)?)(kg|g|l|cl|ml)$/);
  // « 240 g (6 x 40 g) » : la première quantité est le total
  if (!m) { const t = s.match(/(\d+(?:\.\d+)?)\s*(kg|g|l|cl|ml)(?![a-z])/); if (t) m = [t[0], null, t[1], t[2]]; }
  if (!m) return null;
  const n = m[1] ? parseInt(m[1], 10) : 1, v = parseFloat(m[2]), u = m[3];
  const total = n * (u === 'kg' ? v : u === 'g' ? v / 1000 : u === 'l' ? v : u === 'cl' ? v / 100 : v / 1000);
  return { total, liquid: /l$/.test(u) };
}

const SUPA_MEDIA = /^https?:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/svenska-media\//i;
const mediaUrl = (u, site) => String(u || '').replace(SUPA_MEDIA, `${site}/media/`);

// Champs commerciaux : jamais dans une page ou un fichier publié.
const PRIVE = /cost|marg|achat|purchase|supplier|fournisseur/i;
const sansPrive = p => Object.fromEntries(Object.entries(p).filter(([k]) => !PRIVE.test(k)));

module.exports = { slugify, slugOf, HOME_CATS, isHome, isBox, isOut, isPreorder, brandOf, isoPays, netQty, mediaUrl, sansPrive };
