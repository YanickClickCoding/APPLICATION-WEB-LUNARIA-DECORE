/**
 * Grille de zones de livraison par défaut (Cotonou / Calavi), telle que
 * communiquée par la cliente. Partagée entre le script de seed CLI
 * (seed-delivery-zones.ts) et l'import « en un clic » depuis l'admin
 * (POST /delivery-zones/seed-defaults) pour éviter toute duplication.
 *
 * Chaque palier regroupe des quartiers au même tarif. `liters` = part carburant
 * estimée (aller-retour) ; le reste du tarif devient la part fixe (baseFee),
 * décomposée au prix de référence de l'essence.
 */
export const REF_FUEL_PRICE = 650;

export interface ZoneTier {
  fee: number;
  liters: number;
  zones: [string, string[]][];
}

export const DEFAULT_ZONE_TIERS: ZoneTier[] = [
  {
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

/** Aplatit la grille en documents de zone prêts à insérer. */
export function buildDefaultZones() {
  const out: {
    name: string;
    aliases: string[];
    baseFee: number;
    litersEstimate: number;
    isActive: boolean;
    order: number;
  }[] = [];
  let order = 0;
  for (const tier of DEFAULT_ZONE_TIERS) {
    for (const [name, aliases] of tier.zones) {
      order += 1;
      const baseFee = Math.max(0, tier.fee - tier.liters * REF_FUEL_PRICE);
      out.push({
        name,
        aliases,
        baseFee: Math.round(baseFee),
        litersEstimate: tier.liters,
        isActive: true,
        order,
      });
    }
  }
  return out;
}
