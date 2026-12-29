import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, apiError } from '../lib/api'
import { useCart } from '../context/CartContext'
import { useQuote } from '../lib/useQuote'
import { uuid } from '../lib/uuid'
import Price from '../components/Price'
import Icon from '../components/Icon'
import Img from '../components/Img'

const DRAFT = 'furniture_checkout_draft'
const KEYSTORE = 'furniture_order_key'

const loadDraft = () => { try { return JSON.parse(sessionStorage.getItem(DRAFT)) || {} } catch { return {} } }
const orderKey = () => {
  // One key per attempt: a double tap or a retry after a timeout returns the same order.
  try {
    let k = sessionStorage.getItem(KEYSTORE)
    if (!k) { k = uuid(); sessionStorage.setItem(KEYSTORE, k) }
    return k
  } catch { return uuid() }
}
const phoneOk = (v) => /^(?:\+?254|0)?[17]\d{8}$/.test(v.replace(/[\s-]/g, ''))
const today = () => new Date().toISOString().slice(0, 10)

function Field({ k, label, type = 'text', req, hint, value, onChange, error, ...rest }) {
  return (
    <div>
      <label className="label" htmlFor={k}>{label}{req && <span className="text-teak"> *</span>}</label>
      <input id={k} className="input" type={type} value={value} onChange={onChange} aria-invalid={!!error} aria-describedby={error ? `${k}-err` : undefined} {...rest} />
      {hint && !error && <p className="hint">{hint}</p>}
      {error && <p id={`${k}-err`} className="err" role="alert">{error}</p>}
    </div>
  )
}

