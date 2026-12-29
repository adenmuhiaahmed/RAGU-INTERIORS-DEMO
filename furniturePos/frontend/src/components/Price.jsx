export default function Price({ value, from = false, currency = true, className = '' }) {
  const n = Number(value || 0).toLocaleString('en-KE', { maximumFractionDigits: 0 })
  return (
    <span className={`num ${className}`}>
      {from && <span className="font-normal opacity-80 mr-1">from</span>}
      {currency && <span className="text-[.72em] font-medium opacity-80 mr-1">KES</span>}
      {n}
    </span>
  )
}

export function Dims({ children, className = '' }) {
  return (
    <div className={`dimline ${className}`}>
      <i /><span>{children}</span><i />
    </div>
  )
}

/** Price label that respects the product's pricing type: fixed, starting from, or get a quote. */
export function ProductPrice({ p, value, className = '' }) {
  if (p.price_type === 'quote') return <span className={className}>Get a quote</span>
  return <Price value={value ?? p.price} from={p.price_type === 'from' || p.has_options} className={className} />
}
