import type { Run } from './study.js'
import { fingerprint } from '../experiments/hash.js'
const key = 'capviz.reviews.v1'
export const participant = () => crypto.randomUUID()
export const shuffle = <T>(values: T[]) => {
  const a = values.slice()
  for (let n = a.length - 1; n > 0; n--) {
    const index = Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296) * (n + 1))
    const v = a[index]
    a[index] = a[n]
    a[n] = v
  }
  return a
}
export type Choice = 'A' | 'B' | 'tie' | 'reject both'
export type Reviewer = { type: 'human' | 'agent'; id: string }
export function preference(
  runs: Run[],
  choice: Choice,
  strength: string,
  reasons: string,
  reviewer: Reviewer,
  elapsed: number,
  session: string,
) {
  const [a, b] = runs
  if (
    !a ||
    !b ||
    a.modelId !== b.modelId ||
    !a.quality.comparable ||
    !b.quality.comparable ||
    a.drawingId === b.drawingId
  )
    throw Error('This pair cannot be reviewed.')
  return {
    version: 1,
    kind: 'capviz.preference',
    id: participant(),
    reviewer,
    session,
    recordedAt: new Date().toISOString(),
    durationMs: Math.round(elapsed),
    presentation: 'blind-common-scale',
    modelId: a.modelId,
    source: {
      id: a.source.id,
      family: a.source.id === 'custom' ? a.modelId : a.source.family,
      split: a.source.split,
    },
    pairId: fingerprint([a.modelId, [a.drawingId, b.drawingId].sort()]),
    sides: runs.map((r) => ({
      variant: r.variant,
      geometryId: r.geometryId,
      drawingId: r.drawingId,
      options: r.map.options,
      auto: r.map.auto,
      step: r.step,
      method: r.method,
      metrics: r.analysis.metrics,
      layoutMs: r.time,
    })),
    choice,
    strength,
    reasons,
  }
}
export type Vote = ReturnType<typeof preference>
export function loadVotes(): Vote[] {
  try {
    const result = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(result)
      ? result.filter((r) => r?.kind === 'capviz.preference' && r.version === 1)
      : []
  } catch {
    return []
  }
}
export function storeVotes(votes: Vote[]) {
  try {
    localStorage.setItem(key, JSON.stringify(votes))
    return true
  } catch {
    return false
  }
}
export function voteExport(votes: Vote[]) {
  return {
    version: 1,
    kind: 'capviz.preferences',
    exportedAt: new Date().toISOString(),
    human: votes.filter((r) => r.reviewer.type === 'human'),
    agent: votes.filter((r) => r.reviewer.type === 'agent'),
  }
}
