import { Atlas, createAtlas } from './model/atlas.js'
import type { AtlasInput, ModelInput } from './model/types.js'
import type { ArchimateOptions } from './office/archimate.js'
import type { WorkbookOutput } from './office/book.js'
import type { DeckOptions } from './office/deck.js'
import type { OpenOptions, Opened } from './office/open.js'
import type { PptxOptions, SlideInput } from './office/pptx.js'
import type { Sheet, WorkbookOptions } from './office/xlsx.js'
import type { ZipOptions } from './office/zip.js'
import { drawView } from './scene/frame.js'
import type { DrawOptions, Scene } from './scene/frame.js'
import { viewOf, views } from './views/index.js'
import type { ViewId } from './views/index.js'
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
export type { Row, TableNotes, TableOptions } from './model/table.js'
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
export { slideSize } from './office/size.js'
export type { ArchimateOptions } from './office/archimate.js'
export type { WorkbookOutput } from './office/book.js'
export type { DeckOptions } from './office/deck.js'
export type { OpenOptions, Opened } from './office/open.js'
export type { Cover, PptxOptions, SlideInput, SlideLink } from './office/pptx.js'
export type { Sheet, WorkbookOptions } from './office/xlsx.js'
export type { ZipOptions } from './office/zip.js'
export { atlasFonts, systemFonts } from './scene/text.js'
export type { Face, Fonts } from './scene/text.js'
export { dark, light, makeTheme, print, themes } from './scene/theme.js'
export type { Theme, ThemeInput } from './scene/theme.js'
export { alive } from './views/alive.js'
export type { Alive, AliveOptions } from './views/alive.js'
export { viewOf, views } from './views/index.js'
export type { ViewId } from './views/index.js'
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
export function draw(model: Atlas | AtlasInput, view: ViewId | View, options?: DrawOptions): Scene {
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

// Files of Excel, ArchiMate and PowerPoint. This code loads at the first call, so a page that does not use it
// does not pay for it.

/**
 * Read a file as a model: an Excel workbook, an ArchiMate model, JSON, or rows of text. The content tells what
 * it is. The result also has the sheets of a workbook, so that a person can choose another one.
 */
export async function openFile(
  file: Blob | ArrayBuffer | Uint8Array | string,
  options?: OpenOptions,
): Promise<Opened> {
  return (await import('./office/open.js')).openFile(file, options)
}

/** Read the visible sheets of an Excel workbook (`.xlsx` or `.xlsm`) as rows of text. Macros do not run. */
export async function readWorkbook(bytes: Uint8Array, options?: ZipOptions): Promise<Sheet[]> {
  return (await import('./office/xlsx.js')).readWorkbook(bytes, options)
}

/**
 * Make a model from an Excel workbook. CapViz finds the sheet with the capabilities and the row with the names
 * of the columns. The columns are the same as in `fromTable`.
 */
export async function fromWorkbook(
  workbook: Uint8Array | readonly Sheet[],
  options?: WorkbookOptions,
): Promise<ModelInput> {
  return (await import('./office/xlsx.js')).fromWorkbook(workbook, options)
}

/**
 * Write a model as an Excel workbook. There is one row for each capability of the full model, with its id, its
 * level, a column for each level, its values and its lists. `fromWorkbook` reads the file again.
 */
export async function toWorkbook(model: Atlas | AtlasInput, options?: WorkbookOutput): Promise<Blob> {
  return (await import('./office/book.js')).toWorkbook(model, options)
}

/** The same as `toWorkbook`, but the result is bytes. Use it in Node to write a file. */
export async function toWorkbookBytes(
  model: Atlas | AtlasInput,
  options?: WorkbookOutput,
): Promise<Uint8Array> {
  return (await import('./office/book.js')).toWorkbookBytes(model, options)
}

/**
 * Make a model from an ArchiMate file: the Open Group exchange format, or the file of Archi. Capabilities make
 * the tree. Applications, products, value streams and work packages become sets, and relations become links.
 */
export async function fromArchimate(
  file: Uint8Array | string,
  options?: ArchimateOptions,
): Promise<ModelInput> {
  return (await import('./office/archimate.js')).fromArchimate(file, options)
}

/**
 * Make a PowerPoint file with one slide for each drawing. The title, the findings and the notes are text that a
 * person can change. Draw with `slideSize`, so that the picture fills its place.
 */
export async function toPptx(
  slides: Scene | SlideInput | readonly (Scene | SlideInput)[],
  options?: PptxOptions,
): Promise<Blob> {
  return (await import('./office/pptx.js')).toPptx(slides, options)
}

/** The same as `toPptx`, but the result is bytes. Use it in Node to write a file. */
export async function toPptxBytes(
  slides: Scene | SlideInput | readonly (Scene | SlideInput)[],
  options?: PptxOptions,
): Promise<Uint8Array> {
  return (await import('./office/pptx.js')).toPptxBytes(slides, options)
}

/**
 * Make a PowerPoint file from a model: a first slide, and one slide for each view that has all its data. A large
 * model goes by level: each view shows the deepest level that a person can read, and each domain has a slide of
 * its own.
 */
export async function toDeck(model: Atlas | AtlasInput, options?: DeckOptions): Promise<Blob> {
  return (await import('./office/deck.js')).toDeck(model, options)
}

/** The same as `toDeck`, but the result is bytes. Use it in Node to write a file. */
export async function toDeckBytes(model: Atlas | AtlasInput, options?: DeckOptions): Promise<Uint8Array> {
  return (await import('./office/deck.js')).toDeckBytes(model, options)
}

/**
 * A drawing as SVG for a program that knows only the basic parts of SVG, such as Word, Visio or a drawing tool.
 * It has no CSS, no filter and no transform except the turn of a text.
 */
export async function toPlainSvg(scene: Scene, options?: { ground?: boolean }): Promise<string> {
  return (await import('./office/picture.js')).toPlainSvg(scene, options)
}
