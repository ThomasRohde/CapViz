import {
  applyEdits,
  applyPlan,
  createAtlas,
  mount,
  nextBase,
  planEdits,
  planUpdate,
  sameNames,
  withNeeds,
} from '@trohde/capviz'
import type {
  Atlas,
  Edit,
  Measure,
  ModelInput,
  Mounted,
  CapabilityNode,
  PairAnswer,
  PlannedChange,
  PlanQuestion,
  Question,
  ReadingPlan,
  ScaleQuestion,
  SheetUse,
  UnitAnswer,
  UpdatePlan,
} from '@trohde/capviz'
import { ask, checks, swap } from './asks.js'
import { dateField, dateOf, inFull, isoDay, lastDay, today } from './dates.js'
import { copy, el, get, painted, plural, toast } from './dom.js'
import { optionsFor, sheetUses, valueOf } from './meaning.js'
import { samples } from './samples.js'
import { Source, pasted, topQuestion, why } from './source.js'
import { same as equal } from './store.js'
import type { Work } from './work.js'

/** Where a newer state of the model comes from. */
export interface Origin {
  /** The name of the file, or `Pasted rows`. */
  origin: string
  /** What CapViz read. With it, the user can answer its questions during the review. */
  source?: Source
  /**
   * For the copy of another person: the last state that both had. The copy is the full model with the same ids,
   * so what it does not have is gone.
   */
  base?: ModelInput
}

/**
 * The model remembers which file it had last. This is in the model itself, so an undo and an older version also go
 * back to the file of that time.
 */
interface LastFile {
  /** The version with the file as it was, with the ids of the model. */
  version: string
  name: string
  at: number
  /**
   * What takes the file back to the state before it, only for the decisions that stayed open. So the next update asks
   * them again, and the version still has each row of the file.
   */
  open?: Edit[]
  /** The ids of the file that are not the same as those of the model. */
  codes?: Record<string, string>
  /** What the user decided about the columns of the file, so that the next file does not ask again. */
  columns?: Session['columns']
  sets?: Session['sets']
  units?: UpdatePlan['units']
}
interface Base extends Partial<Omit<LastFile, 'version'>> {
  model: ModelInput
  name: string
}

const button = (label: string, onclick: () => void, props: Record<string, unknown> = {}) =>
  el('button', { type: 'button', onclick, ...props }, label)
/** One of some things to do, with a line that tells what happens. */
const way = (id: string, title: string, about: string, onclick: () => void) =>
  el(
    'button',
    { type: 'button', class: 'up-way', 'data-way': id, onclick },
    el('strong', {}, title),
    el('span', {}, about),
  )

const caps = (n: number) => plural(n, 'capability', 'capabilities')
const day = (at: number) =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const number = (v: number, digits = 2) => v.toLocaleString('en-GB', { maximumFractionDigits: digits })

/** A value as text. Two numbers that are almost the same get more decimals. */
function word(v: unknown, other?: unknown): string {
  if (typeof v === 'number')
    return typeof other === 'number' && v !== other && number(v) === number(other)
      ? number(v, 9)
      : number(v)
  if (Array.isArray(v)) return v.map((x) => word(x)).join(', ')
  if (v && typeof v === 'object')
    return Object.entries(v)
      .map(([k, x]) => k + ' ' + (none(x) ? 'empty' : word(x)))
      .join(', ')
  return String(v)
}
const none = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)
const shown = (v: unknown, other?: unknown) =>
  none(v) ? el('i', { class: 'none' }, 'empty') : el('span', {}, word(v, other))
/** The facts of a thing, such as `Name: CRM. Layer: Front`. */
const facts = (v: unknown) =>
  Object.entries((v ?? {}) as Record<string, unknown>)
    .map(([k, x]) =>
      k === 'capabilities'
        ? 'On ' + caps((x as unknown[]).length)
        : k.replace(/^./, (c) => c.toUpperCase()) + ': ' + (none(x) ? 'empty' : word(x)),
    )
    .join('. ')
const path = (names: unknown) => (names as string[]).join(' / ') || 'The top level'

/** The changes of one kind, or of one column. */
interface Group {
  key: string
  label: string
  part: 'take' | 'rest'
  /** One sentence for a group that Atlas does not take by itself. */
  about?: string
  column?: string
  changes: PlannedChange[]
}
/** How many changes of each kind, such as `30 new` and `186 changed values`. */
function tally(changes: readonly PlannedChange[]) {
  const n = (...kinds: string[]) => changes.filter((c) => kinds.includes(c.kind)).length
  const values = n('value', 'list')
  const other = changes.length - values - n('added', 'removed', 'renamed', 'moved')
  return [
    n('added') && number(n('added')) + ' new',
    n('removed') && number(n('removed')) + ' gone',
    n('renamed') && number(n('renamed')) + ' renamed',
    n('moved') && number(n('moved')) + ' moved',
    values && plural(values, 'changed value'),
    other && plural(other, 'other change'),
  ].filter((x) => typeof x === 'string')
}

/** Rows with the same change, such as one owner in place of another. */
interface Bundle {
  key: string
  from: unknown
  to: unknown
  changes: PlannedChange[]
}
interface Total {
  key: string
  label: string
  unit: string
  /** The unit of the value before, when the update changes it. A scale is a unit too. */
  was?: string
  sum: boolean
  before?: number
  after?: number
}
/** A review that the user closed. It can go on later. */
interface Session {
  model: string
  /** What CapViz read first. The same file has the same model, so it opens the same review. */
  first: ModelInput
  theirs: ModelInput
  origin: Origin
  answers: PairAnswer[]
  touched: Map<string, boolean>
  columns: Record<string, string | null>
  /** The same for the lists, such as the owners. */
  sets: Record<string, string | null>
  /**
   * For a column of the file in another unit, what happens with its values. With `null`, the answer of the last file
   * does not count any more.
   */
  units: Record<string, UnitAnswer | null>
  /** The rate that the user typed, for a question that is still open. */
  rates: Record<string, string>
  /** From when the values are, after this update. Two states of the same model have it as a normal change. */
  asOf?: string
  /** Nothing told this date. It is only the day of the import. */
  guessed?: boolean
  done: (taken: boolean) => void
}

const most = 60

/** Brings a newer file into the model: what changed, what needs a decision, and what comes in. */
export class Update {
  private readonly dialog = get<HTMLDialogElement>('update')
  private session: Session | null = null
  private base: Base | null = null
  /** The date of the file, when it is before the date of the model. */
  private old = ''
  private readonly date = dateField((value) => {
    if (!this.session) return
    this.session.asOf = value
    this.session.guessed = false
    this.date.says('')
    for (const f of this.follow) f()
  })
  /** The number of changes of the user since the last file, also in a part that the new file does not have. */
  private own = 0
  private plan!: UpdatePlan
  private mine!: Atlas
  /** The keys of the changes that come in. */
  private taken = new Set<string>()
  /** The owners that stay while the group above gets another one, with the new one. */
  private above = new Map<PlannedChange, string[]>()
  private opened = new Set<string>()
  private more = new Map<string, number>()
  /** Only the changes in this capability. The map tells it. */
  private within: string | null = null
  private view: Mounted | null = null
  private timer = 0
  private busy = false
  /** The number of the last file. The answer for an earlier one comes too late. */
  private turn = 0
  /** The map goes to a capability of the list, and it does not filter the list. */
  private finding = false
  /** The controls that follow a tick, without a new drawing of the list. */
  private follow: (() => void)[] = []
  private list!: HTMLElement
  private rank = new Map<string, number>()

  constructor(
    private readonly work: Work,
    private readonly go: {
      /** Open the dialog for a new model, with a file or without one. */
      own: (file?: File, plan?: ReadingPlan) => void
      /** Open a file that the user chose. It can also be a file of Atlas. */
      take: (file: File) => void
      /** Show the changes in the view Redline. */
      show: () => void
    },
  ) {
    this.dialog.tabIndex = -1
    this.dialog.addEventListener('close', () => this.clear())
    this.dialog.addEventListener('cancel', () => this.leave())
    this.dialog.addEventListener('keydown', (e) => this.key(e))
  }

  private clear() {
    // A new file can open the dialog again before this event comes.
    if (this.dialog.open) return
    this.turn++
    this.session?.done(false)
    clearTimeout(this.timer)
    this.view?.destroy()
    this.view = null
    this.follow = []
    this.dialog.replaceChildren()
  }
  close() {
    this.dialog.close()
  }
  private open(small: boolean, ...children: Parameters<typeof el>[2][]) {
    this.view?.destroy()
    this.view = null
    this.dialog.classList.toggle('small', small)
    this.dialog.replaceChildren(...el('div', {}, children).childNodes)
    if (!this.dialog.open) this.dialog.showModal()
    this.dialog.scrollTop = 0
    // The element with the focus is gone, and the keys must stay in the dialog.
    this.dialog.focus()
  }
  /** A small step before or after the review. */
  private small(title: string, ...children: Parameters<typeof el>[2][]) {
    const close = button('×', () => this.dialog.close(), { class: 'close', 'aria-label': 'Close' })
    this.open(
      true,
      el('div', { class: 'up-choose' }, el('h2', { id: 'update-title' }, title), children),
      close,
    )
    this.dialog.querySelector<HTMLElement>('.up-way, textarea, .solid')?.focus()
  }

  /** The file that a person chose as a newer one of this model. */
  private newer: File | null = null

  // What to do with new data ------------------------------------------------------------------------------

  /** Ask what new data is: a newer file, values for this model, or another model. */
  choose() {
    const { name } = this.work
    const last = this.session?.model === this.work.id ? this.session : null
    const pick = el('input', {
      type: 'file',
      accept: '.xlsx,.xlsm,.xml,.archimate,.json,.csv,.tsv,.txt',
      hidden: true,
      onchange: () => {
        const f = pick.files?.[0]
        pick.value = ''
        if (!f) return
        this.newer = f
        this.go.take(f)
      },
    })
    this.small(
      'Update ' + name,
      last &&
        way(
          'go-on',
          'Go on with ' + last.origin.origin,
          'You closed this review before the end.' + (this.made ? ' Your decisions are still here.' : ''),
          () => void this.start(last),
        ),
      way(
        'file',
        'Open a newer file of this model',
        'Atlas shows each change. You choose what comes in, and your own changes stay.',
        () => pick.click(),
      ),
      way(
        'paste',
        'Paste values for some capabilities',
        'For example the ratings from a workshop. Copy the rows in Excel: one column with names, and the columns with values.',
        () => this.paste(),
      ),
      way('new', 'Open a file as a new model', name + ' stays in the list of your models.', () => {
        this.dialog.close()
        this.go.own()
      }),
      pick,
    )
  }

  private paste() {
    const fault = el('p', { class: 'fault', role: 'alert' })
    const area = el('textarea', {
      id: 'up-rows',
      spellcheck: 'false',
      rows: 12,
      placeholder: 'Capability\tMaturity\nCard settlement\t3\nFraud detection\t4\n…',
    })
    const compare = async () => {
      try {
        if (!area.value.trim())
          throw new Error('There are no rows yet. Copy them in Excel, and paste them here')
        const turn = ++this.turn
        const source = await Source.open(area.value)
        if (turn === this.turn) void this.review(source.model, { origin: source.file, source })
      } catch (error) {
        fault.textContent = why(error)
        area.focus()
      }
    }
    this.small(
      'Paste values',
      el(
        'label',
        { for: 'up-rows' },
        'The first row has the names of the columns. One column has the names or the IDs of the capabilities.',
      ),
      area,
      fault,
      el(
        'div',
        { class: 'up-row' },
        button('Compare with the model', () => void compare(), { class: 'solid' }),
        button('Back', () => this.choose()),
      ),
    )
  }

