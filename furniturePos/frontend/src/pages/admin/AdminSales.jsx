import { useCallback, useEffect, useState } from 'react'
import { adminApi, apiErrors, kes } from '../../lib/api'
import ReceiptView from '../../components/ReceiptView'
import Sheet from '../../components/Sheet'
import Icon from '../../components/Icon'
import { Empty, Page, PageHeader, Stat } from '../../components/AdminUI'

const today = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD in local time
const when = (d) => new Date(d).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })
const METHOD = { cash: 'Cash', mpesa: 'M-Pesa', card: 'Card', bank: 'Bank', other: 'Other' }

const typeBadge = (r) => (r.status === 'voided' ? ['Voided', 'badge-brick'] : r.source === 'online' ? ['Online', 'badge-teak'] : ['Walk-in', 'badge-oat'])

function SaleSheet({ id, onClose, onChanged }) {
  const [sale, setSale] = useState(null)
  const [err, setErr] = useState('')
  const [reason, setReason] = useState('')
  const [voiding, setVoiding] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setSale(null); setErr('')
    adminApi.get(`/pos/sales/${id}/`).then((r) => setSale(r.data)).catch((e) => setErr(apiErrors(e)))
  }, [id])

  const doVoid = async () => {
    setBusy(true); setErr('')
    try {
      const r = await adminApi.post(`/pos/sales/${id}/void/`, { reason })
      setSale(r.data); setVoiding(false); setReason(''); onChanged()
    } catch (e) { setErr(apiErrors(e)) } finally { setBusy(false) }
  }
  const canVoid = sale && sale.source === 'shop' && sale.status === 'completed'

  return (
    <Sheet open onClose={onClose} title={sale ? `Sale ${sale.reference}` : 'Sale'} width="md:max-w-md"
      footer={canVoid && (voiding ? (
        <div className="space-y-3">
          <p className="notice notice-error">Voiding cancels the sale and returns the items to stock. This cannot be undone.</p>
          <input className="input" placeholder="Reason (required)" aria-label="Reason for voiding" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
          <div className="flex gap-2">
            <button className="btn btn-outline flex-1" onClick={() => setVoiding(false)}>Keep sale</button>
            <button className="btn btn-danger flex-1" disabled={busy || reason.trim().length < 3} onClick={doVoid}>{busy ? 'Voiding' : 'Void sale'}</button>
          </div>
        </div>
      ) : <button className="btn btn-danger-outline w-full" onClick={() => setVoiding(true)}>Void this sale</button>)}>
      {err && <p className="notice notice-error mb-4" role="alert">{err}</p>}
      {!sale && !err && <p className="text-bark">Loading sale</p>}
      {sale && (
        <div className="space-y-4 text-[.9375rem]">
          <div className="flex flex-wrap items-center gap-2 text-bark">
            <span className={`badge ${typeBadge(sale)[1]}`}>{typeBadge(sale)[0]}</span>
            <span>{when(sale.created_at)}</span>
            {sale.cashier_name && <span>by {sale.cashier_name}</span>}
          </div>
          {sale.customer_phone && <p>{sale.customer_name}, <a className="link" href={`tel:${sale.customer_phone}`}>{sale.customer_phone}</a></p>}
          {sale.note && <p className="rounded-lg bg-oat p-3">{sale.note}</p>}
          <ReceiptView sale={sale} />
          {sale.source === 'online' && <p className="hint">Online sales are managed from the Online orders screen.</p>}
        </div>
      )}
    </Sheet>
  )
}

