import { embedFonts, templateLook, toPng } from '@trohde/capviz'
import type {
  Care,
  DeckSlide,
  Page,
  PageKit,
  PageOptions,
  SavedDeck,
  SlideReview,
} from '@trohde/capviz/answers'
import { el, get, hush, light, plural, put, save, toast } from './dom.js'
import { actions, fileScene } from './share.js'
import type { Shared } from './share.js'
import { painted, slideNow } from './slides.js'
import type { Slides } from './slides.js'
import { answers } from './stage.js'
import type { Stage } from './stage.js'

const pptx = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
const fileName = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80) || 'capviz'
/** What went wrong, for a person. CapViz writes its own faults for people, and those have a code. */
const whole = (e: unknown) => {
  const text = e instanceof Error ? e.message : String(e)
  return (e as { code?: unknown }).code ? text : 'Atlas could not make the file. ' + text
}

// The template of the company -----------------------------------------------------------------------

/** The PowerPoint file of the user, whose layouts, colours and fonts each slide takes. */
interface OwnTemplate {
  name: string
  bytes: Uint8Array
  /** What a person must know about this file. */
  notes: readonly string[]
}

/**
 * The template has its own small database in the browser. It belongs to no model, and the database of the models has
 * a fixed list of tables.
 */
class TemplateStore {
  /** `null`: there is none. `undefined`: Atlas did not look yet. */
  private kept: OwnTemplate | null | undefined
  /** False when the browser refuses to store. Then the file is here until the page closes. */
  lasting = true
  private readonly hearers = new Set<() => void>()

  on(f: () => void) {
    this.hearers.add(f)
  }
  private run(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest): Promise<unknown> {
    return new Promise((done) => {
      const refuse = () => {
        this.lasting = false
        done(undefined)
      }
      try {
        const r = indexedDB.open('capviz-atlas-files', 1)
        r.onupgradeneeded = () => r.result.createObjectStore('files')
        r.onerror = r.onblocked = refuse
        r.onsuccess = () => {
          const db = r.result
          const change = db.transaction('files', mode)
          const request = work(change.objectStore('files'))
          change.oncomplete = () => {
            db.close()
            done(request.result)
          }
          change.onerror = change.onabort = refuse
        }
      } catch {
        refuse()
      }
    })
  }
  async get(): Promise<OwnTemplate | null> {
    if (this.kept !== undefined) return this.kept
    const found = await this.run('readonly', (s) => s.get('template'))
    return (this.kept ??= (found as OwnTemplate | undefined) ?? null)
  }
  async set(value: OwnTemplate | null) {
    this.kept = value
    await this.run('readwrite', (s) => (value ? s.put(value, 'template') : s.delete('template')))
    for (const f of this.hearers) f()
  }
}
const template = new TemplateStore()

/** The place for a picture in the template of the user. Without a template, the plan takes the slides of CapViz. */
export async function templatePaper() {
  const now = await template.get()
  if (!now) return undefined
  const { picture, theme } = await templateLook(now.bytes)
  return { ...picture, theme }
}

/** Read the file one time, so that a person hears at once when it does not work. */
async function take(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const { notes } = await templateLook(bytes)
  await template.set({ name: file.name, bytes, notes })
}

