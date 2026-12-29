import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useSite } from '../context/SiteContext'
import ProductCard from '../components/ProductCard'
import { Dims, ProductPrice } from '../components/Price'
import Parallax from '../components/Parallax'
import QuoteSheet from '../components/QuoteSheet'
import Icon from '../components/Icon'

// Hero photo: replace with your own shop photography (drop a file in /public and change this path).
const SHOWROOM = 'https://images.unsplash.com/photo-1618220179428-22790b461013?auto=format&fit=crop&w=2000&q=80' // replace with a photo of your showroom
const HERO = 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=2000&q=80'

// Sample quotes: replace with real customer reviews before launch.
const QUOTES = [
  { name: 'Wanjiru K.', where: 'Kilimani, Nairobi', text: 'The sofa arrived on time and looks better than in the photos. The finish is clean and it is very comfortable.' },
  { name: 'Brian O.', where: 'Westlands, Nairobi', text: 'Ordering was simple and they confirmed on WhatsApp within the hour. The delivery team was careful and tidy.' },
  { name: 'Amina H.', where: 'Nyali, Mombasa', text: 'They built our wardrobe to measure. Solid work and a fair price.' },
]

const STEPS = [
  ['Choose your pieces', 'Add what you like to the cart and place your order. You pay nothing online.'],
  ['Send it on WhatsApp', 'Tap the button on the confirmation page so our team sees your order straight away.'],
  ['We confirm and deliver', 'We check stock, agree a delivery date and payment with you, then bring it to your door.'],
]

function Row({ title, params, link, linkLabel = 'View all' }) {
  const [items, setItems] = useState(null)
  useEffect(() => {
    api.get('/website/products/', { params }).then((r) => setItems(r.data.results.slice(0, 4))).catch(() => setItems([]))
  }, [JSON.stringify(params)]) // eslint-disable-line react-hooks/exhaustive-deps
  if (items && items.length === 0) return null
  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 mt-20 sm:mt-28">
      <div className="flex items-end justify-between gap-4 mb-8">
        <h2 className="h2">{title}</h2>
        <Link to={link} className="link text-[.9375rem] font-medium shrink-0 pb-1">{linkLabel}</Link>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-4 sm:gap-x-6 gap-y-10">
        {items === null
          ? Array.from({ length: 4 }).map((_, i) => <div key={i} className="aspect-[4/5] rounded-xl bg-oat animate-pulse" />)
          : items.map((p) => <ProductCard key={p.id} p={p} />)}
      </div>
    </section>
  )
}

function HangTag({ p }) {
  if (!p) return null
  return (
    <Parallax speed={-0.14} limit={0.12} className="absolute top-0 right-4 sm:right-[7%] lg:right-[10%] z-10 w-[9.5rem] sm:w-52">
    <Link to={`/product/${p.id}`} aria-label={`Featured: ${p.name}`}
      className="hang sway block text-ink group">
      <span className="relative z-10 block mx-auto w-px h-14 sm:h-24 bg-paper/85" />
      <span className="relative block -mt-3 bg-paper px-4 pt-6 pb-4 shadow-xl"
        style={{ clipPath: 'polygon(12% 0, 88% 0, 100% 10%, 100% 100%, 0 100%, 0 10%)' }}>
        <span className="absolute top-2.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-ink/85 ring-2 ring-grain" />
        <span className="block text-[.8125rem] text-bark">{p.category.name}</span>
        <span className="block mt-0.5 font-semibold leading-snug line-clamp-2 group-hover:text-teak" style={{ fontStretch: '100%' }}>{p.name}</span>
        <ProductPrice p={p} className="block mt-2 text-lg font-bold" />
        <span className="block mt-2 text-[.8125rem] link">See this piece</span>
      </span>
    </Link>
    </Parallax>
  )
}

