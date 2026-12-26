import { Atlas } from '../model/atlas.js'
import { bandOf, gradesOf, readBands } from '../model/bands.js'
import { sentence } from '../model/count.js'
import { ModelError } from '../model/types.js'
import type { Band, BandsInput, ItemSet, Item, Link, Measure, MeasureType, Node } from '../model/types.js'
import { carry, contrast, legible, mix, ramp, readable } from '../scene/color.js'
import { g } from '../scene/node.js'
import type { Attrs, Child, Mark } from '../scene/node.js'
import type { Box } from '../scene/geometry.js'
import { TextTools } from '../scene/text.js'
import type { FitOptions, Fitted } from '../scene/text.js'
import { pick } from '../scene/theme.js'
import type { Theme } from '../scene/theme.js'

export type Family = 'overview' | 'quality' | 'strategy' | 'connection' | 'change'
export const families: Readonly<Record<Family, string>> = {
  overview: 'What we do and who does it',
  quality: 'How good we are',
  strategy: 'Money and strategy',
  connection: 'What depends on what',
  change: 'Time and change',
}

export type ChannelKind = 'measure' | 'measures' | 'links' | 'set' | 'baseline'

/** One kind of data that a view can show. The host binds it to an attribute, or CapViz does. */
export interface Channel {
  key: string
  label: string
  kind: ChannelKind
  /** The roles that fit, the best one first. */
  roles?: readonly string[]
  /** For a measure. The default is `['number']`. */
  types?: readonly MeasureType[]
  /**
   * What to do when no role fits. `true` uses each attribute or set of the correct type. `'unknown'` uses
   * only one that has no role, because a role says that it is something else. Without `any`, the view stays
   * closed and says what it needs. A host can choose an attribute itself with `encode`.
   */
  any?: boolean | 'unknown'
  optional?: boolean
  /** For links and sets: the view uses those of the full model, also when only a part of it is open. */
  whole?: boolean
  /** The least number of measures, for the kind `measures`. */
  min?: number
  /** For a set, when the view needs more than capabilities, such as times. */
  accept?: (set: ItemSet) => boolean
  /** How to supply the data, in one short sentence. */
  hint: string
}

export type Encoding = Readonly<Record<string, string | readonly string[] | false | undefined>>

export type Param =
  | {
      key: string
      label: string
      type: 'range'
      min: number
      max: number
      step: number
      default: number
      unit?: string
      /** Words for the values, from the lowest one, for example the names of the months. */
      labels?: readonly string[]
    }
  | {
      key: string
      label: string
      type: 'choice'
      options: { value: string; label: string }[]
      default: string
    }
  | { key: string; label: string; type: 'capability'; default: string }

export type ParamValues = Readonly<Record<string, string | number | undefined>>

export interface Missing {
  channel: string
  label: string
  /** What to add, or why the data that is there says nothing here. */
  hint: string
  /** True when the model has this data, but not for the opened part or for this level. */
  elsewhere?: boolean
}

/** What a view can and cannot show for one model. */
export interface Support {
  view: string
  ready: boolean
  /** The attribute, set or list that each channel uses. */
  encoding: Record<string, string | string[]>
  missing: Missing[]
  /** The part of the capabilities that has all required values, from 0 to 1. */
  coverage: number
}

export interface Finding {
  text: string
  /** The capabilities that the sentence is about. */
  nodes: string[]
}

export type Legend =
  | { type: 'ramp'; label: string; colors: string[]; from: string; to: string }
  | { type: 'items'; label?: string; items: LegendItem[] }
  | { type: 'art'; label: string; width: number; height: number; marks: Mark[] }
export interface LegendItem {
  label: string
  color: string
  shape?: 'square' | 'dot' | 'line' | 'ring' | 'dash'
}

