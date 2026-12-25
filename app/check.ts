import { checkKey, checkModel } from '@trohde/capviz'
import type {
  Atlas,
  CapabilityNode,
  CheckCase,
  CheckFinding,
  CheckFix,
  CheckLevel,
  CheckStep,
} from '@trohde/capviz'
import { el, get, plural, toast } from './dom.js'
import type { Panel } from './side.js'
import type { Work } from './work.js'

interface Acts {
  /** Mark these in the view. Null takes the marks away. */
  mark(ids: readonly string[] | null): void
  /** Go to this capability in the view. */
  select(id: string): void
  /** Show the full model in the view again. */
  top(): void
  /** Show only these in the editor. The title says why. */
  only(ids: readonly string[], title: string): void
  /** The number at the tab is another one. */
  counted(): void
  /** The tabs are on the screen. */
  editing(): boolean
}

const heads: Record<CheckLevel, string> = {
  wrong: 'A picture is wrong',
  missing: 'Something is missing',
  advice: 'Advice',
}
/** A reader must see first what matters. The other advice waits behind a button. */
const first = 5
const rows = 30
/** A change of this size keeps the model before it as a version. */
const large = 100

const caps = (n: number) => plural(n, 'capability', 'capabilities')
/** What a person says when a finding needs no repair. */
const right = (f: CheckFinding, all: boolean) =>
  f.code === 'file-notes'
    ? all
      ? 'I read these notes'
      : 'I read this note'
    : all
      ? 'All of these are correct'
      : 'This is correct'
const listed = (all: readonly string[]) =>
  all.length < 2 ? (all[0] ?? '') : all.slice(0, -1).join(', ') + ' and ' + all.at(-1)
const shown = (v: unknown) =>
  v === undefined || v === null || v === ''
    ? 'empty'
    : typeof v === 'number'
      ? v.toLocaleString('en-GB', { maximumSignificantDigits: 12 })
      : String(v)

/** What is wrong in the model, what is not there, and the repairs. */
export class Check implements Panel {
  readonly id = 'check'
  readonly label = 'Check'
  readonly view = true

  private readonly root = el('div', { class: 'check', role: 'group', 'aria-label': 'Check of the model' })
  /** The model that `found` is about. */
  private atlas: Atlas | null = null
  private found: CheckFinding[] = []
  private ignored: CheckFinding[] = []
  private timer = 0
  private pointer = 0

  /** The open finding, its open case, and the domain that a person chose in it. */
  private open: string | null = null
  private item: string | null = null
  private place: string | null = null
  private most = rows
  private domains = false
  private advice = false
  private showIgnored = false
  private done: string | null = null

  constructor(
    private readonly work: Work,
    private readonly act: Acts,
  ) {
    work.on(({ reason, label }) => {
      if (reason === 'open') {
        this.close(null)
        this.advice = this.showIgnored = false
      }
      if (reason === 'open' || label !== this.done) this.done = null
      // While a person types, the check waits. After an undo and for another model, it starts at once.
      if (act.editing()) this.plan(reason === 'edit' ? 900 : 0)
    })
  }

  // The panel ---------------------------------------------------------------------------------------

  count() {
    if (this.stale && !this.timer) this.plan(0)
    return this.atlas ? this.found.length : null
  }
  show(box: HTMLElement) {
    if (this.root.isConnected) return
    box.replaceChildren(this.root)
    this.draw()
    if (this.stale) this.plan(0)
  }
  hide() {
    clearTimeout(this.pointer)
    this.act.mark(null)
  }

  // The check ---------------------------------------------------------------------------------------