  /** Say why a file did not open. */
  fail(name: string, error: unknown) {
    this.small(
      'Atlas cannot read ' + name,
      el('p', { class: 'fault', role: 'alert' }, why(error)),
      el('p', {}, this.work.name + ' is as it was.'),
      el(
        'div',
        { class: 'up-row' },
        button('Choose another file', () => this.choose()),
      ),
    )
  }

  /** A file is here. Its names tell what it probably is. */
  async take(file: File) {
    if (this.busy) return
    const { work } = this
    const turn = ++this.turn
    this.small('Atlas reads ' + file.name)
    await painted()
    let source: Source
    try {
      // The user already decided how to read the last file.
      source = await Source.open(file, work.card?.plan)
    } catch (error) {
      if (turn === this.turn) this.fail(file.name, error)
      return
    }
    // The user closed the dialog, or another file came, while Atlas read this one.
    if (turn !== this.turn) return
    const { model } = source
    const origin = { origin: source.file, source }
    const { same, of } = sameNames(work.model, model)
    const near = same >= of * 0.3
    const now = dateOf(work.model.asOf)
    const older = !!source.date && !!now && isoDay(source.date)! < isoDay(now)!
    const list = work.atlas.full.levels.length > 1 && !model.roots?.some((r) => r.children?.length)
    const last = this.session
    const again =
      last?.model === work.id &&
      !last.origin.base &&
      this.made &&
      equal(last.first, model) &&
      way('go-on', 'Go on with this file', 'Your decisions from before are still here.', () => {
        void this.start(last)
      })
    const update = way(
      'file',
      list && near ? 'Take its values into ' + work.name : 'Update ' + work.name + ' with this file',
      again
        ? 'Start again, without your decisions from before.'
        : 'You see each change before anything happens.',
      () => void this.review(model, origin),
    )
    const other = way(
      'new',
      'Open it as a new model',
      work.name + ' stays in the list of your models.',
      () => {
        this.dialog.close()
        // A copy of the same model is read in the same way.
        this.go.own(file, near ? work.card?.plan : undefined)
      },
    )
    // The person said already that it is a newer file of this model, and its names agree.
    if (this.newer === file && near && !older && !again) return void this.review(model, origin)
    const ways = [...(again ? [again] : []), ...(near ? [update, other] : [other, update])]
    ways[0].classList.add('first')
    const looks = near
      ? (list ? 'a list of capabilities of ' : older ? 'an older version of ' : 'a newer version of ') +
        work.name
      : 'another model, and not like ' + work.name
    this.small(
      file.name,
      el(
        'p',
        {},
        'This looks like ' + looks + ': ' + number(same) + ' of ' + number(of),
        (of === 1 ? ' name is' : ' names are') + ' the same.',
      ),
      ways,
    )
  }

  // The review ----------------------------------------------------------------------------------------------

  /**
   * Show what another state of this model would change, and let the user choose. The answer is true when the user
   * takes it, and false when the user closes the review.
   */
  review(theirs: ModelInput, origin: Origin): Promise<boolean> {
    return new Promise((done) => {
      void this.start({
        model: this.work.id,
        first: theirs,
        theirs,
        origin,
        answers: [],
        touched: new Map(),
        columns: {},
        sets: {},
        units: {},
        rates: {},
        done,
      })
    })
  }

  private async start(session: Session) {
    if (this.session !== session) this.session?.done(false)
    this.session = session
    const { base } = session.origin
    this.base = base ? { model: base, name: 'the last state that both had' } : await this.lastFile()
    // The name and the date of the model are not in the list of changes.
    this.own = this.base
      ? planUpdate(this.base.model, this.work.model, { exact: true, whole: true }).changes.filter(
          (c) => c.kind !== 'about',
        ).length
      : 0
    this.mine = createAtlas(this.work.model, this.work.atlas.options)
    this.rank = new Map(this.mine.full.nodes.map((n, i) => [n.id, i]))
    this.opened.clear()
    this.more.clear()
    this.within = null
    this.think()
    this.again()
    // A list or a part has only some values, so the date of the others stays.
    const [mine, file] = [this.work.model.asOf, session.origin.source?.date ?? session.theirs.asOf].map(
      dateOf,
    )
    if (!base && session.asOf === undefined) {
      const all = this.plan.scope.kind === 'all'
      session.guessed = all ? !file : !mine || this.work.model.asOfKind === 'import'
      session.asOf = (all ? file : mine) ?? today()
      this.date.says(all ? (session.origin.source?.dated ?? '') : '')
    }
    this.old = file && mine && isoDay(file)! < isoDay(mine)! ? file : ''
    this.date.input.value = lastDay(session.asOf) ?? ''
    this.draw()
  }

  /** What the user decided about the columns of the last file also counts for this one. */
  private again() {
    const { session, base } = this
    if (!session || !base) return
    let more = false
    for (const [part, kind, has] of [
      ['columns', 'attribute', this.mine.measures],
      ['sets', 'set', this.mine.sets],
    ] as const)
      for (const [k, to] of Object.entries(base[part] ?? {}))
        if (
          !Object.hasOwn(session[part], k) &&
          (to === null || has.has(to)) &&
          this.plan.columns.some((c) => c.kind === kind && c.file === k)
        ) {
          session[part][k] = to
          more = true
        }
    if (more) this.think()
  }
  private columnOf(file: string) {
    return this.plan.columns.find((c) => c.kind === 'attribute' && c.file === file)
  }
  /** The column of the file that goes to an attribute of the model. */
  private fileOf(column: string) {
    return this.plan.columns.find((c) => c.kind === 'attribute' && c.mine === column)!.file
  }

  /** The last file of the model, as it was at its import. */
  private async lastFile(): Promise<Base | null> {
    const { work } = this
    try {
      const mark = work.model.lastFile as LastFile | undefined
      if (mark?.version) {
        const model = await work.body(mark.version)
        return model ? { ...mark, model: applyEdits(model, mark.open ?? []) } : null
      }
      // Before the first update, the last file is the one that made the model.
      const first = (await work.versions()).filter((v) => v.why === 'import').at(-1)
      const model = first && (await work.body(first.id))
      const { file, kind } = work.card?.origin ?? {}
      // After an undo, the name of the update is still there, but the model is from before it.
      if (model) return { model, name: (kind !== 'update' && file) || 'its first version', at: first.at }
      const sample = samples.find((s) => s.name === work.card?.origin?.sample)
      if (!sample) return null
      const r = await fetch(new URL(sample.file, document.baseURI))
      return r.ok ? { model: (await r.json()) as ModelInput, name: 'the sample ' + sample.name } : null
    } catch {
      return null
    }
  }

  /** Make the plan again, for example after an answer. The ticks of the user stay. */
  private think() {
    const { origin, answers, touched, columns, sets } = this.session!
    // The library uses the answers for the last file only when this one has the same units.
    const units = Object.entries({ ...this.base?.units, ...this.session!.units })
    const theirs = origin.base ? this.session!.theirs : undated(this.session!.theirs)
    this.plan = planUpdate(this.work.model, theirs, {
      ...(this.base && { base: this.base.model, codes: this.base.codes }),
      pairs: answers,
      columns,
      sets,
      units: Object.fromEntries(units.flatMap(([k, a]) => (a && typeof a === 'object' ? [[k, a]] : []))),
      unread: unread(this.session!.origin.source),
      rows: !!this.session!.origin.source?.reading,
      ...(this.session!.origin.base && { exact: true, whole: true }),
    })
    const start = this.plan.changes.filter((c) => touched.get(c.key) ?? c.take).map((c) => c.key)
    this.taken = withNeeds(this.work.model, this.plan, start)
    const order = new Map<string, number>()
    const visit = (nodes: NonNullable<ModelInput['roots']>) => {
      for (const n of nodes) {
        order.set(n.id!, order.size)
        if (n.children) visit(n.children)
      }
    }
    visit(this.plan.file.roots ?? [])
    const at = (c: PlannedChange) => this.rank.get(c.id) ?? (order.get(c.id) ?? 0) + 0.5
    this.plan.changes.sort((a, b) => at(a) - at(b))
    this.above = this.left()
  }

  /** Take changes, or leave them. What needs a change follows it. */
  private tick(changes: readonly PlannedChange[], on: boolean) {
    const { touched } = this.session!
    const keys = new Set(changes.map((c) => c.key))
    for (const k of keys) touched.set(k, on)
    if (on) {
      this.taken = withNeeds(this.work.model, this.plan, [...this.taken, ...keys])
      // A change that waited only for these comes in too.
      for (let again = true; again; ) {
        again = false
        for (const c of this.plan.changes)
          if (
            !this.taken.has(c.key) &&
            c.by === 'file' &&
            (c.hold === 'conflict' || c.hold === 'question') &&
            c.needs.length &&
            !touched.has(c.key) &&
            c.needs.some((k) => keys.has(k)) &&
            c.needs.every((k) => this.taken.has(k))
          ) {
            this.taken.add(c.key)
            keys.add(c.key)
            again = true
          }
      }
    } else
      for (let gone = [...keys]; gone.length; ) {
        for (const k of gone) this.taken.delete(k)
        const lost = new Set(gone)
        gone = this.plan.changes
          .filter((c) => this.taken.has(c.key) && c.needs.some((k) => lost.has(k)))
          .map((c) => c.key)
      }
    this.sync()
  }

