import { useCallback, useMemo, useState } from 'react'
import { createAtlas, families, overview, viewOf, withValues } from '@trohde/capviz'
import type { ModelInput, Scene } from '@trohde/capviz'
import bank from '@trohde/capviz/models/retail-bank.json'
import { CapView } from './CapView'
import { Panel } from './Panel'

export function App() {
  const [model, setModel] = useState<ModelInput>(bank)
  const [view, setView] = useState('iris')
  const [selected, setSelected] = useState<string | null>('kyc')
  const [highlight, setHighlight] = useState<readonly string[] | null>(null)
  const [scene, setScene] = useState<Scene | null>(null)

  // An atlas is a model that is ready to draw. Keep it until the model changes.
  const atlas = useMemo(() => createAtlas(model), [model])
  const ready = useMemo(() => overview(atlas).filter((v) => v.ready), [atlas])
  const node = selected ? atlas.find(selected) : undefined
  const onDraw = useCallback((next: Scene | null) => setScene(next), [])

  return (
    <main>
      <section className="work">
        <header>
          <h1>{viewOf(view).question}</h1>
          <label>
            View
            <select value={view} onChange={(e) => setView(e.target.value)}>
              {Object.entries(families).map(([family, title]) => (
                <optgroup key={family} label={title}>
                  {ready
                    .filter((v) => viewOf(v.view).family === family)
                    .map((v) => (
                      <option key={v.view} value={v.view}>
                        {viewOf(v.view).title}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
        </header>
        <CapView
          className="view"
          model={atlas}
          view={view}
          selected={selected}
          highlight={highlight}
          fonts="atlas"
          controls
          onSelect={setSelected}
          onDraw={onDraw}
        />
        <ul className="findings">
          {scene?.findings.map((finding) => (
            <li key={finding.text}>
              <button
                type="button"
                onPointerEnter={() => setHighlight(finding.nodes)}
                onPointerLeave={() => setHighlight(null)}
                onFocus={() => setHighlight(finding.nodes)}
                onBlur={() => setHighlight(null)}
              >
                {finding.text}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <aside aria-label="The selected capability">
        {node ? (
          <Panel
            atlas={atlas}
            node={node}
            onSelect={setSelected}
            // `withValues` gives a new model. CapViz draws again when it gets a new object.
            onChange={(key, value) => setModel((old) => withValues(old, { [node.id]: { [key]: value } }))}
          />
        ) : (
          <p className="hint">Select a capability to see its values.</p>
        )}
        <p className="source">The bank and all its data are invented.</p>
      </aside>
    </main>
  )
}