  private get stale() {
    return this.atlas !== this.work.atlas
  }
  private get keys(): readonly string[] {
    return this.work.extra.get<string[]>('ignore') ?? []
  }
  private plan(wait: number) {
    clearTimeout(this.timer)
    // Without a wait, the page paints first.
    this.timer = window.setTimeout(() => this.run(), wait || 30)
  }
  private run() {
    clearTimeout(this.timer)
    this.timer = 0
    this.atlas = this.work.atlas
    const ignore = this.keys
    this.found = checkModel(this.atlas, { ignore })
    this.ignored = ignore.length ? checkModel(this.atlas, { ignore, ignored: true }) : []
    if (this.open !== null && !this.found.some((f) => f.key === this.open)) {
      this.close(null)
      this.act.mark(null)
    }
    this.root.classList.remove('busy')
    this.act.counted()
    if (this.root.isConnected) this.draw()
  }

  private close(open: string | null) {
    this.open = open
    this.item = this.place = null
    this.most = rows
    this.domains = false
  }

  /** Repair one case, or all cases of a finding. The model can be another one than when the button came. */
  private async fix(finding: string, item: string | null, label: string) {
    if (this.stale) this.run()
    const f = this.found.find((x) => x.key === finding)
    const from = item === null ? f : f?.cases.find((c) => c.key === item)
    const fix = from?.fixes.find((x) => x.label === label)
    if (!fix) return this.draw()
    // A large change takes a moment, so the page paints first that it has heard the user.
    this.root.classList.add('busy')
    await new Promise((ready) => setTimeout(ready, 20))
    const before = this.work.model
    this.done = label
    try {
      this.work.edit(fix.edits, label)
      // The version is an extra. When the browser refuses it, the undo is still there.
      if (fix.edits.length >= large)
        void this.work.keep('Before: ' + label, 'auto', before).catch(() => null)
    } catch {
      this.done = null
      toast('Atlas cannot make this change. The model is as it was')
    }
    this.item = null
    this.plan(0)
  }

  private ignore(keys: readonly string[], on: boolean) {
    const own = new Set(keys)
    this.work.extra.set('ignore', [...this.keys.filter((k) => !own.has(k)), ...(on ? keys : [])])
    this.item = null
    this.run()
  }

  // The words ---------------------------------------------------------------------------------------

  private state(atlas: Atlas) {
    const { total, levels } = atlas.full
    const count = (level: CheckLevel) => this.found.filter((f) => f.level === level).length
    const [wrong, missing, advice] = [count('wrong'), count('missing'), count('advice')]
    const size =
      caps(total) +
      (levels.length > 1 ? ' on ' + levels.length + ' levels' : total > 1 ? ' on one level' : '')
    const parts = [
      ...(wrong ? [plural(wrong, 'thing makes', 'things make') + ' a picture wrong'] : []),
      ...(missing ? [plural(missing, 'thing is', 'things are') + ' missing'] : []),
    ]
    const says = parts.length
      ? parts.join(', and ') + '.'
      : advice
        ? 'The check found no error. It has ' + plural(advice, 'piece', 'pieces') + ' of advice.'
        : 'The check found nothing wrong.'
    return size + '. ' + says
  }

  /** What the check looked at. It says what the model does not have, so that no result looks better than it is. */
  private scope(atlas: Atlas) {
    const a = atlas.full
    const measures = [...a.measures.values()].filter((m) => m.coverage > 0)
    const links = a.input.links?.length ?? 0
    const did = [
      'the names',
      ...(a.levels.length > 1 ? ['the levels'] : []),
      ...(measures.length > 4
        ? ['the values of ' + measures.length + ' columns']
        : measures.length
          ? ['the values of ' + listed(measures.map((m) => m.label))]
          : []),
      ...(a.sets.size ? [plural(a.sets.size, 'list')] : []),
      ...(links ? [plural(links, 'link')] : []),
    ]
    const not = [
      ...(measures.length ? [] : ['no values']),
      ...(a.sets.size ? [] : ['no lists']),
      ...(links ? [] : ['no links']),
    ]
    return (
      'CapViz checked ' +
      listed(did) +
      '. ' +
      (not.length ? 'The model has ' + listed(not) + '. ' : '') +
      'It cannot see if a value is true.'
    )
  }

