// An exploded view of a capability hierarchy for the cover. The example maps
// below it are rendered separately by the public layout API.
const domains = [
  // Coordinates on the drawing plane, lift above it, and leaf counts by row.
  {
    name: 'Strategy',
    icon: 'aim',
    x: 0,
    y: 0,
    w: 184,
    h: 137,
    lift: 54,
    rows: [2, 2],
    colors: ['#87e6c6', '#41c6a2', '#0c9b79', '#087562', '#075a48'],
  },
  {
    name: 'Operations',
    icon: 'box',
    x: 204,
    y: 0,
    w: 206,
    h: 137,
    lift: 78,
    rows: [3, 3],
    colors: ['#9fdafa', '#62b9f1', '#3296da', '#2364b4', '#154c85'],
  },
  {
    name: 'Customer',
    icon: 'people',
    x: 0,
    y: 158,
    w: 184,
    h: 146,
    lift: 35,
    rows: [2, 2],
    colors: ['#ffe19b', '#ffc360', '#e69a29', '#cb781e', '#77400d'],
  },
  {
    name: 'Technology',
    icon: 'stack',
    x: 204,
    y: 158,
    w: 206,
    h: 146,
    lift: 52,
    rows: [3, 3],
    colors: ['#d3c3ff', '#ad99f6', '#8c73e6', '#6951bb', '#44307f'],
  },
]
const symbols = {
  aim: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="5"/><path d="M12 12 22 2"/>',
  box: '<path d="M2 7 12 2 22 7V17L12 22 2 17ZM2 7 12 12 22 7M12 12V22M7 4.5 17 9.5"/>',
  people:
    '<circle cx="9" cy="7" r="4"/><path d="M1 21v-2a7 5 0 0 1 7-5h2a7 5 0 0 1 7 5v2M16 3a4 4 0 0 1 0 8m2 3q5 1 5 7"/>',
  stack: '<path d="M1 7 12 1 23 7 12 13ZM1 12 12 18 23 12M1 17 12 23 23 17"/>',
}

// Project both axes equally. Moving one unit along the second and back one
// along the first translates an object vertically in the final illustration.
function slab(w, h, z, r, top, west, east, edge) {
  return `<g stroke-linejoin="round">
    <path d="M${r / 4} ${r / 4}Q0 ${r / 2} 0 ${r}V${h - r}Q0 ${h - r / 2} ${r / 4} ${h - r / 4}
      l${-z} ${z} Q${-z} ${h - r / 2 + z} ${-z} ${h - r + z}V${r + z}Q${-z} ${r / 2 + z} ${r / 4 - z} ${r / 4 + z}Z" fill="${west}"/>
    <path d="M${r / 4} ${h - r / 4}Q${r / 2} ${h} ${r} ${h}H${w - r}Q${w - r / 2} ${h} ${w - r / 4} ${h - r / 4}
      l${-z} ${z}Q${w - r / 2 - z} ${h + z} ${w - r - z} ${h + z}H${r - z}Q${r / 2 - z} ${h + z} ${r / 4 - z} ${h - r / 4 + z}Z" fill="${east}"/>
    <rect width="${w}" height="${h}" rx="${r}" fill="${top}" stroke="${edge}" stroke-width="1.1"/>
  </g>`
}

function tray({ name, icon, x, y, w, h, lift, rows, colors: [light, middle, side, dark, ink] }) {
  const tiles = rows
    .map((count, i) => {
      const gap = 9,
        tw = (w - 24 - gap * (count - 1)) / count,
        th = (h - 62 - gap * (rows.length - 1)) / rows.length
      return Array.from(
        { length: count },
        (_, j) =>
          `<g transform="translate(${19 + j * (tw + gap)} ${43 + i * (th + gap)})">
        <rect x="-9" y="9" width="${tw}" height="${th}" rx="5" fill="${dark}" opacity=".28" filter="url(#soft)"/>
        ${slab(tw, th, 6, 5, 'url(#tile-' + icon + ')', middle, light, 'white')}
      </g>`,
      ).join('')
    })
    .join('')
  return `<defs>
    <linearGradient id="top-${icon}" x2=".95" y2=".6"><stop stop-color="${light}"/><stop offset="1" stop-color="${middle}"/></linearGradient>
    <linearGradient id="tile-${icon}" x2=".5" y2="1"><stop stop-color="white"/><stop offset="1" stop-color="${light}" stop-opacity=".46"/></linearGradient>
    <linearGradient id="face-${icon}"><stop stop-color="${side}"/><stop offset="1" stop-color="${middle}"/></linearGradient>
    </defs>
    <g transform="translate(${x + lift} ${y - lift})">
      ${slab(w, h, 16, 10, 'url(#top-' + icon + ')', dark, 'url(#face-' + icon + ')', '#ffffff')}
      <g transform="translate(14 12)" stroke="${ink}" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round" fill="none">${symbols[icon]}</g>
      <text x="48" y="31" font-size="21" font-weight="760" fill="${ink}">${name}</text>
      ${tiles}
    </g>`
}

export function mapArt() {
  const projections = domains
    .map(
      ({ x, y, w, h, lift }) =>
        `<g transform="translate(${x} ${y})">
      <rect x="-5" y="8" width="${w}" height="${h}" rx="12" fill="#114550" opacity=".20" filter="url(#blur)"/>
      <rect width="${w}" height="${h}" rx="10" stroke="#719a9f" fill="none"/>
      <path d="M0 0l${lift} ${-lift}M0 ${h}l${lift} ${-lift}M${w} ${h}l${lift} ${-lift}" stroke="#658c98" stroke-dasharray="4 4"/>
    </g>`,
    )
    .join('')
  return `<svg class="art" viewBox="0 0 740 510" aria-hidden="true" fill="none">
    <defs>
      <filter id="soft" x="-60%" y="-70%" width="220%" height="240%"><feGaussianBlur stdDeviation="3"/></filter>
      <filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="16"/></filter>
      <pattern id="grid" width="38" height="38" patternUnits="userSpaceOnUse"><path d="M0 38V0H38" stroke="#5b9992" stroke-width="1.1"/><circle r="2" fill="#558988"/></pattern>
      <radialGradient id="fade"><stop stop-color="white"/><stop offset=".58" stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient>
      <mask id="floor"><ellipse cx="371" cy="310" rx="475" ry="260" fill="url(#fade)"/></mask>
    </defs>
    <g mask="url(#floor)">
      <g transform="matrix(.89 -.5 .89 .5 51 310)">
        <rect x="-304" y="-304" width="1064" height="912" fill="url(#grid)" opacity=".34"/>
        <path d="M-170 0H620M-170 304H620M0 -140V460M410 -140V460" stroke="#6b9f9e" stroke-dasharray="7 7" opacity=".75"/>
      </g>
    </g>
    <g transform="matrix(.89 -.5 .89 .5 51 310)">
      ${projections}
      ${domains.map(tray).join('')}
    </g>
  </svg>`
}