/** The dialog about the template: choose it, see where it is, and remove it. */
async function chooseTemplate(problem = '') {
  const now = await template.get()
  const dialog = get<HTMLDialogElement>('send')
  const input = el('input', {
    type: 'file',
    accept: '.pptx,.potx,' + pptx,
    hidden: true,
    onchange: () => {
      const file = input.files?.[0]
      if (!file) return
      void take(file).then(
        // A person can close the dialog while Atlas reads the file.
        () => (dialog.open ? chooseTemplate() : toast(`Each slide has the layouts of ${file.name} now`)),
        (error: unknown) => chooseTemplate(`Atlas cannot use ${file.name}. ${whole(error)}`),
      )
    },
  })
  const choose = (text: string, kind: string) =>
    el('button', { type: 'button', class: kind, onclick: () => input.click() }, text)
  fill(
    dialog,
    'Your PowerPoint template',
    ...(now
      ? [
          el('p', { class: 'send-file' }, el('b', {}, now.name)),
          el(
            'p',
            {},
            'Each slide and each deck from Atlas now has the layouts, the colours and the fonts of this file.',
          ),
          ...now.notes.map((n) => el('p', { class: 'send-care' }, n)),
        ]
      : [
          el(
            'p',
            {},
            'Choose a presentation or a template of your company one time. After that, each slide from Atlas has its layouts, its colours and its fonts.',
          ),
        ]),
    problem && el('p', { class: 'send-care', role: 'alert' }, problem),
    el(
      'p',
      { class: 'send-hush' },
      template.lasting
        ? 'The file stays in this browser, on this computer. Nobody else gets it. You can remove it here.'
        : 'This browser does not store files, so choose the file again after you close this page. Nobody else gets it.',
    ),
    input,
    el(
      'div',
      { class: 'send-act' },
      now
        ? [
            el('button', { type: 'button', class: 'solid', onclick: () => dialog.close() }, 'Done'),
            choose('Choose another file', ''),
            el(
              'button',
              {
                type: 'button',
                onclick: () => {
                  void template.set(null).then(() => {
                    dialog.close()
                    toast('Atlas removed the template. The slides have the design of CapViz again')
                  })
                },
              },
              'Remove',
            ),
          ]
        : choose('Choose the file', 'solid'),
    ),
  )
}

/** One line that tells which design the slides get, and lets a person change it. */
export function templateLine(box: HTMLElement) {
  const write = async () => {
    const now = await template.get()
    box.replaceChildren(
      now ? 'In your template ' : 'PowerPoint has the design of CapViz. ',
      el(
        'button',
        { type: 'button', class: 'plain', onclick: () => void chooseTemplate() },
        now ? now.name : 'Use our template',
      ),
    )
  }
  if (!box.dataset.live) template.on(() => void write())
  box.dataset.live = 'true'
  void write()
}

// PowerPoint --------------------------------------------------------------------------------------

async function presentation(
  stage: Stage,
  deck: SavedDeck,
  cover: boolean,
  onProgress?: (part: number, title: string) => void,
) {
  const [{ deckBytes }, own] = await Promise.all([answers(), template.get()])
  return deckBytes(deck, stage.atlas, {
    cover,
    ...(cover ? {} : { summary: false }),
    picture: get<HTMLInputElement>('share-shapes').checked ? 'shapes' : 'svg',
    // A template has its own colours. Without one, the slides are as light or as dark as Atlas.
    ...(own ? { template: own.bytes } : { theme: stage.dark ? ('dark' as const) : ('light' as const) }),
    onProgress: onProgress && ((done, total, title) => onProgress(done / total, title)),
  })
}
const saveSlides = (name: string, bytes: Uint8Array) =>
  save(fileName(name) + '.pptx', new Blob([bytes as Uint8Array<ArrayBuffer>], { type: pptx }))

async function screenDeck(stage: Stage) {
  const paper = await templatePaper()
  const now = await slideNow(stage, paper)
  if (!now) throw Object.assign(new Error('This view needs more data'), { code: 'no-picture' })
  const deck: SavedDeck = { version: 1, title: now.slide.headline, slides: [now.slide] }
  return { ...now, deck }
}

