import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { adminApi, adminToken, apiErrors, kes } from '../../lib/api'
import { Empty, Page, PageHeader } from '../../components/AdminUI'
import Icon from '../../components/Icon'
import Img from '../../components/Img'
import Sheet from '../../components/Sheet'

const TABS = [['', 'All'], ['new', 'New'], ['contacted', 'Contacted'], ['quoted', 'Quote sent'], ['accepted', 'Accepted'], ['closed', 'Closed']]
const BADGE = { new: 'badge-straw', contacted: 'badge-oat', quoted: 'badge-teak', accepted: 'badge-moss', closed: 'badge-ink' }
const when = (d) => new Date(d).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })

function Detail({ id, onClose, onChanged }) {
  const [q, setQ] = useState(null)
  const [f, setF] = useState({ status: 'new', quoted_amount: '', admin_notes: '' })
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')
  const [busy, setBusy] = useState(false)

  const apply = (d) => { setQ(d); setF({ status: d.status, quoted_amount: d.quoted_amount ? String(Math.round(d.quoted_amount)) : '', admin_notes: d.admin_notes || '' }) }
  useEffect(() => {
    setQ(null); setErr(''); setOk('')
    adminApi.get(`/pos/quotes/${id}/`).then((r) => apply(r.data)).catch((e) => setErr(apiErrors(e)))
  }, [id])

  const save = async () => {
    setBusy(true); setErr(''); setOk('')
    try {
      const { data } = await adminApi.patch(`/pos/quotes/${id}/`, { status: f.status, quoted_amount: f.quoted_amount || null, admin_notes: f.admin_notes })
      apply(data); setOk('Saved.'); onChanged()
    } catch (x) { setErr(apiErrors(x)) } finally { setBusy(false) }
  }

  return (
    <Sheet open onClose={onClose} title={q ? `Quote ${q.reference}` : 'Quote request'} width="md:max-w-xl"
      footer={q && <button className="btn btn-primary w-full" disabled={busy} onClick={save}>{busy ? 'Saving' : 'Save changes'}</button>}>
      {err && <p className="notice notice-error mb-4" role="alert">{err}</p>}
      {ok && <p className="notice notice-ok mb-4" role="status">{ok}</p>}
      {!q && !err && <p className="text-bark">Loading request</p>}
      {q && (
        <div className="space-y-7 text-[.9375rem]">
          <div className="flex items-center gap-3">
            <Img src={q.product_image} alt="" className="w-16 h-16 rounded-lg object-cover shrink-0" />
            <div className="min-w-0">
              <p className="font-semibold leading-snug">{q.product_name_snapshot}</p>
              <p className="text-bark text-sm">{when(q.created_at)}</p>
            </div>
          </div>

          <section>
            <h3 className="h3 mb-3" style={{ fontStretch: '100%' }}>Customer</h3>
            <p className="font-semibold">{q.customer_name}</p>
            <p><a className="link" href={`tel:${q.customer_phone}`}>{q.customer_phone}</a></p>
            {q.customer_email && <p className="text-bark">{q.customer_email}</p>}
            {q.whatsapp_url && <a href={q.whatsapp_url} target="_blank" rel="noreferrer" className="btn btn-wa btn-sm mt-3"><Icon name="whatsapp" size={18} />Open WhatsApp chat</a>}
          </section>

          <section>
            <h3 className="h3 mb-3" style={{ fontStretch: '100%' }}>What they asked for</h3>
            <p className="rounded-lg bg-oat p-3 whitespace-pre-wrap">{q.details}</p>
            {q.approx_budget && <p className="mt-3 text-bark">Their budget: <strong className="text-ink num">{kes(q.approx_budget)}</strong></p>}
          </section>

          <section className="space-y-4">
            <h3 className="h3" style={{ fontStretch: '100%' }}>Your response</h3>
            <div><label className="label" htmlFor="qs">Status</label>
              <select id="qs" className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                {TABS.slice(1).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select></div>
            <div><label className="label" htmlFor="qa">Quoted price (KES)</label>
              <input id="qa" className="input" inputMode="decimal" value={f.quoted_amount} onChange={(e) => setF({ ...f, quoted_amount: e.target.value.replace(/[^\d.]/g, '') })} />
              <p className="hint">Only you see this. Send the quote to the customer yourself by phone or WhatsApp.</p></div>
            <div><label className="label" htmlFor="qn">Notes</label>
              <textarea id="qn" className="input" rows={3} value={f.admin_notes} onChange={(e) => setF({ ...f, admin_notes: e.target.value })} /></div>
          </section>
        </div>
      )}
    </Sheet>
  )
}

export default function AdminQuotes() {
  const nav = useNavigate()
  const [tab, setTab] = useState('')
  const [search, setSearch] = useState('')
  const [rows, setRows] = useState([])
  const [summary, setSummary] = useState(null)
  const [open, setOpen] = useState(null)
  const [err, setErr] = useState('')
  const [loaded, setLoaded] = useState(false)

  const guard = useCallback((e) => {
    if (e.response?.status === 401 || e.response?.status === 403) { adminToken.clear(); nav('/admin/login') } else setErr(apiErrors(e))
  }, [nav])
  const load = useCallback(() => {
    adminApi.get('/pos/quotes/', { params: { status: tab || undefined, search: search || undefined } })
      .then((r) => { setRows(r.data.results); setErr(''); setLoaded(true) }).catch(guard)
    adminApi.get('/pos/quotes/summary/').then((r) => setSummary(r.data)).catch(() => {})
  }, [tab, search, guard])

  useEffect(() => { const t = setTimeout(load, search ? 250 : 0); return () => clearTimeout(t) }, [load, search])
  useEffect(() => { const t = setInterval(load, 15000); return () => clearInterval(t) }, [load])

  return (
    <Page>
      <PageHeader title="Quote requests" sub={summary?.new ? `${summary.new} waiting for a reply` : 'Customers asking for a price on custom pieces'} />
      <div className="-mx-4 sm:mx-0 px-4 sm:px-0 flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {TABS.map(([v, l]) => (
          <button key={v} type="button" className="chip" aria-pressed={tab === v} onClick={() => setTab(v)}>
            {l}{summary && <span className="num opacity-70">{v === '' ? summary.total : summary.counts[v] ?? 0}</span>}
          </button>
        ))}
      </div>
      <div className="relative mt-4 sm:max-w-sm">
        <input className="input !pl-11" type="search" placeholder="Search reference, name, phone or product" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search quote requests" />
        <Icon name="search" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-bark pointer-events-none" />
      </div>
      {err && <p className="notice notice-error mt-4" role="alert">{err}</p>}

      <div className="mt-6">
        <ul className="md:hidden space-y-3">
          {rows.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => setOpen(r.id)} className="panel w-full text-left p-4 active:bg-oat">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0"><p className="font-semibold leading-snug">{r.product_name_snapshot}</p><p className="text-sm text-bark">{r.customer_name}</p></div>
                  <span className={`badge ${BADGE[r.status]} shrink-0`}>{r.status_label}</span>
                </div>
                <p className="mt-3 text-sm text-bark line-clamp-2">{r.details}</p>
                <p className="mt-2 text-xs text-bark">{r.reference}, {when(r.created_at)}</p>
              </button>
            </li>
          ))}
        </ul>
        <div className="hidden md:block panel overflow-hidden">
          <table className="tbl">
            <thead><tr><th>Reference</th><th>Item</th><th>Customer</th><th>Quoted</th><th>Status</th><th>Received</th><th><span className="sr-only">WhatsApp</span></th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="row-link" onClick={() => setOpen(r.id)}>
                  <td className="font-semibold whitespace-nowrap">{r.reference}</td>
                  <td className="max-w-[16rem]"><span className="block truncate">{r.product_name_snapshot}</span></td>
                  <td>{r.customer_name}<span className="block text-xs text-bark">{r.customer_phone}</span></td>
                  <td className="whitespace-nowrap num">{r.quoted_amount ? kes(r.quoted_amount) : <span className="text-bark">Not yet</span>}</td>
                  <td><span className={`badge ${BADGE[r.status]}`}>{r.status_label}</span></td>
                  <td className="whitespace-nowrap text-bark">{when(r.created_at)}</td>
                  <td>{r.whatsapp_url && <a href={r.whatsapp_url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="grid place-items-center w-9 h-9 rounded-full hover:bg-moss-soft text-moss" aria-label={`WhatsApp ${r.customer_name}`}><Icon name="whatsapp" size={20} /></a>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {loaded && rows.length === 0 && <Empty>No quote requests here yet. They appear when customers use Get a quote on the website.</Empty>}
      </div>
      {open && <Detail id={open} onClose={() => setOpen(null)} onChanged={load} />}
    </Page>
  )
}
