// The pages below /play/: all games on one page, and each game in a frame with a way back.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { address, data, escape, page, repository } from './shell.mjs'

/** The files of the games are in site/play. list.json has their order, names and questions. */
export const games = JSON.parse(readFileSync('site/play/list.json', 'utf8'))

/** The colour round each game is the ground of the game itself. */
const colors = {
  outage: ['#17302b', '#e9f3dc'],
  strategy: ['#1b5a47', '#ffffff'],
  reorg: ['#12453d', '#ffffff'],
  city: ['#0d393d', '#ffffff'],
  duel: ['#ff8fab', '#102b35'],
  vote: ['#f09478', '#102b35'],
  times: ['#cfe6bd', '#102b35'],
  fifty: ['#b9d08f', '#102b35'],
  trumps: ['#f4afc0', '#102b35'],
}
const color = (id) => colors[id] ?? ['#0e2430', '#ffffff']
// Some rules are weaker than others, and a reader must know that before the game.
const notes = {
  fifty: 'The rule that turns money into maturity is invented.',
  vote: 'Seven of the eight voters are invented. You are the eighth.',
}

function files(dir, to) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => {
      const from = join(f.parentPath, f.name).replaceAll('\\', '/')
      return { path: to + from.slice(dir.length), from }
    })
}

/** The picture of a game in two sizes. `wide` is its part of a wide window. */
const shot = (root, id, wide, more) =>
  `<img src="${root}og/play/${id}-800.webp" srcset="${root}og/play/${id}-800.webp 800w, ${root}og/play/${id}.webp 1280w" sizes="(max-width: 820px) 90vw, ${wide}vw" width="1280" height="800" alt="" ${more} />`

function tile({ id, name, question, learn }, i) {
  const [ground, ink] = color(id)
  // The first game has the full row. Below it, the rows have a wide and a narrow place.
  const wide = i === 0 ? 58 : i % 4 < 2 ? 53 : 36
  return `<a class="game" href="${id}/" style="--band: ${ground}; --band-ink: ${ink}">
  <span class="shot">${shot('../', id, wide, i ? 'loading="lazy"' : 'fetchpriority="high"')}</span>
  <span class="say">
    <strong>${escape(question)}</strong>
    <span class="learn">${escape(learn)}${notes[id] ? ' ' + escape(notes[id]) : ''}</span>
    <span class="start">Play ${escape(name)}</span>
  </span>
</a>`
}

function list() {
  const count = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'][
    games.length
  ]
  const main = `<section class="head">
  <h1>${count ?? games.length} games about one bank</h1>
  <p>Each game asks one question. The board is always the same model of 87 capabilities. Play one with your team before you discuss the real map. These are games, so do not take a continuity plan from them.</p>
</section>
<section class="games" aria-label="Games">
${games.map(tile).join('\n')}
</section>
<section class="band-row made">
  <h2>Each game is one HTML file</h2>
  <div>
    <p>The games use the public functions of CapViz: the model, the links, the maps and the movement between them. Read one, change the question, and use your own model.</p>
    <p>The bank and all its values are invented. The rules of each game are assumptions, and each game tells you its rules.</p>
    <p class="actions"><a class="button" href="${repository}/tree/main/site/play">Read the code</a><a class="button quiet" href="../docs/">Make your own</a></p>
  </div>
</section>`
  return page({
    path: 'play/',
    title: 'Games on a capability map | CapViz',
    description: `${count ?? games.length} short games that turn a business capability map into a decision: restore a bank after a failure, find the weak buildings, or test a strategy.`,
    main,
    image: 'og/play/outage.jpg',
    imageAlt: 'Outage night: a board of rooms in a bank, and a clock that shows how much time is left.',
    ground: '#e8f1ff',
    styles: ['play.css'],
  })
}

const describe = ({ question, learn }) =>
  `${question} ${learn} A short game on a business capability map. The bank is invented.`

/**
 * The file of a game. It is also a page of its own, so it tells a search engine that the page with
 * the bar is the right one. A reader without JavaScript gets the way back.
 */
