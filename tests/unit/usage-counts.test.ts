import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { countRequest, COUNTS, visitCounts } from '../../src/services/usage-counts'

const computer = { phone: false, installed: false, desktopApp: false }

describe('daily totals', () => {
  it('counts a device once a day, and as new only the first time', () => {
    expect(visitCounts(null, '2026-12-25', computer)).toEqual(['visits', 'computers', 'newPeople'])
    expect(visitCounts('2026-12-24', '2026-12-25', { ...computer, phone: true, installed: true })).toEqual(['visits', 'phones', 'homeScreenApp'])
    expect(visitCounts('2026-12-25', '2026-12-25', computer)).toEqual([])
    expect(visitCounts('2026-12-24', '2026-12-25', { ...computer, desktopApp: true, installed: true })).toEqual(['visits', 'computers', 'windowsApp'])
  })

  it('sends a day and names of totals, and nothing else', () => {
    const { body } = countRequest('demo', '2026-12-25', ['exports'])
    expect(body).toEqual({ writes: [{ transform: { document: 'projects/demo/databases/(default)/documents/usage/2026-12-25', fieldTransforms: [{ fieldPath: 'exports', increment: { integerValue: '1' } }] } }] })
  })

  it('has the same names as the rules of the database', () => {
    const rules = readFileSync('firestore.rules', 'utf8')
    const usage = rules.slice(rules.indexOf('function validTotals'))
    for (const name of COUNTS) expect(usage).toContain(`'${name}'`)
  })
})
