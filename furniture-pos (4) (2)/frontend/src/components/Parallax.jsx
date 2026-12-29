import { useEffect, useRef } from 'react'

/**
 * Moves its children at a different speed from the page while it is on screen.
 *   speed > 0  drifts slower than the page (a background layer)
 *   speed < 0  drifts faster (a foreground layer)
 * `limit` caps the shift as a fraction of the parent's height (axis "y") or width (axis "x"),
 * so an oversized background image never runs out of picture.
 * Does nothing when the visitor prefers reduced motion.
 */
export default function Parallax({ speed = 0.25, axis = 'y', limit = 0.15, className = '', style, children }) {
  const ref = useRef(null)

  useEffect(() => {
    const el = ref.current
    const parent = el?.parentElement
    if (!el || !parent || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    let visible = true
    const update = () => {
      raf = 0
      const r = parent.getBoundingClientRect()
      const centre = r.top + r.height / 2 - innerHeight / 2
      const cap = (axis === 'y' ? r.height : r.width) * limit
      const shift = Math.max(-cap, Math.min(cap, -centre * speed))
      el.style.transform = axis === 'y' ? `translate3d(0, ${shift.toFixed(1)}px, 0)` : `translate3d(${shift.toFixed(1)}px, 0, 0)`
    }
    const tick = () => { if (visible && !raf) raf = requestAnimationFrame(update) }
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; tick() }, { rootMargin: '100px' })
    io.observe(parent)
    addEventListener('scroll', tick, { passive: true })
    addEventListener('resize', tick)
    update()
    return () => { io.disconnect(); removeEventListener('scroll', tick); removeEventListener('resize', tick); cancelAnimationFrame(raf) }
  }, [speed, axis, limit])

  return <div ref={ref} className={`will-change-transform ${className}`} style={style}>{children}</div>
}
