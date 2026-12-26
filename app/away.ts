import { el } from './dom.js'
import { inAddress } from './state.js'
import { store } from './store.js'
import type { Card } from './store.js'

/**
 * The page for a link to a map that is not in this browser. It shows no other map, because a person would take that
 * one for the map of the link.
 */
export async function away(embed: boolean) {
  const id = inAddress().get('model') ?? ''
  const cards = await store.all<Card>('cards').catch(() => [])
  const removed = cards.find((c) => c.id === id && c.gone)
  const own = cards.some((c) => !c.gone)
  document.title = 'This map is not here | CapViz Atlas'
  document.body.classList.add('away')
  document.body.replaceChildren(
    el(
      'main',
      {},
      el('img', { src: 'mark.svg', alt: '', width: 34, height: 34 }),
      ...(removed
        ? [
            el('h1', {}, 'You removed this map'),
            el(
              'p',
              {},
              `${removed.name} is in the bin. To bring it back, open Atlas, select the name of the model, and look at the end of the list.`,
            ),
          ]
        : [
            el('h1', {}, 'This map is not in your browser'),
            el(
              'p',
              {},
              'The map is only in the browser of the person who made it. Atlas sends no data to a server, so a link cannot bring the map to you.',
            ),
            el(
              'p',
              {},
              'Ask that person for a page: in Atlas, select ',
              el('b', {}, 'Export'),
              ', and then ',
              el('b', {}, 'Page to send'),
              '. It is one file with the map and its data, and it opens in each browser.',
            ),
            !embed &&
              el(
                'p',
                { class: 'hint' },
                'Is it your own map? Then open the link in the browser where you made it.',
              ),
          ]),
      !embed && el('a', { href: './' }, own || removed ? 'Open my maps' : 'Open Atlas'),
    ),
  )
}
