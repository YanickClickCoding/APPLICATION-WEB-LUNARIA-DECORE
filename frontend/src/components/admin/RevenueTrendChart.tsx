import { useQuery } from '@tanstack/react-query'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import api from '@/services/api'

interface RevenuePoint { date: string; total: number }

const fmtShort = (n: number) => {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace('.0', '') + 'M'
  if (n >= 1_000) return Math.round(n / 1_000) + 'k'
  return String(n)
}
const fmtFull = (n: number) => n.toLocaleString('fr-FR') + ' F'
const fmtDateShort = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
const fmtDateLong = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

function ChartTooltip({ active, payload }: { active?: boolean; payload?: { payload: RevenuePoint }[] }) {
  if (!active || !payload?.length) return null
  const point = payload[0].payload
  return (
    <div style={{ background: 'var(--night)', color: '#fff', padding: '10px 14px', borderRadius: 'var(--r-sm)', boxShadow: 'var(--sh-lg)', fontSize: 13 }}>
      <div style={{ opacity: .7, fontSize: 11.5, marginBottom: 3 }}>{fmtDateLong(point.date)}</div>
      <div style={{ fontWeight: 700, fontSize: 15 }}>{fmtFull(point.total)}</div>
    </div>
  )
}

export default function RevenueTrendChart() {
  const { data, isLoading } = useQuery<RevenuePoint[]>({
    queryKey: ['admin-revenue-trend'],
    queryFn: () => api.get<RevenuePoint[]>('/admin/revenue-trend', { params: { days: 30 } }).then((r) => r.data),
  })

  const points = data ?? []
  const total = points.reduce((sum, p) => sum + p.total, 0)

  return (
    <div style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-lg)', padding: 24, marginBottom: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4, flexWrap: 'wrap', gap: 8 }}>
        <h3 className="serif" style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>Évolution du chiffre d'affaires</h3>
        <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>30 derniers jours</span>
      </div>
      <div className="display" style={{ fontSize: 30, margin: '4px 0 18px' }}>{fmtFull(total)} <span style={{ fontSize: 14, fontWeight: 400, color: 'var(--muted)' }}>sur la période</span></div>

      {isLoading ? (
        <div style={{ height: 220, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', fontSize: 13.5 }}>Chargement…</div>
      ) : points.every((p) => p.total === 0) ? (
        <div style={{ height: 220, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', fontSize: 13.5 }}>Aucun paiement confirmé sur cette période.</div>
      ) : (
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--coral)" stopOpacity={0.12} />
                <stop offset="100%" stopColor="var(--coral)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--line)" strokeWidth={1} />
            <XAxis
              dataKey="date"
              tickFormatter={fmtDateShort}
              tick={{ fontSize: 11.5, fill: 'var(--muted)' }}
              axisLine={false}
              tickLine={false}
              interval={Math.ceil(points.length / 6) - 1}
              minTickGap={20}
            />
            <YAxis
              tickFormatter={fmtShort}
              tick={{ fontSize: 11.5, fill: 'var(--muted)' }}
              axisLine={false}
              tickLine={false}
              width={40}
            />
            <Tooltip content={<ChartTooltip />} cursor={{ stroke: 'var(--line-2)', strokeWidth: 1 }} />
            <Area
              type="monotone"
              dataKey="total"
              stroke="var(--coral)"
              strokeWidth={2}
              fill="url(#revenueFill)"
              dot={false}
              activeDot={{ r: 4, fill: 'var(--coral)', stroke: 'var(--paper)', strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </div>
  )
}
