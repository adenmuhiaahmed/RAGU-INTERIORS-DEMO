import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, apiError } from '../lib/api'
import ProductCard from '../components/ProductCard'
import Icon from '../components/Icon'
import Sheet from '../components/Sheet'

function FilterPanel({ sp, set, cats, clear, showCategories = true }) {
  const active = sp.get('category')
  return (
    <div className="space-y-7">
      {showCategories && (
        <fieldset>
          <legend className="label">Category</legend>
          <ul className="mt-1">
            {[{ id: 'all', slug: '', name: 'All furniture' }, ...cats].map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => set({ category: c.slug })} aria-current={(active || '') === c.slug}
                  className={`w-full flex justify-between gap-3 py-2 text-left text-[.9375rem] border-l-2 pl-3 ${(active || '') === c.slug ? 'border-teak font-semibold' : 'border-transparent text-bark hover:text-ink'}`}>
                  <span>{c.name}</span>{c.product_count != null && <span className="num text-bark">{c.product_count}</span>}
                </button>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <fieldset>
        <legend className="label">Price in KES</legend>
        <div className="flex items-center gap-2">
          <input className="input" inputMode="numeric" placeholder="Min" aria-label="Minimum price" defaultValue={sp.get('min_price') || ''}
            onBlur={(e) => set({ min_price: e.target.value.replace(/\D/g, '') })} />
          <span className="text-bark">to</span>
          <input className="input" inputMode="numeric" placeholder="Max" aria-label="Maximum price" defaultValue={sp.get('max_price') || ''}
            onBlur={(e) => set({ max_price: e.target.value.replace(/\D/g, '') })} />
        </div>
      </fieldset>
      <label className="flex items-center gap-3 text-[.9375rem] cursor-pointer">
        <input type="checkbox" className="w-5 h-5 accent-[#9c5a28]" checked={sp.get('in_stock') === '1'} onChange={(e) => set({ in_stock: e.target.checked ? '1' : '' })} />
        Show only items in stock
      </label>
      <button type="button" className="link text-sm text-bark" onClick={clear}>Clear all filters</button>
    </div>
  )
}

export default function Shop() {
  const [sp, setSp] = useSearchParams()
  const [cats, setCats] = useState([])
  const [data, setData] = useState({ results: [], count: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [q, setQ] = useState(sp.get('search') || '')
  const [sheet, setSheet] = useState(false)

  const page = Number(sp.get('page') || 1)
  const set = (patch) => {
    const next = new URLSearchParams(sp)
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)))
    if (!('page' in patch)) next.delete('page')
    setSp(next, { replace: true })
  }
  const clear = () => { setQ(''); setSp({}) }

  useEffect(() => { api.get('/website/categories/').then((r) => setCats(r.data)).catch(() => {}) }, [])
  useEffect(() => { setQ(sp.get('search') || '') }, [sp.get('search')]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const t = setTimeout(() => { if ((sp.get('search') || '') !== q.trim()) set({ search: q.trim() }) }, 350)
    return () => clearTimeout(t)
  }, [q]) // eslint-disable-line react-hooks/exhaustive-deps

  const key = sp.toString()
  useEffect(() => {
    setLoading(true); setError('')
    api.get('/website/products/', { params: Object.fromEntries(sp) })
      .then((r) => setData(r.data))
      .catch((e) => setError(apiError(e)))
      .finally(() => setLoading(false))
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const pages = Math.max(1, Math.ceil(data.count / 12))
  const activeCat = cats.find((c) => c.slug === sp.get('category'))
  const chips = [
    activeCat && ['category', activeCat.name],
    sp.get('search') && ['search', `“${sp.get('search')}”`],
    sp.get('min_price') && ['min_price', `From KES ${Number(sp.get('min_price')).toLocaleString()}`],
    sp.get('max_price') && ['max_price', `Up to KES ${Number(sp.get('max_price')).toLocaleString()}`],
    sp.get('in_stock') === '1' && ['in_stock', 'In stock'],
  ].filter(Boolean)
  const filterCount = chips.filter(([k]) => k !== 'search').length

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <h1 className="h1">{activeCat ? activeCat.name : 'All furniture'}</h1>
        <p className="text-bark pb-1" aria-live="polite">{loading ? 'Loading' : `${data.count} piece${data.count === 1 ? '' : 's'}`}</p>
      </header>

      <div className="mt-6 grid gap-3 sm:grid-cols-[1fr_auto_auto] lg:grid-cols-[1fr_14rem]">
        <div className="relative">
          <input className="input !pl-11" type="search" placeholder="Search by name, e.g. sofa or wardrobe" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
          <Icon name="search" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-bark pointer-events-none" />
        </div>
        <select className="input sm:w-52 lg:w-full" value={sp.get('ordering') || ''} onChange={(e) => set({ ordering: e.target.value })} aria-label="Sort by">
          <option value="">Featured first</option>
          <option value="popular">Most popular</option>
          <option value="price">Price, low to high</option>
          <option value="-price">Price, high to low</option>
          <option value="newest">Newest</option>
        </select>
        <button type="button" className="btn btn-outline lg:hidden" onClick={() => setSheet(true)}>
          <Icon name="filter" size={18} />Filters{filterCount > 0 && <span className="badge badge-teak">{filterCount}</span>}
        </button>
      </div>

      <div className="lg:hidden -mx-4 sm:-mx-6 px-4 sm:px-6 mt-4 flex gap-2 overflow-x-auto no-scrollbar pb-1" role="group" aria-label="Categories">
        {[{ id: 'all', slug: '', name: 'All' }, ...cats].map((c) => (
          <button key={c.id} type="button" className="chip" aria-pressed={(sp.get('category') || '') === c.slug} onClick={() => set({ category: c.slug })}>{c.name}</button>
        ))}
      </div>

      {chips.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {chips.map(([k, label]) => (
            <button key={k} type="button" className="chip !min-h-9" onClick={() => { if (k === 'search') setQ(''); set({ [k]: '' }) }} aria-label={`Remove filter ${label}`}>
              {label}<Icon name="close" size={14} />
            </button>
          ))}
          <button type="button" className="link text-sm text-bark ml-1" onClick={clear}>Clear all</button>
        </div>
      )}

      <div className="mt-8 grid lg:grid-cols-[15rem_1fr] gap-x-12">
        <aside className="hidden lg:block"><div className="sticky top-24"><FilterPanel sp={sp} set={set} cats={cats} clear={clear} /></div></aside>

        <div>
          {error && <div className="notice notice-error">{error} <button className="link ml-2" onClick={() => set({})}>Try again</button></div>}
          <div className="grid grid-cols-2 xl:grid-cols-3 gap-x-4 sm:gap-x-6 gap-y-10">
            {loading
              ? Array.from({ length: 6 }).map((_, i) => <div key={i} className="aspect-[4/5] rounded-xl bg-oat animate-pulse" />)
              : data.results.map((p) => <ProductCard key={p.id} p={p} />)}
          </div>
          {!loading && !error && data.count === 0 && (
            <div className="text-center py-20">
              <p className="h3">Nothing matches those filters</p>
              <p className="text-bark mt-2">Try a different word, or remove a filter.</p>
              <button type="button" className="btn btn-primary mt-6" onClick={clear}>Clear all filters</button>
            </div>
          )}
          {pages > 1 && (
            <nav className="flex items-center justify-between gap-3 mt-14 pt-6 border-t border-grain" aria-label="Pagination">
              <button type="button" className="btn btn-outline" disabled={page <= 1} onClick={() => { set({ page: String(page - 1) }); window.scrollTo(0, 0) }}><Icon name="left" size={18} />Previous</button>
              <span className="text-sm text-bark num">Page {page} of {pages}</span>
              <button type="button" className="btn btn-outline" disabled={page >= pages} onClick={() => { set({ page: String(page + 1) }); window.scrollTo(0, 0) }}>Next<Icon name="right" size={18} /></button>
            </nav>
          )}
        </div>
      </div>

      <Sheet open={sheet} onClose={() => setSheet(false)} title="Filters" footer={
        <div className="flex gap-3">
          <button type="button" className="btn btn-outline flex-1" onClick={() => { clear(); setSheet(false) }}>Clear all</button>
          <button type="button" className="btn btn-primary flex-1" onClick={() => setSheet(false)}>Show {data.count} piece{data.count === 1 ? '' : 's'}</button>
        </div>}>
        <FilterPanel sp={sp} set={set} cats={cats} clear={clear} />
      </Sheet>
    </div>
  )
}
