import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { adminApi, adminToken } from '../../lib/api'
import { Wordmark } from '../../components/Layout'
import Icon from '../../components/Icon'
import Sheet from '../../components/Sheet'

const NAV = [
  ['pos', 'Point of sale', 'till'], ['sales', 'Sales', 'receipt'], ['orders', 'Online orders', 'box'],
  ['quotes', 'Quote requests', 'receipt'], ['products', 'Products', 'tag'], ['categories', 'Categories', 'layers'], ['settings', 'Settings', 'sliders'],
]
const TABS = NAV.filter(([to]) => ['pos', 'sales', 'orders', 'products'].includes(to))

export default function AdminShell() {
  const nav = useNavigate()
  const { pathname } = useLocation()
  const [pending, setPending] = useState(0)
  const [newQuotes, setNewQuotes] = useState(0)
  const [more, setMore] = useState(false)
  const authed = !!adminToken.get()

  useEffect(() => {
    if (!authed) return
    const load = () => adminApi.get('/pos/website-orders/summary/').then((r) => setPending(r.data.pending)).catch(() => {})
    const loadQ = () => adminApi.get('/pos/quotes/summary/').then((r) => setNewQuotes(r.data.new)).catch(() => {})
    load(); loadQ()
    const t = setInterval(() => { load(); loadQ() }, 15000)
    return () => clearInterval(t)
  }, [authed])
  useEffect(() => setMore(false), [pathname])

  if (!authed) return <Navigate to="/admin/login" replace />
  const signOut = () => { adminToken.clear(); nav('/admin/login') }
  const current = NAV.find(([to]) => pathname.startsWith(`/admin/${to}`))
  const Badge = ({ to }) => ((to === 'orders' ? pending : to === 'quotes' ? newQuotes : 0) > 0 ? <span className="ml-auto min-w-[1.4rem] h-[1.4rem] px-1.5 rounded-full bg-teak text-white text-xs font-bold grid place-items-center num">{to === 'orders' ? pending : newQuotes}</span> : null)

  return (
    <div className="min-h-screen bg-paper">
      {/* desktop sidebar */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 flex-col bg-ink text-oat z-30">
        <div className="px-5 h-16 flex items-center border-b border-white/10"><Wordmark light className="text-paper" /></div>
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="POS sections">
          {NAV.map(([to, label, icon]) => (
            <NavLink key={to} to={`/admin/${to}`}
              className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-[.9375rem] font-medium transition-colors ${isActive ? 'bg-white/12 text-paper' : 'text-oat/75 hover:bg-white/6 hover:text-paper'}`}>
              <Icon name={icon} size={20} />{label}<Badge to={to} />
            </NavLink>
          ))}
        </nav>
        <div className="px-3 py-4 border-t border-white/10 space-y-1 text-[.9375rem]">
          <Link to="/" className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-oat/75 hover:bg-white/6 hover:text-paper"><Icon name="home" size={20} />View website</Link>
          <button type="button" onClick={signOut} className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-oat/75 hover:bg-white/6 hover:text-paper"><Icon name="logout" size={20} />Sign out</button>
        </div>
      </aside>

      {/* phone / tablet top bar */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-ink text-paper flex items-center justify-between px-4">
        <h1 className="display text-lg font-bold" style={{ fontStretch: '90%' }}>{current ? current[1] : 'POS'}</h1>
        {pending > 0 && pathname !== '/admin/orders' && <Link to="/admin/orders" className="badge badge-straw !py-1">{pending} new order{pending === 1 ? '' : 's'}</Link>}
      </header>

      <main className="lg:pl-64 pb-24 lg:pb-0"><Outlet /></main>

      {/* phone / tablet tab bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-paper border-t border-grain pb-safe" aria-label="POS sections">
        <ul className="grid grid-cols-5 h-14">
          {TABS.map(([to, label, icon]) => (
            <li key={to}>
              <NavLink to={`/admin/${to}`} className={({ isActive }) => `relative h-full flex flex-col items-center justify-center gap-0.5 text-[.6875rem] font-semibold ${isActive ? 'text-teak' : 'text-bark'}`}>
                <Icon name={icon} size={22} />{label === 'Point of sale' ? 'Till' : label === 'Online orders' ? 'Orders' : label}
                {to === 'orders' && pending > 0 && <span className="absolute top-1.5 left-1/2 ml-2 min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-teak text-white text-[.625rem] font-bold grid place-items-center num">{pending}</span>}
              </NavLink>
            </li>
          ))}
          <li><button type="button" onClick={() => setMore(true)} className="h-full w-full flex flex-col items-center justify-center gap-0.5 text-[.6875rem] font-semibold text-bark"><Icon name="more" size={22} />More</button></li>
        </ul>
      </nav>

      <Sheet open={more} onClose={() => setMore(false)} title="More" width="md:max-w-sm">
        <ul className="divide-y divide-grain -my-2">
          {[['/admin/quotes', newQuotes ? `Quote requests (${newQuotes} new)` : 'Quote requests', 'receipt'], ['/admin/categories', 'Categories', 'layers'], ['/admin/settings', 'Shop settings', 'sliders'], ['/', 'View website', 'home']].map(([to, label, icon]) => (
            <li key={to}><Link to={to} className="flex items-center gap-3 py-4 font-semibold"><Icon name={icon} className="text-teak" />{label}</Link></li>
          ))}
          <li><button type="button" onClick={signOut} className="w-full flex items-center gap-3 py-4 font-semibold text-left"><Icon name="logout" className="text-teak" />Sign out</button></li>
        </ul>
      </Sheet>
    </div>
  )
}