export interface View {
  id: string
  title: string
  /** The one question that the view answers. */
  question: string
  family: Family
  /** How to read the view, in short sentences. */
  guide: string
  channels: readonly Channel[]
  params?: (data: Data) => Param[]
  /** The capability parameter that follows a selection. */
  follows?: string
  /**
   * The view follows each link where the model gives it, with `chainOf` or `simulate`. So it is also true below the
   * level of the links. All other views of links stop at that level.
   */
  chained?: boolean
  /** Its picture has only the links inside an opened part. Then a finding counts those that leave the part. */
  inner?: boolean
  /** A colour behind the view, when the plain ground does not fit. */
  ground?: (theme: Theme) => string
  /** The width divided by the height that suits the view best. */
  aspect?: number
  /**
   * The least size for a clear drawing: the side of a square with the same area. A smaller one is
   * made at this size, and shown smaller.
   */
  least?: number
  /**
   * How much the view shows with readable names at 1200 by 800. The default is 200 capabilities.
   * A larger model is drawn at a higher level, and a reader can open each part of it.
   */
  limit?: number
  /**
   * The most capabilities that the view can draw in a short time. A host that asks for more levels gets
   * the deepest level below this number. Without it, there is no such limit.
   */
  most?: number
  /**
   * The same as `limit`, for a drawing with the size of a sheet of paper: A3 or larger. A person can stand near a
   * sheet on the wall, so it has more names in the same space. Without it, `limit` is for all sizes.
   */
  paper?: number
  /** What `limit` counts: the visible capabilities, the groups, or a number of your own. */
  counts?: 'capabilities' | 'groups' | ((data: Data) => number)
  /**
   * For a view that shows more when a reader zooms in: the place of each capability in the full drawing.
   * The view draws again at each step of a zoom, and `c.window` is the part that is visible.
   */
  sheet?: (atlas: Atlas, width: number, height: number) => ReadonlyMap<string, Box>
  draw: (c: Context) => void
}

/** Make a view of your own. It gets the same data, theme, text tools and support as a built-in view. */
export const defineView = (view: View): View => view

/** A measure that is bound to a channel. */
export interface Bound {
  id: string
  label: string
  unit: string
  low: number
  high: number
  measure: Measure
  of: (node: Node) => number | undefined
  /** The value as a part of the scale, from 0 to 1. */
  part: (node: Node) => number | undefined
  text: (value: number | undefined) => string
  /** The number without its unit. With bands, it has the digits that show on which side of a limit it is. */
  short: (value: number) => string
  /** The bands of the scale, from the host or from the model. */
  bands?: readonly Band[]
}

/**
 * From this value, a capability is important, or high in another measure. It is the upper quarter of the scale: 4 of
 * 5, and 75 of 100. On a scale with four steps, such as Low, Medium, High and Very high, it is the two highest ones.
 */
export function highFrom(m: Bound): number {
  const { low, high } = m
  const steps = high - low
  if (steps === 3) return high - 1
  const v = low + 0.75 * steps
  // Without whole numbers at both ends, it is not a scale with steps.
  return steps > 3 && Number.isInteger(low) && Number.isInteger(high) ? Math.ceil(v - 1e-9) : v
}

/** Limits for the colours of one drawing, for each measure. */
export type Bands = Readonly<Record<string, BandsInput | undefined>>

export const decimal = (v: number) => {
  const a = Math.abs(v)
  const r = a >= 100 ? Math.round(v) : Math.round(v * 10) / 10
  return r.toLocaleString('en-GB', { maximumFractionDigits: 1 })
}

/** A number with one decimal, or with more when it would else read as a value of another band: 1.96, not 2. */
function apart(v: number, bands: readonly Band[]) {
  const band = bandOf(bands, v)
  const text = decimal(v)
  for (let digits = Math.abs(v) >= 100 ? 0 : 1; digits < 6; digits++) {
    const r = Number(v.toFixed(digits))
    if (bandOf(bands, r) === band)
      return digits < 2 ? text : r.toLocaleString('en-GB', { maximumFractionDigits: digits })
  }
  return text
}

/** The data of a view after its channels are bound. */
export class Data {
  constructor(
    readonly atlas: Atlas,
    readonly view: View,
    readonly encoding: Readonly<Record<string, string | string[]>>,
    /** The bands that the host gives for this drawing. They are stronger than those of the model. */
    readonly limits: Bands = {},
  ) {}

  has(key: string) {
    return this.encoding[key] !== undefined
  }

  maybe(key: string): Bound | undefined {
    const id = this.encoding[key]
    const measure = typeof id === 'string' ? this.atlas.measures.get(id) : undefined
    if (!measure) return undefined
    const bound = this.bind(measure)
    return key === 'target' ? this.toTarget(bound) : bound
  }

  /** The value of today and the target, when the view compares the two. */
  private get compared() {
    const today = this.view.channels.find((ch) => ch.kind === 'measure' && ch.roles?.includes('maturity'))
    const [now, target] = [today?.key ?? '', 'target'].map((key) => {
      const id = this.encoding[key]
      return typeof id === 'string' ? this.atlas.measures.get(id) : undefined
    })
    return now && target && now !== target ? { now, target } : undefined
  }

