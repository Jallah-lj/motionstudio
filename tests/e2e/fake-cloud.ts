import type { BrowserContext, Route } from '@playwright/test'

type Fields = Record<string, unknown>
interface Write {
  update?: { name: string; fields: Fields }
  delete?: string
  updateTransforms?: { fieldPath: string }[]
  currentDocument?: { exists?: boolean; updateTime?: string }
}

/**
 * Simulated Firebase Auth + Firestore REST endpoints, so the real SDK runs in
 * the browser without touching the real project. Attach it to several
 * contexts to simulate several devices using one account.
 */
export class FakeCloud {
  readonly email = 'tester@example.com'
  readonly password = 'not-a-real-account'
  readonly documents = new Map<string, { fields: Fields; updateTime: string }>()
  accountExists = true
  emailVerified = false
  private clock = 0

  async attach(context: BrowserContext): Promise<void> {
    await context.route('https://identitytoolkit.googleapis.com/**', (route) => this.auth(route))
    await context.route('https://securetoken.googleapis.com/**', (route) => route.fulfill({ json: this.token() }))
    await context.route('https://firestore.googleapis.com/**', (route) => this.firestore(route))
  }

  /** Names of the account's cloud projects. */
  projectNames(): string[] {
    return [...this.documents]
      .filter(([name]) => /\/projects\/[^/]+$/.test(name))
      .map(([, document]) => (document.fields.name as { stringValue: string }).stringValue)
      .sort()
  }

  private token() {
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
    const now = Math.floor(Date.now() / 1000)
    const jwt = `${encode({ alg: 'none' })}.${encode({ sub: 'user1', user_id: 'user1', iat: now, exp: now + 3600, auth_time: now })}.x`
    return { idToken: jwt, id_token: jwt, access_token: jwt, refreshToken: 'r', refresh_token: 'r', expiresIn: '3600', expires_in: '3600', localId: 'user1', user_id: 'user1' }
  }

  private async auth(route: Route): Promise<void> {
    const url = route.request().url()
    const body = (route.request().postDataJSON() ?? {}) as { password?: string }
    if (url.includes(':signInWithPassword')) {
      const ok = this.accountExists && body.password === this.password
      return ok
        ? route.fulfill({ json: { ...this.token(), email: this.email, registered: true } })
        : route.fulfill({ status: 400, json: { error: { code: 400, message: 'INVALID_LOGIN_CREDENTIALS' } } })
    }
    if (url.includes(':lookup')) {
      const providerUserInfo = [{ providerId: 'password', email: this.email, federatedId: this.email, rawId: this.email }]
      return route.fulfill({ json: { users: [{ localId: 'user1', email: this.email, emailVerified: this.emailVerified, providerUserInfo }] } })
    }
    if (url.includes(':delete')) this.accountExists = false
    return route.fulfill({ json: {} })
  }

  private async firestore(route: Route): Promise<void> {
    const url = route.request().url()
    const body = (route.request().postDataJSON() ?? {}) as {
      documents?: string[]
      writes?: Write[]
      structuredQuery?: { from: { collectionId: string }[] }
    }
    const readTime = this.now()
    if (url.includes(':batchGet')) {
      return route.fulfill({
        json: (body.documents ?? []).map((name) => {
          const document = this.documents.get(name)
          return document ? { found: { name, ...document, createTime: document.updateTime }, readTime } : { missing: name, readTime }
        }),
      })
    }
    if (url.includes(':commit')) {
      const writes = body.writes ?? []
      const stale = writes.some(({ update, delete: removed, currentDocument }) => {
        const current = this.documents.get(update?.name ?? removed ?? '')
        // The SDK pads fractions to nanoseconds, so compare instants rather than text.
        if (currentDocument?.updateTime) return !current || Date.parse(current.updateTime) !== Date.parse(currentDocument.updateTime)
        return currentDocument?.exists === false && current !== undefined
      })
      if (stale) return route.fulfill({ status: 409, json: { error: { code: 409, status: 'ABORTED', message: 'stale' } } })
      const updateTime = this.now()
      for (const { update, delete: removed, updateTransforms } of writes) {
        if (removed) this.documents.delete(removed)
        if (update) {
          const times = Object.fromEntries((updateTransforms ?? []).map(({ fieldPath }) => [fieldPath, { timestampValue: updateTime }]))
          this.documents.set(update.name, { fields: { ...update.fields, ...times }, updateTime })
        }
      }
      return route.fulfill({ json: { writeResults: writes.map(() => ({ updateTime })), commitTime: updateTime } })
    }
    if (url.includes(':runQuery')) {
      const collection = body.structuredQuery?.from[0].collectionId
      const matches = [...this.documents].filter(([name]) => name.split('/').at(-2) === collection)
      return route.fulfill({
        json: matches.length === 0 ? [{ readTime }] : matches.map(([name, document]) => ({ document: { name, ...document, createTime: document.updateTime }, readTime })),
      })
    }
    return route.fulfill({ status: 404, json: { error: { code: 404, status: 'NOT_FOUND', message: url } } })
  }

  private now(): string {
    this.clock += 1
    return new Date(Date.UTC(2026, 11, 24, 0, 0, this.clock)).toISOString()
  }
}
