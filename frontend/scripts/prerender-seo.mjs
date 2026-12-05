/**
 * Prérendu SEO « léger » — sans dépendance, compatible Vite 8 / Rolldown.
 *
 * Problème résolu : le site est une SPA React. Le HTML servi par Vercel est
 * TOUJOURS `dist/index.html`, dont le <title>/<meta description> sont ceux de
 * l'ACCUEIL. Les balises par page (via react-helmet-async) n'apparaissent
 * qu'APRÈS exécution du JS → Googlebot voit le même titre partout et classe mal
 * les pages internes (/services, /a-propos, fiches produit/blog…).
 *
 * Correctif : après le build, pour chaque page publique (statique ET dynamique),
 * on écrit un fichier statique `dist/<route>/index.html` = copie de
 * dist/index.html dont on a RÉÉCRIT dans le HTML brut : <title>, description,
 * canonical, OG/Twitter ET l'url du JSON-LD. Ainsi Google reçoit directement le
 * bon titre par page, sans exécuter le JS. Le JS React prend ensuite le relais
 * (mêmes valeurs via <Seo>). Vercel sert le fichier réel AVANT le rewrite SPA.
 *
 * Les pages DYNAMIQUES (produits, services, articles) sont récupérées depuis
 * l'API (best-effort) : si l'API est injoignable au build, on prérend quand même
 * les pages statiques et on continue sans échouer (le rendu React reste correct).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DIST = join(__dirname, '..', 'dist')
const SITE = 'https://www.lunariadeco.com'
const SUFFIX = 'LUNARIA Décoration'
const API = process.env.VITE_API_URL || 'https://api.lunariadeco.com'

/** Échappe le texte injecté dans un attribut/contenu HTML. */
const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Tronque proprement une description à ~160 caractères (comme le <Seo> React). */
const clip = (s, n = 160) => String(s ?? '').slice(0, n)

// ─── Pages STATIQUES (mêmes valeurs que les <Seo> des pages React) ───────────
const STATIC_PAGES = [
  { path: '/catalogue', title: 'La boutique',
    description: "Parcourez le catalogue LUNARIA : ballons, décorations de fête et articles pour mariages, anniversaires et événements à Cotonou." },
  { path: '/services', title: 'Nos décorations & services',
    description: "Découvrez les services de décoration LUNARIA à Cotonou : mariages, anniversaires, baby showers. Conception, livraison et installation." },
  { path: '/galerie', title: 'Galerie de réalisations',
    description: "Découvrez nos décorations d'événements réalisées à Cotonou : mariages, anniversaires, baby showers. Inspirez-vous des réalisations LUNARIA." },
  { path: '/blog', title: 'Blog & inspirations',
    description: "Idées, tendances et conseils déco pour vos mariages, anniversaires et événements. Le blog de LUNARIA Décoration à Cotonou." },
  { path: '/a-propos', title: 'À propos',
    description: "LUNARIA, votre spécialiste de la décoration d'événements à Cotonou. Notre histoire, notre équipe et notre savoir-faire." },
  { path: '/faq', title: 'Questions fréquentes',
    description: "Réponses aux questions fréquentes sur les décorations, la livraison, l'installation et les paiements chez LUNARIA Cotonou." },
  { path: '/mentions-legales', title: 'Mentions légales',
    description: "Mentions légales du site LUNARIA Décoration : éditeur, hébergement, propriété intellectuelle et responsabilité." },
  { path: '/confidentialite', title: 'Politique de confidentialité',
    description: "Comment LUNARIA Décoration collecte, utilise et protège vos données personnelles, et comment exercer vos droits." },
  { path: '/cgv', title: "Conditions générales d'utilisation et de vente",
    description: "Conditions d'utilisation du site et conditions de vente de LUNARIA Décoration : compte, commandes, prix, paiement, livraison, prestations d'événements, annulation et réclamations." },
  { path: '/contact', title: 'Contact',
    description: "Contactez LUNARIA Décoration à Cotonou pour vos projets de décoration d'événements. Devis, questions et rendez-vous." },
]

// ─── Charge dist/index.html (base commune) ───────────────────────────────────
let baseHtml
try {
  baseHtml = readFileSync(join(DIST, 'index.html'), 'utf8')
} catch {
  console.error('[prerender-seo] dist/index.html introuvable — lancez `vite build` d\'abord.')
  process.exit(1)
}

/**
 * Applique une substitution et VÉRIFIE qu'elle a bien eu lieu : si la balise
 * attendue est absente/reformatée par un futur build, on veut le savoir (échec
 * bruyant) plutôt que de servir en silence le titre de l'accueil.
 */
const warnings = []
function sub(html, re, replacement, label, pagePath) {
  if (!re.test(html)) {
    warnings.push(`[${pagePath}] balise « ${label} » introuvable — non réécrite`)
    return html
  }
  return html.replace(re, replacement)
}

