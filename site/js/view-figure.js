// The large number beside a view that has a time or a level. The page and the tool that writes the
// page both use it, so the number is correct before the script runs.
const plural = (n, one, many) => (n === 1 ? one : many)

/** The hour when each capability feels a failure, from the links and their delays. */
export function reach(atlas, failed) {
  const time = new Map([[failed, 0]])
  const queue = [failed]
  while (queue.length) {
    queue.sort((a, b) => time.get(a) - time.get(b))
    const at = queue.shift()
    for (const { from, to, delay = 1 } of atlas.links) {
      const t = time.get(at) + delay
      if (from.id !== at || t >= (time.get(to.id) ?? Infinity)) continue
      time.set(to.id, t)
      queue.push(to.id)
    }
  }
  time.delete(failed)
  return time
}

/** The number and the words after it, or null for a view without one. */
export function figure(scene, atlas) {
  const { hours, months, capability } = scene.values
  const all = atlas.leaves.length
  const found = scene.findings[0]?.nodes.length ?? 0
  if (scene.view.id === 'shockwave') {
    const n = [...reach(atlas, capability).values()].filter((t) => t <= hours).length
    const when = hours ? `in ${hours} ${plural(hours, 'hour', 'hours')}` : 'at once'
    return { value: n, text: `${plural(n, 'capability feels', 'capabilities feel')} it ${when}` }
  }
  if (scene.view.id === 'fog') {
    const when = months ? `in ${months} ${plural(months, 'month', 'months')}` : 'today'
    return { value: found, text: `of ${all} values are still good ${when}` }
  }
  if (scene.view.id === 'sealevel')
    return { value: found, text: `of ${all} capabilities stay above the water` }
  return null
}

/** The findings to show as sentences. The number already tells the first one of these two views. */
export const sentences = (scene) =>
  ['fog', 'sealevel'].includes(scene.view.id) ? scene.findings.slice(1) : scene.findings
