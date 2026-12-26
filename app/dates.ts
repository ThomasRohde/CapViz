import { dateIn, isoDay, today } from '@trohde/capviz'
import { el } from './dom.js'

export { dateIn, isoDay, today }

/** A date as the model has it: `2026-11-30`, or `2026-11` when nobody told the day. */
export const dateOf = (value: unknown) => (isoDay(value) ? String(value).slice(0, 10) : undefined)

/** The day for the field, which cannot show only a month. This month has not ended, so its day is today. */
export function lastDay(value: unknown) {
  const day = isoDay(value)
  return day && String(value).length < 8 && day > today() ? today() : day
}

/** `26 December 2026`, or `November 2026` */
export const inFull = (value: string) =>
  new Date(value.slice(0, 7) + (value.slice(7) || '-01') + 'T12:00').toLocaleDateString('en-GB', {
    ...(value.length > 7 && { day: 'numeric' }),
    month: 'long',
    year: 'numeric',
  })

/** `Values of 26 December 2026`: from when the values are. The user can change it. */
export function dateField(change: (value: string) => void) {
  const input = el('input', {
    type: 'date',
    // While the user types the year, the first digits already make a date.
    onchange: () => {
      if (!input.value || input.value >= '1900') change(input.value)
    },
  })
  const note = el('small', { class: 'as-of-note' })
  const says = (text: string) => void (note.textContent = text)
  return { input, says, box: el('label', { class: 'as-of' }, el('span', {}, 'Values of'), input, note) }
}
