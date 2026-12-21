import { describe, expect, it } from 'vitest'
import { passwordStrength } from '../../src/components/layout/password-strength'

describe('passwordStrength', () => {
  it('scores empty and too-short passwords', () => {
    expect(passwordStrength('')).toEqual({ score: 0, label: '' })
    expect(passwordStrength('abc12')).toEqual({ score: 1, label: 'At least 6 characters' })
  })

  it('rewards length and character variety', () => {
    expect(passwordStrength('abcdef').label).toBe('Fair')
    expect(passwordStrength('abcdef12').label).toBe('Fair')
    expect(passwordStrength('Abcdef12').label).toBe('Good')
    expect(passwordStrength('Motion-2026!').label).toBe('Strong')
  })
})