  /**
   * The target beside the value of today. In a group, some parts can have only one of the two. Then the target is the
   * value of today with the mean gap of the parts that have both, so that all views give the same gap. It never leaves
   * the scale: when only weak parts have a target, their gap can be larger than the room above the mean of the group.
   */
  private toTarget(target: Bound): Bound {
    const { atlas, compared } = this
    if (!compared) return target
    const { now } = compared
    return this.bind(target.measure, (node) => {
      const [a, b] = [atlas.number(now, node), target.of(node)]
      if (a === undefined || b === undefined) return b
      const gap = atlas.gap(now, target.measure, node)
      if (gap === undefined || Math.abs(b - a - gap) < 1e-9) return gap === undefined ? undefined : b
      return Math.min(Math.max(a + gap, Math.min(target.low, a)), Math.max(target.high, a))
    })
  }

  /** The exact gap of each group in which only some parts have both values, and how many these are. */
  protected partGaps() {
    const { atlas, compared } = this
    if (!compared) return []
    return atlas.nodes.flatMap((node) => {
      const pair = atlas.pair(compared.now, compared.target, node)
      if (!pair || pair.part[0] === pair.part[1]) return []
      const gap = Math.round((pair.target - pair.now) * 100) / 100
      return [{ node, text: decimal(gap) + ', in ' + pair.part[0] + ' of ' + count(pair.part[1], 'part') }]
    })
  }

  measure(key: string): Bound {
    const m = this.maybe(key)
    if (!m) throw new ModelError('missing-data', this.view.title + ' needs a measure for ' + key)
    return m
  }

  measures(key: string): Bound[] {
    const ids = this.encoding[key] ?? []
    return (typeof ids === 'string' ? [ids] : ids).map((id) => this.bind(this.atlas.measures.get(id)!))
  }

  set(key: string): ItemSet | undefined {
    const id = this.encoding[key]
    return typeof id === 'string' ? this.atlas.sets.get(id) : undefined
  }

  get links(): Link[] {
    return this.atlas.links
  }

  bind(measure: Measure, of = (node: Node) => this.atlas.number(measure, node)): Bound {
    const date = measure.type === 'date'
    // The scale of a date is the age in months, up to the oldest one, when the model does not give it.
    const [low, high] =
      date && !this.atlas.input.measures?.[measure.id]?.domain
        ? oldest(this.atlas, measure)
        : measure.domain
    const unit = date ? 'months' : measure.unit
    const own = measure.type === 'number' || date ? this.limits[measure.id] : undefined
    const read = own && readBands(own, measure.role)
    if (typeof read === 'string')
      throw new ModelError('invalid-bands', 'The option `bands` for ' + measure.id + ' ' + read, measure.id)
    const bands = read ? read.bands : measure.bands
    const short = bands ? (v: number) => apart(v, bands) : decimal
    return {
      id: measure.id,
      bands,
      short,
      label: measure.label,
      unit,
      low,
      high,
      measure,
      of,
      part: (node) => {
        const v = of(node)
        return v === undefined
          ? undefined
          : high > low
            ? Math.max(0, Math.min(1, (v - low) / (high - low)))
            : 1
      },
      text: (v) =>
        v === undefined ? 'no data' : short(v) + (unit ? (unit === '%' ? '' : ' ') + unit : ''),
    }
  }
}

/** The scale of a date: from now to the oldest one, in months. */
export const oldest = (atlas: Atlas, measure: Measure): [number, number] => [
  0,
  Math.max(1, ...atlas.leaves.map((l) => atlas.number(measure, l) ?? 0)),
]

/** Facts about the work, which say nothing about how good it is. */
const separate = new Set(['automation', 'visibility'])

/** Different measures can stand side by side only on one scale, so take the largest set that has one. */
function sameScale(measures: readonly Measure[]): string[] {
  const sets = new Map<string, string[]>()
  for (const m of measures) {
    const key = m.unit + ' ' + m.domain.join(' ')
    sets.set(key, [...(sets.get(key) ?? []), m.id])
  }
  return [...sets.values()].sort((a, b) => b.length - a.length)[0] ?? []
}

/** What each kind of set does, for a part of the model where it does nothing. */
const absent: Readonly<Record<string, string>> = {
  programmes: 'No programme works in',
  journeys: 'No journey goes through',
  products: 'No product uses',
  units: 'No owner or unit is given for',
  systems: 'No system supports',
  goals: 'No goal needs',
}

/** Why data that is in the model says nothing about the opened part, or about this level. */
function reason(atlas: Atlas, ch: Channel, id: string): string {
  const { name, options } = atlas
  if (ch.kind === 'links')
    return options.level !== undefined && atlas.with({ level: undefined }).written.length
      ? 'Each link is inside one capability at this level. Choose a deeper level.'
      : `No capability in ${name} needs another one in it.`
  if (ch.kind !== 'set')
    return `No capability in ${name} has a value for ${atlas.measures.get(id)?.label ?? id}.`
  const set = atlas.sets.get(id)
  if (set?.items.some((i) => i.nodes.length)) return `${set.label}: ${name} has too few for this picture.`
  return (absent[set?.role ?? ''] ?? `Nothing in the list ${set?.label ?? id} is about`) + ` ${name}.`
}

