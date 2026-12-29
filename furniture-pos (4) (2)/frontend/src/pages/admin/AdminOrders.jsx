import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { adminApi, adminToken, apiError } from '../../lib/api'
import { Empty, ORDER_BADGE, Page, PageHeader } from '../../components/AdminUI'
import Icon from '../../components/Icon'
import Price from '../../components/Price'
import Sheet from '../../components/Sheet'

const TABS = [
  ['', 'All'], ['pending', 'Pending'], ['confirmed', 'Confirmed'], ['processing', 'Processing'],
  ['ready_for_delivery', 'Ready'], ['completed', 'Completed'], ['cancelled', 'Cancelled'],
]
const LABEL = {
  confirmed: 'Confirm order', processing: 'Mark as processing', ready_for_delivery: 'Mark ready for delivery',
  completed: 'Mark as completed', cancelled: 'Reject or cancel',
}
const when = (d) => new Date(d).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })

/** The status-update message for the customer. Opening WhatsApp does not send it: staff press send there. */
function CustomerUpdate({ update, fresh }) {
  const [text, setText] = useState(update.message)
  useEffect(() => setText(update.message), [update.message])
  const url = `https://wa.me/${update.number}?text=${encodeURIComponent(text)}`
  return (
    <section className={`rounded-xl p-4 ${fresh ? 'bg-teak-soft ring-1 ring-teak' : 'bg-oat'}`}>
      <h3 className="font-semibold">{fresh ? 'Status updated. Now tell the customer.' : 'Message for the customer'}</h3>
      <label className="sr-only" htmlFor="cu-text">Message to the customer</label>
      <textarea id="cu-text" className="input mt-3" rows={6} value={text} onChange={(e) => setText(e.target.value)} />
      <a href={url} target="_blank" rel="noreferrer" className="btn btn-wa w-full mt-3"><Icon name="whatsapp" size={20} />Send update on WhatsApp</a>
      <p className="hint">This opens WhatsApp with the message ready. The customer gets it only when you press send there, and the system cannot tell whether you did.</p>
    </section>
  )
}