/** Tell that the slide has another level than the screen, before the file is there. True: make the slide. */
function accept(stage: Stage, slide: DeckSlide, { says, level }: Care): Promise<boolean> {
  const dialog = get<HTMLDialogElement>('send')
  return new Promise((done) => {
    let make = false
    const end = () => {
      dialog.close()
    }
    dialog.addEventListener('close', () => done(make), { once: true })
    fill(
      dialog,
      `This slide shows level ${level}`,
      el('p', { role: 'status' }, says),
      el('p', {}, 'The headline is about that level too.'),
      el(
        'div',
        { class: 'send-act' },
        el(
          'button',
          {
            type: 'button',
            class: 'solid',
            onclick: () => {
              make = true
              end()
            },
          },
          'Make the slide',
        ),
        el(
          'button',
          {
            type: 'button',
            onclick: () => {
              end()
              const { id: _, headline: _h, own: _o, nth: _n, ...look } = slide
              stage.show({ ...look, detail: level })
            },
          },
          `Show level ${level} on the screen`,
        ),
      ),
    )
  })
}

/** The picture on the screen as one slide. The title of the slide is the headline. */
async function slideFile(stage: Stage) {
  toast('Making the slide', true)
  await painted()
  const { deck, slide, care } = await screenDeck(stage)
  // With no better level there is nothing to choose, so a sentence is enough.
  if (care && !care.level) toast('Making the slide. ' + care.says, true)
  else if (care) {
    hush()
    if (!(await accept(stage, slide, care))) return
    toast('Making the slide', true)
  }
  if (care) await painted()
  const bytes = await presentation(stage, deck, false)
  saveSlides(stage.atlas.name + ' ' + (stage.scene?.view.title ?? ''), bytes)
  toast('The PowerPoint file is ready.' + (care && !care.level ? ' ' + care.says : ''))
}

const inWords = (list: readonly string[]) => list.join(', ').replace(/, ([^,]+)$/, ' and $1')
/**
 * What is different in the file when a template has less room than the slides on the screen. A picture can take a higher
 * level there, and its title is then another one, so the person must hear it.
 */
async function inTemplate({ atlas }: Stage, { slides }: SavedDeck): Promise<string> {
  const paper = await templatePaper()
  if (!paper) return ''
  const { careOf, pictureOf } = await answers()
  const cares = slides.flatMap((slide) => {
    try {
      const care = careOf(atlas, slide, paper)
      if (!care || care.says === careOf(atlas, slide)?.says) return []
      return [{ name: pictureOf(atlas, slide, paper).scene.view.title, higher: care.level !== undefined }]
    } catch {
      // A slide without a picture is not in the file, and the deck tells it.
      return []
    }
  })
  const pick = (higher: boolean) => [
    ...new Set(cares.filter((c) => c.higher === higher).map((c) => c.name)),
  ]
  const [higher, small] = [pick(true), pick(false)]
  return [
    higher.length &&
      `. In your template, ${inWords(higher)} ${higher.length > 1 ? 'show' : 'shows'} a higher level with its own title, because all names must fit`,
    small.length && `. Look at ${inWords(small)}: some names are small, cut or missing`,
  ]
    .filter(Boolean)
    .join('')
}

let busy = false
/** The deck as a PowerPoint file. */
export async function deckFile(stage: Stage, slides: Slides) {
  const { deck } = slides
  if (!deck || busy) return
  busy = true
  try {
    toast('Making the presentation', true)
    await painted()
    const bytes = await presentation(stage, deck, true, (part) =>
      toast(`Making the presentation, ${Math.round(100 * part)}%`, true),
    )
    saveSlides(deck.title || stage.atlas.name, bytes)
    const gone = slides.news.filter((r) => r.state === 'gone').length
    toast(
      'The PowerPoint file is ready' +
        (gone ? `. It has no page for ${plural(gone, 'slide')} without a picture` : '') +
        (await inTemplate(stage, deck)),
    )
  } catch (error) {
    toast(whole(error))
  } finally {
    busy = false
  }
}

// A picture for another program ---------------------------------------------------------------------

