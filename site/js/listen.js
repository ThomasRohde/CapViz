// The Score view that you can hear. A line moves over the sheet while the
// orchestra plays, and the name of each instrument lights up with its part.
import { Orchestra, Part, parts, perform } from './orchestra.js'

const $ = (s) => document.querySelector(s)
const WEEK = 0.72

export function listen({ kit, palette }) {
  const sheet = $('#sheet')
  const button = $('#listen')
  const score = kit.scoreData()
  const drawn = kit.make(sheet, 'score', {}, kit.scoreSize)
  const { svg, box } = drawn
  svg.style.width = '100%'
  svg.style.height = 'auto'
  svg.style.minWidth = '860px'
  const items = kit.domains.map((name, i) => {
    const li = document.createElement('li')
    li.style.setProperty('--part', palette[i])
    const b = document.createElement('b')
    b.textContent = name
    li.append(b, parts[i % parts.length].name)
    $('#bandList').append(li)
    return li
  })
  const head = document.createElement('div')
  head.className = 'head'
  head.hidden = true
  sheet.append(head)

  let ctx
  let start = 0
  let frame = 0
  let quiet
  const stop = () => {
    quiet?.()
    cancelAnimationFrame(frame)
    ctx?.close()
    ctx = null
    head.hidden = true
    button.textContent = 'Play the journey'
    for (const li of items) li.classList.remove('on')
  }
  const move = () => {
    if (!ctx) return
    const week = (ctx.currentTime - start) / WEEK
    if (week > score.end + 2.5) return stop()
    const s = svg.getBoundingClientRect().width / box.width
    head.hidden = week < 0 || week > score.end
    head.style.translate = `${(kit.scoreX(Math.max(0, week)) - box.x) * s}px 0`
    // On a phone the sheet is wider than the screen, so it moves with the line.
    if (sheet.scrollWidth > sheet.clientWidth + 4)
      sheet.scrollLeft = (kit.scoreX(week) - box.x) * s - sheet.clientWidth * 0.4
    items.forEach((li, i) =>
      li.classList.toggle(
        'on',
        score.notes.some((n) => n.domain === i && week >= n.start && week < n.start + n.length),
      ),
    )
    frame = requestAnimationFrame(move)
  }
  button.disabled = false
  button.addEventListener('click', async () => {
    if (ctx) return stop()
    ctx = new AudioContext()
    await ctx.resume()
    start = ctx.currentTime + 0.15
    const part = new Part()
    perform(part, score, start, WEEK)
    quiet = part.play(new Orchestra(ctx))
    button.textContent = 'Stop'
    move()
  })
}