function Detail({ id, onClose, onChanged }) {
  const [o, setO] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [fresh, setFresh] = useState(false)

  useEffect(() => {
    setO(null); setErr(''); setConfirmCancel(false); setFresh(false)
    adminApi.get(`/pos/website-orders/${id}/`).then((r) => setO(r.data)).catch((e) => setErr(apiError(e)))
  }, [id])

  const move = async (status) => {
    setBusy(true); setErr('')
    try {
      const r = await adminApi.patch(`/pos/website-orders/${id}/status/`, { order_status: status })
      setO(r.data); setConfirmCancel(false); setFresh(true); onChanged()
    } catch (e) { setErr(apiError(e)) } finally { setBusy(false) }
  }
  const next = o?.allowed_next_statuses || []

  return (
    <Sheet open onClose={onClose} title={o ? `Order #${o.order_id}` : 'Order'} width="md:max-w-xl"
      footer={next.length > 0 && (
        confirmCancel ? (
          <div className="space-y-3">
            <p className="notice notice-error">Cancel this order? Any stock reserved for it goes back on the shelf.</p>
            <div className="flex gap-2"><button className="btn btn-outline flex-1" onClick={() => setConfirmCancel(false)}>Keep order</button>
              <button className="btn btn-danger flex-1" disabled={busy} onClick={() => move('cancelled')}>Cancel order</button></div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {next.filter((s) => s !== 'cancelled').map((s) => <button key={s} disabled={busy} onClick={() => move(s)} className="btn btn-primary flex-1 min-w-[10rem]">{LABEL[s]}</button>)}
            {next.includes('cancelled') && <button disabled={busy} onClick={() => setConfirmCancel(true)} className="btn btn-danger-outline">{LABEL.cancelled}</button>}
          </div>
        )
      )}>
      {err && <p className="notice notice-error mb-4" role="alert">{err}</p>}
      {!o && !err && <p className="text-bark">Loading order</p>}
      {o && (
        <div className="space-y-7 text-[.9375rem]">
          <div className="flex flex-wrap items-center gap-3">
            <span className={`badge ${ORDER_BADGE[o.order_status]}`}>{o.status_label}</span>
            <span className="text-bark">{when(o.created_at)}</span>
          </div>

          {o.customer_update && <CustomerUpdate update={o.customer_update} fresh={fresh} />}

          <section>
            <h3 className="h3 mb-3" style={{ fontStretch: '100%' }}>Customer</h3>
            <p className="font-semibold">{o.customer_name}</p>
            <p><a className="link" href={`tel:${o.customer_phone}`}>{o.customer_phone}</a></p>
            {o.customer_email && <p className="text-bark">{o.customer_email}</p>}
            <a href={o.whatsapp_url} target="_blank" rel="noreferrer" className="btn btn-wa btn-sm mt-3"><Icon name="whatsapp" size={18} />Open WhatsApp chat</a>
          </section>

          <section>
            <h3 className="h3 mb-3" style={{ fontStretch: '100%' }}>{o.delivery_method === 'delivery' ? 'Home delivery' : 'Shop collection'}</h3>
            {o.delivery_method === 'delivery' && <p>{o.delivery_location}<br />{o.delivery_address}</p>}
            {o.preferred_delivery_date && <p className="text-bark mt-1">Preferred date: {o.preferred_delivery_date}</p>}
            {o.customer_notes && <p className="mt-3 rounded-lg bg-oat p-3">{o.customer_notes}</p>}
          </section>

          <section>
            <h3 className="h3 mb-3" style={{ fontStretch: '100%' }}>Items</h3>
            <ul className="divide-y divide-grain border-y border-grain">
              {o.items.map((i, n) => (
                <li key={n} className="py-3 flex justify-between gap-4">
                  <span><span className="font-semibold">{i.quantity} × {i.product_name_snapshot}</span>
                    {Object.keys(i.selected_variations || {}).length > 0 && <span className="block text-sm text-bark">{Object.entries(i.selected_variations).map(([k, v]) => `${k}: ${v}`).join(', ')}</span>}
                    <span className="block text-sm text-bark">at <Price value={i.product_price_snapshot} currency={false} /> each</span></span>
                  <Price value={i.subtotal} currency={false} className="font-semibold shrink-0" />
                </li>
              ))}
            </ul>
            <dl className="mt-4 space-y-1.5">
              <div className="flex justify-between"><dt className="text-bark">Subtotal</dt><dd><Price value={o.subtotal} currency={false} /></dd></div>
              <div className="flex justify-between"><dt className="text-bark">Delivery</dt><dd><Price value={o.delivery_fee} currency={false} /></dd></div>
              <div className="flex justify-between items-baseline"><dt className="font-semibold">Total in KES</dt><dd><Price value={o.total_amount} currency={false} className="text-xl font-bold" /></dd></div>
              <div className="flex justify-between text-bark"><dt>Payment</dt><dd className="capitalize">{o.payment_status}</dd></div>
              <div className="flex justify-between text-bark"><dt>Stock</dt><dd>{o.stock_deducted ? 'Deducted' : 'Not deducted yet'}</dd></div>
            </dl>
          </section>

          <section>
            <h3 className="h3 mb-3" style={{ fontStretch: '100%' }}>WhatsApp notification log</h3>
            {o.notifications.map((n, i) => (
              <p key={i} className="text-sm text-bark">{when(n.created_at)}. <strong className="text-ink">{n.status.replaceAll('_', ' ')}</strong>. {n.detail}</p>
            ))}
          </section>
        </div>
      )}
    </Sheet>
  )
}

