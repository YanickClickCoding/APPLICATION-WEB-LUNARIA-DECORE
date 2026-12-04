// Accusé de lecture façon WhatsApp, affiché sous les messages qu'ON envoie :
//   • 'sending'   → petite horloge grise (le message part, pas encore d'ID serveur)
//   • 'sent'      → UNE coche (le serveur l'a, pas encore lu par l'autre)
//   • 'read'      → DEUX coches, bleues / blanc plein (le destinataire a ouvert
//                   la conversation → readBy le contient)
// Le nombre de coches porte l'information : sur une bulle colorée, une simple
// différence d'opacité (ancienne version : deux coches dans les deux cas) ne se
// voyait pas et le client croyait son message lu alors qu'il ne l'était pas.
// Les coches sont dessinées en SVG (rendu net et identique partout, contrairement
// aux caractères Unicode ✓✓ qui varient selon la police/plateforme).

type Status = 'sending' | 'sent' | 'read'

const BLUE = '#53bdeb' // bleu « lu » WhatsApp (sur fond clair)

function DoubleCheck({ color }: { color: string }) {
  // Deux coches légèrement décalées, comme sur WhatsApp.
  return (
    <svg width="16" height="11" viewBox="0 0 18 12" fill="none" aria-hidden="true" style={{ display: 'block' }}>
      <path d="M1 6.5 L4.2 9.7 L9.6 3" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6.4 6.5 L9.6 9.7 L15 3" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function SingleCheck({ color }: { color: string }) {
  return (
    <svg width="16" height="11" viewBox="0 0 18 12" fill="none" aria-hidden="true" style={{ display: 'block' }}>
      <path d="M4 6.5 L7.2 9.7 L12.6 3" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Clock({ color }: { color: string }) {
  return (
    <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true" style={{ display: 'block' }}>
      <circle cx="6" cy="6" r="5" stroke={color} strokeWidth="1.3" />
      <path d="M6 3.2 V6 L8 7.2" stroke={color} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * `onColor` : true quand les coches sont posées SUR une bulle colorée (fond
 * corail, texte blanc) → on utilise du blanc plein/atténué au lieu du gris/bleu,
 * pour rester lisible. `read` reste distingué (blanc plein vs blanc atténué).
 */
export default function ReadReceipt({ status, onColor = false }: { status: Status; onColor?: boolean }) {
  const label = status === 'sending' ? 'Envoi en cours' : status === 'read' ? 'Lu' : 'Envoyé'
  const color = onColor
    ? (status === 'read' ? '#ffffff' : 'rgba(255,255,255,0.65)')
    : (status === 'read' ? BLUE : 'var(--muted-2)')
  return (
    <span role="img" aria-label={label} title={label} style={{ display: 'inline-flex', alignItems: 'center' }}>
      {status === 'sending' ? <Clock color={color} /> : status === 'read' ? <DoubleCheck color={color} /> : <SingleCheck color={color} />}
    </span>
  )
}
