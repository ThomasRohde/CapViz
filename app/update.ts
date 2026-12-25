import {
  applyPlan,
  createAtlas,
  mount,
  nextBase,
  openFile,
  planUpdate,
  sameNames,
  withNeeds,
} from '@trohde/capviz'
import type {
  Atlas,
  ModelInput,
  Mounted,
  OpenOptions,
  Opened,
  PairAnswer,
  PlannedChange,
  PlanQuestion,
  Reading,
  ReadingPlan,
  UpdatePlan,
} from '@trohde/capviz'
import { copy, el, get, plural, toast } from './dom.js'
import { samples } from './samples.js'
import type { Work } from './work.js'

/** Where a newer state of the model comes from. */
export interface Origin {
  /** The name of the file, or `Pasted rows`. */
  origin: string
  /** What the reader said about the file. */
  notes?: string[]
  reading?: Reading
  plan?: ReadingPlan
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
  /** The ids of the file that are not the same as those of the model. */
  codes?: Record<string, string>
}
interface Base {
  model: ModelInput
  name: string
  at?: number
  codes?: Record<string, string>
}

/** What a file gives. The questions of the reader come with it, when the reader has some. */
async function read(data: File | string, plan?: ReadingPlan): Promise<Origin & { model: ModelInput }> {
  const notes: string[] = []
  const options = { plan, note: (m: string) => void notes.push(m) } as OpenOptions
  const opened: Opened & { reading?: Reading } = await openFile(data, options)
  return {
    model: opened.model,
    origin: typeof data === 'string' ? pasted : data.name,
    notes,
    reading: opened.reading,
    plan,
  }
}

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
      .map(([k, x]) => k + ' ' + word(x))
      .join(', ')
  return String(v)
}
const none = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)
const shown = (v: unknown, other?: unknown) =>
  none(v) ? el('i', { class: 'none' }, 'empty') : el('span', {}, word(v, other))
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
  sum: boolean
  before?: number
  after?: number
}
/** A review that the user closed. It can go on later. */
interface Session {
  model: string
  theirs: ModelInput
  origin: Origin
  answers: PairAnswer[]
  touched: Map<string, boolean>
  columns: Record<string, string | null>
  /** For a column of the file in another unit, the number that Atlas divides it by. */
  units: Record<string, number>
}

const most = 60
const pasted = 'Pasted rows'

/** Brings a newer file into the model: what changed, what needs a decision, and what comes in. */
export class Update {
  private readonly dialog = get<HTMLDialogElement>('update')
  private session: Session | null = null
  private base: Base | null = null
  private plan!: UpdatePlan
  private mine!: Atlas
  /** The keys of the changes that come in. */
  private taken = new Set<string>()
  private opened = new Set<string>()
  private more = new Map<string, number>()
  /** Only the changes in this capability. The map tells it. */
  private within: string | null = null
  private view: Mounted | null = null
  private timer = 0
  private busy = false
  /** The map goes to a capability of the list, and it does not filter the list. */
  private finding = false
  /** The controls that follow a tick, without a new drawing of the list. */
  private follow: (() => void)[] = []
  private list!: HTMLElement
  private rank = new Map<string, number>()

  constructor(
    private readonly work: Work,
    private readonly go: {
      /** Open the dialog for a new model. */
      own: () => void
      /** Show the changes in the view Redline. */
      show: () => void
    },
  ) {
    this.dialog.tabIndex = -1
    this.dialog.addEventListener('close', () => this.clear())
    this.dialog.addEventListener('keydown', (e) => this.key(e))
    // The user has a model, so a dropped file is probably the next version of it.
    for (const type of ['dragover', 'drop'] as const)
      addEventListener(
        type,
        (e) => {
          if (!work.card || get<HTMLDialogElement>('own').open || this.busy) return
          if (type === 'dragover' && !e.dataTransfer?.types.includes('Files')) return
          const file = e.dataTransfer?.files[0]
          if (type === 'drop' && !file) return
          e.preventDefault()
          e.stopImmediatePropagation()
          if (file) void this.choose(file)
        },
        { capture: true },
      )
  }

