import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

const CartContext = createContext(null)
const KEY = 'furniture_cart_v1'

const load = () => {
  try { return JSON.parse(localStorage.getItem(KEY)) || [] } catch { return [] }
}

// Display-only cart. The server re-prices everything at checkout.
export const lineKey = (productId, variations) =>
  `${productId}|${Object.keys(variations || {}).sort().map((k) => `${k}=${variations[k]}`).join(',')}`

export function CartProvider({ children }) {
  const [items, setItems] = useState(load)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(items)) } catch { /* private mode */ }
  }, [items])

  const add = useCallback((p, quantity = 1, variations = {}, unitPrice) => {
    const key = lineKey(p.id, variations)
    const max = p.available_quantity ?? null
    setItems((prev) => {
      const found = prev.find((i) => i.key === key)
      if (found) {
        const q = found.quantity + quantity
        return prev.map((i) => (i.key === key ? { ...i, quantity: max ? Math.min(q, max) : q } : i))
      }
      return [...prev, {
        key, product_id: p.id, name: p.name, image: p.image || p.images?.[0]?.url || null,
        unit_price: Number(unitPrice ?? p.price), quantity: max ? Math.min(quantity, max) : quantity,
        variations, max,
      }]
    })
    setOpen(true)
  }, [])

  const setQty = useCallback((key, q) =>
    setItems((prev) => prev.map((i) => (i.key === key
      ? { ...i, quantity: Math.max(1, i.max ? Math.min(q, i.max) : q) } : i))), [])
  const remove = useCallback((key) => setItems((prev) => prev.filter((i) => i.key !== key)), [])
  const clear = useCallback(() => setItems([]), [])

  const value = useMemo(() => ({
    items, add, setQty, remove, clear, open, setOpen,
    count: items.reduce((n, i) => n + i.quantity, 0),
    subtotal: items.reduce((n, i) => n + i.unit_price * i.quantity, 0),
  }), [items, add, setQty, remove, clear, open])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export const useCart = () => useContext(CartContext)
