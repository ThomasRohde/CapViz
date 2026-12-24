import { useEffect, useRef } from 'react'
import { mount } from '@trohde/capviz'
import type { MountOptions, Mounted } from '@trohde/capviz'

/** Any CapViz view as a component. The props are the options of `mount`. */
export function CapView({ className, ...options }: MountOptions & { className?: string }) {
  const element = useRef<HTMLDivElement>(null)
  const view = useRef<Mounted | null>(null)

  useEffect(() => {
    view.current = mount(element.current!, options)
    return () => {
      view.current?.destroy()
      view.current = null
    }
    // The next effect sends all later changes.
  }, [])

  // Give the same set of props each time, because React needs a list of the same length.
  useEffect(() => {
    view.current?.update(options)
  }, Object.values(options))

  return <div ref={element} className={className} />
}