  /** The controls show the choice at once. The totals and the map follow after a short time. */
  private sync() {
    for (const f of this.follow) f()
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => this.result(), 160)
  }

  // Decisions ------------------------------------------------------------------------------------------------

  private get conflicts() {
    return this.plan.changes.filter((c) => c.by === 'both' && c.hold === 'conflict')
  }
  private decided(q: PlanQuestion | PlannedChange) {
    if (q.kind === 'pair') return false
    if ('changes' in q) return q.changes.some((k) => this.session!.touched.has(k))
    return this.session!.touched.has(q.key)
  }
  private get open_() {
    return [...this.plan.questions, ...this.conflicts].filter((q) => !this.decided(q)).length
  }

  /** Only a file is a base for the next file. A list has only some values, and a copy is from a person. */
  private get isBase() {
    return this.plan.scope.kind !== 'list' && !this.session!.origin.base
  }
  /** The user decided something in this review. */
  private get made() {
    const { session, base, plan } = this
    if (!session) return false
    const { touched, answers } = session
    const more = (part: 'columns' | 'sets' | 'units') =>
      Object.entries(session[part]).some(
        ([k, v]) => (base?.[part]?.[k] ?? (part === 'units' && null)) !== v,
      )
    return (
      answers.length > 0 ||
      plan.changes.some((c) => touched.has(c.key)) ||
      more('columns') ||
      more('sets') ||
      more('units')
    )
  }

  /** The next update must know the choices, also when no change comes in. */
  private get chose() {
    return this.isBase && this.made
  }
  /** Only the date of the values is new. */
  private get later() {
    return this.isBase && this.session!.asOf !== (dateOf(this.work.model.asOf) ?? '')
  }
  /** The user closes the review, perhaps by mistake. */
  private leave() {
    if (this.view && this.made) toast('Atlas keeps your decisions. Select Update to go on.')
  }

  private answer(given: PairAnswer[]) {
    const { answers } = this.session!
    this.session!.answers = [
      ...answers.filter((a) => !given.some((g) => g.theirs === a.theirs && (g.same || g.mine === a.mine))),
      ...given,
    ]
    this.redo()
  }
  private redo() {
    const top = this.list.scrollTop
    this.think()
    this.draw()
    this.list.scrollTop = top
    this.next()
  }
  /** Go to the next decision. */
  private next() {
    const open = this.dialog.querySelector<HTMLElement>(
      '.up-ask:not(.done) :is(.up-rate input:required:placeholder-shown, button)',
    )
    ;(open ?? this.dialog.querySelector<HTMLElement>('#up-take'))?.focus({ preventScroll: !open })
    open?.closest('.up-ask')?.scrollIntoView({ block: 'nearest' })
  }

  /** The keys 1 to 9 choose in the decision with the focus, or in the first open one. */
  private key(e: KeyboardEvent) {
    const t = e.target as HTMLElement
    if (e.ctrlKey || e.metaKey || e.altKey || !/^[1-9]$/.test(e.key)) return
    if (t.closest('textarea, select, input:not([type=checkbox])')) return
    const box = t.closest('.up-ask') ?? this.dialog.querySelector('.up-ask:not(.done)')
    const button = box?.querySelectorAll<HTMLButtonElement>('.up-pick')[Number(e.key) - 1]
    if (!button) return
    e.preventDefault()
    button.click()
  }

  private pick(n: number, label: string, about: Node | string | null, on: () => boolean, f: () => void) {
    const b = el(
      'button',
      { type: 'button', class: 'up-pick', onclick: f },
      el('small', {}, el('kbd', { 'aria-hidden': 'true' }, n), label),
      about && el('span', {}, about),
    )
    const show = () => b.setAttribute('aria-pressed', String(on()))
    show()
    this.follow.push(show)
    return b
  }
  private asking(q: PlanQuestion | PlannedChange, title: Node, about: string | null, ...picks: Node[]) {
    const box = el(
      'li',
      { class: q.kind === 'pair' || 'changes' in q ? 'up-ask up-question' : 'up-ask', 'data-ask': q.key },
      el('div', { class: 'up-asked' }, title, about && el('small', {}, about)),
      el('div', { class: 'up-picks' }, ...picks),
    )
    const show = () => box.classList.toggle('done', this.decided(q))
    show()
    this.follow.push(show)
    return box
  }

  private question(q: PlanQuestion) {
    const place = (p: { path: string[] }) => (p.path.length ? p.path.join(' / ') : null)
    if (q.kind === 'pair') {
      const list = this.plan.scope.kind === 'list'
      const no = (ids: string[]) => ids.map((mine) => ({ mine, theirs: q.theirs.id, same: false }))
      const all = [q.mine, ...q.others]
      const yes = (id: string) => () => this.answer([{ mine: id, theirs: q.theirs.id, same: true }])
      const where = place(q.theirs)
      const reasons = q.reasons.join('. ')
      const parts = this.plan.changes.filter((c) => c.kind === 'renamed' && c.ask === q.key).length - 1
      if (q.others.length)
        return this.asking(
          q,
          el('p', {}, 'Which capability is ', el('b', {}, q.theirs.name), ' in the file?'),
          [where, reasons].filter(Boolean).join(' · '),
          ...all.map((o, i) =>
            this.pick(i + 1, o.name, place(o) ?? 'The top level', () => false, yes(o.id)),
          ),
          this.pick(
            all.length + 1,
            'None of these',
            list ? 'Leave it out' : 'It is a new one',
            () => false,
            () => this.answer(no(all.map((o) => o.id))),
          ),
        )
      return this.asking(
        q,
        el(
          'p',
          {},
          'Is ',
          el('b', {}, q.theirs.name),
          ' in the file the same as ',
          el('b', {}, q.mine.name),
          '?',
        ),
        [
          where && where !== place(q.mine)
            ? 'In the file: ' + where + ' · In the model: ' + (place(q.mine) ?? 'The top level')
            : place(q.mine),
          reasons,
        ]
          .filter(Boolean)
          .join(' · '),
        this.pick(
          1,
          'Yes, the same',
          list
            ? 'It gets the values'
            : parts > 0
              ? 'It has a new name, and ' + plural(parts, 'part') + ' too'
              : 'It has a new name',
          () => false,
          yes(q.mine.id),
        ),
        this.pick(
          2,
          'No, two different ones',
          list ? 'Leave it out' : 'One is gone, and one is new',
          () => false,
          () => this.answer(no([q.mine.id])),
        ),
      )
    }
    if (q.kind === 'scale') return this.scale(q)
    const byKey = new Map(this.plan.changes.map((c) => [c.key, c]))
    const changes = q.changes.map((k) => byKey.get(k)!)
    const on = () => this.decided(q) && this.taken.has(q.changes[0])
    const off = () => this.decided(q) && !this.taken.has(q.changes[0])
    const choose = (take: boolean) => () => {
      this.tick(changes, take)
      this.next()
    }
    return this.asking(
      q,
      el(
        'p',
        {},
        el('b', {}, q.mine.name),
        ' is not in the file' + (q.count > 1 ? ', with all that is in it.' : '.'),
      ),
      [place(q.mine), caps(q.count)].filter(Boolean).join(' · '),
      this.pick(1, 'Keep it', 'The file has only a part of the model', off, choose(false)),
      this.pick(2, 'Remove it', caps(q.count) + ' go', on, choose(true)),
    )
  }

  /** A column in another unit or on another scale. All its values wait for one answer. */
  private scale(q: ScaleQuestion) {
    const session = this.session!
    const file = this.fileOf(q.column)
    const { mine, theirs, rate, example: one } = q
    const answer = (does: UnitAnswer['do'], by?: number, plus?: number) => {
      session.units[file] = {
        do: does,
        ...(by && { by, ...(plus && { plus }) }),
        ...(mine && { mine }),
        ...(theirs && { theirs }),
      }
      this.redo()
    }
    const at = (v: number, u?: string) => word(v) + (u && !isScale(u) ? (u === '%' ? '' : ' ') + u : '')
    /** What the answer does with one capability that the user knows. */
    const becomes = (by: number, plus = 0) =>
      one ? one.name + ': ' + at(one.theirs, theirs) + ' becomes ' + at(one.theirs / by + plus, mine) : ''

    const input = el('input', {
      type: 'text',
      inputmode: 'decimal',
      autocomplete: 'off',
      placeholder: ' ',
      required: !q.same,
      value: session.rates[file] ?? (rate?.guess === undefined ? '' : String(rate.guess)),
      oninput: () => {
        session.rates[file] = input.value
        input.removeAttribute('aria-invalid')
        show()
      },
      onkeydown: (e: KeyboardEvent) => {
        if (e.key !== 'Enter') return
        e.preventDefault()
        convert()
      },
    })
    const typed = () => {
      const v = Number(
        input.value
          .trim()
          .replace(/[\s'’]/g, '')
          .replace(',', '.'),
      )
      return v > 0 && Number.isFinite(v) ? v * rate!.size : undefined
    }
    const effect = el('span', {})
    const show = () => {
      const by = rate ? typed() : q.way!.by
      if (!by) return (effect.textContent = 'Type the number first')
      const text = becomes(by, q.way?.plus)
      const times = by > 1 ? 'Divide by ' + word(by) : 'Multiply by ' + word(1 / by)
      // The two units say it already.
      return (effect.textContent =
        (mine && !q.quiet) || q.way?.plus ? text : [times, text].filter(Boolean).join('. '))
    }
    show()
    /** Do it with the rate, or go to the field when it has no number. */
    const withRate = (does: UnitAnswer['do']) => () => {
      const by = rate ? typed() : q.way!.by
      if (by) return answer(does, by, q.way?.plus)
      input.setAttribute('aria-invalid', 'true')
      input.focus()
    }
    const convert = withRate('convert')

    const others = plural(q.left, 'other value') + ' of the model'
    const change = (label: string, about: string | Node, f: () => void) => [label, about, f] as const
    const picks = [
      q.same &&
        mine &&
        change(
          'The numbers are ' + (isScale(mine) ? 'on ' : 'in ') + named(mine),
          'Only the heading of the file is another one',
          () => answer('convert', 1),
        ),
      change(mine ? 'Convert to ' + named(mine) : 'Convert them', effect, convert),
      change('Leave ' + q.label + ' out', 'The model keeps its values', () => answer('leave')),
      theirs
        ? change(
            'Change the model to ' + named(theirs),
            q.same
              ? 'All numbers stay as they are'
              : 'The values come in as they are' +
                  (q.left ? '. ' + others + (q.left === 1 ? ' is' : ' are') + ' converted' : ''),
            q.same
              ? () => answer('take', 1)
              : rate && !q.left
                ? () => answer('take', typed())
                : withRate('take'),
          )
        : change('Take them as they are', 'The values did change, and the unit is correct', () =>
            answer('take'),
          ),
    ].filter((x) => !!x)

    const large = q.factor > 1
    const title =
      theirs && !(q.quiet && !isScale(theirs))
        ? q.quiet
          ? ' seems to have ' + named(theirs) + ' in the file. In the model, it has ' + named(mine!) + '.'
          : ' ' +
            inUnit(theirs) +
            ' in the file, and ' +
            (mine ? inUnit(mine, theirs) : 'has no unit') +
            ' in the model.'
        : ' is about ' +
          number(large ? q.factor : 1 / q.factor) +
          ' times ' +
          (large ? 'larger' : 'smaller') +
          ' in the file. Perhaps the file has another unit.'
    const about =
      one &&
      one.name +
        (one.mine === undefined
          ? ' has ' + at(one.theirs, theirs) + ' in the file'
          : ' has ' +
            at(one.mine, mine) +
            ' in the model, and ' +
            at(one.theirs, theirs) +
            ' in the file') +
        (q.same ? '. Most of the numbers are the same in both' : '')
    const box = this.asking(
      q,
      el('p', {}, el('b', {}, q.label), title),
      about ?? null,
      ...picks.map(([label, about, f], i) => this.pick(i + 1, label, about, () => false, f)),
    )
    if (rate)
      box
        .querySelector('.up-picks')!
        .before(
          el(
            'label',
            { class: 'up-rate' },
            el('span', {}, rate.mine ? '1 ' + rate.mine + ' is' : 'Divide the values of the file by'),
            ' ',
            input,
            ' ',
            rate.theirs && el('span', {}, rate.theirs),
            rate.guess !== undefined && el('small', {}, 'The numbers of the two files give ' + rate.guess),
          ),
        )
    return box
  }

  private conflict(c: PlannedChange) {
    const [yours, file] = this.sides(c)
    const place = c.path.length ? c.path.join(' / ') : null
    const was =
      c.was === undefined
        ? null
        : 'Before: ' + (c.kind === 'moved' ? path(c.was) : none(c.was) ? 'empty' : word(c.was))
    const about = c.label ?? (c.kind === 'moved' ? 'its place' : c.kind === 'renamed' ? 'its name' : '')
    const on = () => this.taken.has(c.key)
    const choose = (take: boolean) => () => {
      this.tick([c], take)
      this.next()
    }
    return this.asking(
      c,
      el('p', {}, el('b', {}, c.name), about ? ', ' + about : ''),
      // For a list of names, both sides show only the names. The colour of an owner is not in them.
      [place, was, c.kind === 'list' && c.says?.join('. ')].filter(Boolean).join(' · ') || null,
      this.pick(1, 'Your change', yours, () => this.decided(c) && !on(), choose(false)),
      this.pick(
        2,
        this.session!.origin.base ? 'The other copy' : 'The file',
        file,
        () => this.decided(c) && on(),
        choose(true),
      ),
    )
  }

  /** What the model has, and what the file has. */
  private sides(c: PlannedChange): [Node | string, Node | string] {
    switch (c.kind) {
      case 'added':
        return ['You removed it', says('It changed', c) + '. It is in ' + path(c.to)]
      case 'removed':
        return [says('You changed it', c), 'It is gone']
      case 'moved':
        return [path(c.from), path(c.to)]
      case 'set':
      case 'item':
        // The person removed a thing that the file changed, or the other way round.
        if (typeof c.from === 'number' || c.kind === 'set')
          return typeof c.to === 'object' ? [facts(c.from), facts(c.to)] : ['As it is now', 'It is gone']
        if (typeof c.to === 'number') return ['You removed it', says('It changed', c)]
        return [facts(c.from), facts(c.to)]
      case 'attribute':
        return c.to === undefined
          ? ['The column, with your changes', 'It is gone']
          : [facts(c.from), facts(c.to)]
      case 'link':
        return [
          none(c.from) ? 'No link' : word(c.from) || 'A link',
          none(c.to) ? 'No link' : word(c.to) || 'A link',
        ]
      default:
        return [shown(c.from, c.to), shown(c.to, c.from)]
    }
  }

  // The list ---------------------------------------------------------------------------------------------------

  private groups(): Group[] {
    const out: Group[] = []
    const { columns } = this.plan
    const inside = this.within === null ? null : this.under(this.within)
    const list = inside ? this.plan.changes.filter((c) => inside.has(c.id)) : this.plan.changes
    const add = (
      key: string,
      label: string,
      part: Group['part'],
      changes: PlannedChange[],
      more: Partial<Group> = {},
    ) => {
      if (changes.length) out.push({ key, label, part, changes, ...more })
    }
    // What waits for a decision is with the decisions. A question about many changes also has them here.
    const asks = new Set(this.plan.questions.flatMap((q) => (q.kind === 'gone' ? [] : [q.key])))
    const own = list.filter(
      (c) =>
        c.by !== 'you' &&
        c.hold !== 'empty' &&
        c.hold !== 'outside' &&
        c.hold !== 'conflict' &&
        !(c.hold === 'question' && asks.has(c.ask!)),
    )
    const of = (kind: PlannedChange['kind'], column?: string) =>
      own.filter((c) => c.kind === kind && (column === undefined || c.column === column))
    add('added', 'New', 'take', of('added'))
    add('removed', 'Gone', 'take', of('removed'))
    add('renamed', 'Renamed', 'take', of('renamed'))
    add('moved', 'Moved', 'take', of('moved'))
    const seen = new Set<string>()
    const isNumber = (k: string) => this.mine.measures.get(k)?.type === 'number'
    const sorted = columns
      .filter((x) => x.kind === 'attribute')
      .sort((a, b) => Number(isNumber(b.mine)) - Number(isNumber(a.mine)))
    for (const q of sorted) {
      if (seen.has(q.mine)) continue
      seen.add(q.mine)
      add('value\n' + q.mine, q.label + (q.new ? ', a new column' : ''), 'take', of('value', q.mine), {
        column: q.mine,
      })
    }
    for (const q of columns.filter((x) => x.kind === 'set')) {
      add('list\n' + q.mine, q.label, 'take', of('list', q.mine))
      add('item\n' + q.mine, q.label, 'take', [...of('set', q.mine), ...of('item', q.mine)])
    }
    add('link', 'Links between capabilities', 'take', of('link'))
    add('order', 'The order in a group', 'take', of('order'))
    add('attribute', 'Units and names of columns', 'take', of('attribute'))
    add('about', 'About the model', 'take', of('about'))
    const rest = (c: PlannedChange) => c.by !== 'you'
    // An owner that stays is easy to miss when the file gives the group to another person.
    const behind = list.filter((c) => this.above.has(c) && rest(c))
    for (const label of new Set(behind.map((c) => c.label ?? '')))
      add(
        'above\n' + label,
        label + ', not the same as their group any more',
        'rest',
        behind.filter((c) => (c.label ?? '') === label),
        {
          about:
            'The file gives the group above to another owner, and has an empty cell here. The old owner stays. Tick the box to use the owner of the group.',
        },
      )
    const blank = list.filter((c) => c.hold === 'empty' && rest(c) && !this.above.has(c))
    const labels = [...new Set(blank.map((c) => c.label ?? ''))]
    for (const label of labels)
      add(
        'empty\n' + label,
        label + ', empty in the file',
        'rest',
        blank.filter((c) => (c.label ?? '') === label),
        {
          about:
            'The model has a value and the file has an empty cell. The value stays. Tick the box to empty it too.',
        },
      )
    add(
      'outside',
      'Not in the file',
      'rest',
      list.filter((c) => c.hold === 'outside' && rest(c)),
      {
        about: 'The file does not talk about these, so they stay. Tick the box to remove them.',
      },
    )
    add(
      'yours',
      'Your own changes',
      'rest',
      list.filter((c) => c.by === 'you'),
      {
        about:
          'You changed these, and the file did not. So your model stays as it is. Tick the box to go back to the file.',
      },
    )
    return out
  }

  /**
   * The owners that had the same name as the group above, and do not have it after the update: the file gives the
   * group to another person, or moves the capability, and its own cell is empty. With each one, the new name above.
   */
  private left() {
    const out = new Map<PlannedChange, string[]>()
    const { changes, file } = this.plan
    for (const [set, { role }] of this.mine.sets) {
      const blank = changes.filter((c) => c.kind === 'list' && c.column === set && c.hold === 'empty')
      if (role !== 'units' || !blank.length) continue
      const now = new Map<string, string[]>()
      for (const item of this.work.model.sets?.[set]?.items ?? [])
        for (const x of item.capabilities ?? []) {
          const id = typeof x === 'string' ? x : x.capability
          now.set(id, [...(now.get(id) ?? []), item.name ?? item.id!])
        }
      const next = new Map(now)
      for (const c of changes)
        if (c.kind === 'list' && c.column === set && c.take) next.set(c.id, c.to as string[])
      const above = (roots: ModelInput['roots'], names: ReadonlyMap<string, string[]>) => {
        const all = new Map<string, string[]>()
        const visit = (nodes: ModelInput['roots'], up: string[]) => {
          for (const n of nodes ?? []) {
            all.set(n.id!, up)
            visit(n.children, names.get(n.id!) ?? up)
          }
        }
        visit(roots, [])
        return all
      }
      const word = (names: readonly string[] = []) => [...names].sort().join('\n')
      const [before, after] = [above(this.work.model.roots, now), above(file.roots, next)]
      for (const c of blank) {
        const [own, up] = [word(c.from as string[]), after.get(c.id)]
        if (up?.length && word(up) !== own && word(before.get(c.id)) === own) out.set(c, up)
      }
    }
    return out
  }

  /** The ids of a capability, and of all that is below it, now and after the update. */
  private under(id: string) {
    const out = new Set<string>([id])
    const visit = (nodes: NonNullable<ModelInput['roots']>, is: boolean) => {
      for (const n of nodes) {
        const here = is || n.id === id
        if (here) out.add(n.id!)
        if (n.children) visit(n.children, here)
      }
    }
    visit(this.work.model.roots ?? [], false)
    visit(this.plan.file.roots ?? [], false)
    return out
  }

  private box(changes: readonly PlannedChange[], label: string) {
    const input = el('input', {
      type: 'checkbox',
      'aria-label': label,
      onchange: () => this.tick(changes, input.checked),
    })
    const show = () => {
      const n = changes.filter((c) => this.taken.has(c.key)).length
      input.checked = n === changes.length
      input.indeterminate = n > 0 && n < changes.length
    }
    show()
    this.follow.push(show)
    return input
  }

  private group(g: Group) {
    const id = 'up-' + g.key.replace(/[^\w]+/g, '-')
    const rows = el('div', { class: 'up-rows', id, hidden: !this.opened.has(g.key) })
    const n = el('b', {})
    const count = () => {
      const on = g.changes.filter((c) => this.taken.has(c.key)).length
      n.textContent =
        on === g.changes.length || (g.part === 'rest' && !on)
          ? number(g.changes.length)
          : number(on) + ' of ' + number(g.changes.length)
    }
    count()
    this.follow.push(count)
    const toggle = el(
      'button',
      {
        type: 'button',
        class: 'up-open',
        'aria-expanded': String(this.opened.has(g.key)),
        'aria-controls': id,
        onclick: () => {
          const on = !this.opened.has(g.key)
          if (on) this.opened.add(g.key)
          else this.opened.delete(g.key)
          toggle.setAttribute('aria-expanded', String(on))
          rows.hidden = !on
          if (on && !rows.childNodes.length) this.fill(rows, g)
        },
      },
      el('span', {}, g.label),
      n,
    )
    if (this.opened.has(g.key)) this.fill(rows, g)
    const sum = g.column && el('span', { class: 'up-sum', 'data-sum': g.column })
    return el(
      'section',
      { class: 'up-group', 'data-group': g.key.replace('\n', ':') },
      el('div', { class: 'up-head' }, this.box(g.changes, 'Take: ' + g.label), toggle, sum),
      rows,
    )
  }

  private fill(rows: HTMLElement, g: Group) {
    const list = this.bundles(g).map((x) => () => ('changes' in x ? this.bundle(g, x) : this.row(x, g)))
    const box = el('div', {})
    this.pages(box, 'ul', g.key, list)
    rows.replaceChildren(...(g.about ? [el('p', {}, g.about)] : []), box)
  }

  /** The first rows of a long list, and a button for the next ones. */
  private pages(box: HTMLElement, tag: 'ul' | 'ol', key: string, all: (() => HTMLElement)[]) {
    const limit = this.more.get(key) ?? most
    const left = all.length - limit
    const list = el(tag, {}, ...all.slice(0, limit).map((f) => f()))
    box.replaceChildren(list)
    if (left <= 0) return
    const next = () => {
      this.more.set(key, limit + 200)
      this.pages(box, tag, key, all)
      box.querySelector<HTMLElement>('li:nth-child(' + (limit + 1) + ') :is(input, button)')?.focus()
    }
    const label = 'Show ' + number(Math.min(left, 200)) + ' more of ' + number(left)
    box.append(button(label, next, { class: 'up-more' }))
  }

  /** The same new owner on 30 capabilities is one line. */
  private bundles(g: Group): (PlannedChange | Bundle)[] {
    if (!/^(value|list|empty)/.test(g.key)) return g.changes
    const all = new Map<string, Bundle>()
    for (const c of g.changes) {
      if (typeof c.from === 'number' && typeof c.to === 'number') return g.changes
      const key = g.key + '\n' + JSON.stringify([c.from ?? null, c.to ?? null])
      const had = all.get(key)
      if (had) had.changes.push(c)
      else all.set(key, { key, from: c.from, to: c.to, changes: [c] })
    }
    if (all.size > g.changes.length * 0.7) return g.changes
    return [...all.values()]
      .sort((a, b) => b.changes.length - a.changes.length)
      .map((b) => (b.changes.length === 1 ? b.changes[0] : b))
  }
  private bundle(g: Group, b: Bundle) {
    const rows = el('div', { class: 'up-inner', hidden: true })
    // The part of the tree that all of them have in common.
    const [first, ...others] = b.changes.map((c) => c.path)
    let common = first.length
    for (const p of others)
      while (common && p.slice(0, common).join('\n') !== first.slice(0, common).join('\n')) common--
    const toggle = el(
      'button',
      {
        type: 'button',
        class: 'up-name',
        'aria-expanded': 'false',
        onclick: () => {
          rows.hidden = !rows.hidden
          toggle.setAttribute('aria-expanded', String(!rows.hidden))
          const all = b.changes.map((c) => () => this.row(c, g, true))
          if (!rows.childNodes.length) this.pages(rows, 'ul', b.key, all)
        },
      },
      caps(b.changes.length),
      common > 0 && el('small', {}, 'in ' + first.slice(0, common).join(' / ')),
    )
    return el(
      'li',
      { class: 'up-bundle' },
      el(
        'div',
        { class: 'up-line' },
        this.box(b.changes, 'Take: ' + word(b.from ?? 'empty') + ' to ' + word(b.to ?? 'empty')),
        toggle,
        step(shown(b.from, b.to), shown(b.to, b.from)),
      ),
      rows,
    )
  }

  private row(c: PlannedChange, g: Group, short = false) {
    const real = this.rank.has(c.id) || c.kind === 'added'
    const label = g.key === 'yours' && c.label ? c.name + ', ' + c.label : c.name
    const about = (c.kind === 'attribute' ? c.says?.join('. ') : c.path.join(' / ')) || null
    const what = short ? null : this.what(c, g)
    return el(
      'li',
      { 'data-change': c.key.replaceAll('\n', ':') },
      el(
        'div',
        { class: 'up-line' },
        this.box([c], 'Take: ' + c.name),
        real
          ? el(
              'button',
              {
                type: 'button',
                class: 'up-name',
                title: 'Show it on the map',
                onclick: () => this.find(c),
              },
              label,
              about && el('small', {}, about),
            )
          : el('span', { class: 'up-name' }, label, about && el('small', {}, about)),
        what,
      ),
    )
  }

  private what(c: PlannedChange, g: Group): Node | null {
    const yours = g.key === 'yours'
    switch (c.kind) {
      case 'added':
        return yours ? el('span', { class: 'up-step' }, 'Not in your model') : null
      case 'removed':
        return yours ? el('span', { class: 'up-step' }, 'Only in your model') : null
      case 'renamed':
        return step(null, el('span', {}, c.to as string))
      case 'moved': {
        // The part of the path that stays the same says nothing.
        const a = c.from as string[],
          b = c.to as string[]
        let i = 0
        while (i < a.length - 1 && i < b.length - 1 && a[i] === b[i]) i++
        return step(null, el('span', {}, path(b.slice(i))))
      }
      case 'order':
        return el(
          'span',
          { class: 'up-step' },
          'Now: ' +
            (c.from as string[]).slice(0, 3).join(', ') +
            '. In the file: ' +
            (c.to as string[]).slice(0, 3).join(', '),
        )
      case 'item':
        return el('span', { class: 'up-step' }, (yours ? 'In the file: ' : '') + (c.says ?? []).join('. '))
      case 'set':
        return el(
          'span',
          { class: 'up-step' },
          c.from === undefined
            ? 'A new list with ' + plural(c.to as number, 'name')
            : 'Other facts about the list: ' + word(c.to),
        )
      case 'link':
        return none(c.from) && c.from !== undefined && c.to === undefined
          ? el('span', { class: 'up-step' }, 'Gone')
          : c.from === undefined
            ? el('span', { class: 'up-step' }, 'New' + (word(c.to ?? {}) && ', ' + word(c.to)))
            : c.to === undefined
              ? el('span', { class: 'up-step' }, 'Gone')
              : step(shown(c.from), shown(c.to))
      case 'attribute': {
        // 1 and 5 are the two ends of a scale.
        const ends = (v: unknown) => {
          const { domain, ...rest } = (v ?? {}) as { domain?: number[] }
          return { ...(domain && { scale: domain.join(' to ') }), ...rest }
        }
        return c.from === undefined
          ? el('span', { class: 'up-step' }, 'New: ' + word(ends(c.to)))
          : step(shown(ends(c.from)), shown(ends(c.to)))
      }
      default:
        return step(shown(c.from, c.to), shown(this.above.get(c) ?? c.to, c.from))
    }
  }

  // The page ---------------------------------------------------------------------------------------------------

  /** The answer in one sentence: what the file brings. */
  private says() {
    const { changes, scope } = this.plan
    const { origin: file } = this.session!.origin
    const origin = file === pasted ? 'the pasted rows' : file
    const counts = tally(changes.filter((c) => c.take))
    if (this.open_) counts.push(plural(this.open_, 'decision') + ' for you')
    if (!scope.matched) return 'No capability of this model is in ' + origin
    if (!counts.length) return 'Nothing new in ' + origin
    const last = counts.pop()!
    return (counts.length ? counts.join(', ') + ' and ' : '') + last + ' in ' + origin
  }

  private intro() {
    const { plan, base } = this
    const { scope } = plan
    const { own } = this
    const empty = plan.changes.filter((c) => c.hold === 'empty' && c.by !== 'you').length
    const from = dateOf(base?.model.asOf)
    const lines: string[] = []
    if (scope.kind !== 'list')
      lines.push(
        base && plan.based
          ? 'Atlas compares it with the model and with ' +
              base.name +
              (from ? ' of ' + inFull(from) : base.at ? ' of ' + day(base.at) : '') +
              '. ' +
              (own
                ? 'Since then, you have ' +
                  plural(own, 'change') +
                  ' of your own. ' +
                  (own === 1 ? 'It stays' : 'They stay') +
                  (this.conflicts.length ? ', and you decide where the file changed the same.' : '.')
                : 'You have no changes of your own since then.')
          : 'Atlas does not have the last file of this model. So it cannot tell your own changes from those of the file. Compare the values before you take them.',
      )
    if (this.old)
      lines.push(
        'The file is older than the model. It has the values of ' +
          inFull(this.old) +
          ', and the model has those of ' +
          inFull(dateOf(this.work.model.asOf)!) +
          '.',
      )
    lines.push(...scope.says.map((s) => s + '.'))
    if (scope.kind === 'list') {
      const values = new Set(plan.changes.filter((c) => c.hold !== 'empty').map((c) => c.id)).size
      const same = scope.matched - values
      if (same > 0)
        lines.push(caps(same) + ' already ' + (same === 1 ? 'has' : 'have') + ' the values of the file.')
    }
    if (scope.count > 5 && scope.matched < scope.count * 0.2 && scope.kind !== 'list')
      lines.push(
        'Only ' +
          number(scope.matched) +
          ' of the ' +
          caps(scope.count) +
          ' in this file are in the model. Perhaps it is another model.',
      )
    if (empty)
      lines.push(
        plural(empty, 'cell') +
          ' of the file ' +
          (empty === 1 ? 'is' : 'are') +
          ' empty where the model has a value. Those values stay.',
      )
    const behind = this.above.size
    if (behind)
      lines.push(
        number(behind) +
          ' of them had the same owner as the group above, and the group gets another owner now. See What stays as it is.',
      )
    const gone = plan.changes.filter((c) => c.kind === 'removed' && c.hold === 'unread').length
    if (gone) {
      const n = unread(this.session!.origin.source)
      lines.push(
        plural(n, 'row') +
          ' of the file ' +
          (n === 1 ? 'has' : 'have') +
          ' no name, and Atlas did not read ' +
          (n === 1 ? 'it' : 'them') +
          '. ' +
          (gone === 1
            ? 'One capability of the model is not in the file, and it can be in such a row. So it stays. Tick Gone to remove it.'
            : number(gone) +
              ' capabilities of the model are not in the file, and they can be in such rows. So they stay. Tick Gone to remove them.'),
      )
    }
    lines.push(...plan.notes.map((s) => s + '.'))
    return lines
  }

  /** What the reader was not sure about, and what the columns of the file are. */
  private about() {
    const { plan } = this
    const { origin, columns } = this.session!
    const list = plan.scope.kind === 'list'
    const parts: Node[] = []
    const { theirs, sets } = this.session!
    /** Where a column or a list of the file goes. The user can choose another one. */
    const goes = (
      file: string,
      heading: string,
      to: string | null,
      isNew: boolean,
      own: Iterable<{ id: string; label: string }>,
      [answers, word]: [Record<string, string | null>, string],
    ) => {
      const pick = el(
        'select',
        {
          onchange: () => {
            answers[file] = pick.value === '-' ? null : pick.value === '+' ? file : pick.value.slice(1)
            this.redo()
          },
        },
        el('option', { value: '+' }, 'a new ' + word),
        ...[...own].map((m) => el('option', { value: '=' + m.id }, m.label)),
        el('option', { value: '-' }, 'nothing, leave it out'),
      )
      pick.value = to === null ? '-' : isNew ? '+' : '=' + to
      return el('label', {}, el('b', {}, heading), ' in the file goes to ', pick)
    }
    const measures = [...this.mine.measures.values()],
      lists = [...this.mine.sets.values()]
    // In a full file, only the columns with another name in the model are interesting.
    const rows = plan.columns.flatMap((q) => {
      if (q.kind === 'set')
        return (q.new ? lists.length : q.heading !== q.label)
          ? [goes(q.file, q.heading!, q.mine, q.new, lists, [sets, 'list'])]
          : []
      return list || q.new || q.file !== q.mine
        ? [goes(q.file, q.file, q.mine, q.new, measures, [columns, 'column'])]
        : []
    })
    for (const [k, to] of Object.entries(columns))
      if (to === null) rows.push(goes(k, k, null, false, measures, [columns, 'column']))
    for (const [k, to] of Object.entries(sets))
      if (to === null) rows.push(goes(k, theirs.sets?.[k]?.label ?? k, null, false, lists, [sets, 'list']))
    if (rows.length) parts.push(el('div', { class: 'up-columns' }, ...rows))
    const { source } = origin
    const choose = (q: Question, choice: string) => void this.reread((s) => s.answer(q, choice))
    // The user already decided if the capability at the top is a domain.
    const asks = source?.asks.filter((q) => q.id !== topQuestion) ?? []
    if (source && asks.length)
      parts.push(
        el(
          'section',
          { class: 'up-reading', 'aria-label': 'New questions about the file' },
          el('h3', {}, plural(asks.length, 'new question') + ' about reading the file'),
          el('p', {}, 'The most probable answer is chosen. With another answer, Atlas compares again.'),
          ...asks.map((q) => ask(source, q, choose)),
        ),
      )
    if (source?.checks.length)
      parts.push(
        el(
          'section',
          { class: 'up-reading', 'aria-label': 'What to look at in the file' },
          ...checks(source),
        ),
      )
    const tells = source?.tells ?? []
    const notes = source?.alsoDid ?? (plan.file.issues ?? []).map((i) => i.message)
    if (notes.length + tells.length)
      parts.push(
        el(
          'details',
          { class: 'up-reading' },
          el('summary', {}, plural(notes.length + tells.length, 'note') + ' about reading the file'),
          ...tells.map((q) => ask(source!, q, choose)),
          notes.length > 0 && el('ul', {}, ...notes.map((n) => el('li', {}, n.replace(/\.?$/, '.')))),
        ),
      )
    if (source?.reading?.columns.length) parts.push(this.reading(source))
    return parts
  }

  /** What each sheet and column of the file is. A wrong one makes many changes that are not true. */
  private reading(source: Source) {
    const { sheets, columns } = source.reading!
    const select = (
      name: string,
      now: string,
      options: (HTMLOptionElement | HTMLOptGroupElement)[],
      does: (value: string) => Promise<void>,
    ) => {
      const pick = el(
        'select',
        { 'data-key': name, onchange: () => void this.reread(() => does(pick.value)) },
        ...options,
      )
      pick.value = now
      return pick
    }
    const option = ([value, label]: readonly [string, string]) => el('option', { value }, label)
    const box = el(
      'details',
      { class: 'up-reading up-sheets', open: this.opened.has('reading') },
      el('summary', {}, 'How Atlas reads the ' + (sheets.length > 1 ? 'sheets and columns' : 'columns')),
      el('p', {}, 'Is something wrong? Choose what it really is. Atlas reads the file and compares again.'),
      ...sheets.map((s) =>
        el(
          'div',
          { class: 'up-fields' },
          s.name &&
            el(
              'label',
              {},
              el('b', {}, s.name),
              ' ',
              select('sheet ' + s.name, s.use, sheetUses.map(option), (v) =>
                source.sheet(s.name, v as SheetUse),
              ),
            ),
          ...columns
            .filter((c) => c.sheet === s.name)
            .map((c) =>
              el(
                'label',
                {},
                el('span', {}, c.name || 'Column without a heading'),
                ' ',
                select(
                  'column ' + c.sheet + ' ' + c.name,
                  valueOf(source.reading!, c),
                  optionsFor(source.reading!, c).flatMap(({ group, options }) =>
                    group
                      ? [el('optgroup', { label: group }, ...options.map(option))]
                      : options.map(option),
                  ),
                  (v) => source.column(c, v),
                ),
              ),
            ),
        ),
      ),
    )
    box.addEventListener('toggle', () => this.opened[box.open ? 'add' : 'delete']('reading'))
    return box
  }

  /** Read the file again with another answer, and compare again. The ticks and the decisions of the user stay. */
  private async reread(does: (source: Source) => Promise<void>) {
    const { session } = this
    this.list.setAttribute('aria-busy', 'true')
    await painted()
    try {
      await does(session!.origin.source!)
    } catch (error) {
      toast('Atlas cannot read the file in this way. ' + why(error))
    }
    if (session !== this.session || !this.dialog.open) return
    session!.theirs = session!.origin.source!.model
    swap(
      () => this.list,
      () => {
        this.think()
        this.draw()
      },
    )
  }

  /** Names of a list that are not in the model. The user can say which capability each one is. */
  private unknown() {
    const { unknown, kind } = this.plan.scope
    if (kind !== 'list' || !unknown.length) return null
    return el(
      'section',
      { class: 'up-unknown' },
      el('h3', {}, plural(unknown.length, 'name') + ' not in the model'),
      el(
        'p',
        {},
        (unknown.length === 1 ? 'Atlas leaves it out.' : 'Atlas leaves them out.') +
          ' Type a part of a name to find the capability that it is.',
      ),
      el(
        'ul',
        {},
        ...unknown.slice(0, 100).map((u) => {
          const hits = el('div', { class: 'up-hits' })
          const input = el('input', {
            type: 'search',
            'aria-label': 'The capability for ' + u.name,
            placeholder: 'Find a capability',
            oninput: () =>
              hits.replaceChildren(
                ...this.mine.search(input.value, 5).map((h) =>
                  el(
                    'button',
                    {
                      type: 'button',
                      onclick: () => this.answer([{ mine: h.id, theirs: u.id, same: true }]),
                    },
                    h.name,
                    el('small', {}, h.path.join(' / ')),
                  ),
                ),
              ),
          })
          return el('li', {}, el('b', {}, u.name), input, hits)
        }),
      ),
    )
  }

  /** What the user decided about pairs, so that a wrong click is easy to correct. */
  private answered() {
    const { answers, theirs, units } = this.session!
    const settled = Object.entries(this.plan.units)
    if (!answers.length && !settled.length) return null
    const change = (f: () => void) =>
      button('Change', () => {
        f()
        this.redo()
      })
    const names = new Map<string, string>()
    const visit = (n: NonNullable<ModelInput['roots']>[number]) => {
      if (n.id !== undefined) names.set(String(n.id), n.name)
      n.children?.forEach(visit)
    }
    ;(theirs.roots ?? []).forEach(visit)
    const done = new Map<string, PairAnswer>()
    for (const a of answers) if (a.same || !done.has(a.theirs)) done.set(a.theirs, a)
    return el(
      'ul',
      { class: 'up-answers' },
      ...settled.map(([k, a]) =>
        el(
          'li',
          {},
          el('b', {}, this.columnOf(k)?.label ?? k),
          this.settled(k, a),
          change(() => (units[k] = null)),
        ),
      ),
      ...[...done].map(([id, a]) =>
        el(
          'li',
          {},
          el('b', {}, names.get(id) ?? id),
          a.same
            ? ' is ' + (this.mine.full.find(a.mine)?.name ?? a.mine) + '. '
            : ' is not ' + (this.mine.full.find(a.mine)?.name ?? a.mine) + '. ',
          change(() => (this.session!.answers = answers.filter((x) => x.theirs !== id))),
        ),
      ),
    )
  }

  /** What the user decided about a column in another unit. The tick of the unit can still take it back. */
  private settled(file: string, a: UnitAnswer | number) {
    if (typeof a === 'number') return null
    const unit = this.turned.find((c) => c.id === this.columnOf(file)?.mine)
    const text = settledAs(a) + (this.session!.units[file] ? '. ' : ', as for ' + this.base?.name + '. ')
    const out = el('span', {}, text)
    if (unit)
      this.follow.push(() => (out.textContent = this.taken.has(unit.key) ? text : ' stays as it is. '))
    return out
  }

  private decisions() {
    const { questions } = this.plan
    const { conflicts } = this
    const total = questions.length + conflicts.length
    const answered = this.answered()
    if (!total && !answered) return null
    const n = el('h3', {})
    const show = () => {
      const open = this.open_
      n.textContent = open
        ? open === 1
          ? 'One decision for you'
          : number(open) + ' decisions for you'
        : 'All decisions are made'
    }
    show()
    this.follow.push(show)
    const pairs = questions.filter((q) => q.kind === 'pair' && !q.others.length)
    const list = el('div', {})
    this.pages(list, 'ol', 'decisions', [
      ...questions.map((q) => () => this.question(q)),
      ...conflicts.map((c) => () => this.conflict(c)),
    ])
    return el(
      'section',
      { class: 'up-decisions', 'aria-label': 'Decisions' },
      n,
      total > 0 &&
        el(
          'p',
          {},
          'Atlas does not guess here. Without a decision, the model stays as it is. Press the number of an answer, such as ',
          el('kbd', {}, '1'),
          ', to choose it.',
        ),
      (conflicts.length > 3 || pairs.length > 3) &&
        el(
          'div',
          { class: 'up-row' },
          conflicts.length > 3 &&
            button('Keep all ' + conflicts.length + ' changes of yours', () => {
              this.tick(conflicts, false)
              this.next()
            }),
          conflicts.length > 3 &&
            button('Take all ' + conflicts.length + ' from the file', () => {
              this.tick(conflicts, true)
              this.next()
            }),
          pairs.length > 3 &&
            button('All ' + pairs.length + ' pairs are the same', () =>
              this.answer(
                pairs.map((q) => ({
                  mine: q.kind === 'scale' ? '' : q.mine.id,
                  theirs: q.kind === 'pair' ? q.theirs.id : '',
                  same: true,
                })),
              ),
            ),
        ),
      list,
      answered,
    )
  }

  /** Draw the full review. */
  private draw() {
    this.follow = []
    const groups = this.groups()
    const main = groups.filter((g) => g.part === 'take'),
      rest = groups.filter((g) => g.part === 'rest')
    const take = button('', () => void this.accept(), { class: 'solid', id: 'up-take' })
    const wait = el('p', { class: 'up-wait' })
    const count = () => {
      const n = this.taken.size
      const chose = !n && this.chose
      const later = !n && this.later
      take.textContent = this.busy
        ? 'Atlas takes them…'
        : n
          ? 'Take ' + plural(n, 'change')
          : chose
            ? 'Keep my choices'
            : later
              ? 'Take the new date'
              : 'Nothing to take'
      take.disabled = (!n && !chose && !later) || this.busy
      const open = this.open_
      wait.textContent = open
        ? open === 1
          ? '1 open decision. That part stays as it is.'
          : number(open) + ' open decisions. Those parts stay as they are.'
        : ''
    }
    count()
    this.follow.push(count)
    const lead = el('p', { class: 'up-lead' }, this.says())
    this.follow.push(() => (lead.textContent = this.says()))
    const lines = this.intro()
    const place = this.within === null ? undefined : (this.mine.full.find(this.within)?.name ?? null)
    this.list = el(
      'div',
      { class: 'up-list' },
      lead,
      ...lines.map((s) => el('p', {}, s)),
      !this.session!.origin.base && this.date.box,
      ...this.about(),
      this.decisions(),
      this.unknown(),
      el('p', { class: 'up-twice', role: 'status' }),
      el('table', { class: 'up-totals' }),
      place !== undefined &&
        el(
          'p',
          { class: 'up-within' },
          place ? 'Only the changes in ' + place + '. ' : 'Only the changes in the open part of the map. ',
          button('Show all', () => {
            this.view?.open(null)
            this.inside(null)
          }),
        ),
      ...main.map((g) => this.group(g)),
      !main.length && place !== undefined && el('p', {}, 'The file changes nothing here.'),
      rest.length > 0 && el('h3', {}, 'What stays as it is'),
      ...rest.map((g) => this.group(g)),
    )
    if (this.dialog.classList.contains('small') || !this.view) {
      const stage = el('div', { class: 'up-stage cv-host' })
      const map = el(
        'section',
        { class: 'up-map', 'aria-label': 'Where it changes' },
        el('p', { class: 'up-place' }, 'Where it changes. Double-click a part to see only its changes.'),
        stage,
        el('ul', { class: 'up-key' }),
      )
      const swap = button(
        'Map',
        () => swap.setAttribute('aria-pressed', String(this.dialog.classList.toggle('mapped'))),
        { class: 'up-swap', 'aria-pressed': 'false' },
      )
      this.dialog.classList.remove('mapped')
      this.open(
        false,
        el(
          'header',
          { class: 'up-bar' },
          el('h2', { id: 'update-title' }, 'Update ' + this.work.name),
          swap,
          el('div', { class: 'up-do' }, wait, take),
          button('Close', () => (this.leave(), this.dialog.close()), { class: 'up-close' }),
        ),
        el('div', { class: 'up-body' }, this.list, map),
      )
      this.result(stage)
    } else {
      this.dialog.querySelector('.up-do')!.replaceChildren(wait, take)
      this.dialog.querySelector('.up-list')!.replaceWith(this.list)
      this.result()
    }
  }

  /** The signs of the map, with the number of changes that come in at all levels. */
  private signs() {
    const inside = this.within === null ? null : this.under(this.within)
    const list = this.plan.changes.filter((c) => this.taken.has(c.key) && (inside?.has(c.id) ?? true))
    const n = (...kinds: string[]) => number(list.filter((c) => kinds.includes(c.kind)).length)
    // The map compares the columns that both have. A new column is new for each capability.
    const fresh = new Set(this.plan.columns.filter((q) => q.new).map((q) => q.mine))
    const values = list.filter((c) => (c.kind === 'value' || c.kind === 'list') && !fresh.has(c.column!))
    const columns = new Set(list.filter((c) => fresh.has(c.column!)).map((c) => c.column))
    this.dialog
      .querySelector('.up-key')
      ?.replaceChildren(
        ...[
          ['added', n('added') + ' new'],
          ['removed', n('removed') + ' gone'],
          ['renamed', n('renamed') + ' renamed'],
          ['moved', n('moved') + ' moved'],
          ['value', plural(values.length, 'changed value')],
          ['inside', 'Changes inside'],
          ...(columns.size ? [['column', plural(columns.size, 'new column')]] : []),
        ].map(([kind, text]) => el('li', { 'data-sign': kind }, text)),
      )
  }

  /** The user opened a part of the map. The list shows only the changes in it. */
  private inside(id: string | null) {
    if (this.finding || this.within === id) return
    this.within = id
    this.draw()
    this.list.querySelector('.up-within')?.scrollIntoView({ block: 'start' })
  }

  /** Show a capability on the map. One that goes, or that stays out, is not there. */
  private find(c: PlannedChange) {
    if (!this.view) return
    const atlas = this.view.atlas.full
    const up = (id: string | undefined) => {
      for (let n = id === undefined ? undefined : this.mine.full.find(id); n; n = n.parent ?? undefined)
        if (atlas.find(n.id)) return n.id
      return undefined
    }
    const id = atlas.find(c.id) ? c.id : up(c.id)
    // The list stays as it is, because the user is in it.
    this.finding = true
    if (id) this.view.reveal(id)
    this.finding = false
    this.dialog.classList.add('mapped')
    this.dialog.querySelector('.up-swap')?.setAttribute('aria-pressed', 'true')
  }

  /** The attributes that get another unit. A unit for numbers that had none, and that stay the same, is not one. */
  private get turned() {
    return this.plan.changes.filter(
      (c) =>
        c.kind === 'attribute' &&
        c.key.endsWith('\nunit') &&
        this.taken.has(c.key) &&
        (c.says || unitIn(c.from)),
    )
  }
  /** The model of now, to compare with. In a new unit, 3 of 5 is 6 of 10, and that is not a change. */
  private earlier() {
    const keys = this.turned.filter((c) => !c.needs.length).map((c) => c.key)
    return keys.length ? applyPlan(this.work.model, this.plan, keys) : this.work.model
  }

  /** Make the model that the choice gives, and show it on the map with its totals. */
  private result(stage?: HTMLElement) {
    const next = applyPlan(this.work.model, this.plan, this.taken)
    const model: ModelInput = { ...next, baseline: bare(this.earlier()) }
    this.signs()
    const atlas = createAtlas(model, this.work.atlas.options.root ? { root: true } : {})
    this.sums(atlas, next)
    const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
    if (stage)
      this.view = mount(stage, {
        model: atlas,
        view: 'redline',
        theme,
        fonts: 'atlas',
        legend: false,
        fit: 'box',
        minWidth: 620,
        zoom: 'wheel',
        path: true,
        onFocus: (id) => this.inside(id),
        onDraw: (scene) => {
          if (!scene) return
          stage.parentElement!.style.setProperty('--up-ground', scene.ground)
          stage.parentElement!.style.setProperty('--up-ink', scene.ink)
        },
      })
    else {
      // The open part can be one that the update removes.
      const gone = this.within !== null && !atlas.full.find(this.within)
      this.view?.update({ model: atlas, motion: 0, ...(gone && { focus: null }) })
    }
  }

  private totals(atlas: Atlas): Total[] {
    const all: Total[] = [
      { key: 'count', label: 'Capabilities', unit: '', sum: true, after: atlas.full.total },
    ]
    for (const m of atlas.full.measures.values()) {
      if (m.type !== 'number') continue
      const v = atlas.full.leaves.map((l) => atlas.full.number(m, l)).filter((x) => x !== undefined)
      const sum = v.reduce((a, b) => a + b, 0)
      all.push({
        key: m.id,
        label: m.label,
        unit: m.unit,
        sum: m.aggregate === 'sum',
        after: v.length ? (m.aggregate === 'sum' ? sum : sum / v.length) : undefined,
      })
    }
    return all
  }
  private before?: { atlas: Atlas; totals: Map<string, Total> }
  private now: Total[] = []

  private sums(atlas: Atlas, next: ModelInput) {
    if (this.before?.atlas !== this.mine)
      this.before = { atlas: this.mine, totals: new Map(this.totals(this.mine).map((t) => [t.key, t])) }
    const turned = new Map(this.turned.map((c) => [c.id, [c.from, c.to].map(unitIn)]))
    this.now = this.totals(atlas).map((t) => {
      const [was, unit] = turned.get(t.key) ?? []
      const before = this.before!.totals.get(t.key)?.after
      return { ...t, before, ...(was !== unit && { was: was || 'no unit', unit: unit || t.unit }) }
    })
    // One capability above all others is the name of the model, and not one of its capabilities. When that
    // changes, only a count of all of them agrees with the list.
    const [a, b] = [this.work.model, next].map((m) => m.roots ?? [])
    if ((a.length === 1) !== (b.length === 1))
      Object.assign(this.now[0], { before: sizeOf(a), after: sizeOf(b) })
    const line = (t: Total) => {
      const { before, after, was } = t
      if (after === undefined && before === undefined) return null
      // The difference between euros and crowns is not a number.
      if (was) return { before, after, change: '', about: isScale(was) ? 'another scale' : 'another unit' }
      // The difference of the numbers that the user sees.
      const round = (v = 0) => Math.round(v * 100) / 100
      const d = round(after) - round(before)
      const change = Math.abs(d) < 0.005 ? '' : (d > 0 ? '+' : '−') + number(Math.abs(d))
      const same = Math.abs((after ?? 0) - (before ?? 0)) < 1e-9
      const about = change || (same ? 'the same' : 'almost the same')
      return { before, after, change, about }
    }
    for (const box of this.dialog.querySelectorAll<HTMLElement>('[data-sum]')) {
      const t = this.now.find((x) => x.key === box.dataset.sum)
      const l = t && line(t)
      box.textContent = !l
        ? ''
        : t.was
          ? l.about
          : (t.sum ? '' : 'mean ') +
            (l.before === undefined ? '' : number(l.before) + (l.change ? ' to ' : '')) +
            (l.change || l.before === undefined ? number(l.after ?? 0) : '')
    }
    // The totals that the user must know. A mean of a column without a change is not one of them.
    const values = new Set(this.plan.changes.filter((c) => c.kind === 'value').map((c) => c.column))
    const show = this.now
      .filter((t) => t.key === 'count' || t.sum || t.was || values.has(t.key))
      .slice(0, 7)
    const twice = this.dialog.querySelector('.up-twice')
    if (twice) twice.textContent = this.twice(atlas)
    const table = this.dialog.querySelector('.up-totals')
    table?.replaceChildren(
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          el('th', { scope: 'col' }, 'Total'),
          ...['Now', 'After', ''].map((h) => el('th', { scope: 'col' }, h)),
        ),
      ),
      el(
        'tbody',
        {},
        ...show.flatMap((t) => {
          const l = line(t)
          return l
            ? [
                el(
                  'tr',
                  { 'data-total': t.key },
                  el(
                    'th',
                    { scope: 'row' },
                    t.sum ? t.label : t.label + ', mean',
                    !t.was && t.unit && el('small', {}, t.unit),
                  ),
                  el(
                    'td',
                    {},
                    l.before === undefined ? '' : number(l.before),
                    t.was && el('small', {}, per(t.was)),
                  ),
                  el(
                    'td',
                    {},
                    l.after === undefined ? '' : number(l.after),
                    t.was && el('small', {}, per(t.unit)),
                  ),
                  el('td', { class: !l.change && 'same' }, l.about),
                ),
              ]
            : []
        }),
      ),
    )
  }

  /**
   * An old capability that stays beside a new one can be the same one with another name. Then its amounts count two
   * times, and the user must know it before the update comes in.
   */
  private twice(atlas: Atlas) {
    const { changes } = this.plan
    const placeOf = (c: PlannedChange) => (c.edits[0]?.do === 'add' ? (c.edits[0].parent ?? '') : undefined)
    const fresh = changes.filter((c) => c.kind === 'added' && this.taken.has(c.key))
    const stay = new Set(
      changes
        .filter((c) => c.kind === 'removed' && c.by !== 'you' && !this.taken.has(c.key))
        .map((c) => c.id),
    )
    const { full } = atlas
    const leaves = (ids: Iterable<string>) => {
      const out = new Set<CapabilityNode>()
      for (const id of ids) for (const l of full.find(id)?.leaves ?? []) out.add(l)
      return out
    }
    const tops = [...stay].filter((id) => !stay.has(this.mine.full.find(id)?.parent?.id ?? ''))
    const places = new Set(tops.map((id) => this.mine.full.find(id)?.parent?.id ?? ''))
    const beside = fresh.filter((c) => places.has(placeOf(c)!))
    const near = new Set(beside.map(placeOf))
    const old = tops.filter((id) => near.has(this.mine.full.find(id)?.parent?.id ?? ''))
    if (!old.length) return ''
    const kept = leaves(old),
      come = leaves(beside.map((c) => c.id))
    for (const l of kept) if (!stay.has(l.id)) kept.delete(l)
    const sum = (m: Measure, list: Iterable<CapabilityNode>) =>
      [...list].reduce((a, l) => a + Math.abs(full.number(m, l) ?? 0), 0)
    const amounts = [...full.measures.values()]
      .filter((m) => m.type === 'number' && m.aggregate === 'sum')
      .sort((a, b) => Number(b.role === 'cost') - Number(a.role === 'cost'))
      .flatMap((m) => {
        const most = Math.min(sum(m, kept), sum(m, come))
        return most > 0 ? [number(most) + (m.unit ? ' ' + m.unit : '') + ' of ' + m.label] : []
      })
      .slice(0, 2)
    if (!amounts.length) return ''
    const [a, b] = [old, beside].map((list) => list.length)
    return (
      (a === 1 ? this.mine.full.find(old[0])!.name + ' is' : number(a) + ' capabilities are') +
      ' not in the file and ' +
      (a === 1 ? 'stays' : 'stay') +
      ', and ' +
      (b === 1 ? beside[0].name + ' comes' : number(b) + ' new ones come') +
      ' in beside ' +
      (a === 1 ? 'it' : 'them') +
      '. If they are the same, up to ' +
      amounts.join(' and ') +
      (amounts.length === 1 ? ' counts' : ' count') +
      ' two times.'
    )
  }

  // Take it -------------------------------------------------------------------------------------------------------

  private async accept() {
    if (this.busy) return
    const { work, plan } = this
    const session = this.session!
    const { origin } = session
    const mine = work.model
    const taken = this.taken
    const now = Date.now()
    this.busy = true
    this.sync()
    clearTimeout(this.timer)
    await painted()
    try {
      const { baseline: _, ...before } = this.earlier()
      const { asOf, guessed } = session
      const as = (model: ModelInput) => (origin.base ? model : dated(model, asOf, guessed))
      const next = as(applyPlan(mine, plan, taken))
      const list = !this.isBase
      const short = new Date(now).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
      if (taken.size) await work.keep('Before the update of ' + short, 'update', mine)
      let mark = mine.lastFile as LastFile | undefined
      let kept = false
      if (!list) {
        // The file itself, without the changes of the user, is the base for the next update.
        const old = this.base?.model ?? mine
        const file = bare(as(nextBase(old, plan, 'all')))
        const asked = bare(as(nextBase(old, plan, session.touched)))
        const open = planEdits(file, planUpdate(file, asked, { exact: true, whole: true }), 'all')
        const own = JSON.stringify(file) !== JSON.stringify(bare(next))
        const v = await work.keep(
          own ? origin.origin + ', as it came' : origin.origin,
          'import',
          file,
          own
            ? 'The file without your own changes' +
                (plan.scope.kind === 'part'
                  ? ', and the other parts of the model as they were before'
                  : '') +
                '. The next update compares with it.'
            : undefined,
        )
        kept = !own
        // An answer about a column that this file does not have counts for a later one.
        const columns = { ...this.base?.columns, ...session.columns }
        const sets = { ...this.base?.sets, ...session.sets }
        const units = { ...this.base?.units, ...plan.units }
        for (const [k, a] of Object.entries(units))
          // When the model took the unit of the file, the two agree, and the next file has nothing to ask.
          if ((typeof a === 'object' && a.do === 'take') || (session.units[k] === null && !plan.units[k]))
            delete units[k]
        mark = {
          version: v.id,
          name: origin.origin,
          at: now,
          ...(open.length && { open }),
          ...(Object.keys(plan.codes).length && { codes: { ...this.base?.codes, ...plan.codes } }),
          ...(Object.keys(columns).length && { columns }),
          ...(Object.keys(sets).length && { sets }),
          ...(Object.keys(units).length && { units }),
        }
      }
      const text = this.summary(taken, now)
      // Without a change, the comparison with the state before the last update is still the useful one.
      const state = taken.size ? { ...next, baseline: before } : list ? mine : as(mine)
      work.set(
        { ...state, ...(mark && { lastFile: mark }) },
        (taken.size ? 'Update from ' : 'Choices for ') + origin.origin,
        'update',
      )
      if (!list)
        work.note({
          origin: { file: origin.origin, kind: 'update', at: now },
          ...(origin.source?.about.plan && { plan: origin.source.about.plan }),
        })
      if (!kept && taken.size) await work.keep(origin.origin, 'update', work.model, text.split('\n')[2])
      const { done } = session
      const { chose } = this
      this.session = null
      this.done(text, taken.size, chose ? undefined : asOf)
      done(true)
    } catch (error) {
      toast('Atlas could not keep the update: ' + why(error))
      this.dialog.close()
    } finally {
      this.busy = false
    }
  }

  /** The update as plain text, for a mail. All numbers are those of the changes that came in. */
  private summary(taken: ReadonlySet<string>, at: number) {
    const { plan, now } = this
    const session = this.session!
    const { origin } = session
    const list = plan.changes.filter((c) => taken.has(c.key))
    const of = (kind: PlannedChange['kind']) => list.filter((c) => c.kind === kind)
    const parts: string[] = []
    const add = (n: number, text: string) => n && parts.push(number(n) + ' ' + text)
    add(of('added').length, 'new')
    add(of('removed').length, 'gone')
    add(of('renamed').length, 'renamed')
    add(of('moved').length, 'moved')
    // A column with a new heading has this one in the whole text.
    const headings = new Map(
      list.flatMap((c) => {
        const label = c.kind === 'attribute' && (c.to as { label?: string } | undefined)?.label
        return label ? [[c.column, label] as const] : []
      }),
    )
    const columns = new Map<string, number>()
    for (const c of list)
      if ((c.kind === 'value' || c.kind === 'list') && c.label) {
        const label = headings.get(c.column) ?? c.label
        columns.set(label, (columns.get(label) ?? 0) + 1)
      }
    const things = new Map<string, number>()
    for (const c of list)
      if ((c.kind === 'item' || c.kind === 'set') && c.label)
        things.set(c.label, (things.get(c.label) ?? 0) + 1)
    // The date of the model is not that of a list, except when the user says so.
    const dated =
      session.asOf && (plan.scope.kind === 'all' || session.asOf !== dateOf(this.work.model.asOf))
    const lines = [
      this.work.name + ', update of ' + day(at),
      'From: ' + origin.origin + (dated ? ', values of ' + inFull(session.asOf!) : ''),
      (parts.length ? parts.join(', ') + '. ' : '') +
        [...columns].map(([label, n]) => label + ': ' + number(n) + ' changed').join('. ') +
        (columns.size ? '.' : ''),
    ]
    for (const [label, n] of things) lines.push(label + ': ' + plural(n, 'change') + '.')
    if (of('link').length) lines.push('Links: ' + plural(of('link').length, 'change') + '.')
    lines.push('')
    for (const t of now) {
      if (t.before === undefined || t.after === undefined) continue
      if (t.key !== 'count' && !t.was && Math.abs(t.after - t.before) < 0.005) continue
      lines.push(
        t.label +
          (t.sum ? '' : ', mean') +
          ': ' +
          number(t.before) +
          (t.was
            ? ' ' + per(t.was) + ', now ' + number(t.after)
            : Math.abs(t.after - t.before) < 0.005
              ? ', the same'
              : ' to ' + number(t.after)) +
          (t.unit ? ' ' + per(t.unit) : ''),
      )
    }
    const some = (title: string, kind: PlannedChange['kind'], text: (c: PlannedChange) => string) => {
      const all = of(kind)
      if (!all.length) return
      lines.push('', title + ' (' + number(all.length) + ')')
      for (const c of all.slice(0, 40)) lines.push('- ' + text(c))
      if (all.length > 40) lines.push('- and ' + number(all.length - 40) + ' more')
    }
    some('New', 'added', (c) => c.name + (c.path.length ? ', in ' + c.path.join(' / ') : ''))
    some('Gone', 'removed', (c) => c.name + (c.path.length ? ', from ' + c.path.join(' / ') : ''))
    some('Renamed', 'renamed', (c) => c.from + ' is now ' + c.to)
    some('Moved', 'moved', (c) => c.name + ', from ' + path(c.from) + ' to ' + path(c.to))
    const people = new Map<string, number>()
    for (const c of of('list')) {
      const k =
        c.label +
        ': ' +
        (none(c.from) ? 'empty' : word(c.from)) +
        ' to ' +
        (none(c.to) ? 'empty' : word(c.to))
      people.set(k, (people.get(k) ?? 0) + 1)
    }
    if (people.size) {
      const all = [...people].sort((a, b) => b[1] - a[1])
      lines.push('', 'Changed names')
      for (const [k, n] of all.slice(0, 20)) lines.push('- ' + k + ', ' + caps(n))
      if (all.length > 20) lines.push('- and ' + number(all.length - 20) + ' more')
    }
    return lines.join('\n').replace(/\n{3,}/g, '\n\n')
  }

  /** `only`: the file had nothing new, and the model has a new date. */
  private done(text: string, n: number, only?: string) {
    if (!n)
      return this.small(
        only === undefined ? 'Atlas kept your choices' : 'The model has the new date',
        el(
          'p',
          {},
          only === undefined
            ? 'The model is as it was. The next update does not ask the same again.'
            : (only ? 'The values are those of ' + inFull(only) : 'The values have no date now') +
                '. All else is as it was.',
        ),
        el(
          'div',
          { class: 'up-row' },
          button('Close', () => this.dialog.close(), { class: 'solid' }),
        ),
      )
    this.small(
      plural(n, 'change') + (n === 1 ? ' is' : ' are') + ' in the model',
      el(
        'p',
        {},
        'Atlas kept the model as it was before, in the versions. Undo also brings it back. This is a text for your colleagues:',
      ),
      el('pre', { tabindex: 0, 'aria-label': 'Summary of the update' }, text),
      el(
        'div',
        { class: 'up-row' },
        button('Copy the text', () => void copy(text, 'The summary is on the clipboard'), {
          class: 'solid',
        }),
        button('Show the changes on the map', () => {
          this.dialog.close()
          this.go.show()
        }),
        button('Close', () => this.dialog.close()),
      ),
    )
  }
}