/**
 * Longueur max d'un segment de chemin. Certains slugs (ex. article de blog
 * reprenant tout le contenu) dépassent la limite de nom de dossier de l'OS
 * (~255 sur Linux/macOS, ~260 chemin complet sur Windows). On saute ces pages
 * plutôt que de faire échouer TOUT le build sur un mkdir. Le rendu React reste
 * correct pour elles (le prérendu SEO est juste un bonus).
 */
const MAX_SEGMENT = 180

/** Génère et écrit dist/<route>/index.html avec title/description/canonical/OG/JSON-LD propres. */
function writePage({ path, title, description, image }) {
  // Garde-fou : un segment de chemin trop long ferait planter mkdir sur l'OS.
  if (path.split('/').some((seg) => seg.length > MAX_SEGMENT)) {
    warnings.push(`[${path.slice(0, 60)}…] slug trop long (${path.length} c.) — page non prérendue`)
    return
  }
  const fullTitle = esc(`${title} — ${SUFFIX}`)
  const desc = esc(clip(description))
  const canonical = `${SITE}${path}`
  const img = image ? esc(image) : null

  let html = baseHtml
  html = sub(html, /<title>[\s\S]*?<\/title>/, `<title>${fullTitle}</title>`, 'title', path)
  html = sub(html, /<meta name="description"[^>]*>/, `<meta name="description" content="${desc}" />`, 'description', path)
  html = sub(html, /<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${canonical}" />`, 'canonical', path)
  html = sub(html, /<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${fullTitle}" />`, 'og:title', path)
  html = sub(html, /<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${desc}" />`, 'og:description', path)
  html = sub(html, /<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${canonical}" />`, 'og:url', path)
  html = sub(html, /<meta name="twitter:title"[^>]*>/, `<meta name="twitter:title" content="${fullTitle}" />`, 'twitter:title', path)
  html = sub(html, /<meta name="twitter:description"[^>]*>/, `<meta name="twitter:description" content="${desc}" />`, 'twitter:description', path)
  // Image d'aperçu propre à la page (produit/service/article) si fournie.
  if (img) {
    html = sub(html, /<meta property="og:image"[^>]*>/, `<meta property="og:image" content="${img}" />`, 'og:image', path)
    html = sub(html, /<meta name="twitter:image"[^>]*>/, `<meta name="twitter:image" content="${img}" />`, 'twitter:image', path)
  }
  // JSON-LD : l'"url" doit pointer la page courante, pas l'accueil (signal cohérent).
  html = html.replace(/("url":\s*")https:\/\/www\.lunariadeco\.com\/(")/, `$1${canonical}$2`)

  const outDir = join(DIST, path.replace(/^\//, ''))
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, 'index.html'), html, 'utf8')
}

// ─── Récupère les pages DYNAMIQUES depuis l'API (best-effort) ────────────────
async function fetchJson(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

async function dynamicPages() {
  const pages = []

  // Produits (paginés — on prend une large page).
  const prod = await fetchJson(`${API}/api/products?limit=500`)
  for (const p of prod?.data ?? []) {
    if (!p?.slug) continue
    pages.push({
      path: `/produit/${p.slug}`,
      title: p.name,
      description: p.description || `${p.name} — décoration disponible chez LUNARIA à Cotonou.`,
      image: p.images?.[0],
    })
  }

  // Services (liste simple).
  const svc = await fetchJson(`${API}/api/services`)
  for (const s of Array.isArray(svc) ? svc : []) {
    if (!s?.slug) continue
    pages.push({
      path: `/service/${s.slug}`,
      title: s.name,
      description: s.description || `${s.name} — service de décoration LUNARIA à Cotonou.`,
      image: s.images?.[0],
    })
  }

  // Articles de blog (paginés).
  const blog = await fetchJson(`${API}/api/blog?limit=500`)
  for (const b of blog?.data ?? []) {
    if (!b?.slug) continue
    pages.push({
      path: `/blog/${b.slug}`,
      title: b.title,
      description: b.excerpt || b.title,
      image: b.coverImage,
    })
  }

  return pages
}

// ─── Exécution ───────────────────────────────────────────────────────────────
const dyn = await dynamicPages()
const all = [...STATIC_PAGES, ...dyn]
for (const page of all) writePage(page)

console.log(
  `[prerender-seo] ${all.length} pages prérendues ` +
  `(${STATIC_PAGES.length} statiques, ${dyn.length} dynamiques) ✓`,
)
if (dyn.length === 0) {
  console.warn('[prerender-seo] ⚠ aucune page dynamique — API injoignable au build ? (pages statiques OK, rendu React inchangé)')
}
if (warnings.length) {
  console.warn(`[prerender-seo] ⚠ ${warnings.length} balise(s) non réécrite(s) :`)
  for (const w of warnings.slice(0, 10)) console.warn('   ' + w)
}
