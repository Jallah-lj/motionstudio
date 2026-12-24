import { getDesktop } from '../desktop'

/**
 * Firebase web configuration from Vite env vars (see .env.example).
 *
 * These values identify the Firebase project; they are public by design and
 * are shipped to every browser. They grant no access on their own: data is
 * protected by Firebase Auth plus the Firestore security rules in
 * firestore.rules. Never put service-account keys or admin secrets here.
 */
export interface FirebaseWebConfig {
  apiKey: string
  authDomain: string
  projectId: string
  appId: string
  messagingSenderId?: string
  storageBucket?: string
  /** Set once the Google provider is enabled in Firebase and the CSP allows its popup (see README). */
  googleSignIn: boolean
}

const SAFE_VALUE = /^[A-Za-z0-9:._-]{1,200}$/

export function readFirebaseConfig(env: Record<string, string | undefined> = import.meta.env): FirebaseWebConfig | null {
  const config = {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  }
  const { apiKey, authDomain, projectId, appId } = config
  if (!apiKey || !authDomain || !projectId || !appId) return null
  const all = Object.values(config).filter((value): value is string => typeof value === 'string')
  if (!all.every((value) => SAFE_VALUE.test(value))) {
    console.warn('Firebase configuration contains unexpected characters; cloud features are disabled.')
    return null
  }
  return {
    apiKey,
    authDomain,
    projectId,
    appId,
    messagingSenderId: config.messagingSenderId,
    storageBucket: config.storageBucket,
    // Google and Firebase refuse sign-in windows inside desktop apps.
    googleSignIn: env.VITE_GOOGLE_SIGN_IN === 'true' && !getDesktop(),
  }
}
