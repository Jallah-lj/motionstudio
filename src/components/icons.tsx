import type { SVGProps } from 'react'

/** Minimal inline icon set (no icon dependency). All icons are 16x16, stroke-based, currentColor. */
type IconProps = SVGProps<SVGSVGElement>

function Icon({ children, ...props }: IconProps) {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  )
}

export const Icons = {
  Select: (p: IconProps) => (
    <Icon {...p}>
      <path d="M3.5 2.5 12 8.2l-3.9.7 2.2 4.3-1.6.8-2.2-4.3-2.9 2.6z" fill="currentColor" stroke="none" />
    </Icon>
  ),
  Rectangle: (p: IconProps) => (
    <Icon {...p}>
      <rect x="2.5" y="3.5" width="11" height="9" rx="1" />
    </Icon>
  ),
  Circle: (p: IconProps) => (
    <Icon {...p}>
      <circle cx="8" cy="8" r="5.5" />
    </Icon>
  ),
  Text: (p: IconProps) => (
    <Icon {...p}>
      <path d="M3 4V3h10v1M8 3v10M6 13h4" />
    </Icon>
  ),
  Image: (p: IconProps) => (
    <Icon {...p}>
      <rect x="2.5" y="3" width="11" height="10" rx="1" />
      <circle cx="6" cy="6.5" r="1.2" />
      <path d="m3 12 3.5-3.5 2.5 2.5 1.5-1.5L13 12" />
    </Icon>
  ),
  Undo: (p: IconProps) => (
    <Icon {...p}>
      <path d="M5.5 4 2.5 7l3 3" />
      <path d="M2.5 7h7a3.5 3.5 0 0 1 0 7H7" />
    </Icon>
  ),
  Redo: (p: IconProps) => (
    <Icon {...p}>
      <path d="m10.5 4 3 3-3 3" />
      <path d="M13.5 7h-7a3.5 3.5 0 0 0 0 7H9" />
    </Icon>
  ),
  Play: (p: IconProps) => (
    <Icon {...p}>
      <path d="M5 3.5v9l7-4.5z" fill="currentColor" />
    </Icon>
  ),
  Pause: (p: IconProps) => (
    <Icon {...p}>
      <path d="M5.5 3.5v9M10.5 3.5v9" strokeWidth={2} />
    </Icon>
  ),
  Stop: (p: IconProps) => (
    <Icon {...p}>
      <rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor" />
    </Icon>
  ),
  SkipBack: (p: IconProps) => (
    <Icon {...p}>
      <path d="M4 3.5v9M12 3.5v9L6 8z" />
    </Icon>
  ),
  Plus: (p: IconProps) => (
    <Icon {...p}>
      <path d="M8 3v10M3 8h10" />
    </Icon>
  ),
  Minus: (p: IconProps) => (
    <Icon {...p}>
      <path d="M3 8h10" />
    </Icon>
  ),
  Fit: (p: IconProps) => (
    <Icon {...p}>
      <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
    </Icon>
  ),
  Eye: (p: IconProps) => (
    <Icon {...p}>
      <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" />
      <circle cx="8" cy="8" r="2" />
    </Icon>
  ),
  EyeOff: (p: IconProps) => (
    <Icon {...p}>
      <path d="M2 2l12 12M6.6 4c.5-.3 1-.5 1.4-.5 4 0 6.5 4.5 6.5 4.5s-.6 1.1-1.7 2.3M4.2 5.4C2.6 6.6 1.5 8 1.5 8S4 12.5 8 12.5c1 0 1.9-.3 2.7-.7" />
    </Icon>
  ),
  Lock: (p: IconProps) => (
    <Icon {...p}>
      <rect x="3.5" y="7" width="9" height="6.5" rx="1" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </Icon>
  ),
  Unlock: (p: IconProps) => (
    <Icon {...p}>
      <rect x="3.5" y="7" width="9" height="6.5" rx="1" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 4.8-1" />
    </Icon>
  ),
  Trash: (p: IconProps) => (
    <Icon {...p}>
      <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 9h5.8l.6-9" />
    </Icon>
  ),
  ChevronUp: (p: IconProps) => (
    <Icon {...p}>
      <path d="m4 10 4-4 4 4" />
    </Icon>
  ),
  ChevronDown: (p: IconProps) => (
    <Icon {...p}>
      <path d="m4 6 4 4 4-4" />
    </Icon>
  ),
  Save: (p: IconProps) => (
    <Icon {...p}>
      <path d="M3 2.5h8l2.5 2.5v8.5h-11v-11z" />
      <path d="M5 2.5v3h5v-3M5 13.5V9.5h6v4" />
    </Icon>
  ),
  File: (p: IconProps) => (
    <Icon {...p}>
      <path d="M4 1.5h5l3 3v10H4z" />
      <path d="M9 1.5v3h3M8 7.5v4M6 9.5h4" />
    </Icon>
  ),
  Menu: (p: IconProps) => (
    <Icon {...p}>
      <path d="M2.5 4h11M2.5 8h11M2.5 12h11" />
    </Icon>
  ),
  Panel: (p: IconProps) => (
    <Icon {...p}>
      <rect x="2" y="2.5" width="12" height="11" rx="1" />
      <path d="M10 2.5v11" />
    </Icon>
  ),
  Magnet: (p: IconProps) => (
    <Icon {...p}>
      <path d="M3.5 3v5a4.5 4.5 0 0 0 9 0V3h-3v5a1.5 1.5 0 0 1-3 0V3z" />
      <path d="M3.5 5.5h3M9.5 5.5h3" />
    </Icon>
  ),
  Diamond: (p: IconProps) => (
    <Icon {...p}>
      <path d="M8 2.5 13.5 8 8 13.5 2.5 8z" />
    </Icon>
  ),
  DiamondFilled: (p: IconProps) => (
    <Icon {...p}>
      <path d="M8 2.5 13.5 8 8 13.5 2.5 8z" fill="currentColor" />
    </Icon>
  ),
  Duplicate: (p: IconProps) => (
    <Icon {...p}>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1" />
      <path d="M10.5 3.5v-1h-8v8h1" />
    </Icon>
  ),
  ChevronRight: (p: IconProps) => (
    <Icon {...p}>
      <path d="m6 4 4 4-4 4" />
    </Icon>
  ),
  Download: (p: IconProps) => (
    <Icon {...p}>
      <path d="M8 2.5v7.5M4.8 7 8 10.2 11.2 7M3 12.5h10" />
    </Icon>
  ),
  Link: (p: IconProps) => (
    <Icon {...p}>
      <path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2.1-2.1a2.6 2.6 0 0 0-3.7-3.7l-.6.6" />
      <path d="M9.2 6.8a2.6 2.6 0 0 0-3.7 0L3.4 8.9a2.6 2.6 0 0 0 3.7 3.7l.6-.6" />
    </Icon>
  ),
  Cloud: (p: IconProps) => (
    <Icon {...p}>
      <path d="M4.5 12.5h7a3 3 0 0 0 .4-5.97A4 4 0 0 0 4.2 7.6 2.5 2.5 0 0 0 4.5 12.5z" />
    </Icon>
  ),
  User: (p: IconProps) => (
    <Icon {...p}>
      <circle cx="8" cy="5.5" r="2.5" />
      <path d="M3 13.5c.6-2.4 2.6-3.7 5-3.7s4.4 1.3 5 3.7" />
    </Icon>
  ),
  Group: (p: IconProps) => (
    <Icon {...p}>
      <rect x="4" y="4" width="5" height="5" rx="0.5" />
      <rect x="7" y="7" width="5" height="5" rx="0.5" />
      <path d="M1.5 3.5v-2h2M12.5 1.5h2v2M14.5 12.5v2h-2M3.5 14.5h-2v-2" />
    </Icon>
  ),
  Onion: (p: IconProps) => (
    <Icon {...p}>
      <circle cx="10" cy="8" r="4" />
      <path d="M7.2 4.1a4 4 0 1 0 0 7.8" strokeDasharray="1.5 2" />
    </Icon>
  ),
  Curve: (p: IconProps) => (
    <Icon {...p}>
      <path d="M2.5 13C9 13 7 3 13.5 3" />
    </Icon>
  ),
  Close: (p: IconProps) => (
    <Icon {...p}>
      <path d="m4 4 8 8M12 4l-8 8" />
    </Icon>
  ),
  Library: (p: IconProps) => (
    <Icon {...p}>
      <path d="M8 2.5 9.4 6.6 13.5 8 9.4 9.4 8 13.5 6.6 9.4 2.5 8l4.1-1.4z" />
    </Icon>
  ),
  Sound: (p: IconProps) => (
    <Icon {...p}>
      <path d="M2.5 6.2v3.6H5L8.5 13V3L5 6.2zM11 5.8a3 3 0 0 1 0 4.4M12.8 4a5.6 5.6 0 0 1 0 8" />
    </Icon>
  ),
  SoundOff: (p: IconProps) => (
    <Icon {...p}>
      <path d="M2.5 6.2v3.6H5L8.5 13V3L5 6.2zM11 6.2l3 3.6M14 6.2l-3 3.6" />
    </Icon>
  ),
  Scissors: (p: IconProps) => (
    <Icon {...p}>
      <circle cx="4.5" cy="4.5" r="1.8" />
      <circle cx="4.5" cy="11.5" r="1.8" />
      <path d="M6 5.6 13.5 11M6 10.4 13.5 5" />
    </Icon>
  ),
}
