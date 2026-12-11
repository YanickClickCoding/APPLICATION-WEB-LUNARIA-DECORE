/**
 * Ajout de produits à partir d'un fichier JSON + d'un dossier de photos LOCALES.
 * Les photos sont envoyées sur Cloudinary, puis les produits créés en base.
 *
 * Usage (PowerShell), valeurs copiées depuis Railway → Variables :
 *   $env:MONGODB_URI="mongodb+srv://..."
 *   $env:CLOUDINARY_CLOUD_NAME="..."; $env:CLOUDINARY_API_KEY="..."; $env:CLOUDINARY_API_SECRET="..."
 *   npm run import:products -- --dir "G:\Telechargement\Mobile Devices" --dry   (test : n'écrit rien)
 *   npm run import:products -- --dir "G:\Telechargement\Mobile Devices"         (import réel)
 *
 * Option --file <chemin> : autre fichier JSON (défaut data/produits-lunaria-2.json).
 *
 * NON destructif et idempotent : ne modifie ni ne supprime rien, et ignore un
 * produit dont le nom existe déjà (relançable sans doublon). Produits créés
 * visibles en boutique avec un stock de 0 (affichés « en rupture », donc non
 * achetables) : l'admin saisit le stock réel, et ajuste les prix au besoin.
 */
import mongoose from 'mongoose';
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { v2 as cloudinary } from 'cloudinary';
// .env.import (ignoré par git) : accès de PRODUCTION collés par l'admin, chargé
// en premier pour primer sur .env (base locale de développement).
dotenv.config({ path: path.join(__dirname, '..', '..', '.env.import') });
dotenv.config();

interface ImportProduct {
  name: string;
  shortDescription: string;
  description: string;
  price: number;
  categories: string[]; // slugs ; le premier = catégorie principale
  tags: string[];
  images: string[]; // noms de fichiers dans --dir
}

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : undefined;
};

// Même règle que ProductsService.toSlug (nom normalisé + horodatage unique).
const toSlug = (name: string, n: number) =>
  name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') +
  '-' +
  (Date.now() + n);

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function main() {
  const dry = process.argv.includes('--dry');
  const dir = arg('--dir');
  const file = arg('--file') ?? path.join(__dirname, 'data', 'produits-lunaria-2.json');
  if (!dir) throw new Error('Indiquez le dossier des photos : --dir "G:\\...\\Mobile Devices"');

  const items = JSON.parse(fs.readFileSync(file, 'utf8')) as ImportProduct[];

  // Toutes les photos doivent exister AVANT d'écrire quoi que ce soit.
  const missingFiles = items.flatMap((p) => p.images.filter((f) => !fs.existsSync(path.join(dir, f))));
  if (missingFiles.length) throw new Error(`Photos introuvables dans ${dir} : ${missingFiles.join(', ')}`);

  const { CLOUDINARY_CLOUD_NAME: cn, CLOUDINARY_API_KEY: ck, CLOUDINARY_API_SECRET: cs } = process.env;
  if (!dry && (!cn || !ck || !cs))
    throw new Error('Variables CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET manquantes.');
  if (cn && ck && cs) cloudinary.config({ cloud_name: cn, api_key: ck, api_secret: cs });

  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/lunaria';
  await mongoose.connect(uri);
  const db = mongoose.connection.db!;
  const host = uri.replace(/^mongodb(\+srv)?:\/\/([^@]*@)?/, '').split('/')[0];
  console.log(`Base : ${db.databaseName} sur ${host}${dry ? "  (MODE TEST, rien n'est écrit)" : ''}`);

  const cats = await db.collection('categories').find({}, { projection: { slug: 1 } }).toArray();
  const catId = new Map(cats.map((c) => [c.slug as string, c._id]));
  const missing = [...new Set(items.flatMap((p) => p.categories))].filter((s) => !catId.has(s));
  if (missing.length) throw new Error(`Catégories absentes en base : ${missing.join(', ')}`);

  const products = db.collection('products');
  let created = 0;
  let skipped = 0;
  for (const [i, p] of items.entries()) {
    const exists = await products.findOne({ name: { $regex: `^${escapeRegex(p.name)}$`, $options: 'i' } });
    if (exists) {
      skipped++;
      console.log(`= déjà présent : ${p.name}`);
      continue;
    }
    if (dry) {
      created++;
      console.log(`+ serait créé : ${p.name} (${p.price} F, ${p.images.length} photo(s))`);
      continue;
    }
    const images: string[] = [];
    for (const f of p.images) {
      const res = await cloudinary.uploader.upload(path.join(dir, f), { folder: 'lunaria', resource_type: 'image' });
      images.push(res.secure_url);
    }
    const categories = p.categories.map((s) => catId.get(s));
    const now = new Date();
    await products.insertOne({
      name: p.name,
      slug: toSlug(p.name, i),
      description: p.description,
      shortDescription: p.shortDescription,
      price: p.price,
      costPrice: 0,
      images,
      productType: 'STANDARD',
      balloonColors: [],
      balloonSizes: [],
      category: categories[0],
      categories,
      tags: p.tags,
      stock: 0,
      lowStockThreshold: 5,
      isAvailable: true,
      isFeatured: false,
      isArchived: false,
      ratings: { average: 0, count: 0 },
      createdAt: now,
      updatedAt: now,
    });
    created++;
    console.log(`+ créé : ${p.name} (${p.price} F, ${images.length} photo(s))`);
  }

  console.log(`\nTerminé. ${created} ${dry ? 'à créer' : 'créé(s)'}, ${skipped} déjà présent(s).`);
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error('ECHEC :', e.message);
  process.exit(1);
});
