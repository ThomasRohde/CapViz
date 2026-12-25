import { createAtlas, draw, toSvg } from '@trohde/capviz'
import type { ModelInput } from '@trohde/capviz'
import { el, get, plural } from './dom.js'
import { samples } from './samples.js'
import type { SharedFiles } from './shared-file.js'
import { Start } from './start.js'
import type { Origin } from './start.js'
import { binDays, cards, erase, store } from './store.js'
import type { Card } from './store.js'
import { bytes, when } from './time.js'
import { loadSample } from './work.js'
import type { Work } from './work.js'

/** What the page around the models does. */
export interface ShelfPage {
  /** Open a model of this browser, or a sample. */
  open(id: string): Promise<void>
  /** A new model from the start page is there. Open it in the editor. */
  start(model: ModelInput, origin: Origin): Promise<void>
  dark(): boolean
}

interface Picture {
  id: string
  /** One drawing for each theme, with the time of the model that it shows. */
  light?: { at: number; svg: string }
  dark?: { at: number; svg: string }
}
/** A higher number makes the pictures of the samples again. */
const pictures = 1
/** With more models than this, the page has a search. */
const many = 8

const idle = () =>
  new Promise<void>((done) =>
    'requestIdleCallback' in window
      ? requestIdleCallback(() => done(), { timeout: 1500 })
      : setTimeout(done, 40),
  )

/** All models: those of the user, the samples, and the way to a new one. */
export class Shelf {
  private readonly dialog = get<HTMLDialogElement>('shelf')
  private readonly start: Start
  private readonly menu = el('div', {
    class: 'menu sh-menu',
    popover: 'auto',
    'aria-label': 'What to do with the model',
  })
  private readonly said = el('p', { class: 'sh-said', role: 'status' })
  private mine: Card[] = []
  private links: Awaited<ReturnType<SharedFiles['links']>> = new Map()
  private words = ''
  private turn = 0
  private page: 'models' | 'start' = 'models'
  /** The drawings on the page, as addresses. */
  private readonly urls = new Map<string, { at: number; dark: boolean; url: string }>()

  constructor(
    private readonly work: Work,
    private readonly files: SharedFiles,
    private readonly act: ShelfPage,
  ) {
    this.start = new Start(act.dark, async (model, origin) => {
      await act.start(model, origin)
      this.dialog.close()
    })
    this.dialog.addEventListener('cancel', (e) => {
      if (e.target !== this.dialog || this.page !== 'start') return
      // From the start page, Escape goes one step back.
      e.preventDefault()
      void this.show()
    })
    this.dialog.addEventListener('keydown', (e) => this.keys(e))
    // Another tab can add or change a model.
    store.hear(() => this.dialog.open && this.page === 'models' && void this.refresh())
    files.watch(() => this.dialog.open && this.page === 'models' && void this.refresh())
  }

  async show() {
    await this.work.flush()
    this.page = 'models'
    this.words = ''
    this.said.replaceChildren()
    await this.read()
    this.draw()
    if (!this.dialog.open) this.dialog.showModal()
    const first =
      this.dialog.querySelector<HTMLElement>('.sh-open[aria-current]') ??
      this.dialog.querySelector<HTMLElement>('.sh-open, .sh-way')
    first?.focus({ preventScroll: true })
    this.dialog.scrollTop = 0
  }
  /** The page for a new model. */
  new(way?: 'example' | 'list' | 'empty') {
    this.page = 'start'
    this.dialog.replaceChildren(
      el(
        'div',
        { class: 'sh-head' },
        el('button', { type: 'button', class: 'sh-back', onclick: () => void this.show() }, 'All models'),
        el('h2', { id: 'shelf-title' }, 'Start a new model'),
        el('span', { class: 'grow' }),
        this.x(),
      ),
      this.start.box,
    )
    if (!this.dialog.open) this.dialog.showModal()
    this.start.show(way)
    this.start.focus()
    this.dialog.scrollTop = 0
  }