let fonts: Promise<string> | undefined
async function copyPicture({ atlas, handle, options }: Shared) {
  const scene = fileScene(atlas, handle.scene, options)
  if (!scene) return toast('This view needs more data')
  const other =
    'This browser does not permit it. Use Picture as PNG in this menu, and put the file in your document'
  if (!('ClipboardItem' in window) || !navigator.clipboard?.write) return toast(other)
  const picture = (async () =>
    toPng(scene, { css: await (fonts ??= embedFonts('../fonts/fonts.css')), scale: 2 }))()
  picture.catch(() => undefined)
  try {
    // The browser permits a copy only just after a click, so it gets the picture as a promise.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })])
    toast('The picture is on the clipboard. Paste it in PowerPoint, Teams or an email')
  } catch {
    toast(other)
  }
}

// A page to send ------------------------------------------------------------------------------------

let kit: Promise<PageKit> | undefined
/** The parts of a page that works alone. They are large, so Atlas loads them when a person asks for a page. */
function pageKit(): Promise<PageKit> {
  kit ??= fetch(new URL('../lib/page-kit.json', document.baseURI)).then((r) => {
    if (!r.ok)
      throw new Error('Atlas could not load the parts of the page. Look at your connection, and try again')
    return r.json() as Promise<PageKit>
  })
  // After a fault, the next click tries it again.
  kit.catch(() => (kit = undefined))
  return kit
}

const size = (bytes: number) =>
  bytes < 950_000 ? Math.round(bytes / 1000) + ' KB' : (bytes / 1e6).toFixed(1) + ' MB'

