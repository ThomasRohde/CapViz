import type { Atlas } from '../model/atlas.js'
import { ModelError } from '../model/types.js'
import {
  clashesIn,
  faultOf,
  isAlone,
  isLow,
  pointsOf,
  readingOf,
  slideAtlas,
  slideLevels,
  slideScene,
} from '../scene/slide.js'
import type { Place } from '../scene/slide.js'
import { screenSize, slideSize } from '../office/size.js'
import type { Detail } from '../scene/detail.js'
import { drawView, stillGuide } from '../scene/frame.js'
import type { DrawOptions, Scene } from '../scene/frame.js'
import { random } from '../scene/geometry.js'
import type { Mark } from '../scene/node.js'
import type { ThemeInput } from '../scene/theme.js'
import { viewOf } from '../views/index.js'
import { Data, support } from '../views/view.js'
import type { Support, View } from '../views/view.js'
import { factOf } from './ask.js'
import { filterOf, find, marksOf } from './filter.js'
import { headlines } from './headline.js'
import { isOnly, onlyScene } from './only.js'
import { many, number } from './say.js'
import type { Found, Headline, Look } from './types.js'

/** How the drawings look: the size of the place on the slide, and the colours. */
export interface Paper extends Place {
  theme?: ThemeInput
}
/** A picture with all that a slide needs from it. */
export interface Drawn {
  scene: Scene
  /** The answers of the picture, the best one first. */
  headlines: readonly Headline[]
  /** What the filter of the slide finds. */
  found?: Found
  /** True when a board cannot read the names of this model in this view. */
  hard: boolean
  /** True when the picture needs all the room of the slide, so no sentence stands beside it. */
  alone: boolean
  /** The level that the slide must have, when nobody can read its names on this slide. The picture has a higher one. */
  from?: number
}
/** A person can have own sentences on a slide. They keep their room. */
type Pictured = Look & { texts?: readonly string[] }
/** A few small numbers are no problem. Many small or cut names are one. */
const hardOf = (scene: Scene, place: Place) => {
  const reading = readingOf(scene, pointsOf(scene, place))
  return (
    isLow(scene.view, place) ||
    reading.bare > 0 ||
    // A name over another one is two names that nobody can read.
    faultOf(reading, scene) + 2 * clashesIn(scene) > Math.max(3, reading.names * 0.15)
  )
}

/** What a person must know about a slide with this picture: its level, or the names that nobody can read. */
export interface Care {
  says: string
  /** The level of the slide, when it is a higher one than that of the picture. */
  level?: number
}
/**
 * A person chose the level on the screen. When its names do not fit with 10 points, the slide shows a higher level, and
 * the person must hear it before the file is there.
 */
export function careOf(atlas: Atlas, look: Pictured, paper: Paper = slideSize): Care | undefined {
  const { hard, scene, from } = pictureOf(atlas, look, paper)
  const { level } = scene.atlas.options
  if (from !== undefined && level !== undefined)
    return {
      says: `Level ${from} has more names than this slide can show with 10 points or more. So the slide shows level ${level}.`,
      level,
    }
  return hard
    ? {
        says: 'This picture has more names than this slide can show with 10 points or more. Some names are small, cut or missing.',
      }
    : undefined
}

/** The part of the model that a picture is about, with all its levels. */
export const partOf = (atlas: Atlas, look: Look) =>
  look.focus === undefined ? atlas.full : atlas.full.with({ focus: look.focus })

/**
 * A long list needs the side of the slide, so a picture with a filter, or with the rows of an asked fact, is never over
 * the full width.
 */
const placeOf = ({ where, asked, texts }: Pictured, { width, height, wide, whole }: Paper): Place => {
  if (where !== undefined || asked !== undefined) return { width, height }
  return { width, height, ...(wide && { wide }), ...(whole && !texts?.length && { whole }) }
}

/** Can this view show the model at the size of a slide? It does not draw, so it is fast. */
export function ready(
  atlas: Atlas,
  look: Look,
  paper: Paper = slideSize,
): { view: View; shows: Atlas; support: Support } {
  const view = viewOf(look.view)
  const shows = slideAtlas(partOf(atlas, look), view, placeOf(look, paper), look)
  return { view, shows, support: support(shows, view, look.encode) }
}

