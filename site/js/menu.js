// The menu of a narrow window. A person can leave it with Escape, with a click beside it, or with Tab.
const menu = document.querySelector('.menu')

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !menu?.open) return
  const inside = menu.contains(document.activeElement)
  menu.open = false
  if (inside) menu.querySelector('summary').focus()
})
document.addEventListener('pointerdown', (e) => {
  if (menu?.open && !menu.contains(e.target)) menu.open = false
})
menu?.addEventListener('focusout', (e) => {
  if (e.relatedTarget && !menu.contains(e.relatedTarget)) menu.open = false
})
