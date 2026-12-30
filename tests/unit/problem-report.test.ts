import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { composeMessage, createReport, DETAIL_LIMITS, missingDetails, PROBLEM_CATEGORIES, describeDevice, latestError, rememberError, REPORT_LIMITS, reportId, withoutPrivateNames } from '../../src/services/problem-report'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0'

describe('problem reports', () => {
  it('names the device without its exact model', () => {
    expect(describeDevice(IPHONE, 5)).toBe('iPhone, iOS 18.5, Safari 18')
    expect(describeDevice(ANDROID, 5)).toBe('Android phone or tablet, Android 14, Chrome 140')
    expect(describeDevice(WINDOWS, 0)).toBe('Computer, Windows, Edge 140')
    expect(describeDevice('', 0)).toBe('Computer')
  })

  it('leaves out names and addresses', () => {
    expect(withoutPrivateNames('Mary birthday 2.jpg: This photo is too large.')).toBe('[file]: This photo is too large.')
    expect(withoutPrivateNames('“Mary’s party” was not found at https://example.com/a?b=1')).toBe('[name] was not found at [address]')
    expect(withoutPrivateNames('The video encoder did not start.')).toBe('The video encoder did not start.')
  })

  it('remembers the cause of an error, and only sends it when wanted', () => {
    rememberError(new Error('Export failed.', { cause: new TypeError('no encoder') }))
    rememberError(undefined)
    expect(latestError()).toBe('Export failed. (TypeError: no encoder)')
    expect(createReport(' Help ', true)).toMatchObject({ message: 'Help', error: latestError() })
    expect(createReport('Help', false).error).toBe('')
    rememberError(new Error('x'.repeat(2000)))
    expect(latestError()).toHaveLength(REPORT_LIMITS.error)
  })

  it('puts the parts into one message that always fits', () => {
    expect(composeMessage({ category: 'Templates', what: ' It is empty ', steps: '', more: '' })).toBe('[Templates] It is empty')
    const longest = [...PROBLEM_CATEGORIES].sort((a, b) => b.length - a.length)[0]
    const full = composeMessage({ category: longest, what: 'a'.repeat(DETAIL_LIMITS.what), steps: 'b'.repeat(DETAIL_LIMITS.steps), more: 'c'.repeat(DETAIL_LIMITS.more) })
    expect(full.length).toBeLessThanOrEqual(REPORT_LIMITS.message)
  })

  it('says what is missing', () => {
    const empty = { category: '' as const, what: '', steps: '', more: '' }
    expect(Object.keys(missingDetails(empty, false))).toEqual(['category', 'what'])
    expect(missingDetails({ ...empty, category: 'Templates' }, true)).toEqual({})
    expect(missingDetails({ ...empty, category: 'Templates', what: 'Broken' }, false)).toEqual({})
  })

  it('agrees with the database rules', () => {
    const rules = readFileSync('firestore.rules', 'utf8')
    for (const [name, limit] of Object.entries(REPORT_LIMITS)) expect(rules).toContain(`isText('${name}', ${limit})`)
    expect(Object.keys(createReport('', false)).sort()).toEqual(Object.keys(REPORT_LIMITS).sort())
    const pattern = new RegExp(/reportId\.matches\('([^']+)'\)/.exec(rules)![1])
    for (const random of [0, 0.5, 0.9999]) expect(reportId(Date.UTC(2026, 11, 25), random)).toMatch(pattern)
  })
})
