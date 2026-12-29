import { useState } from 'react'
import Icon from './Icon'

// A missing or broken photo shows a quiet armchair mark instead of a blank hole.
export default function Img({ src, alt = '', className = '', ...rest }) {
  const [bad, setBad] = useState(false)
  if (!src || bad) {
    return (
      <div role="img" aria-label={alt} className={`${className} bg-oat text-grain grid place-items-center`}>
        <Icon name="armchair" size={40} strokeWidth={1.2} />
      </div>
    )
  }
  return <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setBad(true)} className={className} {...rest} />
}
