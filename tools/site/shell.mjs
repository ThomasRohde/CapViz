// The frame that all pages below the home page share: head, bar, menu and footer.
export const address = 'https://thomasrohde.github.io/CapViz/'
export const repository = 'https://github.com/ThomasRohde/CapViz'

export const escape = (text) =>
  String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

/** The links of the bar and the menu. The home page has the same list in site/index.html. */
export const places = [
  ['views/', 'Views'],
  ['templates/', 'Templates'],
  ['play/', 'Play'],
  ['docs/', 'Docs'],
  [repository, 'GitHub'],
]

/** The way from a page back to the root of the site, such as `../../`. */
export const up = (path) => '../'.repeat(path.split('/').length - 1) || './'

/** Data for a search engine. No text in it can close the script element. */
export const data = (value) =>
  `<script type="application/ld+json">${JSON.stringify(value).replaceAll('<', '\\u003c')}</script>`

/**
 * One complete page.
 * - `path`: the address below the root, such as `views/iris/`. It ends with a slash.
 * - `title`, `description`: plain text for the tab, a search engine and a link in a chat.
 * - `main`: the HTML of the page.
 * - `image`, `imageAlt`: the picture for a link, 1200 x 630, as a path from the root.
 * - `ground`, `ink`: the colours of the bar and the first section.
 * - `styles`, `scripts`: more files, as paths from the root.
 * - `head`: more HTML for the head.
 * - `root`: the way to the root of the site, if the page can be at more than one address.
 * - `listed`: `false` for a page that a search engine must not show.
 */
export function page({
  path,
  title,
  description,
  main,
  image = 'preview.png',
  imageAlt = 'One capability model, drawn as many different maps.',
  ground = '#ffffff',
  ink = '#102b35',
  styles = [],
  scripts = [],
  head = '',
  root = up(path),
  listed = true,
}) {
  const link = ([to, name]) => {
    const here = !to.startsWith('http') && path.startsWith(to) ? ' aria-current="page"' : ''
    return `<a href="${to.startsWith('http') ? to : root + to}"${here}>${name}</a>`
  }
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escape(title)}</title>
    <meta name="description" content="${escape(description)}" />
    <meta name="theme-color" content="${ground}" />
    ${listed ? `<link rel="canonical" href="${address + path}" />` : '<meta name="robots" content="noindex" />'}
    <link rel="icon" href="${root}web/mark.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="${root}web/touch.png" />
    <link rel="preload" href="${root}fonts/barlow-semi-condensed-700.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="preload" href="${root}fonts/dm-sans.woff2" as="font" type="font/woff2" crossorigin />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="CapViz" />
    <meta property="og:title" content="${escape(title)}" />
    <meta property="og:description" content="${escape(description)}" />
    <meta property="og:url" content="${address + path}" />
    <meta property="og:image" content="${address + image}" />
    <meta property="og:image:alt" content="${escape(imageAlt)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    ${['fonts/fonts.css', 'base.css', 'pages.css', ...styles].map((f) => `<link rel="stylesheet" href="${root + f}" />`).join('\n    ')}
    ${['js/menu.js', ...scripts].map((f) => `<script type="module" src="${root + f}"></script>`).join('\n    ')}
    ${head}
  </head>
  <body style="--ground: ${ground}; --ground-ink: ${ink}; --bar-ink: ${ink}">
    <a class="skip" href="#main">Skip to content</a>
    <header class="bar">
      <a class="brand" href="${root}"><img src="${root}web/mark.svg" width="30" height="30" alt="" />CapViz</a>
      <nav aria-label="Main">${places.map(link).join('')}</nav>
      <details class="menu"><summary>Menu</summary><div>${places.map(link).join('')}</div></details>
      <a class="go" href="${root}atlas/">Open the app</a>
    </header>
    <main id="main">
${main}
    </main>
    <footer>
      <p>
        CapViz is open source under the <a href="${root}LICENSE.txt">MIT licence</a>. All values in the
        sample models are invented.
      </p>
      <nav aria-label="More">
        ${[...places, ['atlas/', 'CapViz Atlas'], ['workbench/', 'Layout workbench'], [repository + '/issues', 'Report a problem']].map(link).join('\n        ')}
      </nav>
    </footer>
  </body>
</html>
`
}