/** Why a slide has no picture now, in one sentence. Without a reason, it can be drawn. */
export function lost(atlas: Atlas, look: Look, paper: Paper = slideSize): string | undefined {
  const here = (id: string) => atlas.full.find(id) !== undefined
  if (look.focus !== undefined && !here(look.focus) && atlas.full.root?.id !== look.focus)
    return `The part ${look.focus} is not in the model now.`
  try {
    const { view, shows, support: s } = ready(atlas, look, paper)
    if (!s.ready)
      return `The model has no data for this picture now. ${s.missing.map((m) => m.hint).join(' ')}`
    const params = Object.entries(look.params ?? {})
    // A view takes another capability when this one is not there. That is a different answer, so it is not good.
    if (view.follows !== undefined) {
      const id = look.params?.[view.follows]
      if (typeof id === 'string' && id && !here(id)) return `The capability ${id} is not in the model now.`
    }
    if (look.where !== undefined) filterOf(look.where, partOf(atlas, look))
    // Drawing it is the only sure way to know. The picture stays, so the slide does not draw it again.
    const { scene } = pictureOf(atlas, look, paper)
    for (const [key, value] of params) {
      const p = scene.params.find((q) => q.key === key)
      if (!p) return `The setting ${key} is not in this picture now.`
      if (value === '' || p.type === 'range') continue
      if (p.type === 'capability' ? !here(String(value)) : !p.options.some((o) => o.value === value))
        return `The setting ${p.label} has no ${value} now.`
    }
    return undefined
  } catch (error) {
    if (error instanceof ModelError)
      return /[.!?]$/.test(error.message) ? error.message : error.message + '.'
    throw error
  }
}

/** What a filter finds, as a headline. A filter that finds nothing is also an answer. */
export function foundLine({ ids, of, filter, proof }: Found, atlas: Atlas): Headline {
  const { focus } = atlas.options
  // Without the name of the opened part, the number is not true for the complete model.
  const place = focus === undefined ? undefined : atlas.full.find(focus)?.name
  // The name of the part stands at the beginning, so the condition with the same name says nothing new.
  const rest = filter.conditions.filter(
    (c) => !(c.sign === '=' && ['domain', 'in'].includes(c.column) && c.value === place),
  )
  const says =
    rest.length && rest.length < filter.conditions.length ? rest.map((c) => c.says).join(', ') : filter.says
  return {
    text: `${place === undefined ? '' : `In ${place}, `}${ids.length ? number(ids.length) : place === undefined ? 'None' : 'none'} of ${many(of, 'capability', 'capabilities')} ${ids.length > 1 ? 'fit' : 'fits'}: ${says}`,
    nodes: [...new Set(ids.flatMap((id) => atlas.visible(id)?.id ?? []))],
    proof,
  }
}

// The app and the file need the same picture some times: for the plan, the review, the preview and the slides. A
// picture of a large model takes long, so the last ones stay here for as long as the model lives.
const kept = new WeakMap<Atlas, Map<string, Drawn>>()
const most = 24

/**
 * Draw the picture of a slide. The same slide, model and paper give the same picture again. A fault of one view must
 * not stop a deck, so it becomes a `ModelError` as well: the plan takes another view, and a review tells the reason.
 */
export function pictureOf(atlas: Atlas, look: Pictured, paper: Paper = slideSize): Drawn {
  try {
    return drawnOf(atlas, look, paper)
  } catch (error) {
    if (error instanceof ModelError) throw error
    const fault = new ModelError(
      'no-picture',
      `CapViz cannot draw ${viewOf(look.view).title} with this data`,
    )
    fault.cause = error
    throw fault
  }
}

/**
 * A sentence that a person selected beside a picture, as a headline. The rows are its capabilities, with the values
 * that the picture has for them. The first sentence is enough for a title.
 */
export function sentenceOf(scene: Scene, finding: number): Headline | undefined {
  const { text, nodes } = scene.findings[finding - 1] ?? { text: '', nodes: [] }
  if (!nodes.length) return undefined
  const { atlas, view, notes, support } = scene
  const data = new Data(atlas, view, support.encoding, scene.bands)
  // Some views tell a value for each capability, such as an hour. For the others, it is the data of the picture.
  const told = nodes.map((id) => new Map(notes.get(id)))
  const labels = [...new Set(told.flatMap((n) => [...n.keys()]))].slice(0, 4)
  const measures = view.channels.flatMap((c) => (c.kind === 'measure' ? (data.maybe(c.key) ?? []) : []))
  const bound = labels.length ? [] : measures.slice(0, 4)
  const columns = labels.length ? labels : bound.map((m) => (m.unit ? `${m.label}, ${m.unit}` : m.label))
  const valuesOf = (id: string, i: number) => {
    const node = atlas.find(id)
    return labels.length ? labels.map((c) => told[i].get(c)) : bound.map((m) => node && m.of(node))
  }
  return {
    text: stillGuide(text)
      .split(/(?<=[.!?])\s+(?=\p{Lu})/u)[0]
      .replace(/\.$/, ''),
    nodes: [...nodes],
    proof: {
      how: `The picture ${view.title} tells it. ${nodes.length > 1 ? 'The rows are its capabilities' : 'The row is its capability'}${columns.length ? ', with the values of the picture' : ''}.`,
      columns,
      rows: nodes.map((id, i) => ({
        id,
        name: atlas.full.find(id)?.name ?? id,
        values: valuesOf(id, i),
      })),
    },
  }
}

