import { dayOf } from './store.js'

const clock = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
const date = (t: number, now: number) =>
  new Date(t).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    ...(new Date(t).getFullYear() !== new Date(now).getFullYear() && { year: 'numeric' }),
  })

/** A time in the words of a person: `today 14:05`, `3 days ago` or `12 November`. */
export function when(t: number, now = Date.now()) {
  const days = dayOf(now) - dayOf(t)
  return days === 0
    ? 'today ' + clock(t)
    : days === 1
      ? 'yesterday ' + clock(t)
      : days > 1 && days < 7
        ? days + ' days ago'
        : date(t, now)
}
/** The name of a day, as the title of a list: `Today`, or `Wednesday 23 December`. */
export function dayName(t: number, now = Date.now()) {
  const days = dayOf(now) - dayOf(t)
  const week = new Date(t).toLocaleDateString('en-GB', { weekday: 'long' })
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : week + ' ' + date(t, now)
}
/** The time with its day, for a name that must stay correct: `25 December, 14:05`. */
export const stamp = (t: number) => date(t, t) + ', ' + clock(t)
export { clock }

const units = ['bytes', 'KB', 'MB', 'GB']
export function bytes(n: number) {
  let i = 0
  for (; n >= 1000 && i < 3; i++) n /= 1000
  return (n < 10 && i > 1 ? n.toFixed(1) : Math.round(n)) + ' ' + units[i]
}
