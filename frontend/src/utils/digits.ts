/** « 1800000 » → « 1 800 000 » (saisie de montants lisible). */
export const grouped = (v: string) => v.replace(/\D/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, ' ')

/** Ne garde que les chiffres (valeur stockée dans le formulaire). */
export const digitsOnly = (v: string) => v.replace(/\D/g, '')
