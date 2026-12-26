import type { CapabilityNode } from '@trohde/capviz'
import { el, light } from './dom.js'
import { letters, wordsOf } from './editor-data.js'
import type { Sheet } from './editor-data.js'

/** Put a box near a point or an element, inside the window. */
function near(box: HTMLElement, at: DOMRect | { x: number; y: number }, wide = false) {
  const r = 'width' in at ? at : new DOMRect(at.x, at.y, 0, 0)
  if (wide) box.style.minWidth = r.width + 'px'
  const { offsetWidth: w, offsetHeight: h } = box
  const below = r.bottom + h + 8 <= innerHeight || r.top < h + 8
  box.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px'
  box.style.top = Math.max(8, below ? Math.min(r.bottom + 2, innerHeight - h - 8) : r.top - h - 2) + 'px'
}

export interface Item {
  label: string
  /** The keys that do the same. */
  hint?: string
  run?: () => void
  off?: boolean
  /** A line above this one. */
  line?: boolean
  on?: boolean
  /** The menu stays open, so the user can change more than one. */
  stay?: boolean
}

let down = false
/** What tells that a button went up. WebKit on Linux gives only `mouseup` for the right one. */
const ups = ['pointerup', 'mouseup', 'pointercancel', 'pointermove'] as const
addEventListener('pointerdown', () => (down = true), { capture: true, passive: true })
for (const type of ups)
  addEventListener(
    type,
    (e) => {
      if (type !== 'pointermove' || !e.buttons) down = false
    },
    { capture: true, passive: true },
  )

/**
 * Do this when no button and no finger is down. On macOS and Linux, the right button asks for the menu when it goes
 * down, and some versions of Chrome close a menu that opens before the button goes up.
 */
export function released(run: () => void) {
  if (!down) return run()
  const stop = new AbortController()
  for (const type of ups)
    addEventListener(
      type,
      () => {
        if (down) return
        stop.abort()
        setTimeout(run)
      },
      { capture: true, signal: stop.signal },
    )
}

/** A box in front of the page that closes with Escape or a click beside it. */
function pop(box: HTMLElement, at: DOMRect | { x: number; y: number }, back: () => void) {
  box.popover = 'auto'
  document.body.append(box)
  let kept = true
  box.addEventListener('toggle', (e) => {
    if ((e as ToggleEvent).newState !== 'closed') return
    const had = box.contains(document.activeElement) || document.activeElement === document.body
    box.remove()
    if (kept && had) back()
  })
  box.showPopover()
  near(box, at)
  return (focus = true) => {
    kept = focus
    if (box.isConnected) box.hidePopover()
    if (focus) back()
  }
}

/** A menu for a row, a column or a button. `back` puts the focus where it was. */
export function menu(
  label: string,
  items: readonly Item[],
  at: DOMRect | { x: number; y: number },
  back: () => void,
) {
  const box = el(
    'div',
    { class: 'menu ed-menu', role: 'menu', 'aria-label': label },
    ...items.flatMap((i) => [
      i.line && el('hr', {}),
      el(
        'button',
        {
          type: 'button',
          role: i.on === undefined ? 'menuitem' : 'menuitemcheckbox',
          'aria-checked': i.on === undefined ? undefined : String(i.on),
          'aria-disabled': i.off ? 'true' : undefined,
          tabindex: '-1',
          onclick: (e: Event) => {
            if (i.off) return
            if (!i.stay) close()
            else (e.currentTarget as HTMLElement).setAttribute('aria-checked', String((i.on = !i.on)))
            i.run?.()
          },
        },
        el('span', {}, i.label),
        i.hint && el('kbd', {}, i.hint),
      ),
    ]),
  )
  const close = pop(box, at, back)
  const all = [...box.querySelectorAll('button')]
  const to = (i: number) => all[(i + all.length) % all.length]?.focus()
  box.addEventListener('keydown', (e) => {
    const now = all.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown') to(now + 1)
    else if (e.key === 'ArrowUp') to(now < 0 ? all.length - 1 : now - 1)
    else if (e.key === 'Home') to(0)
    else if (e.key === 'End') to(all.length - 1)
    else if (e.key === 'Tab') close()
    else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey) {
      const k = letters(e.key)
      const next = [...all.slice(now + 1), ...all.slice(0, now + 1)]
      next.find((b) => letters(b.textContent ?? '').startsWith(k))?.focus()
    } else return
    e.preventDefault()
    e.stopPropagation()
  })
  // With the mouse, no item is marked before the pointer is on it. The arrows start at the first one.
  to(0)
  return box
}