  // Drawing -----------------------------------------------------------------------------------------

  private draw() {
    const { root, atlas } = this
    const focus = root.contains(document.activeElement)
      ? ((document.activeElement as HTMLElement).dataset.at ?? 'done')
      : null
    if (!atlas) {
      root.replaceChildren(
        el('p', { class: 'check-state', role: 'status' }, 'Checking ' + caps(this.work.atlas.full.total)),
      )
      return
    }
    const top = this.found.filter((f) => f.level !== 'advice')
    const advice = this.found.filter((f) => f.level === 'advice')
    const some = this.advice ? advice : advice.slice(0, Math.max(0, first - top.length))
    const left = advice.length - some.length
    const visible = [...top, ...some]
    const all = el(
      'div',
      {},
      el('p', { class: 'check-state', role: 'status' }, this.state(atlas)),
      this.done !== null &&
        this.work.undoes === this.done &&
        el(
          'p',
          { class: 'check-done' },
          el('span', {}, 'Done: ' + this.done),
          this.button('done', 'Undo', () => this.work.undoes === this.done && this.work.undo()),
        ),
      ...(['wrong', 'missing', 'advice'] as const).flatMap((level) => {
        const own = visible.filter((f) => f.level === level)
        return own.length
          ? [el('h3', { class: 'check-level ' + level }, heads[level]), ...own.map((f) => this.finding(f))]
          : []
      }),
      left > 0 &&
        this.button(
          'advice',
          'Show ' +
            plural(left, some.length ? 'more piece' : 'piece', some.length ? 'more pieces' : 'pieces') +
            ' of advice',
          () => {
            this.advice = true
            this.draw()
          },
          'check-more',
        ),
      this.ignored.length > 0 && this.forgotten(),
      el('p', { class: 'check-scope' }, this.scope(atlas)),
    )
    root.replaceChildren(all)
    if (focus) {
      const at = [...root.querySelectorAll<HTMLElement>('[data-at]')]
      ;(at.find((e) => e.dataset.at === focus) ?? at[0])?.focus({ preventScroll: true })
    }
  }

  private button(at: string, label: string, click: () => unknown, kind = 'link') {
    return el('button', { type: 'button', class: kind, 'data-at': at, onclick: click }, label)
  }

  /** Mark capabilities while the pointer or the focus is on something. After that, the open finding has its marks. */
  private marks<T extends HTMLElement>(e: T, ids: () => readonly string[]) {
    const mark = (list: readonly string[]) => {
      clearTimeout(this.pointer)
      this.pointer = window.setTimeout(() => this.act.mark(list.length ? list : null), 60)
    }
    const back = () => {
      const f = this.found.find((x) => x.key === this.open)
      mark(f ? this.ids(this.cases(f)) : [])
    }
    e.addEventListener('pointerenter', () => mark(ids()))
    e.addEventListener('pointerleave', back)
    e.addEventListener('focusin', () => mark(ids()))
    return e
  }

  private node(id: string): CapabilityNode | undefined {
    return this.atlas!.full.find(id)
  }
  /** The capabilities of these cases. One name can stand for all that is inside it. */
  private ids(cases: readonly CheckCase[]) {
    return [
      ...new Set(
        cases.flatMap((c) =>
          c.count === undefined
            ? c.ids
            : c.ids.flatMap((id) => this.node(id)?.leaves.map((l) => l.id) ?? []),
        ),
      ),
    ]
  }
  /** The cases in the domain that a person chose. */
  private cases(f: CheckFinding) {
    return this.place === null || !f.where
      ? f.cases
      : f.cases.filter((c) => this.node(c.ids[0])?.domain.id === this.place)
  }