  private async read() {
    try {
      ;[this.mine, this.links] = await Promise.all([cards(), this.files.links()])
    } catch {
      this.mine = []
    }
    // A sample that just became a model can be only on the screen.
    const { card } = this.work
    if (card && !card.gone && !this.mine.some((c) => c.id === card.id)) this.mine.unshift(card)
  }
  private async refresh() {
    const at = (document.activeElement as HTMLElement | null)?.dataset.key
    if (this.dialog.querySelector('.sh-rename')) return
    await this.read()
    this.draw()
    if (at) this.dialog.querySelector<HTMLElement>('[data-key="' + CSS.escape(at) + '"]')?.focus()
  }

  private x() {
    return el(
      'button',
      { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => this.dialog.close() },
      '×',
    )
  }

  // The models --------------------------------------------------------------------------------------

  private draw() {
    const { mine } = this
    const search =
      mine.length > many &&
      el('input', {
        type: 'search',
        class: 'sh-find',
        'aria-label': 'Find a model',
        placeholder: 'Find a model',
        value: this.words,
        oninput: (e: Event) => {
          this.words = (e.target as HTMLInputElement).value
          this.fill()
        },
      })
    this.dialog.replaceChildren(
      el(
        'div',
        { class: 'sh-head' },
        el('h2', { id: 'shelf-title' }, 'Models'),
        search,
        el('span', { class: 'grow' }),
        el('button', { type: 'button', 'data-key': 'file', onclick: () => this.file() }, 'Open a file'),
        el(
          'button',
          { type: 'button', class: 'solid', 'data-key': 'new', onclick: () => this.new() },
          'Start a new model',
        ),
        this.x(),
      ),
      this.said,
      mine.length ? el('div', { class: 'sh-mine' }) : this.welcome(),
      el('div', { class: 'sh-safe' }),
      el('div', { class: 'sh-bin' }),
      el('h3', { class: 'sh-samples' }, 'Samples'),
      el(
        'p',
        { class: 'sh-hint' },
        'Invented models to look at. Your first change makes a copy that is yours, and the sample stays.',
      ),
      el(
        'div',
        { class: 'sh-row small', role: 'list' },
        ...samples.map((s) =>
          el('div', { class: 'sh-card', role: 'listitem' }, this.opener(s.id, s.name, '')),
        ),
      ),
      this.menu,
    )
    this.fill()
    void this.safe()
    void this.bin()
    void this.paint()
  }

  private fill() {
    const box = this.dialog.querySelector('.sh-mine')
    if (!box) return
    const plain = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    const list = this.mine.filter((c) => plain(c.name).includes(plain(this.words.trim())))
    box.replaceChildren(
      el('h3', {}, 'Your models'),
      list.length
        ? el('div', { class: 'sh-row', role: 'list' }, ...list.map((c) => this.card(c)))
        : el('p', { class: 'sh-hint' }, 'No model has this name.'),
    )
    this.place()
  }

  private opener(id: string, name: string, about: string) {
    const known = this.urls.get(id)
    return el(
      'button',
      {
        type: 'button',
        class: 'sh-open',
        'data-model': id,
        'data-key': id,
        'aria-current': id === this.work.id ? 'true' : undefined,
        'aria-label': name + (about ? ', ' + about : ''),
        onclick: () => void this.opens(id),
      },
      el('span', { class: 'sh-shot' }, el('img', { 'data-shot': id, alt: '', src: known?.url })),
      el('strong', {}, name),
    )
  }

  private card(c: Card) {
    const size =
      plural(c.count, 'capability', 'capabilities') + (c.levels ? ' on ' + plural(c.levels, 'level') : '')
    const changed = 'Changed ' + when(c.changed)
    const from = this.from(c)
    return el(
      'div',
      { class: 'sh-card', role: 'listitem', 'data-card': c.id },
      this.opener(c.id, c.name, size + ', ' + changed),
      el('span', {}, size),
      el('span', {}, changed + (c.id === this.work.id ? '. On the screen now' : '')),
      from && el('span', {}, from),
      el(
        'button',
        {
          type: 'button',
          class: 'sh-more',
          'aria-label': 'More for ' + c.name,
          'aria-haspopup': 'menu',
          'data-key': c.id + '-more',
          onclick: (e: Event) => this.options(c, e.currentTarget as HTMLElement),
        },
        '⋯',
      ),
    )
  }

