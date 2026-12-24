/** The letters and the digits of a text. So `Check-in` and `check in` are the same word. */
export const plain = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
