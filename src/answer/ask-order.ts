const order = new RegExp(
  '^(?:please )?(?:(?:can|could|would) you )?(?:please )?' +
    '(?:make|create|build|give|prepare|draw|show|write|generate|do|i (?:need|want)|we (?:need|want))(?: me| us)? ' +
    // What the person wants to have, and for whom.
    '(?:(?:an?|the|some|one|my|our) )?(?:[\\w-]+ ){0,3}?' +
    '(?:decks?|slides?|presentations?|powerpoints?|pages?|pictures?|charts?|reports?)' +
    '(?: (?:for|to) (?:the |our |my )?[\\w-]+(?: [\\w-]+)??)??' +
    ' (?:about|on|showing|that (?:shows?|tells?|explains?|answers?)|which (?:shows?|tells?)|with|to show) ',
  'i',
)

/**
 * The question in an order. `Make a deck for the board about where we should invest` is `Where should we invest?` The
 * words of the order are no title for a slide, and no view is about them.
 */
export function questionIn(text: string): string {
  const all = text.replace(/\s+/g, ' ').trim()
  const rest = all.replace(order, '')
  if (rest === all || rest.length < 5) return all
  // `Where we should invest` is a part of a sentence, and `Where should we invest?` is a question.
  const turned = rest.replace(
    /^((?:where|what|which|when|who|how)(?: \w+)??) (we|you|they|it|i) (should|can|could|must|will|do|are|have) (.+?)[.?!]*$/i,
    (_, ask: string, who: string, verb: string, more: string) => `${ask} ${verb} ${who} ${more}?`,
  )
  return turned.charAt(0).toUpperCase() + turned.slice(1)
}
