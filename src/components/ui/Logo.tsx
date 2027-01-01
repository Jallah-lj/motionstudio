import { useId } from 'react'

/** The MotionStudio mark: an easing curve between two keyframes, the same in both themes. Keep in step with public/favicon.svg. */
export function Logo({ size = 24 }: { size?: number }) {
  const id = useId()
  return (
    <svg viewBox="0 0 512 512" width={size} height={size} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}k`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1d1d1f" />
          <stop offset="1" stopColor="#070707" />
        </linearGradient>
        <linearGradient id={`${id}g`} gradientUnits="userSpaceOnUse" x1="110" y1="380" x2="400" y2="130">
          <stop offset="0" stopColor="#9a7413" />
          <stop offset=".5" stopColor="#d4af37" />
          <stop offset="1" stopColor="#f6e08a" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="116" fill={`url(#${id}k)`} />
      <rect x="5" y="5" width="502" height="502" rx="111" fill="none" stroke="#d4af37" strokeOpacity=".38" strokeWidth="6" />
      <path d="M128 372H262M250 140H384" stroke="#fff" strokeOpacity=".22" strokeWidth="10" strokeLinecap="round" />
      <path d="M128 372C250 372 262 140 384 140" fill="none" stroke={`url(#${id}g)`} strokeWidth="50" strokeLinecap="round" />
      <path d="M128 324l48 48-48 48-48-48zM384 92l48 48-48 48-48-48z" fill="#fff" stroke="#fff" strokeWidth="10" strokeLinejoin="round" />
    </svg>
  )
}

/** The curve of the mark alone, in the colour of the words around it. It stands for Motion AI. */
export function Curve({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="68 80 376 352" width={size} height={size} aria-hidden="true">
      <path d="M128 372C250 372 262 140 384 140" fill="none" stroke="currentColor" strokeWidth="32" />
      <path d="M128 318l54 54-54 54-54-54zM384 86l54 54-54 54-54-54z" fill="currentColor" />
    </svg>
  )
}
