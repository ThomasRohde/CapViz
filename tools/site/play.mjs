// The pages below /play/.
import { page } from './shell.mjs'

export async function build() {
  const main = '<section class="head"><h1>play</h1></section>'
  return [
    {
      path: 'play/index.html',
      text: page({ path: 'play/', title: 'CapViz play', description: 'play', main }),
    },
  ]
}
