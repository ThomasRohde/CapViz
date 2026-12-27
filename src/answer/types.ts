import type { Detail } from '../scene/detail.js'
import type { Encoding, Family, Missing } from '../views/view.js'

/** Where a number comes from: how CapViz made it, and the rows that it used. */
export interface Proof {
  /** One or two sentences, such as `The yearly spend of Technology and data, divided by the total.` */
  how: string
  /** The names of the columns after the name of the row, with the unit. */
  columns: readonly string[]
  /** The most important rows first. A long list ends after some rows, and `more` counts the others. */
  rows: readonly ProofRow[]
  more?: number
}
export interface ProofRow {
  /** The capability, when the row is one. */
  id?: string
  name: string
  values: readonly (string | number | undefined)[]
}

/** The answer of a view in one sentence, with its proof. It has the same numbers as the picture. */
export interface Headline {
  /** At most 90 letters, when the names permit it. It has no full stop at the end. */
  text: string
  /** The visible capabilities that it is about. */
  nodes: readonly string[]
  proof: Proof
}

/** `true`: the data says the same. `false`: the data says something else. `unknown`: CapViz cannot tell. */
export type Verdict = 'true' | 'false' | 'unknown'

/** One thing that a sentence says, such as a number, or that something is the largest. */
export interface Claim {
  /** The part of the sentence. */
  text: string
  /** The place of this part in the sentence: the first letter, and the one after the last. */
  at: readonly [number, number]
  verdict: Verdict
  /** What the data says, in one sentence. It is for the writer of the headline. */
  because: string
  /** The words that make this part true, when CapViz knows them. */
  instead?: string
}
export interface Checked {
  text: string
  /** `false` when one claim is false. `true` when all are true. A sentence without a claim is `unknown`. */
  verdict: Verdict
  claims: readonly Claim[]
  /** The sentence with the correct words, when all false claims have them. */
  corrected?: string
}

/** What a picture needs besides its view. It is plain JSON. */
export interface Look {
  view: string
  params?: Readonly<Record<string, string | number>>
  encode?: Encoding
  focus?: string
  detail?: Detail
  /** Mark the capabilities that a filter finds, such as `maturity<3 and owners=Anna Berg`. */
  where?: string
  /**
   * With `where`, on the map: only the found capabilities, in their domains, so that a person can read each name.
   * `false` is the complete map with marks. Without it, a short list has only the found ones.
   */
  only?: boolean
  /** Mark the capabilities of this sentence in the findings of the picture, in place of the filter. 1 is the first one. */
  finding?: number
  /**
   * The question whose fact is the headline of the picture, such as `What does Payments cost?` CapViz asks it again with
   * new data, so the slide has the number of now.
   */
  asked?: string
}

/**
 * The number, the name or the ranking that a question asks for. `look` is the picture that shows it, and it has the
 * question in it. So `{ id, headline: fact.text, ...fact.look }` is a complete slide.
 */
export interface Fact extends Headline {
  look: Look
}

/** One view that can answer a question. */
export interface Answer extends Look {
  /** The question of the view. */
  question: string
  family: Family
  /** How well it fits. Only the order has a meaning. */
  score: number
  ready: boolean
  /** The data that the view waits for. */
  missing: readonly Missing[]
  /** Reasons to look at the picture with care. */
  doubts: readonly string[]
  /** What this view does not show. */
  not?: string
}
export interface Asked {
  question: string
  /** The filter in the question, such as `maturity<3 and importance>=4`, for a question that wants a list. */
  where?: string
  /** What CapViz found in the question: one part of the model, one capability, one system, a time. */
  about: readonly { kind: 'part' | 'capability' | 'item' | 'hours' | 'data'; text: string; id?: string }[]
  /**
   * The words that CapViz does not know, and that no name in the model has, such as `data centre`. The answers are not
   * about them, so tell it to the person.
   */
  unknown?: readonly string[]
  /**
   * What the question asks for and the data does not have, such as `Your data says nothing about partners or risks, so
   * it does not answer this question.` It also tells which words of the question no number can use, and what the number of
   * `fact` is when it is not the one that the question names, such as the cost of a system. Show it first. The answers are then only near to the question, so give them a heading
   * such as `Near to your question`, and do not show the headline of the first one as the answer.
   */
  lacks?: string
  /**
   * The second question, when a person asks two in one, such as `which capabilities does it change?`. The answer is only
   * for the first one, so tell it to the person.
   */
  rest?: string
  /**
   * The one number that the question asks for, such as `The total run cost is 1,457.68 EUR m`, or the best of a ranking.
   * It is the answer, so show it first, with its proof. The answers below it have the pictures that tell more.
   */
  fact?: Fact
  /** The best one first. A view without its data comes last. */
  answers: readonly Answer[]
  /** The views that answer together, when no single view shows all parts of the question. */
  together?: readonly string[]
}

