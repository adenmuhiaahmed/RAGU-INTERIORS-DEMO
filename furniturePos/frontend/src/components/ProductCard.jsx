import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCart } from '../context/CartContext'
import Img from './Img'
import { ProductPrice } from './Price'
import QuoteSheet from './QuoteSheet'

const STATUS = {
  'In stock': 'dot-moss', 'Low stock': 'dot-straw', 'Out of stock': 'dot-brick', 'Made to order': 'dot-teak',
}

export default function ProductCard({ p }) {
  const { add } = useCart()
  const [quoting, setQuoting] = useState(false)
  const out = !p.in_stock
  return (
    <article className="group flex flex-col min-w-0">
      <Link to={`/product/${p.id}`} aria-label={`View ${p.name}`}
        className="relative block overflow-hidden rounded-xl bg-oat aspect-[5/4]">
        <Img src={p.image} alt="" className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03] ${out ? 'opacity-60' : ''}`} />
        <span className="absolute left-0 bottom-3"><span className="tag"><ProductPrice p={p} /></span></span>
        {p.is_new && <span className="absolute top-2.5 left-2.5 badge badge-ink">New</span>}
      </Link>

      <div className="pt-3 flex-1 flex flex-col">
        <p className="text-[.8125rem] text-bark leading-tight">{p.category.name}</p>
        <h3 className="mt-1 text-[1.0625rem] font-semibold leading-snug" style={{ fontStretch: '100%', letterSpacing: '-0.01em' }}>
          <Link to={`/product/${p.id}`} className="hover:text-teak">{p.name}</Link>
        </h3>
        <p className="hidden sm:block mt-1 text-sm text-bark line-clamp-2">{p.short_description}</p>
        <p className="mt-2 flex items-center gap-2 text-[.8125rem]"><span className={`dot ${STATUS[p.stock_status]}`} />{p.stock_status}</p>

        <div className="mt-auto pt-3 grid gap-2 lg:grid-cols-2">
          {p.requires_quote ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setQuoting(true)}>Get a quote</button>
          ) : p.has_options ? (
            <Link to={`/product/${p.id}`} aria-disabled={out} className={`btn btn-primary btn-sm ${out ? 'pointer-events-none opacity-45' : ''}`}>Choose options</Link>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" disabled={out}
              onClick={() => add({ ...p, available_quantity: null }, 1, {}, p.price)}>
              {out ? 'Unavailable' : 'Add to cart'}
            </button>
          )}
          <Link to={`/product/${p.id}`} className="btn btn-outline btn-sm">View details</Link>
        </div>
      </div>
      {quoting && <QuoteSheet product={{ id: p.id, name: p.name }} onClose={() => setQuoting(false)} />}
    </article>
  )
}
