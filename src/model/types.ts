/** Any extra key on a capability is an attribute. CapViz never drops or renames it. */
export interface CapabilityInput {
  /** A stable identity. Without it, CapViz uses the position, such as `2.1.3`. */
  id?: string
  name: string
  /** A shorter name for views with little space. */
  short?: string
  description?: string
  /** For a capability at the top level: the colour of the domain in all views, for example `#0A3D62`. */
  color?: unknown
  children?: readonly CapabilityInput[]
  [attribute: string]: unknown
}

export type MeasureType = 'number' | 'category' | 'date' | 'series' | 'text'
export type Aggregate = 'mean' | 'sum' | 'max' | 'min'

/** A known word, or any text from a JSON file. CapViz reports a word that it does not know. */
type Word<T extends string> = T | (string & {})

/** One part of a scale. The last band of a list has no `below`. */
export interface BandInput {
  /** The values of this band are lower than this limit. */
  below?: number
  label?: string
  color?: string
}
/**
 * Your own limits for the colours of a measure. With only limits, CapViz takes the colours: `[2, 3.5]` gives red,
 * amber and green. A value that is exactly on a limit is in the higher band.
 */
export type BandsInput =
  | readonly number[]
  | readonly BandInput[]
  | { limits: readonly number[]; high?: Word<'good' | 'bad'> }

/** Optional facts about an attribute. CapViz infers everything that is absent. */
export interface MeasureInput {
  label?: string
  description?: string
  type?: Word<MeasureType>
  /** What the attribute means to a view, for example `maturity` or `cost`. See `roles`. */
  role?: string
  /** Written after the value, for example `million euro`. */
  unit?: string
  /** The scale of the measure. A maturity scale is often `[1, 5]`. */
  domain?: readonly number[]
  /** How a group gets its value from its capabilities. */
  aggregate?: Word<Aggregate>
  /** The limit in a series. A value above it is an overload. */
  limit?: number
  /** Names along a series, for example the months. */
  labels?: readonly string[]
  /** Limits for the colours, for example `[2, 3.5]` for red, amber and green. */
  bands?: BandsInput
  /** What a high value means. Without it, a high risk, cost, load or age is bad, and all others are good. */
  high?: Word<'good' | 'bad'>
  /** Names and colours for the values of a category. */
  categories?: Readonly<Record<string, string | { label?: string; color?: string }>>
}

/** `from` supplies `to`. If `from` stops, `to` feels it after `delay` hours. */
export interface LinkInput {
  from: string
  to: string
  delay?: number
  weight?: number
  kind?: string
  [attribute: string]: unknown
}

export interface StepInput {
  capability: string
  start?: number | string
  end?: number | string
  [attribute: string]: unknown
}

/** A product, a journey, a system, a programme, an organisation unit, or a thing of your own. */
export interface ItemInput {
  id?: string
  name: string
  capabilities?: readonly (string | StepInput)[]
  start?: number | string
  end?: number | string
  layer?: string
  state?: string
  color?: string
  stages?: readonly { name: string; start: number; end: number }[]
  mood?: readonly (readonly number[])[]
  [attribute: string]: unknown
}

export interface SetInput {
  label?: string
  /** What the set means to a view, for example `journeys` or `systems`. */
  role?: string
  items: readonly ItemInput[]
  /** The order of the layers, from the top down. */
  layers?: readonly string[]
  /** Names for a time axis when `start` and `end` are positions. */
  periods?: readonly string[]
  [attribute: string]: unknown
}

export interface ModelInput {
  id?: string
  name?: string
  description?: string
  /** One line about the data, printed below a poster. */
  source?: string
  /** The date of the model. Ages count back from it. */
  asOf?: string
  /** `import`: nothing told the date, so `asOf` is the day of the import. A text must not call it the date of the data. */
  asOfKind?: 'import'
  roots?: readonly CapabilityInput[]
  capabilities?: readonly CapabilityInput[]
  tree?: CapabilityInput
  measures?: Readonly<Record<string, MeasureInput>>
  links?: readonly LinkInput[]
  sets?: Readonly<Record<string, SetInput>>
  /** An earlier version of the same model. */
  baseline?: ModelInput | readonly CapabilityInput[]
  /** Notes from the import of a file. They are also in the issues of an atlas. */
  issues?: readonly Issue[]
  [attribute: string]: unknown
}

export type AtlasInput = ModelInput | readonly CapabilityInput[] | CapabilityInput

export interface Issue {
  code: string
  message: string
  severity: 'error' | 'warning'
  id?: string
}

/** One capability at any level, with its place in the tree. */
export interface Node {
  id: string
  name: string
  short: string
  description?: string
  depth: number
  /** Position among the nodes of the same kind: domains, groups or leaves. */
  index: number
  /** Position of its domain among the domains. It chooses the colour. */
  tone: number
  parent: Node | null
  children: Node[]
  leaves: Node[]
  domain: Node
  group: Node
  /** For a capability at the top level: its own colour as `#RRGGBB`, when the model gives one. */
  color?: string
  /** True for a group that CapViz adds when a domain holds capabilities directly. */
  implicit: boolean
  data: Readonly<Record<string, unknown>>
}

/** One part of a scale with its own colour. */
export interface Band {
  label: string
  /** True when the model gives the label. Without one, the label is the name of the colour. */
  named: boolean
  /** The colour from the model. Without it, a theme gives the colour for the grade. */
  color?: string
  /** From 0 for dark red to 5 for green. */
  grade: number
  /** The band has the values from this limit. The first band has no such limit. */
  from?: number
  /** The band has the values below this limit. The last band has no such limit. */
  below?: number
  /** True for the band at the bad end of the scale. */
  worst: boolean
}

export interface Measure extends Omit<
  MeasureInput,
  'categories' | 'domain' | 'type' | 'aggregate' | 'bands' | 'high'
> {
  id: string
  label: string
  type: MeasureType
  role?: string
  unit: string
  domain: readonly [number, number]
  aggregate: Aggregate
  categories: { value: string; label: string; color?: string }[]
  /** The bands of the scale from the lowest one, when the model gives limits. */
  bands?: readonly Band[]
  /** The part of the leaves with a value, from 0 to 1. */
  coverage: number
  /** True when the model declares the measure. */
  declared: boolean
}

export interface Link {
  from: Node
  to: Node
  delay?: number
  weight: number
  kind?: string
}

export interface Step {
  node: Node
  start?: number
  end?: number
  data: Readonly<Record<string, unknown>>
}

export interface Item {
  id: string
  name: string
  index: number
  steps: Step[]
  /** The visible leaves of the item, without repeats. */
  nodes: Node[]
  start?: number
  end?: number
  layer?: string
  state?: string
  color?: string
  data: Readonly<Record<string, unknown>>
}

export interface ItemSet {
  id: string
  label: string
  role?: string
  items: Item[]
  layers: string[]
  periods: string[]
  /** True when start and end are dates, stored as months since year 0. */
  dated: boolean
}

export class ModelError extends Error {
  constructor(
    public code: string,
    message: string,
    public id?: string,
  ) {
    super(message)
    this.name = 'ModelError'
  }
}
