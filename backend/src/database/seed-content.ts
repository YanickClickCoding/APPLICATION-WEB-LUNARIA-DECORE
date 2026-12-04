/**
 * Import du contenu de base (services, codes promo, articles de blog) depuis
 * src/database/data/contenu-lunaria.json.
 *
 * Usage (PowerShell) :
 *   $env:MONGODB_URI="mongodb+srv://..."; npm run seed:content -- --dry   (test)
 *   $env:MONGODB_URI="mongodb+srv://..."; npm run seed:content            (réel)
 *
 * NON destructif et idempotent : ne supprime rien, ignore un service / article
 * dont le nom / titre existe déjà et un code promo déjà présent.
 * - Services : publiés (tarif « à partir de », la vente passe par un devis).
 * - Articles : publiés.
 * - Codes promo : créés DÉSACTIVÉS (ils retirent de l'argent) → l'admin les
 *   active lui-même dans Ventes → Promotions.
 */
import mongoose from 'mongoose';
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
dotenv.config();

interface Content {
  services: {
    name: string;
    shortDescription: string;
    description: string;
    category: string;
    basePrice: number;
    priceNote: string;
    images: string[];
    includes: string[];
    options: { name: string; price: number }[];
    duration: string;
    isFeatured: boolean;
  }[];
  promos: {
    code: string;
    description: string;
    type: 'POURCENTAGE' | 'MONTANT_FIXE';
    value: number;
    minOrderAmount: number;
    validFrom?: string;
    validUntil?: string;
  }[];
  posts: { title: string; excerpt: string; content: string; coverImage: string; tags: string[] }[];
}

// Même règle que les services Nest (nom normalisé + horodatage unique).
const toSlug = (s: string, n: number) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') +
  '-' +
  (Date.now() + n);
const exact = (s: string) => ({
  $regex: `^${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
  $options: 'i',
});

async function main() {
  const dry = process.argv.includes('--dry');
  const data = JSON.parse(
    fs.readFileSync(path.join(__dirname, 'data', 'contenu-lunaria.json'), 'utf8'),
  ) as Content;

  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/lunaria');
  const db = mongoose.connection.db!;
  console.log(`Base : ${db.databaseName}${dry ? '  (MODE TEST, rien n\'est écrit)' : ''}`);
  const now = new Date();
  const verb = dry ? 'serait créé' : 'créé';

  // ── Services ──
  const cats = await db.collection('categories').find({}, { projection: { slug: 1 } }).toArray();
  const catId = new Map(cats.map((c) => [c.slug as string, c._id]));
  const services = db.collection('decorationservices');
  for (const [i, s] of data.services.entries()) {
    if (!catId.has(s.category)) throw new Error(`Catégorie absente : ${s.category}`);
    if (await services.findOne({ name: exact(s.name) })) {
      console.log(`= service déjà présent : ${s.name}`);
      continue;
    }
    if (!dry)
      await services.insertOne({
        ...s,
        slug: toSlug(s.name, i),
        category: catId.get(s.category),
        isAvailable: true,
        isArchived: false,
        ratings: { average: 0, count: 0 },
        createdAt: now,
        updatedAt: now,
      });
    console.log(`+ service ${verb} : ${s.name} (à partir de ${s.basePrice} F)`);
  }

  // ── Codes promo (désactivés) ──
  const promos = db.collection('promocodes');
  for (const p of data.promos) {
    const code = p.code.toUpperCase();
    if (await promos.findOne({ code })) {
      console.log(`= code déjà présent : ${code}`);
      continue;
    }
    if (!dry)
      await promos.insertOne({
        ...p,
        code,
        ...(p.validFrom ? { validFrom: new Date(p.validFrom) } : {}),
        ...(p.validUntil ? { validUntil: new Date(p.validUntil) } : {}),
        usedCount: 0,
        usedBy: [],
        isActive: false,
        createdAt: now,
        updatedAt: now,
      });
    console.log(`+ code promo ${verb} (DÉSACTIVÉ) : ${code}`);
  }

  // ── Articles de blog (publiés) ──
  const posts = db.collection('blogposts');
  for (const [i, p] of data.posts.entries()) {
    if (await posts.findOne({ title: exact(p.title) })) {
      console.log(`= article déjà présent : ${p.title}`);
      continue;
    }
    // Dates de publication échelonnées (un article par jour en remontant).
    const publishedAt = new Date(now.getTime() - i * 86_400_000);
    if (!dry)
      await posts.insertOne({
        ...p,
        slug: toSlug(p.title, i),
        isPublished: true,
        publishedAt,
        createdAt: publishedAt,
        updatedAt: now,
      });
    console.log(`+ article ${verb} : ${p.title}`);
  }

  await mongoose.disconnect();
}

main().catch((e) => {
  console.error('ECHEC :', e.message);
  process.exit(1);
});