  private clear() {
    clearTimeout(this.timer)
    this.view?.destroy()
    this.view = null
    this.follow = []
    this.dialog.replaceChildren()
  }
  private open(small: boolean, ...children: (Node | false | null)[]) {
    this.view?.destroy()
    this.view = null
    this.dialog.classList.toggle('small', small)
    this.dialog.replaceChildren(...children.filter((c) => c instanceof Node))
    if (!this.dialog.open) this.dialog.showModal()
    this.dialog.scrollTop = 0
    // The element with the focus is gone, and the keys must stay in the dialog.
    this.dialog.focus()
  }
  private closer() {
    return el(
      'button',
      { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => this.dialog.close() },
      '×',
    )
  }

  // What to do with new data ------------------------------------------------------------------------------

  /** Ask what new data is: a newer file, values for this model, or another model. */
  async choose(file?: File) {
    if (file) return this.look(file)
    const { name } = this.work
    const last = this.session?.model === this.work.id ? this.session : null
    const pick = el('input', {
      type: 'file',
      accept: '.xlsx,.xlsm,.xml,.archimate,.json,.csv,.tsv,.txt',
      hidden: true,
      onchange: () => {
        const f = pick.files?.[0]
        pick.value = ''
        if (f) void this.look(f)
      },
    })
    const way = (id: string, title: string, about: string, f: () => void) =>
      el(
        'button',
        { type: 'button', class: 'up-way', 'data-way': id, onclick: f },
        el('strong', {}, title),
        el('span', {}, about),
      )
    this.open(
      true,
      el(
        'div',
        { class: 'up-choose' },
        el('h2', { id: 'update-title' }, 'Update ' + name),
        last &&
          way(
            'go-on',
            'Go on with ' + last.origin.origin,
            'You closed this review before the end. Your decisions are still here.',
            () => void this.start(last),
          ),
        way(
          'file',
          'Open a newer file of this model',
          'Atlas shows what changed since the last file. You choose what comes in, and your own changes stay.',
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
      ),
      this.closer(),
    )
    this.dialog.querySelector<HTMLElement>('.up-way')?.focus()
  }

  private paste(text = '') {
    const fault = el('p', { class: 'fault', role: 'alert' })
    const area = el('textarea', {
      id: 'up-rows',
      spellcheck: 'false',
      rows: 12,
      placeholder: 'Capability\tMaturity\nCard settlement\t3\nFraud detection\t4\n…',
    })
    area.value = text
    const go = async () => {
      if (!area.value.trim()) {
        fault.textContent = 'There are no rows yet. Copy them in Excel, and paste them here.'
        area.focus()
        return
      }
      try {
        const { model, ...origin } = await read(area.value, undefined)
        await this.review(model, origin)
      } catch (error) {
        fault.textContent = why(error)
      }
    }
    this.open(
      true,
      el(
        'div',
        { class: 'up-choose' },
        el('h2', { id: 'update-title' }, 'Paste values'),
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
          el(
            'button',
            { type: 'button', class: 'solid', onclick: () => void go() },
            'Compare with the model',
          ),
          el('button', { type: 'button', onclick: () => void this.choose() }, 'Back'),
        ),
      ),
      this.closer(),
    )
    area.focus()
  }

