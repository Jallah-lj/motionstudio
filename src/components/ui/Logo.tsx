/** The MotionStudio mark: a gold M on black, the same in both themes. */
export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="#0a0a0a" />
      <rect x=".75" y=".75" width="30.5" height="30.5" rx="6.25" fill="none" stroke="#d4af37" strokeOpacity=".45" strokeWidth="1.5" />
      <path d="M8 22.5V10l8 7.5 8-7.5v12.5" fill="none" stroke="#d4af37" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
