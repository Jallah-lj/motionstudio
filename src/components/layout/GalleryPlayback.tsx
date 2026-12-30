import { Pause, Play } from 'lucide-react'
import { setGalleryPlayback, useGalleryPlayback } from './gallery-playback'
import styles from './WelcomeDialog.module.css'

export function GalleryPlayback() {
  const playing = useGalleryPlayback()
  const Icon = playing ? Pause : Play
  return (
    <button className={styles.playback} type="button" onClick={() => setGalleryPlayback(!playing)}>
      <Icon size={13} fill="currentColor" />{playing ? 'Pause previews' : 'Play previews'}
    </button>
  )
}
