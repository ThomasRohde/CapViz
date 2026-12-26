// From a question to an answer that a person can show: the correct view, a true headline and a slide.
// A page that only draws does not need this, so it has its own path: `@trohde/capviz/answers`.
export { ask, factOf, notUsed, questionIn, suggest } from './answer/ask.js'
export type { AskOptions } from './answer/ask.js'
export { checkHeadline } from './answer/check.js'
export {
  deckAnswer,
  deckBytes,
  deckScenes,
  newsOf,
  planDeck,
  planDeckSteps,
  purposes,
  purposesFor,
  refreshDeck,
  reviewDeck,
  reviewDeckSteps,
} from './answer/deck.js'
export type { AnswerDeckOptions, DeckScenes, PlanOptions, PlanProgress } from './answer/deck.js'
export { careOf, foundLine, pictureOf } from './answer/deck-scene.js'
export type { Care, Drawn, Paper } from './answer/deck-scene.js'
export { namesBehind } from './answer/deck-same.js'
export { ringed } from './answer/filter-marks.js'
export { isOnly, onlyScene } from './answer/only.js'
export { doubts } from './answer/doubts.js'
export { headlines } from './answer/headline.js'
export type { HeadlineOptions } from './answer/headline.js'
export { filterOf, find, hidden, marksOf, wordsToFilter } from './answer/filter.js'
export { marksFor } from './answer/marks.js'
export { dateText, deckPage } from './answer/page.js'
export type { Page, PageKit, PageOptions } from './answer/page.js'
export { rowsBytes, rowsText } from './answer/rows.js'
export type { Holds } from './answer/share.js'
export { allRows } from './answer/tell.js'
export type {
  Answer,
  Asked,
  Checked,
  Claim,
  Condition,
  DeckSlide,
  Filter,
  Found,
  Fact,
  Headline,
  Look,
  Proof,
  ProofRow,
  Purpose,
  SavedDeck,
  SlideReview,
  Suggestion,
  Verdict,
} from './answer/types.js'
