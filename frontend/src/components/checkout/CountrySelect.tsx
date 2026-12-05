import { useEffect, useRef, useState } from 'react'
import type { CountryCode } from 'libphonenumber-js'
import Icon from '@/components/ui/Icon'
import { CARD_ENABLED, flagUrl, fold, payCountries, type PayCountry } from '@/lib/payCountries'

/**
 * Sélecteur de pays avec recherche et drapeaux. Les pays où le Mobile Money
 * est disponible sont regroupés en tête ; les autres (carte bancaire) suivent.
 */
export default function CountrySelect({ value, onChange }: { value: CountryCode; onChange: (c: CountryCode) => void }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const all = payCountries()
  const current = all.find((c) => c.code === value)

  // Fermeture au clic extérieur et à Échap.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    setTimeout(() => search.current?.focus(), 0)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  // ~245 pays : le filtrage à chaque frappe est instantané, pas besoin de mémo.
  const f = fold(q.trim())
  const list = f ? all.filter((c) => fold(c.name).includes(f) || c.dial.startsWith(f.replace(/^\+/, ''))) : all
  const momo = list.filter((c) => c.momo)
  const others = list.filter((c) => !c.momo)

  const pick = (c: PayCountry) => { onChange(c.code); setOpen(false); setQ('') }

  const row = (c: PayCountry) => (
    <li key={c.code}>
      <button type="button" className={`lun-pay-opt${c.code === value ? ' on' : ''}`} onClick={() => pick(c)}>
        <img src={flagUrl(c.code)} alt="" className="lun-pay-flag" loading="lazy" />
        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
        <span style={{ color: 'var(--muted-2)', fontSize: 12.5 }}>+{c.dial}</span>
      </button>
    </li>
  )

  return (
    <div ref={box} style={{ position: 'relative' }}>
      <button type="button" className="lun-pay-select" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {current && <img src={flagUrl(current.code)} alt="" className="lun-pay-flag" />}
        <span style={{ flex: 1, textAlign: 'left' }}>{current?.name ?? 'Choisir un pays'}</span>
        <span style={{ display: 'flex', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}>
          <Icon name="chevd" size={16} color="var(--muted)" />
        </span>
      </button>
      {open && (
        <div className="lun-pay-drop" role="listbox">
          <div className="lun-pay-search">
            <Icon name="search" size={15} color="var(--muted-2)" />
            <input ref={search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un pays…" aria-label="Rechercher un pays" />
          </div>
          <ul>
            {momo.length > 0 && <li className="lun-pay-group">{CARD_ENABLED ? 'Mobile Money et carte' : 'Mobile Money'}</li>}
            {momo.map(row)}
            {others.length > 0 && <li className="lun-pay-group">Carte bancaire</li>}
            {others.map(row)}
            {momo.length + others.length === 0 && <li className="lun-pay-empty">Aucun pays trouvé</li>}
          </ul>
        </div>
      )}
    </div>
  )
}