export default function AdminOrders() {
  const nav = useNavigate()
  const [tab, setTab] = useState('')
  const [search, setSearch] = useState('')
  const [rows, setRows] = useState([])
  const [summary, setSummary] = useState(null)
  const [open, setOpen] = useState(null)
  const [err, setErr] = useState('')
  const [loaded, setLoaded] = useState(false)
  const lastPending = useRef(null)
  const [flash, setFlash] = useState(false)

  const guard = useCallback((e) => {
    if (e.response?.status === 401 || e.response?.status === 403) { adminToken.clear(); nav('/admin/login') } else setErr(apiError(e))
  }, [nav])

  const loadRows = useCallback(() => {
    adminApi.get('/pos/website-orders/', { params: { status: tab || undefined, search: search || undefined } })
      .then((r) => { setRows(r.data.results); setErr(''); setLoaded(true) }).catch(guard)
  }, [tab, search, guard])

  const loadSummary = useCallback(() => {
    adminApi.get('/pos/website-orders/summary/').then((r) => {
      setSummary(r.data)
      const id = r.data.latest_pending_id
      if (lastPending.current !== null && id && id > lastPending.current) { setFlash(true); loadRows() }
      if (id) lastPending.current = Math.max(lastPending.current || 0, id)
      else if (lastPending.current === null) lastPending.current = 0
    }).catch(guard)
  }, [guard, loadRows])

  useEffect(() => { if (!adminToken.get()) nav('/admin/login') }, [nav])
  useEffect(() => { const t = setTimeout(loadRows, search ? 250 : 0); return () => clearTimeout(t) }, [loadRows, search])
  useEffect(() => {
    loadSummary()
    const t = setInterval(loadSummary, 15000)
    return () => clearInterval(t)
  }, [loadSummary])
  useEffect(() => { document.title = summary?.pending ? `(${summary.pending}) Online orders` : 'Online orders' }, [summary])

  return (
    <Page>
      <PageHeader title="Online orders" sub={summary?.pending ? `${summary.pending} waiting for your confirmation` : 'Orders placed on the website'} />

      {flash && (
        <div className="notice notice-info mb-4 flex items-center justify-between gap-3" role="status">
          <span className="flex items-center gap-2"><Icon name="bell" size={18} />A new order has arrived.</span>
          <button className="link font-medium" onClick={() => setFlash(false)}>Dismiss</button>
        </div>
      )}

      <div className="-mx-4 sm:mx-0 px-4 sm:px-0 flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {TABS.map(([v, l]) => (
          <button key={v} type="button" className="chip" aria-pressed={tab === v} onClick={() => setTab(v)}>
            {l}{summary && <span className="num opacity-70">{v === '' ? summary.total : summary.counts[v] ?? 0}</span>}
          </button>
        ))}
      </div>
      <div className="relative mt-4 sm:max-w-sm">
        <input className="input !pl-11" type="search" placeholder="Search order number, name or phone" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search orders" />
        <Icon name="search" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-bark pointer-events-none" />
      </div>
      {err && <p className="notice notice-error mt-4" role="alert">{err}</p>}

      <div className="mt-6">
        {/* phones: cards */}
        <ul className="md:hidden space-y-3">
          {rows.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => setOpen(r.id)} className="panel w-full text-left p-4 active:bg-oat">
                <div className="flex items-start justify-between gap-3">
                  <div><p className="font-semibold">#{r.order_id}</p><p className="text-[.9375rem]">{r.customer_name}</p></div>
                  <span className={`badge ${ORDER_BADGE[r.order_status]}`}>{r.status_label}</span>
                </div>
                <div className="mt-3 flex items-end justify-between text-sm text-bark">
                  <span>{r.item_count} item{r.item_count === 1 ? '' : 's'}, {when(r.created_at)}</span>
                  <Price value={r.total_amount} className="text-base font-bold text-ink" />
                </div>
              </button>
            </li>
          ))}
        </ul>
        {/* tablets and up: table */}
        <div className="hidden md:block panel overflow-hidden">
          <table className="tbl">
            <thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Total</th><th>Status</th><th>Placed</th><th><span className="sr-only">WhatsApp</span></th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="row-link" onClick={() => setOpen(r.id)}>
                  <td className="font-semibold whitespace-nowrap">#{r.order_id}</td>
                  <td>{r.customer_name}<span className="block text-xs text-bark">{r.customer_phone}</span></td>
                  <td className="num">{r.item_count}</td>
                  <td className="whitespace-nowrap"><Price value={r.total_amount} /></td>
                  <td><span className={`badge ${ORDER_BADGE[r.order_status]}`}>{r.status_label}</span></td>
                  <td className="whitespace-nowrap text-bark">{when(r.created_at)}</td>
                  <td><a href={r.whatsapp_url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="grid place-items-center w-9 h-9 rounded-full hover:bg-moss-soft text-moss" aria-label={`WhatsApp ${r.customer_name}`}><Icon name="whatsapp" size={20} /></a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {loaded && rows.length === 0 && <Empty>No orders here yet. New website orders will appear on this screen.</Empty>}
      </div>
      {open && <Detail id={open} onClose={() => setOpen(null)} onChanged={() => { loadRows(); loadSummary() }} />}
    </Page>
  )
}
