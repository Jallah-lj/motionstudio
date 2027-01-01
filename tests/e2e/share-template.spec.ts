import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { FakeCloud } from './fake-cloud'
import { createObject, openEditor, readStored, recordClip } from './helpers'

const picture = async (page: Page, name: string, color: string) => ({
  name,
  mimeType: 'image/png',
  buffer: Buffer.from(
    await page.evaluate((fill) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 600, height: 800 })
      const context = canvas.getContext('2d')!
      context.fillStyle = fill
      context.fillRect(0, 0, 600, 800)
      return canvas.toDataURL('image/png').split(',')[1]
    }, color),
    'base64',
  ),
})

/** Everything on the share link, as anyone could download it. */
const sharedText = (cloud: FakeCloud) =>
  [...cloud.documents].filter(([name]) => name.includes('/shares/')).map(([, { fields }]) => JSON.stringify(fields)).join('')

async function ownerWithEdit(page: Page, cloud: FakeCloud) {
  await openEditor(page)
  await page.getByTestId('sign-in').click()
  await page.getByTestId('auth-email').fill(cloud.email)
  await page.getByTestId('auth-password').fill(cloud.password)
  await page.getByTestId('auth-submit').click()
  await expect(page.getByTestId('account-menu')).toHaveAttribute('data-sync', 'synced', { timeout: 15_000 })
  await page.getByTestId('image-input').setInputFiles([await picture(page, 'family.png', '#ff0000'), { name: 'holiday.webm', mimeType: 'video/webm', buffer: await recordClip(page) }])
  await expect(page.getByTestId('layer-count')).toHaveText('2', { timeout: 15_000 })
  await createObject(page, 'text', 640, 200)
  await page.getByTestId('project-name').fill('Birthday reel')
  await page.getByTestId('project-name').press('Enter')
  await expect(page.getByTestId('save-status')).toHaveText('Saved')
}

test('a shared edit becomes someone else’s project, without the owner’s files', async ({ browser }) => {
  const cloud = new FakeCloud()
  const [home, away] = await Promise.all([browser.newContext(), browser.newContext({ viewport: { width: 390, height: 844 } })])
  await Promise.all([cloud.attach(home), cloud.attach(away)])
  const owner = await home.newPage()
  await ownerWithEdit(owner, cloud)

  await owner.getByTestId('share-open').click()
  await owner.getByTestId('share-mode-template').click()
  await expect(owner.getByTestId('share-template-info')).toContainText('Your files stay private. People see 2 empty spaces')
  await owner.getByTestId('share-maker').fill('Studio Star')
  await owner.getByTestId('share-create').click()
  const link = await owner.getByTestId('share-link').inputValue()
  expect(new URL(link).origin).toBe('https://motionstudioapp.com')
  expect(sharedText(cloud)).toContain('Birthday reel')
  expect(sharedText(cloud)).not.toMatch(/family|holiday|data:video/)

  // Somebody without an account opens it on a phone.
  const visitor = await away.newPage()
  const failures: string[] = []
  visitor.on('pageerror', (error) => failures.push(error.message))
  await visitor.goto(new URL(link).pathname)
  await expect(visitor.getByTestId('share-title')).toHaveText('Birthday reel', { timeout: 20_000 })
  await expect(visitor.getByTestId('share-maker-name')).toHaveText('Made by Studio Star')
  await expect(visitor.getByTestId('template-facts')).toContainText('2 to add')
  // The edit, its controls and what is said about it never cover each other, and the button is always in view.
  for (const [width, height] of [[1440, 900], [1024, 640], [844, 390], [568, 320], [320, 568], [390, 844]]) {
    await visitor.setViewportSize({ width, height })
    await expect(visitor.getByTestId('use-template')).toBeInViewport({ ratio: 1 })
    await expect
      .poll(() =>
        visitor.evaluate(() => {
          const [edit, controls, about] = [
            document.querySelector('[data-testid=share-stage]')!,
            document.querySelector('[data-testid=share-play]')!.parentElement!,
            document.querySelector('[aria-labelledby=template-name]')!,
          ].map((element) => element.getBoundingClientRect())
          const meet = (a: DOMRect, b: DOMRect) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
          return meet(edit, controls) || meet(edit, about) || meet(controls, about) || document.documentElement.scrollWidth > innerWidth
        }),
      )
      .toBe(false)
  }
  await visitor.getByTestId('use-template').click()
  await expect(visitor.getByTestId('editor')).toBeVisible({ timeout: 20_000 })
  await expect(visitor.getByText('This is your own copy. Add your 2 photos or videos to finish it.')).toBeVisible()
  await expect(visitor.getByTestId('welcome-dialog')).toHaveCount(0)
  expect(new URL(visitor.url()).pathname).toBe('/')
  const mine = JSON.parse((await readStored(visitor, 'projects'))!) as { id: string; name: string }
  const theirs = JSON.parse((await readStored(owner, 'projects'))!) as { id: string }
  expect(mine.name).toBe('Birthday reel')
  expect(mine.id).not.toBe(theirs.id)

  await visitor.getByTestId('image-input').setInputFiles([await picture(visitor, 'one.png', '#00ff00'), await picture(visitor, 'two.png', '#0000ff')])
  await expect.poll(async () => await readStored(visitor, 'projects')).toMatch(/one[^]*two/)
  expect(await readStored(visitor, 'projects')).not.toContain('photo-slot')

  // Still theirs after a reload, and the link still has the empty spaces.
  await visitor.reload()
  await expect(visitor.getByTestId('editor')).toBeVisible()
  expect(JSON.parse((await readStored(visitor, 'projects'))!)).toMatchObject({ id: mine.id })
  expect(sharedText(cloud)).toContain('photo-slot')
  expect(failures).toEqual([])
  await Promise.all([home.close(), away.close()])
})