  /** Where a model comes from, or where it lives. */
  private from(c: Card) {
    const link = this.links.get(c.id)
    if (link?.live) return 'Lives in the file ' + link.name
    const o = c.origin
    if (!o) return ''
    if (o.kind === 'copy' && o.model) return 'A copy of ' + o.model
    if (o.kind === 'version' && o.model) return 'From a version of ' + o.model
    if (o.kind === 'example' && o.sample) return 'Names from the example ' + o.sample
    if (o.sample) return 'From the sample ' + o.sample
    if (o.file) return 'From ' + o.file
    return o.kind === 'list' ? 'From a list' : o.kind === 'empty' ? 'Started empty' : ''
  }

  private async opens(id: string) {
    this.dialog.close()
    if (id !== this.work.id) await this.act.open(id)
  }
  private file() {
    const before = this.work.id
    void this.files.open()?.then(() => {
      // A model of Atlas opens by itself. Another file goes to its own dialog.
      if (this.work.id !== before || get<HTMLDialogElement>('own').open) this.dialog.close()
      else if (this.files.said) this.say(this.files.said)
      this.files.said = ''
    })
  }

  /** Say what happened, with a way back. */
  private say(text: string, back?: () => Promise<void>) {
    this.said.replaceChildren(
      text,
      ...(back
        ? [
            ' ',
            el(
              'button',
              {
                type: 'button',
                onclick: async () => {
                  this.said.replaceChildren()
                  await back()
                },
              },
              'Undo',
            ),
          ]
        : []),
    )
    this.said.scrollIntoView({ block: 'nearest' })
  }

  // One model ---------------------------------------------------------------------------------------

  private options(c: Card, by: HTMLElement) {
    const link = this.links.get(c.id)
    const { files } = this
    const item = (label: string, run: () => unknown) =>
      el(
        'button',
        {
          type: 'button',
          role: 'menuitem',
          onclick: () => {
            this.menu.hidePopover()
            by.focus()
            void run()
          },
        },
        label,
      )
    this.menu.setAttribute('role', 'menu')
    this.menu.replaceChildren(
      item('Open', () => this.opens(c.id)),
      item('Rename', () => this.rename(c)),
      item('Make a copy', () => this.copy(c)),
      el('hr'),
      ...(link?.live
        ? [
            item('Stop using the file ' + link.name, async () => {
              await files.letGo(c.id)
              this.say(link.name + ' stays where it is. Atlas does not write to it any more.')
              await this.refresh()
            }),
          ]
        : files.live
          ? [item('Keep this model in a file', () => this.keepIn(c))]
          : []),
      item(
        files.live ? 'Download a file with all versions' : 'Download the file for another computer',
        () => files.download(c.id),
      ),
      el('hr'),
      item('Put in the bin', () => this.drop(c)),
    )
    // Under the button, but always inside the window.
    this.menu.showPopover()
    const at = by.getBoundingClientRect()
    const { offsetWidth: w, offsetHeight: h } = this.menu
    this.menu.style.inset = 'auto'
    this.menu.style.left = Math.max(8, Math.min(at.right - w, innerWidth - w - 8)) + 'px'
    this.menu.style.top =
      (at.bottom + h + 8 > innerHeight ? Math.max(8, at.top - h - 4) : at.bottom + 4) + 'px'
    this.menu.querySelector('button')?.focus()
  }

  private async keepIn(c: Card) {
    if (await this.files.keepIn(c.id)) await this.refresh()
  }
  private rename(c: Card) {
    const card = this.dialog.querySelector<HTMLElement>('[data-card="' + CSS.escape(c.id) + '"]')
    const title = card?.querySelector('strong')
    if (!card || !title) return
    let done = false
    const end = async (keep: boolean) => {
      if (done) return
      done = true
      const name = input.value.trim()
      input.remove()
      title.hidden = false
      if (keep && name && name !== c.name) {
        const old = c.name
        await this.work.rename(c.id, name)
        this.say('The new name is ' + name + '.', async () => {
          await this.work.rename(c.id, old)
          await this.refresh()
        })
      }
      await this.refresh()
      card.isConnected || this.focus(c.id)
    }
    const input = el('input', {
      type: 'text',
      class: 'sh-rename',
      'aria-label': 'New name for ' + c.name,
      value: c.name,
      maxlength: 120,
      onblur: () => void end(true),
      onkeydown: (e: KeyboardEvent) => {
        e.stopPropagation()
        if (e.key === 'Enter') void end(true).then(() => this.focus(c.id))
        if (e.key === 'Escape') {
          e.preventDefault()
          void end(false).then(() => this.focus(c.id))
        }
      },
    })
    title.hidden = true
    card.querySelector('.sh-open')!.after(input)
    input.focus()
    input.select()
  }
  private focus(id: string) {
    this.dialog.querySelector<HTMLElement>('.sh-open[data-model="' + CSS.escape(id) + '"]')?.focus()
  }

