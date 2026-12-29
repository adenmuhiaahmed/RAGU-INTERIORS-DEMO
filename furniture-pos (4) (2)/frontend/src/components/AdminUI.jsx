export function Page({ children, wide = false }) {
  return <div className={`mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-10 ${wide ? 'max-w-[96rem]' : 'max-w-6xl'}`}>{children}</div>
}

export function PageHeader({ title, sub, children }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 mb-6">
      <div className="min-w-0">
        <h1 className="h1" style={{ fontSize: 'clamp(1.75rem, 3.4vw, 2.5rem)' }}>{title}</h1>
        {sub && <p className="text-bark mt-1">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  )
}

export function Stat({ label, value, sub }) {
  return (
    <div className="panel p-4 sm:p-5">
      <p className="text-[.8125rem] text-bark">{label}</p>
      <p className="display text-[1.5rem] sm:text-[1.875rem] mt-1 num" style={{ fontStretch: '90%' }}>{value}</p>
      {sub && <p className="text-[.8125rem] text-bark mt-0.5">{sub}</p>}
    </div>
  )
}

export function Empty({ children }) {
  return <div className="text-center text-bark py-14 px-4">{children}</div>
}

// Colour by order status
export const ORDER_BADGE = {
  pending: 'badge-straw', confirmed: 'badge-oat', processing: 'badge-teak',
  ready_for_delivery: 'badge-ink', completed: 'badge-moss', cancelled: 'badge-brick',
}
