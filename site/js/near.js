/** Start something one time, a screen before the reader comes to the element. */
export function near(el, start) {
  new IntersectionObserver(
    (entries, self) => {
      if (!entries.some((e) => e.isIntersecting)) return
      self.disconnect()
      start()
    },
    { rootMargin: '100% 0px' },
  ).observe(el)
}
