import { createContext, useContext, useEffect, useState } from 'react'
import { api } from '../lib/api'

const FALLBACK = {
  shop_name: 'Maple & Oak Furniture', whatsapp_number: '', contact_phone: '', contact_email: '',
  shop_address: '', opening_hours: '', delivery_fee: 1000, free_delivery_threshold: null,
}
const SiteContext = createContext(FALLBACK)

export function SiteProvider({ children }) {
  const [site, setSite] = useState(FALLBACK)
  useEffect(() => {
    api.get('/website/settings/').then((r) => setSite(r.data)).catch(() => {})
  }, [])
  return <SiteContext.Provider value={site}>{children}</SiteContext.Provider>
}
export const useSite = () => useContext(SiteContext)
