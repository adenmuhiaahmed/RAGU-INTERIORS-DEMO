import { useEffect, useState } from 'react'
import { adminApi, apiErrors } from '../../lib/api'
import { Empty, Page, PageHeader } from '../../components/AdminUI'
import Icon from '../../components/Icon'
import Img from '../../components/Img'
import Sheet from '../../components/Sheet'

const BLANK = { id: null, name: '', description: '', sort_order: 0, is_active: true, file: null }

export default function AdminCategories() {
  const [rows, setRows] = useState([])
  const [form, setForm] = useState(null) // null = closed
  const [err, setErr] = useState('')
  const [formErr, setFormErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)

  const load = () => adminApi.get('/pos/categories/').then((r) => { setRows(r.data); setLoaded(true) }).catch((e) => setErr(apiErrors(e)))
  useEffect(() => { load() }, [])

  const openForm = (c) => { setFormErr(''); setForm(c ? { ...c, file: null } : BLANK) }

  const save = async (e) => {
    e.preventDefault(); setBusy(true); setFormErr('')
    const fd = new FormData()
    fd.append('name', form.name); fd.append('description', form.description)
    fd.append('sort_order', form.sort_order || 0); fd.append('is_active', form.is_active)
    if (form.file) fd.append('image', form.file)
    try {
      if (form.id) await adminApi.patch(`/pos/categories/${form.id}/`, fd)
      else await adminApi.post('/pos/categories/', fd)
      setForm(null); load()
    } catch (x) { setFormErr(apiErrors(x)) } finally { setBusy(false) }
  }
  const del = async (c) => {
    if (!window.confirm(`Delete category "${c.name}"?`)) return
    setErr('')
    try { await adminApi.delete(`/pos/categories/${c.id}/`); load() } catch (x) { setErr(apiErrors(x)) }
  }

  return (
    <Page>
      <PageHeader title="Categories" sub="Groups shown on the website and the till">
        <button className="btn btn-primary" onClick={() => openForm(null)}><Icon name="plus" size={18} />Add category</button>
      </PageHeader>
      {err && <p className="notice notice-error mb-4" role="alert">{err}</p>}

      <ul className="panel divide-y divide-grain overflow-hidden">
        {rows.map((c) => (
          <li key={c.id} className="flex items-center gap-3 sm:gap-4 p-3 sm:p-4">
            <Img src={c.image} alt="" className="w-14 h-14 sm:w-16 sm:h-16 rounded-lg object-cover shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-semibold truncate">{c.name}{!c.is_active && <span className="badge badge-oat ml-2 align-middle">Hidden</span>}</p>
              <p className="text-sm text-bark">{c.product_count} product{c.product_count === 1 ? '' : 's'}, order {c.sort_order}</p>
            </div>
            <button className="btn btn-quiet btn-sm" onClick={() => openForm(c)}>Edit</button>
            <button className="grid place-items-center w-10 h-10 rounded-full text-brick hover:bg-brick-soft" onClick={() => del(c)} aria-label={`Delete ${c.name}`}><Icon name="trash" size={18} /></button>
          </li>
        ))}
      </ul>
      {loaded && rows.length === 0 && <Empty>No categories yet. Add one so products can be grouped.</Empty>}

      {form && (
        <Sheet open onClose={() => setForm(null)} variant="modal" title={form.id ? 'Edit category' : 'Add category'} width="md:max-w-md"
          footer={<div className="flex gap-2"><button type="button" className="btn btn-outline flex-1" onClick={() => setForm(null)}>Cancel</button>
            <button type="submit" form="cat-form" className="btn btn-primary flex-1" disabled={busy}>{busy ? 'Saving' : form.id ? 'Save changes' : 'Add category'}</button></div>}>
          <form id="cat-form" onSubmit={save} className="space-y-4">
            {formErr && <p className="notice notice-error" role="alert">{formErr}</p>}
            <div><label className="label" htmlFor="c-name">Name *</label><input id="c-name" className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></div>
            <div><label className="label" htmlFor="c-desc">Description</label><input id="c-desc" className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <div><label className="label" htmlFor="c-ord">Display order</label><input id="c-ord" className="input" type="number" min="0" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: e.target.value })} />
              <p className="hint">Lower numbers come first.</p></div>
            <div><label className="label" htmlFor="c-img">Image</label>
              <input id="c-img" type="file" accept="image/*" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-oat file:px-4 file:py-2.5 file:font-semibold hover:file:bg-grain" onChange={(e) => setForm({ ...form, file: e.target.files[0] || null })} /></div>
            <label className="flex gap-3 items-center text-sm font-medium"><input type="checkbox" className="w-4 h-4 accent-[var(--color-teak)]" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />Show on website</label>
          </form>
        </Sheet>
      )}
    </Page>
  )
}
