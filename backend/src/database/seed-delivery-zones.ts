/**
 * Seed des ZONES DE LIVRAISON — indépendant du seed principal.
 * Lancer avec : npx ts-node src/database/seed-delivery-zones.ts
 *
 * IMPORTANT : idempotent et NON destructif. On n'écrase JAMAIS une zone déjà
 * présente (l'admin peut avoir ajusté les tarifs) : on n'insère que les zones
 * dont le nom n'existe pas encore. Sûr à relancer, y compris après passage en
 * prod. Voir la mémoire « ne pas re-seed » (seed principal = deleteMany).
 *
 * Modèle de tarif retenu (choix de la cliente) :
 *   frais = baseFee + litersEstimate × prixLitre   puis borné [minFee, maxFee]
 * Les tarifs réels communiqués (500 → 1200 F) sont décomposés ici en une part
 * fixe (baseFee) et une part carburant (litersEstimate) de sorte qu'au prix de
 * référence (650 F/L) le total retombe pile sur le tarif annoncé. Ensuite,
 * quand l'admin change le prix de l'essence, tout se réajuste automatiquement.
 */
import mongoose from 'mongoose';
import * as dotenv from 'dotenv';
dotenv.config();

const REF_FUEL = 650; // prix du litre de référence pour décomposer les tarifs

const DeliveryZoneSchema = new mongoose.Schema(
  {
    name: String,
    aliases: [String],
    baseFee: Number,
    litersEstimate: Number,
    isActive: Boolean,
    order: Number,
  },
  { timestamps: true },
);
const DeliverySettingsSchema = new mongoose.Schema(
  {
    key: String,
    fuelPricePerLiter: Number,
    minFee: Number,
    maxFee: Number,
    roundStep: Number,
  },
  { timestamps: true },
);

const DeliveryZone = mongoose.model('DeliveryZone', DeliveryZoneSchema);
const DeliverySettings = mongoose.model(
  'DeliverySettings',
  DeliverySettingsSchema,
);

/**
 * Grille de tarifs réels communiquée par la cliente, regroupée par palier.
 * `liters` = part carburant estimée (aller-retour) ; le reste devient baseFee.
 * Chaque entrée liste les quartiers → autant d'aliases pour l'autocomplétion.
 */
type Tier = { fee: number; liters: number; zones: [string, string[]][] };

