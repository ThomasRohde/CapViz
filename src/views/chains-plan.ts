import { clamp, range } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import { mostChains } from './chains-model.js'
import type { Chain, Part } from './chains-model.js'
import type { Context } from './view.js'

/** More links than this in one chain do not help the reader. The strong rest is one coil. */
const mostLinks = 9

/** One chain in the picture. */
export interface Hung {
  chain: Chain
  /** The links with a name. */
  shown: Part[]
  /** The stronger links, which are one coil. */
  rest: Part[]
  /** The middle of the chain, and the top of its first link. */
  x: number
  y: number
  load: Box
}
/** One beam with its chains. */
export interface Deck {
  box: Box
  beam: Box
  /** The place where the first links hang. */
  top: number
  hung: Hung[]
}
export interface Plan {
  decks: Deck[]
  /** The chains without room. They are stronger than the ones in the picture. */
  more: number
  /** The distance from one chain to the next. */
  step: number
  /** The length of the opening of a link, which is the length of one link in a chain. */
  pitch: number
  /** The thickness of a link that has all of its strength. */
  thick: number
  /** Half of the opening of a link. */
  half: number
  /** The size of the names. */
  text: number
  /** The room for a name beside its link. */
  room: number
  quay: Box
  cells: { columns: number; width: number; height: number }
  /** The length of the ropes between the hook and the load. */
  sling: number
}

/** The letters on the beam and in the list on the quay. A host, such as a slide, can ask for larger ones. */
export const signOf = (floor: number) => {
  const size = Math.max(14, floor),
    small = Math.max(12.5, floor)
  return {
    size,
    small,
    /** The painted part of the beam, and the complete beam. */
    high: size * 1.57,
    beam: 24 + size * 1.57,
    /** One place in the list: its two lines and the space below them. */
    cell: { width: 12.7 * size, height: size + small * 1.44 + 18 },
  }
}
/** The distance from a beam to its first links. */
export const beamGap = 14
/** The parts of a link, for a full thickness of 1: half of the opening, and half of the link. */
const shape = { half: 0.74, out: 1.74 }
/** The hook below the last link, as a part of the length of a link. */
const hook = 0.6

interface Try {
  decks: number
  chains: number
  links: number
  step: number
  pitch: number
  thick: number
  room: number
  load: number
  sling: number
  text: number
  worth: number
}

/** What a place that is too small costs: more, when more of it is missing. */
const lack = (has: number, needs: number) => (has < needs ? 5 + 9 * (1 - has / needs) : 0)
const linksIn = (chain: Chain, most: number) => Math.min(chain.links.length, most)

/** The room for the chains, and the size of the smallest name. */
interface Space {
  width: number
  height: number
  least: number
  /** The height of a beam. */
  beam: number
  /** The longest word in the name of a first link, with the number of its repair before it. */
  word: number
}

/** Test how one number of beams, chains and links fits in the space. */
function test(chains: readonly Chain[], space: Space, decks: number, n: number, links: number): Try {
  const { width, height, least, beam, word } = space
  const across = Math.ceil(n / decks)
  // On the left, the first load needs half a step. On the right, the last names need the most.
  const step = Math.min(width / (across + 0.42), 420)
  const deck = height / decks
  // A load has its rails, a name on two lines and the number of its links.
  const load = clamp(Math.min(step * 0.52, deck * 0.17), least > 11 ? 20 + 3.8 * least : 54, 150)
  const sling = clamp(load * 0.34, 18, 40)
  const rows = Math.max(...chains.slice(0, n).map((k) => linksIn(k, links)))
  const free = deck - beam - load - sling - 46
  // The first link starts one thickness below the trolley, and the thickness is a third of the length.
  const pitch = Math.min(free / (Math.max(rows, 2) + hook + 0.33), 136)
  const thick = Math.min(pitch / 3.05, step / 10.4, 34)
  const room = step - 2 * shape.out * thick - 18
  const whole = Math.min(mostLinks, Math.max(...chains.map((k) => k.links.length)))
  const text = clamp(Math.min(room / 8, pitch / 4.7), least, Math.max(least, n < 4 ? 20 : 15.5))
  const worth =
    3 * (n / Math.min(chains.length, mostChains)) +
    1.1 * (rows / whole) +
    0.9 * Math.min(1.15, pitch / 64) +
    1.1 * Math.min(1.15, room / 116) -
    // Names over names are worse than fewer chains, and fewer chains are worse than fewer links.
    lack(pitch, 3.9 * least) -
    lack(room, 6.9 * least) -
    (room < word ? 2 : 0) -
    (rows < Math.min(4, whole) ? 1.5 : 0) -
    0.12 * decks
  return { decks, chains: n, links, step, pitch, thick, room, load, sling, text, worth }
}