  /** A file is here. Its names tell what it probably is. */
  private async look(file: File) {
    const { work } = this
    this.open(
      true,
      el('div', { class: 'up-choose' }, el('h2', { id: 'update-title' }, 'Reading ' + file.name)),
      this.closer(),
    )
    let found: Awaited<ReturnType<typeof read>>
    try {
      found = await read(file, work.card?.plan)
      createAtlas(found.model)
    } catch (error) {
      if (!this.dialog.open) return
      this.open(
        true,
        el(
          'div',
          { class: 'up-choose' },
          el('h2', { id: 'update-title' }, 'Atlas cannot read ' + file.name),
          el('p', { class: 'fault', role: 'alert' }, why(error)),
          el('p', {}, work.name + ' is as it was.'),
          el(
            'div',
            { class: 'up-row' },
            el('button', { type: 'button', onclick: () => void this.choose() }, 'Choose another file'),
          ),
        ),
        this.closer(),
      )
      return
    }
    // The user closed the dialog while the file was open.
    if (!this.dialog.open) return
    const { model, ...origin } = found
    const { same, of } = sameNames(work.model, model)
    const near = same >= of * 0.3
    const flat = !(model.roots ?? []).some((r) => r.children?.length)
    const way = (first: boolean, id: string, title: string, about: string, f: () => void) =>
      el(
        'button',
        { type: 'button', class: 'up-way' + (first ? ' first' : ''), 'data-way': id, onclick: f },
        el('strong', {}, title),
        el('span', {}, about),
      )
    const update = way(
      near,
      'file',
      flat && near ? 'Take its values into ' + work.name : 'Update ' + work.name + ' with this file',
      'You see each change before anything happens.',
      () => void this.review(model, origin),
    )
    const other = way(
      !near,
      'new',
      'Open it as a new model',
      work.name + ' stays in the list of your models.',
      () => {
        this.dialog.close()
        this.go.own()
        // The dialog for a new model takes a file that the user drops, and it has one now.
        const dataTransfer = new DataTransfer()
        dataTransfer.items.add(file)
        dispatchEvent(new DragEvent('drop', { dataTransfer, cancelable: true }))
      },
    )
    const counted =
      number(same) + ' of ' + number(of) + (of === 1 ? ' name is' : ' names are') + ' the same.'
    this.open(
      true,
      el(
        'div',
        { class: 'up-choose' },
        el('h2', { id: 'update-title' }, file.name),
        el(
          'p',
          {},
          (near
            ? flat && work.atlas.full.levels.length > 1
              ? 'This looks like a list of capabilities of ' + work.name + ': '
              : 'This looks like a newer version of ' + work.name + ': '
            : 'This looks like another model, and not like ' + work.name + ': ') + counted,
        ),
        ...(near ? [update, other] : [other, update]),
      ),
      this.closer(),
    )
    this.dialog.querySelector<HTMLElement>('.up-way')?.focus()
  }

  // The review ----------------------------------------------------------------------------------------------

  /** Show what another state of this model would change, and let the user choose. */
  review(theirs: ModelInput, origin: Origin) {
    return this.start({
      model: this.work.id,
      theirs,
      origin,
      answers: [],
      touched: new Map(),
      columns: {},
      units: {},
    })
  }

  private async start(session: Session) {
    this.session = session
    this.base = await this.lastFile()
    this.mine = createAtlas(this.work.model, this.work.atlas.options)
    this.rank = new Map(this.mine.full.nodes.map((n, i) => [n.id, i]))
    this.opened.clear()
    this.more.clear()
    this.within = null
    this.think()
    this.draw()
  }

