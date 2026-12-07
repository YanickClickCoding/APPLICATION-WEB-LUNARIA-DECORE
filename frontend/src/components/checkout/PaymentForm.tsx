import { useState, type ReactNode } from 'react'
import type { CountryCode } from 'libphonenumber-js'
import Icon from '@/components/ui/Icon'
import CountrySelect from './CountrySelect'
import { DEFAULT_COUNTRY, methodsFor, nationalPart, ONLINE_FEE, ONLINE_MIN_AMOUNT, onlineFee, payCountries, toE164, type PayMethod } from '@/lib/payCountries'
import './payment-form.css'

const fmt = (n: number) => n.toLocaleString('fr-FR') + ' F'

export interface PayChoice {
  country: CountryCode
  method: PayMethod
  /** Numéro au format international (+229…). */
  phone: string
}

interface Props {
  title: string
  subtitle?: string
  thumb?: string
  /** Lignes du récapitulatif (montant, livraison, remise…). */
  lines: { label: string; value: string; green?: boolean }[]
  total: number
  /** Espèces proposées (comptes clients uniquement, Bénin). */
  allowCash?: boolean
  initialPhone?: string
  /** Moyen présélectionné (id : mtn, moov, celtiis…), ex. lors d'une reprise. */
  initialMethod?: string
  loading?: boolean
  error?: string | null
  onPay: (choice: PayChoice) => void
  /** Contenu sous le bouton (connexion, mentions…). */
  children?: ReactNode
}

/**
 * Formulaire de paiement : pays, moyen de paiement, numéro, puis « Payer ».
 * La demande de paiement part ensuite directement sur le téléphone choisi
 * (SasPay) : le client n'a plus qu'à la valider avec son code secret.
 */
