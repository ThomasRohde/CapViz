// An assistant answers three questions with the command line. The text is in the page, with the real
// answers of the program (tools/site/ask.mjs). Here it comes line by line, and then the picture changes.
import { copies } from './copy.js'
import { near } from './near.js'

const $ = (s) => document.querySelector(s)
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const phone = matchMedia('(max-width: 820px)')

export function ask({ live }) {
  const talks = [...document.querySelectorAll('#ask .talk')]
  const buttons = [...$('#askWhat').children]
  copies($('#askCopy'), $('#askLine'))

  near($('#ask'), () => {
    // Before the first answer, the picture is the plain map of the same bank.
    const handle = live($('#askSheet'), 'map', {
      theme: { ground: '#ffffff' },
      ...(phone.matches ? { minWidth: 480 } : { width: 1000 }),
    })
    let wait
    const show = (talk, play) => {
      clearTimeout(wait)
      for (const t of talks) {
        t.toggleAttribute('data-off', t !== talk)
        t.classList.remove('plays')
      }
      for (const b of buttons) b.setAttribute('aria-pressed', String('ask-' + b.value === talk.id))
      const { at, view, params = {}, selected = null } = JSON.parse(talk.dataset.picture)
      const draw = () => handle.update({ view, params, selected, motion: calm.matches ? 0 : 1100 })
      if (!play || calm.matches) return draw()
      // The browser must see the class go away before it starts the same movement again.
      void talk.offsetWidth
      talk.classList.add('plays')
      wait = setTimeout(draw, at * 1000)
    }
    for (const b of buttons)
      b.addEventListener('click', () => show(document.getElementById('ask-' + b.value), true))
    if (calm.matches) return show(talks[0])
    // The first talk starts when the reader can see it.
    new IntersectionObserver(
      ([entry], self) => {
        if (!entry.isIntersecting) return
        self.disconnect()
        show(talks[0], true)
      },
      { rootMargin: '0px 0px -25% 0px' },
    ).observe($('#ask .talks'))
  })
}
