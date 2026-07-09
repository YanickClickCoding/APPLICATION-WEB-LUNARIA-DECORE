/**
 * Grille de zones de livraison par défaut (Cotonou / Calavi / périphérie),
 * telle que communiquée par la cliente. Partagée entre le script de seed CLI
 * (seed-delivery-zones.ts) et l'import « en un clic » depuis l'admin
 * (POST /delivery-zones/seed-defaults) pour éviter toute duplication.
 *
 * Trois paliers : 1000, 1500, 2000 FCFA. Le TARIF DE BASE d'une zone = son
 * palier de référence, selon sa distance à la boutique (Vèdoko/CEG) :
 *   proche (Cotonou/Akpakpa/Calavi proche) = 1000 (aussi le minimum absolu),
 *   moyen (périphérie/Calavi lointain) = 1500, lointain (Ekpè) = 2000.
 *
 * `liters` = 1 pour TOUTES les zones (fixe, non modifiable) : c'est 1 litre
 * d'essence de référence, pas une distance. Le seul réglage admin est le PRIX
 * du litre. Le tarif final = base + (prix_litre − REF_FUEL_PRICE), puis collé au
 * palier {1000,1500,2000}. Ainsi si l'essence monte fort une zone peut passer au
 * palier supérieur, et si elle baisse fort au palier inférieur (voir computeFee).
 */
export const REF_FUEL_PRICE = 725; // prix de référence d'1 L d'essence au Bénin

export interface ZoneTier {
  fee: number;
  liters: number;
  zones: [string, string[]][];
}

export const DEFAULT_ZONE_TIERS: ZoneTier[] = [
  // ─── 1000 FCFA : Cotonou + Akpakpa + Calavi proche ───────────────────
  {
    fee: 1000,
    liters: 1,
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
    liters: 1,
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
    liters: 1,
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
  // Tarif de base = le PALIER de la zone (1000/1500/2000) selon sa distance.
  // 1000 F est le minimum absolu d'une livraison. litersEstimate = 1 (fixe) :
  // c'est 1 L d'essence de référence. Le tarif final se calcule dans computeFee
  // (base + écart de prix de l'essence, puis collé au palier).
  let order = 0;
  for (const tier of DEFAULT_ZONE_TIERS) {
    for (const [name, aliases] of tier.zones) {
      order += 1;
      out.push({
        name,
        aliases,
        baseFee: tier.fee,
        litersEstimate: tier.liters,
        isActive: true,
        order,
      });
    }
  }
  return out;
}
