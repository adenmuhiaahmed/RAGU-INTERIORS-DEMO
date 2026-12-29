import { Link } from 'react-router-dom'
import { useCart } from '../context/CartContext'
import { useQuote } from '../lib/useQuote'
import QtyStepper from '../components/QtyStepper'
import Price from '../components/Price'
import Img from '../components/Img'

export default function Cart() {
  const { items, setQty, remove, count } = useCart()
  const { quote, error, loading } = useQuote(items, 'delivery')

  if (items.length === 0) {
    return (
      <div className="max-w-xl mx-auto py-28 px-4 text-center">
        <h1 className="h1">Your cart is empty</h1>
        <p className="mt-3 text-bark">Find something you like and it will wait here.</p>
        <Link to="/shop" className="btn btn-primary mt-8">Browse furniture</Link>
      </div>
    )
  }

  const priceOf = (i) => quote?.items.find((q) => q.product_id === i.product_id && JSON.stringify(q.variations) === JSON.stringify(i.variations))?.unit_price ?? i.unit_price
  const blocked = !!error || loading

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-28 lg:pb-0">
      <h1 className="h1">Your cart <span className="text-bark font-normal text-[.6em] num">{count} item{count === 1 ? '' : 's'}</span></h1>

      <div className="mt-8 grid lg:grid-cols-[1fr_22rem] gap-10 lg:gap-14 items-start">
        <ul className="border-t border-grain divide-y divide-grain">
          {items.map((i) => (
            <li key={i.key} className="flex gap-4 sm:gap-6 py-6">
              <Link to={`/product/${i.product_id}`} className="shrink-0"><Img src={i.image} alt="" className="w-24 h-24 sm:w-32 sm:h-32 rounded-xl object-cover" /></Link>
              <div className="flex-1 min-w-0 flex flex-col">
                <div className="flex justify-between gap-4">
                  <div className="min-w-0">
                    <Link to={`/product/${i.product_id}`} className="font-semibold text-lg leading-snug hover:text-teak">{i.name}</Link>
                    {Object.keys(i.variations).length > 0 && <p className="text-sm text-bark mt-0.5">{Object.entries(i.variations).map(([k, v]) => `${k}: ${v}`).join(', ')}</p>}
                    <Price value={priceOf(i)} className="block text-sm text-bark mt-1" />
                  </div>
                  <Price value={priceOf(i) * i.quantity} className="font-bold text-lg shrink-0 hidden sm:block" />
                </div>
                <div className="mt-auto pt-4 flex items-center justify-between gap-3">
                  <QtyStepper value={i.quantity} max={i.max} onChange={(q) => setQty(i.key, q)} label={`quantity of ${i.name}`} />
                  <Price value={priceOf(i) * i.quantity} className="font-bold sm:hidden" />
                  <button type="button" onClick={() => remove(i.key)} className="link text-sm text-bark">Remove</button>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <aside className="panel p-6 lg:sticky lg:top-24">
          <h2 className="h3">Order summary</h2>
          {error && <p className="notice notice-error mt-4" role="alert">{error}</p>}
          <dl className="mt-5 space-y-3 text-[.9375rem]">
            <div className="flex justify-between"><dt className="text-bark">Subtotal</dt><dd>{quote ? <Price value={quote.subtotal} currency={false} /> : '–'}</dd></div>
            <div className="flex justify-between"><dt className="text-bark">Home delivery</dt><dd>{quote ? (Number(quote.delivery_fee) === 0 ? 'Free' : <Price value={quote.delivery_fee} currency={false} />) : '–'}</dd></div>
            <div className="flex justify-between items-baseline pt-4 border-t border-grain"><dt className="font-semibold">Total in KES</dt><dd>{quote ? <Price value={quote.total} currency={false} className="text-2xl font-bold" /> : '–'}</dd></div>
          </dl>
          <p className="hint mt-3">Choose shop collection at checkout to skip the delivery fee. Nothing is charged online.</p>
          <Link to="/checkout" aria-disabled={blocked} className={`btn btn-primary w-full mt-5 !min-h-[52px] text-base hidden lg:inline-flex ${blocked ? 'pointer-events-none opacity-45' : ''}`}>Go to checkout</Link>
          <Link to="/shop" className="block text-center link text-sm text-bark mt-4">Keep shopping</Link>
        </aside>
      </div>

      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-paper/95 backdrop-blur border-t border-grain px-4 py-3 pb-safe">
        <div className="max-w-xl mx-auto flex items-center gap-4">
          <div><p className="text-xs text-bark">Total with delivery</p>{quote ? <Price value={quote.total} className="font-bold text-lg leading-tight" /> : <span>–</span>}</div>
          <Link to="/checkout" aria-disabled={blocked} className={`btn btn-primary flex-1 ${blocked ? 'pointer-events-none opacity-45' : ''}`}>Go to checkout</Link>
        </div>
      </div>
    </div>
  )
}
