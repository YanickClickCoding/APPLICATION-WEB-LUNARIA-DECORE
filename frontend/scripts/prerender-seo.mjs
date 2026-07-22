/**
 * Prérendu SEO « léger » — sans dépendance, compatible Vite 8 / Rolldown.
 *
 * Problème résolu : le site est une SPA React. Le HTML servi par Vercel est
 * TOUJOURS `dist/index.html`, dont le <title>/<meta description> sont ceux de
 * l'ACCUEIL. Les balises par page (via react-helmet-async) n'apparaissent
 * qu'APRÈS exécution du JS → Googlebot voit le même titre partout et classe mal
 * les pages internes (/services, /a-propos… en position ~20).
 *
 * Correctif : après le build, pour chaque page publique, on écrit un fichier
 * statique `dist/<route>/index.html` = copie de dist/index.html dont on a
 * RÉÉCRIT dans le HTML brut : <title>, description, canonical, OG/Twitter.
 * Ainsi Google reçoit directement le bon titre par page, sans exécuter le JS.
 * Le JS React prend ensuite le relais normalement (mêmes valeurs via <Seo>).
 *
 * Vercel sert automatiquement dist/services/index.html sur /services, etc.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DIST = join(__dirname, '..', 'dist')
const SITE = 'https://www.lunariadeco.com'
const SUFFIX = 'LUNARIA Décoration'

// Doit refléter EXACTEMENT les <Seo> des pages (cohérence HTML statique ↔ React).
const PAGES = [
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
  { path: '/contact', title: 'Contact',
    description: "Contactez LUNARIA Décoration à Cotonou pour vos projets de décoration d'événements. Devis, questions et rendez-vous." },
]

/** Échappe le texte injecté dans un attribut/contenu HTML. */
const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

let baseHtml
try {
  baseHtml = readFileSync(join(DIST, 'index.html'), 'utf8')
} catch {
  console.error('[prerender-seo] dist/index.html introuvable — lancez `vite build` d\'abord.')
  process.exit(1)
}

let count = 0
for (const page of PAGES) {
  const fullTitle = esc(`${page.title} — ${SUFFIX}`)
  const desc = esc(page.description)
  const canonical = `${SITE}${page.path}`

  let html = baseHtml
    // <title>…</title>
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${fullTitle}</title>`)
    // meta description
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${desc}" />`)
    // canonical
    .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${canonical}" />`)
    // Open Graph
    .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${fullTitle}" />`)
    .replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${desc}" />`)
    .replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${canonical}" />`)
    // Twitter
    .replace(/<meta name="twitter:title"[^>]*>/, `<meta name="twitter:title" content="${fullTitle}" />`)
    .replace(/<meta name="twitter:description"[^>]*>/, `<meta name="twitter:description" content="${desc}" />`)

  // Écrit dist/<route>/index.html (Vercel le sert sur /route).
  const outDir = join(DIST, page.path.replace(/^\//, ''))
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, 'index.html'), html, 'utf8')
  count++
}

console.log(`[prerender-seo] ${count} pages prérendues (title/description propres) ✓`)
