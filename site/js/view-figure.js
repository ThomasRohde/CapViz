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
    // The library counts from the date of the data, so the words cannot say "today".
    const when = months
      ? `still good after ${months} ${plural(months, 'month', 'months')}`
      : 'good at the date of the data'
    return { value: found, text: `of ${all} values are ${when}` }
  }
  if (scene.view.id === 'sealevel')
    return { value: found, text: `of ${all} capabilities stay above the water` }
  return null
}

/**
 * Some sentences of the library promise more than the data can show, or give an order. The page says
 * only what the picture shows. A sentence that the library corrects does not match here, and it stays.
 */
const careful = [
  // A capability that a journey uses can also fail without a stop of the journey.
  [/^A fault at (.+) stops (\d+) of (\d+) journeys\.$/, '$1 is on $2 of $3 journeys.'],
  // The model does not know if there is a better layer to replace first.
  [/^Replace (.+) first\. It carries (.+)\.$/, '$1 is at the end of support, and it carries $2.'],
  // Both results change with the order of the domains.
  [
    /^The best seam is between (.+)\. Few links cross it\.$/,
    'In this order of domains, the line is lowest between $1.',
  ],
  [
    /^The weakest seam is between (.+)\. Do not split teams there without a plan\.$/,
    'In this order of domains, the line is highest between $1.',
  ],
  [/^Close these gaps first: (.+)\.$/, 'The largest gaps, with importance counted: $1.'],
  [
    /^Start here\. These are important and far from the target: (.+)\.$/,
    'Important, and far from the target: $1.',
  ],
  [/^The best times? for a large change: (.+)\.$/, 'The longest times with no group above the limit: $1.'],
  [
    /^The hardest moment is (.+)\. (\d+) of (\d+) domains must play together\.$/,
    'The most domains are at work at $1: $2 of $3.',
  ],
  [/^(\d+) elements are in no item of this set\.$/, '$1 elements are in none of these products.'],
  // The view knows a value, a cost and a link. A person gives the order.
  [/^Start with (.+)\.$/, 'Important, ready, and with much work for AI: $1.'],
  [/^Pick these first: (.+?)\. They give (.+)$/, 'The largest fruit within reach: $1. They give $2'],
  [/^First, cut the link from (.+?)\. Then (.+)$/, 'Without the link from $1, $2'],
  // The set can hold units that do the work, and not only owners.
  [/^(\d+) units do the same work here: (.+)\.$/, '$1 units work in each of these: $2.'],
  [/^(\d+) of (\d+) capabilities have one owner\.$/, '$1 of $2 capabilities are the work of one unit.'],
  [/^(\d+) capabilities have no owner\.$/, '$1 capabilities have no unit.'],
]
const say = (text) => {
  const [from, to] = careful.find(([pattern]) => pattern.test(text)) ?? []
  return from ? text.replace(from, to) : text
}

/** The findings to show as sentences. The number already tells the first one of these two views. */
export const sentences = (scene) =>
  (['fog', 'sealevel'].includes(scene.view.id) ? scene.findings.slice(1) : scene.findings).map((f) => ({
    ...f,
    text: say(f.text),
  }))
