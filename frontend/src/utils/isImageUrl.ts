/**
 * Vrai si `u` ressemble à un lien DIRECT vers une image (et non une page web).
 * Sert à avertir l'admin quand il colle par erreur un lien de page
 * (ex. facebook.com/photo.php) au lieu du fichier image lui-même.
 *
 * Accepté : extension image (.jpg/.png/.webp/…), upload local (/…, data:image),
 * ou hébergeur d'images connu (Cloudinary, Unsplash, fbcdn, imgur…).
 */
export function isLikelyImageUrl(u: string): boolean {
  if (!u) return false
  if (u.startsWith('/') || u.startsWith('data:image/')) return true
  if (/\.(jpe?g|png|webp|gif|avif|svg)(\?|#|$)/i.test(u)) return true
  return /(res\.cloudinary\.com|images\.unsplash\.com|cdn\.|fbcdn\.net|imgur\.com\/[\w]+\.)/i.test(u)
}

/** Vrai si `u` est une URL http(s) qui n'est manifestement PAS une image. */
export function isBadImageUrl(u: string): boolean {
  return /^https?:\/\//i.test(u) && !isLikelyImageUrl(u)
}
