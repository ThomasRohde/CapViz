import { compare, compareValues, createAtlas } from '@trohde/capviz'
import type { Atlas, ModelInput } from '@trohde/capviz'
import { dateOf, inFull } from './dates.js'
import { el, plural, toast } from './dom.js'
import type { Line } from './line.js'
import type { Side } from './side.js'
import { same, store } from './store.js'
import type { Version } from './store.js'
import { clock, dayName, stamp, when } from './time.js'
import { factsOf, sizeOf } from './work.js'
import type { Work } from './work.js'

/** What is different between two states of a model. */
export interface Difference {
  /** The parts, such as `12 values` and `3 moved`. It is empty when all that CapViz compares is the same. */
  parts: string[]
  /** The capabilities behind the parts, the most important ones first. */
  lines: { id: string; text: string }[]
}

/** A value in a sentence. */
export const inText = (v: unknown): string =>
  v === undefined
    ? 'empty'
    : typeof v === 'number'
      ? v.toLocaleString('en-GB', { maximumFractionDigits: 2 })
      : Array.isArray(v)
        ? v.every((x) => typeof x !== 'object')
          ? v.join(', ')
          : 'other values'
        : typeof v === 'object'
          ? 'other values'
          : String(v)

/** All of a model, also a single capability at the top. So two states with one and two domains can be compared. */
const whole = (m: ModelInput) => createAtlas(m, { root: true })

/** For each list, such as the owners: the names that stand at the capability itself, and not at one above it. */
function direct(m: ModelInput) {
  const out = new Map<string, Map<string, string>>()
  for (const [set, { items }] of Object.entries(m.sets ?? {})) {
    const at = new Map<string, string>()
    for (const it of items)
      for (const c of it.capabilities ?? []) {
        const id = typeof c === 'string' ? c : c.capability
        at.set(id, (at.get(id) ?? '') + '\n' + it.name)
      }
    out.set(set, at)
  }
  return out
}

const linkKeys = (m: ModelInput) => new Set((m.links ?? []).map((l) => l.from + '\n' + l.to))

/** One line for each branch: the capability at its top, and the number of those below it. */
function branches(list: readonly { id: string; name: string }[], atlas: Atlas) {
  const ids = new Set(list.map((d) => d.id))
  const below = (id: string): number =>
    (atlas.find(id)?.children ?? []).reduce((a, c) => a + (ids.has(c.id) ? 1 + below(c.id) : 0), 0)
  return list
    .filter((d) => !ids.has(atlas.find(d.id)?.parent?.id ?? ''))
    .map(({ id, name }) => {
      const n = below(id)
      return { id, text: name + (n ? ', with ' + n.toLocaleString('en-GB') + ' below it' : '') }
    })
}

/** Compare two states. The numbers count capabilities at all levels. */
export function difference(before: Atlas, after: Atlas): Difference {
  const tree = compare(before, after)
  const of = (kind: string) => tree.filter((d) => d.kind === kind)
  const columns = compareValues(before, after)
  // A capability that moves gets the owner of its new parent. That is a part of the move, and not one more change.
  const [listsBefore, listsAfter] = [direct(before.input), direct(after.input)]
  const own = (column: string, id: string) => {
    if (before.sets.has(column) && after.sets.has(column))
      return listsBefore.get(column)?.get(id) !== listsAfter.get(column)?.get(id)
    if (before.measures.has(column) && after.measures.has(column))
      return !same(before.find(id)?.data[column], after.find(id)?.data[column])
    return true
  }
  const steps = columns.flatMap((c) =>
    c.steps.filter((s) => own(c.column, s.id)).map((s) => ({ ...s, label: c.label })),
  )
  const [old, now] = [linkKeys(before.input), linkKeys(after.input)]
  const links = [...now].filter((k) => !old.has(k)).length + [...old].filter((k) => !now.has(k)).length
  const [added, removed, moved, renamed] = ['added', 'removed', 'moved', 'renamed'].map(of)
  const extra = columns.filter((c) => c.status === 'new').length
  const gone = columns.filter((c) => c.status === 'gone').length
  const parts = [
    steps.length && plural(steps.length, 'value'),
    added.length && added.length.toLocaleString('en-GB') + ' new',
    removed.length && removed.length.toLocaleString('en-GB') + ' removed',
    moved.length && moved.length.toLocaleString('en-GB') + ' moved',
    renamed.length &&
      renamed.length.toLocaleString('en-GB') + (renamed.length === 1 ? ' new name' : ' new names'),
    extra && plural(extra, 'new column'),
    gone && plural(gone, 'column') + ' removed',
    links && plural(links, 'link') + ' changed',
  ].filter((p): p is string => !!p)
  const lines = [
    ...branches(added, after).map(({ id, text }) => ({ id, text: 'New: ' + text })),
    ...branches(removed, before).map(({ text }) => ({ id: '', text: 'Removed: ' + text })),
    ...moved.map((d) => ({
      id: d.id,
      text:
        d.name + ' moved ' + (d.to ? 'to ' + d.to : 'to the top level') + (d.from ? ' from ' + d.from : ''),
    })),
    ...renamed.map((d) => ({ id: d.id, text: d.before + ' is now ' + d.name })),
    ...steps.map((s) => ({
      id: s.id,
      text: s.name + ', ' + s.label + ': ' + inText(s.from) + ' to ' + inText(s.to),
    })),
  ]
  return { parts, lines }
}

