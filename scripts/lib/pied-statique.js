/**
 * Liens du pied de page écrits dans le HTML au build (référencement).
 *
 * Le pied de page est dessiné par JavaScript (renderFooter, js/app.js) :
 * dans le HTML servi, <div id="footer-root"></div> est vide. Google ne
 * voit donc les liens vers /noel, /recettes, /olw… qu'après le rendu,
 * en différé ; plusieurs de ces pages restaient « détectées » ou
 * « explorées, non indexées » (Search Console, 7/12/2026).
 *
 * On écrit au build une copie simple des liens du pied de page dans
 * footer-root. Pour le visiteur rien ne change : footer-root reste
 * invisible jusqu'au rendu (css/style.css, #footer-root sans .wl-ready),
 * et le rendu remplace son contenu. Si le rendu n'a pas lieu (API
 * injoignable), la copie reste : des liens lisibles plutôt qu'un pied vide.
 *
 * Source unique : les appels _sdFLink('/adresse','sv','fr','en') de
 * renderFooter. Un lien ajouté au pied de page suit tout seul.
 */
const RE_LIEN = /_sdFLink\('([^']+)','((?:[^'\\]|\\.)*)','((?:[^'\\]|\\.)*)','((?:[^'\\]|\\.)*)'\)/g;
const VIDE = '<div id="footer-root"></div>';

/** Liens internes du pied de page, dans l'ordre, sans doublon. */
function liensPied(appJs) {
  const vus = new Set();
  const liens = [];
  for (const m of String(appJs || '').matchAll(RE_LIEN)) {
    const href = m[1];
    if (!/^\/[a-z0-9\-/?=&;]*$/i.test(href) || vus.has(href)) continue;
    vus.add(href);
    liens.push({ href, fr: m[3].replace(/\\'/g, '’') });
  }
  return liens;
}

const attr = s => String(s).replace(/&(?!amp;)/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
// Les libellés de app.js sont déjà du HTML (« Bake &amp; Fika ») : seuls < et > sont neutralisés.
const texte = s => String(s).replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Bloc écrit dans footer-root : mêmes classes que le vrai pied de page. */
function blocPied(liens) {
  if (!liens.length) return '';
  const li = liens.map(l => `<li><a href="${attr(l.href)}">${texte(l.fr)}</a></li>`).join('');
  return `<footer><div class="footer-inner"><div class="footer-grid"><nav class="footer-col" aria-label="Plan du site"><ul>${li}</ul></nav></div></div></footer>`;
}

/** Remplit un footer-root vide ; une page déjà remplie ou sans pied est rendue telle quelle. */
function injecterPied(html, liens) {
  const bloc = blocPied(liens);
  if (!bloc || !html.includes(VIDE)) return html;
  return html.replace(VIDE, `<div id="footer-root">${bloc}</div>`);
}

module.exports = { liensPied, blocPied, injecterPied };