/** Bind each channel of a view, and tell which data is missing. */
export function support(atlas: Atlas, view: View, encode: Encoding = {}): Support {
  const encoding: Record<string, string | string[]> = {}
  const missing: Missing[] = []
  const used = new Set<string>()
  let coverage = 1
  // An amount that is 0 everywhere has no parts, so no view can share it out.
  const nothing = (m: Measure) =>
    m.type === 'number' &&
    m.aggregate === 'sum' &&
    atlas.memo('nothing ' + m.id, () => atlas.leaves.every((l) => !(atlas.number(m, l) ?? 0)))
  const all = [...atlas.measures.values()].filter((m) => m.coverage > 0 && !nothing(m))
  const fits = (m: Measure, ch: Channel) => (ch.types ?? ['number']).includes(m.type)
  for (const v of Object.values(encode)) if (typeof v === 'string') used.add(v)
  const chosen = all.filter((m) => used.has(m.id))
  for (const ch of view.channels) {
    const wish = encode[ch.key]
    let found: string | string[] | undefined
    if (wish === false) found = undefined
    else if (ch.kind === 'measure') {
      if (typeof wish === 'string') {
        const m = atlas.measures.get(wish)
        if (!m) throw new ModelError('unknown-measure', 'The model has no attribute with the name ' + wish)
        if (!fits(m, ch))
          throw new ModelError(
            'wrong-type',
            view.title + ' cannot use ' + wish + ' for ' + ch.label.toLowerCase() + '. It is a ' + m.type,
          )
        found = nothing(m) ? undefined : wish
      } else {
        for (const role of ch.roles ?? [])
          found ??= all.find((m) => m.role === role && fits(m, ch) && !used.has(m.id))?.id
        // A measure that the user chose for another channel can serve this one too. Then the view stays open.
        if (!ch.optional) found ??= chosen.find((m) => fits(m, ch) && ch.roles?.includes(m.role ?? ''))?.id
        if (!found && ch.any)
          found = all
            .filter((m) => fits(m, ch) && !used.has(m.id) && !(ch.any === 'unknown' && m.role))
            .sort((a, b) => b.coverage - a.coverage)[0]?.id
        if (ch.any && !ch.optional)
          found ??= chosen.find((m) => fits(m, ch) && !(ch.any === 'unknown' && m.role))?.id
      }
      if (typeof found === 'string') {
        used.add(found)
        if (!ch.optional) coverage = Math.min(coverage, atlas.measures.get(found)!.coverage)
      }
    } else if (ch.kind === 'measures') {
      const ids = Array.isArray(wish)
        ? wish.filter((id) => atlas.measures.has(id))
        : ch.roles?.length && all.some((m) => ch.roles!.includes(m.role ?? '') && fits(m, ch))
          ? all.filter((m) => ch.roles!.includes(m.role ?? '') && fits(m, ch)).map((m) => m.id)
          : ch.any
            ? sameScale(all.filter((m) => fits(m, ch) && !separate.has(m.role ?? '')))
            : []
      if (ids.length >= (ch.min ?? 1)) found = ids
      if (found && !ch.optional)
        coverage = Math.min(coverage, ...ids.map((id) => atlas.measures.get(id)!.coverage))
    } else if (ch.kind === 'set') {
      const sets = [...(ch.whole ? atlas.full : atlas).sets.values()].filter(
        (s) => s.items.some((i) => i.nodes.length) && (ch.accept?.(s) ?? true),
      )
      if (typeof wish === 'string') {
        if (!atlas.sets.has(wish))
          throw new ModelError('unknown-set', 'The model has no set with the name ' + wish)
        found = wish
      } else {
        for (const role of ch.roles ?? []) found ??= sets.find((s) => s.role === role)?.id
        if (!found && ch.any) found = sets.find((s) => ch.any === true || !s.role)?.id
      }
    } else if (ch.kind === 'links')
      // A link between two large groups is one too. The picture then stops at the level of these groups.
      found = [atlas, ...(ch.whole ? [atlas.full] : [])].some((a) => a.links.length + a.broad.length)
        ? 'links'
        : undefined
    else found = atlas.input.baseline ? 'baseline' : undefined
    if (found !== undefined) encoding[ch.key] = found
    else if (!ch.optional) missing.push({ channel: ch.key, label: ch.label, hint: ch.hint })
  }
  if (missing.length && atlas !== atlas.full) {
    const full = support(atlas.full, view, encode).encoding
    for (const m of missing) {
      const id = full[m.channel]
      if (id === undefined) continue
      m.elsewhere = true
      m.hint = reason(atlas, view.channels.find((ch) => ch.key === m.channel)!, [id].flat()[0])
    }
  }
  return {
    view: view.id,
    ready: !missing.length,
    encoding,
    missing,
    coverage: missing.length ? 0 : coverage,
  }
}

