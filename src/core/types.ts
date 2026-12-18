export interface Capability {
  id: string
  name: string
  collapsed?: boolean
  children?: readonly Capability[]
}
export interface Model {
  id?: string
  name?: string
  roots: readonly Capability[]
}
export type Input = Model | Capability | readonly Capability[] | { tree: Capability }
export type Algorithm = 'balanced' | 'ordered' | 'matched' | 'capviz'
export type Revision =
  | 'initial'
  | 'cohesion'
  | 'guidesTrial'
  | 'guides'
  | 'hierarchy'
  | 'stable'
  | 'flush'
  | 'adaptive'
  | 'auto'
export type AutoRevision = 'flush' | 'adaptive'
export interface AutoDecision {
  rule: 'auto-v1'
  selected: AutoRevision
  reason: string
  comparison?: {
    /** Values are ordered Flush, then Adaptive Flush. */
    rows: [number, number]
    displayType: [number, number]
    savedLeafAreas: number
    relief: number
    groupId?: string
  }
}
export interface Frame {
  width: number
  height: number
}
export interface Bounds extends Frame {
  x: number
  y: number
}
export interface Options {
  algorithm?: Algorithm
  frame?: Frame
  maxWidth?: number
  leafWidth?: number
  leafHeight?: number
  titleHeight?: number
  gap?: number
  padding?: number
  fontSize?: number
  depth?: number
  collapsed?: readonly string[]
  frontier?: number
  budget?: number
  previous?: Layout
  revision?: Revision
  neighbourRetention?: boolean
  locks?: readonly (Bounds & { id: string })[]
}
export type Settings = Required<Omit<Options, 'previous' | 'maxWidth'>> & { maxWidth?: number }
export interface Label {
  lines: string[]
  widths: number[]
  size: number
  lineHeight: number
  box: Bounds
  fits: boolean
}
export interface PlacedNode extends Bounds {
  id: string
  name: string
  parentId: string | null
  localX: number
  localY: number
  depth: number
  leaf: boolean
  collapsed: boolean
  row: number
  label: Label
  /** Size of the natural child rows before any expansion, present only on stretched groups. */
  fit?: Frame
}
export interface Diagnostic {
  code: string
  message: string
  id?: string
  severity: 'error' | 'warning' | 'info'
}
export interface SearchStats {
  attempts: number
  candidates: number
  maxFrontier: number
  pruned: number
  exhausted: boolean
  fallback: boolean
  finalists: number
  reasons: string[]
  searchLimit: number
  intervals: number
  heightMatches: number
  maxBeam: number
  truncatedGroups: number
  priorCandidates: number
  retainedSizes: number
  decisions: {
    id: string
    generated: number
    kept: number
    requestedHeights: number[]
    retainedHeights: number[]
  }[]
}
export interface Layout extends Frame {
  version: 1
  source?: 'manual'
  name: string
  options: Settings
  /** Present only when the requested revision is experimental Auto. */
  auto?: AutoDecision
  nodes: PlacedNode[]
  diagnostics: Diagnostic[]
  stats: SearchStats
}
export class LayoutError extends Error {
  constructor(
    public code: string,
    message: string,
    public id?: string,
  ) {
    super(message)
    this.name = 'LayoutError'
  }
}
