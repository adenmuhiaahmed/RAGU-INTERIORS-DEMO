import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, apiError } from '../lib/api'
import { useCart } from '../context/CartContext'
import { useSite } from '../context/SiteContext'
import QtyStepper from '../components/QtyStepper'
import ProductCard from '../components/ProductCard'
import Price, { Dims } from '../components/Price'
import QuoteSheet from '../components/QuoteSheet'
import Img from '../components/Img'
import Icon from '../components/Icon'

const isDark = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 140 }
const KIND = { colour: 'Colour', size: 'Size', material: 'Material' }
const STATUS = { 'In stock': 'dot-moss', 'Low stock': 'dot-straw', 'Out of stock': 'dot-brick', 'Made to order': 'dot-teak' }

function Gallery({ images, name }) {
  const [i, setI] = useState(0)
  const strip = useRef(null)
  const go = (n) => {
    setI(n)
    const el = strip.current
    if (el) el.scrollTo({ left: el.clientWidth * n, behavior: 'smooth' })
  }
  const list = images.length ? images : [{ url: null, alt: name }]
  return (
    <div className="lg:sticky lg:top-24 grid lg:grid-cols-[5rem_1fr] gap-3 lg:gap-4 self-start">
      {/* desktop thumbnails */}
      <div className="hidden lg:flex flex-col gap-3 order-1 lg:order-none">
        {list.length > 1 && list.map((im, n) => (
          <button key={n} type="button" onClick={() => setI(n)} aria-label={`Show image ${n + 1}`}
            className={`rounded-lg overflow-hidden aspect-square border-2 ${n === i ? 'border-ink' : 'border-transparent opacity-70 hover:opacity-100'}`}>
            <Img src={im.url} alt="" className="w-full h-full object-cover" />
          </button>
        ))}
      </div>
      {/* desktop: one big image */}
      <div className="hidden lg:block rounded-2xl overflow-hidden bg-oat aspect-[5/4]">
        <Img src={list[i]?.url} alt={list[i]?.alt || name} className="w-full h-full object-cover" />
      </div>
      {/* phones and tablets: swipeable strip */}
      <div className="lg:hidden relative -mx-4 sm:mx-0">
        <div ref={strip} className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar sm:rounded-2xl"
          onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
          {list.map((im, n) => (
            <div key={n} className="snap-center shrink-0 w-full aspect-[5/4] bg-oat">
              <Img src={im.url} alt={im.alt || name} className="w-full h-full object-cover" />
            </div>
          ))}
        </div>
        {list.length > 1 && (
          <div className="absolute bottom-3 inset-x-0 flex justify-center gap-1.5">
            {list.map((_, n) => (
              <button key={n} type="button" onClick={() => go(n)} aria-label={`Image ${n + 1} of ${list.length}`}
                className="p-1.5"><span className={`block h-1.5 rounded-full transition-all ${n === i ? 'w-5 bg-paper' : 'w-1.5 bg-paper/60'}`} /></button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default function Product() {
  const { id } = useParams()
  const { add } = useCart()
  const site = useSite()
  const [p, setP] = useState(null)
  const [error, setError] = useState('')
  const [qty, setQty] = useState(1)
  const [sel, setSel] = useState({})
  const [missing, setMissing] = useState('')
  const [quoting, setQuoting] = useState(false)

  useEffect(() => {
    setP(null); setError(''); setQty(1); setSel({}); setMissing('')
    api.get(`/website/products/${id}/`).then((r) => setP(r.data))
      .catch((e) => setError(e.response?.status === 404 ? 'This piece is no longer available.' : apiError(e)))
  }, [id])

  const price = useMemo(() => {
    if (!p) return 0
    return Object.entries(sel).reduce((sum, [k, v]) => sum + Number(p.options[k]?.find((x) => x.value === v)?.price_delta || 0), Number(p.price))
  }, [p, sel])

  if (error) return <div className="max-w-xl mx-auto py-28 px-4 text-center"><p className="h3">{error}</p><Link to="/shop" className="btn btn-primary mt-6">Back to the shop</Link></div>
  if (!p) return <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid lg:grid-cols-2 gap-10"><div className="aspect-[5/4] rounded-2xl bg-oat animate-pulse" /><div className="space-y-4"><div className="h-10 w-2/3 rounded bg-oat animate-pulse" /><div className="h-6 w-1/3 rounded bg-oat animate-pulse" /></div></div>

  const quote = p.requires_quote
  const kinds = quote ? [] : Object.keys(p.options)
  const max = p.available_quantity
  const out = !p.in_stock

  const addToCart = () => {
    const absent = kinds.find((k) => !sel[k])
    if (absent) { setMissing(`Choose a ${KIND[absent].toLowerCase()} first.`); document.getElementById('options')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return }
    setMissing('')
    add(p, qty, sel, price)
  }
  const wa = (site.whatsapp_number || '').replace(/\D/g, '')
  const ask = wa ? `https://wa.me/${wa}?text=${encodeURIComponent(`Hello, I would like a custom version of: ${p.name}`)}` : null

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-28 lg:pb-0">
      <nav className="text-sm text-bark mb-5 flex flex-wrap gap-x-2" aria-label="Breadcrumb">
        <Link to="/shop" className="link">Shop</Link><span aria-hidden="true">/</span>
        <Link to={`/shop?category=${p.category.slug}`} className="link">{p.category.name}</Link>
      </nav>

      <div className="grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-8 lg:gap-14">
        <Gallery images={p.images} name={p.name} />

        <div>
          <h1 className="h1">{p.name}</h1>
          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
            {p.price_type === 'quote'
              ? <span className="text-3xl font-bold">Price on request</span>
              : <Price value={price} from={quote} className="text-3xl font-bold" />}
            {!quote && <span className="flex items-center gap-2 text-sm"><span className={`dot ${STATUS[p.stock_status]}`} />{p.stock_status}{!out && max != null && max <= 5 && `, ${max} left`}</span>}
          </p>
          {quote && <p className="mt-2 text-[.9375rem] text-bark">{p.price_type === 'from' ? 'The final price depends on your size, materials and finish.' : 'Every piece is priced to your size, materials and finish.'}</p>}
          <p className="mt-5 text-[1.0625rem] text-bark measure">{p.description || p.short_description}</p>

          {kinds.length > 0 && (
            <div id="options" className="mt-8 space-y-6 scroll-mt-28">
              {kinds.map((k) => (
                <fieldset key={k}>
                  <legend className="label">{KIND[k] || k}{sel[k] && <span className="font-normal text-bark">: {sel[k]}</span>}</legend>
                  <div className="flex flex-wrap gap-2.5 mt-2">
                    {p.options[k].map((o) => {
                      const on = sel[k] === o.value
                      const delta = Number(o.price_delta)
                      return k === 'colour' && o.swatch ? (
                        <button key={o.id} type="button" onClick={() => { setSel({ ...sel, [k]: o.value }); setMissing('') }} aria-pressed={on} aria-label={`${o.value}${delta ? `, ${delta > 0 ? 'plus' : 'minus'} KES ${Math.abs(delta)}` : ''}`}
                          className={`grid place-items-center w-11 h-11 rounded-full border-2 ${on ? 'border-ink' : 'border-grain hover:border-bark'}`}>
                          <span className="w-8 h-8 rounded-full border border-black/10 grid place-items-center" style={{ background: o.swatch }}>{on && <Icon name="check" size={16} className={isDark(o.swatch) ? 'text-white' : 'text-ink'} />}</span>
                        </button>
                      ) : (
                        <button key={o.id} type="button" onClick={() => { setSel({ ...sel, [k]: o.value }); setMissing('') }} aria-pressed={on}
                          className={`min-h-[46px] px-4 rounded-[.625rem] border-[1.5px] text-[.9375rem] font-medium ${on ? 'border-ink bg-ink text-paper' : 'border-grain bg-white hover:border-bark'}`}>
                          {o.value}{delta !== 0 && <span className="ml-1.5 text-[.8125rem] opacity-70 num">{delta > 0 ? '+' : '−'}{Math.abs(delta).toLocaleString()}</span>}
                        </button>
                      )
                    })}
                  </div>
                </fieldset>
              ))}
              {missing && <p className="err" role="alert">{missing}</p>}
            </div>
          )}

          {quote ? (
            <div className="mt-8 hidden lg:block">
              <button type="button" className="btn btn-primary w-full !min-h-[52px] text-base" onClick={() => setQuoting(true)}>Get a quote</button>
              <p className="hint mt-2">Free, with nothing to pay now. We reply by phone or WhatsApp.</p>
            </div>
          ) : (
            <div className="mt-8 hidden lg:flex items-center gap-4">
              <QtyStepper value={qty} max={max} onChange={setQty} />
              <button type="button" className="btn btn-primary flex-1 !min-h-[52px] text-base" disabled={out} onClick={addToCart}>{out ? 'Out of stock' : 'Add to cart'}</button>
            </div>
          )}

          {quote && (
            <div className="mt-8 rounded-xl bg-teak-soft p-4 text-[.9375rem]">
              <p className="font-semibold">How a quote works</p>
              <p className="mt-1 text-[#6d3d17]">Send us the size and finish you want. We price it, agree the details with you, and only then do you pay.</p>
            </div>
          )}

          {!quote && p.is_customizable && (
            <div className="mt-8 rounded-xl bg-teak-soft p-4 text-[.9375rem]">
              <p className="font-semibold">Made to your size</p>
              <p className="mt-1 text-[#6d3d17]">Put the size, colour or finish you want in the order notes at checkout, or <button type="button" className="link" onClick={() => setQuoting(true)}>request a custom quote</button>{ask && <>, or <a className="link" href={ask} target="_blank" rel="noreferrer">ask us on WhatsApp</a></>}.</p>
            </div>
          )}

          {(p.dimensions || p.material) && (
            <div className="mt-10 border-t border-grain pt-6">
              <h2 className="h3" style={{ fontStretch: '100%' }}>Details</h2>
              {p.dimensions && <div className="mt-4"><Dims>{p.dimensions}</Dims></div>}
              <dl className="mt-4 divide-y divide-grain text-[.9375rem]">
                {p.dimensions && <div className="py-3 flex justify-between gap-6"><dt className="text-bark">Dimensions</dt><dd className="text-right num">{p.dimensions}</dd></div>}
                {p.material && <div className="py-3 flex justify-between gap-6"><dt className="text-bark">Material</dt><dd className="text-right">{p.material}</dd></div>}
                <div className="py-3 flex justify-between gap-6"><dt className="text-bark">Category</dt><dd className="text-right">{p.category.name}</dd></div>
              </dl>
            </div>
          )}

          <ul className="mt-8 space-y-3 text-[.9375rem]">
            <li className="flex gap-3"><Icon name="truck" size={20} className="text-teak mt-0.5" /><span>Home delivery across Kenya, or collect from our showroom for free.</span></li>
            <li className="flex gap-3"><Icon name="whatsapp" size={20} className="text-teak mt-0.5" /><span>Order now, pay later: we confirm stock and payment with you first.</span></li>
          </ul>
        </div>
      </div>

      {p.related.length > 0 && (
        <section className="mt-20 sm:mt-28">
          <h2 className="h2 mb-8">You may also like</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-4 sm:gap-x-6 gap-y-10">
            {p.related.map((r) => <ProductCard key={r.id} p={r} />)}
          </div>
        </section>
      )}

      {/* phones and tablets: price and add-to-cart stay in reach */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-paper/95 backdrop-blur border-t border-grain px-4 py-3 pb-safe">
        <div className="max-w-xl mx-auto flex items-center gap-3">
          {quote ? (
            <>
              <div className="shrink-0 text-lg font-bold leading-tight">{p.price_type === 'from' ? <Price value={p.price} from className="block" /> : 'Price on request'}</div>
              <button type="button" className="btn btn-primary flex-1" onClick={() => setQuoting(true)}>Get a quote</button>
            </>
          ) : (
            <>
              <div className="shrink-0"><Price value={price} className="block text-lg font-bold leading-tight" />{kinds.length > 0 && !kinds.every((k) => sel[k]) && <span className="text-xs text-bark">Choose options</span>}</div>
              <QtyStepper small value={qty} max={max} onChange={setQty} />
              <button type="button" className="btn btn-primary flex-1" disabled={out} onClick={addToCart}>{out ? 'Out of stock' : 'Add to cart'}</button>
            </>
          )}
        </div>
      </div>
      {quoting && <QuoteSheet product={{ id: p.id, name: p.name }} onClose={() => setQuoting(false)} />}
    </div>
  )
}
