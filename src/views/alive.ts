import type { Attrs } from '../scene/node.js'

/**
 * The slow movements that a view can have when nobody touches it. They never carry data, because a
 * file, a print and a reader who asks for less motion do not have them.
 */
export type Alive =
  /** Turn round the middle, or the other way. */
  | 'spin'
  | 'back'
  /** Move from side to side on the lower edge, as a tree does. */
  | 'sway'
  /** Move up and down. */
  | 'bob'
  /** Become pale and strong again. */
  | 'twinkle'
  /** Close for a moment, as an eye does. */
  | 'blink'
  /** Go to one side and back. */
  | 'drift'
  /** Fall and start again at the top. */
  | 'fall'
  /**
   * Move the dashes along a line. `by` is the length of one dash and one space. When the line has a
   * `stroke-dashoffset` of its own, make `by` larger by the opposite of it.
   */
  | 'run'

export interface AliveOptions {
  /** The time of one full movement in seconds. */
  time?: number
  /** Start this many seconds later in the movement, so that equal parts do not move as one. */
  delay?: number
  /** How far: pixels for `bob`, `drift`, `fall` and `run`, degrees for `sway`. */
  by?: number
  /** The fixed point of `spin` and `sway`, as in CSS. The default is the middle, and the lower edge for `sway`. */
  origin?: string
}

/**
 * Attributes that make a part move when it is in a page. Put them on a part without a `transform`
 * and without `data-mark`, because the movement between two views uses those.
 */
export function alive(kind: Alive, { time, delay, by, origin }: AliveOptions = {}): Attrs {
  const unit = kind === 'sway' ? 'deg' : 'px'
  const style = [
    time !== undefined && '--cv-time:' + time + 's',
    delay !== undefined && 'animation-delay:' + -Math.round(delay * 100) / 100 + 's',
    by !== undefined && '--cv-by:' + by + unit,
    origin !== undefined && 'transform-origin:' + origin,
  ].filter(Boolean)
  return { class: 'cv-a cv-' + kind, ...(style.length ? { style: style.join(';') } : {}) }
}

/** The style of these movements. `mount` adds the class `cv-alive` to its element. */
export const aliveCss = `
@media (prefers-reduced-motion:no-preference){
.cv-alive .cv-a{transform-box:fill-box;transform-origin:50% 50%}
.cv-alive .cv-spin{animation:cv-spin var(--cv-time,24s) linear infinite}
.cv-alive .cv-back{animation:cv-spin var(--cv-time,24s) linear infinite reverse}
.cv-alive .cv-sway{transform-origin:50% 100%;animation:cv-sway var(--cv-time,7s) ease-in-out infinite alternate}
.cv-alive .cv-bob{animation:cv-bob var(--cv-time,5s) ease-in-out infinite alternate}
.cv-alive .cv-twinkle{animation:cv-twinkle var(--cv-time,4s) ease-in-out infinite alternate}
.cv-alive .cv-blink{animation:cv-blink var(--cv-time,6s) linear infinite}
.cv-alive .cv-drift{animation:cv-drift var(--cv-time,18s) ease-in-out infinite alternate}
.cv-alive .cv-fall{animation:cv-fall var(--cv-time,6s) linear infinite}
.cv-alive .cv-run{animation:cv-run var(--cv-time,3s) linear infinite}
.cv-alive .cv-stage:has(>svg.cv-old) .cv-a{animation-play-state:paused}
}
@keyframes cv-spin{to{transform:rotate(1turn)}}
@keyframes cv-sway{from{transform:rotate(calc(var(--cv-by,2deg)*-1))}to{transform:rotate(var(--cv-by,2deg))}}
@keyframes cv-bob{from{transform:translateY(calc(var(--cv-by,4px)*-1))}to{transform:translateY(var(--cv-by,4px))}}
@keyframes cv-twinkle{from{opacity:1}to{opacity:.3}}
@keyframes cv-blink{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.06)}}
@keyframes cv-drift{from{transform:translateX(calc(var(--cv-by,16px)*-1))}to{transform:translateX(var(--cv-by,16px))}}
@keyframes cv-fall{0%{transform:translateY(0);opacity:0}12%{opacity:1}80%{opacity:1}100%{transform:translateY(var(--cv-by,120px));opacity:0}}
@keyframes cv-run{to{stroke-dashoffset:calc(var(--cv-by,12px)*-1)}}
`
