// The voice of the site. It speaks only after a person asks for it, one sound at
// a time, and it always shows its words. A button needs one attribute:
//
//   <button type="button" data-voice="view/iris" hidden>Listen</button>
//
// The button appears when there is a recording with that name. `story` is
// special: the page scrolls itself while the voice tells the story.
const home = new URL('../voice/', import.meta.url)
const calm = matchMedia('(prefers-reduced-motion: reduce)')

let book
/** All recordings: { [id]: { file, seconds, lines: [{ who, text, from, to }] } }. */
export const recordings = () =>
  (book ??= fetch(new URL('voice.json', home))
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({})))

const css = `
.voiceBar {
  position: fixed; inset: auto auto max(18px, env(safe-area-inset-bottom)) 50%; translate: -50% 0; z-index: 30;
  width: max-content; max-width: min(720px, calc(100vw - 24px)); margin: 0; padding: 10px 10px 10px 22px;
  display: flex; align-items: center; gap: 16px; border: 0; border-radius: 14px;
  background: #0e2430; color: #fff; box-shadow: 0 0 0 1px rgb(255 255 255 / 0.22), 0 2px 4px #04151d33, 0 18px 50px #04151d55;
  font: 500 18px/1.4 'DM Sans', 'Segoe UI', Arial, sans-serif; text-align: left;
}
.voiceBar[hidden] { display: none; }
.voiceBar p { margin: 0; min-width: 0; text-wrap: pretty; }
.voiceBar b { color: #ffcf4a; font-weight: 650; }
.voiceBar button {
  flex: none; min-width: 44px; height: 44px; padding: 0 16px; border: 0; border-radius: 9px;
  background: rgb(255 255 255 / 0.16); color: inherit; font: inherit; font-size: 16px; cursor: pointer;
}
.voiceBar button:hover { background: rgb(255 255 255 / 0.28); }
.voiceBar button:focus-visible { outline: 3px solid #ffcf4a; outline-offset: 2px; }
@media (min-width: 1000px) { .voiceBar.side { left: clamp(24px, 5vw, 96px); translate: 0; max-width: 32vw; } }
/* On a phone, the words of a chapter are at the end of the screen, where the captions are. During the story, the voice says them. */
@media (max-width: 820px) {
  [data-telling] .step:not(.opening) .words { padding-bottom: 104px; }
  [data-telling] .step:not(.opening) .words > p:not(.figure) { display: none; }
}
@media (max-width: 560px) { .voiceBar { width: calc(100vw - 24px); font-size: 16px; } .voiceBar p { flex: 1; } }
`

let bar
function captions(host) {
  if (!bar) {
    const style = document.createElement('style')
    style.textContent = css
    document.head.append(style)
    bar = document.createElement('div')
    bar.className = 'voiceBar'
    bar.hidden = true
    const text = document.createElement('p')
    const end = document.createElement('button')
    end.type = 'button'
    end.textContent = 'Stop'
    end.addEventListener('click', stop)
    bar.append(text, end)
  }
  // An open dialog is above the page, so the words must be inside it.
  if (bar.parentNode !== host) host.append(bar)
  return bar
}
/** Hide the words. If the focus is on the Stop button, it goes back to the button that started the voice. */
function hide() {
  if (!bar || bar.hidden) return
  const inside = bar.contains(document.activeElement)
  bar.hidden = true
  if (inside) active?.button.focus({ preventScroll: true })
}
function write(line) {
  const p = bar.firstElementChild
  p.replaceChildren()
  if (line.name) {
    const b = document.createElement('b')
    b.textContent = line.name + ' '
    p.append(b)
  }
  p.append(line.text)
}

// One audio element for the full page. After the first click, a phone lets it
// play the next recording without another click.
const audio = new Audio()
audio.preload = 'auto'
let now = null

/** Stop the voice. */
export function stop() {
  if (!now) return
  const { done } = now
  now = null
  audio.pause()
  hide()
  done(false)
}

/**
 * Play one recording. The promise gives true at the end, and false if
 * something stopped it. `tick(seconds, recording)` runs in each frame. `keep`
 * leaves the words on the screen for the next recording. `side` puts them at the
 * left on a wide screen, so that they do not cover the picture. Set `words` to
 * false only where the page itself shows the same words.
 */
export async function speak(
  id,
  { host = document.body, tick, keep = false, side = false, words = true } = {},
) {
  const entry = (await recordings())[id]
  if (!entry) return false
  stop()
  return new Promise((resolve) => {
    const mine = { id, done: resolve }
    now = mine
    if (words) captions(host).classList.toggle('side', side)
    audio.src = new URL(entry.file, home)
    let line
    const frame = () => {
      if (now !== mine) return
      const t = audio.currentTime
      const next = entry.lines.findLast((l) => t >= l.from - 0.05) ?? entry.lines[0]
      if (words && next !== line) {
        line = next
        write(line)
        bar.hidden = false
      }
      tick?.(t, entry)
      requestAnimationFrame(frame)
    }
    audio.onended = () => {
      if (now !== mine) return
      now = null
      if (!keep) hide()
      resolve(true)
    }
    // A new recording ends the loading of the one before it. That is not an error of the new one.
    const fail = () => now === mine && stop()
    audio.onerror = fail
    audio.play().then(frame, fail)
  })
}

