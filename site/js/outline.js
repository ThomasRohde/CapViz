// Text to model. Two spaces, or one tab, put a name below the one above it.
// A number after a colon is the size, for example "Payments: 14".
export function parse(text) {
  const roots = []
  const path = []
  const used = new Map()
  let sized = 0
  let count = 0
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\t/g, '  ')
    const words = line.trim().replace(/^[-*•]\s+/, '')
    if (!words) continue
    const indent = line.length - line.trimStart().length
    const [, name, number] = words.match(/^(.*?)(?:\s*:\s*(\d+(?:[.,]\d+)?))?$/)
    const slug =
      name
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-|-$/g, '') || 'item'
    const n = (used.get(slug) ?? 0) + 1
    used.set(slug, n)
    const node = { id: n > 1 ? slug + '-' + n : slug, name }
    if (number) {
      node.size = +number.replace(',', '.')
      sized++
    }
    while (path.length && path.at(-1).indent >= indent) path.pop()
    const parent = path.at(-1)?.node
    if (parent) (parent.children ??= []).push(node)
    else roots.push(node)
    path.push({ indent, node })
    count++
  }
  return { roots, count, sized }
}