const TIERS: Tier[] = [
  {
    // 500 F — proche, non urgent
    fee: 500,
    liters: 0.4,
    zones: [
      ['Haie Vive', []],
      ['Agla', ['Luli luli', 'Hlazounto', 'Agla Petit à Petit']],
      ['Kanglouè', []],
      ['Agongbomey', []],
      ['Fidjrossè', ['Fidjrossè Adjaha']],
      ['Calvaire', []],
      ['Houénoussou', ['Houenoussou']],
      ['Stade', []],
      ['Mènontin', ['Menontin']],
      ['Zogbo', ['Zogbohouè', 'Zogbohoue']],
      ['Fifadji', []],
      ['Sainte Rita', ['Ste Rita', 'St Rita']],
      ['Gbèdjromèdé', ['Gbedjromede']],
      ['Aïdjèdo', ['Aidjedo']],
      ['Jéricho', ['Jericho']],
      ['Saint Michel', ['St Michel']],
      ['Maro-Militaire', ['Maromilitaire', 'Maro militaire']],
      ['Caboma', []],
      ['Zongo', []],
    ],
  },
  {
    // 700 F
    fee: 700,
    liters: 0.6,
    zones: [
      ['Agla Petit à Petit 2', ['Petit à Petit 2']],
      ['Akogbato', []],
      ['Fidjrossè Fin Pavés', ['Fin Pavés', 'Fin Paves']],
      ['Fignonhou', []],
      ['Magasin', []],
      ['Akplomey', []],
      ['Échangeur de Godomey', ['Echangeur de Godomey', 'Godomey']],
      ['Kindonou', []],
      ['Godomey Xwlacomey', ['Xwlacomey']],
      ['Vossa', []],
      ['Hindé', ['Hinde']],
      ['Ganhi', []],
      ["Zone d'Erevan", ['Erevan']],
      ['Zone du Port', ['Port']],
    ],
  },
  {
    // 1000 F — Akpakpa (secteur 1)
    fee: 1000,
    liters: 0.9,
    zones: [
      ['Akpakpa — Abokicodji', ['Akpakpa', 'Abokicodji']],
      ['Akpakpa — Quartier Jack', ['Quartier Jack', 'Qtier Jack']],
      ['Akpakpa — Zone de Sobebra', ['Sobebra']],
      ['Akpakpa — PK3', ['PK3']],
      ['Akpakpa — Segbeya', ['Segbeya']],
      ['Akpakpa — Midombo', ['Midombo']],
      ['Akpakpa — Sènandé', ['Senande', 'Sènandé']],
      ['Akpakpa — Adogléta', ['Adogleta']],
      ['Akpakpa — Suru Léré', ['Suru Lere', 'Suru Léré']],
      ['Akpakpa — Kpondéhou', ['Kpondehou']],
      ['Akpakpa — Hlacomey', ['Hlacomey']],
      ['Akpakpa — Agbato', ['Agbato']],
      ['Akpakpa — Yénanwa', ['Yenanwa']],
    ],
  },
  {
    // 1000 F — Calavi (secteurs listés)
    fee: 1000,
    liters: 0.9,
    zones: [
      ['Calavi — Tankpè', ['Calavi', 'Tankpe', 'Tankpè']],
      ['Calavi — Zogbadjè', ['Zogbadje', 'Zogbadjè']],
      ['Calavi — Bakhita', ['Bakhita']],
      ['Calavi — Bidossessi', ['Bidossessi']],
      ['Calavi — Kpota', ['Kpota']],
    ],
  },
  {
    // 1200 F — Akpakpa (secteur 2, plus loin)
    fee: 1200,
    liters: 1.2,
    zones: [
      ['Akpakpa — Kowégbo', ['Kowegbo', 'Kowégbo']],
      ['Akpakpa — Avotrou', ['Avotrou']],
      ['Akpakpa — Tanto', ['Tanto']],
      ['Akpakpa — Abattoir', ['Abattoir']],
      ['Akpakpa — Le Bélier', ['Le belier', 'Le Bélier', 'Belier']],
    ],
  },
];

async function seed() {
  await mongoose.connect(
    process.env.MONGODB_URI || 'mongodb://localhost:27017/lunaria',
  );
  console.log('✅ Connecté à MongoDB');

  // Réglages globaux — créés seulement s'ils n'existent pas.
  const settings = await DeliverySettings.findOne({ key: 'default' });
  if (!settings) {
    await DeliverySettings.create({
      key: 'default',
      fuelPricePerLiter: REF_FUEL,
      minFee: 0,
      maxFee: 2000,
      roundStep: 50,
    });
    console.log('⚙️  Réglages de livraison créés (essence 650 F/L, max 2000 F)');
  } else {
    console.log('⚙️  Réglages déjà présents — inchangés');
  }

  // Aplatir la grille en zones, avec ordre croissant.
  let order = 0;
  let created = 0;
  let skipped = 0;
  for (const tier of TIERS) {
    for (const [name, aliases] of tier.zones) {
      order += 1;
      const exists = await DeliveryZone.findOne({ name });
      if (exists) {
        skipped += 1;
        continue;
      }
      // baseFee = tarif réel − part carburant (au prix de référence)
      const baseFee = Math.max(0, tier.fee - tier.liters * REF_FUEL);
      await DeliveryZone.create({
        name,
        aliases,
        baseFee: Math.round(baseFee),
        litersEstimate: tier.liters,
        isActive: true,
        order,
      });
      created += 1;
    }
  }

  console.log(`📍 Zones : ${created} créées, ${skipped} déjà présentes (ignorées)`);
  await mongoose.disconnect();
  console.log('🎉 Seed zones de livraison terminé.');
}

seed().catch((e) => {
  console.error(e);
  process.exit(1);
});
