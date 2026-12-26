// The page for other people has this file too, so it stays small and needs no other one.

/** True when a sentence names the thing to do first. A deck has one of these, or a board asks which one is right. */
export const namesStart = (text: string) =>
  /\bstart with\b|^start here\b|(^|[.,:] )(repair |(improve|pick|replace|assess|close) .+ first\b)/i.test(
    text,
  )
