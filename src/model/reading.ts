/**
 * What CapViz read in a file, what it did not understand, and what a person decided about it. A program shows the
 * reading to the person, and reads the file again with the decisions. The decisions are plain JSON, so the next
 * version of the same file is read in the same way.
 */

/** What a sheet is for. `values` has more columns for capabilities that another sheet lists. */
export type SheetUse = 'capabilities' | 'items' | 'links' | 'values' | 'skip'

/**
 * What a column is for. `items` has names with a separator between them, such as owners or systems. On another
 * sheet, `capability` names the capabilities of a row by an ID or a name, and `from` and `to` are the two sides of a
 * link. In a matrix, each column with the use `mark` is one item, or one capability.
 */
export type ColumnUse =
  | 'id'
  | 'parent'
  | 'outline'
  | 'level'
  | 'name'
  | 'short'
  | 'description'
  | 'number'
  | 'category'
  | 'date'
  | 'text'
  | 'items'
  | 'needs'
  | 'feeds'
  | 'capability'
  | 'from'
  | 'to'
  | 'mark'
  | 'skip'

export interface SheetReading {
  name: string
  use: SheetUse
  /** The number of rows with data, without the headings. */
  rows: number
  /** The set that the items of this sheet go to, such as `applications`. */
  set?: string
  /** One sentence for the person: `140 applications, on 273 capabilities`. */
  says: string
  /** Excel hides the sheet. CapViz reads it only when the plan gives it a use. */
  hidden?: boolean
}

export interface ColumnReading {
  sheet: string
  /** The heading, as it is in the file. */
  name: string
  use: ColumnUse
  /** The place of a level, from 1. */
  level?: number
  /** What the attribute or the set means to a view, such as `maturity`, `cost` or `units`. */
  role?: string
  /** The attribute or the set that the column became, such as `maturity`. */
  key?: string
  unit?: string
  /** The part of the rows with a value, from 0 to 1. */
  filled: number
  /** Some different values, as they are in the file. */
  examples: string[]
  /** One short sentence: `number from 1 to 5, as maturity`. */
  says: string
}

/** A choice that CapViz made for the person. It is a guess, so the person can choose something else. */
export interface Question {
  /** The same file gives the same id, also next month. Example: `run-cost:size`. */
  id: string
  sheet?: string
  column?: string
  /** `ask`: a wrong guess gives a wrong number or a wrong name. `tell`: good to know. */
  weight: 'ask' | 'tell'
  /** One sentence: `202 values in Run cost are a million times larger than the others.` */
  text: string
  /** Examples from the file. */
  examples: { from: string; to?: string; where?: string }[]
  /** How many cells, rows or names it is about. */
  count: number
  /** One choice only means that there is nothing to choose: it is good to know. */
  choices: { id: string; label: string; /** What the choice gives: `Total 1,457.68`. */ gives?: string }[]
  /** The choice that the model has now. */
  chosen: string
  /** True when the plan gave the choice. A new question of the next month does not have it. */
  answered?: boolean
}

export interface Reading {
  sheets: SheetReading[]
  columns: ColumnReading[]
  /** The questions that change a number or a name come first. */
  questions: Question[]
  /** For each sheet, the row of each capability by its ID. The first row is 1, as in Excel. */
  rows: Record<string, Record<string, number>>
}

/** The decisions of a person about a file. All that is absent, CapViz decides. */
export interface ReadingPlan {
  /** For each sheet, what it is for. */
  sheets?: Record<string, SheetUse>
  /**
   * For each sheet, what its columns are for. A table without a sheet has the name ``. The role `` means that a view
   * must not take the column for a cost or a maturity.
   */
  columns?: Record<string, Record<string, { use: ColumnUse; level?: number; role?: string }>>
  /** For each question, the id of the choice. */
  answers?: Record<string, string>
}

/**
 * Write out all decisions of a reading. With them, the next version of the file is read in the same way. What a
 * question decides is only in the answers, so that a person can change the answer later.
 */
export function planOf(reading: Reading): ReadingPlan {
  const own = <T>(): Record<string, T> => Object.create(null) as Record<string, T>
  const open = reading.questions.filter((q) => q.choices.length > 1)
  const kind = (q: Question) => q.id.slice(q.id.lastIndexOf('.') + 1)
  const sheets = own<SheetUse>()
  const free = new Set(
    open.filter((q) => kind(q).startsWith('sheets:')).flatMap((q) => q.examples.map((e) => e.from)),
  )
  for (const s of reading.sheets) if (!s.hidden && !free.has(s.name)) sheets[s.name] = s.use
  const columns: NonNullable<ReadingPlan['columns']> = own()
  for (const { sheet, name, use, level, role } of reading.columns) {
    const mine = (q: Question) => (q.sheet ?? '') === sheet
    const other = open.some(
      (q) =>
        mine(q) &&
        ((q.column === name && (kind(q) === 'level:use' || q.choices.some((c) => c.id === 'words'))) ||
          (kind(q) === 'marks:use' && q.examples.some((e) => e.from === name)) ||
          (kind(q) === 'links:direction' && (use === 'from' || use === 'to'))),
    )
    if (other) continue
    const asked = open.some(
      (q) =>
        kind(q).startsWith('role:') &&
        q.examples.some((e) => e.from === name && (e.where ?? q.sheet ?? '') === sheet),
    )
    // The heading does not always tell the role that a person gave, so the column that has it keeps it here too.
    const roles = ['number', 'category', 'date', 'items'].includes(use) && (!asked || role)
    ;(columns[sheet] ??= own())[name] = {
      use,
      ...(level ? { level } : {}),
      ...(roles ? { role: role ?? '' } : {}),
    }
  }
  const answers = own<string>()
  for (const q of open) answers[q.id] = q.chosen
  return { sheets: { ...sheets }, columns: { ...columns }, answers: { ...answers } }
}
