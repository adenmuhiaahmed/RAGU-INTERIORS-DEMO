import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { adminApi, apiErrors } from '../../lib/api'
import { Page } from '../../components/AdminUI'
import Icon from '../../components/Icon'

const EMPTY = {
  name: '', sku: '', category: '', short_description: '', description: '', price: '', price_type: 'fixed', stock_quantity: 0,
  dimensions: '', material: '', is_customizable: false, is_made_to_order: false, is_active: true, is_featured: false,
}
const PRICE_TYPES = [
  ['fixed', 'Fixed price', 'Customers add it to the cart and order online.'],
  ['from', 'Starting from', 'Shows "From KES x". Customers request a quote, because the final price depends on their needs.'],
  ['quote', 'Get a quote', 'Shows no price. Customers request a quote.'],
]
const KINDS = [['colour', 'Colour'], ['size', 'Size'], ['material', 'Material']]

function Field({ label, hint, id, children }) {
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      {children}
      {hint && <p className="hint">{hint}</p>}
    </div>
  )
}

function Section({ title, sub, children }) {
  return (
    <section className="panel p-5 sm:p-6">
      <h2 className="h3" style={{ fontStretch: '100%' }}>{title}</h2>
      {sub && <p className="text-sm text-bark mt-1 max-w-prose">{sub}</p>}
      <div className="mt-5">{children}</div>
    </section>
  )
}