/**
 * The number of a sentence is a number in the list of one level. A person counts in the picture on the screen, and
 * a slide can show a higher level with other sentences. So the sentence comes from a picture for the screen.
 */
export const sentenceFor = (part: Atlas, { view, params, encode, detail, finding }: Look) =>
  finding === undefined
    ? undefined
    : sentenceOf(drawView(part, viewOf(view), { ...screenSize, params, encode, detail, uid: 'x' }), finding)

/** The numbers of a text, without the number of a level. */
const numbersOf = (text: string) =>
  new Set(text.replace(/\blevel \d+/g, '').match(/\d+(?:[.,]\d+)*/g) ?? [])

/**
 * The headlines for a picture of a higher level. The first one can count at the lowest level, when the picture has
 * large numbers of its own level: `26 are ready` next to `2 can start now`. Then the sentence with the numbers of the
 * picture is first.
 */
function agreeing(list: readonly Headline[], scene: Scene): readonly Headline[] {
  const { level } = scene.atlas.options
  if (level === undefined || list.length < 2) return list
  const words = (marks: readonly (Mark | string)[]): string =>
    marks.map((m) => (typeof m === 'string' ? m + ' ' : words(m.children))).join('')
  const drawn = numbersOf(words(scene.marks))
  const seen = (h: Headline) => [...numbersOf(h.text)].filter((n) => drawn.has(n)).length
  const [first] = list
  if (first.text.includes(`at level ${level}`)) return list
  const best = list.find((h) => h.text.includes(`at level ${level}`) && seen(h) > seen(first))
  return best ? [best, ...list.filter((h) => h !== best)] : list
}

function drawnOf(atlas: Atlas, look: Pictured, paper: Paper): Drawn {
  const { full } = atlas
  const pictures = kept.get(full) ?? new Map<string, Drawn>()
  kept.set(full, pictures)
  const { view, params, encode, focus, detail, where, finding, only, asked } = look
  const { theme } = paper
  const place = placeOf(look, paper)
  const key = JSON.stringify([
    view,
    params,
    encode,
    focus,
    detail,
    where,
    finding,
    only,
    asked,
    place,
    theme,
  ])
  let drawn = pictures.get(key)
  if (!drawn) {
    const part = partOf(full, look)
    const found = where === undefined ? undefined : find(filterOf(where, part), part)
    const told = sentenceFor(part, look)
    const fact = asked === undefined ? undefined : factOf(asked, full)
    // The opened part is all that the picture has, so a mark on it tells nothing.
    const own = fact?.nodes.filter((id) => id !== focus)
    const marked = told?.nodes ?? found?.ids ?? (own?.length ? own : undefined)
    // A slide of a company can have less room. It still shows the level of a usual slide, because the headline has
    // the numbers of that level.
    const usual = place.width === slideSize.width && place.height === slideSize.height
    const level = usual ? undefined : slideAtlas(part, viewOf(view), slideSize, look).options.level
    // Two slides with one view can be in one page, so each picture has its own names for its parts.
    const uid = 'd' + Math.floor(random(key)() * 2 ** 32).toString(36)
    let hard = false
    /** A slide with fewer capabilities needs fewer names, so this looks at the model that the picture has. */
    const draw = (atlas: Atlas, of: View, options: DrawOptions) => {
      const made = slideScene(atlas, of, place, options)
      hard = hardOf(made, place)
      return made
    }
    const whole = (detail?: Detail) =>
      draw(part, viewOf(view), {
        theme,
        params,
        encode,
        detail: detail ?? (usual ? undefined : (level ?? 'all')),
        uid,
        over: marked && ((s) => marksOf(marked, part, 10 / pointsOf(s, place))(s)),
      })
    const few = found && isOnly(look, found)
    let scene = few ? onlyScene(part, found, { theme, params, encode, uid }, draw) : whole(detail)
    // A box without its name says nothing to a board. So the slide takes the first higher level with names to read.
    let from: number | undefined
    if (hard && !few) {
      const { level: now = part.levels.length } = scene.atlas.options
      const first = scene
      for (const next of slideLevels(part, viewOf(view), place, { encode })) {
        if (typeof next !== 'number' || next >= now) continue
        scene = whole(next)
        if (hard) continue
        from = now
        break
      }
      if (from === undefined) [scene, hard] = [first, true]
    }
    drawn = {
      scene,
      hard,
      alone: isAlone(scene, place),
      ...(from !== undefined && { from }),
      headlines: [
        ...(told ? [told] : []),
        ...(fact ? [fact] : []),
        ...(found?.of ? [foundLine(found, scene.atlas)] : []),
        ...agreeing(headlines(scene), scene),
      ],
      found: found?.of ? found : undefined,
    }
  }
  // The newest one is the last one, so the first one goes when there are too many.
  pictures.delete(key)
  pictures.set(key, drawn)
  if (pictures.size > most) pictures.delete(pictures.keys().next().value!)
  return drawn
}
