import { bedrock } from './bedrock.js'
import { compass } from './compass.js'
import { contact } from './contact.js'
import { fog } from './fog.js'
import { garden } from './garden.js'
import { iris } from './iris.js'
import { loom } from './loom.js'
import { map } from './map.js'
import { mobile } from './mobile.js'
import { patchwork } from './patchwork.js'
import { periodic } from './periodic.js'
import { pulse } from './pulse.js'
import { redline } from './redline.js'
import { relief } from './relief.js'
import { score } from './score.js'
import { sealevel } from './sealevel.js'
import { shockwave } from './shockwave.js'
import { spread } from './spread.js'
import { territory } from './territory.js'
import { transit } from './transit.js'
import { wordmap } from './wordmap.js'
import { zipper } from './zipper.js'
import type { View } from './view.js'

export {
  bedrock,
  compass,
  contact,
  fog,
  garden,
  iris,
  loom,
  map,
  mobile,
  patchwork,
  periodic,
  pulse,
  redline,
  relief,
  score,
  sealevel,
  shockwave,
  spread,
  territory,
  transit,
  wordmap,
  zipper,
}
/** All built-in views, in the order of the questions that they answer. */
export const views: readonly View[] = [
  map,
  wordmap,
  periodic,
  patchwork,
  iris,
  spread,
  garden,
  fog,
  territory,
  relief,
  mobile,
  sealevel,
  transit,
  contact,
  shockwave,
  bedrock,
  compass,
  pulse,
  score,
  loom,
  redline,
  zipper,
]
