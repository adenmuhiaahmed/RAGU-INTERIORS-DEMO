import Icon from './Icon'

export default function QtyStepper({ value, onChange, max, small, label = 'quantity' }) {
  const btn = `grid place-items-center ${small ? 'w-9 h-9' : 'w-11 h-11'} hover:bg-oat disabled:opacity-35 disabled:hover:bg-transparent`
  return (
    <div className="inline-flex items-center rounded-[.625rem] border-[1.5px] border-grain bg-white overflow-hidden">
      <button type="button" className={btn} disabled={value <= 1} onClick={() => onChange(value - 1)} aria-label={`Decrease ${label}`}><Icon name="minus" size={16} /></button>
      <span className={`${small ? 'w-8' : 'w-10'} text-center text-sm font-semibold num`} aria-live="polite">{value}</span>
      <button type="button" className={btn} disabled={max != null && value >= max} onClick={() => onChange(value + 1)} aria-label={`Increase ${label}`}><Icon name="plus" size={16} /></button>
    </div>
  )
}
