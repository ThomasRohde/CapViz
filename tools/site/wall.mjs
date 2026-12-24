// The wall of views on the home page. The groups and their order are here, and the views come from
// the library: a view that is not in a group goes to the group of its family, and a name that the
// library does not have any more is left out.
import { views } from '../../dist/capviz.js'
import { escape } from './shell.mjs'
import { scene } from './views.mjs'

/**
 * `large` views come first and get four places. `tint` is the ground for a picture that is white, and
 * `family` is where a new view goes.
 */
const groups = [
  {
    name: 'The full picture',
    says: 'What we do, and what belongs together.',
    sign: ['#087961', '#ffffff'],
    tint: '#eef7f3',
    family: 'overview',
    large: ['constellations', 'map'],
    small: ['wordmap', 'periodic', 'deep'],
  },
  {
    name: 'The money',
    says: 'Where it goes, and what it buys.',
    sign: ['#ffcf4a', '#102b35'],
    tint: '#fff6dd',
    family: 'strategy',
    large: ['territory', 'balance', 'autumn'],
    small: ['receipt', 'relief', 'mobile', 'orchard'],
  },
  {
    name: 'The gaps',
    says: 'How far we are from the target, and what holds us back.',
    sign: ['#2b6cb0', '#ffffff'],
    tint: '#e8f1ff',
    family: 'quality',
    large: ['eyes', 'circuit', 'iris'],
    small: ['garden', 'ladders', 'fog', 'spread'],
  },
  {
    name: 'The risks',
    says: 'What can stop us, and who feels it.',
    sign: ['#a8482a', '#ffffff'],
    tint: '#fbeee6',
    family: 'connection',
    large: ['iceberg', 'sealevel', 'forecast'],
    small: ['shockwave', 'fortress', 'outage', 'clockwork', 'bedrock'],
  },
  {
    name: 'The work',
    says: 'Who does it, and how it flows.',
    sign: ['#5b46a8', '#ffffff'],
    tint: '#f5effc',
    large: ['pinball'],
    small: ['transit', 'spectrum', 'patchwork', 'score', 'compass', 'contact', 'pulse'],
  },
  {
    name: 'The changes',
    says: 'What moves, and what is in the way.',
    sign: ['#102b35', '#ffffff'],
    tint: '#eef3f5',
    family: 'change',
    large: ['ascent'],
    small: ['zipper', 'arrivals', 'division', 'table', 'loom', 'redline'],
  },
]

const known = (ids) => ids.filter((id) => views.some((v) => v.id === id))
const named = new Set(groups.flatMap((g) => [...g.large, ...g.small]))
const free = views.filter((v) => !named.has(v.id))
export const wall = groups.map((g) => ({
  ...g,
  large: known(g.large),
  small: [
    ...known(g.small),
    ...free
      .filter((v) => (groups.find((h) => h.family === v.family) ?? groups.at(-1)) === g)
      .map((v) => v.id),
  ],
}))

/** All ways to put `count` squares of two by two on a grid where some cells are taken. */
function* squares(count, rows, columns, taken, from = 0) {
  if (!count) return void (yield [])
  for (let at = from; at < (rows - 1) * columns; at++) {
    if (at % columns === columns - 1) continue
    const cells = [at, at + 1, at + columns, at + columns + 1]
    if (cells.some((c) => taken.has(c))) continue
    for (const rest of squares(count - 1, rows, columns, new Set([...taken, ...cells]), at + 1))
      yield [at, ...rest]
  }
}

/**
 * The place of each tile in a group, so that no cell stays empty. The sign of the group starts at the
 * top left and takes what is left over. Large tiles do not stand in one line, and do not touch when
 * there is another way. `turn` gives each group a different picture.
 */
function places({ large, small }, columns, turn) {
  for (let four = large.length; four >= 0; four--) {
    const cells = four * 4 + large.length - four + small.length
    const wide = columns - (cells % columns)
    const rows = (cells + wide) / columns
    const sign = new Set(Array.from({ length: wide }, (_, i) => i))
    const cost = (list) =>
      list.reduce((sum, a, i) => {
        const [x, y] = [a % columns, Math.floor(a / columns)]
        return list.slice(i + 1).reduce((s, b) => {
          const [dx, dy] = [Math.abs((b % columns) - x), Math.abs(Math.floor(b / columns) - y)]
          return s + (dy === 0 ? 3 : 0) + (dx === 0 ? 3 : 0) + (dx <= 2 && dy <= 2 ? 1 : 0)
        }, sum)
      }, 0)
    const ways = [...squares(four, rows, columns, sign)].map((list) => [cost(list), list])
    if (!ways.length) continue
    const least = Math.min(...ways.map(([c]) => c))
    const best = ways.filter(([c]) => c === least)
    const list = best[(turn * 2 + 1) % best.length][1]
    const taken = new Set([...sign, ...list.flatMap((a) => [a, a + 1, a + columns, a + columns + 1])])
    const open = Array.from({ length: rows * columns }, (_, i) => i).filter((i) => !taken.has(i))
    const area = (at, across, down) =>
      `${Math.floor(at / columns) + 1} / ${(at % columns) + 1} / span ${down} / span ${across}`
    return {
      sign: area(0, wide, 1),
      tiles: [...list.map((at) => area(at, 2, 2)), ...open.map((at) => area(at, 1, 1))],
    }
  }
}

const near = (hex) => parseInt(hex.slice(1, 3), 16) > 250 && parseInt(hex.slice(5, 7), 16) > 250

function tile(id, i, group, wide, narrow) {
  const { title, question } = views.find((v) => v.id === id)
  const drawn = scene(id, [720, 450], { legend: false })
  const white = near(drawn.ground)
  const large = i < group.large.length ? ' large' : ''
  return `<a class="tile${large}${white ? ' white' : ''}" href="views/${id}/" data-view="${id}" style="--wide: ${wide.tiles[i]}; --narrow: ${narrow.tiles[i]}; --ground: ${white ? group.tint : drawn.ground}; --tile-ink: ${drawn.ink}"><b>${escape(question)}</b><span class="name"><span>${escape(title)}</span><span></span></span><span class="art"><img src="og/views/${id}-small.webp" width="480" height="300" alt="" loading="lazy" decoding="async" /></span></a>`
}

/** The HTML of the wall. The page has all questions and pictures before a script runs. */
export const html = () =>
  wall
    .map((group, turn) => {
      const ids = [...group.large, ...group.small]
      const wide = places(group, 6, turn)
      const narrow = places(group, 4, turn)
      const [ground, ink] = group.sign
      return `<section class="ask"><header style="--wide: ${wide.sign}; --narrow: ${narrow.sign}; --ground: ${ground}; --tile-ink: ${ink}"><h3>${group.name}</h3><p>${group.says}</p></header><div class="tiles">
${ids.map((id, i) => tile(id, i, group, wide, narrow)).join('\n')}
</div></section>`
    })
    .join('\n')
