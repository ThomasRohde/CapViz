// The pages below /docs/.
import { page } from './shell.mjs'

export async function build() {
  const main = '<section class="head"><h1>docs</h1></section>'
  return [
    {
      path: 'docs/index.html',
      text: page({ path: 'docs/', title: 'CapViz docs', description: 'docs', main }),
    },
  ]
}
