/**
 * What CapViz read in a file, what it did not understand, and what a person decided about it. A program shows the
 * reading to the person, and reads the file again with the decisions. The decisions are plain JSON, so the next
 * version of the same file is read in the same way.
 */

/** What a sheet is for. `values` has more columns for capabilities that another sheet lists. */
export type SheetUse = 'capabilities' | 'items' | 'links' | 'values' | 'skip'

/** What a column is for. `items` has names with a separator between them, such as owners or systems. */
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
  | 'skip'

export interface SheetReading {
  name: string
  use: SheetUse
  /** The number of rows with data, without the headings. */
  rows: number
  /** The set that the items of this sheet go to, such as `systems`. */
  set?: string
  /** One sentence for the person: `140 applications, on 312 capabilities`. */
  says: string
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
  /** The same file gives the same id, also next month. Example: `cost:size`. */
  id: string
  sheet?: string
  column?: string
  /** `ask`: a wrong guess gives a wrong number or a wrong name. `tell`: good to know. */
  weight: 'ask' | 'tell'
  /** One sentence: `202 values in Run cost are a million times larger than the others.` */
  text: string
  /** Examples from the file. */
  examples: { from: string; to?: string; where?: string }[]
  /** How many cells or names it is about. */
  count: number
  choices: { id: string; label: string; /** What the choice gives: `Total 1,457.68`. */ gives?: string }[]
  /** The choice that the model has now. */
  chosen: string
}

export interface Reading {
  sheets: SheetReading[]
  columns: ColumnReading[]
  questions: Question[]
}

/** The decisions of a person about a file. All that is absent, CapViz decides. */
export interface ReadingPlan {
  /** For each sheet, what it is for. */
  sheets?: Record<string, SheetUse>
  /** For each sheet, what its columns are for. A table without a sheet has the name ``. */
  columns?: Record<string, Record<string, { use: ColumnUse; level?: number; role?: string }>>
  /** For each question, the id of the choice. */
  answers?: Record<string, string>
}