/** A small form near a button. */
export function panel(label: string, content: Node, at: DOMRect, back: () => void) {
  const box = el('div', { class: 'menu ed-panel', role: 'dialog', 'aria-label': label }, content)
  const close = pop(box, at, back)
  box.querySelector<HTMLElement>('select, input, button')?.focus()
  return close
}

/** A text with its found words marked. */
export function marked(text: string, words: readonly string[]): (string | HTMLElement)[] {
  if (!words.length) return [text]
  const low = letters(text)
  // A letter with an accent can become two letters. Then the places do not agree, and nothing is marked.
  if (low.length !== text.length) return [text]
  const on = new Uint8Array(text.length)
  for (const w of words)
    for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + 1)) on.fill(1, i, i + w.length)
  const out: (string | HTMLElement)[] = []
  for (let i = 0; i < text.length; ) {
    let j = i
    while (j < text.length && on[j] === on[i]) j++
    out.push(on[i] ? el('mark', {}, text.slice(i, j)) : text.slice(i, j))
    i = j
  }
  return out
}

/** Names that fit the text in a field, in a list below it. The field keeps the focus. */
export class Suggest {
  private readonly box: HTMLElement
  private items: string[] = []
  private at = -1
  private static next = 0

  constructor(
    private readonly input: HTMLInputElement,
    private readonly list: () => readonly string[],
    /** `many`: names with a semicolon between them. `closed`: the first one that fits is chosen at once. */
    private readonly how: { many?: boolean; closed?: boolean; done?: () => void } = {},
  ) {
    const id = 'ed-list' + Suggest.next++
    this.box = el('div', { class: 'menu ed-list', id, role: 'listbox', 'aria-label': 'Suggestions' })
    this.box.popover = 'manual'
    input.setAttribute('role', 'combobox')
    input.setAttribute('aria-autocomplete', 'list')
    input.setAttribute('aria-expanded', 'false')
    input.setAttribute('aria-controls', id)
    input.addEventListener('input', () => this.show())
    input.addEventListener('blur', () => this.hide())
  }

  /** The part of the text that the user writes now. */
  private part(): [from: number, to: number, text: string] {
    const { value } = this.input
    if (!this.how.many) return [0, value.length, value.trim()]
    const at = this.input.selectionStart ?? value.length
    const from = value.lastIndexOf(';', at - 1) + 1
    const end = value.indexOf(';', at)
    return [from, end < 0 ? value.length : end, value.slice(from, end < 0 ? undefined : end).trim()]
  }
  show(all = false) {
    const [, , text] = this.part()
    const word = all ? '' : letters(text)
    const have = new Set(
      this.how.many ? this.input.value.split(';').map((s) => s.trim().toLowerCase()) : [],
    )
    have.delete(text.toLowerCase())
    const names = this.list().filter((n) => n && !have.has(n.toLowerCase()))
    const starts = (n: string) => letters(n).startsWith(word)
    const fits = word
      ? [...names.filter(starts), ...names.filter((n) => !starts(n) && letters(n).includes(word))]
      : names
    this.items = fits.slice(0, 50)
    if (this.items.length === 1 && this.items[0] === text) this.items = []
    this.at = this.how.closed && word && this.items.length ? 0 : -1
    if (!this.items.length || !this.input.isConnected) return this.hide()
    const id = this.box.id
    this.box.replaceChildren(
      ...this.items.map((n, i) =>
        el(
          'div',
          {
            role: 'option',
            id: id + '-' + i,
            // The field must keep the focus.
            onpointerdown: (e: Event) => e.preventDefault(),
            onclick: () => {
              this.at = i
              this.take()
              this.input.focus()
              if (!this.how.many) this.how.done?.()
            },
          },
          ...marked(n, word ? [word] : []),
        ),
      ),
    )
    if (!this.box.isConnected) document.body.append(this.box)
    if (!this.box.matches(':popover-open')) this.box.showPopover()
    near(this.box, this.input.getBoundingClientRect(), true)
    this.input.setAttribute('aria-expanded', 'true')
    this.mark()
  }
  private mark() {
    ;[...this.box.children].forEach((c, i) => c.setAttribute('aria-selected', String(i === this.at)))
    const on = this.box.children[this.at]
    if (on) this.input.setAttribute('aria-activedescendant', on.id)
    else this.input.removeAttribute('aria-activedescendant')
    on?.scrollIntoView({ block: 'nearest' })
  }
  get open() {
    return this.box.isConnected
  }
  hide() {
    this.items = []
    this.at = -1
    this.box.remove()
    this.input.setAttribute('aria-expanded', 'false')
    this.input.removeAttribute('aria-activedescendant')
  }
  /** Write the marked name in the field. */
  private take() {
    const name = this.items[this.at]
    if (name === undefined) return false
    const [from, to] = this.part()
    const { value } = this.input
    const space = this.how.many && from > 0 ? ' ' : ''
    this.input.value = value.slice(0, from) + space + name + value.slice(to)
    const end = from + space.length + name.length
    this.input.setSelectionRange(end, end)
    this.hide()
    return true
  }
  /** True when the list used the key. Enter and Tab take the marked name, and the field also gets them. */
  key(e: KeyboardEvent): boolean {
    if (e.key === 'ArrowDown' && e.altKey && !this.open) this.show(true)
    else if (!this.open) return false
    else if (e.key === 'ArrowDown') this.at = this.at + 1 >= this.items.length ? 0 : this.at + 1
    else if (e.key === 'ArrowUp') this.at = this.at <= 0 ? this.items.length - 1 : this.at - 1
    else {
      // One Escape leaves the field too.
      if (e.key === 'Escape') this.hide()
      if ((e.key === 'Enter' || e.key === 'Tab') && this.at >= 0) {
        this.take()
        // With many names, Enter takes the name, and the next Enter is for the cell.
        return e.key === 'Enter' && !!this.how.many
      }
      return false
    }
    if (this.open) this.mark()
    return true
  }
}

