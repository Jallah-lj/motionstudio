import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { sendPasswordReset, signIn, signUp } from '../../services/cloud/cloud-session'
import { useAuthStore } from '../../stores/auth-store'
import { useEditorStore } from '../../stores/editor-store'
import { Icons } from '../icons'
import styles from './AuthDialog.module.css'

type Mode = 'sign-in' | 'sign-up' | 'reset'

const TITLES: Record<Mode, string> = {
  'sign-in': 'Sign in to MotionStudio',
  'sign-up': 'Create your account',
  reset: 'Reset your password',
}

/**
 * Email/password sign-in, sign-up and password reset.
 * Credentials go straight to the auth provider; nothing is stored by the app.
 */
export function AuthDialog() {
  const open = useAuthStore((state) => state.authDialogOpen)
  // Mounting the content only while open gives every opening a fresh form.
  return open ? <AuthDialogContent /> : null
}

function AuthDialogContent() {
  const status = useAuthStore((state) => state.status)
  const close = useAuthStore((state) => state.closeAuthDialog)
  const [mode, setModeState] = useState<Mode>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [resetSent, setResetSent] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)

  const setMode = (next: Mode) => {
    setModeState(next)
    setError(null)
    setResetSent(false)
    setPassword('')
    requestAnimationFrame(() => emailRef.current?.focus())
  }

  useEffect(() => {
    requestAnimationFrame(() => emailRef.current?.focus())
  }, [])

  // Close automatically once signed in.
  useEffect(() => {
    if (status === 'signed-in') close()
  }, [status, close])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    if (mode === 'reset') {
      const failure = await sendPasswordReset(email)
      setBusy(false)
      if (failure) setError(failure)
      else setResetSent(true)
      return
    }
    const failure = mode === 'sign-in' ? await signIn(email, password) : await signUp(email, password)
    setBusy(false)
    if (failure) setError(failure)
    else {
      setPassword('')
      useEditorStore.getState().notify('success', mode === 'sign-in' ? 'Signed in. Your projects now sync to the cloud.' : 'Account created. Your projects now sync to the cloud.')
    }
  }

  return (
    <div
      className={styles.backdrop}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="auth-title" data-testid="auth-dialog"
        onKeyDown={(event) => {
          if (event.key === 'Escape') close()
          event.stopPropagation()
        }}
      >
        <header className={styles.header}>
          <h2 id="auth-title" className={styles.title}>
            {TITLES[mode]}
          </h2>
          <button type="button" className={styles.close} onClick={close} aria-label="Close">
            <Icons.Close />
          </button>
        </header>
        <p className={styles.lead}>
          {mode === 'reset'
            ? 'Enter your account email and we will send you a reset link.'
            : 'Save your projects to your account and open them on any device. Without an account, projects are saved in this browser only.'}
        </p>
        <form className={styles.form} onSubmit={(event) => void handleSubmit(event)} noValidate>
          <label className={styles.field}>
            <span>Email</span>
            <input
              ref={emailRef}
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              data-testid="auth-email"
            />
          </label>
          {mode !== 'reset' && (
            <label className={styles.field}>
              <span>Password</span>
              <input
                type="password"
                autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
                required
                minLength={6}
                maxLength={128}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                data-testid="auth-password"
              />
            </label>
          )}
          {error && (
            <div className={styles.error} role="alert" data-testid="auth-error">
              {error}
            </div>
          )}
          {resetSent && <div className={styles.success}>If an account exists for that email, a reset link is on its way.</div>}
          <button type="submit" className={styles.submit} disabled={busy} data-testid="auth-submit">
            {busy ? 'Please wait…' : mode === 'sign-in' ? 'Sign in' : mode === 'sign-up' ? 'Create account' : 'Send reset link'}
          </button>
        </form>
        <footer className={styles.footer}>
          {mode === 'sign-in' && (
            <>
              <button type="button" className={styles.link} onClick={() => setMode('sign-up')} data-testid="auth-mode-sign-up">
                Create an account
              </button>
              <button type="button" className={styles.link} onClick={() => setMode('reset')}>
                Forgot password?
              </button>
            </>
          )}
          {mode !== 'sign-in' && (
            <button type="button" className={styles.link} onClick={() => setMode('sign-in')}>
              Back to sign in
            </button>
          )}
        </footer>
      </div>
    </div>
  )
}