  private async copy(c: Card) {
    try {
      const made = await this.work.copy(c.id)
      await this.refresh()
      this.say('The copy has the name ' + made.name + '.')
      this.focus(made.id)
    } catch (error) {
      this.say(error instanceof Error ? error.message + '.' : String(error))
    }
  }

  private async drop(c: Card) {
    const open = c.id === this.work.id
    const at = this.mine.findIndex((x) => x.id === c.id)
    await this.work.bin(c.id, true)
    if (open) await this.act.open((await this.work.latest())?.id ?? samples[0].id)
    await this.refresh()
    this.say(c.name + ' is in the bin. It stays there for ' + binDays + ' days.', async () => {
      await this.work.bin(c.id, false)
      if (open) await this.act.open(c.id)
      await this.refresh()
      this.focus(c.id)
    })
    const next = this.mine[Math.min(at, this.mine.length - 1)]
    if (next) this.focus(next.id)
    else this.said.querySelector('button')?.focus()
  }

  // Below the models --------------------------------------------------------------------------------

  private welcome() {
    const way = (title: string, about: string, picture: HTMLElement, run: () => void, key: string) =>
      el(
        'button',
        { type: 'button', class: 'sh-way', 'data-key': key, onclick: run },
        picture,
        el('strong', {}, title),
        el('span', {}, about),
      )
    const list = el('span', { class: 'sh-art', 'aria-hidden': 'true' })
    for (const [depth, name] of [
      [0, 'Sales'],
      [1, 'Pricing'],
      [1, 'Quotes and orders'],
      [0, 'Operations'],
      [1, 'Planning'],
      [1, 'Delivery'],
    ] as const)
      list.append(el('i', { style: 'padding-left:' + depth * 22 + 'px' }, name))
    const sheet = el('span', { class: 'sh-art sheet', 'aria-hidden': 'true' })
    for (const cell of [
      ...['Domain', 'Capability', 'Maturity'],
      ...['Sales', 'Pricing', '3'],
      ...['Sales', 'Quotes', '2'],
      ...['Operations', 'Planning', '4'],
      ...['Operations', 'Delivery', '3'],
    ])
      sheet.append(el('i', {}, cell))
    return el(
      'section',
      { class: 'sh-first' },
      el('h3', {}, 'Make the map of your company'),
      el('p', {}, 'There are three ways to start. The data stays in this browser.'),
      el(
        'div',
        { class: 'sh-ways' },
        way(
          'Start from an example',
          'Take a map from your line of business, keep the domains that you have, and change the names.',
          el(
            'span',
            { class: 'sh-art shot', 'aria-hidden': 'true' },
            el('img', { alt: '', 'data-shot': samples[0].id, src: this.urls.get(samples[0].id)?.url }),
          ),
          () => this.new('example'),
          'way-example',
        ),
        way(
          'Start from a list',
          'Write or paste the names. The space before a name tells its level.',
          list,
          () => this.new('list'),
          'way-list',
        ),
        way(
          'Open a file',
          'An Excel workbook, a CSV file, an ArchiMate model, or a model that a colleague sent.',
          sheet,
          () => this.file(),
          'way-file',
        ),
      ),
    )
  }

