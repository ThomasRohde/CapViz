import type { Atlas, CapabilityNode } from '@trohde/capviz'

interface Props {
  atlas: Atlas
  node: CapabilityNode
  onSelect: (id: string) => void
  onChange: (key: string, value: number) => void
}

/** The values of one capability. Change a value, and the picture changes. */
export function Panel({ atlas, node, onSelect, onChange }: Props) {
  const own = new Set(node.leaves)
  const needs = atlas.links.filter((l) => own.has(l.to) && !own.has(l.from)).map((l) => l.from)
  const feeds = atlas.links.filter((l) => own.has(l.from) && !own.has(l.to)).map((l) => l.to)
  const scales = ['maturity', 'target', 'importance'].map((id) => atlas.measures.get(id)!)
  const spend = atlas.measures.get('spend')!
  const single = node.children.length === 0

  return (
    <>
      <p className="path">{node.parent ? node.domain.name + ', ' + node.parent.name : 'Domain'}</p>
      <h2>{node.name}</h2>
      {scales.map((measure) => {
        const value = atlas.number(measure, node) ?? measure.domain[0]
        return (
          <label key={measure.id} className="value">
            {measure.label}
            <output>{+value.toFixed(1)}</output>
            <input
              type="range"
              min={measure.domain[0]}
              max={measure.domain[1]}
              step={0.5}
              value={value}
              disabled={!single}
              onChange={(e) => onChange(measure.id, e.target.valueAsNumber)}
            />
          </label>
        )
      })}
      <p className="value">
        {spend.label}
        <b>
          {+(atlas.number(spend, node) ?? 0).toFixed(1)} {spend.unit}
        </b>
      </p>
      <Neighbours title="Needs" nodes={needs} onSelect={onSelect} />
      <Neighbours title="Is needed by" nodes={feeds} onSelect={onSelect} />
    </>
  )
}

function Neighbours(props: { title: string; nodes: CapabilityNode[]; onSelect: Props['onSelect'] }) {
  const nodes = [...new Set(props.nodes)]
  if (!nodes.length) return null
  return (
    <>
      <h3>{props.title}</h3>
      <ul className="neighbours">
        {nodes.map((n) => (
          <li key={n.id}>
            <button type="button" onClick={() => props.onSelect(n.id)}>
              {n.short}
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
