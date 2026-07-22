import { useEffect } from 'react'
import Icon from '@/components/ui/Icon'

// Modale de confirmation stylée LUNARIA — remplace le confirm() natif du
// navigateur. S'affiche quand `open` est vrai ; appelle `onConfirm` / `onCancel`.
export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  danger = false,
  icon = 'trash',
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  message?: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  icon?: string
  onConfirm: () => void
  onCancel: () => void
}) {
  // Fermeture au clavier : Échap annule, Entrée confirme.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
      if (e.key === 'Enter') onConfirm()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onConfirm, onCancel])

  if (!open) return null

  const accent = danger ? 'var(--coral-deep)' : 'var(--coral)'
  const accentSoft = danger ? 'var(--coral-soft)' : 'var(--coral-soft)'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onCancel}
      style={{
        position: 'fixed', inset: 0, zIndex: 1200,
        background: 'rgba(43,20,36,.5)', backdropFilter: 'blur(3px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'var(--paper)', borderRadius: 18, boxShadow: 'var(--sh-lg)',
          width: '100%', maxWidth: 420, padding: '28px 26px 22px',
          animation: 'lunPop .18s ease-out',
          textAlign: 'center',
        }}
      >
        <div style={{
          width: 52, height: 52, borderRadius: '50%', background: accentSoft,
          display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16,
          marginLeft: 'auto', marginRight: 'auto',
        }}>
          <Icon name={icon} size={24} color={accent} />
        </div>

        <h2 style={{ fontSize: 19, fontWeight: 800, color: 'var(--ink)', margin: '0 0 8px' }}>{title}</h2>
        {message && (
          <p style={{ fontSize: 14, lineHeight: 1.55, color: 'var(--muted)', margin: '0 0 22px', whiteSpace: 'pre-line' }}>
            {message}
          </p>
        )}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          <button
            type="button"
            onClick={onCancel}
            style={{
              padding: '10px 20px', borderRadius: 'var(--r-pill)', cursor: 'pointer',
              border: '1.5px solid var(--line)', background: 'transparent',
              color: 'var(--ink)', fontWeight: 700, fontSize: 14,
            }}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            autoFocus
            style={{
              padding: '10px 22px', borderRadius: 'var(--r-pill)', cursor: 'pointer',
              border: 'none', background: accent, color: '#fff', fontWeight: 700, fontSize: 14,
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>

      <style>{`@keyframes lunPop { from { opacity: 0; transform: translateY(8px) scale(.98) } to { opacity: 1; transform: none } }`}</style>
    </div>
  )
}
