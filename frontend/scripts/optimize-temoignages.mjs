import sharp from 'sharp'
import { statSync, readdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = join(ROOT, 'src/utils/temoignages')
const OUT = join(ROOT, 'public/temoignages')
const kb = (p) => (statSync(p).size / 1024).toFixed(0)

const files = readdirSync(SRC).filter((f) => /\.png$/i.test(f)).sort()
let i = 1
for (const f of files) {
  const inPath = join(SRC, f)
  const outName = `temoin-${i}.webp`
  const outPath = join(OUT, outName)
  // Avatars ronds : carré 300px suffit largement, WebP qualite 82.
  await sharp(inPath).resize({ width: 300, height: 300, fit: 'cover' }).webp({ quality: 82 }).toFile(outPath)
  console.log(`${f}: ${kb(inPath)} Ko  ->  ${outName} ${kb(outPath)} Ko`)
  i++
}