/** Find the best number of beams, of chains and of links with a name. */
function best(chains: readonly Chain[], space: Space): Try {
  const most = Math.min(chains.length, mostChains)
  const longest = Math.min(mostLinks, Math.max(...chains.map((k) => k.links.length)))
  const tries = range(3).flatMap((d) =>
    range(most).flatMap((i) =>
      range(longest).flatMap((k) =>
        // Each beam has a chain, and a chain shows two links or more: the weakest one, and the others.
        d * Math.ceil((i + 1) / (d + 1)) < i + 1 && (k + 1 >= 2 || k + 1 === longest)
          ? [test(chains, space, d + 1, i + 1, k + 1)]
          : [],
      ),
    ),
  )
  return tries.reduce((a, b) => (b.worth > a.worth + 1e-9 ? b : a))
}

export function planOf(c: Context, chains: readonly Chain[], cells: number): Plan {
  const { width, height } = c
  const sign = signOf(c.text.floor)
  const columns = clamp(Math.floor(width / sign.cell.width), 2, Math.max(2, cells))
  const cell = { columns, width: width / columns, height: sign.cell.height }
  const quayHigh = Math.ceil(cells / columns) * cell.height + 26
  const quay = { x: 0, y: height - quayHigh, width, height: quayHigh }
  const least = Math.max(11, c.text.floor)
  const words = chains.slice(0, mostChains).flatMap((k) => k.links[0]?.own.short.split(/[\s-]+/) ?? [])
  const word =
    Math.min(11 * least, Math.max(0, ...words.map((w) => c.text.width(w, least, 700)))) + 2 * least
  const t = best(chains, { width, height: quay.y, least, beam: sign.beam, word })
  const across = Math.ceil(t.chains / t.decks)
  const wide = t.step * (across + 0.42)
  const left = (width - wide) / 2
  const deckHigh = quay.y / t.decks
  const decks = range(t.decks).map((d): Deck => {
    const box = { x: 0, y: d * deckHigh, width, height: deckHigh }
    const beam = { x: 0, y: box.y + 6, width, height: sign.beam }
    const top = beam.y + beam.height + beamGap + t.thick
    const ground = box.y + deckHigh - 14
    const hung = chains.slice(d * across, Math.min(t.chains, (d + 1) * across)).map((chain, i): Hung => {
      const x = left + (i + 0.5) * t.step
      // The links without a value are not strong, so they stay in the picture as long as there is room.
      const cut = chain.links.length > t.links ? t.links - 1 : chain.links.length
      const loadWide = Math.min(t.step - 14, Math.max(2.6 * t.load, 13 * least))
      return {
        chain,
        shown: chain.links.slice(0, cut),
        rest: chain.links.slice(cut),
        x,
        y: top,
        load: { x: x - loadWide / 2, y: ground - t.load, width: loadWide, height: t.load },
      }
    })
    return { box, beam, top, hung }
  })
  return {
    decks,
    more: chains.length - t.chains,
    step: t.step,
    pitch: t.pitch,
    thick: t.thick,
    half: t.thick * shape.half,
    text: t.text,
    room: t.room,
    quay,
    cells: cell,
    sling: t.sling,
  }
}
