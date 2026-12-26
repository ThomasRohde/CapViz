import { ModelError, createAtlas, fromWorkbook, openFile, planOf } from '@trohde/capviz'
import type {
  Atlas,
  CapabilityInput,
  ColumnReading,
  ModelInput,
  Opened,
  Question,
  Reading,
  ReadingPlan,
  Sheet,
  SheetReading,
  SheetUse,
} from '@trohde/capviz'
import { dateIn, dateOf, isoDay } from './dates.js'
import { plural } from './dom.js'
import { columnFault, sheetFault, valueOf, withAnswer, withColumn, withSheet } from './meaning.js'

export const pasted = 'Pasted rows'

/** What the reader says does not always tell what to do. */
const advice: Readonly<Record<string, string>> = {
  'empty-file': 'Save it again in the program that made it, and open it here',
  'empty-table': 'Put each capability in a row of its own, below a row with the names of the columns',
  'no-levels': 'Put the names of the capabilities in one column, and give it the heading Capability',
  'invalid-json': 'Ask for the file again, or copy all of the text',
  'broken-zip': 'Open it in Excel, save it again, and open the new file here',
  'not-a-workbook': 'Save it in Excel as .xlsx, and open the new file here',
  'no-capabilities': 'Export the part of the model that has them',
  'empty-model': 'Put the names of the capabilities in one column, and give it the heading Capability',
  'invalid-model':
    'Choose a model that Atlas or CapViz saved, or a table with the names of the capabilities',
  'invalid-capability': 'Ask for the file again, or choose a model that Atlas or CapViz saved',
  'invalid-xml': 'Export the model again from the program that made it',
  'not-archimate': 'Export the model as an ArchiMate exchange file, and open it here',
  'unknown-zip': 'Open it in Excel, save it again, and open the new file here',
  'parent-loop': 'Correct the column with the capability above each one, and open the file again',
  'duplicate-id': 'Give each capability its own ID, and open the file again',
  'missing-name': 'Give it a name, and open the file again',
}
/** One or two sentences for the user: what is wrong with the file, and what to do. */
export function why(error: unknown): string {
  if (error instanceof DOMException && /^Not(Found|Readable|Allowed)/.test(error.name))
    return 'The browser cannot read this file now. It can have a new place, or it can be a folder. Choose it again.'
  const code = error instanceof ModelError ? error.code : ''
  // The sentence of the library is for a programmer.
  const said: Record<string, string> = {
    'invalid-model': 'This JSON has no capabilities that CapViz can find',
    'invalid-capability': 'One part of this JSON is not a capability',
  }
  const text = (said[code] ?? (error instanceof Error ? error.message : String(error))).replace(/\.?$/, '.')
  const more = Object.hasOwn(advice, code) ? advice[code] : ''
  return more ? text + ' ' + more + '.' : text
}

const noPlan: ReadingPlan = {}
/** A question of Atlas itself, and not of the reader. */
export const topQuestion = 'top'

/** One file, or one paste. It knows what CapViz read, and it reads again when the user decides something. */
export class Source {
  model!: ModelInput
  atlas!: Atlas
  kind!: Opened['kind']
  reading?: Reading
  /** A name for the model that is better than the one of the file. */
  name?: string
  /** What CapViz did with some rows or cells. */
  notes: string[] = []
  /** The reading before the user decided something. */
  private first?: Reading
  private bytes?: Uint8Array
  /** All sheets that are open. With them, CapViz reads again without the file. */
  private sheets?: Sheet[]
  private hidden: SheetReading[] = []
  private plan: ReadingPlan
  private running: Promise<unknown> = Promise.resolve()
  /** The choice of the user for a tree with one capability at the top. */
  private domain?: boolean

  private constructor(
    readonly data: File | string,
    private readonly given: ReadingPlan,
  ) {
    this.plan = given
  }

  /** Open a file or a text. `given` has the decisions about an earlier version of it. */
  static async open(data: File | string, given: ReadingPlan = noPlan): Promise<Source> {
    const source = new Source(data, given)
    if (typeof data !== 'string') source.bytes = new Uint8Array(await data.arrayBuffer())
    await source.read(given)
    source.first = source.reading
    return source
  }