/** What is in the file of a page: only a list, only the data of the pictures, or all. */
type Share = NonNullable<PageOptions['share']>
/** Make one file that a person can open without Atlas. The dialog tells what is in it before it is saved. */
export async function sendPage(stage: Stage, deck: SavedDeck | null) {
  const dialog = get<HTMLDialogElement>('send')
  const { atlas } = stage
  const screen = deck ? null : await screenDeck(stage)
  const content: SavedDeck = deck ?? { ...screen!.deck, title: atlas.name }
  // The picture of a short list can have a file of its own, without the names and the values of all others.
  const { isOnly, pictureOf } = await answers()
  const [one, ...more] = content.slides
  const found = one && !more.length && one.where !== undefined ? pictureOf(atlas, one).found : undefined
  const listed = found && isOnly(one, found) ? found.ids.length : 0
  const made = new Map<string, Promise<Page>>()
  let reviews: SlideReview[] | undefined
  let share: Share = listed ? 'only' : 'shown'
  let turn = 0

  const says = el('div', { class: 'send-says', role: 'status' })
  const go = el('button', { type: 'button', class: 'solid', disabled: true }, 'Save the page')
  const pageOf = (kind: Share) => {
    let page = made.get(kind)
    if (!page) {
      page = (async () => {
        const [{ deckPage, refreshDeck, reviewDeck }, parts] = await Promise.all([answers(), pageKit()])
        await painted()
        // The deck can be from before a change of the data. The page has the headlines of now, as PowerPoint does.
        reviews ??= deck ? reviewDeck(deck, atlas) : []
        const now = deck ? refreshDeck(deck, atlas, reviews) : content
        return deckPage(parts, atlas, now, { share: kind, theme: stage.dark ? 'dark' : 'light' })
      })()
      page.catch(() => made.delete(kind))
      made.set(kind, page)
    }
    return page
  }
  const look = async () => {
    const mine = ++turn
    go.disabled = true
    says.replaceChildren(el('p', {}, 'Atlas looks at the data for the page.'))
    try {
      const { html, holds, left } = await pageOf(share)
      if (mine !== turn) return
      const own = (reviews ?? []).filter((r) => r.state === 'false' || r.state === 'look')
      go.disabled = false
      go.textContent = `Save the page, ${size(new Blob([html]).size)}`
      put(
        says,
        el('p', {}, holds.says),
        holds.left.length > 0 &&
          el('p', { class: 'send-hush' }, 'Not in the file: ' + names(holds.left) + '.'),
        share === 'all' &&
          el('p', { class: 'send-care' }, 'Each person who has the file can read all of it.'),
        own.length > 0 &&
          el(
            'p',
            { class: 'send-care' },
            `${plural(own.length, 'slide')} with your own headline ${own.length === 1 ? 'needs' : 'need'} a look, because the data is not the same as before. Look at the marks in the deck before you send the page.`,
          ),
        left.length > 0 &&
          el(
            'p',
            { class: 'send-care' },
            `The page leaves out ${plural(left.length, 'slide')}: ${left[0].because}`,
          ),
      )
    } catch (error) {
      if (mine === turn) says.replaceChildren(el('p', { class: 'send-care' }, whole(error)))
    }
  }
  const choice = (kind: Share, title: string, more: string) =>
    el(
      'label',
      {},
      el('input', {
        type: 'radio',
        name: 'send-share',
        value: kind,
        checked: kind === share,
        onchange: () => {
          share = kind
          void look()
        },
      }),
      el('span', {}, el('b', {}, title), more),
    )
  go.addEventListener('click', () => {
    void pageOf(share).then(({ html }) => {
      save(
        fileName(deck ? deck.title || atlas.name : `${atlas.name} ${stage.scene?.view.title ?? ''}`) +
          '.html',
        new Blob([html], { type: 'text/html' }),
      )
      dialog.close()
      toast('The page is ready. Attach the file to an email')
    })
  })
  const pictures = plural(content.slides.length, 'picture')
  fill(
    dialog,
    'A page to send',
    el(
      'p',
      {},
      deck
        ? `One file with all headlines and ${pictures} of this deck. `
        : 'One file with the picture on the screen and its headline. ',
      'A person opens it in a browser, points at a capability, and sees its values. It needs no account and no network.',
    ),
    el(
      'fieldset',
      {},
      el('legend', {}, 'What is in the file'),
      listed > 0 &&
        choice(
          'only',
          listed === 1
            ? 'Only this capability'
            : `Only these ${plural(listed, 'capability', 'capabilities')}`,
          'The names and the values of all others stay with you.',
        ),
      choice(
        'shown',
        // The names of the others are in this file too, so for a list it is not "only".
        listed ? 'All capabilities' : deck ? 'Only what the slides show' : 'Only what the picture shows',
        listed ? 'With the columns that the picture shows.' : 'The other columns stay with you.',
      ),
      choice('all', 'All of the model', 'With each column, the links and the earlier version.'),
    ),
    says,
    el(
      'p',
      { class: 'send-hush' },
      'Send the file as an attachment. From Teams or SharePoint, a person downloads it first, and then opens it.',
    ),
    el(
      'div',
      { class: 'send-act' },
      go,
      el('button', { type: 'button', onclick: () => dialog.close() }, 'Cancel'),
    ),
  )
  await look()
}

/** The first names of a list. All of them can be more than twenty. */
const names = (list: readonly string[]) =>
  list.slice(0, 8).join(', ') + (list.length > 8 ? ` and ${list.length - 8} more` : '')

type Part = Parameters<typeof el>[2]
function fill(dialog: HTMLDialogElement, title: string, ...parts: Part[]) {
  put(
    dialog,
    el('h2', { id: 'send-title' }, title),
    ...parts,
    el(
      'button',
      { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => dialog.close() },
      '×',
    ),
  )
  if (dialog.open) return
  // The menu closes below the dialog, and a hidden button cannot get the focus back. The button of the menu can.
  const menu = get('share')
  if (menu.matches(':popover-open')) {
    menu.hidePopover()
    get('share-open').focus({ preventScroll: true })
  }
  dialog.showModal()
}

// The menu ----------------------------------------------------------------------------------------

/** The files in the menu Export that belong to the picture on the screen. */
export function sending(stage: Stage) {
  light(get<HTMLDialogElement>('send'))
  actions.copy = copyPicture
  actions.slide = () => slideFile(stage)
  actions.page = () => sendPage(stage, null)
  actions.template = () => chooseTemplate()
  templateLine(get('share-template'))
}
