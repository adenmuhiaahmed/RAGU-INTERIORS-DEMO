import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useCart } from '../context/CartContext'
import { useSite } from '../context/SiteContext'
import CartDrawer from './CartDrawer'
import Icon from './Icon'
import Sheet from './Sheet'

const digits = (n) => (n || '').replace(/\D/g, '')

export function Wordmark({ light = false, className = '' }) {
  const site = useSite()
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span className={`grid place-items-center w-7 h-7 rounded-md ${light ? 'bg-paper text-ink' : 'bg-ink text-paper'}`}>
        <Icon name="tag" size={16} />
      </span>
      <span className="display text-[1.0625rem] sm:text-[1.25rem] font-bold whitespace-nowrap" style={{ fontStretch: '85%' }}>{site.shop_name}</span>
    </span>
  )
}

export default function Layout() {
  const { count, setOpen } = useCart()
  const site = useSite()
  const nav = useNavigate()
  const { pathname, hash } = useLocation()
  const [menu, setMenu] = useState(false)
  const [q, setQ] = useState('')
  const wa = digits(site.whatsapp_number)

  useEffect(() => {
    setMenu(false)
    if (hash) setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 60)
    else window.scrollTo(0, 0)
  }, [pathname, hash])

  const link = ({ isActive }) => `text-[.9375rem] font-medium py-1 border-b-2 ${isActive ? 'border-teak' : 'border-transparent hover:border-grain'}`
  const search = (e) => { e.preventDefault(); nav(`/shop${q.trim() ? `?search=${encodeURIComponent(q.trim())}` : ''}`); setQ('') }
  const stickyBar = /^\/(product|cart|checkout)/.test(pathname)

  return (
    <div className="min-h-screen flex flex-col">
      {site.free_delivery_threshold && (
        <p className="bg-ink text-paper text-center text-[.8125rem] py-2 px-4">
          Free delivery on orders over KES {Number(site.free_delivery_threshold).toLocaleString('en-KE')}
        </p>
      )}

      <header className="sticky top-0 z-40 bg-paper/95 backdrop-blur border-b border-grain">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center gap-4">
          <Link to="/" aria-label={`${site.shop_name} home`}><Wordmark /></Link>
          <nav className="hidden lg:flex items-center gap-7 ml-8" aria-label="Main">
            <NavLink to="/shop" className={link}>Shop</NavLink>
            <NavLink to="/shop?category=custom-made-furniture" className={link}>Custom made</NavLink>
            <Link to="/#about" className="text-[.9375rem] font-medium py-1 border-b-2 border-transparent hover:border-grain">About</Link>
            <Link to="/#contact" className="text-[.9375rem] font-medium py-1 border-b-2 border-transparent hover:border-grain">Contact</Link>
          </nav>

          <form onSubmit={search} role="search" className="hidden md:flex ml-auto relative w-full max-w-xs">
            <input className="input !min-h-[42px] !pl-10 !rounded-full" type="search" placeholder="Search furniture" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search furniture" />
            <Icon name="search" size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-bark pointer-events-none" />
          </form>

          <div className="ml-auto md:ml-0 flex items-center">
            <Link to="/shop" className="md:hidden grid place-items-center w-11 h-11 rounded-full hover:bg-oat" aria-label="Search furniture"><Icon name="search" /></Link>
            <button type="button" onClick={() => setOpen(true)} className="relative grid place-items-center w-11 h-11 rounded-full hover:bg-oat" aria-label={`Open cart, ${count} item${count === 1 ? '' : 's'}`}>
              <Icon name="cart" />
              {count > 0 && <span className="absolute top-0.5 right-0 min-w-[1.25rem] h-5 px-1 rounded-full bg-teak text-white text-[.6875rem] font-bold grid place-items-center num">{count}</span>}
            </button>
            <button type="button" onClick={() => setMenu(true)} className="lg:hidden grid place-items-center w-11 h-11 rounded-full hover:bg-oat" aria-label="Open menu"><Icon name="menu" /></button>
          </div>
        </div>
      </header>

      <Sheet open={menu} onClose={() => setMenu(false)} title="Menu" width="md:max-w-sm">
        <nav className="flex flex-col" aria-label="Mobile">
          {[['/shop', 'Shop all furniture'], ['/shop?category=custom-made-furniture', 'Custom made'], ['/#about', 'About us'], ['/#contact', 'Contact and showroom'], ['/cart', 'Your cart']].map(([to, label]) => (
            <Link key={to} to={to} className="py-4 text-lg font-semibold border-b border-grain flex items-center justify-between">{label}<Icon name="right" size={18} className="text-bark" /></Link>
          ))}
        </nav>
      </Sheet>

      <main className="flex-1"><Outlet /></main>

      <footer id="contact" className="bg-ink text-oat mt-24 scroll-mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-14 pb-10 grid gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <Wordmark light className="text-paper" />
            <p className="mt-4 text-[.9375rem] text-oat/75 measure max-w-sm">Solid, well-finished furniture for homes and offices across Kenya. Order online and we confirm every order with you before delivery.</p>
            {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="btn btn-wa mt-6"><Icon name="whatsapp" size={20} />Chat on WhatsApp</a>}
          </div>
          <div className="md:col-span-4 space-y-3 text-[.9375rem]">
            <h2 className="text-paper text-base font-semibold">Visit the showroom</h2>
            {site.shop_address && <p className="flex gap-2.5"><Icon name="pin" size={18} className="mt-1 text-teak" />{site.shop_address}</p>}
            {site.opening_hours && <p className="text-oat/75 pl-[1.625rem]">{site.opening_hours}</p>}
            {site.contact_phone && <p className="flex gap-2.5"><Icon name="phone" size={18} className="mt-1 text-teak" /><a href={`tel:${site.contact_phone}`} className="link">{site.contact_phone}</a></p>}
            {site.contact_email && <p className="pl-[1.625rem]"><a href={`mailto:${site.contact_email}`} className="link">{site.contact_email}</a></p>}
          </div>
          <div className="md:col-span-3 text-[.9375rem]">
            <h2 className="text-paper text-base font-semibold">Shop</h2>
            <ul className="mt-3 space-y-2">
              <li><Link to="/shop" className="link">All furniture</Link></li>
              <li><Link to="/shop?ordering=newest" className="link">New arrivals</Link></li>
              <li><Link to="/shop?ordering=popular" className="link">Best sellers</Link></li>
              <li><Link to="/cart" className="link">Your cart</Link></li>
            </ul>
          </div>
        </div>
        <p className="border-t border-white/10 text-center text-xs text-oat/60 py-5 px-4">© {new Date().getFullYear()} {site.shop_name}</p>
      </footer>

      {wa && (
        <a href={`https://wa.me/${wa}?text=${encodeURIComponent('Hello, I would like to ask about your furniture.')}`} target="_blank" rel="noreferrer"
          aria-label="Chat with us on WhatsApp"
          className={`fixed right-4 z-30 grid place-items-center w-14 h-14 rounded-full bg-[#128c4a] text-white shadow-lg hover:scale-105 transition-transform ${stickyBar ? 'bottom-24 lg:bottom-6' : 'bottom-5'}`}>
          <Icon name="whatsapp" size={28} />
        </a>
      )}
      <CartDrawer />
    </div>
  )
}