export default function AdminProductForm() {
  const { id } = useParams()
  const isNew = !id || id === 'new'
  const nav = useNavigate()
  const [f, setF] = useState(EMPTY)
  const [options, setOptions] = useState([])
  const [images, setImages] = useState([])
  const [queued, setQueued] = useState([]) // files chosen before the product exists
  const [cats, setCats] = useState([])
  const [loading, setLoading] = useState(!isNew)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')
  const fileRef = useRef(null)
  const previews = useMemo(() => queued.map((file) => URL.createObjectURL(file)), [queued])
  useEffect(() => () => previews.forEach(URL.revokeObjectURL), [previews])

  useEffect(() => { adminApi.get('/pos/categories/').then((r) => setCats(r.data)).catch(() => {}) }, [])

  const apply = (p) => {
    setF({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, p[k] ?? EMPTY[k]])) })
    setOptions(p.options); setImages(p.images)
  }
  useEffect(() => {
    if (isNew) return
    setLoading(true)
    adminApi.get(`/pos/products/${id}/`).then((r) => apply(r.data)).catch((e) => setErr(apiErrors(e))).finally(() => setLoading(false))
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const setOpt = (i, patch) => setOptions(options.map((o, n) => (n === i ? { ...o, ...patch } : o)))

  const uploadFiles = async (productId, files) => {
    const fd = new FormData()
    files.forEach((file) => fd.append('image', file))
    const r = await adminApi.post(`/pos/products/${productId}/images/`, fd)
    return r.data
  }

  const save = async (e) => {
    e.preventDefault(); setErr(''); setOk('')
    if (!f.category) { setErr('Choose a category.'); window.scrollTo(0, 0); return }
    setBusy(true)
    const body = {
      ...f, price: f.price === '' ? (f.price_type === 'quote' ? '0' : f.price) : f.price, category: Number(f.category), stock_quantity: Number(f.stock_quantity || 0),
      options: options.filter((o) => o.value.trim()).map((o) => ({
        ...(o.id ? { id: o.id } : {}), kind: o.kind, value: o.value.trim(), price_delta: o.price_delta || '0',
        swatch: o.kind === 'colour' ? o.swatch || '' : '', is_active: o.is_active,
      })),
    }
    try {
      if (isNew) {
        const { data } = await adminApi.post('/pos/products/', body)
        if (queued.length) {
          try { await uploadFiles(data.id, queued) } catch (x) {
            nav(`/admin/products/${data.id}`, { replace: true })
            alert(`Product saved, but photos failed: ${apiErrors(x)}. You can add them again here.`)
            return
          }
        }
        nav('/admin/products')
      } else {
        const { data } = await adminApi.patch(`/pos/products/${id}/`, body)
        apply(data); setOk('Saved. The website now shows these changes.')
        window.scrollTo(0, 0)
      }
    } catch (x) { setErr(apiErrors(x)); window.scrollTo(0, 0) } finally { setBusy(false) }
  }

  const pick = async (e) => {
    const files = [...e.target.files]
    e.target.value = ''
    if (!files.length) return
    if (isNew) { setQueued((q) => [...q, ...files]); return }
    setErr('')
    try { setImages((await uploadFiles(id, files)).images) } catch (x) { setErr(apiErrors(x)) }
  }
  const imgAction = async (img, kind) => {
    setErr('')
    try {
      const r = kind === 'main'
        ? await adminApi.patch(`/pos/products/${id}/images/${img.id}/`, { main: true })
        : await adminApi.delete(`/pos/products/${id}/images/${img.id}/`)
      setImages(r.data.images)
    } catch (x) { setErr(apiErrors(x)) }
  }
  const remove = async () => {
    if (!window.confirm(`Delete "${f.name}" permanently?`)) return
    try { await adminApi.delete(`/pos/products/${id}/`); nav('/admin/products') } catch (x) { setErr(apiErrors(x)); window.scrollTo(0, 0) }
  }

  if (loading) return <Page><p className="text-bark">Loading product</p></Page>

  const saveLabel = busy ? 'Saving' : isNew ? 'Create product' : 'Save changes'

  return (
    <Page>
      <form onSubmit={save} className="max-w-4xl space-y-5 pb-20 lg:pb-0">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <Link to="/admin/products" className="inline-flex items-center gap-1 text-sm text-bark hover:text-ink"><Icon name="left" size={16} />Products</Link>
            <h1 className="h1 mt-1" style={{ fontSize: 'clamp(1.75rem, 3.4vw, 2.5rem)' }}>{isNew ? 'Add product' : f.name || 'Edit product'}</h1>
          </div>
          <div className="hidden lg:flex gap-2">
            {!isNew && <button type="button" onClick={remove} className="btn btn-danger-outline">Delete</button>}
            <button className="btn btn-primary" disabled={busy}>{saveLabel}</button>
          </div>
        </div>
        {err && <p className="notice notice-error" role="alert">{err}</p>}
        {ok && <p className="notice notice-ok" role="status">{ok}</p>}

        <Section title="Basics">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2"><Field label="Name *" id="p-name"><input id="p-name" className="input" required value={f.name} onChange={set('name')} /></Field></div>
            <Field label="SKU or product code *" id="p-sku" hint="Must be unique."><input id="p-sku" className="input" required value={f.sku} onChange={set('sku')} /></Field>
            <Field label="Category *" id="p-cat">
              <select id="p-cat" className="input" required value={f.category} onChange={set('category')}>
                <option value="">Select a category</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <div className="sm:col-span-2">
              <p className="label" id="pt-label">How is this priced?</p>
              <div className="grid sm:grid-cols-3 gap-3" role="radiogroup" aria-labelledby="pt-label">
                {PRICE_TYPES.map(([v, t, h]) => (
                  <label key={v} className="flex gap-3 items-start rounded-xl border-[1.5px] border-grain p-4 cursor-pointer text-sm has-[:checked]:border-teak has-[:checked]:bg-teak-soft/50">
                    <input type="radio" name="price_type" className="mt-1 w-4 h-4 accent-[var(--color-teak)]" checked={f.price_type === v} onChange={() => setF({ ...f, price_type: v })} />
                    <span><span className="font-semibold block">{t}</span><span className="text-bark">{h}</span></span>
                  </label>
                ))}
              </div>
            </div>
            <Field label={f.price_type === 'from' ? 'Starting price (KES) *' : f.price_type === 'quote' ? 'Internal estimate (KES, optional)' : 'Selling price (KES) *'} id="p-price"
              hint={f.price_type === 'quote' ? 'Never shown to customers.' : f.price_type === 'from' ? 'Shown as "From KES x" on the website.' : 'Options below can add to this.'}>
              <input id="p-price" className="input" required={f.price_type !== 'quote'} inputMode="decimal" value={f.price} onChange={set('price')} />
            </Field>
            <Field label="Stock quantity" id="p-stock" hint={f.is_made_to_order ? 'Ignored: made-to-order items can always be ordered.' : 'Shown to customers. Reduced when you confirm an order or ring up a sale.'}>
              <input id="p-stock" className="input" type="number" min="0" value={f.stock_quantity} onChange={set('stock_quantity')} />
            </Field>
            <div className="sm:col-span-2"><Field label="Short description" id="p-short" hint="One line shown on product cards.">
              <input id="p-short" className="input" maxLength={300} value={f.short_description} onChange={set('short_description')} /></Field></div>
            <div className="sm:col-span-2"><Field label="Full description" id="p-desc">
              <textarea id="p-desc" className="input" rows={4} value={f.description} onChange={set('description')} /></Field></div>
            <Field label="Dimensions" id="p-dim"><input id="p-dim" className="input" placeholder="e.g. 220 x 90 x 85 cm" value={f.dimensions} onChange={set('dimensions')} /></Field>
            <Field label="Material" id="p-mat"><input id="p-mat" className="input" value={f.material} onChange={set('material')} /></Field>
          </div>
        </Section>

        <Section title="Visibility">
          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            {[['is_active', 'Show on website', 'Untick to hide it and block ordering.'], ['is_featured', 'Featured on homepage', 'Appears in the homepage rows.'],
              ['is_made_to_order', 'Made to order', 'Can be ordered regardless of stock.'], ['is_customizable', 'Customisable', 'Shows a customisation note on the page.']].map(([k, t, h]) => (
              <label key={k} className="flex gap-3 items-start rounded-xl border-[1.5px] border-grain p-4 cursor-pointer has-[:checked]:border-teak has-[:checked]:bg-teak-soft/50">
                <input type="checkbox" className="mt-1 w-4 h-4 accent-[var(--color-teak)]" checked={f[k]} onChange={set(k)} />
                <span><span className="font-semibold block">{t}</span><span className="text-bark">{h}</span></span>
              </label>
            ))}
          </div>
        </Section>

        <Section title="Photos" sub="The first photo is the main one. JPG, PNG or WebP, up to 5 MB each.">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {images.map((im, i) => (
              <div key={im.id} className="rounded-xl overflow-hidden border border-grain bg-white">
                <img src={im.url} alt={im.alt_text} className="aspect-square w-full object-cover" />
                <div className="p-2 flex items-center justify-between gap-2 text-xs">
                  {i === 0 ? <span className="badge badge-ink">Main</span>
                    : <button type="button" className="link" onClick={() => imgAction(im, 'main')}>Make main</button>}
                  <button type="button" className="link text-brick" onClick={() => imgAction(im, 'delete')}>Remove</button>
                </div>
              </div>
            ))}
            {previews.map((src, i) => (
              <div key={src} className="rounded-xl overflow-hidden border-[1.5px] border-dashed border-teak bg-white">
                <img src={src} alt="" className="aspect-square w-full object-cover" />
                <div className="p-2 flex justify-between gap-2 text-xs"><span className="text-bark">Uploads on save</span>
                  <button type="button" className="link text-brick" onClick={() => setQueued(queued.filter((_, n) => n !== i))}>Remove</button></div>
              </div>
            ))}
            <button type="button" onClick={() => fileRef.current.click()}
              className="aspect-square rounded-xl border-[1.5px] border-dashed border-grain text-bark hover:border-teak hover:text-teak grid place-items-center text-sm font-semibold">
              <span className="flex flex-col items-center gap-1"><Icon name="image" size={26} />Add photos</span>
            </button>
          </div>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={pick} aria-label="Upload photos" />
        </Section>

        <Section title="Options" sub="Optional. Colours, sizes or materials. If you add any of one type, customers must choose one. The price change is added to the base price.">
          <div className="space-y-3">
            {options.map((o, i) => (
              <div key={o.id ?? `n${i}`} className="rounded-xl border border-grain p-3 grid grid-cols-2 md:grid-cols-[8rem_1fr_8rem_auto_auto] gap-2 items-center">
                <select className="input" aria-label="Type" value={o.kind} onChange={(e) => setOpt(i, { kind: e.target.value })}>
                  {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <input className="input col-span-2 md:col-span-1 md:order-none order-last" aria-label="Value" placeholder="e.g. Charcoal, or King 6x6" value={o.value} onChange={(e) => setOpt(i, { value: e.target.value })} />
                <input className="input" aria-label="Price change in KES" inputMode="decimal" placeholder="+ KES" value={o.price_delta} onChange={(e) => setOpt(i, { price_delta: e.target.value })} />
                {o.kind === 'colour'
                  ? <input type="color" aria-label="Swatch colour" className="h-11 w-14 rounded-lg border-[1.5px] border-grain bg-white p-1" value={o.swatch || '#cccccc'} onChange={(e) => setOpt(i, { swatch: e.target.value })} />
                  : <span className="hidden md:block" />}
                <button type="button" className="link text-sm text-brick justify-self-start md:justify-self-end px-1 min-h-[44px]" onClick={() => setOptions(options.filter((_, n) => n !== i))}>Remove</button>
              </div>
            ))}
            <button type="button" className="btn btn-quiet" onClick={() => setOptions([...options, { kind: 'colour', value: '', price_delta: '0', swatch: '', is_active: true }])}><Icon name="plus" size={18} />Add option</button>
          </div>
        </Section>

        {/* phones: save bar sits above the tab bar */}
        <div className="lg:hidden fixed z-30 inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] bg-paper/95 backdrop-blur border-t border-grain px-4 py-3 flex gap-2">
          {!isNew && <button type="button" onClick={remove} className="btn btn-danger-outline" aria-label="Delete product"><Icon name="trash" size={18} /></button>}
          <button className="btn btn-primary flex-1" disabled={busy}>{saveLabel}</button>
        </div>
      </form>
    </Page>
  )
}
