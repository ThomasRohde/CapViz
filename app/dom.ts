type Props = Record<string, unknown>
type Child = Node | string | number | null | undefined | false | Child[]

/** Make an element. A function under `on…` is a listener, and text is always text. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener)
    else if (k === 'style') e.style.cssText = String(v)
    else if (k === 'value') (e as unknown as HTMLInputElement).value = String(v)
    else e.setAttribute(k, v === true ? '' : String(v))
  }
  const add = (c: Child): void => {
    if (Array.isArray(c)) c.forEach(add)
    else if (c !== null && c !== undefined && c !== false) e.append(c instanceof Node ? c : String(c))
  }
  children.forEach(add)
  return e
}

/** Give an element new children. The rules are the same as for `el`. */
export function put(box: HTMLElement, ...children: Child[]) {
  box.replaceChildren(...el('div', {}, ...children).childNodes)
}

export function get<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T
}

let timer = 0
/** Say one short sentence, for example after a copy. With `stay`, it stays until the next one. */
export function toast(text: string, stay = false) {
  const t = get('toast')
  t.textContent = text
  t.classList.add('show')
  clearTimeout(timer)
  if (stay) return
  timer = window.setTimeout(() => t.classList.remove('show'), Math.max(2600, text.length * 60))
}

/** Take a sentence away that has `stay`. */
export const hush = () => get('toast').classList.remove('show')

export function save(name: string, content: Blob) {
  const url = URL.createObjectURL(content)
  el('a', { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast(done)
  } catch {
    toast('The browser did not permit the copy')
  }
}

export const plural = (n: number, one: string, many = one + 's') =>
  n.toLocaleString('en-GB') + ' ' + (n === 1 ? one : many)

/** Close a dialog when the user clicks beside it. */
export function light(dialog: HTMLDialogElement) {
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close()
  })
}

/** Let the page show what it does before a long job stops it. A hidden tab does not paint. */
export const painted = () =>
  new Promise<void>((done) => (document.hidden ? done() : requestAnimationFrame(() => setTimeout(done))))
