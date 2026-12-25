import { useRef, useState } from 'react'
import { FONTS } from '../../engine/text-styles'
import { IMAGE_ACCEPT_ATTRIBUTE } from '../../services/image-import'
import { brandFontPatches, createBrandText, fontLabel, importLogo, logoBounds } from '../../services/brand'
import { MAX_BRAND_COLORS, MAX_BRAND_NAME, useBrandStore } from '../../stores/brand-store'
import type { Brand } from '../../stores/brand-store'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { Icons } from '../icons'
import styles from './BrandPanel.module.css'

/** Suggested when a colour is added, so a new brand starts with a palette that works. */
const SUGGESTED = ['#d4af37', '#111114', '#ffffff', '#8a6d1f', '#c0392b', '#1f6f54', '#1d4e89', '#f2e6c4']

/** Runs an action that adds something to the video and selects it, reporting anything that goes wrong. */
export type AddAction = (action: () => string[]) => void

/** The user's logo, colours and fonts, ready to put on any video. */
export function BrandPanel({ add }: { add: AddAction }) {
  const brand = useBrandStore()
  const notify = useEditorStore((state) => state.notify)
  const inputRef = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)

  const update = (patch: Partial<Brand>) => {
    if (!brand.update(patch)) notify('error', 'This device has no room to remember your brand. Free some space and try again.')
  }
  const chooseLogo = async (file: File) => {
    setReading(true)
    try {
      const result = await importLogo(file)
      if (result.ok) update({ logo: result.asset })
      else notify('error', result.error)
    } catch {
      notify('error', 'The logo could not be read. Try another picture.')
    }
    setReading(false)
  }
  const setColor = (index: number, color: string) => update({ colors: brand.colors.map((each, i) => (i === index ? color.toLowerCase() : each)) })

  const addLogo = () =>
    add(() => {
      const { logo } = brand
      if (!logo) return []
      const store = useProjectStore.getState()
      return [store.addImageLayer({ ...logo, name: 'Logo' }, logoBounds(logo, store.project)).id]
    })
  const addText = (kind: 'title' | 'text') =>
    add(() => {
      const store = useProjectStore.getState()
      return [store.addPreparedLayer(createBrandText(kind, brand, store.project)).id]
    })
  const applyFonts = () => {
    const state = useProjectStore.getState()
    const patches = brandFontPatches(selectActiveScene(state).layers, brand)
    if (patches.size === 0) return void notify('info', 'There is no text to change, or it already uses your fonts.')
    state.updateLayers(patches)
    notify('success', patches.size === 1 ? 'Your font is on 1 text.' : `Your fonts are on ${patches.size} texts.`)
  }

  return (
    <div className={styles.brand} data-testid="brand-panel">
      <div className={styles.preview} aria-hidden="true">
        <div className={styles.mark}>{brand.logo ? <img src={brand.logo.dataUrl} alt="" /> : <Icons.Brand />}</div>
        <p style={{ fontFamily: brand.titleFont }}>{brand.name || 'Your brand'}</p>
        <small style={{ fontFamily: brand.textFont }}>
          {fontLabel(brand.titleFont)}
          {brand.textFont !== brand.titleFont && ` + ${fontLabel(brand.textFont)}`}
        </small>
        {brand.colors.length > 0 && (
          <div className={styles.palette}>
            {brand.colors.map((color, index) => (
              <span key={index} style={{ background: color }} />
            ))}
          </div>
        )}
      </div>

      <label className={styles.field}>
        <span>Name</span>
        <input type="text" value={brand.name} maxLength={MAX_BRAND_NAME} placeholder="Your name or business" onChange={(event) => update({ name: event.target.value })} data-testid="brand-name" />
      </label>

      <section className={styles.field} aria-label="Logo">
        <span>Logo</span>
        <div className={styles.logoRow}>
          <button type="button" className={styles.outline} onClick={() => inputRef.current?.click()} disabled={reading} data-testid="brand-logo">
            <Icons.Upload />
            {reading ? 'Reading…' : brand.logo ? 'Change' : 'Add your logo'}
          </button>
          {brand.logo && (
            <button type="button" className={styles.quiet} onClick={() => update({ logo: null })} data-testid="brand-logo-remove">
              Remove
            </button>
          )}
        </div>
        {!brand.logo && <small className={styles.hint}>A PNG with a see-through background looks best.</small>}
        <input
          ref={inputRef}
          type="file"
          accept={IMAGE_ACCEPT_ATTRIBUTE}
          hidden
          data-testid="brand-logo-input"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void chooseLogo(file)
          }}
        />
      </section>

      <section className={styles.field} aria-label="Colours">
        <span>Colours</span>
        <div className={styles.colors}>
          {brand.colors.map((color, index) => (
            <div key={index} className={styles.color}>
              <input type="color" value={color} aria-label={`Brand colour ${index + 1}`} onChange={(event) => setColor(index, event.target.value)} data-testid="brand-color" />
              <button type="button" onClick={() => update({ colors: brand.colors.filter((_, i) => i !== index) })} aria-label={`Remove brand colour ${index + 1}`}>
                <Icons.Close />
              </button>
            </div>
          ))}
          {brand.colors.length < MAX_BRAND_COLORS && (
            <button
              type="button"
              className={styles.addColor}
              onClick={() => update({ colors: [...brand.colors, SUGGESTED.find((color) => !brand.colors.includes(color)) ?? '#808080'] })}
              aria-label="Add a brand colour"
              data-testid="brand-add-color"
            >
              <Icons.Plus />
            </button>
          )}
        </div>
        <small className={styles.hint}>{brand.colors.length > 0 ? 'Tap one to change it. They appear under every colour setting in the editor.' : 'Add the colours people know you by.'}</small>
      </section>

      {(['titleFont', 'textFont'] as const).map((key) => (
        <label key={key} className={styles.field}>
          <span>{key === 'titleFont' ? 'Title font' : 'Text font'}</span>
          <select value={brand[key]} style={{ fontFamily: brand[key] }} onChange={(event) => update({ [key]: event.target.value })} data-testid={`brand-${key}`}>
            {FONTS.map((font) => (
              <option key={font.label} value={font.family}>
                {font.label}
              </option>
            ))}
          </select>
        </label>
      ))}

      <div className={styles.use}>
        <h3>Put it on this video</h3>
        <button type="button" className={styles.gold} onClick={addLogo} disabled={!brand.logo} data-testid="brand-add-logo">
          <Icons.Image /> Add logo
        </button>
        <div className={styles.pair}>
          <button type="button" className={styles.outline} onClick={() => addText('title')} data-testid="brand-add-title">
            Add title
          </button>
          <button type="button" className={styles.outline} onClick={() => addText('text')} data-testid="brand-add-text">
            Add text
          </button>
        </div>
        <button type="button" className={styles.outline} onClick={applyFonts} data-testid="brand-apply-fonts">
          Use my fonts on all text
        </button>
      </div>
      <p className={styles.hint}>Your brand is kept on this device and works in every project here.</p>
    </div>
  )
}
