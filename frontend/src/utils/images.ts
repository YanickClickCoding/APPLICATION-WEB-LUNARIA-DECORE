// Visuels LUNARIA par défaut — UNIQUEMENT des images de la marque (hébergées sur
// le Cloudinary LUNARIA ou dans /public). Plus aucune image de banque d'images
// (Unsplash) : leurs liens changeaient de contenu sans prévenir (ex. un ballon de
// basket affiché pour « Anniversaire ») et elles ne montraient pas LUNARIA.
//
// Ces visuels ne servent que de REPLI : dès qu'une catégorie, un service ou un
// produit a sa propre photo en base, c'est elle qui s'affiche.

// Cloudinary optimise à la volée : format moderne (webp/avif), qualité auto et
// largeur bornée → images légères même sur mobile.
const CLD = 'https://res.cloudinary.com/oomf7fof/image/upload'
const cld = (path: string, w = 1200) => `${CLD}/f_auto,q_auto,c_limit,w_${w}/${path}`

// ─── Visuels de connexion / inscription (fichiers locaux) ────────────────
export const HERO = {
  valentine: '/auth/auth-login.webp',
  wedding: '/auth/auth-login.webp',
}

// ─── Visuels de la marque (Cloudinary LUNARIA) ───────────────────────────
export const BRAND = {
  chambreRomantique: cld('v1783608679/lunaria/rzqycqnrjqkenlajdcnc.jpg'),
  chambreAnniversaire: cld('v1784249475/lunaria/rvdcw9a4spxv14spi5fg.jpg'),
  salonAnniversaire: cld('v1784683091/lunaria/ximbysser3z7izpvls7u.jpg'),
  feteEnfants: cld('v1783609320/lunaria/puuxcvnpljgg34turcqk.jpg'),
  fleursRoses: cld('v1783187725/lunaria/uy3fb7zybpts2rzaf9pb.jpg'),
  coffretRoses: cld('v1783548668/lunaria/uuafephirwa6mh6w5ozg.jpg'),
  compositionBlanche: cld('v1784915006/lunaria/cmhorubg4jnzrucrqa90.jpg'),
  ballonCoeur: cld('v1784908300/lunaria/toktmshvhdi1qaezmxu2.jpg'),
  sacsCadeaux: cld('v1784250234/lunaria/hqkv02dddvfrnbbe9nv1.jpg'),
  noeuds: cld('v1783611090/lunaria/hbuiihdtz3xbfrc2bsew.jpg'),
}

// Image de repli d'une catégorie (par slug) quand ni la catégorie ni aucun de
// ses produits n'a encore de photo.
const CATEGORY_FALLBACK: Record<string, string> = {
  anniversaire: BRAND.chambreAnniversaire,
  'party-plates': BRAND.feteEnfants,
  'baby-shower': BRAND.salonAnniversaire,
  'bridal-shower': BRAND.fleursRoses,
  mariage: BRAND.fleursRoses,
  fiancailles: BRAND.fleursRoses,
  communion: BRAND.compositionBlanche,
  bapteme: BRAND.compositionBlanche,
  'fleurs-synthetiques': BRAND.compositionBlanche,
  'fete-des-meres': BRAND.fleursRoses,
  'fete-des-peres': BRAND.coffretRoses,
  romantique: BRAND.chambreRomantique,
  'deco-chambre': BRAND.chambreRomantique,
  'saint-valentin': BRAND.chambreRomantique,
  'coffrets-et-surprises': BRAND.coffretRoses,
  'gonflage-a-l-helium-et-bouquets': BRAND.ballonCoeur,
  'sac-cadeaux': BRAND.sacsCadeaux,
  accessoires: BRAND.noeuds,
  noel: BRAND.salonAnniversaire,
  evenement: BRAND.salonAnniversaire,
  location: BRAND.salonAnniversaire,
}
export const categoryFallback = (slug?: string) =>
  (slug && CATEGORY_FALLBACK[slug]) || BRAND.chambreRomantique

// Repli des carrousels « réalisations » et des fiches service sans photo.
export const BRAND_GALLERY = [
  BRAND.chambreRomantique,
  BRAND.chambreAnniversaire,
  BRAND.feteEnfants,
  BRAND.salonAnniversaire,
  BRAND.fleursRoses,
  BRAND.coffretRoses,
]
