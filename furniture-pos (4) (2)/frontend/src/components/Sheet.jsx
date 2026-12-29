import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'

/**
 * Overlay panel. On phones it is a bottom sheet; from 768px it is a right-hand drawer
 * (variant="drawer") or a centred dialog (variant="modal").
 */
export default function Sheet({ open, onClose, title, children, footer, variant = 'drawer', width = 'md:max-w-md', hideTitle = false }) {
  const panel = useRef(null)
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    if (!open) return
    const prev = document.activeElement
    const onKey = (e) => { if (e.key === 'Escape') close.current?.() }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panel.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      prev?.focus?.()
    }
  }, [open])

  if (!open) return null
  const place = variant === 'modal' ? 'items-end md:items-center md:justify-center' : 'items-end md:items-stretch md:justify-end'
  const shape = variant === 'modal'
    ? 'rounded-t-2xl md:rounded-2xl max-h-[92dvh] sheet-modal'
    : 'rounded-t-2xl md:rounded-none max-h-[92dvh] md:max-h-none md:h-full sheet-drawer'

  return createPortal(
    <div className={`fixed inset-0 z-[70] flex ${place}`}>
      <div className="absolute inset-0 bg-ink/50 anim-fade" onClick={() => close.current?.()} />
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className={`sheet-panel relative flex flex-col w-full bg-paper outline-none shadow-2xl ${width} ${shape}`}>
        <div className="md:hidden flex justify-center pt-2" aria-hidden="true"><span className="h-1 w-10 rounded-full bg-grain" /></div>
        <div className={`flex items-center justify-between gap-3 px-5 pt-3 md:pt-5 ${hideTitle ? 'pb-0' : 'pb-3 border-b border-grain'}`}>
          {hideTitle ? <span /> : <h2 className="h3">{title}</h2>}
          <button type="button" onClick={() => close.current?.()} aria-label="Close"
            className="-mr-2 grid place-items-center w-11 h-11 rounded-full hover:bg-oat"><Icon name="close" /></button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
        {footer && <div className="border-t border-grain px-5 py-4 pb-safe bg-paper">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}