export default function AdminSales() {
  const [day, setDay] = useState(today())
  const [summary, setSummary] = useState(null)
  const [rows, setRows] = useState([])
  const [count, setCount] = useState(0)
  const [page, setPage] = useState(1)
  const [f, setF] = useState({ search: '', source: '', status: '', range: 'day' })
  const [open, setOpen] = useState(null)
  const [err, setErr] = useState('')
  const [loaded, setLoaded] = useState(false)

  const load = useCallback(() => {
    const params = { page, search: f.search || undefined, source: f.source || undefined, status: f.status || undefined }
    if (f.range === 'day') { params.date_from = day; params.date_to = day }
    adminApi.get('/pos/sales/', { params }).then((r) => { setRows(r.data.results); setCount(r.data.count); setErr(''); setLoaded(true) }).catch((e) => setErr(apiErrors(e)))
    adminApi.get('/pos/sales/summary/', { params: { date: day } }).then((r) => setSummary(r.data)).catch(() => {})
  }, [day, page, f])

  useEffect(() => { const t = setTimeout(load, f.search ? 300 : 0); return () => clearTimeout(t) }, [load]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setPage(1) }
  const pages = Math.max(1, Math.ceil(count / 20))
  const methods = summary ? Object.entries(summary.by_payment_method) : []

  return (
    <Page>
      <PageHeader title="Sales" sub={day === today() ? 'Today' : day}>
        <input type="date" className="input !w-auto" value={day} max={today()} onChange={(e) => { setDay(e.target.value || today()); setPage(1) }} aria-label="Day" />
      </PageHeader>

      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label={day === today() ? 'Sales today' : `Sales on ${day}`} value={kes(summary.revenue)} sub={`${summary.sales_count} sale${summary.sales_count === 1 ? '' : 's'}`} />
          <Stat label="Walk-in" value={kes(summary.by_source.shop)} />
          <Stat label="Online, completed" value={kes(summary.by_source.online)} />
          <Stat label="Discounts given" value={kes(summary.discounts)} sub={`${summary.voided_count} voided`} />
          {methods.length > 0 && (
            <div className="panel col-span-2 lg:col-span-4 px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              <span className="text-bark">By payment method</span>
              {methods.map(([m, v]) => <span key={m}><strong>{METHOD[m] || m}</strong> <span className="num">{kes(v.total)}</span> <span className="text-bark">({v.count})</span></span>)}
            </div>
          )}
        </div>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <input className="input !pl-11" type="search" placeholder="Search receipt, customer or phone" value={f.search} onChange={set('search')} aria-label="Search sales" />
          <Icon name="search" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-bark pointer-events-none" />
        </div>
        <select className="input" value={f.range} onChange={set('range')} aria-label="Period"><option value="day">This day only</option><option value="all">All dates</option></select>
        <select className="input" value={f.source} onChange={set('source')} aria-label="Source"><option value="">Walk-in and online</option><option value="shop">Walk-in</option><option value="online">Online</option></select>
        <select className="input" value={f.status} onChange={set('status')} aria-label="Status"><option value="">Any status</option><option value="completed">Completed</option><option value="voided">Voided</option></select>
      </div>
      {err && <p className="notice notice-error mt-4" role="alert">{err}</p>}

      <div className="mt-6">
        <ul className="md:hidden space-y-3">
          {rows.map((r) => {
            const [t, cls] = typeBadge(r)
            return (
              <li key={r.id}>
                <button type="button" onClick={() => setOpen(r.id)} className="panel w-full text-left p-4 active:bg-oat">
                  <div className="flex items-start justify-between gap-3">
                    <div><p className="font-semibold">{r.reference}</p><p className="text-sm text-bark">{r.customer_name || 'Walk-in customer'}</p></div>
                    <span className={`badge ${cls}`}>{t}</span>
                  </div>
                  <div className="mt-3 flex items-end justify-between text-sm text-bark">
                    <span>{when(r.created_at)}, {r.payment_label}</span>
                    <span className={`text-base font-bold num ${r.status === 'voided' ? 'line-through text-bark' : 'text-ink'}`}>{kes(r.total_amount)}</span>
                  </div>
                </button>
              </li>
            )
          })}
        </ul>
        <div className="hidden md:block panel overflow-hidden">
          <table className="tbl">
            <thead><tr><th>Receipt</th><th>Time</th><th>Customer</th><th>Items</th><th>Total</th><th>Paid by</th><th>Type</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const [t, cls] = typeBadge(r)
                return (
                  <tr key={r.id} className="row-link" onClick={() => setOpen(r.id)}>
                    <td className="font-semibold whitespace-nowrap">{r.reference}</td>
                    <td className="whitespace-nowrap text-bark">{when(r.created_at)}</td>
                    <td>{r.customer_name || <span className="text-bark">Walk-in customer</span>}</td>
                    <td className="num">{r.item_count}</td>
                    <td className={`whitespace-nowrap num ${r.status === 'voided' ? 'line-through text-bark' : ''}`}>{kes(r.total_amount)}</td>
                    <td>{r.payment_label}</td>
                    <td><span className={`badge ${cls}`}>{t}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {loaded && rows.length === 0 && <Empty>No sales for these filters. Completed walk-in sales appear here.</Empty>}
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-between gap-3 mt-6">
          <button className="btn btn-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}><Icon name="left" size={18} />Previous</button>
          <span className="text-sm text-bark num">Page {page} of {pages}</span>
          <button className="btn btn-outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next<Icon name="right" size={18} /></button>
        </div>
      )}
      {open && <SaleSheet id={open} onClose={() => setOpen(null)} onChanged={load} />}
    </Page>
  )
}
