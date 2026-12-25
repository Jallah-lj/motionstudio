import type { ReactNode } from 'react'
import type { InstallWay } from '../../services/install-app'
import styles from './InstallDialog.module.css'

/** Simplified drawings of the phone's own screens, with a ring around the place to tap. */

const W = 150
const H = 104

function Picture({ tap: [x, y, width = 26, height = 26], children }: { tap: [centreX: number, centreY: number, width?: number, height?: number]; children: ReactNode }) {
  const mark = { x: x - width / 2, y: y - height / 2, width, height, rx: height / 2 }
  return (
    <svg className={styles.picture} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      {children}
      <rect className={styles.pulse} {...mark} />
      <rect className={styles.ring} {...mark} />
    </svg>
  )
}

/** Faint shapes that stand for the page behind. */
const Page = ({ y = 0 }: { y?: number }) => (
  <g className={styles.page}>
    <rect x={14} y={y + 12} width={122} height={20} rx={5} />
    <rect x={14} y={y + 38} width={57} height={24} rx={5} />
    <rect x={79} y={y + 38} width={57} height={24} rx={5} />
  </g>
)

const Dots = ({ x, y, upright }: { x: number; y: number; upright?: boolean }) => (
  <g className={styles.ink}>
    {[-5, 0, 5].map((offset) => (
      <circle key={offset} cx={upright ? x : x + offset} cy={upright ? y + offset : y} r={1.7} />
    ))}
  </g>
)

const App = ({ x, y, size }: { x: number; y: number; size: number }) => <image href="/favicon.svg" x={x} y={y} width={size} height={size} />

/** A list of choices with the right one highlighted. */
const Choices = ({ x, y, width, items }: { x: number; y: number; width: number; items: string[] }) => (
  <g>
    <rect className={styles.panel} x={x} y={y} width={width} height={items.length * 24 + 6} rx={8} />
    {items.map((item, index) => (
      <g key={item}>
        {index === items.length - 1 && <rect className={styles.chosen} x={x + 3} y={y + 3 + index * 24} width={width - 6} height={24} rx={6} />}
        <text x={x + 9} y={y + 19 + index * 24} fontSize={9.5} fontWeight={index === items.length - 1 ? 700 : 400}>
          {item}
        </text>
      </g>
    ))}
  </g>
)

const AddressBar = ({ children }: { children: ReactNode }) => (
  <g>
    <rect className={styles.panel} x={0} y={0} width={W} height={30} />
    <rect className={styles.field} x={10} y={6} width={104} height={18} rx={9} />
    <text x={18} y={18.5} fontSize={8}>
      motionstudio…
    </text>
    {children}
  </g>
)

const PICTURES: Record<Exclude<InstallWay, 'prompt'>, ReactNode[]> = {
  iphone: [
    <Picture tap={[75, 86]}>
      <Page y={-14} />
      <rect className={styles.panel} x={0} y={50} width={W} height={54} />
      <rect className={styles.field} x={14} y={55} width={122} height={14} rx={6} />
      <text x={75} y={65} fontSize={8} textAnchor="middle">
        motionstudio…
      </text>
      <path className={styles.line} d="M22 81l-5 5 5 5M124 81h9v10h-9z" />
      <path className={styles.line} d="M71 83h-2.500v10h13V83H79M75 88V77M71.5 80.500L75 77l3.5 3.5" />
    </Picture>,
    <Picture tap={[130, 80]}>
      <Page y={-22} />
      <Choices x={6} y={17} width={138} items={['Copy', 'Add Bookmark', 'Add to Home Screen']} />
      <path className={styles.line} d="M125 75h10v10h-10zM130 77.500v5M127.5 80h5" />
    </Picture>,
    <Picture tap={[129, 26]}>
      <rect className={styles.panel} x={0} y={10} width={W} height={H} rx={12} />
      <text x={10} y={29} fontSize={9}>
        Cancel
      </text>
      <text x={129} y={29} textAnchor="middle" fontWeight={700}>
        Add
      </text>
      <rect className={styles.field} x={10} y={48} width={130} height={42} rx={8} />
      <App x={17} y={54} size={30} />
      <text x={54} y={73} fontWeight={700}>
        MotionStudio
      </text>
    </Picture>,
  ],
  android: [
    <Picture tap={[134, 15]}>
      <Page y={30} />
      <AddressBar>
        <Dots x={134} y={15} upright />
      </AddressBar>
    </Picture>,
    <Picture tap={[130, 80]}>
      <Page />
      <Choices x={6} y={17} width={138} items={['New tab', 'Bookmarks', 'Add to Home screen']} />
    </Picture>,
    <Picture tap={[118, 86, 56, 28]}>
      <rect className={styles.panel} x={0} y={8} width={W} height={H} rx={14} />
      <text x={12} y={27} fontWeight={700}>
        Install app
      </text>
      <App x={12} y={36} size={28} />
      <text x={48} y={54}>MotionStudio</text>
      <rect className={styles.gold} x={94} y={76} width={48} height={20} rx={10} />
      <text className={styles.onGold} x={118} y={89.5} textAnchor="middle" fontWeight={700}>
        Install
      </text>
    </Picture>,
  ],
  'other-browser': [
    <Picture tap={[132, 15]}>
      <Page y={30} />
      <AddressBar>
        <Dots x={132} y={15} />
      </AddressBar>
    </Picture>,
    <Picture tap={[130, 80]}>
      <Page />
      <Choices x={6} y={17} width={138} items={['Copy link', 'Share', 'Open in browser']} />
    </Picture>,
    <Picture tap={[121.5, 52, 44, 27]}>
      <rect className={styles.panel} x={6} y={28} width={138} height={48} rx={9} />
      <App x={13} y={38} size={28} />
      <text x={45} y={55} fontSize={8} fontWeight={700}>
        Get the app
      </text>
      <rect className={styles.gold} x={103} y={42} width={37} height={20} rx={7} />
      <text className={styles.onGold} x={121.5} y={55} fontSize={9} textAnchor="middle" fontWeight={700}>
        Install
      </text>
    </Picture>,
  ],
}

export function InstallPicture({ way, step }: { way: Exclude<InstallWay, 'prompt'>; step: number }) {
  return PICTURES[way][step]
}
