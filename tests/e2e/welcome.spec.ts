import { expect, test } from '@playwright/test'
import { openEditor } from './helpers'

test.describe('start screen', () => {
  test('opens a template on the first visit and does not return after a reload', async ({ page }) => {
    await page.goto('/')
    await page.getByTestId('template-burning-title').click()
    await expect(page.getByTestId('welcome-dialog')).toHaveCount(0)
    await expect(page.getByTestId('project-name')).toHaveValue('Burning title')
    await expect(page.getByTestId('layer-count')).toHaveText('39')
    // Opens where the title is visible, not on the empty first frame.
    await expect(page.getByTestId('timeline-ruler')).toHaveAttribute('aria-valuenow', '90')
    await expect(page.getByTestId('save-status')).toHaveText('Saved')
    await page.reload()
    await expect(page.getByTestId('project-name')).toHaveValue('Burning title')
    await expect(page.getByTestId('welcome-dialog')).toHaveCount(0)
  })

  test('reopens an earlier project from the recent list', async ({ page }) => {
    await openEditor(page)
    await page.getByTestId('project-name').fill('Earlier work')
    await page.getByTestId('project-name').press('Enter')
    await page.getByTestId('new-project').click()
    await page.getByTestId('template-blank-square').click()
    await expect(page.getByTestId('project-name')).toHaveValue('Untitled Project')
    await page.getByTestId('new-project').click()
    await page.getByTestId('recent-project').filter({ hasText: 'Earlier work' }).click()
    await expect(page.getByTestId('project-name')).toHaveValue('Earlier work')
  })
})

test.describe('Windows download', () => {
  test('offers the Microsoft Store first and the installer second, on the start screen and in Settings', async ({ page }) => {
    const installer = /^https:\/\/github\.com\/Jallah-lj\/motionstudio\/releases\/download\/v([\d.]+)\/MotionStudio-Setup-\1\.exe$/
    const store = 'https://apps.microsoft.com/detail/9NJTSCNNXT70'
    await page.goto('/')
    await expect(page.getByTestId('windows-store')).toHaveAttribute('href', store)
    await expect(page.getByTestId('download-windows')).toHaveAttribute('href', installer)
    await page.getByTestId('home-settings').click()
    await expect(page.getByTestId('settings-windows-store')).toHaveAttribute('href', store)
    await expect(page.getByTestId('settings-download-windows')).toHaveAttribute('href', installer)
  })

  test.describe('on other systems', () => {
    test.use({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/150.0 Safari/537.36' })
    test('is not offered', async ({ page }) => {
      await page.goto('/')
      await page.getByTestId('home-settings').click()
      await expect(page.getByTestId('app-settings')).toBeVisible()
      await expect(page.getByTestId('settings-windows-store')).toHaveCount(0)
      await expect(page.getByTestId('settings-download-windows')).toHaveCount(0)
    })
  })
})

test.describe('phone layout', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('fits the screen and keeps every action reachable', async ({ page }) => {
    await openEditor(page)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    for (const id of ['tool-image', 'tool-text', 'tool-library', 'tool-shapes', 'tool-adjust', 'tool-more', 'export-open', 'project-menu']) await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 })

    await page.getByTestId('project-menu').click()
    await page.getByRole('menuitem', { name: 'Export animation…' }).click()
    await expect(page.getByTestId('export-dialog')).toBeInViewport()
  })
})
