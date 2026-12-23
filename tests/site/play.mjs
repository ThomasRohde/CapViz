// The pages below /play/. tests/pages.mjs runs these checks on the built site.
import assert from 'node:assert/strict'
import { games } from '../../tools/site/play.mjs'

const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)

export const checks = {
  /** The list shows each game, with its picture and its question. */
  async games({ base, tab }) {
    const page = await tab(base, { viewport: { width: 390, height: 844 } })
    await page.goto(base + 'play/')
    assert.equal(await page.locator('.game').count(), games.length)
    for (const { id, question } of games) {
      const tile = page.locator(`.game[href="${id}/"]`)
      await tile.scrollIntoViewIfNeeded()
      assert.equal(await tile.locator('strong').textContent(), question)
      await tile.locator('img').evaluate((img) => img.decode())
    }
    assert.ok(await fits(page))
    await page.close()
    console.log(`${games.length} games are on one page`)
  },

  /** Each game starts in its frame, on a desk and on a phone, and has a way back. */
  async rooms({ base, tab }) {
    const one = async ({ id }) => {
      const page = await tab(base, { viewport: { width: 1280, height: 800 } })
      await page.goto(`${base}play/${id}/`)
      const frame = page.frameLocator('iframe')
      await frame.locator('button:visible').first().waitFor()
      const text = await frame.locator('body').innerText()
      assert.match(text, /invented/i, id + ' says that its values are invented')
      await page.setViewportSize({ width: 390, height: 844 })
      const inside = page.frames().find((f) => f.url().endsWith(`play/${id}.html`))
      const narrow = () =>
        inside.evaluate(() => innerWidth <= 390 && document.documentElement.scrollWidth <= innerWidth)
      // A game draws itself again after the change of size. A busy computer needs more time for that.
      for (let i = 0; i < 20 && !((await fits(page)) && (await narrow())); i++)
        await page.waitForTimeout(100)
      assert.ok(await fits(page), id + ' fits a phone')
      assert.ok(await narrow(), id + ' fits its frame on a phone')
      await page.click('.top a[href="../"]')
      assert.equal(page.url(), base + 'play/')
      await page.close()
    }
    for (let i = 0; i < games.length; i += 3) await Promise.all(games.slice(i, i + 3).map(one))
    console.log('Each game starts, and has a way back')
  },
}
