/**
 * Import du catalogue de base depuis src/database/data/produits-lunaria.json.
 *
 * Usage (PowerShell) :
 *   $env:MONGODB_URI="mongodb+srv://..."; npm run seed:products -- --dry   (test, n'écrit rien)
 *   $env:MONGODB_URI="mongodb+srv://..."; npm run seed:products            (import réel)
 *
 * NON destructif et idempotent : ne supprime jamais rien, et ignore un produit
 * dont le nom existe déjà (on peut relancer sans créer de doublons).
 * Les produits sont créés MASQUÉS (isAvailable=false, stock=0) : les prix du
 * fichier sont provisoires. L'admin corrige prix et stock puis coche
 * « Disponible » pour les publier. Aucun client ne peut donc acheter au prix
 * provisoire.
 */
import mongoose from 'mongoose';
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
dotenv.config();

interface SeedProduct {
  name: string;
  shortDescription: string;
  description: string;
  price: number;
  categories: string[]; // slugs ; le premier = catégorie principale
  tags: string[];
  images: string[];
  productType: 'STANDARD' | 'BALLOON';
  balloonColors?: string[];
  note?: string;
}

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
  const file = path.join(__dirname, 'data', 'produits-lunaria.json');
  const items = JSON.parse(fs.readFileSync(file, 'utf8')) as SeedProduct[];

  await mongoose.connect(
    process.env.MONGODB_URI || 'mongodb://localhost:27017/lunaria',
  );
  const db = mongoose.connection.db!;
  console.log(`Base : ${db.databaseName}${dry ? '  (MODE TEST, rien n\'est écrit)' : ''}`);

  const cats = await db.collection('categories').find({}, { projection: { slug: 1 } }).toArray();
  const catId = new Map(cats.map((c) => [c.slug as string, c._id]));
  const missing = [...new Set(items.flatMap((p) => p.categories))].filter((s) => !catId.has(s));
  if (missing.length) {
    throw new Error(`Catégories absentes en base : ${missing.join(', ')} (lancer d'abord scripts/seed-categories.js)`);
  }

  const products = db.collection('products');
  let created = 0;
  let skipped = 0;
  for (const [i, p] of items.entries()) {
    const exists = await products.findOne({
      name: { $regex: `^${escapeRegex(p.name)}$`, $options: 'i' },
    });
    if (exists) {
      skipped++;
      console.log(`= déjà présent : ${p.name}`);
      continue;
    }
    const categories = p.categories.map((s) => catId.get(s));
    const now = new Date();
    const doc = {
      name: p.name,
      slug: toSlug(p.name, i),
      description: p.description,
      shortDescription: p.shortDescription,
      price: p.price,
      costPrice: 0,
      images: p.images,
      productType: p.productType,
      balloonColors: p.balloonColors ?? [],
      balloonSizes:
        p.productType === 'BALLOON'
          ? [{ name: 'Standard', price: p.price, stock: 0, stockByColor: {} }]
          : [],
      category: categories[0],
      categories,
      tags: p.tags,
      stock: 0,
      lowStockThreshold: 5,
      isAvailable: false,
      isFeatured: false,
      isArchived: false,
      ratings: { average: 0, count: 0 },
      createdAt: now,
      updatedAt: now,
    };
    if (!dry) await products.insertOne(doc);
    created++;
    console.log(`+ ${dry ? 'serait créé' : 'créé'} : ${p.name} (${p.price} F, ${p.images.length} photo(s))${p.note ? `  [À VOIR : ${p.note}]` : ''}`);
  }

  console.log(`\nTerminé. ${created} ${dry ? 'à créer' : 'créé(s)'}, ${skipped} déjà présent(s).`);
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error('ECHEC :', e.message);
  process.exit(1);
});