  /** The name of the file, for the user. */
  get file(): string {
    return typeof this.data === 'string' ? pasted : this.data.name
  }
  /** A name for the model: the title in the file, or the name of the file. */
  get title(): string {
    return (
      this.name ??
      this.model.name ??
      (typeof this.data === 'string' ? 'My model' : this.data.name.replace(/\.[^.]+$/, '')).trim()
    )
  }

  /** From when the values are, if the file or its name tells it. */
  get date(): string | undefined {
    return dateOf(this.model.asOf) ?? dateIn(this.file)
  }
  /** Where the date comes from, for the user. */
  get dated(): string {
    return isoDay(this.model.asOf)
      ? this.reading
        ? 'The sheet has this date'
        : 'The file has this date'
      : dateIn(this.file)
        ? 'The name of the file has this date'
        : 'No date in the file, so this is today'
  }

  /** `check` tells why a reading is not what the user wants. Then all stays as it was. */
  private async read(plan: ReadingPlan, check?: (reading: Reading) => string | undefined) {
    const notes: string[] = []
    const note = (message: string) => void notes.push(message)
    const wants = ({ name }: SheetReading) => {
      const use = plan.sheets && Object.hasOwn(plan.sheets, name) ? plan.sheets[name] : 'skip'
      return use !== 'skip' && !this.sheets!.some((s) => s.name === name)
    }
    let model: ModelInput
    let reading: Reading | undefined
    let { sheets, kind } = this
    // Only the file itself has the rows of a sheet that Excel hides.
    if (!sheets || this.hidden.some(wants)) {
      const opened = await openFile(this.bytes ?? (this.data as string), { plan, note })
      ;({ model, reading, sheets, kind } = opened)
    } else model = await fromWorkbook(sheets, { plan, note, reading: (r) => (reading = r) })
    const no = reading && check?.(reading)
    if (no) throw new Error(no)
    // A model that Atlas cannot draw stops here, with a reason.
    const atlas = createAtlas(model, { root: this.root(model, reading) })
    if (reading) {
      const hidden = reading.sheets.filter((s) => s.hidden)
      if (hidden.length) this.hidden = hidden
      const names = new Set(reading.sheets.map((s) => s.name))
      const others = this.hidden.filter((s) => !names.has(s.name))
      if (others.length) reading = { ...reading, sheets: [...reading.sheets, ...others] }
    }
    Object.assign(this, { model, atlas, kind, reading, sheets, notes, plan })
  }

  // The top -----------------------------------------------------------------------------------------

  /** The only capability at the top, when others stand below it, can be a domain or the company. */
  private get topIs(): Question[] {
    const [one, ...more] = this.model.roots ?? []
    if (!one?.children?.length || more.length) return []
    type Node = Pick<CapabilityInput, 'children'>
    const size = (n: Node): number => (n.children ?? []).reduce((a, c) => a + size(c), 1)
    const deep = (n: Node): number => 1 + Math.max(0, ...(n.children ?? []).map(deep))
    const gives = (n: number, levels: number) =>
      plural(n, 'capability', 'capabilities') +
      (levels > 1 ? ' on ' + levels + ' levels' : n > 1 ? ', without levels' : '')
    return [
      {
        id: topQuestion,
        weight: 'ask',
        text: one.name + ' is above all other capabilities',
        examples: [],
        count: 1,
        choices: [
          {
            id: 'domain',
            label: 'It is a domain, and the map shows it',
            gives: gives(size(one), deep(one)),
          },
          {
            id: 'company',
            label: 'It is the company, and the map starts below it',
            gives: gives(size(one) - 1, deep(one) - 1),
          },
        ],
        chosen: this.root(this.model, this.reading) ? 'domain' : 'company',
      },
    ]
  }
  /** In rows, the first level is a level as the others. An ArchiMate model often has the company at its top. */
  private root(model: ModelInput, reading: Reading | undefined): boolean | undefined {
    if ((model.roots ?? []).length !== 1) return undefined
    return (this.domain ?? !!reading) || undefined
  }