export default function Home() {
  const [cats, setCats] = useState([])
  const [feat, setFeat] = useState(null)
  const [heroOk, setHeroOk] = useState(true)
  const [showOk, setShowOk] = useState(true)
  const [quoting, setQuoting] = useState(false)
  const site = useSite()
  const wa = (site.whatsapp_number || '').replace(/\D/g, '')

  useEffect(() => {
    api.get('/website/categories/').then((r) => setCats(r.data)).catch(() => {})
    api.get('/website/products/', { params: { featured: 1 } }).then((r) => setFeat(r.data.results[0] || null)).catch(() => {})
  }, [])

  return (
    <>
      <section className="relative isolate overflow-hidden bg-ink text-paper min-h-[34rem] h-[84svh] max-h-[62rem] flex items-end">
        {heroOk && (
          <Parallax speed={0.4} limit={0.16} className="absolute -inset-y-[17%] inset-x-0 -z-10">
            <img src={HERO} alt="" onError={() => setHeroOk(false)} fetchPriority="high" className="w-full h-full object-cover" />
          </Parallax>
        )}
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink via-ink/55 to-ink/10" />
        <HangTag p={feat} />
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 pb-10 sm:pb-16">
          <h1 className="display-xl max-w-[12ch] sm:max-w-[15ch]">Transform Your Space With Beautiful Furniture.</h1>
          <p className="mt-6 text-lg sm:text-xl text-oat/90 max-w-[34ch]">Solid, well-finished pieces for every room, delivered across Kenya.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/shop" className="btn btn-light !px-8 !min-h-[52px] text-base">Shop now</Link>
            {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="btn btn-ghost-light !min-h-[52px]"><Icon name="whatsapp" size={20} />Ask us on WhatsApp</a>}
          </div>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 mt-20 sm:mt-28" aria-labelledby="cats">
        <h2 id="cats" className="h2 mb-8">Shop by room and type</h2>
        <ul className="grid grid-cols-2 lg:grid-cols-3 gap-x-6 sm:gap-x-10">
          {cats.map((c) => (
            <li key={c.id}>
              <Link to={`/shop?category=${c.slug}`} className="group flex items-baseline justify-between gap-4 py-4 border-t border-grain">
                <span className="text-[1.0625rem] sm:text-xl font-semibold leading-snug group-hover:text-teak" style={{ fontStretch: '100%', letterSpacing: '-0.01em' }}>{c.name}</span>
                <span className="text-sm text-bark num shrink-0">{c.product_count}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <Row title="Featured pieces" params={{ featured: 1 }} link="/shop" linkLabel="Shop all" />

      <section className="max-w-7xl mx-auto px-4 sm:px-6 mt-20 sm:mt-28">
        <div className="rounded-2xl bg-ink text-paper px-6 py-10 sm:px-12 sm:py-14 grid lg:grid-cols-2 gap-10 items-center">
          <div>
            <h2 className="h1">Built to your measurements.</h2>
            <p className="mt-4 text-oat/85 measure max-w-md">Wardrobes, shelving, beds and tables made to fit your room. Tell us the size and finish you want and we will quote it.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <button type="button" className="btn btn-light" onClick={() => setQuoting(true)}>Request a quote</button>
              <Link to="/shop?category=custom-made-furniture" className="btn btn-ghost-light">See custom pieces</Link>
            </div>
          </div>
          <div className="space-y-7 text-oat/80 overflow-hidden py-2" aria-hidden="true">
            <Parallax axis="x" speed={0.22} limit={0.12}><Dims className="!text-oat/80">your width</Dims></Parallax>
            <Parallax axis="x" speed={-0.18} limit={0.12}><Dims className="ml-[12%] !text-oat/80">your height</Dims></Parallax>
            <Parallax axis="x" speed={0.3} limit={0.12}><Dims className="mr-[20%] !text-oat/80">your finish</Dims></Parallax>
          </div>
        </div>
      </section>

      <Row title="Best sellers" params={{ ordering: 'popular' }} link="/shop?ordering=popular" />
      <Row title="New arrivals" params={{ ordering: 'newest' }} link="/shop?ordering=newest" />

      <section className="max-w-7xl mx-auto px-4 sm:px-6 mt-20 sm:mt-28" aria-labelledby="how">
        <h2 id="how" className="h2">How ordering works</h2>
        <ol className="mt-10 grid md:grid-cols-3 gap-8 md:gap-10">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="border-t-2 border-ink pt-5">
              <span className="display text-5xl text-teak num" style={{ fontStretch: '76%' }}>{i + 1}</span>
              <h3 className="h3 mt-3" style={{ fontStretch: '100%' }}>{t}</h3>
              <p className="mt-2 text-bark measure">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="relative isolate overflow-hidden bg-ink text-paper mt-20 sm:mt-28 h-[26rem] sm:h-[34rem] flex items-end" aria-label="Showroom">
        {showOk && (
          <Parallax speed={0.35} limit={0.16} className="absolute -inset-y-[17%] inset-x-0 -z-10">
            <img src={SHOWROOM} alt="" loading="lazy" onError={() => setShowOk(false)} className="w-full h-full object-cover" />
          </Parallax>
        )}
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink/90 via-ink/40 to-ink/10" />
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 pb-8 sm:pb-12">
          <p className="display text-[clamp(1.75rem,5vw,3.5rem)] max-w-[18ch]" style={{ fontStretch: '85%' }}>Come and sit on it before you decide.</p>
          {site.shop_address && <p className="mt-3 text-oat/90">{site.shop_address}</p>}
        </div>
      </section>

      <section id="about" className="max-w-7xl mx-auto px-4 sm:px-6 mt-20 sm:mt-28 grid lg:grid-cols-12 gap-10 scroll-mt-24">
        <div className="lg:col-span-7">
          <h2 className="h2 max-w-[18ch]">Furniture you will still like in ten years.</h2>
          <p className="mt-5 text-lg text-bark measure">{site.shop_name} sells solid hardwood frames, quality boards and durable fabrics, finished cleanly and priced honestly. Come to the showroom to sit, touch and measure before you decide, or order online and we deliver.</p>
        </div>
        <div className="lg:col-span-5 rounded-2xl bg-oat p-6 sm:p-8 self-start">
          <h3 className="h3" style={{ fontStretch: '100%' }}>Showroom</h3>
          <dl className="mt-4 space-y-3 text-[.9375rem]">
            {site.shop_address && <div className="flex gap-3"><Icon name="pin" size={20} className="mt-0.5 text-teak" /><dd>{site.shop_address}</dd></div>}
            {site.opening_hours && <div className="flex gap-3"><Icon name="store" size={20} className="mt-0.5 text-teak" /><dd>{site.opening_hours}</dd></div>}
            {site.contact_phone && <div className="flex gap-3"><Icon name="phone" size={20} className="mt-0.5 text-teak" /><dd><a href={`tel:${site.contact_phone}`} className="link">{site.contact_phone}</a></dd></div>}
          </dl>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 mt-20 sm:mt-28" aria-labelledby="say">
        <h2 id="say" className="h2 mb-8">What customers say</h2>
        <div className="grid md:grid-cols-3 md:divide-x divide-grain border-t border-grain">
          {QUOTES.map((q) => (
            <figure key={q.name} className="py-7 md:px-8 first:md:pl-0 last:md:pr-0 border-b md:border-b-0 border-grain last:border-b-0">
              <blockquote className="text-[1.0625rem] leading-relaxed measure">“{q.text}”</blockquote>
              <figcaption className="mt-4 text-sm"><span className="font-semibold">{q.name}</span> <span className="text-bark">{q.where}</span></figcaption>
            </figure>
          ))}
        </div>
      </section>
      {quoting && <QuoteSheet onClose={() => setQuoting(false)} />}
    </>
  )
}
