/** The size of a picture on a page, before the browser knows its real width. It decides the first level. */
export const screenSize = { width: 1000, height: 592 } as const

/**
 * Draw a view with this size, and it fills the place for the picture on a slide. `wide` is the place over the full width
 * of the slide, with the sentences below it. `slideScene` uses it for a view that is easier to read there. `whole` is
 * the room of a slide without sentences.
 */
export const slideSize = {
  width: 800,
  height: 473,
  wide: { width: 1061, height: 432 },
  whole: { width: 1061, height: 473 },
} as const
