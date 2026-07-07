import { Helmet } from 'react-helmet-async'

const SITE_NAME = 'LUNARIA Décoration'
const SITE_URL = 'https://www.lunariadeco.com'
const DEFAULT_IMAGE = `${SITE_URL}/hero-fleurs.opt.png`
const DEFAULT_DESCRIPTION =
  'Décorations romantiques et festives pour mariages, anniversaires et événements à Cotonou. Livraison et installation incluses.'

type SeoProps = {
  /** Titre de la page (sans le suffixe « — LUNARIA », ajouté automatiquement). */
  title?: string
  description?: string
  /** Chemin relatif de la page (ex. "/catalogue") pour l'URL canonique. */
  path?: string
  /** Image absolue pour l'aperçu au partage (og:image). */
  image?: string
  /** "website" (défaut) ou "article" pour les billets de blog. */
  type?: 'website' | 'article' | 'product'
  /** Empêche l'indexation (pages sans intérêt SEO). */
  noindex?: boolean
}

/**
 * Balises <head> par page. Sans <Seo>, une page hérite du title/description
 * génériques de index.html — Google verrait alors le même titre partout.
 * Ce composant donne à chaque page ses propres title, description, canonical
 * et balises Open Graph.
 */
export default function Seo({
  title,
  description = DEFAULT_DESCRIPTION,
  path = '/',
  image = DEFAULT_IMAGE,
  type = 'website',
  noindex = false,
}: SeoProps) {
  const fullTitle = title ? `${title} — ${SITE_NAME}` : `${SITE_NAME} — Cotonou, Bénin`
  const canonical = `${SITE_URL}${path}`

  return (
    <Helmet>
      <title>{fullTitle}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={canonical} />
      {noindex && <meta name="robots" content="noindex, follow" />}

      <meta property="og:type" content={type} />
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={canonical} />
      <meta property="og:image" content={image} />

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={image} />
    </Helmet>
  )
}
