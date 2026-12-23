// A hall with the views as posters on its walls. The page scroll is the walk.
const calm = matchMedia('(prefers-reduced-motion: reduce)')

export function hall({ root, posters, picture, open }) {
  const walk = root.querySelector('.walk')
  const step = 1250
  const depth = (posters.length / 2 + 0.5) * step
  root.style.setProperty('--depth', depth + 'px')
  const frames = posters.map((view, i) => {
    const frame = document.createElement('button')
    frame.type = 'button'
    frame.className = 'poster ' + (i % 2 ? 'right' : 'left')
    frame.style.setProperty('--z', -(Math.floor(i / 2) * step + (i % 2 ? 1150 : 620)) + 'px')
    frame.setAttribute('aria-label', view.title + '. ' + view.question)
    const art = document.createElement('span')
    art.className = 'art'
    const label = document.createElement('b')
    label.textContent = view.question
    frame.append(label, art)
    frame.addEventListener('click', () => open(view.id))
    walk.append(frame)
    return { frame, art, view }
  })
  new IntersectionObserver(
    (entries, self) => {
      if (!entries.some((e) => e.isIntersecting)) return
      self.disconnect()
      for (const { frame, art, view } of frames) {
        const drawn = picture(art, view.id)
        frame.style.setProperty('--ground', drawn.ground)
        frame.style.setProperty('--tile-ink', drawn.ink)
      }
    },
    { rootMargin: '80% 0px' },
  ).observe(root)

  // The walk stops where the last wall fits in the window.
  const room = root.querySelector('.room')
  let end = 0
  const measure = () => {
    const eye = parseFloat(getComputedStyle(room).perspective) || 0
    const half = parseFloat(getComputedStyle(walk).getPropertyValue('--half'))
    end = depth - Math.max(330, eye * ((2 * half) / innerWidth - 1))
  }
  let waiting = 0
  const move = () => {
    waiting = 0
    const box = root.getBoundingClientRect()
    const k = Math.max(0, Math.min(1, -box.top / (box.height - innerHeight)))
    if (!calm.matches) walk.style.transform = `translateZ(${(k * end).toFixed(1)}px)`
  }
  addEventListener('scroll', () => (waiting ||= requestAnimationFrame(move)), { passive: true })
  new ResizeObserver(() => {
    measure()
    move()
  }).observe(room)
}
