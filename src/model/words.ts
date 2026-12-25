/** The letters and the digits of a text. So `Check-in` and `check in` are the same word. */
export const plain = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')

/** Add a value to the list of a key. A copy of the list for each value makes a large file slow. */
export function put<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}
