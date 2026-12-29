import { useEffect, useState } from 'react'
import { api, apiError } from './api'

// Asks the server to price the cart (prices/stock come from the POS database, never the browser).
export function useQuote(items, method) {
  const [quote, setQuote] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const sig = JSON.stringify(items.map((i) => [i.product_id, i.quantity, i.variations])) + method

  useEffect(() => {
    if (items.length === 0) { setQuote(null); setError(''); return }
    let live = true
    setLoading(true)
    api.post('/website/cart/quote/', {
      delivery_method: method,
      items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity, variations: i.variations })),
    })
      .then((r) => { if (live) { setQuote(r.data); setError('') } })
      .catch((e) => { if (live) { setQuote(null); setError(apiError(e)) } })
      .finally(() => live && setLoading(false))
    return () => { live = false }
  }, [sig]) // eslint-disable-line react-hooks/exhaustive-deps

  return { quote, error, loading }
}