const shapes = new Set(['rect', 'path', 'circle', 'ellipse'])
/** The first mark in a tree that passes a test. */
function within(mark: Mark, test: (m: Mark) => boolean): Mark | undefined {
  for (const c of mark.children) {
    if (typeof c === 'string') continue
    const found = test(c) ? c : within(c, test)
    if (found) return found
  }
  return undefined
}

/** How the host wants the names. */
export interface Look {
  names?: 'full' | 'short' | 'none'
  /** The smallest name on the screen, in pixels. */
  minText?: number
  /** The visible part of a view with a `sheet`. */
  window?: Box
}

/** Everything that a view needs to draw. */
export class Context extends Data {
  readonly text: TextTools
  readonly body: TextTools
  readonly ink: string
  readonly quiet: string
  readonly marks: Mark[] = []
  readonly defs: Mark[] = []
  readonly legends: Legend[] = []
  readonly findings: Finding[] = []
  /** Where each capability is. Selection, keyboard use and movement between views need it. */
  readonly places = new Map<string, Box>()
  /** Values that the view computes for a capability. The tooltip shows them. */
  readonly notes = new Map<string, [string, string][]>()
  description = ''
  /** The question of this picture, when its data asks another one than the view. */
  question = ''
  /**
   * How many times larger the space must be for a clear drawing. A view sets it when its parts do not fit. Then
   * CapViz draws the view again in a larger space, and shows it smaller.
   */
  enlarge = 1
  /** The visible part of the full drawing. It is all of it, unless the view has a `sheet`. */
  readonly window: Box

  /** True for a model with very many domains, such as a list of names without levels. */
  get crowded() {
    return this.atlas.domains.length > 40
  }
  /** What the top level is called: a domain, or a part of the opened capability or of a list. */
  get top(): string {
    return this.atlas.topLevel
  }

  constructor(
    data: Data,
    readonly width: number,
    readonly height: number,
    readonly theme: Theme,
    readonly ground: string,
    private readonly params: ParamValues,
    /** A prefix for ids, so that two views can be in one page. */
    readonly uid: string,
    private readonly look: Look = {},
    /** The smallest text that this reader can see, in the units of the drawing. Zero means each size. */
    readonly smallest = 0,
  ) {
    super(data.atlas, data.view, data.encoding, data.limits)
    this.window = (data.view.sheet && look.window) || { x: 0, y: 0, width, height }
    this.text = new TextTools(theme.fonts.label, smallest)
    this.body = new TextTools(theme.fonts.body)
    this.ink = readable(ground, theme.dark ? '#0C1C24' : theme.ink, theme.dark ? theme.ink : '#FFFFFF')
    this.quiet = legible(mix(this.ink, ground, 0.32), ground, this.ink, 4.6)
  }

  param(key: string) {
    return this.params[key]
  }
  range(key: string) {
    return Number(this.params[key])
  }

  add(...marks: Child[]) {
    this.marks.push(...g({}, ...marks).children.filter((m): m is Mark => typeof m !== 'string'))
  }

  /** The marks of one capability. A selection and a tooltip find them again. */
  cap(node: Node, box: Box, attrs: Attrs, ...children: Child[]): Mark {
    if (!node.implicit && !this.places.has(node.id)) this.places.set(node.id, box)
    const mark = g({ 'data-cap': node.implicit ? node.domain.id : node.id, ...attrs }, ...children)
    // One shape stands for the capability when it moves to another view.
    if (!within(mark, (m) => m.attrs['data-mark'] !== undefined)) {
      const shape = within(mark, (m) => shapes.has(m.tag) && !!m.attrs.fill && m.attrs.fill !== 'none')
      if (shape) shape.attrs = { ...shape.attrs, 'data-mark': 1 }
    }
    return mark
  }

  /** The names to try for a node, the best one first. The host can ask for short names only. */
  names(node: Node): string[] {
    return this.look.names === 'short' ? [node.short] : [node.name, node.short]
  }
  /** The name of a node in a box. The full name can be a little smaller before the short name replaces it. */
  name(node: Node, o: FitOptions): Fitted {
    const names = this.names(node)
    const min = Math.max(o.min ?? 9, o.max * 0.83)
    return this.text.fit(names[0], { ...o, min }) ?? this.text.place(names[names.length - 1], o)
  }
  /** The name of a node on one line: full, short, or cut when both are too long. */
  title(node: Node, size: number, width: number, weight = 500): string {
    const names = this.names(node)
    return (
      names.find((s) => this.text.width(s, size, weight) <= width) ??
      this.text.cut(names[names.length - 1], size, width, weight)
    )
  }

