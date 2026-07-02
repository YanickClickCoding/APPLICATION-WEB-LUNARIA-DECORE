import { motion, AnimatePresence } from 'framer-motion'
import { CheckCircle, XCircle, Info, AlertTriangle } from 'lucide-react'
import { useToastStore, type ToastType } from '@/stores/useToastStore'

const CONFIG: Record<ToastType, { icon: React.ElementType; accent: string; soft: string }> = {
  success: { icon: CheckCircle,   accent: '#3ec47a', soft: 'rgba(62,196,122,.12)' },
  error:   { icon: XCircle,       accent: '#ef4444', soft: 'rgba(239,68,68,.12)' },
  info:    { icon: Info,          accent: 'var(--coral)', soft: 'var(--coral-soft)' },
  warning: { icon: AlertTriangle, accent: 'var(--gold)', soft: 'var(--gold-soft)' },
}

export default function ToastContainer() {
  const { toasts, remove } = useToastStore()

  return (
    <div
      style={{
        // Ancré en bas à droite : discret, n'encombre jamais les actions ni le
        // contenu en haut de page (boutons, en-têtes…).
        position: 'fixed', bottom: 20, right: 20, zIndex: 100,
        display: 'flex', flexDirection: 'column-reverse', gap: 10,
        maxWidth: 300, width: 'calc(100% - 40px)', pointerEvents: 'none',
      }}
    >
      <AnimatePresence>
        {toasts.map((toast) => {
          const cfg = CONFIG[toast.type]
          const Icon = cfg.icon
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 360, damping: 30 }}
              onClick={() => remove(toast.id)}
              style={{
                pointerEvents: 'auto', cursor: 'pointer', position: 'relative', overflow: 'hidden',
                background: 'var(--paper)', border: '1px solid var(--line-2)',
                borderRadius: 999, padding: '9px 14px 9px 11px',
                boxShadow: 'var(--sh-md)', display: 'flex', alignItems: 'center', gap: 10,
              }}
            >
              <span style={{ width: 22, height: 22, borderRadius: '50%', background: cfg.soft, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Icon size={13} color={cfg.accent} />
              </span>

              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ color: 'var(--ink)', fontSize: 13, fontWeight: 600, margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{toast.title}</p>
                {toast.message && <p style={{ color: 'var(--muted)', fontSize: 11.5, marginTop: 1, lineHeight: 1.4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{toast.message}</p>}
              </div>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