  /** Where the models are, and what can happen to them. */
  private async safe() {
    const { mine, files } = this
    const box = this.dialog.querySelector('.sh-safe')
    if (!box) return
    const { promised, used, backup } = await files.safety()
    if (!box.isConnected) return
    if (!mine.length) return
    const live = mine.filter((c) => this.links.get(c.id)?.live).length
    const here = mine.length - live
    const says = !store.lasting
      ? 'This browser does not let Atlas store data, for example because the window is private. Your models go away when you close the page. Download a backup first.'
      : promised
        ? 'Your models are in this browser, on this computer. The browser promised to keep them until you delete them.'
        : 'Your models are in this browser, on this computer. The browser did not promise to keep them: it can delete them when the disk is full, or when you do not come back for some time.'
    box.replaceChildren(
      el('h3', {}, 'Are your models safe?'),
      el('p', {}, says),
      ...(live
        ? [
            el(
              'p',
              {},
              (live === 1 ? 'One model lives' : live + ' models live') +
                ' in a file too. Another computer can open the same file.',
            ),
          ]
        : []),
      ...(here && files.live
        ? [
            el(
              'p',
              {},
              'To use a model on another computer or with a colleague, select ⋯ and then Keep this model in a file. Choose a folder of OneDrive, SharePoint or Teams that is on both computers.',
            ),
          ]
        : []),
      ...(!files.live
        ? [
            el(
              'p',
              {},
              'This browser cannot write to a file by itself. To use a model on another computer, select ⋯ and download its file, and open the file there with Atlas. Chrome and Edge can keep a model in a file and write each change to it.',
            ),
          ]
        : []),
      el(
        'p',
        { class: 'sh-does' },
        el(
          'button',
          {
            type: 'button',
            'data-key': 'backup',
            onclick: async () => {
              if (await files.backup())
                this.say('The backup is in your downloads. Open it with Open a file.')
              await this.safe()
            },
          },
          'Download a backup of all models',
        ),
        store.lasting &&
          !promised &&
          el(
            'button',
            {
              type: 'button',
              'data-key': 'promise',
              onclick: async () => {
                const yes = await files.ask()
                this.say(
                  yes
                    ? 'The browser promised to keep your models.'
                    : 'The browser said no. It often says yes later, when you use Atlas more or install it. Until then, keep a backup.',
                )
                await this.safe()
              },
            },
            'Ask the browser to keep them',
          ),
        el(
          'small',
          {},
          (backup ? 'The last backup is from ' + when(backup) + '.' : 'There is no backup yet.') +
            (used ? ' Atlas uses ' + bytes(used) + ' here.' : ''),
        ),
      ),
    )
  }

  private async bin() {
    const box = this.dialog.querySelector('.sh-bin')
    const gone = await cards(true).catch(() => [])
    if (!box?.isConnected || !gone.length) return
    const open = box.querySelector('details')?.open
    box.replaceChildren(
      el(
        'details',
        { open },
        el('summary', {}, 'Bin (' + gone.length + ')'),
        el(
          'ul',
          {},
          ...gone.map((c) => {
            const row = el('li', {})
            const left = Math.max(1, Math.ceil(binDays - (Date.now() - c.gone!) / 864e5))
            const usual = () =>
              row.replaceChildren(
                el('b', {}, c.name),
                el(
                  'span',
                  {},
                  plural(c.count, 'capability', 'capabilities') + ', goes away in ' + plural(left, 'day'),
                ),
                el(
                  'button',
                  {
                    type: 'button',
                    'data-key': c.id + '-back',
                    onclick: async () => {
                      await this.work.bin(c.id, false)
                      await this.refresh()
                      this.say(c.name + ' is back.')
                      this.focus(c.id)
                    },
                  },
                  'Take it back',
                ),
                el(
                  'button',
                  {
                    type: 'button',
                    onclick: () => {
                      row.replaceChildren(
                        el('b', {}, 'Delete ' + c.name + ' with all its versions? There is no undo.'),
                        el(
                          'button',
                          {
                            type: 'button',
                            class: 'risk',
                            onclick: async () => {
                              await erase(c.id)
                              await this.refresh()
                              this.say(c.name + ' is deleted.')
                            },
                          },
                          'Delete',
                        ),
                        el('button', { type: 'button', onclick: usual }, 'Keep it in the bin'),
                      )
                      row.querySelectorAll('button')[1].focus()
                    },
                  },
                  'Delete now',
                ),
              )
            usual()
            return row
          }),
        ),
      ),
    )
  }

  // Pictures ----------------------------------------------------------------------------------------

