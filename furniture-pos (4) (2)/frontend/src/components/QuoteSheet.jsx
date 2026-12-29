import { useRef, useState } from 'react'
import { api, apiErrors } from '../lib/api'
import { uuid } from '../lib/uuid'
import Icon from './Icon'
import Sheet from './Sheet'

/**
 * "Get a quote" form. Pass `product` for a specific piece, or leave it out for a custom request.
 * The request is saved on our server first; the WhatsApp link is optional and only opens a chat.
 */
export default function QuoteSheet({ product = null, onClose }) {
  const key = useRef(uuid())
  const [f, setF] = useState({ custom_title: '', details: '', customer_name: '', customer_phone: '', customer_email: '', approx_budget: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState(null)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    try {
      const { data } = await api.post('/website/quotes/', {
        idempotency_key: key.current,
        product_id: product?.id ?? null,
        custom_title: product ? '' : f.custom_title,
        details: f.details, customer_name: f.customer_name, customer_phone: f.customer_phone,
        customer_email: f.customer_email, approx_budget: f.approx_budget ? f.approx_budget.replace(/,/g, '') : null,
      })
      setDone(data)
    } catch (x) { setErr(apiErrors(x)) } finally { setBusy(false) }
  }

  if (done) {
    return (
      <Sheet open onClose={onClose} variant="modal" title="Quote request saved" width="md:max-w-md"
        footer={<button className="btn btn-primary w-full" onClick={onClose}>Done</button>}>
        <div className="text-center">
          <div className="w-12 h-12 mx-auto rounded-full bg-moss-soft text-moss grid place-items-center"><Icon name="check" size={24} /></div>
          <p className="mt-4 text-bark">Your reference is</p>
          <p className="display text-3xl num" style={{ fontStretch: '90%' }}>{done.quote.reference}</p>
          <p className="mt-4">We will contact you on <strong className="num">{f.customer_phone}</strong> with a price for <strong>{done.quote.product_name_snapshot}</strong>.</p>
          {done.whatsapp?.url && (
            <>
              <a href={done.whatsapp.url} target="_blank" rel="noreferrer" className="btn btn-wa w-full mt-6"><Icon name="whatsapp" size={20} />Send it on WhatsApp too</a>
              <p className="hint mt-2">This only opens a chat. Nothing reaches us on WhatsApp until you press send there.</p>
            </>
          )}
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet open onClose={onClose} variant="modal" title={product ? `Get a quote: ${product.name}` : 'Request a custom quote'} width="md:max-w-lg"
      footer={<button type="submit" form="quote-form" className="btn btn-primary w-full" disabled={busy}>{busy ? 'Sending request' : 'Send quote request'}</button>}>
      <form id="quote-form" onSubmit={submit} className="space-y-4">
        <p className="text-bark">Tell us what you need and we will come back with a price. There is nothing to pay now.</p>
        {err && <p className="notice notice-error" role="alert">{err}</p>}
        {!product && (
          <div><label className="label" htmlFor="q-title">What would you like made? *</label>
            <input id="q-title" className="input" required maxLength={200} placeholder="e.g. Corner TV unit, 6-seater dining table" value={f.custom_title} onChange={set('custom_title')} autoFocus /></div>
        )}
        <div><label className="label" htmlFor="q-details">Size, materials and finish *</label>
          <textarea id="q-details" className="input" rows={4} required minLength={10} maxLength={2000} value={f.details} onChange={set('details')}
            placeholder="Measurements of the space, wood or fabric you like, colours, when you need it" autoFocus={!!product} />
          <p className="hint">Photos or sketches can be sent on WhatsApp after you submit.</p></div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div><label className="label" htmlFor="q-name">Your name *</label><input id="q-name" className="input" required autoComplete="name" value={f.customer_name} onChange={set('customer_name')} /></div>
          <div><label className="label" htmlFor="q-phone">Phone *</label><input id="q-phone" className="input" type="tel" required autoComplete="tel" inputMode="tel" placeholder="0712345678" value={f.customer_phone} onChange={set('customer_phone')} /></div>
          <div><label className="label" htmlFor="q-email">Email (optional)</label><input id="q-email" className="input" type="email" autoComplete="email" value={f.customer_email} onChange={set('customer_email')} /></div>
          <div><label className="label" htmlFor="q-budget">Budget in KES (optional)</label><input id="q-budget" className="input" inputMode="numeric" value={f.approx_budget} onChange={(e) => setF({ ...f, approx_budget: e.target.value.replace(/[^\d,]/g, '') })} /></div>
        </div>
      </form>
    </Sheet>
  )
}
