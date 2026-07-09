import { useEffect, useRef, useState } from 'react'
import Icon from '@/components/ui/Icon'
import { deliveryZonesService, type DeliveryZoneQuote } from '@/services/deliveryZones.service'

const fmt = (n: number) => n.toLocaleString('fr-FR') + ' F'

interface Props {
  /** Zone sélectionnée (contrôlé par le parent). */
  value: DeliveryZoneQuote | null
  onChange: (zone: DeliveryZoneQuote | null) => void
  /** Message d'erreur à afficher (ex. champ requis non rempli). */
  error?: string | null
}

/**
 * Champ d'autocomplétion des zones de livraison : le client tape le nom de son
 * quartier, la liste se filtre au fur et à mesure, et à la sélection le tarif
 * calculé (base + carburant, borné) est renvoyé au parent.
 */
export default function DeliveryZonePicker({ value, onChange, error }: Props) {
  const [raw, setRaw] = useState(value?.name ?? '')
  const [q, setQ] = useState('')
  const [results, setResults] = useState<DeliveryZoneQuote[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)

  // Debounce de la frappe.
  useEffect(() => {
    const t = setTimeout(() => setQ(raw.trim()), 220)
    return () => clearTimeout(t)
  }, [raw])

  // Recherche. À l'ouverture (q vide) on charge TOUTES les zones ; en tapant, on
  // filtre. Limite haute pour ne pas tronquer la liste complète des quartiers.
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    deliveryZonesService
      .search(q, q ? 20 : 200)
      .then((r) => { if (!cancelled) { setResults(r.data ?? []); setHighlight(0) } })
      .catch(() => { if (!cancelled) setResults([]) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [q, open])

  // Fermeture au clic extérieur / Échap.
  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => { if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onClick); document.removeEventListener('keydown', onKey) }
  }, [open])

  const select = (zone: DeliveryZoneQuote) => {
    onChange(zone)
    setRaw(zone.name)
    setOpen(false)
  }

  const onInput = (v: string) => {
    setRaw(v)
    setOpen(true)
    // Si l'utilisateur modifie le texte après avoir choisi, on invalide la sélection.
    if (value && v !== value.name) onChange(null)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setHighlight((h) => Math.min(h + 1, results.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHighlight((h) => Math.max(h - 1, 0)) }
    else if (e.key === 'Enter' && results[highlight]) { e.preventDefault(); select(results[highlight]) }
  }

  const borderColor = error ? 'var(--coral)' : value ? 'var(--coral)' : 'var(--line)'

  return (
    <div ref={rootRef} style={{ position: 'relative' }}>
      <div style={{ position: 'relative' }}>
        <input
          className="field"
          style={{ borderColor, paddingRight: 38 }}
          value={raw}
          onChange={(e) => onInput(e.target.value)}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Tapez votre quartier (ex : Fidjrossè, Akpakpa…)"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
        />
        <span style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', display: 'flex' }}>
          {value
            ? <Icon name="check" size={16} color="var(--coral)" />
            : <Icon name="search" size={16} color="var(--muted)" />}
        </span>
      </div>

      {value && (
        <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 6 }}>
          Frais de livraison : <strong style={{ color: 'var(--ink)' }}>{fmt(value.fee)}</strong>
        </div>
      )}
      {error && !value && (
        <div style={{ fontSize: 12.5, color: 'var(--coral)', marginTop: 6 }}>{error}</div>
      )}

      {open && (
        <div role="listbox" aria-label="Zones de livraison"
          style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, maxHeight: 280, overflowY: 'auto', zIndex: 60,
            background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', boxShadow: 'var(--sh-lg)', padding: 6 }}>
          {loading && results.length === 0 ? (
            <div style={{ padding: '16px 12px', fontSize: 13, color: 'var(--muted)', textAlign: 'center' }}>Recherche…</div>
          ) : results.length === 0 ? (
            <div style={{ padding: '16px 12px', fontSize: 13, color: 'var(--muted)', textAlign: 'center' }}>
              Aucune zone trouvée. Contactez-nous pour votre secteur.
            </div>
          ) : (
            results.map((z, i) => (
              <button
                key={z._id}
                type="button"
                role="option"
                aria-selected={i === highlight}
                onMouseEnter={() => setHighlight(i)}
                onClick={() => select(z)}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, width: '100%',
                  padding: '10px 12px', border: 'none', borderRadius: 'var(--r-sm)', cursor: 'pointer', textAlign: 'left',
                  background: i === highlight ? 'var(--coral-soft)' : 'transparent',
                  fontSize: 14, fontFamily: 'inherit', color: 'var(--ink)',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Icon name="truck" size={15} color="var(--muted)" />
                  {z.name}
                </span>
                <span style={{ fontWeight: 700, color: 'var(--coral)', whiteSpace: 'nowrap' }}>{fmt(z.fee)}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
