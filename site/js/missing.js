// A wrong address is often almost right. Find the page with the most similar name.
const links = [...document.querySelectorAll('#site a')]
const plain = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '')
const last = (path) =>
  plain(
    path
      .replace(/(\/index)?(\.html?)?\/*$/, '')
      .split('/')
      .at(-1),
  )

/** How many letters to add, take away or change. */
function steps(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let k = 1; k <= b.length; k++)
      next[k] = Math.min(row[k] + 1, next[k - 1] + 1, row[k - 1] + (a[i - 1] !== b[k - 1]))
    row = next
  }
  return row.at(-1)
}

const asked = last(location.pathname)
const [best] = links
  .map((a) => ({ a, far: Math.min(steps(asked, last(a.pathname)), steps(asked, plain(a.textContent))) }))
  .sort((x, y) => x.far - y.far)
if (asked && best.far <= asked.length / 3) {
  const link = document.createElement('a')
  link.href = best.a.href
  link.textContent = best.a.textContent
  document.querySelector('#near').append('Did you want ', link, '?')
  best.a.dataset.near = ''
}
