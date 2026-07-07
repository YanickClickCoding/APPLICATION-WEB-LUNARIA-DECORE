/**
 * Redimensionne/optimise une URL Cloudinary à la volée selon l'usage.
 *
 * Cloudinary applique des transformations via l'URL : en insérant un segment
 * comme `w_400,q_auto:good,f_auto,dpr_auto` juste après `/upload/`, on obtient
 * une image redimensionnée, compressée intelligemment (q_auto:good garde la
 * clarté), servie en WebP/AVIF selon le navigateur (f_auto) et adaptée à la
 * densité d'écran (dpr_auto → nette sur mobile Retina).
 *
 * Pour toute URL non-Cloudinary (Unsplash, /uploads local, statique), on
 * renvoie l'URL telle quelle : aucun risque de casser une image.
 */

type Preset = 'thumb' | 'card' | 'detail' | 'full'

// Largeurs cibles par usage. q_auto:good = compression sans perte de netteté visible.
const PRESETS: Record<Preset, string> = {
  thumb:  'w_200,q_auto:good,f_auto,dpr_auto,c_limit',
  card:   'w_400,q_auto:good,f_auto,dpr_auto,c_limit',
  detail: 'w_800,q_auto:good,f_auto,dpr_auto,c_limit',
  full:   'w_1200,q_auto:good,f_auto,dpr_auto,c_limit',
}

export function cloudinaryImg(url: string | undefined, preset: Preset = 'card'): string {
  if (!url) return ''
  // On ne transforme que les URLs Cloudinary de type .../image/upload/...
  const marker = '/image/upload/'
  const i = url.indexOf(marker)
  if (i === -1) return url

  const after = url.slice(i + marker.length)
  // Si une transformation est déjà présente (ex. commence par "v123/" c'est une
  // version, pas une transfo ; mais si ça contient déjà des params on ne double pas).
  // On insère simplement notre preset juste après /upload/.
  return `${url.slice(0, i + marker.length)}${PRESETS[preset]}/${after}`
}
