import { useMemo, useRef, useState } from 'react'
import { receiptHtml } from '../lib/receipt'
import { useSite } from '../context/SiteContext'

// Shows the receipt in an iframe; "Print" prints just that iframe (works for 80 mm thermal printers or A4).
export default function ReceiptView({ sale }) {
  const site = useSite()
  const ref = useRef(null)
  const [height, setHeight] = useState(360)
  const html = useMemo(() => receiptHtml(sale, site), [sale, site])
  const print = () => {
    const w = ref.current?.contentWindow
    if (w) { w.focus(); w.print() }
  }
  return (
    <div>
      <iframe ref={ref} title={`Receipt ${sale.reference}`} srcDoc={html} style={{ height }}
        onLoad={() => { const b = ref.current?.contentDocument?.body; if (b) setHeight(b.scrollHeight + 24) }}
        className="w-full rounded-xl border border-grain bg-white" />
      <button type="button" onClick={print} className="btn btn-outline w-full mt-3">Print receipt</button>
    </div>
  )
}