  label(x: number, y: number, text: string, size: number, attrs: Attrs = {}): Mark {
    return { tag: 'text', attrs: { x, y, 'font-size': size, ...attrs }, children: [text] }
  }

  /** Lines of text with their middle at `x`, `y`. */
  block(x: number, y: number, fit: Pick<Fitted, 'lines' | 'size' | 'leading'>, attrs: Attrs = {}): Mark {
    const top = y - ((fit.lines.length - 1) * fit.leading) / 2 + fit.size * 0.35
    return {
      tag: 'text',
      attrs: { 'font-size': fit.size, 'text-anchor': 'middle', ...attrs },
      children: fit.lines.map((l, i) => ({
        tag: 'tspan',
        attrs: { x, y: top + i * fit.leading },
        children: [l],
      })),
    }
  }

  /** Lines of text with the first baseline at `y`. */
  lines(
    x: number,
    y: number,
    lines: readonly string[],
    size: number,
    leading: number,
    attrs: Attrs = {},
  ): Mark {
    return {
      tag: 'text',
      attrs: { 'font-size': size, ...attrs },
      children: lines.map((l, i) => ({ tag: 'tspan', attrs: { x, y: y + i * leading }, children: [l] })),
    }
  }

  /** The colour of a domain: its own, which never changes, or the next one of the theme. It fills a shape. */
  color(node: Node) {
    return node.domain.color ?? pick(this.theme.domains, node.tone, this.ink)
  }
  /** The bar with the name of a domain. A colour of the theme becomes deeper there, and an own colour does not. */
  bar(node: Node) {
    const hue = this.color(node)
    return node.domain.color ? hue : this.plate(this.shade(hue, this.theme.dark ? 0 : 0.25))
  }
  member(item: Item) {
    return item.color ?? pick(this.theme.members, item.index, this.ink)
  }
  /** Paler: towards the ground. */
  tint(color: string, amount: number) {
    return mix(color, this.ground, amount)
  }
  /** Stronger: towards the ink. */
  shade(color: string, amount: number) {
    return mix(color, this.ink, amount)
  }
  /** Text in a colour that stays readable on the ground. */
  tone(color: string, ground = this.ground) {
    return legible(mix(color, this.ink, 0.25), ground, this.ink)
  }
  private get dark() {
    return this.theme.dark ? '#0C1C24' : '#102B35'
  }
  /** True for a colour that the model gives to a domain. It stays as it is, so the text on it must fit. */
  given(color: string): boolean {
    const { full } = this.atlas
    return full
      .memo('given colours', () => new Set(full.domains.map((d) => d.color)))
      .has(color.toUpperCase())
  }
  /** An own colour of a domain for a thin line or a very small mark: strong enough to see on the ground. */
  thin(color: string, ground = this.ground) {
    return this.given(color) ? legible(color, ground, this.on(ground), 3) : color
  }
  /** The outline of a shape with an own colour that is close to the ground. Other shapes need none. */
  rim(color: string, ground = this.ground) {
    return this.given(color) && contrast(color, ground) < 2 ? this.thin(color, ground) : undefined
  }
  /** The text colour for a ground. */
  on(ground: string) {
    const ink = readable(ground, this.dark)
    // Between two tones, only black is dark enough.
    return this.given(ground) && contrast(ground, ink) < 4.5 ? '#000000' : ink
  }
  /** A colour that carries text: a little paler or deeper when no text is easy to read on it. */
  plate(color: string) {
    return this.given(color) ? color : carry(color, this.dark)
  }
  scale(part: number | undefined) {
    return part === undefined ? this.empty : this.plate(ramp(this.theme.scale, part))
  }
  heat(part: number | undefined) {
    return part === undefined ? this.empty : this.plate(ramp(this.theme.heat, part))
  }
  /**
   * The colour of a capability for a measure: its band when the measure has bands, and else its place on the
   * scale. A view can give its own `part` of the scale, for example to compare sums at one level.
   */
  paint(m: Bound, node: Node, part = m.part(node)): string {
    return m.bands ? this.level(m, m.of(node), part) : this.scale(part)
  }
  /** The same for a value that has no capability, such as a line of a scale. */
  level(m: Bound, value: number | undefined, part?: number): string {
    if (value === undefined) return this.empty
    return m.bands ? this.plate(this.shadeOf(bandOf(m.bands, value))) : this.scale(part)
  }
  private shadeOf(band: Band) {
    return band.color ?? this.theme.grades[band.grade]
  }
  /** The colour of each value of a category. `Red`, `Amber` and `Green` have the colour of their name. */
  colorsOf(categories: Measure['categories']): string[] {
    const { grades, members } = this.theme
    const lights = gradesOf(categories.map((k) => k.label))
    return categories.map((k, i) => {
      const at = lights?.[i]
      return k.color ?? (at === undefined ? members[i % members.length] : grades[at])
    })
  }
  /** The entry of a legend for the capabilities without a value. It is empty when all of them have one. */
  noValue(of: (node: Node) => unknown): LegendItem[] {
    const none = this.atlas.leaves.filter((l) => of(l) === undefined).length
    return none ? [{ label: 'No value (' + decimal(none) + ')', color: this.empty }] : []
  }
  /** The colour of a capability without a value. */
  get empty() {
    return mix(this.ground, this.quiet, 0.12)
  }

