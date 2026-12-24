/** Copy a text with a button. The button tells what happened, and then gets its own words back. */
export function copies(button, element) {
  const words = button.textContent
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(element.textContent)
      button.textContent = 'Copied'
    } catch {
      // The browser refused. The reader can still copy the selected text.
      getSelection().selectAllChildren(element)
      button.textContent = 'Selected. Copy it now'
    }
    setTimeout(() => (button.textContent = words), 3000)
  })
}