/** The rows with a capability that CapViz did not read, because they have no name. */
const unread = (source?: Source) =>
  (source?.reading?.questions ?? [])
    .filter((q) => /(^|\.)rows:nameless$/.test(q.id))
    .filter((q) => source!.reading!.sheets.find((s) => s.name === q.sheet)?.use !== 'items')
    .reduce((n, q) => n + q.count, 0)
const sizeOf = (nodes: NonNullable<ModelInput['roots']>): number =>
  nodes.reduce((n, x) => n + 1 + sizeOf(x.children ?? []), 0)
const isScale = (unit: string) => /^-?[\d.]+ to [\d.]+$/.test(unit)
const named = (unit: string) => (isScale(unit) ? 'the scale ' + unit : unit === '%' ? 'percent' : unit)
/** After a number: `2.9 of 5`, and `4 EUR m`. */
const per = (unit: string) => (isScale(unit) ? 'of ' + unit.split(' ')[2] : unit)
/** With `after`, the unit that stands before it in the same sentence. */
const inUnit = (unit: string, after?: string) =>
  after !== undefined && isScale(after) === isScale(unit)
    ? isScale(unit)
      ? unit
      : 'in ' + named(unit)
    : (isScale(unit) ? 'has ' : 'is in ') + named(unit)
/** The unit or the scale in the facts of a column. */
const unitIn = (facts: unknown) => {
  const { unit, domain } = (facts ?? {}) as { unit?: string; domain?: number[] }
  return unit || domain?.join(' to ')
}
/** What the user decided about a column in another unit. */
function settledAs({ do: does, by = 1, plus, mine, theirs, quiet }: UnitAnswer) {
  if (does === 'leave') return ' stays out' + (theirs ? '. In the file, it ' + inUnit(theirs) : '')
  if (does === 'take')
    return theirs ? ' ' + inUnit(theirs) + ' now, in the full model' : ' comes in as it is in the file'
  const between = mine && theirs && !(quiet && !isScale(mine))
  if (by === 1 && !plus)
    return ' comes in with the numbers of the file' + (mine ? ', and it ' + inUnit(mine) : '')
  return (
    (plus ? ' is converted' : by > 1 ? ' is divided by ' + word(by) : ' is multiplied by ' + word(1 / by)) +
    (between ? ', from ' + named(theirs) + ' to ' + named(mine) : '')
  )
}
/** The model without what Atlas keeps in it. */
const bare = ({ baseline: _, lastFile: __, ...model }: ModelInput): ModelInput => model
const undated = ({ asOf: _, asOfKind: __, ...model }: ModelInput): ModelInput => model
const dated = (model: ModelInput, asOf?: string, guessed = false): ModelInput => ({
  ...undated(model),
  ...(asOf && { asOf, ...(guessed && { asOfKind: 'import' as const }) }),
})
const says = (text: string, c: PlannedChange) => [text, ...(c.says ?? [])].join('. ')
const step = (from: Node | null, to: Node) =>
  el('span', { class: 'up-step' }, from, el('i', { class: 'up-to', role: 'img', 'aria-label': 'to' }), to)