export default function Checkout() {
  const { items, clear } = useCart()
  const nav = useNavigate()
  const [f, setF] = useState({
    customer_name: '', customer_phone: '', customer_whatsapp: '', customer_email: '',
    delivery_method: 'delivery', delivery_location: '', delivery_address: '',
    preferred_delivery_date: '', customer_notes: '', ...loadDraft(),
  })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)
  const { quote, error: quoteError, loading } = useQuote(items, f.delivery_method)

  const update = (k, v) => {
    const next = { ...f, [k]: v }
    setF(next)
    setErrors((x) => ({ ...x, [k]: undefined }))
    try { sessionStorage.setItem(DRAFT, JSON.stringify(next)) } catch { /* ignore */ }
  }
  const set = (k) => (e) => update(k, e.target.value)

  if (items.length === 0) {
    return <div className="max-w-xl mx-auto py-28 px-4 text-center"><p className="h3">Your cart is empty</p><Link to="/shop" className="btn btn-primary mt-6">Browse furniture</Link></div>
  }

  const home = f.delivery_method === 'delivery'
  const validate = () => {
    const e = {}
    if (f.customer_name.trim().length < 2) e.customer_name = 'Enter your full name.'
    if (!phoneOk(f.customer_phone)) e.customer_phone = 'Enter a Kenyan number, like 0712 345 678.'
    if (f.customer_whatsapp && !phoneOk(f.customer_whatsapp)) e.customer_whatsapp = 'Enter a valid WhatsApp number, or leave it blank.'
    if (f.customer_email && !/^\S+@\S+\.\S+$/.test(f.customer_email)) e.customer_email = 'Enter a valid email address, or leave it blank.'
    if (home && !f.delivery_location.trim()) e.delivery_location = 'Tell us your town or area.'
    if (home && !f.delivery_address.trim()) e.delivery_address = 'Tell us where to deliver.'
    if (f.preferred_delivery_date && f.preferred_delivery_date < today()) e.preferred_delivery_date = 'Pick today or a later date.'
    return e
  }

  const submit = async (ev) => {
    ev.preventDefault()
    if (submitting.current) return
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length) {
      setFormError('Fix the fields marked in red to place your order.')
      setTimeout(() => document.querySelector('[aria-invalid="true"]')?.focus(), 30)
      return
    }
    setFormError('')
    submitting.current = true; setBusy(true)
    const key = orderKey()
    try {
      const body = {
        ...f, idempotency_key: key,
        preferred_delivery_date: f.preferred_delivery_date || null,
        items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity, variations: i.variations })),
      }
      const { data } = await api.post('/website/orders/', body)
      clear()
      try { sessionStorage.removeItem(KEYSTORE); sessionStorage.removeItem(DRAFT) } catch { /* ignore */ }
      nav(`/order/${key}`, { replace: true, state: data })
    } catch (err) {
      const d = err.response?.data
      if (err.response?.status === 400 && d && !d.detail && typeof d === 'object') {
        const fe = {}
        Object.entries(d).forEach(([k, v]) => { fe[k] = Array.isArray(v) ? v[0] : String(v) })
        setErrors(fe)
        setFormError('Fix the fields marked in red to place your order.')
      } else {
        setFormError(apiError(err))
      }
    } finally {
      submitting.current = false; setBusy(false)
    }
  }

  const disabled = busy || loading || !!quoteError
  const fieldProps = (k) => ({ k, value: f[k], onChange: set(k), error: errors[k] })

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-32 lg:pb-0">
      <Link to="/cart" className="inline-flex items-center gap-1 text-sm text-bark link"><Icon name="left" size={16} />Back to cart</Link>
      <h1 className="h1 mt-3">Checkout</h1>
      <p className="text-bark mt-2">No account and no payment needed. We confirm your order with you first.</p>

      <form id="checkout-form" onSubmit={submit} noValidate className="mt-8 grid lg:grid-cols-[1fr_24rem] gap-10 lg:gap-14 items-start">
        <div className="space-y-12">
          <fieldset className="space-y-5">
            <legend className="h3 mb-5">Your details</legend>
            <Field {...fieldProps('customer_name')} label="Full name" req autoComplete="name" />
            <div className="grid sm:grid-cols-2 gap-5">
              <Field {...fieldProps('customer_phone')} label="Phone number" req type="tel" inputMode="tel" autoComplete="tel" placeholder="0712 345 678" />
              <Field {...fieldProps('customer_whatsapp')} label="WhatsApp number" type="tel" inputMode="tel" placeholder="Same as phone" hint="Leave blank if it is the same number." />
            </div>
            <Field {...fieldProps('customer_email')} label="Email" type="email" autoComplete="email" hint="Optional." />
          </fieldset>

          <fieldset className="space-y-5">
            <legend className="h3 mb-5">Delivery</legend>
            <div className="grid sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Delivery method">
              {[['delivery', 'truck', 'Home delivery', 'We bring it to your door'], ['collection', 'store', 'Shop collection', 'Pick up from our showroom, free']].map(([v, ic, t, s]) => (
                <label key={v} className={`flex gap-3 items-start cursor-pointer rounded-xl border-[1.5px] p-4 bg-white transition-colors ${f.delivery_method === v ? 'border-ink bg-teak-soft/40' : 'border-grain hover:border-bark'}`}>
                  <input type="radio" name="delivery_method" className="sr-only" checked={f.delivery_method === v} onChange={() => update('delivery_method', v)} />
                  <Icon name={ic} className={f.delivery_method === v ? 'text-teak' : 'text-bark'} />
                  <span><span className="block font-semibold">{t}</span><span className="block text-sm text-bark">{s}</span></span>
                </label>
              ))}
            </div>
            {home && (
              <div className="grid sm:grid-cols-2 gap-5">
                <Field {...fieldProps('delivery_location')} label="Town or area" req placeholder="Nairobi, Westlands" />
                <Field {...fieldProps('delivery_address')} label="Delivery address" req placeholder="Building, street, landmark" autoComplete="street-address" />
              </div>
            )}
            <div className="grid sm:grid-cols-2 gap-5">
              <Field {...fieldProps('preferred_delivery_date')} label={home ? 'Preferred delivery date' : 'Preferred collection date'} type="date" min={today()} hint="Optional. We confirm the final date with you." />
            </div>
            <div>
              <label className="label" htmlFor="notes">Order notes</label>
              <textarea id="notes" rows={3} maxLength={1000} className="input" value={f.customer_notes} onChange={set('customer_notes')} placeholder="Floor, gate code, custom size or finish" />
            </div>
          </fieldset>
        </div>

        <aside className="panel p-6 lg:sticky lg:top-24">
          <h2 className="h3">Order summary</h2>
          <ul className="mt-5 space-y-4">
            {items.map((i) => {
              const q = quote?.items.find((x) => x.product_id === i.product_id && JSON.stringify(x.variations) === JSON.stringify(i.variations))
              return (
                <li key={i.key} className="flex gap-3 text-sm">
                  <Img src={i.image} alt="" className="w-14 h-14 rounded-lg object-cover shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold leading-snug">{i.name}</p>
                    <p className="text-bark">{i.quantity} × {Object.keys(i.variations).length > 0 ? `${Object.values(i.variations).join(', ')}` : 'standard'}</p>
                  </div>
                  <Price value={(q?.unit_price ?? i.unit_price) * i.quantity} currency={false} className="font-semibold shrink-0" />
                </li>
              )
            })}
          </ul>
          <dl className="mt-5 pt-5 border-t border-grain space-y-2.5 text-[.9375rem]">
            <div className="flex justify-between"><dt className="text-bark">Subtotal</dt><dd>{quote ? <Price value={quote.subtotal} currency={false} /> : '–'}</dd></div>
            <div className="flex justify-between"><dt className="text-bark">{home ? 'Delivery' : 'Collection'}</dt><dd>{quote ? (Number(quote.delivery_fee) === 0 ? 'Free' : <Price value={quote.delivery_fee} currency={false} />) : '–'}</dd></div>
            <div className="flex justify-between items-baseline pt-3 border-t border-grain"><dt className="font-semibold">Total in KES</dt><dd>{quote ? <Price value={quote.total} currency={false} className="text-2xl font-bold" /> : '–'}</dd></div>
          </dl>
          <p className="hint">Payment status: pending. You pay when we confirm.</p>
          {quoteError && <p className="notice notice-error mt-4" role="alert">{quoteError} <Link to="/cart" className="link">Edit cart</Link></p>}
          {formError && <p className="notice notice-error mt-4" role="alert">{formError}</p>}
          <button type="submit" className="btn btn-primary w-full mt-5 !min-h-[52px] text-base hidden lg:inline-flex" disabled={disabled}>{busy ? 'Placing your order' : 'Place order'}</button>
        </aside>
      </form>

      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-paper/95 backdrop-blur border-t border-grain px-4 py-3 pb-safe">
        {formError && <p className="text-sm text-brick mb-2 max-w-xl mx-auto" role="alert">{formError}</p>}
        <div className="max-w-xl mx-auto flex items-center gap-4">
          <div><p className="text-xs text-bark">Total</p>{quote ? <Price value={quote.total} className="font-bold text-lg leading-tight" /> : <span>–</span>}</div>
          <button type="submit" form="checkout-form" className="btn btn-primary flex-1" disabled={disabled}>{busy ? 'Placing your order' : 'Place order'}</button>
        </div>
      </div>
    </div>
  )
}