export interface Ask {
  title: string
  /** What the choice does, in one sentence. */
  note?: string
  sheet: Sheet
  /** These cannot be the answer, for example the capabilities that move. */
  not: (n: CapabilityNode) => boolean
  /** A first line for the top level. */
  top?: string
  /** What to show before the user types. */
  first?: readonly CapabilityNode[]
  /** `null` is the top level. */
  done: (id: string | null) => void
  back: () => void
}
/** Look for one capability, for a move or a merge. */
export function ask({ title, note, sheet, not, top, first = [], done, back }: Ask) {
  const list = el('ul', { role: 'listbox', id: 'ed-ask-list', 'aria-label': 'Capabilities' })
  let answers: (() => void)[] = []
  let at = 0
  const choose = (id: string | null) => {
    answered = true
    dialog.close()
    done(id)
  }
  let answered = false
  const run = () => {
    const words = wordsOf(input.value)
    const text = input.value.trim()
    const hits = text
      ? sheet.atlas
          .search(text, 80)
          .flatMap((h) => sheet.node(h.id) ?? [])
          .filter((n) => !not(n))
          .slice(0, 40)
      : first.filter((n) => !not(n))
    const rows: [id: string | null, name: (string | HTMLElement)[], about: string][] = hits.map((n) => [
      n.id,
      marked(n.name, words),
      ['Level ' + n.depth, sheet.path(n)].filter(Boolean).join(' · '),
    ])
    if (top && (!text || letters(top).includes(letters(text)))) rows.push([null, [top], ''])
    at = 0
    answers = rows.map(
      ([id]) =>
        () =>
          choose(id),
    )
    list.replaceChildren(
      ...rows.map(([, name, about], i) =>
        el(
          'li',
          { role: 'option', id: 'ed-ask-' + i, onclick: answers[i] },
          el('b', {}, ...name),
          about && el('span', {}, about),
        ),
      ),
      ...(rows.length ? [] : [el('li', { class: 'nothing' }, 'No other capability has this name')]),
    )
    mark()
  }
  const mark = () => {
    ;[...list.children].forEach((c, i) => c.setAttribute('aria-selected', String(i === at)))
    if (answers.length) input.setAttribute('aria-activedescendant', 'ed-ask-' + at)
    else input.removeAttribute('aria-activedescendant')
    list.children[at]?.scrollIntoView({ block: 'nearest' })
  }
  const input = el('input', {
    type: 'search',
    role: 'combobox',
    'aria-expanded': 'true',
    'aria-controls': 'ed-ask-list',
    'aria-label': title,
    placeholder: 'Type a part of a name',
    autocomplete: 'off',
    oninput: run,
    onkeydown: (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') at = Math.min(answers.length - 1, at + 1)
      else if (e.key === 'ArrowUp') at = Math.max(0, at - 1)
      else if (e.key === 'Enter') answers[at]?.()
      // The browser only empties a search field with the first Escape.
      else if (e.key === 'Escape') dialog.close()
      else return
      e.preventDefault()
      if (e.key !== 'Enter') mark()
    },
  })
  const dialog = el(
    'dialog',
    { class: 'find ed-ask', 'aria-label': title },
    el('header', {}, el('h2', {}, title), note && el('p', {}, note)),
    input,
    list,
  )
  light(dialog)
  dialog.addEventListener('close', () => {
    dialog.remove()
    if (!answered) back()
  })
  document.body.append(dialog)
  run()
  dialog.showModal()
  input.focus()
}