  /** Draw the maps that are new, one at a time. The store keeps them. */
  private async paint() {
    const turn = ++this.turn
    const dark = this.act.dark()
    const theme = dark ? 'dark' : 'light'
    const jobs = [
      ...this.mine.map((c) => ({ id: c.id, at: c.changed })),
      ...samples.map((s) => ({ id: s.id, at: pictures })),
    ].filter(({ id, at }) => {
      const had = this.urls.get(id)
      return !had || had.at !== at || had.dark !== dark
    })
    const slow: typeof jobs = []
    const put = (id: string, at: number, svg: string) => {
      const old = this.urls.get(id)
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
      this.urls.set(id, { at, dark, url })
      for (const img of this.dialog.querySelectorAll<HTMLImageElement>('img[data-shot]'))
        if (img.dataset.shot === id) img.src = url
      if (old) URL.revokeObjectURL(old.url)
    }
    for (const job of jobs) {
      const had = await store.get<Picture>('pictures', job.id).catch(() => undefined)
      if (turn !== this.turn) return
      if (had?.[theme]?.at === job.at) put(job.id, job.at, had[theme].svg)
      else slow.push(job)
    }
    for (const { id, at } of slow) {
      await idle()
      if (turn !== this.turn || !this.dialog.open) return
      try {
        const model =
          id === this.work.id
            ? this.work.model
            : ((await store.get<ModelInput>('models', id)) ?? (await loadSample(id)))
        const root = this.mine.find((c) => c.id === id)?.root
        const scene = draw(createAtlas(model, { root }), 'map', {
          width: 640,
          height: 400,
          legend: false,
          theme,
        })
        const svg = toSvg(scene)
        put(id, at, svg)
        const had = await store.get<Picture>('pictures', id)
        await store.put([['pictures', id, { ...had, id, [theme]: { at, svg } }]])
      } catch {
        // A model without a picture still opens. The page shows its name.
      }
    }
  }

  // Keys --------------------------------------------------------------------------------------------

  /** Only one model is a stop for the Tab key. The arrow keys go to the others. */
  private place(now?: HTMLElement) {
    const all = this.openers()
    const at = now ?? all.find((b) => b.hasAttribute('aria-current')) ?? all[0]
    for (const b of all) {
      const on = b === at
      b.tabIndex = on ? 0 : -1
      const more = b.parentElement?.querySelector<HTMLElement>('.sh-more')
      if (more) more.tabIndex = on ? 0 : -1
    }
  }
  private openers() {
    return [...this.dialog.querySelectorAll<HTMLElement>('.sh-open')]
  }

  private keys(e: KeyboardEvent) {
    const t = e.target as HTMLElement
    if (this.menu.contains(t)) {
      const all = [...this.menu.querySelectorAll('button')]
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
      if (!step) return
      e.preventDefault()
      return all[(all.indexOf(t as HTMLButtonElement) + step + all.length) % all.length].focus()
    }
    const find = t.classList.contains('sh-find')
    if (find && e.key !== 'ArrowDown') return
    if (!find && !t.closest('.sh-card')) return
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return
    const all = this.openers()
    const from = find ? null : t.closest('.sh-card')!.querySelector<HTMLElement>('.sh-open')!
    const at = from ? all.indexOf(from) : -1
    let next: HTMLElement | undefined
    if (!from || e.key === 'Home') next = all[0]
    else if (e.key === 'End') next = all.at(-1)
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
      next = all[at + (e.key === 'ArrowRight' ? 1 : -1)]
    else {
      // The nearest one in the next row, also when that row is a sample.
      const box = from.getBoundingClientRect()
      const down = e.key === 'ArrowDown'
      const rows = all
        .map((b) => ({ b, r: b.getBoundingClientRect() }))
        .filter(({ r }) => (down ? r.top > box.top + 8 : r.top < box.top - 8))
      const line = rows.reduce(
        (a, { r }) => (down ? Math.min(a, r.top) : Math.max(a, r.top)),
        down ? 1e9 : -1e9,
      )
      next = rows
        .filter(({ r }) => Math.abs(r.top - line) < 8)
        .sort((a, b) => Math.abs(a.r.left - box.left) - Math.abs(b.r.left - box.left))[0]?.b
    }
    if (!next) return
    e.preventDefault()
    this.place(next)
    next.focus()
  }
}