  private finding(f: CheckFinding) {
    const open = this.open === f.key
    const title = el(
      'button',
      {
        type: 'button',
        class: 'check-title',
        'data-at': f.key,
        'aria-expanded': String(open),
        onclick: () => {
          this.close(open ? null : f.key)
          this.draw()
          if (!open) this.act.top()
          this.act.mark(open ? null : this.ids(f.cases))
        },
      },
      f.title,
    )
    const box = el(
      'section',
      { class: 'check-finding' + (open ? ' open' : ''), 'data-finding': f.key },
      el('h4', {}, title),
      open && this.inside(f),
    )
    return this.marks(box, () => this.ids(open ? this.cases(f) : f.cases))
  }

  private inside(f: CheckFinding) {
    const cases = this.cases(f)
    const all = this.ids(cases)
    const many = f.cases.length > 1
    const left = cases.length - this.most
    return el(
      'div',
      { class: 'check-in' },
      el('p', { class: 'check-why' }, f.why),
      f.fixes.map((x) => this.repair(f, null, x, many)),
      f.where && f.where.length > 1 && this.places(f),
      el('ul', { class: 'check-cases' }, ...cases.slice(0, this.most).map((c) => this.row(f, c))),
      left > 0 &&
        this.button(
          'more',
          'Show ' + (left > 100 ? '100 more of ' + left.toLocaleString('en-GB') : left + ' more'),
          () => {
            this.most += 100
            this.draw()
          },
          'check-more',
        ),
      el(
        'p',
        { class: 'check-last' },
        all.length > 0 &&
          this.button(
            'only',
            'Show ' +
              (all.length > 1 ? 'these ' + all.length.toLocaleString('en-GB') : 'it') +
              ' in the editor',
            () => {
              this.act.only(all, 'Check: ' + f.title)
              // On a small screen, the editor is below the check.
              get('table').scrollIntoView({ block: 'nearest' })
            },
          ),
        this.button('right', right(f, many), () => this.ignore([checkKey(f)], true)),
      ),
    )
  }

  /** A button for a repair. A repair of many shows first what it writes. To remove a value needs no example. */
  private repair(f: CheckFinding, c: CheckCase | null, fix: CheckFix, look: boolean) {
    const steps = look && fix.steps?.some((s) => shown(s.to) !== 'empty') ? fix.steps : []
    const line = (s: CheckStep) =>
      el(
        'li',
        {},
        el('span', {}, s.name),
        s.from !== undefined && el('del', {}, shown(s.from)),
        el('b', {}, shown(s.to)),
      )
    return el(
      'div',
      { class: 'check-repair' },
      this.button(
        'fix ' + (c?.key ?? '') + fix.label,
        fix.label,
        () => void this.fix(f.key, c?.key ?? null, fix.label),
        'check-fix',
      ),
      steps.length > 0 &&
        el(
          'ul',
          { class: 'check-steps', 'aria-label': 'Before and after' },
          ...steps.slice(0, 3).map(line),
          steps.length > 3 && el('li', {}, 'and ' + (steps.length - 3).toLocaleString('en-GB') + ' more'),
        ),
    )
  }

  /** How much of each domain has the hole. A domain is also a filter for the list. */
  private places(f: CheckFinding) {
    const all = f.where!
    // One domain more than the short list is not worth a button.
    const list = this.domains || all.length < 8 ? all : all.slice(0, 6)
    return el(
      'div',
      { class: 'check-places', role: 'group', 'aria-label': 'By domain' },
      ...list.map((p) =>
        el(
          'button',
          {
            type: 'button',
            'data-at': 'place ' + p.id,
            'aria-pressed': String(this.place === p.id),
            onclick: () => {
              this.place = this.place === p.id ? null : p.id
              this.most = rows
              this.draw()
              this.act.mark(this.ids(this.cases(f)))
            },
          },
          el('span', {}, p.name),
          el('i', { 'aria-hidden': 'true' }, el('u', { style: 'width:' + (100 * p.count) / p.of + '%' })),
          el('small', {}, p.count.toLocaleString('en-GB') + ' of ' + p.of.toLocaleString('en-GB')),
        ),
      ),
      list.length < all.length &&
        this.button(
          'domains',
          'Show all ' + all.length + ' domains',
          () => {
            this.domains = true
            this.draw()
          },
          'check-more',
        ),
    )
  }