  /** The last file of the model, as it was at its import. */
  private async lastFile(): Promise<Base | null> {
    const { work } = this
    try {
      const mark = work.model.lastFile as LastFile | undefined
      if (mark?.version) {
        const model = await work.body(mark.version)
        return model ? { model, name: mark.name, at: mark.at, codes: mark.codes } : null
      }
      // Before the first update, the last file is the one that made the model.
      const first = (await work.versions()).filter((v) => v.why === 'import').at(-1)
      const model = first && (await work.body(first.id))
      if (model) return { model, name: work.card?.origin?.file ?? 'the first file', at: first.at }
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
    const { theirs, answers, touched, columns, units } = this.session!
    this.plan = planUpdate(this.work.model, inUnits(theirs, units), {
      ...(this.base && { base: this.base.model, codes: this.base.codes }),
      pairs: answers,
      columns,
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
    const open = this.dialog.querySelector<HTMLElement>('.up-ask:not(.done) button')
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
          list ? 'It gets the values' : 'It has a new name',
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
    const byKey = new Map(this.plan.changes.map((c) => [c.key, c]))
    const changes = q.changes.map((k) => byKey.get(k)!)
    const on = () => this.decided(q) && this.taken.has(q.changes[0])
    const off = () => this.decided(q) && !this.taken.has(q.changes[0])
    const choose = (take: boolean) => () => {
      this.tick(changes, take)
      this.next()
    }
    if (q.kind === 'gone')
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
    const large = q.factor > 1
    const file = this.plan.columns.find((c) => c.kind === 'attribute' && c.mine === q.column)!.file
    // 1,000 and 1,000,000 are units. 137 is not.
    const unit = 10 ** Math.round(Math.log10(q.factor))
    const isUnit = Math.abs(q.factor / unit - 1) < 0.05
    const n = q.changes.length
    const times = number(large ? q.factor : 1 / q.factor, 0)
    const one = changes.find((c) => !none(c.from)) ?? changes[0]
    return this.asking(
      q,
      el(
        'p',
        {},
        el('b', {}, q.label),
        ' is about ' + times + ' times ' + (large ? 'larger' : 'smaller') + ' in the file.',
      ),
      'Perhaps the file has another unit. Example: ' +
        one.name +
        ', ' +
        word(one.from) +
        ' and ' +
        word(one.to),
      ...(isUnit
        ? [
            this.pick(
              1,
              (large ? 'Divide by ' : 'Multiply by ') + times,
              'Then Atlas compares the values again',
              () => false,
              () => {
                this.session!.units[file] = unit
                this.redo()
              },
            ),
          ]
        : []),
      this.pick(
        isUnit ? 2 : 1,
        'Leave the values out',
        caps(n) + (n === 1 ? ' stays as it is' : ' stay as they are'),
        off,
        choose(false),
      ),
      this.pick(
        isUnit ? 3 : 2,
        'Take them as they are',
        plural(n, 'value') + (n === 1 ? ' comes in' : ' come in'),
        on,
        choose(true),
      ),
    )
  }

  private conflict(c: PlannedChange) {
    const [yours, file] = this.sides(c)
    const place = c.path.length ? c.path.join(' / ') : null
    const was =
      c.was === undefined
        ? null
        : 'In the last file: ' + (c.kind === 'moved' ? path(c.was) : none(c.was) ? 'empty' : word(c.was))
    const about = c.label ?? (c.kind === 'moved' ? 'its place' : c.kind === 'renamed' ? 'its name' : '')
    const on = () => this.taken.has(c.key)
    const choose = (take: boolean) => () => {
      this.tick([c], take)
      this.next()
    }
    return this.asking(
      c,
      el('p', {}, el('b', {}, c.name), about ? ', ' + about : ''),
      [place, was].filter(Boolean).join(' · ') || null,
      this.pick(1, 'Your change', yours, () => this.decided(c) && !on(), choose(false)),
      this.pick(2, 'The file', file, () => this.decided(c) && on(), choose(true)),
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
      case 'item':
        return ['As it is now', (c.says ?? []).join('. ')]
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
    const pairs = new Set(this.plan.questions.flatMap((q) => (q.kind === 'pair' ? [q.key] : [])))
    const own = list.filter(
      (c) =>
        c.by !== 'you' &&
        c.hold !== 'empty' &&
        c.hold !== 'outside' &&
        c.hold !== 'conflict' &&
        !(c.hold === 'question' && pairs.has(c.ask!)),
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
    const blank = list.filter((c) => c.hold === 'empty' && rest(c))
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
          'Here your model is different from the last file, and the file did not change. So your model stays as it is. Tick the box to go back to the file.',
      },
    )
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
    const limit = this.more.get(g.key) ?? most
    const list = this.bundles(g)
    const left = list.length - limit
    rows.replaceChildren(
      ...(g.about ? [el('p', {}, g.about)] : []),
      el(
        'ul',
        {},
        ...list.slice(0, limit).map((x) => ('changes' in x ? this.bundle(g, x) : this.row(x, g))),
      ),
    )
    if (left > 0)
      rows.append(
        el(
          'button',
          {
            type: 'button',
            class: 'up-more',
            onclick: () => {
              this.more.set(g.key, limit + 200)
              this.fill(rows, g)
              rows.querySelectorAll<HTMLElement>('li')[limit]?.querySelector('input')?.focus()
            },
          },
          'Show ' + number(Math.min(left, 200)) + ' more of ' + number(left),
        ),
      )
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
    const rows = el('ul', { hidden: true })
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
          if (!rows.childNodes.length)
            rows.append(...b.changes.slice(0, 500).map((c) => this.row(c, g, true)))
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
    const about = c.path.length ? c.path.join(' / ') : null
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
        return el('span', { class: 'up-step' }, (c.says ?? []).join('. '))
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
      case 'attribute':
        return c.from === undefined
          ? el('span', { class: 'up-step' }, 'New: ' + word(c.to))
          : step(shown(c.from), shown(c.to))
      default:
        return step(shown(c.from, c.to), shown(c.to, c.from))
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
    if (!counts.length)
      return (scope.matched ? 'Nothing new in ' : 'No capability of this model is in ') + origin
    const last = counts.pop()!
    return (counts.length ? counts.join(', ') + ' and ' : '') + last + ' in ' + origin
  }

  private intro() {
    const { plan, base } = this
    const { scope } = plan
    const yours = plan.changes.filter((c) => c.by === 'you').length
    const empty = plan.changes.filter((c) => c.hold === 'empty' && c.by !== 'you').length
    const lines: string[] = []
    if (scope.kind !== 'list')
      lines.push(
        base && plan.based
          ? 'Atlas compares it with the model and with ' +
              base.name +
              (base.at ? ' of ' + day(base.at) : '') +
              '. ' +
              (yours
                ? plural(yours, 'change') + ' of your own ' + (yours === 1 ? 'stays.' : 'stay.')
                : 'You have no changes of your own since then.')
          : 'Atlas does not have the last file of this model. So it cannot tell your own changes from those of the file. Compare the values before you take them.',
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
    lines.push(...plan.notes.map((s) => s + '.'))
    return lines
  }

  /** What the reader was not sure about, and what the columns of the file are. */
  private about() {
    const { plan } = this
    const { origin, columns } = this.session!
    const list = plan.scope.kind === 'list'
    const parts: Node[] = []
    const own = [...this.mine.measures.values()]
    const pairs = plan.columns.filter((q) => q.kind === 'attribute')
    const left = Object.entries(columns).filter(([, v]) => v === null)
    // In a full file, only the columns with another name in the model are interesting.
    const other = pairs.filter((q) => list || q.new || q.file !== q.mine)
    if (other.length || left.length)
      parts.push(
        el(
          'div',
          { class: 'up-columns' },
          ...[
            ...other.map((q) => [q.file, q.new ? '' : q.mine] as const),
            ...left.map(([k]) => [k, null] as const),
          ].map(([file, to]) => {
            const pick = el(
              'select',
              {
                onchange: () => {
                  columns[file] =
                    pick.value === '-' ? null : pick.value === '+' ? file : pick.value.slice(1)
                  this.redo()
                },
              },
              el('option', { value: '+' }, 'a new column'),
              ...own.map((m) => el('option', { value: '=' + m.id }, m.label)),
              el('option', { value: '-' }, 'nothing, leave it out'),
            )
            pick.value = to === null ? '-' : to ? '=' + to : '+'
            return el('label', {}, el('b', {}, file), ' in the file goes to ', pick)
          }),
        ),
      )
    const notes = [...(origin.notes ?? []), ...(plan.file.issues ?? []).map((i) => i.message)]
    const asked = (origin.reading?.questions ?? []).filter((q) => q.weight === 'ask')
    const doubts = asked.map(
      (q) => q.text + ' Atlas took: ' + (q.choices.find((c) => c.id === q.chosen)?.label ?? q.chosen) + '.',
    )
    if (notes.length || doubts.length)
      parts.push(
        el(
          'details',
          { open: doubts.length > 0 },
          el('summary', {}, plural(notes.length + doubts.length, 'note') + ' about reading the file'),
          el(
            'ul',
            {},
            ...[...doubts, ...notes.map((n) => n.replace(/\.?$/, '.'))].map((n) => el('li', {}, n)),
          ),
        ),
      )
    return parts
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
    const divided = Object.entries(units)
    if (!answers.length && !divided.length) return null
    const change = (f: () => void) =>
      el(
        'button',
        {
          type: 'button',
          onclick: () => {
            f()
            this.redo()
          },
        },
        'Change',
      )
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
      ...divided.map(([k, by]) =>
        el(
          'li',
          {},
          el('b', {}, this.plan.columns.find((c) => c.file === k)?.label ?? k),
          by > 1 ? ' is divided by ' + number(by) : ' is multiplied by ' + number(1 / by),
          '. ',
          change(() => delete units[k]),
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
    const limit = this.more.get('decisions') ?? 40
    const all = (label: string, f: () => void) => el('button', { type: 'button', onclick: f }, label)
    return el(
      'section',
      { class: 'up-decisions', 'aria-label': 'Decisions' },
      n,
      total > 0 &&
        el(
          'p',
          {},
          'Atlas does not guess here. Without a decision, the model stays as it is. Press ',
          el('kbd', {}, '1'),
          ' or ',
          el('kbd', {}, '2'),
          ' to choose.',
        ),
      (conflicts.length > 3 || pairs.length > 3) &&
        el(
          'div',
          { class: 'up-row' },
          conflicts.length > 3 &&
            all('Keep all ' + conflicts.length + ' changes of yours', () => {
              this.tick(conflicts, false)
              this.next()
            }),
          conflicts.length > 3 &&
            all('Take all ' + conflicts.length + ' from the file', () => {
              this.tick(conflicts, true)
              this.next()
            }),
          pairs.length > 3 &&
            all('All ' + pairs.length + ' pairs are the same', () =>
              this.answer(
                pairs.map((q) => ({
                  mine: q.kind === 'scale' ? '' : q.mine.id,
                  theirs: q.kind === 'pair' ? q.theirs.id : '',
                  same: true,
                })),
              ),
            ),
        ),
      el(
        'ol',
        {},
        ...[
          ...questions.map((q) => () => this.question(q)),
          ...conflicts.map((c) => () => this.conflict(c)),
        ]
          .slice(0, limit)
          .map((f) => f()),
      ),
      total > limit &&
        all('Show ' + number(Math.min(200, total - limit)) + ' more decisions', () => {
          this.more.set('decisions', limit + 200)
          this.redo()
        }),
      answered,
    )
  }

  /** Draw the full review. */
  private draw() {
    this.follow = []
    const groups = this.groups()
    const take = groups.filter((g) => g.part === 'take'),
      rest = groups.filter((g) => g.part === 'rest')
    const button = el('button', {
      type: 'button',
      class: 'solid',
      id: 'up-take',
      onclick: () => void this.take(),
    })
    const wait = el('p', { class: 'up-wait' })
    const count = () => {
      const n = this.taken.size
      button.textContent = n ? 'Take ' + plural(n, 'change') : 'Nothing to take'
      button.disabled = !n || this.busy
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
      ...this.about(),
      this.decisions(),
      this.unknown(),
      el('table', { class: 'up-totals' }),
      place !== undefined &&
        el(
          'p',
          { class: 'up-within' },
          place ? 'Only the changes in ' + place + '. ' : 'Only the changes in the open part of the map. ',
          el(
            'button',
            {
              type: 'button',
              onclick: () => {
                this.view?.open(null)
                this.inside(null)
              },
            },
            'Show all',
          ),
        ),
      ...take.map((g) => this.group(g)),
      !take.length && place !== undefined && el('p', {}, 'The file changes nothing here.'),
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
      const swap = el(
        'button',
        {
          type: 'button',
          class: 'up-swap',
          'aria-pressed': 'false',
          onclick: () => {
            const on = this.dialog.classList.toggle('mapped')
            swap.setAttribute('aria-pressed', String(on))
          },
        },
        'Map',
      )
      this.dialog.classList.remove('mapped')
      this.open(
        false,
        el(
          'header',
          { class: 'up-bar' },
          el('h2', { id: 'update-title' }, 'Update ' + this.work.name),
          swap,
          el('div', { class: 'up-do' }, wait, button),
          el('button', { type: 'button', class: 'up-close', onclick: () => this.dialog.close() }, 'Close'),
        ),
        el('div', { class: 'up-body' }, this.list, map),
      )
      this.result(stage)
    } else {
      this.dialog.querySelector('.up-do')!.replaceChildren(wait, button)
      this.dialog.querySelector('.up-list')!.replaceWith(this.list)
      this.result()
    }
  }

  /** The signs of the map, with the number of changes that come in at all levels. */
  private signs() {
    const inside = this.within === null ? null : this.under(this.within)
    const list = this.plan.changes.filter((c) => this.taken.has(c.key) && (inside?.has(c.id) ?? true))
    const n = (...kinds: string[]) => number(list.filter((c) => kinds.includes(c.kind)).length)
    this.dialog.querySelector('.up-key')?.replaceChildren(
      ...[
        ['added', n('added') + ' new'],
        ['removed', n('removed') + ' gone'],
        ['renamed', n('renamed') + ' renamed'],
        ['moved', n('moved') + ' moved'],
        ['value', n('value', 'list') + ' changed values'],
        ['inside', 'Changes below'],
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

  /** Make the model that the choice gives, and show it on the map with its totals. */
  private result(stage?: HTMLElement) {
    const next = applyPlan(this.work.model, this.plan, this.taken)
    const model: ModelInput = { ...next, baseline: bare(this.work.model) }
    this.signs()
    const atlas = createAtlas(model, this.work.atlas.options.root ? { root: true } : {})
    this.sums(atlas)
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

  private sums(atlas: Atlas) {
    if (this.before?.atlas !== this.mine)
      this.before = { atlas: this.mine, totals: new Map(this.totals(this.mine).map((t) => [t.key, t])) }
    this.now = this.totals(atlas).map((t) => ({ ...t, before: this.before!.totals.get(t.key)?.after }))
    const line = (t: Total) => {
      const { before, after } = t
      if (after === undefined && before === undefined) return null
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
        : (t.sum ? '' : 'mean ') +
          (l.before === undefined ? '' : number(l.before) + (l.change ? ' to ' : '')) +
          (l.change || l.before === undefined ? number(l.after ?? 0) : '')
    }
    // The totals that the user must know. A mean of a column without a change is not one of them.
    const values = new Set(this.plan.changes.filter((c) => c.kind === 'value').map((c) => c.column))
    const show = this.now.filter((t) => t.key === 'count' || t.sum || values.has(t.key)).slice(0, 7)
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
                    t.unit && el('small', {}, t.unit),
                  ),
                  el('td', {}, l.before === undefined ? '' : number(l.before)),
                  el('td', {}, l.after === undefined ? '' : number(l.after)),
                  el('td', { class: !l.change && 'same' }, l.about),
                ),
              ]
            : []
        }),
      ),
    )
  }

  // Take it -------------------------------------------------------------------------------------------------------

  private async take() {
    if (this.busy) return
    const { work, plan } = this
    const { origin } = this.session!
    const mine = work.model
    const taken = this.taken
    const now = Date.now()
    this.busy = true
    this.sync()
    clearTimeout(this.timer)
    try {
      const { baseline: _, ...before } = mine
      const next = applyPlan(mine, plan, taken)
      const list = plan.scope.kind === 'list'
      const short = new Date(now).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
      await work.keep('Before the update of ' + short, 'update', mine)
      let mark = mine.lastFile as LastFile | undefined
      let kept = false
      if (!list) {
        // The file itself, without the changes of the user, is the base for the next update.
        const base = nextBase(this.base?.model ?? mine, plan, this.session!.touched)
        const file = bare(base)
        const own = JSON.stringify(file) !== JSON.stringify(bare(next))
        const v = await work.keep(
          own ? origin.origin + ', as it came' : origin.origin,
          'import',
          file,
          own ? 'The file without your own changes. The next update compares with it.' : undefined,
        )
        kept = !own
        mark = {
          version: v.id,
          name: origin.origin,
          at: now,
          ...(Object.keys(plan.codes).length && { codes: { ...this.base?.codes, ...plan.codes } }),
        }
      }
      const text = this.summary(taken, now)
      work.set(
        { ...next, baseline: before, ...(mark && { lastFile: mark }) },
        'Update from ' + origin.origin,
        'update',
      )
      if (!list)
        work.note({
          origin: { file: origin.origin, kind: 'update', at: now },
          ...(origin.plan && { plan: origin.plan }),
        })
      if (!kept) await work.keep(origin.origin, 'update', work.model, text.split('\n')[2])
      this.session = null
      this.done(text, taken.size)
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
    const { origin } = this.session!
    const list = plan.changes.filter((c) => taken.has(c.key))
    const of = (kind: PlannedChange['kind']) => list.filter((c) => c.kind === kind)
    const parts: string[] = []
    const add = (n: number, text: string) => n && parts.push(number(n) + ' ' + text)
    add(of('added').length, 'new')
    add(of('removed').length, 'gone')
    add(of('renamed').length, 'renamed')
    add(of('moved').length, 'moved')
    const columns = new Map<string, number>()
    for (const c of list)
      if ((c.kind === 'value' || c.kind === 'list') && c.label)
        columns.set(c.label, (columns.get(c.label) ?? 0) + 1)
    const things = new Map<string, number>()
    for (const c of list)
      if ((c.kind === 'item' || c.kind === 'set') && c.label)
        things.set(c.label, (things.get(c.label) ?? 0) + 1)
    const lines = [
      this.work.name + ', update of ' + day(at),
      'From: ' + origin.origin,
      (parts.length ? parts.join(', ') + '. ' : '') +
        [...columns].map(([label, n]) => label + ': ' + number(n) + ' changed').join('. ') +
        (columns.size ? '.' : ''),
    ]
    for (const [label, n] of things) lines.push(label + ': ' + plural(n, 'change') + '.')
    if (of('link').length) lines.push('Links: ' + plural(of('link').length, 'change') + '.')
    lines.push('')
    for (const t of now) {
      if (t.before === undefined || t.after === undefined) continue
      if (t.key !== 'count' && Math.abs(t.after - t.before) < 0.005) continue
      lines.push(
        t.label +
          (t.sum ? '' : ', mean') +
          ': ' +
          number(t.before) +
          (Math.abs(t.after - t.before) < 0.005 ? ', the same' : ' to ' + number(t.after)) +
          (t.unit ? ' ' + t.unit : ''),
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

  private done(text: string, n: number) {
    this.open(
      true,
      el(
        'div',
        { class: 'up-choose up-done' },
        el(
          'h2',
          { id: 'update-title' },
          plural(n, 'change') + (n === 1 ? ' is' : ' are') + ' in the model',
        ),
        el(
          'p',
          {},
          'Atlas kept the model as it was before, in the versions. Undo also brings it back. This is a text for your colleagues:',
        ),
        el('pre', { tabindex: 0, 'aria-label': 'Summary of the update' }, text),
        el(
          'div',
          { class: 'up-row' },
          el(
            'button',
            {
              type: 'button',
              class: 'solid',
              onclick: () => void copy(text, 'The summary is on the clipboard'),
            },
            'Copy the text',
          ),
          el(
            'button',
            {
              type: 'button',
              onclick: () => {
                this.dialog.close()
                this.go.show()
              },
            },
            'Show the changes on the map',
          ),
          el('button', { type: 'button', onclick: () => this.dialog.close() }, 'Close'),
        ),
      ),
      this.closer(),
    )
    this.dialog.querySelector<HTMLElement>('.solid')?.focus()
  }
}

/** The file, with some columns in the unit of the model. */
function inUnits(model: ModelInput, units: Record<string, number>): ModelInput {
  const all = Object.entries(units)
  if (!all.length) return model
  type Node = NonNullable<ModelInput['roots']>[number]
  const change = (n: Node): Node => {
    const next: Record<string, unknown> = { ...n }
    for (const [k, by] of all) if (typeof n[k] === 'number') next[k] = n[k] / by
    if (n.children) next.children = n.children.map(change)
    return next as unknown as Node
  }
  return { ...model, roots: (model.roots ?? []).map(change) }
}
/** The model without what Atlas keeps in it. */
const bare = ({ baseline: _, lastFile: __, ...model }: ModelInput): ModelInput => model
const says = (text: string, c: PlannedChange) => [text, ...(c.says ?? [])].join('. ')
const step = (from: Node | null, to: Node) =>
  el('span', { class: 'up-step' }, from, el('i', { class: 'up-to', role: 'img', 'aria-label': 'to' }), to)

function why(error: unknown) {
  const text = error instanceof Error ? error.message : String(error)
  return text.replace(/\.?$/, '.')
}
