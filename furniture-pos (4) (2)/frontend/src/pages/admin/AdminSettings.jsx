import { useEffect, useState } from 'react'
import { adminApi, apiErrors } from '../../lib/api'
import { Page, PageHeader } from '../../components/AdminUI'

const GROUPS = [
  ['Shop details', 'Shown in the website footer and on receipts.', [
    ['shop_name', 'Shop name'], ['contact_phone', 'Contact phone'], ['contact_email', 'Contact email', '', 'email'],
    ['shop_address', 'Shop address'], ['opening_hours', 'Opening hours'],
  ]],
  ['WhatsApp orders', 'Customers send each new order to this number.', [
    ['admin_whatsapp_number', 'Admin WhatsApp number', 'International format, digits only, e.g. 254712345678.'],
  ]],
  ['Delivery', 'Applies to home delivery. Shop collection is always free.', [
    ['delivery_fee', 'Delivery fee (KES)'],
    ['free_delivery_threshold', 'Free delivery from (KES)', 'Leave empty to always charge the delivery fee.'],
  ]],
]

export default function AdminSettings() {
  const [s, setS] = useState(null)
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { adminApi.get('/pos/settings/').then((r) => setS(r.data)).catch((e) => setErr(apiErrors(e))) }, [])
  if (!s) return <Page><p className="text-bark">{err || 'Loading settings'}</p></Page>
  const set = (k) => (e) => setS({ ...s, [k]: e.target.value })

  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr(''); setOk('')
    try {
      const { data } = await adminApi.patch('/pos/settings/', { ...s, free_delivery_threshold: s.free_delivery_threshold || null })
      setS(data); setOk('Settings saved.')
    } catch (x) { setErr(apiErrors(x)) } finally { setBusy(false) }
  }

  return (
    <Page>
      <PageHeader title="Shop settings" sub="Details customers and receipts rely on" />
      <form onSubmit={save} className="max-w-2xl space-y-5 pb-20 lg:pb-0">
        {err && <p className="notice notice-error" role="alert">{err}</p>}
        {ok && <p className="notice notice-ok" role="status">{ok}</p>}
        {GROUPS.map(([title, sub, fields]) => (
          <section key={title} className="panel p-5 sm:p-6">
            <h2 className="h3" style={{ fontStretch: '100%' }}>{title}</h2>
            <p className="text-sm text-bark mt-1">{sub}</p>
            <div className="mt-5 space-y-4">
              {fields.map(([k, label, hint, type]) => (
                <div key={k}>
                  <label className="label" htmlFor={k}>{label}</label>
                  <input id={k} className="input" type={type || 'text'} value={s[k] ?? ''} onChange={set(k)} />
                  {hint && <p className="hint">{hint}</p>}
                </div>
              ))}
            </div>
          </section>
        ))}
        <div className="lg:hidden fixed z-30 inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] bg-paper/95 backdrop-blur border-t border-grain px-4 py-3">
          <button className="btn btn-primary w-full" disabled={busy}>{busy ? 'Saving' : 'Save settings'}</button>
        </div>
        <button className="btn btn-primary hidden lg:inline-flex" disabled={busy}>{busy ? 'Saving' : 'Save settings'}</button>
      </form>
    </Page>
  )
}
