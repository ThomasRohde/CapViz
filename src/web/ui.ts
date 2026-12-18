export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const input = (id: string) => $<HTMLInputElement>(id)
export const select = (id: string) => $<HTMLSelectElement>(id)
export const button = (id: string) => $<HTMLButtonElement>(id)
export const all = <T extends HTMLElement = HTMLElement>(selector: string) => [
  ...document.querySelectorAll<T>(selector),
]
export const pressed = (el: HTMLElement, on: boolean) => el.setAttribute('aria-pressed', String(on))
export function notice(message = '') {
  $('notice').textContent = message
  $('notice').hidden = !message
}
const icons: Record<string, string> = {
  import: 'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6',
  download: 'M12 3v13m-5-5 5 5 5-5M4 15v6h16v-6',
  panel: 'M3 4h18v16H3zM10 4v16',
  map: 'M3 4h18v16H3zM3 9h18M10 9v11M10 15h11',
  gallery: 'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M16 8h.1',
  reset: 'M4 11a8 8 0 1 1 2 7M4 4v7h7',
  plus: 'M4 12h16M12 4v16',
  minus: 'M4 12h16',
  fit: 'M3 9V4h5M16 4h5v5M3 15v5h5M16 20h5v-5',
  compare: 'M3 4h7v16H3zM14 4h7v16h-7z',
  review: 'M2 12Q12 -3 22 12Q12 27 2 12ZM9 12a3 3 0 1 1 6 0a3 3 0 1 1 -6 0',
  pin: 'M9 3h6v6l4 4v2H5v-2l4-4zM12 15v6M8 3h8',
  link: 'M8 9H6a4 4 0 1 0 0 8h4l2-2M16 15h2a4 4 0 1 0 0-8h-4l-2 2M8 12h8',
  frame: 'M2 5h20v14H2zM5 8h14v8H5z',
}
export function installIcons() {
  for (const el of all('[data-icon]'))
    el.insertAdjacentHTML(
      'afterbegin',
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
        icons[el.dataset.icon!] +
        '"/></svg>',
    )
}
export function tab(id: string) {
  for (const el of all('[data-tab]')) {
    const on = el.dataset.tab === id
    el.classList.toggle('active', on)
    pressed(el, on)
    $(el.dataset.tab!).hidden = !on
  }
  $('panel').scrollTop = 0
}
export function panel(visible: boolean) {
  $('panel').hidden = !visible
  $('open').hidden = visible
}
export function menu(show: boolean) {
  $('exports').hidden = !show
  $('export').setAttribute('aria-expanded', String(show))
}
export function rounded(value: number) {
  return Math.round(value * 10) / 10
}
