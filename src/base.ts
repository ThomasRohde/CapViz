// CapViz without a list of its views. A page that shows only one or two views imports these with their own path, such
// as `@trohde/capviz/views/iris`, and does not load the others.
import { Atlas, createAtlas } from './model/atlas.js'
import type { AtlasInput } from './model/types.js'
import { Mounted, target } from './dom/mount.js'
import type { MountOptions } from './dom/mount.js'
import { drawView } from './scene/frame.js'
import type { DrawOptions, Scene } from './scene/frame.js'
import type { View } from './views/view.js'

export { Atlas, createAtlas } from './model/atlas.js'
export type { AtlasOptions, Hit } from './model/atlas.js'
export { checkKey, checkModel } from './model/check.js'
export type {
  CheckCase,
  CheckCode,
  CheckFinding,
  CheckFix,
  CheckLevel,
  CheckOptions,
  CheckPlace,
  CheckStep,
} from './model/check.js'
export { changesBelow, compare, compareValues } from './model/compare.js'
export type { Change, Difference, ValueChange, ValueStep } from './model/compare.js'
export { dateIn, isoDay, today } from './model/dates.js'
export { applyEdits, withIds } from './model/edit.js'
export type { Edit } from './model/edit.js'
export { planOf } from './model/reading.js'
export { matchModels, sameNames } from './model/match.js'
export type { MatchOptions, MatchReason, Matches, Pair, PairAnswer } from './model/match.js'
export type {
  ColumnReading,
  ColumnUse,
  Question,
  Reading,
  ReadingPlan,
  SheetReading,
  SheetUse,
} from './model/reading.js'
export {
  atLevel,
  groupCount,
  groupShare,
  groupWords,
  insideText,
  levelEnd,
  modelCount,
  shareOf,
  shownCount,
} from './model/count.js'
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
export type { Row, TableNotes, TableOptions } from './model/table.js'
export { applyPlan, mergeModels, nextBase, planEdits, planUpdate, withNeeds } from './model/update.js'
export type {
  ChangeKind,
  HoldReason,
  Merged,
  PlaceName,
  PlanColumn,
  PlannedChange,
  PlanQuestion,
  PlanScope,
  UpdateChoice,
  UpdateOptions,
  UpdatePlan,
} from './model/update.js'
export { ModelError } from './model/types.js'
export type {
  Aggregate,
  AtlasInput,
  Band,
  BandInput,
  BandsInput,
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
export type { MountOptions } from './dom/mount.js'
export type { Movement } from './dom/morph.js'
export { atlasFonts, systemFonts } from './scene/text.js'
export type { Face, Fonts } from './scene/text.js'
export { dark, light, makeTheme, print, themes } from './scene/theme.js'
export type { Theme, ThemeInput } from './scene/theme.js'
export { alive } from './views/alive.js'
export type { Alive, AliveOptions } from './views/alive.js'
export { Context, defineView, families, support } from './views/view.js'
export type {
  Bands,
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
export { Mounted, facts } from './dom/mount.js'

/** Draw one view of a model. It needs no browser, and the same input always gives the same drawing. */
export function draw(model: Atlas | AtlasInput, view: View, options?: DrawOptions): Scene {
  return drawView(model instanceof Atlas ? model : createAtlas(model), view, options)
}

/** Show a view in an element of a page. */
export function mount(element: HTMLElement | string, options: MountOptions & { view: View }): Mounted {
  return new Mounted(target(element), options)
}
