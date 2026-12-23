// The small sheet on a page below /views/. A reader changes a cell as in a spreadsheet: one Tab stop
// for all cells, the arrow keys to move, and a key or a click to write. The table stays a table, so a
// screen reader still tells the row and the column of a cell.

/** Make the cells of a table editable. `changed` runs after each change. */
export function sheet(table, changed) {
  const body = table.tBodies[0]
  const all = () => [...body.querySelectorAll('td')]
  let writing = null
  let before = ''

  table.setAttribute('role', 'grid')
  table.setAttribute(
    'aria-label',
    'The rows of the sheet. Use the arrow keys to move, and type to change a cell',
  )
  // The table has the focus now, so the box round it needs no Tab stop and no name of its own.
  for (const name of ['tabindex', 'role', 'aria-label']) table.parentNode.removeAttribute(name)
  for (const [i, cell] of all().entries()) cell.tabIndex = i ? -1 : 0

  /** Go to a cell. Only this one is a Tab stop. */
  function go(cell) {
    if (!cell) return
    for (const old of body.querySelectorAll('td[tabindex="0"]')) old.tabIndex = -1
    cell.tabIndex = 0
    cell.focus()
  }

  /** Write in a cell. The caret goes to the end, unless the click already gave it a place. */
  function write(cell, caret = true) {
    if (writing === cell) return
    stop()
    writing = cell
    before = cell.textContent
    // Some browsers do not know this value, and an unknown value gives an error.
    try {
      cell.contentEditable = 'plaintext-only'
    } catch {
      cell.contentEditable = 'true'
    }
    cell.spellcheck = false
    if (!caret) return
    go(cell)
    getSelection().selectAllChildren(cell)
    getSelection().collapseToEnd()
  }

  /** Stop writing. A cell keeps only plain text, on one line. */
  function stop(keep = true) {
    if (!writing) return
    const cell = writing
    writing = null
    cell.removeAttribute('contenteditable')
    set(cell, keep ? cell.textContent : before)
  }

  function set(cell, text) {
    const plain = text.replace(/\s+/g, ' ').trim()
    if (cell.textContent !== plain || cell.children.length) cell.textContent = plain
    cell.classList.toggle('none', !plain)
    changed()
  }

  body.addEventListener('pointerdown', (e) => {
    const cell = e.target.closest('td')
    // The cell must be editable before the browser puts the caret at the place of the mouse. A finger
    // can also start a scroll here, so it waits for the click.
    if (cell && e.pointerType === 'mouse' && !e.button) write(cell, false)
  })
  body.addEventListener('click', (e) => {
    const cell = e.target.closest('td')
    if (cell) write(cell)
  })
  body.addEventListener('focusin', (e) => {
    const cell = e.target.closest('td')
    if (cell && cell.tabIndex !== 0) go(cell)
  })
  body.addEventListener('focusout', (e) => {
    if (e.target === writing) stop()
  })
  body.addEventListener('input', changed)

  body.addEventListener('keydown', (e) => {
    const cell = e.target.closest('td')
    if (!cell || e.isComposing) return
    const row = cell.parentNode
    const last = row.cells.length - 1
    const at = (r, column = cell.cellIndex) => r?.cells[column]
    const [up, down] = [at(row.previousElementSibling), at(row.nextElementSibling)]
    const command = e.ctrlKey || e.metaKey
    // These keys leave a cell, also while the reader writes in it.
    const leave = {
      Enter: writing ? (down ?? cell) : null,
      Escape: writing && cell,
      ArrowUp: up ?? cell,
      ArrowDown: down ?? cell,
    }[e.key]
    if (leave && !e.altKey) {
      e.preventDefault()
      stop(e.key !== 'Escape')
      go(leave)
      return
    }
    if (writing) return
    const move = {
      ArrowLeft: at(row, cell.cellIndex - 1) ?? cell,
      ArrowRight: at(row, cell.cellIndex + 1) ?? cell,
      Home: at(command ? body.rows[0] : row, 0),
      End: at(command ? body.rows[body.rows.length - 1] : row, last),
    }[e.key]
    if (move) {
      e.preventDefault()
      go(move)
    } else if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault()
      write(cell)
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      set(cell, '')
    } else if (e.key.length === 1 && !command && !e.altKey) {
      // The first letter takes the place of the old value, as in a spreadsheet.
      write(cell)
      cell.textContent = ''
    }
  })

  /** Take only the text of a paste. Many cells from a spreadsheet go to many cells. */
  body.addEventListener('paste', (e) => {
    const cell = e.target.closest('td')
    if (!cell) return
    e.preventDefault()
    const text = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n').replace(/\n$/, '')
    const block = text.split('\n').map((line) => line.split('\t'))
    if (writing && block.length === 1 && block[0].length === 1) {
      // Only this command keeps the paste in the undo list of the browser.
      if (!document.execCommand('insertText', false, text)) cell.append(text)
      return
    }
    stop()
    const row = [...body.rows].indexOf(cell.parentNode)
    block.forEach((line, y) =>
      line.forEach((value, x) => {
        const to = body.rows[row + y]?.cells[cell.cellIndex + x]
        if (to) set(to, value)
      }),
    )
  })
  body.addEventListener('drop', (e) => {
    e.preventDefault()
    if (writing) document.execCommand('insertText', false, e.dataTransfer.getData('text/plain'))
  })
}
