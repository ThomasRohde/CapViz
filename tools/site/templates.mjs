// The pages below /templates/.
import { page } from './shell.mjs'

export async function build() {
  const main = '<section class="head"><h1>templates</h1></section>'
  return [
    {
      path: 'templates/index.html',
      text: page({ path: 'templates/', title: 'CapViz templates', description: 'templates', main }),
    },
  ]
}
