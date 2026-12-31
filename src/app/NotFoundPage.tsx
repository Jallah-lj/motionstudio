import { useEffect } from 'react'
import styles from './EditorPage.module.css'

export function NotFoundPage() {
  // Every address answers with the app, so search engines are told here that this one is nothing.
  useEffect(() => {
    const robots = Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' })
    document.head.append(robots)
    return () => robots.remove()
  }, [])
  return (
    <div className={styles.notFound}>
      <h1>Page not found</h1>
      <p>This address doesn&apos;t exist in MotionStudio.</p>
      <a href="/">Open the editor</a>
    </div>
  )
}
