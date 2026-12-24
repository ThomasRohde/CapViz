import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { createAtlas, draw, families, toSvg, views } from '../dist/capviz.js'
import { usage } from '../dist/cli/args.js'
import { commands } from '../dist/cli/commands.js'

// `node tools/guide.mjs` writes docs/views.md and the table in docs/cli.md. With `--pictures`, it also draws docs/images/.
const kinds = {
  measure: 'a value for each capability',
  measures: 'values on one scale',
  links: '`links`',
  set: 'a set',
  baseline: '`baseline`',
}
const channel = (c) => {
  const roles = c.roles?.map((r) => '`' + r + '`').join(', ')
  const need =
    c.kind === 'links' || c.kind === 'baseline'
      ? kinds[c.kind]
      : kinds[c.kind] + (roles ? ' with the role ' + roles : '')
  return '| `' + c.key + '` | ' + c.label + ' | ' + need + ' | ' + (c.optional ? 'no' : 'yes') + ' |'
}

export function guide() {
  const atlas = createAtlas(JSON.parse(readFileSync('models/retail-bank.json', 'utf8')))
  const out = [
    '# The ' + views.length + ' views',
    '',
    'Each view answers one question. A view gets its data through channels. CapViz connects a channel to the attribute, the set or the list that fits. To make a different choice, use `encode`, for example `{ encode: { size: "people" } }`.',
    '',
    'You do not know which one to take? [An AI assistant can ask you](recipes.md#let-an-ai-assistant-choose-the-view-with-you), and choose it with you.',
    '',
    'The pictures show an invented bank. This page comes from the code: run `node tools/guide.mjs`.',
  ]
  for (const [family, title] of Object.entries(families)) {
    out.push('', '## ' + title)
    for (const v of views.filter((x) => x.family === family)) {
      const { params } = draw(atlas, v)
      out.push(
        '',
        '### ' + v.title,
        '',
        '**' + v.question + '** ' + v.guide,
        '',
        '![' + v.title + '](images/' + v.id + '.webp)',
        '',
        'Id: `' + v.id + '`',
      )
      if (v.channels.length)
        out.push(
          '',
          '| Channel | Shows | Data | Necessary |',
          '|---|---|---|---|',
          ...v.channels.map(channel),
        )
      if (params.length)
        out.push(
          '',
          ...params.map(
            (p) =>
              '- Parameter `' +
              p.key +
              '`: ' +
              p.label +
              (p.type === 'range'
                ? ', from ' + p.min + ' to ' + p.max + (p.unit ? ' ' + p.unit : '')
                : '') +
              '.',
          ),
        )
    }
  }
  return out.join('\n') + '\n'
}

async function pictures() {
  const { browser } = await import('./browser.mjs')
  const b = await browser()
  const folder = 'docs/images/'
  mkdirSync(folder, { recursive: true })
  const atlas = createAtlas(JSON.parse(readFileSync('models/retail-bank.json', 'utf8')))
  const css = readFileSync('fonts/fonts.css', 'utf8').replace(
    /url\(\s*['"]?([^'")]+)['"]?\s*\)/g,
    (_, f) => 'url(data:font/woff2;base64,' + readFileSync('fonts/' + f).toString('base64') + ')',
  )
  const page = await b.newPage({ viewport: { width: 1600, height: 1200 } })
  // The browser makes the WebP files, so the tool needs no other program.
  const save = async (name, png, width) => {
    const data = await page.evaluate(
      async ([src, width]) => {
        const image = new Image()
        image.src = src
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = Math.round((image.height * width) / image.width)
        const c = canvas.getContext('2d')
        c.imageSmoothingQuality = 'high'
        c.drawImage(image, 0, 0, canvas.width, canvas.height)
        return canvas.toDataURL('image/webp', 0.86)
      },
      ['data:image/png;base64,' + png.toString('base64'), width],
    )
    writeFileSync(folder + name + '.webp', Buffer.from(data.split(',')[1], 'base64'))
  }
  const shoot = async (html, width, height) => {
    const p = await b.newPage({ viewport: { width, height }, deviceScaleFactor: 2 })
    await p.setContent('<!doctype html><style>' + css + 'body{margin:0}</style>' + html)
    await p.evaluate(async () => {
      await Promise.all([...document.fonts].map((f) => f.load()))
    })
    const png = await p.screenshot()
    await p.close()
    return png
  }
  const picture = (v, theme, width, height) =>
    toSvg(draw(atlas, v, { theme, fonts: 'atlas', width, height, uid: v.id + theme, legend: height > 600 }))
  for (const v of views) await save(v.id, await shoot(picture(v, 'light', 1200, 760), 1200, 760), 1400)
  // The demo app.
  const server = spawn(process.execPath, ['tools/serve.mjs'], {
    env: { ...process.env, PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  try {
    const base = String((await once(server.stdout, 'data'))[0])
      .trim()
      .split(' ')[1]
    const app = await b.newPage({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 2 })
    await app.goto(base + 'atlas/?view=territory&select=payment-processing&theme=light')
    await app.waitForSelector('#stage-a svg')
    await app.waitForTimeout(2500)
    await save('atlas', await app.screenshot(), 2000)
  } finally {
    server.kill()
  }
  await b.close()
}

/** The guide to the command line, with the table of all commands. */
export function commandGuide() {
  const rows = commands
    .filter((c) => c.group)
    .map((c) => `| \`${usage(c).replaceAll('|', '\\|')}\` | ${c.summary} |`)
  const table = /^\| Command \| What it gives \|\n(\|.*\n)+/m
  const text = readFileSync('docs/cli.md', 'utf8').replace(/\r\n/g, '\n')
  if (!table.test(text)) throw new Error('docs/cli.md has no table of the commands')
  return text.replace(table, () => ['| Command | What it gives |', '|---|---|', ...rows, ''].join('\n'))
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync('docs/views.md', guide())
  writeFileSync('docs/cli.md', commandGuide())
  if (process.argv.includes('--pictures')) await pictures()
}
