// The words of a clip: a question, and then its answer. Never more than eight words together.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const out = (t) => 1 - (1 - clamp(t)) ** 4

/** `still`: the words come and go without movement. */
export function speaker(host, { still = false } = {}) {
  const say = []
  /**
   * Lines from one second to another. `small` is a line below them, `hook` makes them larger,
   * and `count` gives a number and its label for each moment, in the place of the lines.
   */
  function words(from, to, lines, { small, count, hook } = {}) {
    const el = document.createElement('div')
    el.className = 'say' + (hook ? ' hook' : '')
    if (count) el.innerHTML = '<div class="answer"><b></b><u></u></div>'
    else
      for (const l of lines) {
        const span = document.createElement('span')
        const i = document.createElement('i')
        i.textContent = l
        span.append(i)
        el.append(span)
      }
    if (small) el.append(Object.assign(document.createElement('small'), { textContent: small }))
    host.append(el)
    say.push({ el, from, to, count })
  }
  function speak(t, ink) {
    for (const s of say) {
      const on = t >= s.from && t < s.to
      s.el.style.visibility = on ? 'visible' : 'hidden'
      if (!on) continue
      s.el.style.color = ink
      const leave = clamp((t - s.to + 0.2) / 0.2) * (still ? 0 : 1)
      s.el.querySelectorAll('i').forEach((line, i) => {
        const k = s.from < 0 || still ? 1 : out((t - s.from - i * 0.07) / 0.5)
        line.style.transform = `translateY(${((1 - k) * 108 - leave ** 2 * 108).toFixed(2)}%)`
      })
      const small = s.el.querySelector('small, .answer')
      if (!small) continue
      const k = s.from < 0 ? 1 : out((t - s.from - (s.count ? 0 : 0.35)) / 0.4)
      small.style.opacity = k * (1 - leave)
      small.style.transform = `translateY(${(1 - k) * 40}px)`
      if (s.count) {
        const [n, label] = s.count(t - s.from)
        s.el.querySelector('b').textContent = n
        s.el.querySelector('u').textContent = label
      }
    }
  }
  return { words, speak }
}
