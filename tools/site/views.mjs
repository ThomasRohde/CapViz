// The pages below /views/.
import { page } from './shell.mjs'

export async function build() {
  const main = '<section class="head"><h1>views</h1></section>'
  return [
    {
      path: 'views/index.html',
      text: page({ path: 'views/', title: 'CapViz views', description: 'views', main }),
    },
  ]
}
