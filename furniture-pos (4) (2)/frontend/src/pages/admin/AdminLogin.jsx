import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { adminToken, api, apiError } from '../../lib/api'
import { Wordmark } from '../../components/Layout'
import Icon from '../../components/Icon'

export default function AdminLogin() {
  const nav = useNavigate()
  const [u, setU] = useState('')
  const [p, setP] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    try {
      const { data } = await api.post('/pos/auth/login/', { username: u, password: p })
      adminToken.set(data.token)
      nav('/admin')
    } catch (x) { setErr(apiError(x)) } finally { setBusy(false) }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      <div className="hidden lg:flex flex-col justify-between bg-ink text-paper p-12">
        <Wordmark light />
        <div>
          <p className="display text-6xl max-w-[12ch]" style={{ fontStretch: '82%', lineHeight: 0.98 }}>Run the till. Track every order.</p>
          <ul className="mt-8 space-y-3 text-oat/85">
            {['Ring up walk-in sales and print receipts', 'Confirm online orders before stock moves', 'Keep prices, photos and stock in one place'].map((t) => (
              <li key={t} className="flex gap-3"><Icon name="check" size={20} className="text-teak mt-0.5" />{t}</li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-oat/50">Staff only</p>
      </div>
      <div className="flex items-center justify-center px-5 py-12">
        <form onSubmit={submit} className="w-full max-w-sm">
          <div className="lg:hidden mb-8"><Wordmark /></div>
          <h1 className="h1" style={{ fontSize: '2rem' }}>Sign in to the POS</h1>
          <p className="text-bark mt-2">Use your staff account.</p>
          <div className="mt-8 space-y-5">
            <div><label className="label" htmlFor="u">Username</label><input id="u" className="input" value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" autoCapitalize="none" /></div>
            <div><label className="label" htmlFor="p">Password</label><input id="p" type="password" className="input" value={p} onChange={(e) => setP(e.target.value)} autoComplete="current-password" /></div>
            {err && <p className="notice notice-error" role="alert">{err}</p>}
            <button className="btn btn-primary w-full !min-h-[52px] text-base" disabled={busy || !u || !p}>{busy ? 'Signing in' : 'Sign in'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
