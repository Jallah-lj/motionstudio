import { describe, expect, it } from 'vitest'
import { installWay } from '../../src/services/install-app'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15'
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0 Mobile Safari/537.36'

describe('installWay', () => {
  it('gives each phone its own steps', () => {
    expect(installWay(IPHONE, 5, false)).toBe('iphone')
    expect(installWay(ANDROID, 5, false)).toBe('android')
    expect(installWay(ANDROID, 5, true)).toBe('prompt')
  })
  it('sends people out of browsers inside other apps', () => {
    expect(installWay(`${IPHONE} [FBAN/FBIOS;FBAV/500.0]`, 5, false)).toBe('other-browser')
    expect(installWay(ANDROID.replace('Pixel 9', 'Pixel 9; wv') + ' [FB_IAB/FB4A;FBAV/500.0]', 5, true)).toBe('other-browser')
    expect(installWay(`${IPHONE} Instagram 400.0`, 5, false)).toBe('other-browser')
  })
  it('tells iPads from Macs', () => {
    expect(installWay(MAC, 5, false)).toBe('iphone')
    expect(installWay(MAC, 0, false)).toBeNull()
  })
})
