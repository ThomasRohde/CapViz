import { Atlas, createAtlas } from './model/atlas.js'
import type { AtlasInput, ModelInput } from './model/types.js'
import type { ArchimateOptions } from './office/archimate.js'
import type { WorkbookOutput } from './office/book.js'
import type { DeckOptions } from './office/deck.js'
import { slideScene } from './scene/slide.js'
import { slideSize } from './office/size.js'
import type { Place } from './scene/slide.js'
import type { OpenOptions, Opened } from './office/open.js'
import type { TemplateLook } from './office/company.js'
import type { PptxOptions, SlideInput, TextSlide } from './office/pptx.js'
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

// All of `@trohde/capviz/base`. The functions below take the place of its own ones: they also know a view by its id.
export * from './base.js'
export { defineCapView } from './dom/element.js'
export { Mounted, mount } from './dom/all.js'
// The tools that change, check and update a model. A page that only shows one does not load them, so they are not in base.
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
export { dateIn, isoDay, today } from './model/dates.js'
export { applyEdits, withIds } from './model/edit.js'
export type { Edit } from './model/edit.js'
export { matchModels, sameNames } from './model/match.js'
export type { MatchOptions, MatchReason, Matches, Pair, PairAnswer } from './model/match.js'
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
  ScaleQuestion,
  UpdateChoice,
  UpdateOptions,
  UpdatePlan,
} from './model/update.js'
export type { UnitAnswer, UnitWay } from './model/scale.js'
export { slideSize }
export type { ArchimateOptions } from './office/archimate.js'
export type { WorkbookOutput } from './office/book.js'
export type { DeckOptions } from './office/deck.js'
export type { OpenOptions, Opened } from './office/open.js'
export type { TemplateLook } from './office/company.js'
export type { Cover, PptxOptions, SlideInput, SlideLink, TextSlide } from './office/pptx.js'
export type { Sheet, WorkbookOptions } from './office/xlsx.js'
export type { ZipOptions } from './office/zip.js'
export { viewOf, views } from './views/index.js'
export type { ViewId } from './views/index.js'

const atlasOf = (model: Atlas | AtlasInput) => (model instanceof Atlas ? model : createAtlas(model))

/** Draw one view of a model. It needs no browser, and the same input always gives the same drawing. */
export function draw(model: Atlas | AtlasInput, view: ViewId | View, options?: DrawOptions): Scene {
  return drawView(atlasOf(model), viewOf(view), options)
}

/**
 * Draw one view for a slide: in a smaller space than on a screen, so that the names have 10 points or more. When the
 * names of a level do not fit, the picture shows a higher level. `place` is the place on the slides of a company, the
 * `picture` of `templateLook`.
 */
export function drawSlide(
  model: Atlas | AtlasInput,
  view: ViewId | View,
  options: Omit<DrawOptions, 'width' | 'height'> & { place?: Place } = {},
): Scene {
  // The slide of a drawing has its findings, so the picture never takes their room.
  const { place = slideSize, ...look } = options
  const { whole: _, ...room }: Place = place
  return slideScene(atlasOf(model), viewOf(view), room, look)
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
 * person can change. Draw with `drawSlide`, so that the picture fills its place and has names that people can read.
 */
export async function toPptx(
  slides: Scene | SlideInput | TextSlide | readonly (Scene | SlideInput | TextSlide)[],
  options?: PptxOptions,
): Promise<Blob> {
  return (await import('./office/pptx.js')).toPptx(slides, options)
}

/** The same as `toPptx`, but the result is bytes. Use it in Node to write a file. */
export async function toPptxBytes(
  slides: Scene | SlideInput | TextSlide | readonly (Scene | SlideInput | TextSlide)[],
  options?: PptxOptions,
): Promise<Uint8Array> {
  return (await import('./office/pptx.js')).toPptxBytes(slides, options)
}

/**
 * Read the PowerPoint template of a company (.pptx or .potx), and get the theme and the size for the drawings.
 * Draw with them, and give the same template to `toPptx`. `toDeck` does this itself.
 */
export async function templateLook(template: Uint8Array): Promise<TemplateLook> {
  return (await import('./office/company.js')).templateLook(template)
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
