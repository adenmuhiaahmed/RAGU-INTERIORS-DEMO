import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { adminApi, apiErrors } from '../../lib/api'
import { Empty, Page, PageHeader } from '../../components/AdminUI'
import Icon from '../../components/Icon'
import Img from '../../components/Img'
import Price from '../../components/Price'

const priceLabel = (p) => (p.price_type === 'quote' ? <span className="badge badge-teak">Get a quote</span> : <Price value={p.price} from={p.price_type === 'from'} />)

function stock(p) {
  if (p.is_made_to_order) return ['Made to order', 'badge-teak']
  if (p.stock_quantity <= 0) return ['Out of stock', 'badge-brick']
  if (p.stock_quantity <= 3) return [`${p.stock_quantity} left`, 'badge-straw']
  return [`${p.stock_quantity} in stock`, 'badge-moss']
}

export default function AdminProducts() {
  const nav = useNavigate()
  const [rows, setRows] = useState([])
  const [count, setCount] = useState(0)
  const [cats, setCats] = useState([])
  const [f, setF] = useState({ search: '', category: '', active: '', stock: '' })
  const [page, setPage] = useState(1)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => { adminApi.get('/pos/categories/').then((r) => setCats(r.data)).catch(() => {}) }, [])

  const load = useCallback(() => {
    setLoading(true)
    adminApi.get('/pos/products/', { params: { ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), page } })
      .then((r) => { setRows(r.data.results); setCount(r.data.count); setErr('') })
      .catch((e) => setErr(apiErrors(e))).finally(() => setLoading(false))
  }, [f, page])

  useEffect(() => { const t = setTimeout(load, f.search ? 300 : 0); return () => clearTimeout(t) }, [load]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = async (p) => {
    try { await adminApi.patch(`/pos/products/${p.id}/`, { is_active: !p.is_active }); load() } catch (e) { setErr(apiErrors(e)) }
  }
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setPage(1) }
  const pages = Math.max(1, Math.ceil(count / 20))

  const Toggle = ({ p }) => (
    <button type="button" onClick={(e) => { e.stopPropagation(); toggle(p) }} role="switch" aria-checked={p.is_active} aria-label={`${p.name} shown on website`}
      className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${p.is_active ? 'bg-moss' : 'bg-grain'}`}>
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${p.is_active ? 'translate-x-5' : ''}`} />
    </button>
  )

  return (
    <Page>
      <PageHeader title="Products" sub={`${count} product${count === 1 ? '' : 's'}`}>
        <Link to="/admin/products/new" className="btn btn-primary"><Icon name="plus" size={18} />Add product</Link>
      </PageHeader>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <input className="input !pl-11" type="search" placeholder="Search name or SKU" value={f.search} onChange={set('search')} aria-label="Search products" />
          <Icon name="search" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-bark pointer-events-none" />
        </div>
        <select className="input" value={f.category} onChange={set('category')} aria-label="Category"><option value="">All categories</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select className="input" value={f.active} onChange={set('active')} aria-label="Website visibility"><option value="">Shown and hidden</option><option value="1">Shown on website</option><option value="0">Hidden</option></select>
        <select className="input" value={f.stock} onChange={set('stock')} aria-label="Stock level"><option value="">Any stock level</option><option value="low">Low (3 or fewer)</option><option value="out">Out of stock</option></select>
      </div>
      {err && <p className="notice notice-error mt-4" role="alert">{err}</p>}

      <div className="mt-6">
        <ul className="md:hidden space-y-3">
          {rows.map((p) => {
            const [label, cls] = stock(p)
            return (
              <li key={p.id} className="panel p-3 flex gap-3 items-center">
                <Link to={`/admin/products/${p.id}`} className="flex gap-3 items-center flex-1 min-w-0">
                  <Img src={p.image} alt="" className="w-16 h-16 rounded-lg object-cover shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold leading-snug truncate">{p.name}</p>
                    <p className="text-xs text-bark">{p.sku}, {p.category_name}</p>
                    <div className="mt-1.5 flex items-center gap-2"><span className="text-sm font-bold">{priceLabel(p)}</span><span className={`badge ${cls}`}>{label}</span></div>
                  </div>
                </Link>
                <Toggle p={p} />
              </li>
            )
          })}
        </ul>
        <div className="hidden md:block panel overflow-hidden">
          <table className="tbl">
            <thead><tr><th><span className="sr-only">Photo</span></th><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>On website</th></tr></thead>
            <tbody>
              {rows.map((p) => {
                const [label, cls] = stock(p)
                return (
                  <tr key={p.id} className="row-link" onClick={() => nav(`/admin/products/${p.id}`)}>
                    <td className="!py-2 w-16"><Img src={p.image} alt="" className="w-12 h-12 rounded-lg object-cover" /></td>
                    <td><span className="font-semibold">{p.name}</span><span className="block text-xs text-bark">{p.sku}</span></td>
                    <td>{p.category_name}</td>
                    <td className="whitespace-nowrap">{priceLabel(p)}</td>
                    <td><span className={`badge ${cls}`}>{label}</span></td>
                    <td><Toggle p={p} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {!loading && rows.length === 0 && <Empty>No products match. <Link className="link text-ink" to="/admin/products/new">Add a product</Link> or clear the filters.</Empty>}
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-between gap-3 mt-6">
          <button className="btn btn-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}><Icon name="left" size={18} />Previous</button>
          <span className="text-sm text-bark num">Page {page} of {pages}</span>
          <button className="btn btn-outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next<Icon name="right" size={18} /></button>
        </div>
      )}
    </Page>
  )
}