  /** The names above a capability. */
  private path(n: CapabilityNode) {
    return this.atlas!.full.path(n)
      .slice(0, -1)
      .map((p) => p.name)
      .join(' / ')
  }

  private row(f: CheckFinding, c: CheckCase) {
    const many = f.cases.length > 1
    const nodes = c.ids.map((id) => this.node(id)).filter((n) => n !== undefined)
    // A case is one capability, or it has a name of its own, such as an owner.
    const own = c.name === undefined ? nodes[0] : undefined
    const on = this.item === c.key || !many
    const name = own?.name ?? c.name
    const words = [
      name && el('b', {}, name),
      own && own.parent && el('small', {}, this.path(own)),
      c.note && el('span', {}, c.note),
    ]
    const head = nodes.length
      ? el(
          'button',
          {
            type: 'button',
            class: 'check-case',
            'data-at': 'case ' + c.key,
            'aria-expanded': many ? String(on) : null,
            onclick: () => {
              this.item = this.item === c.key ? null : c.key
              this.draw()
              if (nodes.length === 1) this.act.select(nodes[0].id)
              this.act.mark(this.ids([c]))
              // On a small screen, the page can move to the row in the editor.
              document.activeElement?.scrollIntoView({ block: 'nearest' })
            },
          },
          ...words,
        )
      : el('div', { class: 'check-case' }, ...words)
    const row = el(
      'li',
      { class: on && many ? 'on' : null },
      head,
      on &&
        !own &&
        nodes.length > 0 &&
        nodes.length <= 8 &&
        el(
          'ul',
          { class: 'check-nodes' },
          ...nodes.map((n) =>
            el(
              'li',
              {},
              this.button('node ' + n.id, n.name, () => this.act.select(n.id)),
              el('small', {}, n.parent ? this.path(n) : 'Top level'),
            ),
          ),
        ),
      on &&
        nodes.length > 0 &&
        this.button('see ' + c.key, 'See the view', () => get('stages').scrollIntoView(), 'link check-see'),
      // A case without a capability has no other place for its repairs.
      many &&
        (on || !nodes.length) &&
        el(
          'div',
          { class: 'check-acts' },
          ...c.fixes.map((x) => this.repair(f, c, x, false)),
          this.button('right ' + c.key, right(f, false), () => this.ignore([checkKey(f, c)], true)),
        ),
    )
    return this.marks(row, () => this.ids([c]))
  }

  /** What a person marked as correct. */
  private forgotten() {
    const n = this.ignored.reduce((a, f) => a + f.cases.length, 0)
    const whole = new Set(this.keys)
    return el(
      'section',
      { class: 'check-ignored' },
      el(
        'p',
        {},
        'You marked ' + plural(n, 'case') + ' as correct or read. ',
        this.button('ignored', this.showIgnored ? 'Hide' : 'Show', () => {
          this.showIgnored = !this.showIgnored
          this.draw()
        }),
      ),
      this.showIgnored &&
        el(
          'ul',
          { class: 'check-cases' },
          ...this.ignored.flatMap((f) => {
            const again = (keys: string[]) =>
              this.button('again ' + keys[0], 'Check it again', () => this.ignore(keys, false))
            const line = (words: string, note: string, keys: string[]) =>
              el(
                'li',
                {},
                el('div', { class: 'check-case' }, el('b', {}, words), el('span', {}, note)),
                again(keys),
              )
            return whole.has(checkKey(f))
              ? [line(f.title, 'All of these', [checkKey(f), ...f.cases.map((c) => checkKey(f, c))])]
              : f.cases.map((c) =>
                  line(c.name || (this.node(c.ids[0])?.name ?? ''), c.note, [checkKey(f, c)]),
                )
          }),
        ),
    )
  }
}