// The story: the page moves with the voice ---------------------------------------------------------

/** The scroll position of a chapter. Its picture is ready at 0, and it is at its end at 1. */
function place(step, hold) {
  const h = innerHeight
  const top = step.getBoundingClientRect().top + scrollY
  const room = Math.max(0, step.offsetHeight - h * 1.35)
  return top + (hold > 0 ? h * 0.05 + hold * room : 0)
}
const soft = (k) => k * k * (3 - 2 * k)

async function tell() {
  const all = await recordings()
  const parts = Object.keys(all).filter((id) => id.startsWith('story/'))
  let ended = false
  document.documentElement.toggleAttribute('data-telling', true)
  let expected = null
  const off = new AbortController()
  // The reader is always stronger than the voice.
  const leave = () => {
    ended = true
    stop()
  }
  for (const type of ['wheel', 'touchmove'])
    addEventListener(type, leave, { passive: true, signal: off.signal })
  addEventListener(
    'keydown',
    (e) => /^(Arrow|Page|Home|End|Escape| )/.test(e.key) && !e.target.closest('button') && leave(),
    { signal: off.signal },
  )
  for (const [i, id] of parts.entries()) {
    const step = document.querySelector(`.step[data-view="${id.slice(6)}"]`)
    if (!step) continue
    const start = scrollY
    const next = all[parts[i + 1]]
    if (next) fetch(new URL(next.file, home)).catch(() => {})
    const move = i === 0 ? 1.2 : 2.6
    const finished = await speak(id, {
      keep: i < parts.length - 1,
      side: true,
      tick(t, { lines, seconds }) {
        // A person who moves the scroll bar also wants to leave.
        if (expected !== null && Math.abs(scrollY - expected) > 60) return leave()
        const marks = []
        const held = lines.filter((l) => l.hold !== undefined)
        for (const [k, l] of held.entries()) {
          const at = Math.max(move, l.from)
          marks.push([at, l.hold])
          // The number that the voice says stays on the screen until just before the next line.
          if (l.still) marks.push([Math.max(at, (held[k + 1]?.from ?? seconds) - 0.8), l.hold])
        }
        if (marks.length && marks.at(-1)[1] < 1) marks.push([seconds, 1])
        let hold = 0
        for (const [k, [at, value]] of marks.entries()) {
          if (t >= at) hold = value
          else {
            const [since, before] = marks[k - 1] ?? [move, 0]
            hold = before + (value - before) * soft(Math.max(0, t - since) / (at - since || 1))
            break
          }
        }
        const to = place(step, hold)
        const y = calm.matches || t >= move ? to : start + (to - start) * soft(t / move)
        scrollTo({ top: y, behavior: 'instant' })
        expected = scrollY
      },
    })
    if (!finished || ended) break
  }
  off.abort()
  document.documentElement.toggleAttribute('data-telling', false)
  hide()
}

// The buttons --------------------------------------------------------------------------------------

const names = new WeakMap()
function label(button, on) {
  if (!names.has(button)) names.set(button, button.textContent.trim() || 'Listen')
  button.textContent = on ? 'Stop' : names.get(button)
  button.toggleAttribute('data-speaking', on)
}
/** The button of the voice that plays now: { button }. */
let active = null
async function press(button) {
  const id = button.dataset.voice
  const same = active?.button === button
  stop()
  if (same) return
  const mine = (active = { button })
  label(button, true)
  if (id === 'story') await tell()
  else await speak(id, { host: button.closest('dialog') ?? document.body })
  label(mine.button, false)
  if (active === mine) active = null
}
const known = (all, id) =>
  id === 'story' ? Object.keys(all).some((k) => k.startsWith('story/')) : !!all[id]

/** Find the buttons in a part of the page, and show each one that has a recording. */
export async function wire(root = document) {
  const all = await recordings()
  const buttons = [...root.querySelectorAll('button[data-voice]')]
  for (const button of buttons) {
    button.hidden = !known(all, button.dataset.voice)
    if (names.has(button)) continue
    label(button, false)
    button.addEventListener('click', () => press(button))
  }
  // The page can draw a button again, or give it to a different view. The voice
  // goes on only while there is a button for it.
  if (!active || !now || active.button.dataset.voice === 'story') return
  if (active.button.isConnected && active.button.dataset.voice === now.id) return
  const next = buttons.find((button) => button.dataset.voice === now.id)
  if (!next) return stop()
  active.button = next
  label(next, true)
}
// A page that changes all the time, such as Atlas, calls `wire` itself: <html data-voice="manual">.
if (document.documentElement.dataset.voice !== 'manual') {
  wire()
  let waiting = 0
  new MutationObserver(() => {
    waiting ||= requestAnimationFrame(() => {
      waiting = 0
      wire()
    })
  }).observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['data-voice'],
  })
}
// A closed dialog takes its voice with it. The film and the voice do not speak at the same time.
document.addEventListener('close', () => now && bar?.closest('dialog') && stop(), true)
document.addEventListener('play', (e) => e.target !== audio && !e.target.muted && stop(), true)
