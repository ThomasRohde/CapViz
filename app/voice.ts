// The voice is a part of the public site, beside the app. A copy of Atlas
// without the site has no voice, and then it shows no buttons for it.
interface Voice {
  recordings(): Promise<Record<string, { seconds: number }>>
  speak(id: string, options?: { words?: boolean }): Promise<boolean>
  stop(): void
  wire(root?: ParentNode): Promise<void>
}

let ready: Promise<Voice | null> | undefined
const load = () =>
  (ready ??= import(new URL('../js/voice.js', document.baseURI).href).then(
    (m) => m as Voice,
    () => null,
  ))

export async function hasVoice(id: string) {
  const voice = await load()
  return !!voice && id in (await voice.recordings())
}
/** Gives true if the recording played to its end. */
export async function speak(id: string, options?: { words?: boolean }) {
  return (await (await load())?.speak(id, options)) ?? false
}
export async function silence() {
  if (ready) (await ready)?.stop()
}
/** Bring the buttons with `data-voice` in this part of the page to life. */
export async function wire(root: ParentNode) {
  await (await load())?.wire(root)
}
