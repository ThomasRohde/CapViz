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
      assert.equal(await page.locator('.brand').getAttribute('aria-label'), 'CapViz, home page')
      const frame = page.frameLocator('main > iframe')
      await frame.locator('button:visible').first().waitFor()
      const text = await frame.locator('body').innerText()
      assert.match(text, /invented/i, id + ' says that its values are invented')
      await page.setViewportSize({ width: 390, height: 844 })
      assert.ok(await fits(page), id + ' fits a phone')
      // A game draws itself again after a new size, and that takes a moment.
      const inside = page.frames().find((f) => f.url().endsWith(`play/${id}.html`))
      await inside
        .waitForFunction(() => document.documentElement.scrollWidth <= innerWidth, null, { timeout: 8000 })
        .catch(async () => {
          const wide = await inside.evaluate(() =>
            [...document.querySelectorAll('body *')]
              .filter((el) => el.getBoundingClientRect().right > innerWidth + 0.5)
              .map((el) => `${el.tagName} ${el.id} ${Math.round(el.getBoundingClientRect().right)}`),
          )
          assert.fail(`${id} is too wide for a phone: ${wide.slice(0, 8)}`)
        })
      // The file is also a page of its own. It names the page with the bar as the right one.
      const right = `https://thomasrohde.github.io/CapViz/play/${id}/`
      const head = await inside.evaluate(() =>
        ['link[rel=canonical]', 'meta[name=description]'].map((s) =>
          [...document.querySelectorAll(s)].map((el) => el.href ?? el.content),
        ),
      )
      assert.deepEqual(head[0], [right])
      assert.equal(head[1].length, 1)
      await page.click('.top a[href="../"]')
      assert.equal(page.url(), base + 'play/')
      await page.close()
    }
    for (let i = 0; i < games.length; i += 3) await Promise.all(games.slice(i, i + 3).map(one))
    console.log('Each game starts, and has a way back')
  },

  /** Without JavaScript, the page of a game shows its question and a picture. */
  async still({ base, tab }) {
    const page = await tab(base, { javaScriptEnabled: false })
    for (const { id, question } of games) {
      await page.goto(`${base}play/${id}/`)
      assert.equal(await page.locator('main h2').textContent(), question)
      assert.ok(await page.locator('main img').isVisible())
      assert.ok(await page.locator('iframe').isHidden())
    }
    await page.close()
    console.log('Each game has a page without JavaScript')
  },
}