function file(game) {
  const { id } = game
  const html = readFileSync(`site/play/${id}.html`, 'utf8')
  const head = [
    ['rel="canonical"', `<link rel="canonical" href="${address}play/${id}/">`],
    ['name="description"', `<meta name="description" content="${escape(describe(game))}">`],
  ].filter(([sign]) => !html.includes(sign))
  const add = (text, after, more) => {
    if (!after.test(text)) throw new Error(`site/play/${id}.html has no ${after}`)
    return text.replace(after, (found) => found + '\n' + more)
  }
  return add(
    add(html, /<\/title>/, head.map(([, tag]) => tag).join('\n')),
    /<body[^>]*>/,
    '<noscript><p style="position: relative; z-index: 9; margin: 0; padding: 14px 20px; background: #ffcf4a; color: #102b35; font-size: 18px">This game needs JavaScript. <a href="./" style="color: inherit">Read about all games</a></p></noscript>',
  )
}

/** One game. The page has no scroll of its own, so that the game has all of the window. */
function room(game, next) {
  const { id, name, question, learn } = game
  const [ground, ink] = color(id)
  const path = `play/${id}/`
  const description = describe(game)
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escape(name)}: ${escape(question)}</title>
    <meta name="description" content="${escape(description)}" />
    <meta name="theme-color" content="${ground}" />
    <link rel="canonical" href="${address + path}" />
    <link rel="icon" href="../../web/mark.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="../../web/touch.png" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="CapViz" />
    <meta property="og:title" content="${escape(name)}: ${escape(question)}" />
    <meta property="og:description" content="${escape(description)}" />
    <meta property="og:url" content="${address + path}" />
    <meta property="og:image" content="${address}og/play/${id}.jpg" />
    <meta property="og:image:alt" content="${escape(name)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="stylesheet" href="../../fonts/fonts.css" />
    <link rel="stylesheet" href="../../base.css" />
    <link rel="stylesheet" href="../../play.css" />
    <noscript><style>iframe { display: none !important; }</style></noscript>
    ${data({ '@context': 'https://schema.org', '@type': 'VideoGame', name, description, url: address + path, gamePlatform: 'Web browser', isAccessibleForFree: true })}
  </head>
  <body class="room" style="--ground: ${ground}; --ground-ink: ${ink}">
    <header class="top">
      <a class="brand" href="../../" aria-label="CapViz, home page"><img src="../../web/mark.svg" width="26" height="26" alt="" /><span>CapViz</span></a>
      <a href="../">All games</a>
      <h1>${escape(name)}</h1>
      <a class="next" href="../${next.id}/">Next<span>: ${escape(next.name)}</span></a>
    </header>
    <main>
      <noscript>
        <div class="off">
          ${shot('../../', id, 58, '')}
          <div>
            <h2>${escape(question)}</h2>
            <p>${escape(learn)}</p>
            <p>This game needs JavaScript, and this browser does not run it. <a href="../">See the other games</a></p>
          </div>
        </div>
      </noscript>
      <iframe src="../${id}.html" title="${escape(name)}" allow="clipboard-write; autoplay"></iframe>
    </main>
  </body>
</html>
`
}

export async function build() {
  for (const { id } of games)
    if (!existsSync(`site/og/play/${id}.webp`)) throw new Error('Run node tools/site/play-cards.mjs ' + id)
  return [
    { path: 'play/index.html', text: list() },
    ...games.map((g, i) => ({
      path: `play/${g.id}/index.html`,
      text: room(g, games[(i + 1) % games.length]),
    })),
    ...games.map((g) => ({ path: `play/${g.id}.html`, text: file(g) })),
    // The large pictures are only the source of the small ones.
    ...files('site/play', 'play').filter((f) => !/^play\/(shots\/|[^/]+\.html$)/.test(f.path)),
    ...files('site/og/play', 'og/play'),
    { path: 'play.css', from: 'site/play.css' },
  ]
}
