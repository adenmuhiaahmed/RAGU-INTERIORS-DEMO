import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { adminApi, apiErrors, kes } from '../../lib/api'
import { uuid } from '../../lib/uuid'
import { lineKey } from '../../context/CartContext'
import QtyStepper from '../../components/QtyStepper'
import ReceiptView from '../../components/ReceiptView'
import Img from '../../components/Img'
import Icon from '../../components/Icon'
import Sheet from '../../components/Sheet'

const STORE = 'pos_register_v1'
const METHODS = [['cash', 'Cash'], ['mpesa', 'M-Pesa'], ['card', 'Card'], ['bank', 'Bank'], ['other', 'Other']]
const KIND_LABEL = { colour: 'Colour', size: 'Size', material: 'Material' }

const activeOptions = (p) => (p.options || []).filter((o) => o.is_active)
const groupOptions = (p) => activeOptions(p).reduce((g, o) => ((g[o.kind] = g[o.kind] || []).push(o), g), {})
const priceWith = (p, sel) =>
  Object.entries(sel || {}).reduce((sum, [k, v]) => sum + Number(activeOptions(p).find((o) => o.kind === k && o.value === v)?.price_delta || 0), Number(p.price))
const maxFor = (p) => (p.is_made_to_order ? null : Math.max(p.stock_quantity, 0))
const quoteOnly = (p) => p.price_type && p.price_type !== 'fixed'
const sellable = (p) => !quoteOnly(p) && (p.is_made_to_order || p.stock_quantity > 0)

const loadStore = () => { try { return JSON.parse(sessionStorage.getItem(STORE)) || [] } catch { return [] } }