const bare = ({ baseline: _, ...m }: ModelInput) => m
/** The same for two models. */
export const changes = (before: ModelInput, after: ModelInput) =>
  difference(whole(bare(before)), whole(bare(after)))
/** The difference as a short text: `12 values, 3 moved`. */
export function inWords(before: ModelInput, after: ModelInput, { parts } = changes(before, after)) {
  if (parts.length) return parts.join(', ')
  if (after.asOf && before.asOf !== after.asOf)
    return 'Values of ' + inFull(dateOf(after.asOf) ?? after.asOf)
  return same(bare(before), bare(after)) ? 'No changes' : 'Small changes, such as the order or a text'
}

/** What the page can do with an earlier version. */
export interface Looking {
  /** Show a version in the place of the model, or the model again. */
  look(v: { version: Version; model: ModelInput } | null): void
  /** Open the view that draws the difference. */
  redline(): void
  /** Show one capability. */
  select(id: string): void
  /** A new model is open. */
  arrived(): void
}

/** The panel with the versions of the model. */
export class Versions {
  private box: HTMLElement | null = null
  private list: Version[] = []
  /** The version with its details open. */
  private open: string | null = null
  private turn = 0
  /** The model of the last list. */
  private of = ''

  constructor(
    private readonly work: Work,
    private readonly side: Side,
    private readonly line: Line,
    private readonly page: Looking,
  ) {
    side.add({ id: 'versions', label: 'Versions', show: (box) => void this.show(box) })
    const again = () => {
      if (this.box && side.shown === 'versions') void this.show(this.box)
    }
    work.watch(again)
    store.hear((news) => news.what === 'versions' && news.id === work.id && again())
    work.on(({ reason }) => (reason === 'open' || reason === 'compare') && this.strip())
  }

  /** The line below the bar while the views compare with a version. */
  private strip() {
    const v = this.work.against
    this.line.tell(
      'against',
      v && {
        text: 'The views compare your model with ' + nameOf(v) + '.',
        does: [
          ['Show the difference', () => this.page.redline()],
          ['Stop comparing', () => void this.work.compareWith(null)],
        ],
      },
    )
  }

  async compare(v: Version | null) {
    await this.run(async () => {
      await this.work.compareWith(v?.id ?? null)
      if (v) this.page.redline()
    })
  }

