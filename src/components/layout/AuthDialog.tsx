import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'
import { isGoogleSignInAvailable, sendPasswordReset, signIn, signInWithGoogle, signUp } from '../../services/cloud/cloud-session'
import { useAuthStore } from '../../stores/auth-store'
import { useEditorStore } from '../../stores/editor-store'
import { getDesktop } from '../../services/desktop'
import { Icons } from '../icons'
import { MIN_PASSWORD, passwordStrength } from './password-strength'
import styles from './AuthDialog.module.css'

type Mode = 'sign-in' | 'sign-up' | 'reset'

const COPY: Record<Mode, { title: string; lead: string; submit: string; busy: string }> = {
  'sign-in': {
    title: 'Welcome back',
    lead: 'Sign in to sync your projects and pick up where you left off.',
    submit: 'Sign in',
    busy: 'Signing in…',
  },
  'sign-up': {
    title: 'Create your account',
    lead: 'Free. Your projects follow you to every device.',
    submit: 'Create account',
    busy: 'Creating account…',
  },
  reset: {
    title: 'Reset your password',
    lead: 'Enter the email you signed up with and we’ll send you a reset link.',
    submit: 'Send reset link',
    busy: 'Sending…',
  },
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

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
  const [showPassword, setShowPassword] = useState(false)
  const [capsLock, setCapsLock] = useState(false)
  const [emailTouched, setEmailTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [resetSent, setResetSent] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const ids = useId()

  const emailValid = EMAIL_PATTERN.test(email.trim())
  const emailInvalid = emailTouched && email.length > 0 && !emailValid
  const strength = passwordStrength(password)
  const copy = COPY[mode]

  const setMode = (next: Mode) => {
    setModeState(next)
    setError(null)
    setResetSent(false)
    setPassword('')
    setShowPassword(false)
  }

  // On open and on every mode switch, focus the next useful field right after
  // the render commits. (A deferred focus could land mid-typing and send keys
  // to the wrong field.) The typed email is kept, so skip to the password.
  useEffect(() => {
    const hasEmail = EMAIL_PATTERN.test(emailRef.current?.value.trim() ?? '')
    const target = hasEmail && mode !== 'reset' ? passwordRef.current : emailRef.current
    target?.focus()
  }, [mode])

  // Close automatically once signed in.
  useEffect(() => {
    if (status === 'signed-in') close()
  }, [status, close])

  // Escape closes the dialog wherever focus is (e.g. after the clicked button unmounts).
  // Capture phase, so editor shortcuts never see it while the dialog is open.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      if (!busy) close()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [busy, close])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setEmailTouched(true)
    // Validate locally first so obviously wrong input never reaches the provider.
    if (!emailValid) {
      setError('Enter a valid email address.')
      emailRef.current?.focus()
      return
    }
    if (mode !== 'reset' && password.length < MIN_PASSWORD) {
      setError(mode === 'sign-up' ? `Use at least ${MIN_PASSWORD} characters for your password.` : 'Enter your password.')
      passwordRef.current?.focus()
      return
    }
    setBusy(true)
    setError(null)
    const address = email.trim()
    if (mode === 'reset') {
      const failure = await sendPasswordReset(address)
      setBusy(false)
      if (failure) setError(failure)
      else setResetSent(true)
      return
    }
    const failure = mode === 'sign-in' ? await signIn(address, password) : await signUp(address, password)
    setBusy(false)
    if (failure) setError(failure)
    else {
      setPassword('')
      useEditorStore
        .getState()
        .notify('success', mode === 'sign-in' ? 'Signed in. Your projects now sync to the cloud.' : 'Account created. Your projects now sync to the cloud.')
    }
  }

  const handleGoogle = async () => {
    setBusy(true)
    setError(null)
    const failure = await signInWithGoogle()
    setBusy(false)
    if (failure) setError(failure)
    else useEditorStore.getState().notify('success', 'Signed in. Your projects now sync to the cloud.')
  }

  const trackCapsLock = (event: ReactKeyboardEvent<HTMLInputElement>) => setCapsLock(event.getModifierState('CapsLock'))

  return (
    <div
      className={styles.backdrop}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && !busy) close()
      }}
    >
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${ids}-title`}
        aria-describedby={`${ids}-lead`}
        data-testid="auth-dialog"
        onKeyDown={(event) => event.stopPropagation()}
      >
        <Showcase />

        <section className={styles.panel}>
          <button type="button" className={styles.close} onClick={close} aria-label="Close" disabled={busy}>
            <Icons.Close />
          </button>

          {mode === 'reset' ? (
            <button type="button" className={styles.back} onClick={() => setMode('sign-in')}>
              <ArrowLeftIcon /> Back to sign in
            </button>
          ) : (
            <div className={styles.tabs} role="tablist" aria-label="Account">
              <span className={styles.tabThumb} data-mode={mode} aria-hidden="true" />
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'sign-in'}
                className={styles.tab}
                onClick={() => mode !== 'sign-in' && setMode('sign-in')}
                data-testid="auth-mode-sign-in"
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'sign-up'}
                className={styles.tab}
                onClick={() => mode !== 'sign-up' && setMode('sign-up')}
                data-testid="auth-mode-sign-up"
              >
                Create account
              </button>
            </div>
          )}

          <header className={styles.heading} key={mode}>
            <h2 id={`${ids}-title`} className={styles.title}>
              {copy.title}
            </h2>
            <p id={`${ids}-lead`} className={styles.lead}>
              {copy.lead}
            </p>
          </header>

          {resetSent ? (
            <div className={styles.sent} role="status" data-testid="auth-reset-sent">
              <span className={styles.sentIcon}>
                <MailIcon />
              </span>
              <strong>Check your inbox</strong>
              <p>
                If an account exists for <b>{email.trim()}</b>, a reset link is on its way. It can take a minute and may land in spam.
              </p>
              <button type="button" className={styles.submit} onClick={() => setMode('sign-in')}>
                Back to sign in
              </button>
            </div>
          ) : (
            <form className={styles.form} onSubmit={(event) => void handleSubmit(event)} noValidate>
              <Field
                id={`${ids}-email`}
                label="Email"
                icon={<MailIcon />}
                invalid={emailInvalid}
                valid={emailValid}
                hint={emailInvalid ? 'That doesn’t look like an email address.' : undefined}
              >
                <input
                  ref={emailRef}
                  id={`${ids}-email`}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="off"
                  spellCheck={false}
                  required
                  maxLength={254}
                  placeholder="you@studio.com"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value)
                    if (error) setError(null)
                  }}
                  onBlur={() => setEmailTouched(true)}
                  aria-invalid={emailInvalid}
                  data-testid="auth-email"
                />
              </Field>

              {mode !== 'reset' && (
                <Field
                  id={`${ids}-password`}
                  label="Password"
                  icon={<LockIcon />}
                  aside={
                    mode === 'sign-in' ? (
                      <button type="button" className={styles.inlineLink} onClick={() => setMode('reset')}>
                        Forgot password?
                      </button>
                    ) : undefined
                  }
                  hint={capsLock ? 'Caps Lock is on' : undefined}
                  hintTone="warning"
                >
                  <input
                    ref={passwordRef}
                    id={`${ids}-password`}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
                    required
                    minLength={MIN_PASSWORD}
                    maxLength={128}
                    placeholder={mode === 'sign-up' ? `At least ${MIN_PASSWORD} characters` : 'Your password'}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value)
                      if (error) setError(null)
                    }}
                    onKeyDown={trackCapsLock}
                    onKeyUp={trackCapsLock}
                    onBlur={() => setCapsLock(false)}
                    data-testid="auth-password"
                  />
                  <button
                    type="button"
                    className={styles.reveal}
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    data-testid="auth-reveal"
                  >
                    {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                  </button>
                </Field>
              )}

              {mode === 'sign-up' && password.length > 0 && (
                <div className={styles.strength} data-score={strength.score} aria-live="polite" data-testid="auth-strength">
                  <div className={styles.strengthBars} aria-hidden="true">
                    {[1, 2, 3, 4].map((bar) => (
                      <span key={bar} data-on={strength.score >= bar} />
                    ))}
                  </div>
                  <span className={styles.strengthLabel}>{strength.label}</span>
                </div>
              )}

              {error && (
                <div className={styles.error} role="alert" data-testid="auth-error">
                  <AlertIcon />
                  <span>{error}</span>
                </div>
              )}

              <button type="submit" className={styles.submit} disabled={busy} aria-busy={busy} data-testid="auth-submit">
                {busy && <span className={styles.spinner} aria-hidden="true" />}
                {busy ? copy.busy : copy.submit}
              </button>

              {mode === 'sign-up' && (
                <p className={styles.fineprint}>
                  We’ll email you a link to verify your address. Your email is only used for your account. MotionStudio never sees or stores your password.
                </p>
              )}
            </form>
          )}

          <footer className={styles.footer}>
            <span className={styles.divider}>
              <span>or</span>
            </span>
            {mode !== 'reset' && isGoogleSignInAvailable() && (
              <button type="button" className={styles.google} onClick={() => void handleGoogle()} disabled={busy} data-testid="auth-google">
                <GoogleIcon />
                Continue with Google
              </button>
            )}
            <button type="button" className={styles.guest} onClick={close} disabled={busy} data-testid="auth-guest">
              Continue without an account
            </button>
            {getDesktop() && <p className={styles.note}>Signed up with Google? Use “Forgot password?” to set a password for this app.</p>}
            <p className={styles.note}>Without an account, projects are saved on this device only.</p>
          </footer>
        </section>
      </div>
    </div>
  )
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 18 18" width="16" height="16" aria-hidden="true">
      <path fill="#4285f4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
      <path fill="#34a853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
      <path fill="#fbbc05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1z" />
      <path fill="#ea4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
    </svg>
  )
}

interface FieldProps {
  id: string
  label: string
  icon: ReactNode
  aside?: ReactNode
  hint?: string
  hintTone?: 'error' | 'warning'
  invalid?: boolean
  valid?: boolean
  children: ReactNode
}

function Field({ id, label, icon, aside, hint, hintTone = 'error', invalid, valid, children }: FieldProps) {
  return (
    <div className={styles.field}>
      <div className={styles.fieldTop}>
        <label htmlFor={id}>{label}</label>
        {aside}
      </div>
      <div className={styles.control} data-invalid={invalid || undefined}>
        <span className={styles.fieldIcon} aria-hidden="true">
          {icon}
        </span>
        {children}
        {valid && !invalid && (
          <span className={styles.validMark} aria-hidden="true">
            <CheckIcon />
          </span>
        )}
      </div>
      {hint && (
        <span className={styles.hint} data-tone={hintTone} role={hintTone === 'warning' ? 'status' : undefined}>
          {hint}
        </span>
      )}
    </div>
  )
}

const KEYFRAME_ROWS: { name: string; keys: number[] }[] = [
  { name: 'Circle', keys: [6, 48, 92] },
  { name: 'Square', keys: [18, 70] },
  { name: 'Title', keys: [30, 58, 86] },
]

/**
 * Decorative brand panel: a tiny motion scene loops while a playhead sweeps a
 * keyframe timeline — the product in miniature. Pure CSS/SVG, hidden from
 * assistive tech, and still for users who prefer reduced motion.
 */
function Showcase() {
  const [animate] = useState(() => typeof window === 'undefined' || !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  return (
    <aside className={styles.showcase} aria-hidden="true">
      <div className={styles.brand}>
        <svg viewBox="0 0 32 32" width="26" height="26">
          <rect width="32" height="32" rx="8" fill="rgba(255,255,255,0.08)" />
          <path d="M7 23V9l9 8 9-8v14" fill="none" stroke="#7fb0ff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        MotionStudio
      </div>

      <div className={styles.stage}>
        <MotionScene animate={animate} />
      </div>

      <div className={styles.timeline}>
        {KEYFRAME_ROWS.map((row) => (
          <div key={row.name} className={styles.track}>
            <span className={styles.trackName}>{row.name}</span>
            <span className={styles.trackLane}>
              {row.keys.map((at) => (
                <i key={at} className={styles.key} style={{ left: `${at}%` }} />
              ))}
              <span className={styles.lanePlayhead} />
            </span>
          </div>
        ))}
      </div>

      <div className={styles.pitch}>
        <h3>Bring your ideas to motion.</h3>
        <ul>
          <li>
            <CheckIcon /> Projects sync across all your devices
          </li>
          <li>
            <CheckIcon /> Share view-only links in one click
          </li>
          <li>
            <CheckIcon /> Export MP4, GIF and Lottie
          </li>
        </ul>
      </div>
    </aside>
  )
}

const PATH_A = 'M40 150 C 95 30, 185 20, 262 78'
const PATH_B = 'M42 58 C 110 165, 200 160, 258 142'
// Ease-in-out there and back, like a keyframed loop in the editor.
const EASE = { calcMode: 'spline', keyTimes: '0;0.5;1', keySplines: '0.65 0 0.35 1;0.65 0 0.35 1' } as const

/** Two shapes travel their motion paths while a title types on. SVG keeps it crisp at any size. */
function MotionScene({ animate }: { animate: boolean }) {
  return (
    <svg className={styles.scene} viewBox="0 0 300 190" preserveAspectRatio="xMidYMid meet">
      <defs>
        <filter id="ms-auth-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="0" dy="5" stdDeviation="5" floodColor="#000" floodOpacity="0.45" />
        </filter>
      </defs>
      <path className={styles.motionPath} d={PATH_A} />
      <path className={styles.motionPath} d={PATH_B} />
      {/* Keyframe markers at the path ends, as the editor would show them. */}
      {[
        [40, 150],
        [262, 78],
        [42, 58],
        [258, 142],
      ].map(([x, y]) => (
        <rect key={`${x}-${y}`} className={styles.pathKey} x={x - 3.5} y={y - 3.5} width="7" height="7" transform={`rotate(45 ${x} ${y})`} />
      ))}

      <g filter="url(#ms-auth-glow)">
        <circle r="13" fill="#ff7a59" cx="0" cy="0" transform={animate ? undefined : 'translate(150 60)'}>
          {animate && <animateMotion dur="4.4s" repeatCount="indefinite" path={PATH_A} keyPoints="0;1;0" {...EASE} />}
        </circle>
        <rect x="-15" y="-11" width="30" height="22" rx="5" fill="#4c8dff" transform={animate ? undefined : 'translate(150 150)'}>
          {animate && <animateMotion dur="4.4s" begin="-1.1s" repeatCount="indefinite" path={PATH_B} rotate="auto" keyPoints="0;1;0" {...EASE} />}
        </rect>
      </g>

      <g transform="translate(108 96)">
        <rect className={styles.titleBar} width="84" height="7" rx="3.5">
          {animate && <animate attributeName="width" values="8;84;84;8" keyTimes="0;0.35;0.85;1" dur="4.4s" repeatCount="indefinite" />}
        </rect>
        <rect className={styles.subtitleBar} y="13" width="56" height="5" rx="2.5">
          {animate && <animate attributeName="width" values="0;0;56;56;0" keyTimes="0;0.2;0.5;0.85;1" dur="4.4s" repeatCount="indefinite" />}
        </rect>
      </g>
    </svg>
  )
}

const svgProps = {
  width: 16,
  height: 16,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.4,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

function MailIcon() {
  return (
    <svg {...svgProps}>
      <rect x="2" y="3.5" width="12" height="9" rx="1.8" />
      <path d="m2.6 4.6 5.4 4 5.4-4" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg {...svgProps}>
      <rect x="3" y="7" width="10" height="7" rx="1.6" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  )
}

function EyeIcon() {
  return (
    <svg {...svgProps}>
      <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z" />
      <circle cx="8" cy="8" r="2" />
    </svg>
  )
}

function EyeOffIcon() {
  return (
    <svg {...svgProps}>
      <path d="M6.2 3.8A6.4 6.4 0 0 1 8 3.5c4 0 6.5 4.5 6.5 4.5a11 11 0 0 1-1.9 2.4M9.6 12.2a6 6 0 0 1-1.6.3C4 12.5 1.5 8 1.5 8a11.6 11.6 0 0 1 2.7-3.1" />
      <path d="m2 2 12 12M6.6 6.6a2 2 0 0 0 2.8 2.8" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg {...svgProps}>
      <path d="m3.5 8.5 3 3 6-7" />
    </svg>
  )
}

function AlertIcon() {
  return (
    <svg {...svgProps}>
      <circle cx="8" cy="8" r="6.2" />
      <path d="M8 4.8v3.6M8 11h.01" />
    </svg>
  )
}

function ArrowLeftIcon() {
  return (
    <svg {...svgProps}>
      <path d="M12.5 8h-9M7 4.5 3.5 8 7 11.5" />
    </svg>
  )
}
