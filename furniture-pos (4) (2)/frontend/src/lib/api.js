import axios from 'axios'

export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api' })

const ADMIN_KEY = 'pos_admin_token'
export const adminToken = {
  get: () => { try { return localStorage.getItem(ADMIN_KEY) } catch { return null } },
  set: (t) => { try { localStorage.setItem(ADMIN_KEY, t) } catch { /* ignore */ } },
  clear: () => { try { localStorage.removeItem(ADMIN_KEY) } catch { /* ignore */ } },
}

export const adminApi = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api' })
adminApi.interceptors.request.use((cfg) => {
  const t = adminToken.get()
  if (t) cfg.headers.Authorization = `Token ${t}`
  return cfg
})

export const kes = (n) => `KES ${Number(n || 0).toLocaleString('en-KE', { maximumFractionDigits: 0 })}`

export const apiError = (e, fallback = 'Something went wrong. Please try again.') => {
  const d = e?.response?.data
  if (!d) return e?.code === 'ERR_NETWORK' ? 'Cannot reach the server. Check your connection.' : fallback
  if (typeof d.detail === 'string') return d.detail
  const first = Object.values(d)[0]
  return Array.isArray(first) ? String(first[0]) : fallback
}

// Flatten DRF field errors (including nested option errors) into one readable line.
export const apiErrors = (e) => {
  const d = e?.response?.data
  if (!d || typeof d !== 'object') return apiError(e)
  if (typeof d.detail === 'string') return d.detail
  const out = []
  const walk = (v, p) => {
    if (Array.isArray(v)) v.forEach((x) => (typeof x === 'string' ? out.push(p ? `${p}: ${x}` : x) : walk(x, p)))
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(x, p ? `${p} ${k}` : k))
    else if (v) out.push(`${p}: ${v}`)
  }
  walk(d, '')
  return out.join(' · ') || apiError(e)
}

// An expired/invalid staff token sends the admin back to the sign-in page.
adminApi.interceptors.response.use(
  (r) => r,
  (e) => {
    if ([401, 403].includes(e.response?.status)) {
      adminToken.clear()
      if (!location.pathname.startsWith('/admin/login')) location.assign('/admin/login')
    }
    return Promise.reject(e)
  },
)