  private async run(does: () => Promise<unknown>) {
    try {
      await does()
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error))
    }
  }

  /** Look at a version. The model does not change. */
  private look(v: Version) {
    return this.run(async () => {
      const model = await this.work.body(v.id)
      if (!model) throw new Error('Atlas cannot read this version')
      this.page.look({ version: v, model })
      const close = () => {
        this.line.tell('look', null)
        this.page.look(null)
        // The user came from the list, so he goes back to it.
        this.side.open('versions')
      }
      this.line.tell('look', {
        text: 'You look at ' + nameOf(v) + ', from ' + when(v.at) + '. Your model did not change.',
        does: [
          ['Back to now', close],
          [
            'Go back to this version',
            () => {
              close()
              void this.restore(v)
            },
          ],
          [
            'Take it as a new model',
            () => {
              close()
              void this.asNew(v)
            },
          ],
        ],
      })
    })
  }
  private restore(v: Version) {
    return this.run(async () => {
      await this.work.restore(v)
      toast('This is ' + nameOf(v) + ' again. The state before it is in the versions, and Undo works too')
    })
  }
  private asNew(v: Version) {
    return this.run(async () => {
      const { work } = this
      const model = await work.body(v.id)
      if (!model) throw new Error('Atlas cannot read this version')
      const from = work.name
      await work.create(model, {
        name: from + ', ' + v.name,
        ...(factsOf(v) ?? { extra: work.card?.extra, plan: work.card?.plan }),
        root: work.card?.root,
        origin: { model: from, kind: 'version', at: Date.now() },
      })
      this.page.arrived()
      toast('This is a new model. The first one did not change')
    })
  }

  // The panel ---------------------------------------------------------------------------------------

  private async show(box: HTMLElement) {
    this.box = box
    const { work } = this
    const turn = ++this.turn
    if (this.of !== work.id) {
      this.list = []
      this.of = work.id
      this.open = null
    }
    if (!box.querySelector('.vs')) this.frame(box)
    let list: Version[]
    try {
      list = await work.versions()
    } catch {
      list = []
    }
    if (turn !== this.turn) return
    this.list = list
    this.fill()
    // The differences come later, one after the other, so that the list and the typing are fast.
    await new Promise((done) => setTimeout(done, 350))
    if (turn === this.turn) await this.sums(turn)
  }

  private frame(box: HTMLElement) {
    const name = el('input', {
      type: 'text',
      'aria-label': 'Name of the version',
      placeholder: 'For example: Board meeting January',
      maxlength: 120,
    })
    box.replaceChildren(
      el(
        'div',
        { class: 'vs' },
        el(
          'form',
          {
            class: 'vs-keep',
            onsubmit: (e: Event) => {
              e.preventDefault()
              void this.run(async () => {
                const v = await this.work.keep(name.value.trim() || 'Version of ' + stamp(Date.now()))
                name.value = ''
                toast('Atlas keeps the version ' + v.name)
              })
            },
          },
          name,
          el('button', { type: 'submit', class: 'solid' }, 'Keep this version'),
        ),
        el('div', { class: 'vs-now' }),
        el('div', { class: 'vs-list' }),
      ),
    )
  }

  private fill() {
    const { box, work, list } = this
    const place = box?.querySelector('.vs-list')
    // While the user writes a name, the list stays.
    if (!box || !place || box.querySelector('.vs-rename')) return
    const now = box.querySelector('.vs-now')!
    now.replaceChildren(
      ...(work.model.baseline && !work.against
        ? [
            el(
              'p',
              {},
              (work.model.lastFile
                ? 'Atlas knows how the model was before the last update.'
                : 'The file of this model has an earlier version in it.') +
                ' The view Redline compares with it.',
            ),
          ]
        : []),
      !list.length
        ? el(
            'p',
            {},
            work.card
              ? 'There is no version yet. Atlas keeps one by itself before a large change, and one for each day of work.'
              : 'This is a sample. Your first change makes a copy that is yours, and Atlas keeps its versions.',
          )
        : el('p', { class: 'vs-since', 'data-since': list[0].id }, ' '),
    )
    // The focus stays on its row when the list is a new one.
    const at = document.activeElement?.closest<HTMLElement>('.vs-list [data-key]')?.dataset.key
    let day = ''
    place.replaceChildren(
      ...list.flatMap((v) => {
        const name = dayName(v.at)
        const first = name !== day
        day = name
        return [first && el('h3', {}, name), this.row(v)].filter((x): x is HTMLElement => !!x)
      }),
    )
    if (at) place.querySelector<HTMLElement>('[data-key="' + CSS.escape(at) + '"]')?.focus()
  }

  private row(v: Version) {
    const open = this.open === v.id
    const act = (label: string, key: string, run: () => void) =>
      el('button', { type: 'button', 'data-key': v.id + key, onclick: run }, label)
    const auto = v.why === 'auto' || v.why === 'restore'
    return el(
      'section',
      { class: 'vs-row' + (auto ? ' auto' : '') + (this.work.against?.id === v.id ? ' on' : '') },
      el(
        'button',
        {
          type: 'button',
          class: 'vs-head',
          'data-key': v.id,
          'aria-expanded': String(open),
          onclick: () => {
            this.open = open ? null : v.id
            this.fill()
            void idle().then(() => this.sums(++this.turn))
          },
        },
        el('time', { datetime: new Date(v.at).toISOString() }, clock(v.at)),
        el('span', { class: 'vs-name' }, v.name),
        el('span', { class: 'vs-sum', 'data-sum': v.id }, v.sum?.text ?? ' '),
      ),
      open &&
        el(
          'div',
          { class: 'vs-more' },
          el(
            'div',
            { class: 'vs-does' },
            act('Compare with now', 'c', () => void this.compare(v)),
            act('Look at it', 'l', () => void this.look(v)),
            act('Go back to it', 'b', () => void this.restore(v)),
            act('Take it as a new model', 'n', () => void this.asNew(v)),
            act(auto ? 'Give it a name' : 'Rename', 'r', () => this.rename(v)),
            act('Remove', 'x', () => void this.drop(v)),
          ),
          v.asOf && el('p', {}, 'Values of ' + inFull(v.asOf)),
          el('div', { class: 'vs-lines', 'data-lines': v.id }, el('p', {}, 'Atlas compares it with now')),
        ),
    )
  }

  private rename(v: Version) {
    const head = this.box?.querySelector<HTMLElement>('.vs-head[data-key="' + CSS.escape(v.id) + '"]')
    if (!head) return
    let done = false
    const end = (keep: boolean) => {
      if (done) return
      done = true
      const name = input.value.trim()
      input.classList.remove('vs-rename')
      if (keep && name && name !== v.name) void this.run(() => this.work.renameVersion(v, name))
      else this.fill()
    }
    const input = el('input', {
      type: 'text',
      class: 'vs-rename',
      'data-key': v.id,
      'aria-label': 'Name of the version',
      value: v.why === 'auto' ? '' : v.name,
      placeholder: v.name,
      onblur: () => end(true),
      onkeydown: (e: KeyboardEvent) => {
        if (e.key === 'Enter') end(true)
        if (e.key === 'Escape') {
          e.stopPropagation()
          end(false)
        }
      },
    })
    head.replaceWith(input)
    input.focus()
  }

  private async drop(v: Version) {
    await this.run(async () => {
      const back = await this.work.dropVersion(v)
      this.open = null
      const place = this.box?.querySelector('.vs-now')
      place?.prepend(
        el(
          'p',
          { class: 'vs-gone' },
          'The version ',
          el('b', {}, v.name),
          ' is removed. ',
          el('button', { type: 'button', onclick: () => void this.run(back) }, 'Undo'),
        ),
      )
      this.box?.querySelector<HTMLElement>('.vs-now button')?.focus()
    })
  }

  /** Compare each version with the one before it. The result stays in the store. */
  private async sums(turn: number) {
    const { work, list, box } = this
    const atlases = new Map<string, Atlas>()
    const read = async (id: string) => {
      const had = atlases.get(id)
      if (had) return had
      const body = await work.body(id)
      if (!body) return null
      const { baseline: _, ...model } = body
      const atlas = whole(model)
      atlases.set(id, atlas)
      return atlas
    }
    const put = (key: string, id: string, words: string) => {
      const e = box?.querySelector('[data-' + key + '="' + CSS.escape(id) + '"]')
      if (e) e.textContent = words
    }
    try {
      if (list[0]) {
        const last = await read(list[0].id)
        if (turn !== this.turn) return
        if (last) {
          const words = inWords(last.input, work.model, difference(last, whole(work.model)))
          put(
            'since',
            list[0].id,
            words === 'No changes'
              ? 'Nothing changed after ' + nameOf(list[0]) + '.'
              : 'Since ' + nameOf(list[0]) + ': ' + words + '.',
          )
        }
      }
      if (this.open) await this.details(await read(this.open), this.open, turn)
      for (const [i, v] of list.entries()) {
        const since = list[i + 1]
        const id = since?.id ?? ''
        if (v.sum?.since === id) continue
        await idle()
        if (turn !== this.turn) return
        const [old, now] = [since && (await read(since.id)), since && (await read(v.id))]
        const words = !since
          ? await this.size(v)
          : old && now
            ? inWords(old.input, now.input, difference(old, now))
            : 'Atlas cannot read this version'
        if (since) atlases.delete(v.id)
        v.sum = { since: id, text: words }
        put('sum', v.id, words)
        const stored = await store.get<Version>('versions', v.id)
        if (stored) await store.put([['versions', v.id, { ...stored, sum: v.sum }]])
      }
    } catch {
      // A model that cannot be compared has no text. The version itself still works.
    }
  }

  /** The size of the oldest version, in the words of all texts. */
  private async size(v: Version) {
    const body = await this.work.body(v.id)
    return body ? sizeOf(body, this.work.card?.root).words : 'Atlas cannot read this version'
  }

  private async details(version: Atlas | null, id: string, turn: number) {
    if (turn !== this.turn) return
    const place = this.box?.querySelector('[data-lines="' + CSS.escape(id) + '"]')
    if (!place) return
    if (!version) return place.replaceChildren(el('p', {}, 'Atlas cannot read this version.'))
    const d = difference(version, whole(this.work.model))
    const words = inWords(version.input, this.work.model, d)
    const most = 12
    place.replaceChildren(
      el(
        'p',
        {},
        words === 'No changes' ? 'Now it is the same.' : 'From this version to now: ' + words + '.',
      ),
      el(
        'ul',
        {},
        ...d.lines
          .slice(0, most)
          .map(({ id, text }) =>
            el(
              'li',
              {},
              id
                ? el('button', { type: 'button', class: 'link', onclick: () => this.page.select(id) }, text)
                : text,
            ),
          ),
      ),
      ...(d.lines.length > most
        ? [el('p', {}, 'And ' + (d.lines.length - most).toLocaleString('en-GB') + ' more.')]
        : []),
    )
  }
}

/** The name in a sentence. An automatic version has no name of the user, so it gets its time. */
export const nameOf = (v: Version) =>
  v.why === 'named' ? '“' + v.name + '”' : '“' + v.name + '” (' + when(v.at) + ')'

const idle = () =>
  new Promise<void>((done) =>
    'requestIdleCallback' in window
      ? requestIdleCallback(() => done(), { timeout: 400 })
      : setTimeout(done, 20),
  )
