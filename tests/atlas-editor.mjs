import { browser } from '../tools/browser.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

// The editor of Atlas: the keys, the mouse, the clipboard, many rows, the columns and the undo of each change.
const server = spawn(process.execPath, ['tools/serve.mjs'], {
  windowsHide: true,
  env: { ...process.env, PORT: '0' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let b
try {
  const base =
    String((await once(server.stdout, 'data'))[0])
      .trim()
      .split(' ')[1] + 'atlas/'
  b = await browser()
  const errors = []

  /** A page with the editor open, and short names for what a user does and sees. */
  const start = async (query, { model, phone, ...options } = {}) => {
    const context = await b.newContext({
      viewport: { width: 1440, height: 900 },
      permissions: ['clipboard-read', 'clipboard-write'],
      ...options,
    })
    const page = await context.newPage()
    page.setDefaultTimeout(10000)
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('response', (r) => r.status() >= 400 && errors.push(r.status() + ' ' + r.url()))
    await page.goto(base + query)
    await page.waitForSelector('#stage-a svg')
    if (model) {
      await page.evaluate((m) => window.atlasApp.work.create(m), model)
      // The plain address opens the last model of the user.
      await page.goto(base)
      await page.waitForSelector('#stage-a svg')
    }
    await page.evaluate(() => document.getElementById('table-open').click())
    await page.waitForSelector('.ed-row')
    const row = (name) =>
      page.locator('.ed-row', {
        has: page.getByRole('rowheader', { name: new RegExp('^' + name + '( [\\d,]+)?$') }),
      })
    const ui = {
      page,
      row,
      cell: (name, column = 'name') =>
        row(name)
          .locator('[data-col="' + column + '"]')
          .first(),
      keys: async (...list) => {
        for (const k of list) await page.keyboard.press(k)
      },
      type: (text) => page.keyboard.type(text),
      clip: (text) => page.evaluate((t) => navigator.clipboard.writeText(t), text),
      clipboard: () => page.evaluate(() => navigator.clipboard.readText()),
      /** The names on the screen, with two spaces for each level. */
      names: () =>
        page
          .locator('.ed-row')
          .evaluateAll((all) =>
            all
              .sort((x, y) => x.ariaRowIndex - y.ariaRowIndex)
              .map((r) => '  '.repeat(r.ariaLevel - 1) + (r.querySelector('.ed-name')?.textContent ?? '')),
          ),
      /** The active cell: its row and its column. The focus must be in it. */
      at: () =>
        page.evaluate(() => {
          const cell = document.activeElement.closest('.ed-cell')
          return (
            (cell?.closest('.ed-row')?.querySelector('.ed-name')?.textContent ?? '') +
            '|' +
            cell?.dataset.col
          )
        }),
      undoes: () => page.evaluate(() => window.atlasApp.work.undoes),
      /** The value of a capability in the model, or the names of a set. */
      value: (name, key) =>
        page.evaluate(
          ([name, key]) => {
            const { full, input } = window.atlasApp.work.atlas
            const n = full.nodes.find((x) => x.name === name)
            if (key === 'parent') return n?.parent?.name ?? null
            if (!input.sets?.[key]) return n?.data[key]
            return input.sets[key].items
              .filter((i) => i.capabilities?.some((c) => (c.capability ?? c) === n.id))
              .map((i) => i.name)
          },
          [name, key],
        ),
      total: () => page.evaluate(() => window.atlasApp.work.atlas.full.total),
      toast: () => page.locator('#toast').textContent(),
      status: () => page.locator('.ed-status').textContent(),
      close: () => context.close(),
      /** The change has this label, and Ctrl and Z gives the model as it was. */
      undo: async (label) => {
        assert.match((await ui.undoes()) ?? '', label)
        await page.keyboard.press('Control+z')
        assert.match(await ui.toast(), /^Undone: /)
      },
      drag: async (from, to, { x = 0, y = 29 } = {}) => {
        const p = await from.boundingBox()
        const q = await to.boundingBox()
        await page.mouse.move(p.x + 90, p.y + 15)
        await page.mouse.down()
        await page.mouse.move(p.x + 96, p.y + 25, { steps: 3 })
        await page.mouse.move(p.x + 90 + x, q.y + y, { steps: 6 })
        await page.mouse.up()
      },
    }
    return ui
  }

  // Keys --------------------------------------------------------------------------------------------
  {
    const ui = await start('')
    const { page, keys, type, cell, at, value, undo, names, total } = ui
    assert.equal(await at(), 'Customer and market|name')
    assert.equal(await ui.status(), '87 capabilities in 8 domains and 24 groups')
    await keys('ArrowDown', 'ArrowDown', 'ArrowRight')
    assert.equal(await at(), 'Market research|m:maturity')

    // Type a value, a wrong value, and Escape. Enter goes down.
    await type('4,5')
    await keys('Enter')
    assert.equal(await at(), 'Competitor intelligence|m:maturity')
    assert.equal(await value('Market research', 'maturity'), 4.5)
    await type('9')
    await keys('Enter')
    assert.equal(await page.locator('.ed-why').textContent(), 'Maturity goes from 1 to 5')
    await keys('Escape')
    assert.equal(await cell('Competitor intelligence', 'm:maturity').textContent(), '2.5')
    await keys('F2')
    assert.equal(await page.locator('.ed-input').inputValue(), '2.5')
    await keys('Escape')
    assert.equal(await at(), 'Competitor intelligence|m:maturity')
    // The undo goes to the cell that changed.
    await undo(/^Set Maturity of Market research to 4\.5$/)
    assert.equal(await at(), 'Market research|m:maturity')
    assert.equal(await value('Market research', 'maturity'), 3)

    // A list of names gives suggestions.
    await cell('Market research', 's:units').click()
    await keys('Enter', 'End')
    await type('; group fin')
    await keys('ArrowDown', 'Enter', 'Enter')
    assert.ok((await value('Market research', 'units')).includes('Group finance'))
    await undo(/^Set Organisation units of Market research to /)

    // The name column: new capabilities, levels, places, a new name and Delete.
    await cell('Market research').click()
    await keys('Enter')
    await type('First')
    await keys('Enter')
    await type('Second')
    await keys('Tab', 'Enter', 'Escape')
    assert.equal(await at(), 'Second|name')
    assert.deepEqual((await names()).slice(2, 5), ['    Market research', '    First', '      Second'])
    await keys('Shift+Tab')
    assert.equal(await value('Second', 'parent'), 'Market insight')
    await undo(/^Move Second into Market insight$/)
    assert.equal(await value('Second', 'parent'), 'First')
    await keys('Shift+Tab', 'Alt+ArrowUp')
    assert.deepEqual((await names()).slice(2, 5), ['    Market research', '    Second', '    First'])
    await undo(/^Move Second up$/)
    await keys('Alt+ArrowDown')
    assert.deepEqual((await names()).slice(3, 6), [
      '    First',
      '    Competitor intelligence',
      '    Second',
    ])
    await undo(/^Move Second down$/)
    await keys('Tab')
    assert.equal(await value('Second', 'parent'), 'First')
    await undo(/^Move Second into First$/)
    await keys('F2')
    await type('Third')
    await keys('Enter')
    await undo(/^Rename Second to Third$/)
    await keys('Delete')
    assert.equal(await total(), 120)
    await undo(/^Remove Second$/)
    assert.equal(await at(), 'Second|name')
    await keys('Control+z', 'Control+z', 'Control+z')
    assert.equal(await total(), 119)
    // A short name belongs to the old name.
    await cell('Customer behaviour analytics').dblclick()
    await type('Customer insight')
    await keys('Enter')
    assert.equal(await value('Customer insight', 'short'), undefined)
    assert.match(await ui.toast(), /short name/)
    await undo(/^Rename /)
    assert.equal(await value('Customer behaviour analytics', 'short'), 'Customer analytics')

    // Open, close, the levels, and the ways out of the grid.
    await cell('Market insight').click()
    await keys('ArrowLeft')
    assert.equal((await names())[2], '  Customer strategy')
    await keys('ArrowRight', 'ArrowRight')
    assert.equal(await at(), 'Market insight|m:maturity')
    await page.getByRole('button', { name: 'Show level 1' }).click()
    assert.equal((await names()).length, 8)
    await page.getByRole('button', { name: 'Show all levels' }).click()
    assert.ok((await names()).length > 20)
    await cell('Market insight').click()
    await keys('Escape', 'Shift+Tab')
    assert.ok(await page.evaluate(() => !document.activeElement.closest('.ed-grid')))

    // The menu of a row, with the keyboard and with the mouse.
    await cell('Market research').click()
    await keys('Shift+F10')
    assert.equal(await page.locator('.ed-menu').getAttribute('aria-label'), 'Market research')
    await keys('ArrowDown', 'Enter')
    await type('Inside')
    await keys('Enter', 'Escape')
    assert.equal(await value('Inside', 'parent'), 'Market research')
    await undo(/^Add Inside$/)
    // On macOS and Linux, the browser asks for the menu before the button goes up. The menu must stay.
    await cell('Market research').hover()
    await page.mouse.down({ button: 'right' })
    await page.waitForTimeout(150)
    await page.mouse.up({ button: 'right' })
    await page.locator('.ed-menu').waitFor()
    await page.waitForTimeout(150)
    assert.equal(await page.locator('.ed-menu').getAttribute('aria-label'), 'Market research')
    await keys('Escape')
    await cell('Market research').click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Move to…' }).click()
    await type('lending')
    await keys('Enter')
    assert.equal(await value('Market research', 'parent'), 'Lending operations')
    await undo(/^Move Market research to Lending operations$/)
    await cell('Market research').click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Merge into…' }).click()
    await type('competitor')
    await keys('Enter')
    assert.equal(await total(), 118)
    assert.equal(await value('Competitor intelligence', 'spend'), 1.8)
    await undo(/^Merge Market research into Competitor intelligence$/)
    assert.equal(await total(), 119)

    // The colour of a top capability is plain data.
    await cell('Customer and market').click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Colour…' }).click()
    await page.locator('.ed-swatches button').nth(2).click()
    assert.match(await value('Customer and market', 'color'), /^#[\dA-F]{6}$/i)
    await undo(/^Set the colour of Customer and market$/)
    assert.equal(await value('Customer and market', 'color'), undefined)
    assert.equal(await at(), 'Customer and market|name')

    // Drag: to another parent, one level lower, and never into itself.
    await ui.drag(cell('Market research'), cell('Customer segmentation'))
    assert.equal(await value('Market research', 'parent'), 'Customer strategy')
    await undo(/^Move Market research to Customer strategy$/)
    await ui.drag(cell('Market research'), cell('Brand management'), { x: 16 })
    assert.equal(await value('Market research', 'parent'), 'Brand management')
    await undo(/^Move Market research to Brand management$/)
    await ui.drag(cell('Customer strategy'), cell('Customer segmentation'))
    assert.equal(await value('Customer strategy', 'parent'), 'Customer and market')

    // The selection goes both ways.
    await cell('Market research').click()
    await page.waitForFunction(
      () =>
        new URLSearchParams(location.search + '&' + location.hash.slice(1)).get('select') ===
        'market-research',
    )
    await page.click('#stage-a [data-cap="pricing"]')
    await page.waitForFunction(() => document.querySelector('.ed-row.at')?.dataset.id === 'pricing')
    // An undo tells what went back, also when the list is closed.
    const label = 'Rename Pricing'
    await page.evaluate(
      (label) =>
        window.atlasApp.work.edit([{ do: 'set', id: 'pricing', values: { name: 'Prices' } }], label),
      label,
    )
    await page.click('#table-open')
    await page.waitForSelector('body:not(.editing)')
    await keys('Control+z')
    assert.equal(await ui.toast(), 'Undone: ' + label)
    await keys('Control+y')
    assert.equal(await ui.toast(), 'Done again: ' + label)
    await ui.close()
  }

  // Copy and paste ----------------------------------------------------------------------------------
  {
    const ui = await start('')
    const { page, keys, type, cell, at, value, undo, clip, total } = ui
    await cell('Market research', 'm:maturity').click()
    await cell('Customer behaviour analytics', 'm:target').click({ modifiers: ['Shift'] })
    await keys('Control+c')
    assert.equal(await ui.clipboard(), '3\t3\n2.5\t3\n2.5\t4.5')
    const html = await page.evaluate(async () => {
      const [item] = await navigator.clipboard.read()
      return (await item.getType('text/html')).text()
    })
    assert.match(html, /<table>.*x:num="2\.5"/)

    // A block from Excel, with a decimal comma, quotes and one cell that does not fit.
    await clip('4\t"5"\r\n3,5\t4\r\nabc\t4\r\n')
    await cell('Market research', 'm:maturity').click()
    await keys('Control+v')
    assert.equal(await value('Competitor intelligence', 'maturity'), 3.5)
    assert.equal(await value('Customer behaviour analytics', 'maturity'), 2.5)
    assert.equal(await ui.toast(), '1 cell did not change: “abc” is not a number')
    await undo(/^Paste 5 values for 3 capabilities$/)
    assert.equal(await value('Competitor intelligence', 'maturity'), 2.5)
    // One value fills all selected cells.
    await clip('2')
    await cell('Market research', 'm:maturity').click()
    await cell('Customer behaviour analytics', 'm:maturity').click({ modifiers: ['Shift'] })
    await keys('Control+v')
    assert.equal(await value('Customer behaviour analytics', 'maturity'), 2)
    await undo(/^Set Maturity of 3 capabilities to 2$/)
    await keys('Control+d')
    assert.equal(await value('Customer behaviour analytics', 'maturity'), 3)
    await undo(/^Copy Maturity of Market research to 2 capabilities$/)
    await keys('Delete')
    assert.equal(await value('Customer behaviour analytics', 'maturity'), undefined)
    await undo(/^Clear Maturity of 3 capabilities$/)

    // Rows move with a cut, and a copy makes new ones with new ids.
    await cell('Market research').click()
    await cell('Competitor intelligence').click({ modifiers: ['Shift'] })
    await keys('Control+x')
    await cell('Product strategy').click()
    await keys('Control+v')
    assert.equal(await value('Competitor intelligence', 'parent'), 'Product portfolio')
    assert.equal(await at(), 'Market research|name')
    await undo(/^Move 2 capabilities to Product portfolio$/)
    // On a domain, a part of a domain goes inside it, and a message tells the place.
    await cell('Market insight').click()
    await keys('Control+x')
    await cell('Product management').click()
    await keys('Control+v')
    assert.equal(await value('Market insight', 'parent'), 'Product management')
    assert.match(await ui.toast(), /^Moved Market insight .*to Product management\. Undo takes it back/)
    await undo(/^Move Market insight/)
    await cell('Customer strategy').click()
    await keys('Control+c')
    await cell('Product strategy').click()
    await keys('Control+v')
    assert.equal(await total(), 123)
    await undo(/^Paste Customer strategy with 3 capabilities inside$/)
    // A copy has the links of its row, and one undo takes them back too.
    const links = () => page.evaluate(() => window.atlasApp.work.atlas.input.links.length)
    const before = await links()
    await cell('Pricing management').click()
    await keys('Control+c', 'Control+v')
    assert.ok((await links()) > before)
    await undo(/^Paste Pricing management/)
    assert.equal(await links(), before)
    // A change after the copy does not change what comes from the clipboard.
    const levels = () =>
      page.evaluate(() =>
        window.atlasApp.work.atlas.nodes
          .filter((n) => n.name === 'Pricing management')
          .map((n) => n.data.maturity),
      )
    const [level] = await levels()
    const other = level === 5 ? 1 : 5
    await cell('Pricing management').click()
    await keys('Control+c')
    await cell('Pricing management', 'm:maturity').click()
    await keys(String(other), 'Enter')
    assert.deepEqual(await levels(), [other])
    await cell('Pricing management').click()
    await keys('Control+v')
    assert.deepEqual(await levels(), [other, level])
    await undo(/^Paste Pricing management/)
    await keys('Control+z')
    assert.deepEqual(await levels(), [level])

    // All rows go to a spreadsheet and back. One value changed there, and only this one changes here: a calculated
    // value of a group does not become its own value.
    await cell('Customer and market').click()
    await keys('Control+a', 'Control+c')
    const sheet = (await ui.clipboard()).split('\n').map((l) => l.split('\t'))
    assert.equal(sheet.length, 119)
    sheet.find((r) => r[0] === 'Market research')[1] = '5'
    sheet.find((r) => r[0] === 'Market insight')[1] = '3.5'
    await clip(sheet.map((r) => r.slice(0, 8).join('\t')).join('\r\n'))
    await keys('Escape', 'Control+v')
    assert.match(
      await page.locator('.ed-paste .ed-says').textContent(),
      /^1 capability gets new values. 1 capability keeps its calculated value\.$/,
    )
    await keys('Enter')
    assert.equal(await value('Market research', 'maturity'), 5)
    assert.equal(await value('Market insight', 'maturity'), undefined)
    await undo(/^Paste 7 columns for 1 capability$/)

    // Names with values find their capabilities, and the user sees which ones are new.
    await clip(
      'Capability\tTarget\tMaturity\nMarket research\t5\t4\nNot there\t3\t3\nPricing management\t4\t9',
    )
    await cell('Market insight').click()
    await keys('Control+v')
    const dialog = page.locator('.ed-paste')
    assert.match(await dialog.locator('p').first().textContent(), /2 names are.*1 name is not in the model/)
    assert.match(
      await dialog.locator('.ed-says').textContent(),
      /2 capabilities get new values. 1 cell does not/,
    )
    await keys('Enter')
    assert.equal(await value('Market research', 'maturity'), 4)
    assert.equal(await value('Pricing management', 'target'), 4)
    assert.equal(await value('Pricing management', 'maturity'), 3)
    assert.equal(await total(), 119)
    await undo(/^Paste 2 columns for 2 capabilities$/)

    // An indented list makes capabilities below the active one, and also in the field of a new name.
    await clip('Alpha\n  Beta\n  Gamma\n    Delta\nOmega')
    await cell('Market insight').click()
    await keys('Control+v')
    assert.equal(await value('Delta', 'parent'), 'Gamma')
    assert.equal(await value('Omega', 'parent'), 'Customer and market')
    await undo(/^Paste 5 capabilities$/)
    await cell('Market research').click()
    await keys('Enter', 'Control+v')
    assert.equal(await value('Omega', 'parent'), 'Market insight')
    await undo(/^Paste 5 capabilities$/)
    assert.equal(await total(), 119)

    // A part of a sheet with a column for each level: each name one time, with its level and its value.
    await cell('Market research').click()
    await clip(
      'Level 1\tLevel 2\tLevel 3\tMaturity\r\nWealth\tAdvice\tPlan\t3\r\nWealth\tAdvice\tReview\t4\r\n',
    )
    await keys('Control+v')
    assert.equal(await page.locator('.ed-paste h2').textContent(), 'Paste 4 names')
    await page.getByRole('button', { name: 'Add all as new capabilities' }).click()
    assert.deepEqual(
      [await value('Plan', 'parent'), await value('Advice', 'parent'), await value('Review', 'maturity')],
      ['Advice', 'Wealth', 4],
    )
    await undo(/^Paste 4 capabilities$/)
    // Values for the names that are there, and the new name with them: one undo takes both back.
    const all = await ui.total()
    await clip('Name\tMaturity\r\nMarket research\t4\r\nBrand new\t2\r\n')
    await cell('Competitor intelligence').click()
    await keys('Control+v')
    await page.getByRole('checkbox').check()
    await page.getByRole('button', { name: 'Set the values' }).click()
    assert.equal(await value('Brand new', 'maturity'), 2)
    assert.equal(await value('Market research', 'maturity'), 4)
    await undo(/^Paste Maturity for 1 capability, and add 1 capability$/)
    assert.equal(await ui.total(), all)
    await ui.close()
  }

  // The owner of a group ----------------------------------------------------------------------------
  {
    const names = ['Emma Clarke', 'Nora Quist']
    const model = {
      name: 'Owners',
      roots: [
        {
          id: 'pay',
          name: 'Payments',
          cost: 9,
          children: [
            { id: 'cards', name: 'Cards', children: [{ id: 'issue', name: 'Issue cards', cost: 4 }] },
            { id: 'clear', name: 'Clearing', cost: 5 },
          ],
        },
        { id: 'risk', name: 'Risk', children: [{ id: 'fraud', name: 'Fraud', cost: 2 }] },
      ],
      sets: {
        owners: {
          label: 'Owner',
          role: 'units',
          items: [
            { id: 'p1', name: names[0], capabilities: ['pay', 'issue', 'fraud'] },
            { id: 'p2', name: names[1], capabilities: ['risk'] },
          ],
        },
      },
    }
    const ui = await start('', { model })
    const { page, keys, type, cell, value, undo } = ui
    const owners = (id) =>
      page.evaluate(
        (id) =>
          (window.atlasApp.work.atlas.input.sets.owners.items ?? [])
            .filter((i) => i.capabilities.includes(id))
            .map((i) => i.name),
        id,
      )
    // A group with an owner of its own changes too, or all below it would have two. One without stays without.
    await cell('Payments').click()
    for (let i = 0; i < 3; i++) await keys('Shift+ArrowDown')
    const bar = page.locator('.ed-bulk')
    await bar.getByLabel('Column to change').selectOption({ label: 'Owner' })
    await bar.getByLabel('How to change it').selectOption({ label: 'to only' })
    await bar.getByLabel('New value').fill(names[1])
    await bar.getByRole('button', { name: 'Set' }).click()
    assert.equal(
      await ui.toast(),
      'Owner of 3 capabilities changed. 1 capability has no names of its own, and no change',
    )
    assert.deepEqual(
      [await owners('pay'), await owners('issue'), await owners('clear'), await owners('cards')],
      [[names[1]], [names[1]], [names[1]], []],
    )
    await undo(/^Set Owner of 3 capabilities to Nora Quist$/)
    assert.deepEqual(await owners('pay'), [names[0]])

    // One name gets another name everywhere. A name that is there already takes the place.
    const rename = async (to) => {
      await cell('Fraud', 's:owners').click({ button: 'right' })
      await page
        .getByRole('menuitem', { name: /^Rename .* everywhere/ })
        .first()
        .click()
      await page.getByLabel('New name').fill(to)
      const says = await page.locator('.ed-panel .ed-says').textContent()
      await keys('Enter')
      return says
    }
    assert.equal(await rename('Emma Holm'), '3 capabilities have this name.')
    assert.deepEqual(await owners('issue'), ['Emma Holm'])
    await undo(/^Rename Emma Clarke to Emma Holm everywhere$/)
    assert.equal(await rename(names[1]), 'Nora Quist is there already. The two become one.')
    assert.deepEqual([await owners('fraud'), await owners('risk')], [[names[1]], [names[1]]])
    await undo(/^Rename Emma Clarke to Nora Quist everywhere$/)

    // A removed capability takes its cost out of the group above it, and the message says so.
    await cell('Clearing').click()
    await keys('Delete')
    assert.equal(await value('Payments', 'cost'), 4)
    assert.match(
      await ui.toast(),
      /^Removed Clearing\. Cost of Payments goes from 9 to 4\. .* from 11 to 6/,
    )
    await undo(/^Remove Clearing$/)
    assert.equal(await value('Payments', 'cost'), 9)
    await ui.close()
  }

  // Many rows, find, sort and columns ---------------------------------------------------------------
  {
    const ui = await start('')
    const { page, keys, type, cell, at, value, undo, names } = ui
    const bar = page.locator('.ed-bulk')
    const set = async (column, how, text) => {
      await bar.getByLabel('Column to change').selectOption({ label: column })
      await bar.getByLabel('How to change it').selectOption({ label: how })
      if (text) await bar.getByLabel('New value').fill(text)
      await bar.getByRole('button', { name: 'Set' }).click()
    }
    await cell('Market research').click()
    for (let i = 0; i < 39; i++) await keys('Shift+ArrowDown')
    assert.equal(await bar.locator('b').textContent(), '40 capabilities')
    const spend = await value('Market research', 'spend')
    await set('Target', 'to', '4')
    // The keys work in the grid again, with no click.
    assert.ok(await page.evaluate(() => Boolean(document.activeElement?.closest('.ed-row'))))
    // Groups keep their calculated value, and a row that has the value already is not a change.
    assert.equal(
      await ui.toast(),
      'Target of 19 capabilities changed. 11 capabilities have it already. 10 capabilities keep their calculated value',
    )
    assert.equal(await value('Customer offboarding', 'target'), 4)
    assert.equal(await value('Customer strategy', 'target'), undefined)
    await undo(/^Set Target of 19 capabilities to 4$/)
    assert.equal(await value('Customer offboarding', 'target'), 3)
    await set('Yearly spend', '+', '1.5')
    assert.equal(await value('Market research', 'spend'), spend + 1.5)
    await undo(/^Add 1\.5 to Yearly spend of 30 capabilities$/)
    await set('Organisation units', 'add', 'Lab')
    assert.ok((await value('Market research', 'units')).includes('Lab'))
    await undo(/^Add Lab to Organisation units of 30 capabilities$/)
    assert.ok(!(await value('Market research', 'units')).includes('Lab'))
    // Ctrl adds single rows. The bar moves and removes them.
    await cell('Product strategy').click()
    await cell('Pricing management').click({ modifiers: ['Control'] })
    assert.equal(await bar.locator('b').textContent(), '2 capabilities')
    await bar.getByRole('button', { name: 'Move to…' }).click()
    await type('treasury')
    await keys('ArrowDown', 'Enter')
    await undo(/^Move 2 capabilities to /)
    await bar.getByRole('button', { name: 'Remove' }).click()
    assert.equal(await ui.total(), 117)
    await undo(/^Remove 2 capabilities$/)

    // Tab goes from the cells to the bar, and F6 goes there also from the names. The rows stay selected.
    const spot = () =>
      page.evaluate(() => {
        const a = document.activeElement
        return a.closest('.ed-bulk')
          ? a.getAttribute('aria-label')
          : a.closest('.ed-row')
            ? 'grid'
            : a.tagName
      })
    await cell('Market research', 'm:maturity').click()
    await keys('Shift+ArrowDown', 'Shift+ArrowDown', 'Tab')
    assert.deepEqual(
      [await spot(), await bar.locator('b').textContent()],
      ['Column to change', '3 capabilities'],
    )
    await keys('Tab', 'Tab')
    await type('4.1')
    await keys('Escape')
    assert.deepEqual([await spot(), await bar.locator('b').textContent()], ['grid', '3 capabilities'])
    await keys('Tab', 'Tab', 'Tab', 'Enter')
    assert.equal(await spot(), 'grid')
    await undo(/^Set Maturity of 3 capabilities to 4\.1$/)
    await cell('Market research').click()
    await keys('Shift+ArrowDown', 'F6')
    assert.deepEqual(
      [await spot(), await bar.locator('b').textContent()],
      ['Column to change', '2 capabilities'],
    )
    await keys('F6')
    assert.equal(await spot(), 'grid')
    await keys('Escape')
    assert.ok(await bar.isHidden())

    // Filter by name, by a column without a value, and by a condition.
    await keys('Control+f')
    await type('pricing man')
    await page.waitForFunction(() => /^1 of 119/.test(document.querySelector('.ed-status').textContent))
    assert.deepEqual(await names(), ['Product management', '  Product lifecycle', '    Pricing management'])
    await keys('Enter')
    assert.equal(await at(), 'Pricing management|name')
    await keys('Control+f', 'Escape')
    assert.ok((await names()).length > 20)
    await page.locator('.ed-head [data-col="m:decision"]').click()
    await page.getByRole('menuitem', { name: 'Show only rows without a value' }).click()
    const empty = await ui.status()
    assert.match(empty, /^\d+ of 119 rows$/)
    await page.locator('.ed-tag .close').click()
    await page.locator('#ed-filter').click()
    await page.getByRole('menuitem', { name: 'A condition on a column…' }).click()
    await page.getByLabel('Column', { exact: true }).selectOption({ label: 'Maturity' })
    await page.getByLabel('Condition').selectOption({ label: 'is below' })
    await page.getByLabel('Value', { exact: true }).fill('2')
    await keys('Enter')
    assert.equal(await ui.status(), '3 of 119 rows')
    // A row does not go away while the user works on it.
    await cell('Product retirement', 'm:maturity').click()
    await type('4')
    await keys('Enter')
    assert.equal(await cell('Product retirement', 'm:maturity').textContent(), '4')
    await page.getByRole('button', { name: 'Filter again' }).click()
    assert.equal(await ui.status(), '2 of 119 rows')
    await undo(/^Set Maturity of Product retirement to 4$/)
    await page.locator('.ed-tag .close').first().click()

    // A list of ids from another part of Atlas, and the way to one capability.
    await page.evaluate(() => {
      window.atlasApp.editor.only(['pricing', 'market-research'], 'No owner')
    })
    assert.equal(await ui.status(), '2 of 119 rows')
    assert.match(await page.locator('.ed-tag').textContent(), /No owner/)
    assert.match(await at(), /^Market research\|/)
    await page.locator('.ed-tag .close').click()
    await page.getByRole('button', { name: 'Show level 1' }).click()
    await page.evaluate(() => window.atlasApp.editor.reveal('pricing'))
    assert.match(await at(), /^Pricing management\|/)

    // Sort to a flat list, and back.
    await page.locator('.ed-head [data-col="m:spend"]').click()
    await page.getByRole('menuitem', { name: 'Highest first' }).click()
    const amounts = await page
      .locator('.ed-row')
      .evaluateAll((all) =>
        all
          .sort((x, y) => x.ariaRowIndex - y.ariaRowIndex)
          .map((r) => Number(r.querySelector('[data-col="m:spend"]').textContent)),
      )
    assert.deepEqual(
      amounts,
      [...amounts].sort((x, y) => y - x),
    )
    assert.equal((await names())[0], 'Software engineering')
    await page.getByRole('button', { name: 'Back to the tree' }).click()
    assert.ok((await names()).some((n) => n.startsWith('  ')))

    // Columns: add one, with what it opens, then change it, hide it, move it and remove it.
    const head = (key) => page.locator('.ed-head [data-col="' + key + '"]')
    const action = async (key, name) => {
      await head(key).click()
      await page.getByRole('menuitem', { name, exact: true }).click()
    }
    await page.locator('#ed-add').click()
    await page.getByRole('menuitem', { name: 'Column…' }).click()
    await type('Audit date')
    await page.getByRole('radio', { name: /^Date/ }).check()
    assert.match(await page.locator('.ed-says').textContent(), /view/)
    await page.locator('.ed-dialog .solid').click()
    const [who, column] = (await at()).split('|')
    assert.equal(column, 'm:audit-date')
    await type('25/12/2026')
    await keys('Enter')
    assert.equal(await value(who, 'audit-date'), '2026-12-25')
    await undo(/^Set Audit date of .* to 2026-12-25$/)
    await undo(/^Add the column Audit date$/)
    assert.equal(await head('m:audit-date').count(), 0)

    await action('m:maturity', 'Settings…')
    assert.match(
      await page.locator('.ed-says').textContent(),
      /^87 of 87 capabilities.*views need this column/,
    )
    await page.locator('.ed-dialog input').first().fill('Health')
    // Limits outside the scale would give all capabilities the same colour.
    await page.getByLabel('Amber starts at').fill('15')
    await page.getByLabel('Green starts at').fill('20')
    await page.locator('.ed-dialog .solid').click()
    assert.equal(
      await page.locator('.ed-says').textContent(),
      'The two limits must be in the scale, from 1 to 5.',
    )
    await page.getByLabel('Amber starts at').fill('2.5')
    await page.getByLabel('Green starts at').fill('3,5')
    await page.locator('.ed-dialog .solid').click()
    const facts = () => page.evaluate(() => window.atlasApp.work.model.measures.maturity)
    const measure = await facts()
    assert.deepEqual([measure.label, measure.bands, measure.type], ['Health', [2.5, 3.5], 'number'])
    // Another direction turns the colours, and the views use it.
    await action('m:maturity', 'Settings…')
    await page.locator('.ed-dialog select').filter({ hasText: 'A high value is bad' }).selectOption('bad')
    assert.equal(await page.getByLabel('Red starts at').inputValue(), '3.5')
    await page.locator('.ed-dialog .solid').click()
    assert.deepEqual([(await facts()).bands, (await facts()).high], [[2.5, 3.5], 'bad'])
    const worst = () =>
      page.evaluate(() => window.atlasApp.work.atlas.measures.get('maturity').bands.map((b) => b.worst))
    assert.deepEqual(await worst(), [false, false, true])
    await undo(/^Change the column Health$/)
    await undo(/^Change the column Health$/)
    assert.equal(await head('m:maturity').textContent(), 'Maturity')

    await action('m:maturity', 'Move right')
    assert.equal(await page.locator('.ed-head .ed-cell').nth(2).getAttribute('data-col'), 'm:maturity')
    await action('m:maturity', 'Hide')
    assert.equal(await head('m:maturity').count(), 0)
    await page.locator('#ed-columns').click()
    await page.getByRole('menuitemcheckbox', { name: 'Maturity' }).click()
    await keys('Escape')
    assert.equal(await head('m:maturity').count(), 1)
    await action('m:maturity', 'Remove the column')
    assert.equal(await value('Market research', 'maturity'), undefined)
    await undo(/^Remove the column Maturity$/)
    assert.equal(await value('Market research', 'maturity'), 3)
    await ui.close()

    // What a user hides and moves in a sample stays with the copy that the first change makes.
    const sample = await start('')
    const order = () =>
      sample.page.locator('.ed-head .ed-cell').evaluateAll((l) => l.slice(0, 4).map((x) => x.dataset.col))
    const act = async (col, label) => {
      await sample.page.locator('.ed-head [data-col="' + col + '"]').click()
      await sample.page.getByRole('menuitem', { name: label }).click()
    }
    await act('m:target', 'Hide')
    await act('m:spend', 'Move left')
    const was = await order()
    assert.deepEqual(was, ['name', 'm:maturity', 'm:spend', 'm:importance'])
    await sample.cell('Market research', 'm:maturity').click()
    await sample.type('5')
    await sample.keys('Enter')
    await sample.page.evaluate(() => window.atlasApp.work.flush())
    await sample.page.reload()
    await sample.page.waitForSelector('#stage-a svg')
    await sample.page.evaluate(
      () => document.getElementById('table').hidden && document.getElementById('table-open').click(),
    )
    await sample.page.waitForSelector('.ed-row')
    assert.equal(await sample.value('Market research', 'maturity'), 5)
    assert.deepEqual(await order(), was)
    await sample.close()
  }

  // Only the rows that the filter found -----------------------------------------------------------------
  {
    const ui = await start('?model=retail-bank')
    const { page, keys, cell, at, value, undo, clip, total } = ui
    const find = async (text) => {
      const last = await page.locator('.ed-status').textContent()
      await page.locator('.ed-find input').fill(text)
      await page.waitForFunction((t) => document.querySelector('.ed-status').textContent !== t, last)
    }
    // Some capabilities, and the grey groups and domains above them.
    await find('customer s')
    const found = await ui.status()
    const n = Number(found.split(' ')[0])
    const grey = await page.locator('.ed-row.dim:visible').count()
    assert.ok(n > 1 && grey > 1, found)
    await keys('Enter', 'Control+a')
    assert.equal(await page.locator('.ed-bulk b').textContent(), n + ' capabilities')
    assert.equal(await page.locator('.ed-row.dim[aria-selected=true]').count(), 0)
    const inside = await page.evaluate(() => {
      const ids = [...document.querySelectorAll('.ed-row[aria-selected=true]')].map((r) => r.dataset.id)
      const all = new Set()
      const visit = (x) => (all.add(x.id), x.children.forEach(visit))
      for (const id of ids) visit(window.atlasApp.work.atlas.full.find(id))
      return all.size
    })
    await keys('Delete')
    assert.equal(await total(), 119 - inside)
    assert.ok((await ui.toast()).includes(inside + ' in all'), await ui.toast())
    // Nothing is left on the screen, and the undo still works. The filter shows what it showed before.
    await undo(/^Remove \d+ capabilities with/)
    assert.equal(await ui.status(), found)
    await keys('Control+y')
    await keys('Control+z')
    assert.equal(await ui.status(), found)

    // A column of values goes past the grey rows.
    await find('')
    await page.locator('#ed-filter').click()
    await page.getByRole('menuitem', { name: 'A condition on a column…' }).click()
    await page.getByLabel('Column', { exact: true }).selectOption({ label: 'Maturity' })
    await page.getByLabel('Condition').selectOption({ label: 'is below' })
    await page.getByLabel('Value', { exact: true }).fill('2')
    await keys('Enter')
    await cell('Product retirement', 'm:maturity').click()
    await clip('3\r\n4\r\n5\r\n')
    await keys('Control+v')
    assert.deepEqual(
      [
        await value('Product retirement', 'maturity'),
        await value('Sales and service', 'maturity'),
        await value('Customer offboarding', 'maturity'),
        await value('Data quality management', 'maturity'),
      ],
      [3, undefined, 4, 5],
    )
    await undo(/^Paste Maturity for 3 capabilities$/)
    await page.locator('.ed-tag .close').first().click()

    // A group shows the average of its parts. Ctrl and D does not take the values of the parts away.
    await page.getByRole('button', { name: 'Show all levels' }).click()
    await page.evaluate(() => window.atlasApp.editor.reveal('market-insight'))
    await cell('Market insight', 'm:maturity').click()
    await cell('Competitor intelligence', 'm:maturity').click({ modifiers: ['Shift'] })
    const last = await ui.undoes()
    await keys('Control+d')
    assert.equal(await ui.undoes(), last)
    assert.equal(await value('Market research', 'maturity'), 3)
    assert.match(await ui.toast(), /^Market insight has no Maturity of its own/)

    // A move into a capability with a cost: the total stays, and the user reads the new values.
    await cell('Competitor intelligence').click()
    await keys('Tab')
    assert.equal(
      await ui.toast(),
      'Yearly spend of Market research goes from 1.2 to 1.8 million euro, and the total stays 388.3',
    )
    await undo(/^Move Competitor intelligence into Market research$/)
    assert.match(await at(), /^Competitor intelligence/)
    await ui.close()
  }

  // What a person types: numbers with a comma, long texts, and a column with one text ---------------------
  {
    const ui = await start('?model=retail-bank')
    const { page, keys, type, cell, value, undo, clip } = ui
    const spend = async (text) => {
      await cell('Market research', 'm:spend').click()
      await type(text)
      await keys('Enter')
      return value('Market research', 'spend')
    }
    assert.equal(await spend('0,250'), 0.25)
    assert.equal(await spend('1,250'), 1.25)
    assert.equal(await ui.toast(), 'Atlas reads “1,250” as 1.25. If it is 1250, write 1250')
    assert.equal(await spend('12..5'), 1.25)
    assert.match(await page.locator('.ed-why').textContent(), /is not a number/)
    await keys('Escape')
    await clip('0,280\r\n0,125\r\n1,600\r\n')
    await cell('Market research', 'm:spend').click()
    await keys('Control+v')
    assert.deepEqual(
      [await value('Market research', 'spend'), await value('Customer behaviour analytics', 'spend')],
      [0.28, 1.6],
    )
    await undo(/^Paste Yearly spend for 3 capabilities$/)

    // A definition with line ends does not change when a person only looks at it.
    await page.locator('#ed-columns').click()
    await page.getByRole('menuitemcheckbox', { name: 'Description' }).click()
    await keys('Escape')
    const text = 'The study of markets.\nIt has surveys.'
    await cell('Market research', 'f:description').click()
    await clip('"' + text + '"\r\n')
    await keys('Control+v')
    const last = await ui.undoes()
    await keys('F2')
    assert.equal(await page.locator('.ed-input').inputValue(), text)
    await keys('Enter')
    assert.equal(await value('Market research', 'description'), text)
    assert.equal(await ui.undoes(), last)
    await cell('Market research', 'f:description').dblclick()
    await keys('End', 'Alt+Enter')
    await type('And data.')
    await keys('Enter')
    assert.equal(await value('Market research', 'description'), text + '\nAnd data.')
    await ui.close()
  }
  {
    const roots = ['Pipeline', 'Offers', 'Pricing', 'Partners'].map((name, i) => ({
      id: 's' + i,
      name,
      maturity: [3, 4, 2, 'TBD'][i],
    }))
    const ui = await start('', { model: { name: 'Workshop', roots } })
    const { page, keys, type, cell, value } = ui
    await cell('Partners', 'm:maturity').click()
    await type('3')
    await keys('Enter')
    assert.equal(await value('Partners', 'maturity'), 3)
    await page.locator('.ed-head [data-col="m:maturity"]').click()
    await page.getByRole('menuitem', { name: 'Settings…' }).click()
    const holds = page.getByLabel('It holds')
    assert.equal(await holds.inputValue(), 'number')
    await holds.selectOption('text')
    await page.locator('.ed-dialog .solid').click()
    assert.equal(await value('Partners', 'maturity'), '3')
    await page.locator('.ed-head [data-col="m:maturity"]').click()
    await page.getByRole('menuitem', { name: 'Settings…' }).click()
    await holds.selectOption('number')
    await page.locator('.ed-dialog .solid').click()
    assert.equal(await value('Partners', 'maturity'), 3)
    await ui.close()
  }

  // Needs and Supplies: the links of the model as names in a cell ------------------------------------------
  {
    const ui = await start('')
    const { page, keys, type, cell, at, undo } = ui
    const links = (id) =>
      page.evaluate(
        (id) =>
          window.atlasApp.work.model.links
            .filter((l) => l.to === id || l.from === id)
            .map((l) => l.from + ' > ' + l.to + (l.delay === undefined ? '' : ' ' + l.delay)),
        id,
      )
    const before = await links('market-research')
    await cell('Market research', 'l:needs').click()
    // The names come from the model. A name that it does not have stays in the cell.
    await keys('Enter')
    await type('product str')
    await page.getByRole('option', { name: 'Product strategy' }).click()
    await type(' (2 h); Bookng')
    await keys('Enter')
    assert.equal(await page.locator('.ed-why').textContent(), 'No capability has the name “Bookng”')
    await keys('Control+a')
    await type('Product strategy (2 h)')
    await keys('Escape', 'Enter')
    await type('Product strategy (2 h)')
    await keys('Enter')
    assert.equal(await at(), 'Competitor intelligence|l:needs')
    assert.equal(await cell('Market research', 'l:needs').textContent(), 'Product strategy (2 h)')
    assert.match(await cell('Product strategy', 'l:feeds').textContent(), /Market research \(2 h\)/)
    assert.deepEqual(await links('market-research'), [...before, 'product-strategy > market-research 2'])
    await undo(/^Set Needs of Market research to Product strategy \(2 h\)$/)
    assert.equal(await at(), 'Market research|l:needs')
    assert.deepEqual(await links('market-research'), before)
    // The bar gives it to some rows. The one with this name does not need itself.
    await keys('Shift+ArrowDown', 'Shift+ArrowDown', 'Tab', 'Tab', 'Tab')
    await type('Market research')
    await keys('Escape', 'Tab', 'Tab', 'Tab', 'Tab', 'Enter')
    assert.equal(await ui.toast(), 'Needs of 2 capabilities changed. A capability cannot need itself')
    await undo(/^Add Market research to Needs of 2 capabilities$/)

    // A pasted tree with one name two times. Each link goes to the capability of its own line.
    const paths = () =>
      page.evaluate(() => {
        const { full } = window.atlasApp.work.atlas
        const path = (id) => [full.find(id).parent?.name, full.find(id).name].filter(Boolean).join('/')
        return window.atlasApp.work.model.links
          .slice(window.linksBefore)
          .map((l) => path(l.to) + ' < ' + path(l.from) + (l.delay === undefined ? '' : ' ' + l.delay))
      })
    await page.evaluate(() => (window.linksBefore = window.atlasApp.work.model.links.length))
    await ui.clip(
      [
        ...['Domain\tCapability\tNeeds', 'Shop\tOffers\tCare / Slots (4 h)', 'Shop\tSlots\t'],
        ...['Care\tSlots\tMarket research', 'Desk\tDesk\tShop / Slots; Shop'],
      ].join('\r\n'),
    )
    await cell('Market research').click()
    await keys('Control+v')
    const dialog = page.locator('.ed-paste')
    assert.match(await dialog.locator('tbody').textContent(), /Care \/ Slots \(4 h\)/)
    await page.getByRole('button', { name: 'Add all as new capabilities' }).click()
    assert.deepEqual(await paths(), [
      'Shop/Offers < Care/Slots 4',
      'Care/Slots < Market insight/Market research',
      'Desk/Desk < Shop/Slots',
      'Desk/Desk < Market insight/Shop',
    ])
    assert.doesNotMatch(await ui.toast(), /did not fit/)
    // The next sheet changes them, and one of them needs a capability that is new.
    await ui.clip(
      [
        ...['Domain\tCapability\tNeeds', 'Shop\tOffers\tCare / Slots (2 h); Returns', 'Shop\tSlots\t'],
        ...['Care\tSlots\t', 'Care\tReturns\tCare / Slots'],
      ].join('\r\n'),
    )
    await keys('Escape', 'Control+v')
    assert.match(await dialog.locator('.ed-says').textContent(), /1 cell does not fit/)
    await page.getByRole('checkbox').check()
    assert.equal(await dialog.locator('.ed-says').textContent(), '1 capability gets new values.')
    await page.getByRole('button', { name: 'Set the values' }).click()
    assert.deepEqual((await paths()).sort(), [
      'Care/Returns < Care/Slots',
      'Care/Slots < Market insight/Market research',
      'Desk/Desk < Market insight/Shop',
      'Desk/Desk < Shop/Slots',
      'Shop/Offers < Care/Returns',
      'Shop/Offers < Care/Slots 2',
    ])
    await undo(/^Paste Needs for 1 capability, and add 1 capability$/)
    await undo(/^Paste 7 capabilities$/)
    await ui.close()

    // A model without links has the columns when a person wants them, also after a new start.
    const small = await start('?model=small-city')
    const heads = () => small.page.getByRole('columnheader').allInnerTexts()
    assert.deepEqual(await heads(), ['Capability'])
    await small.page.click('#ed-columns')
    await small.page.getByRole('menuitemcheckbox', { name: 'Needs' }).click()
    await small.keys('Escape')
    assert.deepEqual(await heads(), ['Capability', 'Needs'])
    await small.cell('Elder Care', 'l:needs').click()
    await small.type('housing support')
    await small.keys('Enter')
    assert.equal(await small.cell('Elder Care', 'l:needs').textContent(), 'Housing Support')
    assert.deepEqual(await small.page.evaluate(() => window.atlasApp.work.model.links), [
      { from: '1.4', to: '1.3' },
    ])
    await small.close()
  }

  // Unusual models ------------------------------------------------------------------------------------
  {
    const ui = await start('', { model: { name: 'Empty', roots: [{ id: 'new', name: 'New capability' }] } })
    const { page, keys, type, names, clip, undo, value } = ui
    assert.equal(await ui.status(), 'An empty model')
    await type('Sales')
    await keys('Enter')
    await type('Pipeline')
    await keys('Tab', 'Enter')
    await type('Offers')
    await keys('Enter', 'Escape')
    assert.deepEqual(await names(), ['Sales', '  Pipeline', '  Offers'])
    await keys('Control+a', 'Delete', 'Escape')
    assert.equal(await ui.status(), 'An empty model')
    // Rows of a spreadsheet become a model with columns.
    await clip(
      'Domain\tCapability\tMaturity\tCost\tOwner\nSales\tPipeline\t3\t10,5\tAnn; Bo\nSales\tOffers\t4\t2,25\tBo',
    )
    await page.getByRole('button', { name: 'Paste from the clipboard' }).click()
    await page.waitForSelector('.ed-head [data-col="m:Maturity"]')
    assert.deepEqual(await names(), ['Sales', '  Pipeline', '  Offers'])
    assert.equal(await value('Pipeline', 'Cost'), 10.5)
    await undo(/^Paste 3 capabilities$/)
    assert.equal(await ui.status(), 'An empty model')
    await ui.close()
  }
  {
    const roots = Array.from({ length: 300 }, (_, i) => ({ name: 'Item ' + (i + 1) }))
    const ui = await start('', { model: { name: 'List', roots } })
    const { page, keys } = ui
    assert.equal(await ui.status(), '300 capabilities')
    assert.ok(!(await page.locator('.ed-levels').isVisible()))
    await keys('ArrowRight')
    assert.equal(await ui.at(), 'Item 1|name')
    await keys('Control+End')
    assert.equal(await ui.at(), 'Item 300|name')
    await keys('Control+Home', 'ArrowDown', 'Tab')
    assert.equal(await ui.value('Item 2', 'parent'), 'Item 1')
    await ui.close()
  }
  {
    const long =
      'Management of all contracts with outside suppliers of information technology services and of equipment in each country'
    const twice = [
      { name: 'Reporting', maturity: 2 },
      { name: 'Reporting', maturity: 4 },
    ]
    const children = [
      { name: 'Reporting', children: twice },
      { name: long + ' too', maturity: 5 },
    ]
    const ui = await start('', { model: { name: 'One', roots: [{ name: long, children }] } })
    const { page, keys, cell, clip } = ui
    assert.equal(await ui.status(), '3 capabilities in 2 domains')
    assert.equal(await cell(long).getAttribute('title'), long)
    assert.ok(
      await page.evaluate(() => {
        const box = document.querySelector('.ed-box')
        return box.scrollWidth <= box.clientWidth
      }),
    )
    // An equal name is a question, and nothing changes without an answer.
    await clip('Reporting\t5')
    await keys('Control+v')
    assert.match(
      await page.locator('.ed-paste p').first().textContent(),
      /more than one time, so CapViz leaves it out/,
    )
    await keys('Escape')
    assert.equal(await ui.undoes(), null)
    // The only domain can have a level below it, but it cannot move into itself.
    await cell(long).click()
    await keys('Tab')
    assert.match(await ui.toast(), /No capability above it/)
    await ui.close()
  }

  // A large model: the grid draws only what the screen shows, and the keys do not wait for the view. -------
  {
    const ui = await start('?model=universal-bank')
    const { page, keys, type, cell } = ui
    assert.equal(await ui.status(), '3,073 capabilities on 5 levels, 2,230 at the lowest level')
    await page.getByRole('button', { name: 'Show all levels' }).click()
    assert.equal(await page.locator('.ed-grid').getAttribute('aria-rowcount'), '3074')
    assert.ok((await page.locator('.ed-row').count()) < 100)
    await keys('Control+End')
    assert.equal(await page.locator('.ed-row.at').getAttribute('aria-rowindex'), '3074')
    await keys('Control+Home', 'ArrowDown', 'ArrowDown', 'ArrowDown')
    // The pictures of all views need some seconds after the start.
    await page.waitForFunction(
      () => {
        const n = document.querySelectorAll('#rail img[src]').length
        const still = n === window.had
        window.had = n
        return still
      },
      null,
      { polling: 1500, timeout: 60_000 },
    )
    await page.evaluate(() => {
      window.times = {}
      const note = (e) => {
        const from = performance.now()
        const kind = e.key === 'Enter' ? 'commit' : 'key'
        requestAnimationFrame(() => {
          const c = new MessageChannel()
          c.port1.onmessage = () => (window.times[kind] ??= []).push(performance.now() - from)
          c.port2.postMessage(0)
        })
      }
      addEventListener('keydown', note, true)
    })
    await keys('ArrowRight', 'ArrowRight')
    for (let i = 0; i < 12; i++) {
      await type(String(1 + (i % 5)))
      await page.waitForTimeout(40)
      await keys('Enter')
      await page.waitForTimeout(60)
    }
    const times = await page.evaluate(() => window.times)
    const middle = (list) => Math.round(list.sort((x, y) => x - y)[list.length >> 1])
    const [key, commit] = [middle(times.key), middle(times.commit)]
    console.log('3,073 capabilities, middle of 12: a key ' + key + ' ms, a change ' + commit + ' ms')
    // The limits have space for a slow computer of a test.
    assert.ok(key < 100, 'a key needs ' + key + ' ms')
    assert.ok(commit < 400, 'a change needs ' + commit + ' ms')
    // A change comes before the view knows the new row. The user stays in this row.
    const place = await page.locator('.ed-row.at').getAttribute('aria-rowindex')
    for (let i = 0; i < 4; i++) {
      await page.waitForTimeout(260)
      await keys('3', 'Enter')
    }
    assert.equal(await page.locator('.ed-row.at').getAttribute('aria-rowindex'), String(Number(place) + 4))
    // A change of 100 capabilities or more keeps a version first.
    await cell('Customer and market').click()
    await keys('Delete')
    assert.match(
      await ui.toast(),
      /^Removed Customer and market with \d+ capabilities inside\. The total of Yearly spend goes from 1,457\.68 to [\d.,]+ million euro\. Undo brings it back$/,
    )
    await page.waitForFunction(async () =>
      (await window.atlasApp.work.versions()).some((v) => v.name.startsWith('Before: Remove')),
    )
    await keys('Control+z')
    assert.equal(await ui.total(), 3073)
    // The view opens another part of the model for the new selection. The open cell and the selection stay.
    const far = async (from, to) => {
      const find = page.locator('.ed-find input')
      await find.fill(from)
      await cell(from).click()
      await page.waitForTimeout(600)
      await find.fill(to)
      await cell(to).click()
    }
    const [one, two] = await page.evaluate(() => {
      const { leaves } = window.atlasApp.work.atlas
      return [leaves[3], leaves.at(-3)].map((n) => n.name)
    })
    await far(one, two)
    await keys('ArrowRight')
    await type('4')
    await page.waitForTimeout(900)
    await type('.5')
    await keys('Enter')
    assert.equal(await ui.value(two, 'maturity'), 4.5)
    await keys('Control+z')
    await ui.close()
  }

  // A phone: a list with one value, and a sheet at the bottom. ------------------------------------------
  {
    const ui = await start('', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    const { page, cell, value } = ui
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.equal(await wide(), 0)
    assert.equal(await page.locator('.ed-head .ed-cell').count(), 2)
    await cell('Market research').tap()
    await page.locator('.ed-sheet').getByLabel('Maturity').fill('4')
    await page.keyboard.press('Enter')
    assert.equal(await value('Market research', 'maturity'), 4)
    assert.equal(await wide(), 0)
    // A wrong value says so in the sheet, because the sheet is in front of the page.
    await page.locator('.ed-sheet').getByLabel('Maturity').fill('15')
    await page.keyboard.press('Enter')
    assert.equal(
      await page.locator('.ed-note.bad').textContent(),
      'Maturity goes from 1 to 5. The old value stays',
    )
    assert.equal(await value('Market research', 'maturity'), 4)
    // The browser takes a closed sheet away a moment later, so for a moment there are two.
    await page.getByRole('button', { name: 'Add below' }).tap()
    await page.locator('.ed-sheet[open] input').fill('From the phone')
    await page.locator('.ed-sheet[open] .solid').tap()
    assert.equal(await value('From the phone', 'parent'), 'Market insight')
    // The message has an undo, because the one of the page is far above the list.
    await page.locator('.ed-sheet[open]').getByRole('button', { name: 'Remove' }).tap()
    assert.equal(await value('From the phone', 'parent'), null)
    await page.locator('#toast button').tap()
    assert.equal(await value('From the phone', 'parent'), 'Market insight')
    await ui.close()
  }

  assert.deepEqual(errors, [])
  console.log(
    'Editor: keys, menus, drag, copy, paste, many rows, filter, sort, columns, undo and phone pass',
  )
} finally {
  await b?.close()
  server.kill()
}
