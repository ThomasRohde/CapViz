import { bedrock } from './bedrock.js'
import { compass } from './compass.js'
import { contact } from './contact.js'
import { deep } from './deep.js'
import { fog } from './fog.js'
import { garden } from './garden.js'
import { iris } from './iris.js'
import { loom } from './loom.js'
import { map } from './map.js'
import { mobile } from './mobile.js'
import { outage } from './outage.js'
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
import { arrivals } from './arrivals.js'
import { ascent } from './ascent.js'
import { autumn } from './autumn.js'
import { circuit } from './circuit.js'
import { clockwork } from './clockwork.js'
import { constellations } from './constellations.js'
import { division } from './division.js'
import { eyes } from './eyes.js'
import { forecast } from './forecast.js'
import { fortress } from './fortress.js'
import { balance } from './balance.js'
import { iceberg } from './iceberg.js'
import { ladders } from './ladders.js'
import { orchard } from './orchard.js'
import { pinball } from './pinball.js'
import { receipt } from './receipt.js'
import { spectrum } from './spectrum.js'
import { table } from './table.js'
import { tenants } from './tenants.js'
import { jugglers } from './jugglers.js'
import { stadium } from './stadium.js'
import { jigsaw } from './jigsaw.js'
import { chains } from './chains.js'
import { freight } from './freight.js'
import { regatta } from './regatta.js'
import { ModelError } from '../model/types.js'
import type { View } from './view.js'

export {
  bedrock,
  compass,
  contact,
  deep,
  fog,
  garden,
  iris,
  loom,
  map,
  mobile,
  outage,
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
  iceberg,
  constellations,
  clockwork,
  division,
  pinball,
  ladders,
  spectrum,
  receipt,
  fortress,
  orchard,
  autumn,
  balance,
  circuit,
  eyes,
  forecast,
  arrivals,
  table,
  ascent,
  tenants,
  jugglers,
  stadium,
  jigsaw,
  chains,
  freight,
  regatta,
}
/** All built-in views, in the order of the questions that they answer. */
export const views: readonly View[] = [
  map,
  deep,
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
  outage,
  bedrock,
  compass,
  pulse,
  score,
  loom,
  redline,
  zipper,
  iceberg,
  constellations,
  clockwork,
  division,
  pinball,
  ladders,
  spectrum,
  receipt,
  fortress,
  orchard,
  autumn,
  balance,
  circuit,
  eyes,
  forecast,
  arrivals,
  table,
  ascent,
  tenants,
  jugglers,
  stadium,
  jigsaw,
  chains,
  freight,
  regatta,
]

/** The id of a built-in view. An editor suggests the ids, and each other text is also correct. */
export type ViewId =
  | 'map'
  | 'deep'
  | 'wordmap'
  | 'periodic'
  | 'patchwork'
  | 'iris'
  | 'spread'
  | 'garden'
  | 'fog'
  | 'territory'
  | 'relief'
  | 'mobile'
  | 'sealevel'
  | 'transit'
  | 'contact'
  | 'shockwave'
  | 'outage'
  | 'bedrock'
  | 'compass'
  | 'pulse'
  | 'score'
  | 'loom'
  | 'redline'
  | 'zipper'
  | 'iceberg'
  | 'constellations'
  | 'clockwork'
  | 'division'
  | 'pinball'
  | 'ladders'
  | 'spectrum'
  | 'receipt'
  | 'fortress'
  | 'orchard'
  | 'autumn'
  | 'balance'
  | 'circuit'
  | 'eyes'
  | 'forecast'
  | 'arrivals'
  | 'table'
  | 'ascent'
  | 'tenants'
  | 'jugglers'
  | 'stadium'
  | 'jigsaw'
  | 'chains'
  | 'freight'
  | 'regatta'
  | (string & {})

/** A built-in view by its id. A view object passes through, so that a host can use its own views. */
export function viewOf(view: ViewId | View): View {
  if (typeof view !== 'string') return view
  const found = views.find((v) => v.id === view)
  if (!found)
    throw new ModelError(
      'unknown-view',
      'No view has the id ' + view + '. Use one of ' + views.map((v) => v.id).join(', '),
    )
  return found
}
