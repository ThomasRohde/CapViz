// A field that finds a capability in a large model, for a page below /views/. The library searches all
// levels, also those that nobody sees now, and it opens the correct part of the model.

/** `search` gives the hits for a text, and `open` shows one of them. */
export function finder(search, open) {
  const box = document.createElement('div')
  box.className = 'seek'
  const label = document.createElement('label')
  const input = document.createElement('input')
  Object.assign(input, { type: 'search', autocomplete: 'off', placeholder: 'card payments' })
  label.append('Find a capability', input)
  const list = document.createElement('ul')
  list.hidden = true
  const says = document.createElement('p')
  says.className = 'hush'
  says.setAttribute('role', 'status')
  box.append(label, list, says)

  const close = () => (list.hidden = true)
  input.addEventListener('input', () => {
    const asked = input.value.trim()
    const hits = asked ? search(asked, 6) : []
    list.replaceChildren(
      ...hits.map(({ id, name, path }) => {
        const button = document.createElement('button')
        button.type = 'button'
        const place = document.createElement('small')
        place.textContent = path.join(' / ')
        button.append(name, place)
        button.addEventListener('click', () => {
          close()
          input.value = name
          open(id)
        })
        const item = document.createElement('li')
        item.append(button)
        return item
      }),
    )
    if (asked && !hits.length) {
      const item = document.createElement('li')
      item.textContent = 'No name has these words.'
      list.append(item)
    }
    list.hidden = !asked
    says.textContent = asked ? (hits.length === 1 ? '1 result' : hits.length + ' results') : ''
  })
  // Enter takes the first result. Escape closes the list, and the arrow keys go through it.
  box.addEventListener('keydown', (e) => {
    const all = [...list.querySelectorAll('button')]
    if (e.key === 'Escape' && !list.hidden) {
      close()
      input.focus()
    } else if (e.key === 'Enter' && e.target === input) all[0]?.click()
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !list.hidden) {
      const at = all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1)
      ;(all[at] ?? input).focus()
    } else return
    e.preventDefault()
  })
  document.addEventListener('pointerdown', (e) => {
    if (!box.contains(e.target)) close()
  })
  return box
}
