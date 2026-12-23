// The clip of the app. It plays while it is in sight, and its steps are also buttons. It is a
// file of 5 MB, so on a small screen, and for a reader who saves data, it waits for a tap.
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const small = matchMedia('(max-width: 820px)')

export function clip() {
  const film = document.querySelector('#clip')
  const hold = document.querySelector('#clipHold')
  const first = document.querySelector('#clipPlay')
  const steps = [...document.querySelectorAll('#clipSteps button')]
  const from = steps.map((b) => Number(b.dataset.at))
  let paused = calm.matches || small.matches || !!navigator.connection?.saveData
  let seen = false

  first.hidden = !paused
  first.addEventListener('click', () => hold.click())
  film.addEventListener('play', () => {
    if (document.activeElement === first) hold.focus({ preventScroll: true })
    first.hidden = true
  })

  const label = () => {
    hold.toggleAttribute('data-paused', paused)
    hold.setAttribute('aria-label', paused ? 'Play the clip' : 'Pause the clip')
  }
  const run = () => {
    if (seen && !paused) film.play().catch(() => ((paused = true), label()))
    else film.pause()
  }
  const tell = () => {
    const t = film.currentTime
    const length = film.duration || Infinity
    steps.forEach((b, i) => {
      const end = from[i + 1] ?? length
      const done = Math.max(0, Math.min(1, (t - from[i]) / (end - from[i])))
      b.style.setProperty('--done', done.toFixed(3))
      b.toggleAttribute('aria-current', t >= from[i] && t < end)
    })
    if (!film.paused) requestAnimationFrame(tell)
  }
  film.addEventListener('play', tell)
  film.addEventListener('seeked', tell)
  hold.addEventListener('click', () => {
    paused = !paused
    label()
    run()
  })
  for (const [i, b] of steps.entries())
    b.addEventListener('click', () => {
      const go = () => (film.currentTime = from[i] + 0.05)
      if (film.readyState) go()
      else film.addEventListener('loadedmetadata', go, { once: true })
      paused = false
      label()
      run()
    })
  new IntersectionObserver(
    ([entry]) => {
      seen = entry.isIntersecting
      run()
    },
    { threshold: 0.35 },
  ).observe(film)
  hold.hidden = false
  label()
}