/** A question that the data of this model can answer, for a person who does not know what to ask. */
export interface Suggestion extends Look {
  question: string
  headline: Headline
}

/** One slide of a deck. It is plain JSON, so an app can keep it, and draw it again with new data. */
export interface DeckSlide extends Look {
  id: string
  headline: string
  /** True when a person wrote the headline. CapViz checks it, and does not change it. */
  own?: boolean
  /**
   * The headline that CapViz had for this picture when the person wrote the own one. `reviewDeck` compares it with the
   * one of now, so a person hears about a new number also when CapViz cannot check the own words.
   */
  said?: string
  /** Which headline of the view it is, from 0. With new data, it helps CapViz to find the same one again. */
  nth?: number
  /**
   * The names behind the headline, when they are a few and the sentence does not have all of them. With new data,
   * `reviewDeck` tells which ones are new and which ones are gone.
   */
  names?: readonly string[]
  /** The sentences beside the picture. Without them, the findings of the view. */
  texts?: readonly string[]
  /** What the speaker says. It comes before the notes of CapViz. */
  notes?: string
  /** This slide answers the question of a person, so its title is the answer of the deck. */
  answers?: boolean
}
export interface SavedDeck {
  version: 1
  title: string
  subtitle?: string
  /**
   * The id of the purpose, or the question of a person. It stays when a person changes the title, and CapViz uses it to
   * write the answer of the deck above its facts. A deck that a person puts together has none.
   */
  about?: string
  slides: readonly DeckSlide[]
}

/** A slide after a look at the data as it is now. */
export interface SlideReview {
  id: string
  /**
   * `same`, `changed`: CapViz has a new headline, `false`: the headline of a person is not true now, `look`: the
   * headline of a person stays, and the one that CapViz has for this picture is different now, `gone`: no data.
   */
  state: 'same' | 'changed' | 'false' | 'look' | 'gone'
  /** The headline that the data gives now. */
  now?: Headline
  checked: Checked
  /** The own sentences beside the picture, checked in the same way. */
  texts?: readonly Checked[]
  /** One sentence about the difference. */
  because?: string
  /** True when CapViz has a new headline, and an own sentence below it still has a number of the old one. */
  old?: boolean
}

/** A reason to make a deck, such as `Where should we invest?` */
export interface Purpose {
  id: string
  /** The question of the people who will see the deck. */
  title: string
  /** For whom it is, in one short sentence. */
  about: string
  /** The model needs a set with this role, such as `goals`. Without it, the deck cannot answer its question. */
  role?: string
}

/** A part of a filter, such as `maturity<3`. */
export interface Condition {
  /**
   * The id of a measure or a set, or `gap`, `name`, `id`, `level`, `domain`, `in` (inside a group on any level),
   * `parent`, `needs` or `supplies`.
   */
  column: string
  sign: '=' | '!=' | '<' | '<=' | '>' | '>=' | '~'
  /** One value, names with `or` between them, `highest 10` for a rank, or an empty text for no value. */
  value: string | number
  /** In words, such as `maturity below 3`. */
  says: string
}
/** A choice of capabilities. */
export interface Filter {
  /** The filter as text. The same text gives the same filter, also with new data. */
  text: string
  /** All conditions in words, such as `maturity below 3, importance 4 or more, owner Anna Berg`. */
  says: string
  conditions: readonly Condition[]
}
/** What a filter finds. It always looks at the last level of the model or of the opened part. */
export interface Found {
  filter: Filter
  /** One row for each capability, the most urgent one first, and one column for each condition. */
  proof: Proof
  ids: readonly string[]
  /** How many capabilities CapViz looked at, and how many of them have no value for a condition. */
  of: number
  unknown: number
  /** When nothing fits because a name is not in the data: `There is no domain Paymnts. Did you mean Payments?` */
  help?: string
}
