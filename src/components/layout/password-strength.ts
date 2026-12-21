/** The auth provider's minimum password length. */
export const MIN_PASSWORD = 6

export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4
  label: string
}

/**
 * Advisory strength score for a new password, shown while signing up.
 * 0 = empty, 1 = too short, 2–4 = fair/good/strong based on length and
 * character variety. The provider still enforces the real minimum.
 */
export function passwordStrength(password: string): PasswordStrength {
  if (password.length === 0) return { score: 0, label: '' }
  if (password.length < MIN_PASSWORD) return { score: 1, label: `At least ${MIN_PASSWORD} characters` }
  let points = 0
  if (password.length >= 10) points += 1
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points += 1
  if (/\d/.test(password)) points += 1
  if (/[^A-Za-z0-9]/.test(password)) points += 1
  if (points <= 1) return { score: 2, label: 'Fair' }
  if (points === 2) return { score: 3, label: 'Good' }
  return { score: 4, label: 'Strong' }
}
