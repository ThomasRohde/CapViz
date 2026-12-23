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

function tile({ id, name, question, learn }, first) {
  const [ground, ink] = color(id)
  return `<a class="game" href="${id}/" style="--band: ${ground}; --band-ink: ${ink}">
  <span class="shot"><img src="../og/play/${id}.webp" width="1280" height="800" alt="" ${first ? 'fetchpriority="high"' : 'loading="lazy"'} /></span>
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
  <p>Each game asks one question. The board is always the same model of 87 capabilities. Play one with your team before you discuss the real map.</p>
</section>
<section class="games" aria-label="Games">
${games.map((g, i) => tile(g, i === 0)).join('\n')}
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

/** One game. The page has no scroll of its own, so that the game has all of the window. */
function room(game, next) {
  const { id, name, question, learn } = game
  const [ground, ink] = color(id)
  const path = `play/${id}/`
  const description = `${question} ${learn} A short game on a business capability map. The bank is invented.`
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
    ${data({ '@context': 'https://schema.org', '@type': 'VideoGame', name, description, url: address + path, gamePlatform: 'Web browser', isAccessibleForFree: true })}
  </head>
  <body class="room" style="--ground: ${ground}; --ground-ink: ${ink}">
    <header class="top">
      <a class="brand" href="../../"><img src="../../web/mark.svg" width="26" height="26" alt="" /><span>CapViz</span></a>
      <a href="../">All games</a>
      <h1>${escape(name)}</h1>
      <a class="next" href="../${next.id}/">Next<span>: ${escape(next.name)}</span></a>
    </header>
    <iframe src="../${id}.html" title="${escape(name)}" allow="clipboard-write; autoplay"></iframe>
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
    // The large pictures are only the source of the small ones.
    ...files('site/play', 'play').filter((f) => !f.path.startsWith('play/shots/')),
    ...files('site/og/play', 'og/play'),
    { path: 'play.css', from: 'site/play.css' },
  ]
}