test('the choice is remembered, can include the files, and can be taken back', async ({ browser }) => {
  const cloud = new FakeCloud()
  const [home, away] = await Promise.all([browser.newContext(), browser.newContext()])
  await Promise.all([cloud.attach(home), cloud.attach(away)])
  const owner = await home.newPage()
  await ownerWithEdit(owner, cloud)
  await owner.getByTestId('share-open').click()
  await owner.getByTestId('share-mode-template').click()
  await owner.getByTestId('share-maker').fill('Studio Star')
  await owner.getByTestId('share-create').click()
  const link = new URL(await owner.getByTestId('share-link').inputValue()).pathname

  await owner.reload()
  await owner.getByTestId('share-open').click()
  await expect(owner.getByTestId('share-mode-template').getByRole('radio')).toBeChecked()
  await expect(owner.getByTestId('share-maker')).toHaveValue('Studio Star')
  await owner.getByTestId('share-maker').fill('')
  await owner.getByTestId('share-include-media').check()
  await expect(owner.getByTestId('share-template-info')).toContainText('Everyone with the link gets a copy of these files')
  await owner.getByTestId('share-update').click()
  await expect.poll(() => sharedText(cloud)).toMatch(/data:video/)

  const visitor = await away.newPage()
  await visitor.goto(link)
  await expect(visitor.getByTestId('template-facts')).toContainText('Included')
  await expect(visitor.getByTestId('share-maker-name')).toHaveCount(0)
  await visitor.getByTestId('use-template').click()
  await expect(visitor.getByTestId('editor')).toBeVisible({ timeout: 20_000 })
  // The video belongs to the copy: it is still there after a reload, when nothing of the share page is left.
  await visitor.reload()
  await visitor.getByTestId('export-open').click()
  await expect(visitor.getByTestId('export-dialog')).toBeVisible()
  await expect(visitor.getByTestId('export-dialog')).not.toContainText('Missing media')

  await owner.getByTestId('share-mode-watch').click()
  await owner.getByTestId('share-update').click()
  await expect(owner.getByTestId('share-state')).toContainText('People can watch')
  await visitor.goto(link)
  await expect(visitor.getByTestId('share-title')).toHaveText('Birthday reel', { timeout: 20_000 })
  await expect(visitor.getByTestId('use-template')).toHaveCount(0)
  await Promise.all([home.close(), away.close()])
})

test('a viewer can start with the original design without receiving the owner’s changes', async ({ browser }) => {
  const cloud = new FakeCloud()
  const home = await browser.newContext()
  const away = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await Promise.all([cloud.attach(home), cloud.attach(away)])
  const owner = await home.newPage()
  await owner.goto('/')
  await owner.getByTestId('template-newspaper').click()
  await expect(owner.getByTestId('welcome-dialog')).toHaveCount(0)
  await owner.getByTestId('project-name').fill('Custom edit')
  await owner.getByTestId('project-name').press('Enter')
  await owner.getByTestId('sign-in').click()
  await owner.getByTestId('auth-email').fill(cloud.email)
  await owner.getByTestId('auth-password').fill(cloud.password)
  await owner.getByTestId('auth-submit').click()
  await expect(owner.getByTestId('account-menu')).toHaveAttribute('data-sync', 'synced', { timeout: 15000 })
  await owner.getByTestId('share-open').click()
  await owner.getByTestId('share-create').click()
  const link = await owner.getByTestId('share-link').inputValue()
  const visitor = await away.newPage()
  await visitor.goto(new URL(link).pathname)
  await expect(visitor.getByTestId('share-title')).toHaveText('Custom edit')
  await expect(visitor.getByTestId('try-design')).toBeInViewport()
  await visitor.getByTestId('try-design').click()
  await expect(visitor.getByTestId('share-title')).toHaveText('Newspaper')
  await visitor.getByTestId('use-template').click()
  await expect(visitor.getByTestId('project-name')).toHaveValue('Newspaper')
  await expect(visitor.getByTestId('save-status')).toHaveText('Saved')
  await visitor.setViewportSize({ width: 1440, height: 900 })
  await visitor.reload()
  await visitor.getByTestId('export-open').click()
  await expect(visitor.getByTestId('design-link').getByRole('link')).toHaveAttribute('href', /\/template\/newspaper$/)
  await home.close()
  await away.close()
})

test('an Auto edit link preselects the style and unknown gallery links fail safely', async ({ page }) => {
  await page.goto('/style/celebration')
  await expect(page.getByTestId('auto-edit-style-celebration')).toHaveAttribute('aria-checked', 'true')
  await page.goto('/template/not-a-real-template')
  await expect(page.getByText('Page not found')).toBeVisible()
})
