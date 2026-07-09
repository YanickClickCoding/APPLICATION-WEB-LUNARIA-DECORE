import { useEffect, useState } from 'react'
import Icon from '@/components/ui/Icon'
import { useToastStore } from '@/stores/useToastStore'
import {
  deliveryZonesService,
  type DeliveryZone,
  type DeliverySettings,
} from '@/services/deliveryZones.service'

const fmt = (n: number) => n.toLocaleString('fr-FR') + ' F'

/** Aperçu du tarif calculé (même formule que le backend) pour le formulaire. */
function preview(baseFee: number, liters: number, s: DeliverySettings | null) {
  if (!s) return null
  const step = s.roundStep > 0 ? s.roundStep : 1
  const raw = baseFee + liters * s.fuelPricePerLiter
  let fee = Math.round(raw / step) * step
  fee = Math.max(s.minFee, Math.min(s.maxFee, fee))
  return fee
}

const emptyForm = { name: '', aliases: '', baseFee: '0', litersEstimate: '0', isActive: true, order: '0' }

export default function AdminDeliveryZones() {
  const toast = useToastStore()
  const [zones, setZones] = useState<DeliveryZone[]>([])
  const [settings, setSettings] = useState<DeliverySettings | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Réglages (prix essence, bornes)
  const [settingsForm, setSettingsForm] = useState({ fuelPricePerLiter: '650', minFee: '0', maxFee: '2000', roundStep: '50' })
  const [savingSettings, setSavingSettings] = useState(false)

  // Modale zone
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<DeliveryZone | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const [zRes, sRes] = await Promise.all([
        deliveryZonesService.listAdmin(),
        deliveryZonesService.getSettings(),
      ])
      setZones(zRes.data ?? [])
      setSettings(sRes.data)
      setSettingsForm({
        fuelPricePerLiter: String(sRes.data.fuelPricePerLiter),
        minFee: String(sRes.data.minFee),
        maxFee: String(sRes.data.maxFee),
        roundStep: String(sRes.data.roundStep),
      })
    } catch (e: any) {
      setError(e?.response?.data?.message ?? e?.message ?? 'Erreur de chargement.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const saveSettings = async () => {
    setSavingSettings(true)
    setError(null)
    try {
      const payload = {
        fuelPricePerLiter: Number(settingsForm.fuelPricePerLiter) || 0,
        minFee: Number(settingsForm.minFee) || 0,
        maxFee: Number(settingsForm.maxFee) || 0,
        roundStep: Number(settingsForm.roundStep) || 1,
      }
      await deliveryZonesService.updateSettings(payload)
      toast.success('Réglages enregistrés', 'Les tarifs de toutes les zones sont réajustés.')
      await load()
    } catch (e: any) {
      const msg = e?.response?.data?.message ?? e?.message ?? 'Erreur de sauvegarde.'
      setError(msg)
      toast.error('Erreur', msg)
    } finally {
      setSavingSettings(false)
    }
  }

  const openCreate = () => {
    setEditing(null)
    setForm({ ...emptyForm, order: String(zones.length + 1) })
    setModalOpen(true)
  }

  const openEdit = (z: DeliveryZone) => {
    setEditing(z)
    setForm({
      name: z.name,
      aliases: (z.aliases ?? []).join(', '),
      baseFee: String(z.baseFee),
      litersEstimate: String(z.litersEstimate),
      isActive: z.isActive,
      order: String(z.order ?? 0),
    })
    setModalOpen(true)
  }

  const saveZone = async () => {
    const payload: Partial<DeliveryZone> = {
      name: form.name.trim(),
      aliases: form.aliases.split(',').map((a) => a.trim()).filter(Boolean),
      baseFee: Number(form.baseFee) || 0,
      litersEstimate: Number(form.litersEstimate) || 0,
      isActive: form.isActive,
      order: Number(form.order) || 0,
    }
    setSaving(true)
    setError(null)
    try {
      if (editing) await deliveryZonesService.update(editing._id, payload)
      else await deliveryZonesService.create(payload)
      setModalOpen(false)
      setEditing(null)
      await load()
    } catch (e: any) {
      const msg = e?.response?.data?.message ?? e?.message ?? 'Erreur de sauvegarde.'
      setError(msg)
      toast.error('Erreur', msg)
    } finally {
      setSaving(false)
    }
  }

  const removeZone = async (z: DeliveryZone) => {
    if (!confirm(`Supprimer la zone « ${z.name} » ?`)) return
    setLoading(true)
    try {
      await deliveryZonesService.remove(z._id)
      await load()
    } catch (e: any) {
      toast.error('Erreur', e?.response?.data?.message ?? 'Suppression impossible.')
    } finally {
      setLoading(false)
    }
  }

  const inputLbl = { display: 'flex', flexDirection: 'column' as const, gap: 6, fontSize: 14, fontWeight: 600 }
  const activeCount = zones.filter((z) => z.isActive).length

  const formPreview = preview(Number(form.baseFee) || 0, Number(form.litersEstimate) || 0, settings)

  return (
    <div className="lun-admin-page">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22, gap: 14, flexWrap: 'wrap' }}>
        <div>
          <h1 className="display" style={{ fontSize: 36, margin: 0 }}>Zones de livraison</h1>
          <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>{zones.length} zone{zones.length > 1 ? 's' : ''} · {activeCount} active{activeCount > 1 ? 's' : ''}</div>
        </div>
        <button className="btn btn-primary" onClick={openCreate} style={{ whiteSpace: 'nowrap' }}>
          <Icon name="plus" size={17} color="#fff" /> Nouvelle zone
        </button>
      </div>

      {error && (
        <div style={{ background: 'rgba(255,45,142,.08)', color: 'var(--coral-deep)', border: '1px solid rgba(255,45,142,.25)', padding: '10px 14px', borderRadius: 'var(--r-md)', marginBottom: 16 }}>
          {error}
        </div>
      )}

      {/* Réglages globaux (essence + bornes) */}
      <div className="card" style={{ padding: 22, marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
          <Icon name="spark" size={18} color="var(--coral)" />
          <h2 className="serif" style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>Tarification & carburant</h2>
        </div>
        <p style={{ fontSize: 13, color: 'var(--muted)', margin: '0 0 16px', lineHeight: 1.5 }}>
          Le tarif d'une zone = <strong>tarif de base + (litres estimés × prix du litre)</strong>, borné entre le minimum et le maximum.
          Changez le prix de l'essence pour réajuster toutes les zones d'un coup.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 14, alignItems: 'end' }}>
          <label style={inputLbl}>
            Prix du litre (F)
            <input type="number" min={0} className="field" value={settingsForm.fuelPricePerLiter} onChange={(e) => setSettingsForm((f) => ({ ...f, fuelPricePerLiter: e.target.value }))} />
          </label>
          <label style={inputLbl}>
            Tarif minimum (F)
            <input type="number" min={0} className="field" value={settingsForm.minFee} onChange={(e) => setSettingsForm((f) => ({ ...f, minFee: e.target.value }))} />
          </label>
          <label style={inputLbl}>
            Tarif maximum (F)
            <input type="number" min={0} className="field" value={settingsForm.maxFee} onChange={(e) => setSettingsForm((f) => ({ ...f, maxFee: e.target.value }))} />
          </label>
          <label style={inputLbl}>
            Arrondi (F)
            <input type="number" min={1} className="field" value={settingsForm.roundStep} onChange={(e) => setSettingsForm((f) => ({ ...f, roundStep: e.target.value }))} />
          </label>
          <button className="btn btn-primary" onClick={saveSettings} disabled={savingSettings} style={{ height: 46 }}>
            {savingSettings ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>

      {/* Tableau des zones */}
      <div className="lun-table" style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-lg)', overflow: 'hidden' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 90px 90px', padding: '14px 24px', fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.06em', borderBottom: '1px solid var(--line-2)' }}>
          <span>Zone</span>
          <span>Tarif de base</span>
          <span>Litres</span>
          <span>Tarif calculé</span>
          <span>Statut</span>
          <span></span>
        </div>

        {loading && zones.length === 0 && <div style={{ padding: 24, color: 'var(--muted)' }}>Chargement…</div>}
        {!loading && zones.length === 0 && <div style={{ padding: 24, color: 'var(--muted)' }}>Aucune zone. Créez-en une ou lancez le seed.</div>}

        {zones.map((z, i) => (
          <div key={z._id} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 90px 90px', alignItems: 'center', padding: '14px 24px', borderBottom: i < zones.length - 1 ? '1px solid var(--line-2)' : 'none', fontSize: 14 }}>
            <div>
              <div className="serif" style={{ fontSize: 16, fontWeight: 600 }}>{z.name}</div>
              {z.aliases?.length > 0 && (
                <div style={{ fontSize: 12, color: 'var(--muted-2)', marginTop: 2 }}>{z.aliases.join(' · ')}</div>
              )}
            </div>
            <span style={{ color: 'var(--muted)' }}>{fmt(z.baseFee)}</span>
            <span style={{ color: 'var(--muted)' }}>{z.litersEstimate} L</span>
            <span style={{ fontWeight: 700, color: 'var(--coral)' }}>{z.fee != null ? fmt(z.fee) : '—'}</span>
            <span className="tag" style={{ background: 'var(--ivory-2)', color: z.isActive ? '#3ec47a' : 'var(--muted)', fontWeight: 700, justifySelf: 'start' }}>
              ● {z.isActive ? 'Active' : 'Masquée'}
            </span>
            <div style={{ display: 'flex', gap: 12, color: 'var(--muted)' }}>
              <button type="button" onClick={() => openEdit(z)} aria-label={`Modifier ${z.name}`} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}><Icon name="edit" size={17} /></button>
              <button type="button" onClick={() => removeZone(z)} aria-label={`Supprimer ${z.name}`} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}><Icon name="trash" size={17} /></button>
            </div>
          </div>
        ))}
      </div>

      {modalOpen && (
        <div onClick={() => setModalOpen(false)} role="dialog" aria-modal="true" aria-label="Zone de livraison" style={{ position: 'fixed', inset: 0, background: 'rgba(43,20,36,.55)', zIndex: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 520, maxHeight: '92vh', background: 'var(--paper)', borderRadius: 'var(--r-lg)', border: '1px solid var(--line-2)', boxShadow: 'var(--sh-lg)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ padding: '18px 24px', borderBottom: '1px solid var(--line-2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
              <h2 className="display" style={{ fontSize: 24, margin: 0 }}>{editing ? 'Modifier la zone' : 'Nouvelle zone'}</h2>
              <button onClick={() => setModalOpen(false)} className="btn btn-ghost btn-sm">Fermer</button>
            </div>

            <div style={{ padding: 24, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
              <label style={inputLbl}>
                Nom de la zone
                <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="field" placeholder="Ex : Fidjrossè" />
              </label>
              <label style={inputLbl}>
                Autres noms / quartiers <span style={{ fontWeight: 400, color: 'var(--muted-2)', fontSize: 12 }}>(séparés par des virgules — aident la recherche)</span>
                <input value={form.aliases} onChange={(e) => setForm((f) => ({ ...f, aliases: e.target.value }))} className="field" placeholder="Adjaha, Fin Pavés…" />
              </label>
              <div style={{ display: 'flex', gap: 14 }}>
                <label style={{ ...inputLbl, flex: 1 }}>
                  Tarif de base (F)
                  <input type="number" min={0} value={form.baseFee} onChange={(e) => setForm((f) => ({ ...f, baseFee: e.target.value }))} className="field" />
                </label>
                <label style={{ ...inputLbl, flex: 1 }}>
                  Litres estimés
                  <input type="number" min={0} step={0.1} value={form.litersEstimate} onChange={(e) => setForm((f) => ({ ...f, litersEstimate: e.target.value }))} className="field" />
                </label>
              </div>

              {formPreview != null && (
                <div style={{ background: 'var(--coral-soft)', borderRadius: 'var(--r-md)', padding: '12px 16px', fontSize: 14 }}>
                  Tarif facturé au client : <strong style={{ color: 'var(--coral-deep)' }}>{fmt(formPreview)}</strong>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                    {fmt(Number(form.baseFee) || 0)} + {Number(form.litersEstimate) || 0} L × {fmt(settings!.fuelPricePerLiter)} · borné [{fmt(settings!.minFee)} – {fmt(settings!.maxFee)}]
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 14, alignItems: 'flex-end' }}>
                <label style={{ ...inputLbl, width: 120 }}>
                  Ordre
                  <input type="number" value={form.order} onChange={(e) => setForm((f) => ({ ...f, order: e.target.value }))} className="field" />
                </label>
                <label style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 10, padding: '13px 16px', border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', cursor: 'pointer', background: form.isActive ? 'var(--coral-soft)' : 'var(--paper)' }}>
                  <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} />
                  <span style={{ fontSize: 14, fontWeight: 600 }}>Active (proposée au client)</span>
                </label>
              </div>
            </div>

            <div style={{ padding: '16px 24px', borderTop: '1px solid var(--line-2)', display: 'flex', justifyContent: 'flex-end', gap: 12, flexShrink: 0 }}>
              <button className="btn btn-ghost" onClick={() => setModalOpen(false)}>Annuler</button>
              <button className="btn btn-primary" onClick={saveZone} disabled={saving || !form.name.trim()}>
                {saving ? 'En cours…' : editing ? 'Enregistrer' : 'Créer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