  // Decisions ---------------------------------------------------------------------------------------

  /** One change after the other. When CapViz cannot read the file in the new way, all stays as it was. */
  private change(next: () => ReadingPlan, check?: (reading: Reading) => string | undefined): Promise<void> {
    const done = this.running.then(() => this.read(next(), check))
    this.running = done.catch(() => {})
    return done
  }
  answer(q: Question, choice: string) {
    return this.change(() => {
      if (q.id !== topQuestion) return withAnswer(this.plan, q, choice)
      this.domain = choice === 'domain'
      return this.plan
    })
  }
  sheet(name: string, use: SheetUse) {
    return this.change(
      () => withSheet(this.plan, this.reading!, name, use),
      (r) => sheetFault(r, name, use),
    )
  }
  column({ sheet, name }: ColumnReading, value: string) {
    let now: ColumnReading
    return this.change(
      () => {
        const r = this.reading!
        now = r.columns.find((c) => c.sheet === sheet && c.name === name)!
        return withColumn(this.plan, r, now, value)
      },
      (r) => columnFault(r, now, value),
    )
  }
  undo() {
    return this.change(() => {
      this.domain = undefined
      return this.given
    })
  }
  /** Other rows, with the same decisions. */
  async other(text: string): Promise<Source> {
    const next = await Source.open(text, this.given)
    next.domain = this.domain
    next.name = this.name
    await next.read(this.plan)
    return next
  }

  get changed(): boolean {
    return this.domain !== undefined || JSON.stringify(this.plan) !== JSON.stringify(this.given)
  }
  /** True when the user, or a new reading after a decision, gave the column or the sheet another use. */
  isNew(what: ColumnReading | SheetReading): boolean {
    const r = this.first
    if (!r || !this.changed) return false
    if (!('sheet' in what)) return r.sheets.find((s) => s.name === what.name)?.use !== what.use
    const was = r.columns.find((c) => c.sheet === what.sheet && c.name === what.name)
    return !!was && valueOf(r, was) !== valueOf(this.reading!, what)
  }

  /** What changes a number or a name, without what the plan of the last file answers. */
  private get heavy(): Question[] {
    const before = new Set(this.first?.questions.flatMap((q) => (q.answered ? [q.id] : [])))
    return (this.reading?.questions ?? []).filter((q) => q.weight === 'ask' && !before.has(q.id))
  }
  /** The questions that the user can answer. */
  get asks(): Question[] {
    return [...this.heavy.filter((q) => q.choices.length > 1), ...this.topIs]
  }
  /** What CapViz could not read. There is nothing to choose, but the user must know it. */
  get checks(): Question[] {
    return this.heavy.filter((q) => q.choices.length < 2)
  }
  /** The other things. */
  get tells(): Question[] {
    const heavy = new Set(this.heavy)
    return (this.reading?.questions ?? []).filter((q) => !heavy.has(q))
  }
  /** The choice that the examples of a question show. */
  shows(q: Question): string {
    if (/:(two|comma)$/.test(q.id)) return 'two'
    return (this.first?.questions.find((o) => o.id === q.id) ?? q).chosen
  }
  /** The notes that no question explains. */
  get alsoDid(): string[] {
    const asked = (this.reading?.questions ?? []).flatMap((q) => (q.column ? [q.column + ': '] : []))
    const all = [...this.notes, ...this.atlas.issues.map((i) => i.message)]
    // The reader also writes each question without an answer as a note.
    return [...new Set(all)].filter((n) => !/ CapViz chose: /.test(n) && !asked.some((c) => n.includes(c)))
  }

  /** What the card of the model keeps, so that the next version of the file is read in the same way. */
  get about() {
    const { file, kind, reading, atlas } = this
    return {
      origin: { file, kind: typeof this.data === 'string' ? 'paste' : kind, at: Date.now() },
      ...(reading && { plan: planOf(reading) }),
      ...(atlas.options.root && { root: true }),
    }
  }
}
