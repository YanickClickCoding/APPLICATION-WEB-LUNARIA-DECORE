import { useEffect, useState } from 'react'
import Icon from '@/components/ui/Icon'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { useToastStore } from '@/stores/useToastStore'
import Pagination from '@/components/admin/Pagination'
import {
  deliveryZonesService,
  type DeliveryZone,
  type DeliverySettings,
} from '@/services/deliveryZones.service'

const fmt = (n: number) => n.toLocaleString('fr-FR') + ' F'
// Normalise pour une recherche accent-insensible et insensible à la casse.
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Paliers de tarif — DOIT rester identique au backend (computeFee).
const FEE_TIERS = [1000, 1500, 2000]
// Prix de référence d'1 L d'essence — DOIT rester identique au backend.
const REF_FUEL_PRICE = 725

/** Aperçu du tarif (même formule que le backend) : base (palier de la zone) +
 *  litres × (prix du litre − prix de référence), puis collé au palier le plus proche. */
function preview(baseFee: number, liters: number, s: DeliverySettings | null) {
  if (!s) return null
  const raw = baseFee + liters * (s.fuelPricePerLiter - REF_FUEL_PRICE)
  return FEE_TIERS.reduce((best, t) => (Math.abs(t - raw) < Math.abs(best - raw) ? t : best))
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
  const [helpOpen, setHelpOpen] = useState(false)
  const [seeding, setSeeding] = useState(false)
  // Recherche locale dans le tableau des zones (nom + alias, accent-insensible)
  const [zoneSearch, setZoneSearch] = useState('')
  const [zonePage, setZonePage] = useState(1)
  const ZONES_PER_PAGE = 15
  // Confirmations stylées LUNARIA (jamais de confirm() natif).
  const [ask, setAsk] = useState<{ kind: 'seed' } | { kind: 'delete'; zone: DeliveryZone } | null>(null)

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

  const importDefaults = async () => {
    setSeeding(true)
    setError(null)
    try {
      const { data } = await deliveryZonesService.seedDefaults()
      toast.success('Zones réimportées', `${data.created} zone(s) créée(s)${data.removed ? ` · ${data.removed} ancienne(s) remplacée(s)` : ''}.`)
      await load()
    } catch (e: any) {
      const msg = e?.response?.data?.message ?? e?.message ?? "Échec de l'import."
      setError(msg)
      toast.error('Erreur', msg)
    } finally {
      setSeeding(false)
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
      baseFee: Number(form.baseFee) || 1000,
      litersEstimate: 1, // fixe : 1 L d'essence de référence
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
  // Nombre de zones après filtre de recherche (pour la pagination).
  const zonesFilteredCount = (() => {
    const q = norm(zoneSearch.trim())
    return q ? zones.filter((z) => norm(z.name).includes(q) || (z.aliases ?? []).some((a) => norm(a).includes(q))).length : zones.length
  })()
  const zonesTotalPages = Math.max(1, Math.ceil(zonesFilteredCount / ZONES_PER_PAGE))

  const formPreview = preview(Number(form.baseFee) || 0, Number(form.litersEstimate) || 0, settings)

  return (
    <div className="lun-admin-page">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22, gap: 14, flexWrap: 'wrap' }}>
        <div>
          <h1 className="display" style={{ fontSize: 36, margin: 0 }}>Zones de livraison</h1>
          <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>{zones.length} zone{zones.length > 1 ? 's' : ''} · {activeCount} active{activeCount > 1 ? 's' : ''}</div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-ghost" onClick={() => setAsk({ kind: 'seed' })} disabled={seeding} style={{ whiteSpace: 'nowrap' }}>
            <Icon name="truck" size={16} color="var(--coral)" /> {seeding ? 'Import…' : 'Importer les zones par défaut'}
          </button>
          <button className="btn btn-primary" onClick={openCreate} style={{ whiteSpace: 'nowrap' }}>
            <Icon name="plus" size={17} color="#fff" /> Nouvelle zone
          </button>
        </div>
      </div>

      {error && (
        <div style={{ background: 'rgba(255,45,142,.08)', color: 'var(--coral-deep)', border: '1px solid rgba(255,45,142,.25)', padding: '10px 14px', borderRadius: 'var(--r-md)', marginBottom: 16 }}>
          {error}
        </div>
      )}

      {/* Réglages globaux (essence + bornes) */}
      <div className="card" style={{ padding: 22, marginBottom: 24, position: 'relative' }}>
        {/* Bouton d'aide dans l'angle */}
        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          aria-label="Comment ça marche ?"
          title="Comment ça marche ?"
          style={{
            position: 'absolute', top: 14, right: 14, width: 30, height: 30, borderRadius: '50%',
            border: '1px solid var(--line-2)', background: 'var(--paper)', color: 'var(--coral)',
            fontSize: 15, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          ?
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
          <Icon name="spark" size={18} color="var(--coral)" />
          <h2 className="serif" style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>Tarification & carburant</h2>
        </div>
        <p style={{ fontSize: 13, color: 'var(--muted)', margin: '0 0 16px', lineHeight: 1.5 }}>
          Chaque zone a un <strong>tarif de base selon sa distance : 1000, 1500 ou 2000&nbsp;F</strong> (1000&nbsp;F est le minimum d'une livraison).
          Entrez simplement le <strong>prix actuel d'1&nbsp;L d'essence</strong> : quand il monte fort une zone peut passer au palier supérieur, quand il baisse fort au palier inférieur. Le tarif reste toujours 1000, 1500 ou 2000&nbsp;F.
        </p>
        <div style={{ display: 'flex', gap: 14, alignItems: 'end', flexWrap: 'wrap' }}>
          <label style={{ ...inputLbl, maxWidth: 220 }}>
            Prix actuel d'1 L d'essence (F)
            <input type="number" min={0} className="field" value={settingsForm.fuelPricePerLiter} onChange={(e) => setSettingsForm((f) => ({ ...f, fuelPricePerLiter: e.target.value }))} />
          </label>
          <button className="btn btn-primary" onClick={saveSettings} disabled={savingSettings} style={{ height: 46 }}>
            {savingSettings ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>

      {/* Recherche locale dans les zones */}
      <div style={{ position: 'relative', margin: '0 0 14px', maxWidth: 420 }}>
        <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', display: 'flex' }}>
          <Icon name="search" size={16} color="var(--muted)" />
        </span>
        <input
          value={zoneSearch}
          onChange={(e) => setZoneSearch(e.target.value)}
          placeholder="Rechercher une zone ou un quartier…"
          className="field"
          style={{ paddingLeft: 40 }}
        />
        {zoneSearch && (
          <button type="button" onClick={() => setZoneSearch('')} aria-label="Effacer"
            style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}>
            <Icon name="close" size={15} color="var(--muted)" />
          </button>
        )}
      </div>

      {/* Tableau des zones */}
      <div className="lun-table" style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-lg)', overflow: 'hidden' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 130px 90px 130px 110px 90px', padding: '14px 24px', fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.06em', borderBottom: '1px solid var(--line-2)' }}>
          <span>Zone</span>
          <span>Tarif de base</span>
          <span>Litres</span>
          <span>Tarif calculé</span>
          <span>Statut</span>
          <span style={{ justifySelf: 'end' }}>Actions</span>
        </div>

        {loading && zones.length === 0 && <div style={{ padding: 24, color: 'var(--muted)' }}>Chargement…</div>}
        {!loading && zones.length === 0 && (
          <div style={{ padding: '32px 24px', textAlign: 'center' }}>
            <p style={{ color: 'var(--muted)', margin: '0 0 14px' }}>Aucune zone pour l'instant.</p>
            <button className="btn btn-primary" onClick={() => setAsk({ kind: 'seed' })} disabled={seeding}>
              <Icon name="truck" size={16} color="#fff" /> {seeding ? 'Import…' : 'Importer les zones par défaut (Cotonou / Calavi)'}
            </button>
            <p style={{ fontSize: 12.5, color: 'var(--muted-2)', margin: '10px 0 0' }}>Vous pourrez ensuite les modifier ou en ajouter d'autres.</p>
          </div>
        )}

        {(() => {
          const q = norm(zoneSearch.trim())
          const filtered = q
            ? zones.filter((z) => norm(z.name).includes(q) || (z.aliases ?? []).some((a) => norm(a).includes(q)))
            : zones
          if (zoneSearch && filtered.length === 0) {
            return <div style={{ padding: '28px 24px', textAlign: 'center', color: 'var(--muted)' }}>Aucune zone ne correspond à « {zoneSearch} ».</div>
          }
          const pageStart = (Math.min(zonePage, Math.max(1, Math.ceil(filtered.length / ZONES_PER_PAGE))) - 1) * ZONES_PER_PAGE
          const paged = filtered.slice(pageStart, pageStart + ZONES_PER_PAGE)
          return paged.map((z, i) => {
            // Surligne la ligne quand une recherche est active (correspondance).
            const match = q.length > 0
            return (
          <div key={z._id} style={{ display: 'grid', gridTemplateColumns: '2fr 130px 90px 130px 110px 90px', alignItems: 'center', padding: '14px 24px', borderBottom: i < paged.length - 1 ? '1px solid var(--line-2)' : 'none', fontSize: 14, background: match ? 'var(--coral-soft)' : 'transparent' }}>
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
            <div style={{ display: 'flex', gap: 20, color: 'var(--muted)', justifySelf: 'end' }}>
              <button type="button" onClick={() => openEdit(z)} aria-label={`Modifier ${z.name}`} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}><Icon name="edit" size={17} /></button>
              <button type="button" onClick={() => setAsk({ kind: 'delete', zone: z })} aria-label={`Supprimer ${z.name}`} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', color: 'var(--coral-deep)' }}><Icon name="trash" size={17} /></button>
            </div>
          </div>
            )
          })
        })()}
      </div>

      <Pagination page={Math.min(zonePage, zonesTotalPages)} totalPages={zonesTotalPages} onChange={setZonePage} total={zonesFilteredCount} pageSize={ZONES_PER_PAGE} />

      {modalOpen && (
        <div role="dialog" aria-modal="true" aria-label="Zone de livraison" style={{ position: 'fixed', inset: 0, background: 'rgba(43,20,36,.55)', zIndex: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ width: '100%', maxWidth: 520, maxHeight: '92vh', background: 'var(--paper)', borderRadius: 'var(--r-lg)', border: '1px solid var(--line-2)', boxShadow: 'var(--sh-lg)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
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
              <label style={inputLbl}>
                Tarif de base (palier selon la distance)
                <select value={form.baseFee} onChange={(e) => setForm((f) => ({ ...f, baseFee: e.target.value }))} className="field">
                  <option value="1000">1000 F — zone proche</option>
                  <option value="1500">1500 F — zone moyennement éloignée</option>
                  <option value="2000">2000 F — zone éloignée</option>
                </select>
              </label>

              {formPreview != null && (
                <div style={{ background: 'var(--coral-soft)', borderRadius: 'var(--r-md)', padding: '12px 16px', fontSize: 14 }}>
                  Tarif facturé au client : <strong style={{ color: 'var(--coral-deep)' }}>{fmt(formPreview)}</strong>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                    Base {fmt(Number(form.baseFee) || 0)} ajustée selon le prix de l'essence, puis ramenée au palier (1000 / 1500 / 2000 F)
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

      {/* Modale d'aide : comment utiliser la tarification */}
      {helpOpen && (
        <div role="dialog" aria-modal="true" aria-label="Aide tarification" style={{ position: 'fixed', inset: 0, background: 'rgba(43,20,36,.55)', zIndex: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 560, maxHeight: '92vh', background: 'var(--paper)', borderRadius: 'var(--r-lg)', border: '1px solid var(--line-2)', boxShadow: 'var(--sh-lg)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ padding: '18px 24px', borderBottom: '1px solid var(--line-2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
              <h2 className="display" style={{ fontSize: 24, margin: 0 }}>Comment ça marche&nbsp;?</h2>
              <button onClick={() => setHelpOpen(false)} className="btn btn-ghost btn-sm">Fermer</button>
            </div>

            <div style={{ padding: 24, overflowY: 'auto', fontSize: 14, lineHeight: 1.6, color: 'var(--ink)' }}>
              <p style={{ margin: '0 0 16px' }}>
                Chaque zone a un <strong>tarif de base selon sa distance à la boutique</strong> : 1000&nbsp;F (proche), 1500&nbsp;F (moyennement éloignée) ou 2000&nbsp;F (éloignée). 1000&nbsp;F est le <strong>minimum d'une livraison</strong>.
              </p>

              <div style={{ background: 'var(--coral-soft)', borderRadius: 'var(--r-md)', padding: '14px 16px', margin: '0 0 20px', fontSize: 14.5 }}>
                <strong>Tarif = tarif de base de la zone, ajusté selon le prix de l'essence</strong>
                <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>
                  puis <strong>ramené au palier le plus proche&nbsp;: 1000, 1500 ou 2000&nbsp;F</strong>. Le client ne paie jamais un montant intermédiaire.
                </div>
              </div>

              <div style={{ background: 'var(--gold-soft, #fbf1dc)', borderRadius: 'var(--r-md)', padding: '12px 16px', margin: '0 0 20px', fontSize: 13.5, lineHeight: 1.55 }}>
                <strong>Le rôle du prix de l'essence&nbsp;:</strong> vous entrez juste le <strong>prix actuel d'1&nbsp;L d'essence</strong>. Quand il <strong>monte fortement</strong>, une zone peut passer au palier au-dessus&nbsp;; quand il <strong>baisse fortement</strong>, au palier en dessous. Le tarif reste toujours 1000, 1500 ou 2000&nbsp;F.
              </div>

              <h3 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 8px' }}>Le seul réglage en haut</h3>
              <ul style={{ margin: '0 0 20px', paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <li><strong>Prix actuel d'1&nbsp;L d'essence</strong>&nbsp;: mettez le prix réel du litre. Changez-le et <strong>toutes les zones se réajustent d'un coup</strong> (en montant ou descendant de palier).</li>
              </ul>

              <h3 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 6 }}>Sur chaque zone (bouton «&nbsp;Nouvelle zone&nbsp;» ou <Icon name="edit" size={15} color="var(--muted)" />)</h3>
              <ul style={{ margin: '0 0 20px', paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <li><strong>Nom</strong>&nbsp;: le quartier tel que le client le tapera (ex.&nbsp;Fidjrossè).</li>
                <li><strong>Autres noms / quartiers</strong>&nbsp;: variantes et quartiers voisins, séparés par des virgules. Ils aident la recherche du client mais n'apparaissent pas comme des zones séparées.</li>
                <li><strong>Tarif de base</strong>&nbsp;: le palier de la zone (1000, 1500 ou 2000&nbsp;F) selon sa distance.</li>
              </ul>
              <p style={{ fontSize: 13.5, color: 'var(--muted)', margin: 0, display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <Icon name="spark" size={16} color="var(--gold)" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>En modifiant une zone, la boîte rose vous montre <strong>en direct</strong> le palier qui sera facturé au client. La colonne «&nbsp;Tarif calculé&nbsp;» du tableau affiche ce prix (toujours 1000, 1500 ou 2000&nbsp;F) pour chaque zone.</span>
              </p>
            </div>

            <div style={{ padding: '16px 24px', borderTop: '1px solid var(--line-2)', display: 'flex', justifyContent: 'flex-end', flexShrink: 0 }}>
              <button className="btn btn-primary" onClick={() => setHelpOpen(false)}>J'ai compris</button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!ask}
        title={ask?.kind === 'seed' ? 'Réimporter la grille par défaut ?' : 'Supprimer cette zone ?'}
        message={ask?.kind === 'seed'
          ? 'Cela REMPLACE toutes les zones actuelles par la grille officielle Cotonou / Calavi (tarif de base 1000 F, sans doublon). Les zones ajoutées ou modifiées à la main seront perdues.'
          : ask?.kind === 'delete' ? `La zone « ${ask.zone.name} » sera supprimée.` : undefined}
        confirmLabel={ask?.kind === 'seed' ? 'Réimporter' : 'Supprimer'}
        danger
        icon={ask?.kind === 'seed' ? 'truck' : 'trash'}
        onConfirm={() => {
          if (ask?.kind === 'seed') importDefaults()
          else if (ask?.kind === 'delete') removeZone(ask.zone)
          setAsk(null)
        }}
        onCancel={() => setAsk(null)}
      />
    </div>
  )
}
