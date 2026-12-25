import { Atlas, createAtlas } from './atlas.js'
import { dataChecks } from './check-data.js'
import { Look } from './check-kit.js'
import type { Draft } from './check-kit.js'
import { treeChecks } from './check-tree.js'
import type { Edit } from './edit.js'
import type { AtlasInput } from './types.js'

/**
 * `wrong`: a picture or a number is not true because of it. `missing`: a fact is not there. `advice`: a good map
 * does not do this, but a person can have a reason for it.
 */
export type CheckLevel = 'wrong' | 'missing' | 'advice'

export type CheckCode =
  // A picture or a number is not true
  | 'far-value'
  | 'sum-differs'
  | 'owner-names'
  | 'same-name-here'
  | 'copy'
  | 'outside-scale'
  | 'many-owners'
  | 'unreadable'
  | 'link-to-nothing'
  | 'item-to-nothing'
  | 'link-inside'
  | 'link-twice'
  | 'date-future'
  | 'list-names'
  // A fact is not there
  | 'no-owner'
  | 'no-value'
  | 'no-target'
  | 'no-system'
  | 'text-in-numbers'
  | 'text-in-dates'
  | 'words-for-numbers'
  | 'empty-item'
  | 'empty-name'
  // Advice
  | 'same-name'
  | 'almost-same-name'
  | 'spelling'
  | 'not-a-capability'
  | 'same-as-parent'
  | 'only-child'
  | 'uneven-depth'
  | 'uneven-size'
  | 'no-levels'
  | 'outlier'
  | 'parent-outside'
  | 'target-below'
  | 'same-value'
  | 'owner-above'
  | 'no-owners'
  | 'names-only'
  | 'link-both'
  | 'date-old'
  | 'no-date'
  | 'long-name'
  | 'capitals'
  | 'spaces'
  | 'number-in-name'
  | 'file-notes'

/** What a fix changes, for a person who wants to see it first. An absent `to` means that the value goes away. */
export interface CheckStep {
  id?: string
  name: string
  from?: unknown
  to?: unknown
}

export interface CheckFix {
  /** What the button says. It tells exactly what happens. */
  label: string
  /** For `applyEdits`. */
  edits: Edit[]
  /** How many cases it repairs. A fix for a finding can leave some, because only a person can decide them. */
  cases: number
  steps?: CheckStep[]
}

/** One thing to look at: one capability, two with the same name, or one owner with two names. */
export interface CheckCase {
  /** The same case has the same key in the next version of the model. A new value gives a new key. */
  key: string
  /** The capabilities of this case. */
  ids: string[]
  /** What the case is, when it is not only one capability. */
  name?: string
  note: string
  /** How many capabilities the case stands for, when `ids` has only the one above them. */
  count?: number
  fixes: CheckFix[]
}

/** How much of a finding is in one domain. */
export interface CheckPlace {
  id: string
  name: string
  count: number
  /** All capabilities at the lowest level of the domain. */
  of: number
}

export interface CheckFinding {
  /** The code, and the attribute or the set that it is about: `no-value:cost`. */
  key: string
  code: CheckCode
  level: CheckLevel
  /** What is there, with its number: `14 capabilities have no owner`. */
  title: string
  /** Why it matters, and what it changes in the views. */
  why: string
  /** The number of capabilities, names or values in the title. */
  count: number
  /** All capabilities that it is about. */
  ids: string[]
  cases: CheckCase[]
  /** The fixes for all cases together. For one case, look in `cases`. */
  fixes: CheckFix[]
  where?: CheckPlace[]
}

export interface CheckOptions {
  /** What a person marked as correct: `checkKey` of a finding, or of one of its cases. */
  ignore?: readonly string[]
  /** Give only the cases that `ignore` leaves out, so that a person can see them again. */
  ignored?: boolean
}

/** The text that stands for a case in `ignore`. Without a case, it stands for the finding with all its cases. */
export const checkKey = (finding: Pick<CheckFinding, 'key'>, item?: Pick<CheckCase, 'key'>) =>
  item ? finding.key + '\n' + item.key : finding.key

const levels: readonly CheckLevel[] = ['wrong', 'missing', 'advice']
const size = (cases: readonly CheckCase[]) => cases.reduce((a, c) => a + (c.count ?? 1), 0)

function finish(d: Draft, cases: CheckCase[], all: boolean): CheckFinding {
  const count = size(cases)
  // A finding with one case has the fixes of this case.
  const fixes = (d.fixes?.(cases) ?? []).filter((f) => f !== null)
  return {
    key: d.code + (d.of ? ':' + d.of : ''),
    code: d.code,
    level: d.level,
    title: d.title(cases, count),
    why: typeof d.why === 'string' ? d.why : d.why(cases),
    count,
    ids: [...new Set(cases.flatMap((c) => c.ids))],
    cases,
    fixes: fixes.length || cases.length !== 1 ? fixes : cases[0].fixes,
    ...(all && d.where?.length ? { where: d.where } : {}),
  }
}

/**
 * Find what is wrong in a model, what is not there, and what a good map does in another way. The most important
 * finding comes first. Each fix is a list of edits for `applyEdits`. It uses no clock: an age counts from the date
 * of the model.
 */
export function checkModel(model: Atlas | AtlasInput, options: CheckOptions = {}): CheckFinding[] {
  const atlas = (model instanceof Atlas ? model : createAtlas(model)).full
  const drafts = atlas.memo('check', () => {
    const look = new Look(atlas)
    return [...dataChecks(look), ...treeChecks(look)]
      .filter((d) => d.cases.length)
      .sort((a, b) => levels.indexOf(a.level) - levels.indexOf(b.level) || b.weight - a.weight)
  })
  const ignore = new Set(options.ignore)
  return drafts.flatMap((d) => {
    const key = d.code + (d.of ? ':' + d.of : '')
    const out = (c: CheckCase) => ignore.has(key) || ignore.has(checkKey({ key }, c))
    const cases =
      ignore.size || options.ignored ? d.cases.filter((c) => out(c) === !!options.ignored) : d.cases
    return cases.length ? [finish(d, cases, cases.length === d.cases.length)] : []
  })
}