  /** Keep a slow layout. The key must name each input except the atlas, the view, its data and the size. */
  keep<T>(key: string, make: () => T): T {
    return this.atlas.memo(
      [
        this.view.id,
        this.width,
        this.height,
        this.theme.fonts.label.family,
        this.look.names ?? 'full',
        this.smallest,
        JSON.stringify(this.encoding),
        key,
      ].join('|'),
      make,
    )
  }

  /** Tell a value that this view computes for a capability, for example "Camp" and "3". */
  note(node: Node, label: string, value: string) {
    this.notes.set(node.id, [...(this.notes.get(node.id) ?? []), [label, value]])
  }
  /** Tell the exact gap of a group in which only some parts have a target. */
  noteGaps() {
    for (const { node, text } of this.partGaps()) this.note(node, 'Gap to the target', text)
  }
  find(text: string, nodes: readonly Node[] = []) {
    // A group that the atlas made itself stands for the capability above it.
    const ids = nodes.map((x) => (x.implicit && !this.atlas.find(x.id) ? (x.parent?.id ?? x.id) : x.id))
    // The words for a share can come first: "both capabilities have an owner".
    const said = text.replace(
      /(^|\. )(both|all|the only) /g,
      (_, before, first) => before + sentence(first) + ' ',
    )
    this.findings.push({ text: said, nodes: [...new Set(ids)] })
  }
  /** Say how many links of an opened part the picture does not show, because they leave the part. */
  findCrossing() {
    const { atlas } = this
    const { crossing } = atlas
    if (!crossing.length) return
    const more = atlas.links.length ? ' more' : ''
    const one = crossing.length === 1
    this.find(
      `${decimal(crossing.length)}${more} ${one ? 'link goes' : 'links go'} between ${atlas.name} and the rest of the model. This picture does not show ${one ? 'it' : 'them'}.`,
    )
  }
  /** Tell why a picture of links stops at a level, and which links of large groups it does not have. */
  findBroad(stopped?: string) {
    const { length } = this.atlas.broad
    if (stopped) this.find(stopped)
    if (length)
      this.find(
        length === 1
          ? '1 link is between large groups. The model does not say which of their parts it is about, so it is not here.'
          : `${decimal(length)} links are between large groups. The model does not say which of their parts they are about, so they are not here.`,
      )
  }
  domainLegend() {
    // The names of very many domains would take all of the page, and their colours are too much alike.
    if (this.crowded) return
    this.legends.push({
      type: 'items',
      items: this.atlas.domains.map((d) => ({ label: d.short, color: this.color(d) })),
    })
  }
  /** The legend for the colours of a measure. For bands, it also has a finding about the worst one. */
  scaleLegend(m: Bound, heat = false) {
    if (m.bands && !heat) {
      this.bandLegend(m)
      return this.findWorst(m)
    }
    this.legends.push({
      type: 'ramp',
      label: m.label,
      colors: [0, 0.25, 0.5, 0.75, 1].map((t) => (heat ? this.heat(t) : this.scale(t))),
      from: decimal(m.low),
      to: m.text(m.high),
    })
    const none = this.noValue(m.of)
    if (none.length) this.legends.push({ type: 'items', items: none })
  }

  /** Tell what the picture has no room for. It stands beside the legend, so each file has it. */
  leftOut(text: string) {
    this.legends.push({ type: 'items', label: text, items: [] })
  }

  // Bands ---------------------------------------------------------------------------------------

