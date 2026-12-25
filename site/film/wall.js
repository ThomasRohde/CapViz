// The wall of all views. The film and the clips use it. The number of views comes
// from the library, so the wall is correct again when a view comes or goes.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))

/** Cells for n pictures, and some more for the mark, in the last two rows. */
export function grid(n, width, height, shape = 4 / 3) {
  let best = null
  for (let cols = 3; cols < 12; cols++) {
    const rows = Math.ceil((n + 4) / cols)
    const [w, h] = [width / cols, height / rows]
    // The cells must have the correct shape, and not many can be empty.
    const cost = Math.abs(Math.log(w / h / shape)) + (cols * rows - n - 4) * 0.03
    if (!best || cost < best.cost) best = { cols, rows, w, h, cost }
  }
  const { cols, rows, w, h } = best
  const wide = Math.floor((cols * rows - n) / 2)
  const taken = (x, y) => y >= rows - 2 && x >= cols - wide
  const cells = []
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) if (!taken(x, y) && cells.length < n) cells.push({ x: x * w, y: y * h })
  return {
    cols,
    rows,
    w,
    h,
    cells,
    mark: { x: width - wide * w, y: height - 2 * h, w: wide * w, h: 2 * h },
    /** The empty cells of the last row, between the last picture and the mark. */
    rest: cols * rows - n - 2 * wide,
  }
}

/** The mean colour of a picture. It is white when there is no picture yet, as on the page that makes them. */
export function tone(img) {
  if (!img.naturalWidth) return [255, 255, 255]
  const c = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')
  c.imageSmoothingQuality = 'high'
  c.drawImage(img, 0, 0, 1, 1)
  return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3)
}

/**
 * Put the pictures in an order where neighbours have different colours. Without
 * this, all pale maps are in one corner. `tones[i]` is the colour of picture i,
 * and picture `fixed` goes to cell `at`. The result is the picture of each cell.
 */
export function mixed(tones, cells, step, fixed, at) {
  const order = tones.map((_, i) => i)
  ;[order[at], order[fixed]] = [order[fixed], order[at]]
  const near = cells.map((a, i) =>
    cells
      .map((b, j) => ({ j, d: Math.hypot((a.x - b.x) / step.w, (a.y - b.y) / step.h) }))
      .filter(({ j, d }) => j !== i && d < 2.1)
      .map(({ j, d }) => [j, 1 / d ** 2]),
  )
  const far = (a, b) => Math.hypot(...tones[a].map((v, k) => v - tones[b][k]))
  const alike = (i) => near[i].reduce((sum, [j, w]) => sum + w * Math.exp(-far(order[i], order[j]) / 45), 0)
  // The same start gives the same order each time.
  let seed = 7
  const next = (n) => {
    seed = (seed * 16807) % 2147483647
    return seed % n
  }
  for (let k = 0; k < 6000; k++) {
    const [i, j] = [next(order.length), next(order.length)]
    if (i === j || i === at || j === at) continue
    const before = alike(i) + alike(j)
    ;[order[i], order[j]] = [order[j], order[i]]
    if (alike(i) + alike(j) > before) [order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

// Slow at the start, then fast, and a long soft stop.
const soft = (t) => 1 - (1 - clamp(t) ** 1.5) ** 3
/**
 * Where a picture is on its way to its cell. All pictures start in front of the
 * camera, so they come past the reader from all sides. `t` goes from 0 to 1.
 * `from` is the cell where the camera starts, and `start` its place at that time.
 */
export function flight(cell, from, start, size, t) {
  const [dx, dy] = [(cell.x - from.x) / size.w, (cell.y - from.y) / size.h]
  const away = Math.hypot(dx, dy)
  const wait = away ? 0.03 * away + 0.1 * Math.abs(Math.sin(dx * 12.9 + dy * 78.2)) : 0
  const k = soft((t - wait) / (1 - 0.3))
  const zoom = start.w / size.w
  const s = zoom ** (1 - k)
  const part = zoom === 1 ? 0 : (s - 1) / (zoom - 1)
  return {
    s,
    x: cell.x * s + (start.x - from.x * zoom) * part,
    y: cell.y * s + (start.y - from.y * zoom) * part,
    turn: (1 - k) * clamp(dx / 2, -1, 1) * -38,
    tip: (1 - k) * clamp(dy / 2, -1, 1) * 30,
  }
}
/** The same as CSS, for a picture that has the size of its cell. */
export const flown = ({ s, x, y, turn, tip }, { w, h }) =>
  `translate(${x}px, ${y}px) scale(${s}) translate(${w / 2}px, ${h / 2}px) perspective(${w * 3}px) ` +
  `rotateY(${turn}deg) rotateX(${tip}deg) translate(${-w / 2}px, ${-h / 2}px)`

const tens = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const ones = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
/** A number from 20 to 99 in words, with a capital letter. */
export function inWords(n) {
  const text = [tens[Math.floor(n / 10) - 2], ones[n % 10]].filter(Boolean).join('-')
  return text[0].toUpperCase() + text.slice(1)
}
