import sharp from 'sharp'
import { statSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const PUB = join(ROOT, 'public')

// Images statiques lourdes à convertir en WebP (+ PNG optimisé en secours).
// Relance avec `node scripts/optimize-img.mjs` après avoir ajouté un gros PNG dans /public.
const jobs = [
  { src: 'hero-fleurs.png', width: 1400 },
  { src: 'logo.png', width: 400 },
]

const kb = (p) => (statSync(p).size / 1024).toFixed(0)

for (const { src, width } of jobs) {
  const inPath = join(PUB, src)
  const base = src.replace(/\.png$/i, '')
  const webpOut = join(PUB, `${base}.webp`)
  const pngOut = join(PUB, `${base}.opt.png`)
  const before = kb(inPath)
  await sharp(inPath).resize({ width, withoutEnlargement: true }).webp({ quality: 82 }).toFile(webpOut)
  await sharp(inPath).resize({ width, withoutEnlargement: true }).png({ quality: 82, compressionLevel: 9 }).toFile(pngOut)
  console.log(`${src}: ${before} Ko  ->  webp ${kb(webpOut)} Ko | png ${kb(pngOut)} Ko`)
}
