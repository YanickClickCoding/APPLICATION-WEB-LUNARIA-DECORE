/**
 * Seed des catégories LUNARIA.
 * Usage : node scripts/seed-categories.js
 * Idempotent : n'insère pas une catégorie dont le slug existe déjà.
 */
const mongoose = require('mongoose');
require('dotenv').config();

const URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/lunaria';

const MAX_CATEGORIES = 21;

const NAMES = [
  'Anniversaire',
  'Baby shower',
  'Bridal Shower',
  'Noël',
  'Déco chambre',
  'Coffrets et surprises',
  'Gonflage à l’hélium et bouquets',
  'Party plates',
  'Sac cadeaux',
  'Mariage',
  'Communion',
  'Baptême',
  'Saint-Valentin',
  'Fête des mères',
  'Fête des pères',
  'Fiançailles',
  'Romantique',
  'Accessoires',
  'Location',
  'Fleurs synthétiques',
  'Évènement',
];

function toSlug(name) {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const categorySchema = new mongoose.Schema(
  {
    name: String,
    slug: { type: String, unique: true },
    description: String,
    image: String,
    icon: String,
    isActive: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);

async function main() {
  await mongoose.connect(URI);
  const Category = mongoose.model('Category', categorySchema);

  let created = 0;
  let skipped = 0;

  for (let i = 0; i < NAMES.length; i++) {
    const name = NAMES[i];
    const slug = toSlug(name);
    const exists = await Category.findOne({ slug });
    if (exists) {
      skipped++;
      console.log(`= déjà présent : ${name} (${slug})`);
      continue;
    }
    // Même plafond que l'admin (21 catégories max, cf categories.service).
    if ((await Category.countDocuments()) >= MAX_CATEGORIES) {
      console.log(`! limite de ${MAX_CATEGORIES} catégories atteinte, ${name} non créée`);
      continue;
    }
    await Category.create({ name, slug, order: i, isActive: true });
    created++;
    console.log(`+ créée : ${name} (${slug})`);
  }

  console.log(`\nTerminé. ${created} créée(s), ${skipped} déjà existante(s).`);
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error('Erreur seed :', e.message);
  process.exit(1);
});