function useDesktop() {
  const q = '(min-width: 1024px)'
  const [d, setD] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const m = window.matchMedia(q)
    const on = () => setD(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return d
}

function VariantSheet({ product, onClose, onAdd }) {
  const groups = groupOptions(product)
  const [sel, setSel] = useState({})
  const complete = Object.keys(groups).every((k) => sel[k])
  return (
    <Sheet open onClose={onClose} variant="modal" title={product.name} width="md:max-w-md"
      footer={<div className="flex gap-2"><button className="btn btn-outline flex-1" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary flex-1" disabled={!complete} onClick={() => onAdd(sel)}>Add to sale, {kes(priceWith(product, sel))}</button></div>}>
      <div className="space-y-5">
        {Object.entries(groups).map(([k, opts]) => (
          <div key={k}>
            <p className="label">{KIND_LABEL[k] || k}</p>
            <div className="flex flex-wrap gap-2">
              {opts.map((o) => (
                <button key={o.id} type="button" className="chip !min-h-[44px]" aria-pressed={sel[k] === o.value} onClick={() => setSel({ ...sel, [k]: o.value })}>
                  {o.swatch && <span className="w-4 h-4 rounded-full border border-black/15" style={{ background: o.swatch }} />}
                  {o.value}{Number(o.price_delta) !== 0 && <span className="opacity-70 text-xs">{Number(o.price_delta) > 0 ? '+' : '−'}{kes(Math.abs(o.price_delta))}</span>}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Sheet>
  )
}

export default function AdminPOS() {
  const desktop = useDesktop()
  const [cats, setCats] = useState([])
  const [cat, setCat] = useState('')
  const [q, setQ] = useState('')
  const [products, setProducts] = useState({ results: [], count: 0 })
  const [loading, setLoading] = useState(true)
  const [lines, setLines] = useState(loadStore)
  const [variant, setVariant] = useState(null)
  const [ticketOpen, setTicketOpen] = useState(false)

  const [discType, setDiscType] = useState('kes')
  const [discVal, setDiscVal] = useState('')
  const [method, setMethod] = useState('cash')
  const [tendered, setTendered] = useState('')
  const [ref, setRef] = useState('')
  const [cust, setCust] = useState({ name: '', phone: '' })
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [receipt, setReceipt] = useState(null)
  const attempt = useRef({ sig: '', key: '' })
  const searchRef = useRef(null)

  useEffect(() => { try { sessionStorage.setItem(STORE, JSON.stringify(lines)) } catch { /* ignore */ } }, [lines])
  useEffect(() => { adminApi.get('/pos/categories/').then((r) => setCats(r.data.filter((c) => c.is_active))).catch(() => {}) }, [])

  const fetchProducts = useCallback((search = q) =>
    adminApi.get('/pos/products/', { params: { active: 1, search: search || undefined, category: cat || undefined, page_size: 60 } })
      .then((r) => { setProducts(r.data); return r.data.results }), [q, cat])

  useEffect(() => {
    setLoading(true)
    const t = setTimeout(() => fetchProducts().catch((e) => setErr(apiErrors(e))).finally(() => setLoading(false)), q ? 250 : 0)
    return () => clearTimeout(t)
  }, [fetchProducts]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- cart ----
  const addLine = (p, sel = {}) => {
    const key = lineKey(p.id, sel)
    setLines((prev) => {
      const found = prev.find((l) => l.key === key)
      const max = maxFor(p)
      if (found) return prev.map((l) => (l.key === key ? { ...l, quantity: max == null ? l.quantity + 1 : Math.min(l.quantity + 1, max) } : l))
      return [...prev, { key, product: p, variations: sel, quantity: 1 }]
    })
    setVariant(null); setErr('')
  }
  const pick = (p) => {
    if (!sellable(p)) return
    if (activeOptions(p).length) setVariant(p)
    else addLine(p)
  }
  const setQty = (key, n) => setLines((prev) => prev.map((l) => {
    if (l.key !== key) return l
    const max = maxFor(l.product)
    return { ...l, quantity: Math.max(1, max == null ? n : Math.min(n, max)) }
  }))
  const removeLine = (key) => setLines((prev) => prev.filter((l) => l.key !== key))
  const inCart = (id) => lines.filter((l) => l.product.id === id).reduce((n, l) => n + l.quantity, 0)

  // Scanner / typed SKU + Enter: add the exact match straight away.
  const onSearchKey = async (e) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const term = q.trim()
    if (!term) return
    try {
      const results = await fetchProducts(term)
      const exact = results.find((p) => p.sku.toLowerCase() === term.toLowerCase()) || (results.length === 1 ? results[0] : null)
      if (exact) { pick(exact); setQ('') } else setErr(results.length ? 'Several matches: tap the product you want.' : `No product found for "${term}".`)
    } catch (x) { setErr(apiErrors(x)) }
  }

  // ---- totals (estimate for the screen; the server prices the sale) ----
  const subtotal = useMemo(() => lines.reduce((s, l) => s + priceWith(l.product, l.variations) * l.quantity, 0), [lines])
  const discount = useMemo(() => {
    const v = Number(discVal) || 0
    return Math.round((discType === 'pct' ? (subtotal * v) / 100 : v) * 100) / 100
  }, [discType, discVal, subtotal])
  const total = Math.max(subtotal - discount, 0)
  const tend = Number(tendered) || 0
  const change = method === 'cash' ? tend - total : 0
  const discountBad = discount > subtotal || (discType === 'pct' && Number(discVal) > 100)
  const cashShort = method === 'cash' && tend < total
  const canSell = lines.length > 0 && !discountBad && total > 0 && !cashShort && !busy
  const itemCount = lines.reduce((n, l) => n + l.quantity, 0)

  const quick = useMemo(() => {
    if (!total) return []
    return [...new Set([total, ...[1000, 5000, 10000].map((s) => Math.ceil(total / s) * s)])]
  }, [total])

  const complete = async () => {
    setErr(''); setBusy(true)
    const body = {
      items: lines.map((l) => ({ product_id: l.product.id, quantity: l.quantity, variations: l.variations })),
      discount: discount.toFixed(2), payment_method: method, payment_reference: method === 'mpesa' || method === 'bank' ? ref : '',
      amount_tendered: method === 'cash' ? tend.toFixed(2) : null,
      customer_name: cust.name, customer_phone: cust.phone, note,
    }
    // One key per exact payload: a double tap or a retry after a timeout cannot record the sale twice.
    const sig = JSON.stringify(body)
    if (attempt.current.sig !== sig) attempt.current = { sig, key: uuid() }
    try {
      const { data } = await adminApi.post('/pos/sales/', { ...body, idempotency_key: attempt.current.key })
      setReceipt(data); setTicketOpen(false)
      setLines([]); setDiscVal(''); setTendered(''); setRef(''); setCust({ name: '', phone: '' }); setNote(''); setMethod('cash')
      attempt.current = { sig: '', key: '' }
      fetchProducts().catch(() => {})
    } catch (x) {
      setErr(apiErrors(x))
      if (x.response?.status === 409) fetchProducts().catch(() => {}) // stock changed: refresh the tiles
    } finally { setBusy(false) }
  }

  const newSale = () => { setReceipt(null); setTimeout(() => searchRef.current?.focus(), 50) }

  // ---- ticket pieces (rendered in the side panel on desktop, in a sheet on phones) ----
  const ticketBody = (
    <div className="space-y-6">
      {lines.length === 0 && (
        <div className="text-center text-bark py-10">
          <Icon name="till" size={32} className="mx-auto text-grain" />
          <p className="mt-3 font-medium text-ink">Nothing on this sale yet</p>
          <p className="text-sm mt-1">Tap a product or scan a code to add it.</p>
        </div>
      )}
      <ul className="space-y-4">
        {lines.map((l) => (
          <li key={l.key} className="flex gap-3">
            <Img src={l.product.image} alt="" className="w-14 h-14 rounded-lg object-cover shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="flex justify-between gap-2">
                <p className="text-sm font-semibold leading-snug">{l.product.name}</p>
                <button className="text-bark hover:text-brick -mr-1 -mt-1 w-8 h-8 grid place-items-center shrink-0" onClick={() => removeLine(l.key)} aria-label={`Remove ${l.product.name}`}><Icon name="close" size={16} /></button>
              </div>
              {Object.keys(l.variations).length > 0 && <p className="text-xs text-bark">{Object.values(l.variations).join(', ')}</p>}
              <div className="flex items-center justify-between mt-1.5">
                <QtyStepper small value={l.quantity} max={maxFor(l.product)} onChange={(n) => setQty(l.key, n)} label={`${l.product.name} quantity`} />
                <span className="text-sm font-semibold num">{kes(priceWith(l.product, l.variations) * l.quantity)}</span>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {lines.length > 0 && (
        <>
          <div>
            <label className="label" htmlFor="disc">Discount</label>
            <div className="flex gap-2">
              <input id="disc" className="input" inputMode="decimal" placeholder="0" value={discVal} onChange={(e) => setDiscVal(e.target.value.replace(/[^\d.]/g, ''))} aria-invalid={discountBad} />
              <div className="flex rounded-[.625rem] overflow-hidden border-[1.5px] border-grain shrink-0 bg-white" role="group" aria-label="Discount type">
                {[['kes', 'KES'], ['pct', '%']].map(([v, t]) => (
                  <button key={v} type="button" aria-pressed={discType === v} onClick={() => setDiscType(v)} className={`px-4 text-sm font-semibold ${discType === v ? 'bg-ink text-paper' : ''}`}>{t}</button>
                ))}
              </div>
            </div>
            {discountBad && <p className="err">Discount is more than the sale value.</p>}
          </div>

          <div>
            <p className="label">Payment</p>
            <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Payment method">
              {METHODS.map(([v, t]) => (
                <button key={v} type="button" aria-pressed={method === v} onClick={() => setMethod(v)}
                  className="min-h-[44px] rounded-[.625rem] text-[.8125rem] font-semibold border-[1.5px] border-grain bg-white hover:border-bark aria-pressed:bg-ink aria-pressed:text-paper aria-pressed:border-ink">{t}</button>
              ))}
            </div>
            {method === 'cash' && (
              <div className="mt-4">
                <label className="label" htmlFor="tend">Cash received</label>
                <input id="tend" className="input" inputMode="decimal" value={tendered} onChange={(e) => setTendered(e.target.value.replace(/[^\d.]/g, ''))} placeholder={String(total)} />
                <div className="flex flex-wrap gap-2 mt-2">
                  {quick.map((a, i) => <button key={a} type="button" className="chip !min-h-[36px] !text-xs" onClick={() => setTendered(String(a))}>{i === 0 ? 'Exact' : kes(a)}</button>)}
                </div>
                <p className={`mt-2 text-sm font-medium ${cashShort && tendered ? 'text-brick' : tendered ? 'text-moss' : 'text-bark'}`} aria-live="polite">
                  {tendered ? (cashShort ? `Short by ${kes(total - tend)}` : `Change due: ${kes(change)}`) : 'Enter the cash received.'}
                </p>
              </div>
            )}
            {(method === 'mpesa' || method === 'bank') && (
              <div className="mt-4">
                <label className="label" htmlFor="ref">{method === 'mpesa' ? 'M-Pesa code (optional)' : 'Transfer reference (optional)'}</label>
                <input id="ref" className="input uppercase" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="e.g. QGH7K2XYZ1" />
                <p className="hint">Confirm the payment on your phone or bank first. This system records it; it does not collect it.</p>
              </div>
            )}
          </div>

          <details className="group">
            <summary className="cursor-pointer text-sm font-semibold flex items-center gap-1.5 select-none list-none"><Icon name="down" size={16} className="group-open:rotate-180 transition-transform" />Customer and note (optional)</summary>
            <div className="mt-3 space-y-3">
              <input className="input" placeholder="Customer name" aria-label="Customer name" value={cust.name} onChange={(e) => setCust({ ...cust, name: e.target.value })} />
              <input className="input" type="tel" placeholder="Phone, e.g. 0712345678" aria-label="Customer phone" value={cust.phone} onChange={(e) => setCust({ ...cust, phone: e.target.value })} />
              <input className="input" placeholder="Note" aria-label="Note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </details>
        </>
      )}
    </div>
  )

  const ticketFooter = lines.length > 0 && (
    <div className="space-y-3">
      {err && <p className="notice notice-error" role="alert">{err}</p>}
      <dl className="text-sm space-y-1">
        <div className="flex justify-between"><dt className="text-bark">Subtotal</dt><dd className="num">{kes(subtotal)}</dd></div>
        {discount > 0 && !discountBad && <div className="flex justify-between"><dt className="text-bark">Discount</dt><dd className="num">− {kes(discount)}</dd></div>}
        <div className="flex justify-between items-baseline pt-1"><dt className="font-semibold">Total</dt><dd className="display text-[1.75rem] num" style={{ fontStretch: '90%' }}>{kes(total)}</dd></div>
      </dl>
      <button className="btn btn-teak w-full !min-h-[56px] text-base" disabled={!canSell} onClick={complete}>
        {busy ? 'Recording sale' : 'Complete sale'}
      </button>
    </div>
  )

  return (
    <div className="mx-auto max-w-[96rem] px-4 sm:px-6 lg:px-8 py-5 lg:py-8 pb-20 lg:pb-8 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_25rem] xl:grid-cols-[minmax(0,1fr)_27rem] gap-6 lg:gap-8 items-start">
      {/* ---------- products ---------- */}
      <section className="min-w-0">
        <div className="relative">
          <input ref={searchRef} className="input !pl-11 !min-h-[52px]" type="search" placeholder="Scan or type a SKU, or search by name" value={q}
            onChange={(e) => setQ(e.target.value)} onKeyDown={onSearchKey} aria-label="Search products" autoFocus />
          <Icon name="search" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-bark pointer-events-none" />
        </div>
        <p className="hint hidden sm:block">Press Enter after a SKU to add that product straight away.</p>
        <div className="-mx-4 sm:mx-0 px-4 sm:px-0 flex gap-2 overflow-x-auto no-scrollbar py-3" role="group" aria-label="Categories">
          {[{ id: '', name: 'All' }, ...cats].map((c) => (
            <button key={c.id} className="chip shrink-0" onClick={() => setCat(String(c.id))} aria-pressed={cat === String(c.id)}>{c.name}</button>
          ))}
        </div>
        {err && !lines.length && <p className="notice notice-error mb-3" role="alert">{err}</p>}
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
          {loading && !products.results.length
            ? Array.from({ length: 8 }).map((_, i) => <div key={i} className="aspect-[4/5] rounded-xl bg-oat animate-pulse" />)
            : products.results.map((p) => {
              const ok = sellable(p)
              const n = inCart(p.id)
              const low = !p.is_made_to_order && ok && p.stock_quantity <= 3
              return (
                <button key={p.id} onClick={() => pick(p)} disabled={!ok} aria-label={`Add ${p.name}`}
                  className={`relative text-left rounded-xl bg-white border overflow-hidden transition active:scale-[.98] disabled:opacity-50 disabled:cursor-not-allowed ${n ? 'border-teak ring-1 ring-teak' : 'border-grain hover:border-bark'}`}>
                  <Img src={p.image} alt="" className="w-full aspect-[4/3] object-cover" />
                  {n > 0 && <span className="absolute top-2 right-2 min-w-7 h-7 px-2 rounded-full bg-teak text-white text-sm font-semibold grid place-items-center num">{n}</span>}
                  <div className="p-3">
                    <p className="text-sm font-semibold leading-snug line-clamp-2 min-h-[2.5em]">{p.name}</p>
                    <p className="text-xs text-bark mt-0.5">{p.sku}</p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                      <span className="text-sm font-bold num whitespace-nowrap">{kes(p.price)}</span>
                      <span className="flex items-center gap-1.5 text-xs text-bark whitespace-nowrap">
                        <span className={`dot ${!ok ? 'dot-brick' : p.is_made_to_order ? 'dot-teak' : low ? 'dot-straw' : 'dot-moss'}`} />
                        {quoteOnly(p) ? 'Quote only' : p.is_made_to_order ? 'To order' : ok ? p.stock_quantity : 'Out'}
                      </span>
                    </div>
                    {activeOptions(p).length > 0 && <p className="text-xs text-teak mt-1">Has options</p>}
                  </div>
                </button>
              )
            })}
        </div>
        {!loading && products.results.length === 0 && <p className="text-center text-bark py-12">No products match.</p>}
        {products.count > products.results.length && <p className="hint mt-3">Showing {products.results.length} of {products.count}. Search to narrow down.</p>}
      </section>

      {/* ---------- ticket, desktop ---------- */}
      {desktop && (
        <aside aria-label="Current sale" className="panel sticky top-6 flex flex-col max-h-[calc(100dvh-3rem)] overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-grain">
            <h2 className="h3">Current sale{itemCount > 0 && <span className="text-bark font-normal text-base"> ({itemCount})</span>}</h2>
            {lines.length > 0 && <button className="link text-sm" onClick={() => { setLines([]); setErr('') }}>Clear</button>}
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-5">{ticketBody}</div>
          {ticketFooter && <div className="border-t border-grain px-5 py-4 bg-paper">{ticketFooter}</div>}
        </aside>
      )}

      {/* ---------- ticket, phones and tablets ---------- */}
      {!desktop && lines.length > 0 && (
        <button type="button" onClick={() => setTicketOpen(true)}
          className="fixed z-30 inset-x-3 bottom-[calc(3.5rem+env(safe-area-inset-bottom)+.5rem)] rounded-2xl bg-ink text-paper px-5 py-3.5 flex justify-between items-center shadow-xl">
          <span className="flex items-center gap-3"><span className="grid place-items-center w-8 h-8 rounded-full bg-teak text-sm font-semibold num">{itemCount}</span>View sale</span>
          <span className="font-bold num">{kes(total)}</span>
        </button>
      )}
      {!desktop && (
        <Sheet open={ticketOpen} onClose={() => setTicketOpen(false)} title="Current sale" width="md:max-w-md" footer={ticketFooter || undefined}>
          {ticketBody}
          {lines.length > 0 && <button className="link text-sm mt-6" onClick={() => { setLines([]); setErr(''); setTicketOpen(false) }}>Clear sale</button>}
        </Sheet>
      )}

      {variant && <VariantSheet product={variant} onClose={() => setVariant(null)} onAdd={(sel) => addLine(variant, sel)} />}

      <Sheet open={!!receipt} onClose={newSale} variant="modal" title="Sale complete" width="md:max-w-sm"
        footer={<button className="btn btn-primary w-full" onClick={newSale}>Start new sale</button>}>
        {receipt && (
          <>
            <div className="text-center mb-4">
              <div className="w-12 h-12 mx-auto rounded-full bg-moss-soft text-moss grid place-items-center"><Icon name="check" size={24} /></div>
              {receipt.payment_method === 'cash' && Number(receipt.change_due) > 0 && (
                <p className="mt-3 text-lg">Give change: <strong className="num">{kes(receipt.change_due)}</strong></p>
              )}
            </div>
            <ReceiptView sale={receipt} />
          </>
        )}
      </Sheet>
    </div>
  )
}
