import { Atlas, createAtlas } from './model/atlas.js'
import type { AtlasInput } from './model/types.js'
import { drawView } from './scene/frame.js'
import type { DrawOptions, Scene } from './scene/frame.js'
import { viewOf, views } from './views/index.js'
import { support } from './views/view.js'
import type { Encoding, Support, View } from './views/view.js'

// The layout engine of the capability map, with its own exact text measurement.
export * from './index.js'

export { Atlas, createAtlas } from './model/atlas.js'
export type { AtlasOptions, Hit } from './model/atlas.js'
export { changesBelow, compare } from './model/compare.js'
export type { Change, Difference } from './model/compare.js'
export { measureRoles, setRoles } from './model/roles.js'
export { rank, simulate } from './model/simulate.js'
export type {
  Breach,
  Cause,
  Deadlock,
  Failure,
  Moment,
  Outage,
  OutageEvent,
  OutageEventKind,
  RankOptions,
  Ranked,
  Saved,
  SimulateOptions,
  Simulation,
  SimulationFinding,
  Stop,
} from './model/simulate.js'
export { detectColumns, fromTable, parseTable, withValues } from './model/table.js'
export type { Row, TableOptions } from './model/table.js'
export { ModelError } from './model/types.js'
export type {
  Aggregate,
  AtlasInput,
  CapabilityInput,
  Issue,
  Item,
  ItemInput,
  ItemSet,
  Link,
  LinkInput,
  Measure,
  MeasureInput,
  MeasureType,
  ModelInput,
  Node as CapabilityNode,
  SetInput,
  Step,
  StepInput,
} from './model/types.js'
export { MissingDataError, sceneMark, toSvg } from './scene/frame.js'
export type { Detail } from './scene/detail.js'
export { outline } from './scene/outline.js'
export type { DrawOptions, Scene, SvgOptions } from './scene/frame.js'
export * as shapes from './scene/node.js'
export type { Attrs, Mark } from './scene/node.js'
export type { Box, Point } from './scene/geometry.js'
export { embedFonts, toPng } from './dom/files.js'
export type { PngOptions } from './dom/files.js'
export { defineCapView } from './dom/element.js'
export { Mounted, facts, mount } from './dom/mount.js'
export type { MountOptions } from './dom/mount.js'
export type { Movement } from './dom/morph.js'
export { atlasFonts, systemFonts } from './scene/text.js'
export type { Face, Fonts } from './scene/text.js'
export { dark, light, makeTheme, print, themes } from './scene/theme.js'
export type { Theme, ThemeInput } from './scene/theme.js'
export { viewOf, views } from './views/index.js'
export { Context, defineView, families, support } from './views/view.js'
export type {
  Bound,
  Channel,
  Encoding,
  Family,
  Finding,
  Legend,
  Param,
  ParamValues,
  Support,
  View,
} from './views/view.js'

const atlasOf = (model: Atlas | AtlasInput) => (model instanceof Atlas ? model : createAtlas(model))

/** Draw one view of a model. It needs no browser, and the same input always gives the same drawing. */
export function draw(model: Atlas | AtlasInput, view: string | View, options?: DrawOptions): Scene {
  return drawView(atlasOf(model), viewOf(view), options)
}

/** Which views can show this model, and which data the others need. */
export function overview(
  model: Atlas | AtlasInput,
  list: readonly View[] = views,
  encode?: (view: View) => Encoding | undefined,
): Support[] {
  const atlas = atlasOf(model)
  return list.map((v) => support(atlas, v, encode?.(v)))
}
