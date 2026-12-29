import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { api, apiError } from '../lib/api'
import Price from '../components/Price'
import Icon from '../components/Icon'

export default function OrderConfirmation() {
  const { key } = useParams()
  const { state } = useLocation()
  const [data, setData] = useState(state || null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (data) return
    api.get(`/website/orders/${key}/`).then((r) => setData(r.data))
      .catch((e) => setError(e.response?.status === 404 ? 'We could not find that order.' : apiError(e)))
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <div className="max-w-xl mx-auto py-28 px-4 text-center"><p className="h3">{error}</p><Link to="/" className="btn btn-primary mt-6">Back to home</Link></div>
  if (!data) return <div className="max-w-xl mx-auto py-28 text-center text-bark">Loading your order</div>

  const { order, whatsapp } = data
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
      <div className="flex items-center gap-4">
        <span className="grid place-items-center w-12 h-12 rounded-full bg-moss-soft text-moss shrink-0"><Icon name="check" size={26} strokeWidth={2.2} /></span>
        <div>
          <h1 className="h1">Order saved</h1>
          <p className="text-bark">Order <strong className="text-ink num">#{order.order_id}</strong>. Status: {order.status_label.toLowerCase()}. Payment: pending.</p>
        </div>
      </div>

      <section className="mt-10 rounded-2xl bg-ink text-paper p-6 sm:p-8" aria-labelledby="wa-step">
        <h2 id="wa-step" className="h2">One last step: send it on WhatsApp.</h2>
        <p className="mt-3 text-oat/85 measure">Your order is saved, but our team only sees it once you send the message. Tap the button, then press send in WhatsApp.</p>
        <a href={whatsapp.url} target="_blank" rel="noreferrer" className="btn btn-wa mt-6 w-full sm:w-auto !min-h-[54px] text-base !px-8"><Icon name="whatsapp" size={22} />Send order on WhatsApp</a>
      </section>

      <section className="mt-12" aria-labelledby="next">
        <h2 id="next" className="h3">What happens next</h2>
        <ol className="mt-5 space-y-5">
          {[['We check stock', 'Our team looks at your order as soon as it arrives.'], ['We confirm with you', 'We call or message you on WhatsApp to agree the delivery date and payment.'], ['We deliver or you collect', 'Your furniture arrives, or is ready for you at the showroom.']].map(([t, d], n) => (
            <li key={t} className="flex gap-4">
              <span className="grid place-items-center w-8 h-8 rounded-full bg-oat font-bold text-sm num shrink-0">{n + 1}</span>
              <div><p className="font-semibold">{t}</p><p className="text-bark text-[.9375rem]">{d}</p></div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-12 panel p-6" aria-labelledby="det">
        <h2 id="det" className="h3">Your order</h2>
        <ul className="mt-4 divide-y divide-grain">
          {order.items.map((i, n) => (
            <li key={n} className="py-3.5 flex justify-between gap-4">
              <span><span className="font-semibold">{i.product_name_snapshot}</span>
                <span className="block text-sm text-bark">{i.quantity} × {Object.keys(i.selected_variations || {}).length > 0 ? Object.values(i.selected_variations).join(', ') : 'standard'}</span></span>
              <Price value={i.subtotal} currency={false} className="font-semibold shrink-0" />
            </li>
          ))}
        </ul>
        <dl className="mt-3 pt-4 border-t border-grain space-y-2 text-[.9375rem]">
          <div className="flex justify-between"><dt className="text-bark">Subtotal</dt><dd><Price value={order.subtotal} currency={false} /></dd></div>
          <div className="flex justify-between"><dt className="text-bark">Delivery</dt><dd>{Number(order.delivery_fee) === 0 ? 'Free' : <Price value={order.delivery_fee} currency={false} />}</dd></div>
          <div className="flex justify-between items-baseline"><dt className="font-semibold">Total in KES</dt><dd><Price value={order.total_amount} currency={false} className="text-2xl font-bold" /></dd></div>
        </dl>
      </section>
      <div className="mt-8"><Link to="/shop" className="btn btn-outline">Keep shopping</Link></div>
    </div>
  )
}