  /** The bands of a measure with their limits, and with the number of visible capabilities in each one. */
  bandLegend(m: Bound) {
    const { bands = [] } = m
    const { leaves, nodes } = this.atlas
    // A mean hides the bad ones, so the tooltip tells how many there are inside.
    for (const node of nodes) {
      const { bad, all } = this.inWorst(m, node)
      if (bad) this.note(node, 'Inside', decimal(bad) + ' of ' + decimal(all) + ' ' + are(bad, bands))
    }
    const values = leaves.map((l) => m.of(l))
    this.legends.push({
      type: 'items',
      label: m.label,
      items: [
        ...bands.map((b) => ({
          label:
            b.label +
            ': ' +
            limitText(b, m) +
            ' (' +
            decimal(values.filter((v) => v !== undefined && bandOf(bands, v) === b).length) +
            ')',
          color: this.plate(this.shadeOf(b)),
        })),
        ...this.noValue(m.of),
      ],
    })
  }

  /** The lowest capabilities below a visible one, with their values. */
  private inside(m: Bound, node: Node) {
    const { full } = this.atlas
    const whole = full.find(node.id)
    const measure = full.measures.get(m.id)
    if (!whole?.children.length || !measure) return []
    return whole.leaves.flatMap((l) => full.number(measure, l) ?? [])
  }
  private inWorst(m: Bound, node: Node) {
    const values = this.inside(m, node)
    const bad = values.filter((v) => bandOf(m.bands!, v).worst).length
    return { bad, all: values.length }
  }
  /** How many are in the worst band: of those in the picture, and of all at the lowest level inside them. */
  findWorst(m: Bound) {
    const { atlas } = this
    const { bands } = m
    const known = atlas.leaves.filter((l) => m.of(l) !== undefined)
    if (!bands || !known.length) return
    const worst = bands.find((b) => b.worst)!
    const bad = known.filter((l) => bandOf(bands, m.of(l)!) === worst)
    const hidden = atlas.leaves.some((l) => atlas.below(l) > 0)
    const { level = atlas.levels.length } = atlas.options
    const text =
      (bad.length ? decimal(bad.length) : 'None') +
      ' of ' +
      count(known.length, 'capability') +
      (hidden
        ? ' at level ' + (atlas.trail.length + level)
        : atlas.levels.length > 3
          ? ' at the lowest level'
          : '') +
      ' ' +
      are(bad.length || 1, bands) +
      ' (' +
      lower(m.label) +
      ' ' +
      limitText(worst, m) +
      ').'
    if (!hidden) return this.find(text, bad)
    const parts = known
      .map((l) => ({ l, ...this.inWorst(m, l) }))
      // A visible capability with nothing inside is at the lowest level itself.
      .map((q) => (q.all ? q : { l: q.l, bad: bad.includes(q.l) ? 1 : 0, all: 1 }))
      .sort((p, q) => q.bad - p.bad)
    const [most, next] = parts
    const sum = (of: 'bad' | 'all') => parts.reduce((a, q) => a + q[of], 0)
    const inside = sum('bad')
    this.find(
      text +
        ' At the lowest level, ' +
        (inside ? decimal(inside) : 'none') +
        ' of ' +
        decimal(sum('all')) +
        ' ' +
        (inside === 1 || !inside ? 'is.' : 'are.') +
        (most.bad > 1 && most.bad > (next?.bad ?? 0)
          ? ' ' + most.l.short + ' has the most, with ' + decimal(most.bad) + '.'
          : ''),
      bad.length
        ? bad
        : parts
            .filter((q) => q.bad)
            .slice(0, 3)
            .map((q) => q.l),
    )
  }
}

export const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s)

/** The limits of a band in words: "below 2", "2 to 3.5" or "3.5 and more". */
export function limitText(band: Band, m: Bound) {
  if (band.from === undefined)
    return band.below === undefined ? 'all values' : 'below ' + m.text(band.below)
  return band.below === undefined
    ? m.text(band.from) + ' and more'
    : decimal(band.from) + ' to ' + m.text(band.below)
}
/** "is red", or the label that the model gives: "are in the band Weak". */
export function are(value: number, bands: readonly Band[]) {
  const { label, named } = bands.find((b) => b.worst)!
  return (value === 1 ? 'is ' : 'are ') + (named ? 'in the band “' + label + '”' : label.toLowerCase())
}

/** Names in a sentence: "a", "a and b", "a, b and c". */
export function list(names: readonly string[], max = 3) {
  const shown = names.slice(0, max)
  const rest = names.length - shown.length
  if (rest > 0) return shown.join(', ') + ' and ' + rest + ' more'
  return shown.length < 2
    ? (shown[0] ?? '')
    : shown.slice(0, -1).join(', ') + ' and ' + shown[shown.length - 1]
}
/** A count and a noun with the correct ending. */
export const count = (value: number, one: string, many = one.replace(/([^aeiou])y$/, '$1ie') + 's') =>
  decimal(value) + ' ' + (value === 1 ? one : many)
