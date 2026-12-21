import styles from './EditorPage.module.css'

export function NotFoundPage() {
  return (
    <div className={styles.notFound}>
      <h1>Page not found</h1>
      <p>This address doesn&apos;t exist in MotionStudio.</p>
      <a href="/">Open the editor</a>
    </div>
  )
}
