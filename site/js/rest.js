// All that is below the story. It uses the full library, so main.js loads it when the reader is near.
import { ask } from './ask.js'
import { files } from './files.js'
import { kit } from './kit.js'
import { large } from './large.js'
import { listen } from './listen.js'
import { sources } from './sources.js'
import { stop } from './stop.js'
import { viewer, wall } from './wall.js'
import { yours } from './yours.js'

const $ = (s) => document.querySelector(s)

export function rest() {
  let open
  const order = wall({
    sketch: kit.still,
    open: (id) => open(id),
    support: kit.support,
  })
  open = viewer({ order, view: kit.view, live: kit.live, link: kit.link })
  yours({ kit })
  ask({ live: kit.moving })
  sources()
  listen({ kit, palette: kit.palette })
  files({ save: kit.keep })
  large(kit.load)
  stop({ atlas: kit.atlas, live: kit.moving })

  const prints = $('#prints')
  for (const id of ['territory', 'transit', 'sealevel', 'periodic'].filter(kit.view)) {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'link'
    b.textContent = kit.view(id).title
    b.addEventListener('click', () => kit.save(kit.poster(id), `capviz-${id}.svg`))
    prints.append(' ', b)
  }
  prints.hidden = false
}