export default function PaymentForm({ title, subtitle, thumb, lines, total, allowCash = false, initialPhone, initialMethod, loading, error, onPay, children }: Props) {
  const [country, setCountry] = useState<CountryCode>(DEFAULT_COUNTRY)
  const methods = methodsFor(country, allowCash)
  const [methodId, setMethodId] = useState(() => methods.find((m) => m.id === initialMethod)?.id ?? methods[0].id)
  const [phone, setPhone] = useState(() => nationalPart(initialPhone, DEFAULT_COUNTRY))
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const dial = payCountries().find((c) => c.code === country)?.dial ?? ''
  const method = methods.find((m) => m.id === methodId) ?? methods[0]

  // Changement de pays : on repart du premier moyen proposé dans ce pays (le
  // moyen choisi n'y existe peut-être pas ; `method` retombe déjà dessus).
  const changeCountry = (c: CountryCode) => {
    setCountry(c)
    setMethodId(methodsFor(c, allowCash)[0].id)
    setPhoneError(null)
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const e164 = toE164(phone, country)
    if (!e164) {
      setPhoneError(country === 'BJ'
        ? 'Numéro invalide. Exemple : 01 97 00 00 00.'
        : 'Numéro invalide pour ce pays.')
      return
    }
    setPhoneError(null)
    if (belowMin) return
    onPay({ country, method, phone: e164 })
  }

  // Frais Mobile Money à la charge du client : chiffrés si le taux est connu.
  const online = method.kind !== 'cash'
  // SasPay refuse les paiements sous 200 F : on le dit avant l'envoi.
  const belowMin = online && total < ONLINE_MIN_AMOUNT
  const fee = online ? onlineFee(total) : null
  const grandTotal = total + (fee ?? 0)
  const payLabel = method.kind === 'cash' ? `Commander · ${fmt(total)} en espèces` : `Payer ${fmt(grandTotal)}`

  return (
    <form className="lun-pay" onSubmit={submit} noValidate>
      <div className="lun-pay-head">
        <div className="lun-pay-thumb">
          {thumb ? <img src={thumb} alt="" /> : <Icon name="cart" size={20} color="var(--coral-deep)" />}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="lun-pay-title">{title}</div>
          {subtitle && <div className="lun-pay-sub">{subtitle}</div>}
        </div>
        <div className="lun-pay-amount">{fmt(total)}</div>
      </div>

      <label className="lun-pay-lbl">Pays</label>
      <CountrySelect value={country} onChange={changeCountry} />

      <label className="lun-pay-lbl">Moyen de paiement</label>
      <div className="lun-pay-methods" role="radiogroup" aria-label="Moyen de paiement">
        {methods.map((m) => {
          const on = m.id === method.id
          return (
            <button key={m.id} type="button" role="radio" aria-checked={on} className={`lun-pay-method${on ? ' on' : ''}`} onClick={() => setMethodId(m.id)}>
              <span className="lun-pay-mlogo">
                {m.logo ? <img src={m.logo} alt="" /> : <Icon name={m.kind === 'cash' ? 'truck' : 'card'} size={18} color="var(--coral-deep)" />}
              </span>
              <span style={{ minWidth: 0 }}>
                <span className="lun-pay-mname">{m.label}</span>
                <span className="lun-pay-mhint">{m.hint}</span>
              </span>
            </button>
          )
        })}
      </div>

      <label className="lun-pay-lbl" htmlFor="pay-phone">
        {method.kind === 'momo' ? `Numéro ${method.label}` : 'Numéro de téléphone'}
      </label>
      <div className={`lun-pay-phone${phoneError ? ' err' : ''}`}>
        <Icon name="phone" size={16} color="var(--muted-2)" />
        <span className="lun-pay-dial">+{dial}</span>
        <input id="pay-phone" type="tel" inputMode="tel" autoComplete="tel-national" value={phone}
          onChange={(e) => { setPhone(e.target.value); setPhoneError(null) }}
          placeholder={country === 'BJ' ? '01 97 00 00 00' : 'Votre numéro'} />
      </div>
      {phoneError
        ? <p role="alert" className="lun-pay-error">{phoneError}</p>
        : method.kind === 'momo' && <p className="lun-pay-note">Vous confirmerez le paiement sur ce téléphone.</p>}

      <div className="lun-pay-recap">
        {lines.map((l) => (
          <div key={l.label} className="lun-pay-line" style={l.green ? { color: '#1a7a43' } : undefined}>
            <span>{l.label}</span><span>{l.value}</span>
          </div>
        ))}
        {fee != null && (
          <div className="lun-pay-line">
            <span>Frais de transaction{ONLINE_FEE.rate != null && ` (${(ONLINE_FEE.rate * 100).toLocaleString('fr-FR')} %)`}</span>
            <span>{fmt(fee)}</span>
          </div>
        )}
        <div className="lun-pay-line total">
          <span>{online && fee == null ? 'Total hors frais de transaction' : 'Total à payer'}</span>
          <span>{fmt(grandTotal)}</span>
        </div>
      </div>
      {online && (
        <p className="lun-pay-fee">
          <Icon name="card" size={14} color="var(--muted)" />
          <span>
            {fee != null
              ? 'Les frais de transaction Mobile Money sont à votre charge.'
              : "Les frais de transaction Mobile Money sont à votre charge et s'ajoutent à ce montant. Le total exact s'affiche sur votre téléphone avant que vous validiez."}
          </span>
        </p>
      )}

      {belowMin && (
        <p role="alert" className="lun-pay-error" style={{ marginTop: 12 }}>
          Le paiement Mobile Money n'est possible qu'à partir de {fmt(ONLINE_MIN_AMOUNT)}.
          {methods.some((m) => m.kind === 'cash') && ' Vous pouvez choisir le paiement en espèces.'}
        </p>
      )}
      {error && <p role="alert" className="lun-pay-error" style={{ marginTop: 12 }}>{error}</p>}

      <button type="submit" className="btn btn-primary btn-lg lun-pay-btn" disabled={loading || belowMin}>
        {loading ? 'Un instant…' : <>{payLabel} <Icon name="arrowsm" size={16} color="#fff" /></>}
      </button>

      <div className="lun-pay-secure">
        <Icon name="shield" size={14} color="var(--muted-2)" />
        {method.kind === 'cash' ? 'Réglé à la livraison ou en boutique' : 'Paiement sécurisé par SasPay'}
      </div>
      {children}
    </form>
  )
}
