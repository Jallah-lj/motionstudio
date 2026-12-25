import type { ImageAsset } from '../../engine/types'

/** Landscapes shown in the style previews until the user adds their own pictures. */
const scene = (id: string, name: string, sky: [string, string, string], sun: { x: number; y: number; r: number; fill: string }, hills: [string, string][]): ImageAsset => ({
  id: `sample-${id}`,
  name,
  mimeType: 'image/png',
  width: 900,
  height: 1400,
  dataUrl: `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1400"><defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="${sky[0]}"/><stop offset=".55" stop-color="${sky[1]}"/><stop offset="1" stop-color="${sky[2]}"/></linearGradient><radialGradient id="g"><stop stop-color="${sun.fill}" stop-opacity=".75"/><stop offset="1" stop-color="${sun.fill}" stop-opacity="0"/></radialGradient></defs><path fill="url(#s)" d="M0 0h900v1400H0z"/><circle cx="${sun.x}" cy="${sun.y}" r="${sun.r * 3.4}" fill="url(#g)"/><circle cx="${sun.x}" cy="${sun.y}" r="${sun.r}" fill="${sun.fill}"/>${hills.map(([fill, d]) => `<path fill="${fill}" d="${d}"/>`).join('')}</svg>`,
  )}`,
})

export const SAMPLE_PICTURES: ImageAsset[] = [
  scene('dunes', 'Dunes', ['#33204a', '#c4553f', '#f6b45c'], { x: 600, y: 600, r: 82, fill: '#ffe7ad' }, [
    ['#8c3f35', 'M0 800C220 690 380 760 560 720S820 640 900 690V1400H0Z'],
    ['#c06a3d', 'M0 960C260 800 420 1000 640 900S840 830 900 850V1400H0Z'],
    ['#5b2a2c', 'M0 1130C200 1010 420 1210 900 1010V1400H0Z'],
  ]),
  scene('peaks', 'Peaks', ['#070d24', '#1d3a63', '#7fa3b8'], { x: 260, y: 360, r: 62, fill: '#f5f1dc' }, [
    ['#35577a', 'M0 860 190 610 330 760 520 480 720 760 820 660 900 740V1400H0Z'],
    ['#dfe9ee', 'M520 480 590 578 548 562 520 600 488 560 456 574Z'],
    ['#16304c', 'M0 1010 210 830 420 1000 640 790 900 1010V1400H0Z'],
    ['#081729', 'M0 1180 300 1040 560 1170 900 1050V1400H0Z'],
  ]),
  scene('sea', 'Sea', ['#0f5c73', '#6fc2bd', '#fbe6bd'], { x: 450, y: 700, r: 96, fill: '#fff6d6' }, [
    ['#0e4a5e', 'M0 800H900V1400H0Z'],
    ['#f3d694', 'M390 830h120l34 30H356Zm-60 66h240l44 34H286Zm-70 78h380l50 40H210Z'],
    ['#09303f', 'M0 1180C200 1120 330 1230 520 1180S800 1110 900 1160V1400H0Z'],
  ]),
  scene('fields', 'Fields', ['#f3a64c', '#f8d489', '#fff1cf'], { x: 330, y: 520, r: 90, fill: '#fffbe9' }, [
    ['#90a35a', 'M0 780C240 680 430 760 900 690V1400H0Z'],
    ['#5c7d3f', 'M0 930C300 810 560 960 900 850V1400H0Z'],
    ['#2c4a2b', 'M0 1120C250 1000 500 1160 900 1030V1400H0Z'],
  ]),
]
