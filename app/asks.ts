import type { Question } from '@trohde/capviz'
import { el, plural } from './dom.js'
import type { Source } from './source.js'

/** The sentence of a question, with a stop at its end. */
const stop = (text: string) => text.replace(/\.?$/, '.')

/** Some examples, first those that are different. */
function examples(q: Question, all: boolean) {
  const first = q.examples.filter((e, i) => q.examples.findIndex((o) => o.from === e.from) === i)
  // Names that the sentence already has, such as those of the sheets, look like the heads of an empty table.
  if (q.examples.every((e) => e.to === undefined && !e.where && q.text.includes(e.from))) return null
  const list = [...first, ...q.examples.filter((e) => !first.includes(e))]
  const some = list
    .slice(0, 3)
    .map((e) =>
      el(
        'li',
        {},
        el('b', {}, e.from),
        e.to !== undefined && all && [el('i', { role: 'img', 'aria-label': 'becomes' }), el('b', {}, e.to)],
        e.where && el('span', {}, e.where),
      ),
    )
  return some.length ? el('ul', { class: 'ask-eg' }, ...some) : null
}

/**
 * One question of the reader: the sentence, some examples, and the choices with what each one gives. The best guess is
 * chosen already.
 */
export function ask(source: Source, q: Question, choose: (q: Question, choice: string) => void) {
  const main = source.reading?.sheets.find((s) => s.use === 'capabilities')?.name
  const free = q.choices.length > 1
  return el(
    free ? 'fieldset' : 'div',
    { class: 'ask', 'data-ask': q.id },
    el(
      free ? 'legend' : 'p',
      { class: 'ask-text' },
      q.sheet && q.sheet !== main && !q.text.includes(q.sheet) && el('span', {}, q.sheet + ': '),
      stop(q.text),
    ),
    // The right side of an example is the result of one choice. With another choice, it is not true.
    examples(q, !free || q.chosen === source.shows(q)),
    free
      ? el(
          'div',
          { class: 'ask-ways' },
          ...q.choices.map((c) =>
            el(
              'label',
              {},
              el('input', {
                type: 'radio',
                name: 'ask-' + q.id,
                value: c.id,
                checked: c.id === q.chosen,
                'data-key': 'ask ' + q.id + ' ' + c.id,
                onchange: () => choose(q, c.id),
              }),
              el('span', {}, c.label),
              c.gives && el('small', { class: 'ask-gives' }, c.gives),
            ),
          ),
        )
      : el('p', { class: 'ask-only' }, stop(q.choices[0].label)),
  )
}

/** What CapViz could not read. The user can only correct it in the file. */
export function checks(source: Source) {
  const all = source.checks
  if (!all.length) return []
  return [
    el('h3', {}, 'Look at ' + plural(all.length, 'thing') + ' in the file'),
    el('p', {}, 'There is nothing to choose, but the map can be incomplete or wrong.'),
    ...all.map((q) => ask(source, q, () => {})),
  ]
}

/** Put the elements with `data-key` in place of the old ones, at the same height and with the same focus. */
export function swap(box: () => HTMLElement, draw: () => void) {
  const at = document.activeElement as HTMLElement | null
  const key = at && box().contains(at) ? at.dataset.key : undefined
  const top = box().scrollTop
  const was = at?.getBoundingClientRect().top ?? 0
  draw()
  const scroller = box()
  scroller.scrollTop = top
  const now = key && scroller.querySelector<HTMLElement>('[data-key="' + CSS.escape(key) + '"]')
  if (!now) return
  now.focus({ preventScroll: true })
  // More or fewer lines above must not move the choice away from the eyes of the user.
  scroller.scrollTop += now.getBoundingClientRect().top - was
}
