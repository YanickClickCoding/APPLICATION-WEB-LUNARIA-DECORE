import { useEffect, useState } from 'react'

const DATE_FMT = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const TIME_FMT = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

/**
 * Date et heure courantes (secondes qui défilent) pour la barre admin.
 * Le tic est recalé sur le début de chaque seconde pour ne jamais « sauter »
 * une seconde, et le composant est isolé : seul lui se re-rend chaque seconde.
 */
export default function AdminClock() {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      const d = new Date()
      setNow(d)
      timer = setTimeout(tick, 1000 - d.getMilliseconds())
    }
    timer = setTimeout(tick, 1000 - new Date().getMilliseconds())
    return () => clearTimeout(timer)
  }, [])

  const date = DATE_FMT.format(now)
  return (
    <time className="lun-admin-clock" dateTime={now.toISOString()}>
      <span className="lun-admin-clock-date">{date.charAt(0).toUpperCase() + date.slice(1)}</span>
      <span className="lun-admin-clock-time">{TIME_FMT.format(now)}</span>
    </time>
  )
}
