/**
 * Grille de zones de livraison par défaut (Cotonou / Calavi / périphérie),
 * telle que communiquée par la cliente. Partagée entre le script de seed CLI
 * (seed-delivery-zones.ts) et l'import « en un clic » depuis l'admin
 * (POST /delivery-zones/seed-defaults) pour éviter toute duplication.
 *
 * Trois paliers annoncés au client : 1000, 1500, 2000 FCFA.
 * TARIF DE BASE = 1000 F pour TOUTES les zones (prix minimum d'une livraison).
 * On ajoute le carburant selon la distance : `liters` (aller-retour) croît avec
 * l'éloignement. Calcul réel = 1000 + liters × prix_essence, puis « collé » au
 * palier {1000,1500,2000} le plus proche (computeFee). Au prix de ref 700 F/L :
 * proche liters=0 → 1000 ; moyen liters=0.7 → 1490 → 1500 ; loin liters=1.5 →
 * 2050 → 2000. Si l'essence baisse fort, une zone lointaine redescend de palier.
 */
export const REF_FUEL_PRICE = 700;

export interface ZoneTier {
  fee: number;
  liters: number;
  zones: [string, string[]][];
}

export const DEFAULT_ZONE_TIERS: ZoneTier[] = [
  // ─── 1000 FCFA : Cotonou + Akpakpa + Calavi proche ───────────────────
  {
    fee: 1000,
    liters: 0,
    zones: [
      // Cotonou centre / ouest
      ['Haie Vive', []],
      ['Agla', ['Luli luli', 'Agla Luli luli', 'Agla Hlazounto', 'Hlazounto']],
      ['Kanglouè', ['Kangloue']],
      ['Agongbomey', []],
      ['Fidjrossè Adjaha', ['Fidjrosse Adjaha', 'Fidjrossè', 'Fidjrosse']],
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
      // Zone Agla 2 / Godomey proche / Ganhi / Port
      ['Agla Petit à Petit 2', ['Petit à Petit 2', 'Agla Petit a Petit 2']],
      ['Akogbato', []],
      ['Fidjrossè Fin Pavés', ['Fin Pavés', 'Fin Paves', 'Fidjrosse Fin Paves']],
      ['Fignonhou', []],
      ['Magasin', []],
      ['Akplomey', []],
      ['Échangeur de Godomey', ['Echangeur de Godomey', 'Godomey']],
      ['Kindonou', []],
      ['Godomey Xwlacomey', ['Xwlacomey', 'Godomey Xwlacomey']],
      ['Vossa', []],
      ['Hindé', ['Hinde']],
      ['Ganhi', []],
      ["Zone d'Erevan", ['Erevan']],
      ['Zone du Port', ['Port']],
      // Akpakpa (tous les quartiers 1000)
      ['Akpakpa — Abokicodji', ['Akpakpa', 'Abokicodji']],
      ['Akpakpa — Quartier Jack', ['Quartier Jack', 'Qtier Jack']],
      ['Akpakpa — Zone de Sobebra', ['Sobebra']],
      ['Akpakpa — PK3', ['PK3', 'Pk3']],
      ['Akpakpa — Segbeya', ['Segbeya']],
      ['Akpakpa — Midombo', ['Midombo']],
      ['Akpakpa — Sènandé', ['Senande', 'Sènandé']],
      ['Akpakpa — Adogléta', ['Adogleta', 'Adogléta']],
      ['Akpakpa — Suru Léré', ['Suru Lere', 'Suru Léré']],
      ['Akpakpa — Kpondéhou', ['Kpondehou']],
      ['Akpakpa — Hlacomey', ['Hlacomey']],
      ['Akpakpa — Agbato', ['Agbato']],
      ['Akpakpa — Yénanwa', ['Yenanwa']],
      ['Akpakpa — Kowégbo', ['Kowegbo', 'Kowégbo']],
      ['Akpakpa — Avotrou', ['Avotrou']],
      ['Akpakpa — Tanto', ['Tanto']],
      // Calavi proche (1000)
      ['Calavi — Tankpè', ['Calavi', 'Tankpe', 'Tankpè']],
      ['Calavi — Zogbadjè', ['Zogbadje', 'Zogbadjè']],
      ['Calavi — Bakhita', ['Bakhita']],
      ['Calavi — Bidossessi', ['Bidossessi']],
      ['Calavi — Kpota', ['Kpota']],
      ['Calavi — Zoca', ['Zoca']],
      ['Calavi — Aitchédji', ['Aitchedji', 'Aitchédji']],
      ['Calavi — Houéto', ['Houeto', 'Houéto']],
      ['Calavi — Aïdéyon', ['Aideyon', 'Aïdéyon']],
    ],
  },
  // ─── 1500 FCFA : périphérie (Abattoir, PK10, Calavi lointain) ────────
  {
    fee: 1500,
    liters: 0.7,
    zones: [
      ['Abattoir', []],
      ['Le Bélier', ['Le belier', 'Belier']],
      ['Agblangandan', []],
      ['Sèkandji', ['Sekandji']],
      ['PK10', ['Pk10']],
      ['Calavi — Akassato', ['Akassato']],
      ['Calavi — Zopah', ['Zopah']],
      ['Calavi — Missessin', ['Missessin']],
      ['Calavi — Hoédo', ['Hoedo', 'Hoédo']],
      ['Calavi — Talon Yayi', ['Talon Yayi', 'Hoedo Talon Yayi']],
      ['Calavi — Kansounkpa', ['Kansounkpa']],
      ['Calavi — Satellite', ['Satellite']],
    ],
  },
  // ─── 2000 FCFA : Ekpè ────────────────────────────────────────────────
  {
    fee: 2000,
    liters: 1.5,
    zones: [
      ['Ekpè', ['Ekpe']],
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
  // Tarif de base = 1000 F pour TOUTES les zones (prix minimum d'une livraison).
  // On y ajoute ensuite le carburant (litres × prix du litre) selon la distance,
  // puis on colle au palier {1000,1500,2000} le plus proche (voir computeFee).
  const BASE_FEE = 1000;
  let order = 0;
  for (const tier of DEFAULT_ZONE_TIERS) {
    for (const [name, aliases] of tier.zones) {
      order += 1;
      out.push({
        name,
        aliases,
        baseFee: BASE_FEE,
        litersEstimate: tier.liters,
        isActive: true,
        order,
      });
    }
  }
  return out;
}
