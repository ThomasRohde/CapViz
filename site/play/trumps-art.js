// The pictures of Capability trumps, and the choice of a picture for each card of any model.
//
//   const pictures = choose(deck.cards)      a map: card -> { art, tint }
//   ART[art]                                 a drawing on 400 by 300. var(--g) is the ground, var(--a) to var(--c) are the inks
//   COLOURS[art]                             three grounds and three inks
//
// Prettier does not format the drawings: one line for each picture is easier to compare.

/* prettier-ignore */
const D = '#17352b', W = '#fff', ring = (n, f) => Array.from({ length: n }, (_, i) => f(i * 360 / n, i)).join('');
const person = (x, y, s, skin, shade, hair, shirt, cut) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-84 190v-62a84 74 0 0 1 168 0v62z" fill="${shirt}"/><path d="M-20 30h40v34a20 20 0 0 1-40 0z" fill="${shade}"/><rect x="-42" y="-58" width="84" height="108" rx="42" fill="${skin}"/><path d="M0-58a42 42 0 0 1 42 42v24a42 42 0 0 1-42 42z" fill="${shade}"/>${cut === 1 ? `<path d="M-50 12v-34a50 50 0 0 1 100 0v34h-14v-30h-72v30z" fill="${hair}"/>` : cut === 2 ? `<path d="M-44-18a44 44 0 0 1 88 0z" fill="${hair}"/><circle cy="-74" r="20" fill="${hair}"/>` : `<path d="M-44-10a44 48 0 0 1 88-8q-30 4-46-18-14 22-42 26z" fill="${hair}"/>`}<circle cx="-17" cy="4" r="4.5" fill="${D}"/><circle cx="17" cy="4" r="4.5" fill="${D}"/><path d="M-12 27q12 11 24 0" fill="none" stroke="${D}" stroke-width="4" stroke-linecap="round"/></g>`
const wheel = (x, y, r, fill, n) =>
  `<g transform="translate(${x} ${y})">${ring(n * 2, (a) => `<rect x="-7" y="${-r - 9}" width="14" height="18" rx="3" transform="rotate(${a})" fill="${fill}"/>`)}<circle r="${r}" fill="${fill}"/><circle r="${r * 0.72}" fill="var(--g)"/>${ring(n, (a) => `<path d="M0 0V${-r * 0.8}" transform="rotate(${a})" stroke="${fill}" stroke-width="${r * 0.17}"/>`)}<circle r="${r * 0.3}" fill="${fill}"/><circle r="${r * 0.12}" fill="var(--g)"/></g>`
const coin = (x, y, r) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="var(--b)"/><circle cx="${x}" cy="${y}" r="${r * 0.66}" fill="none" stroke="${D}" stroke-width="3"/><path d="M${x} ${y - r * 0.3}v${r * 0.6}" stroke="${D}" stroke-width="4"/>`
const pane = (x, y, lit, inside) =>
  `<g transform="translate(${x} ${y})"><path d="M0 84V34a32 32 0 0 1 64 0v50z" fill="${lit}"/>${inside}<rect x="-6" y="84" width="76" height="8" fill="${W}"/></g>`
const plant = `<path d="M22 84l4-20h16l4 20z" fill="var(--a)"/><path d="M34 64q-24-6-20-30 20 4 20 30 0-30 18-36 6 26-18 36z" fill="${D}"/>`,
  lamp = `<path d="M32 0v22" stroke="${D}" stroke-width="3"/><path d="M14 44a18 18 0 0 1 36 0z" fill="var(--a)"/>`
const blind = `<path d="M0 34h64M0 46h64M0 58h64M0 22h64" stroke="${W}" stroke-width="5"/>`,
  worker = `<circle cx="32" cy="46" r="12" fill="var(--c)"/><path d="M10 84a22 24 0 0 1 44 0z" fill="var(--a)"/><path d="M20 44a12 12 0 0 1 24 0z" fill="${D}"/>`

const cloud = (x, y, s) =>
  `<g transform="translate(${x} ${y}) scale(${s})" fill="${W}"><circle cx="-34" cy="6" r="24"/><circle r="36"/><circle cx="38" cy="4" r="27"/><rect x="-58" y="4" width="123" height="28" rx="14"/></g>`
const tyre = (x, y) =>
  `<circle cx="${x}" cy="${y}" r="27" fill="${D}"/><circle cx="${x}" cy="${y}" r="12" fill="${W}"/>`
const grid = (columns, rows, step, f) =>
  Array.from({ length: columns * rows }, (_, k) =>
    f((k % columns) * step + 10, Math.floor(k / columns) * step + 14, k % columns, Math.floor(k / columns)),
  ).join('')
const hexagon = (x, y, r, fill, opacity) =>
  `<path d="M${[0, 60, 120, 180, 240, 300].map((a) => `${(x + r * Math.cos((a * Math.PI) / 180)).toFixed(1)} ${(y + r * Math.sin((a * Math.PI) / 180)).toFixed(1)}`).join('L')}z" fill="${fill}" opacity="${opacity}"/>`
const tower = (x, y, s) =>
  `<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="${D}" stroke-width="7" stroke-linejoin="round"><path d="M0-20L-34 190M0-20L34 190M-12 54l38 70M12 54l-38 70M-26 124l56 62M26 124l-56 62"/><path d="M-62 34L0 14l62 20zM-54 66L0 46l54 20z" fill="${D}"/><circle cx="-60" cy="44" r="5" fill="var(--a)" stroke="none"/><circle cx="60" cy="44" r="5" fill="var(--a)" stroke="none"/></g>`

/* prettier-ignore */
export const ART = {
  people: person(62, 116, .82, '#c98a5e', '#b3744a', D, 'var(--b)', 1) + person(338, 112, .82, '#f7cfae', '#eab98f', 'var(--a)', 'var(--c)', 3) + person(200, 124, 1.12, '#8a5a3c', '#744729', D, 'var(--a)', 2),
  house: `<circle cx="300" cy="76" r="44" fill="var(--b)"/><rect y="236" width="400" height="70" fill="${D}"/><g transform="rotate(-11 96 170)"><rect x="24" y="122" width="150" height="98" rx="12" fill="var(--c)"/><rect x="24" y="142" width="150" height="20" fill="${D}"/><rect x="38" y="180" width="34" height="24" rx="5" fill="var(--b)"/><path d="M92 192h62" stroke="${D}" stroke-width="6" stroke-linecap="round"/></g><path d="M142 236V136h132v100z" fill="${W}"/><path d="M208 136h66v100h-66z" fill="#dfe8ee"/><path d="M122 140l86-78 86 78z" fill="var(--a)"/><path d="M208 62l86 78h-86z" fill="${D}" opacity=".22"/><path d="M190 236v-44a18 18 0 0 1 36 0v44z" fill="${D}"/><rect x="154" y="154" width="26" height="26" fill="var(--b)"/><rect x="236" y="154" width="26" height="26" fill="var(--b)"/>${[0, 1, 2, 3, 4].map(i => `<rect x="${300 + (i % 2) * 6}" y="${218 - i * 19}" width="78" height="18" rx="6" fill="${i % 2 ? 'var(--c)' : 'var(--b)'}"/>`).join('')}`,
  bell: `${ring(16, a => `<path d="M0 0L-26-330H26z" transform="translate(200 214) rotate(${a})" fill="var(--b)"/>`)}<rect y="232" width="400" height="80" fill="${D}"/><circle cx="200" cy="214" r="124" fill="var(--g)"/><path d="M100 214a100 100 0 0 1 200 0z" fill="${W}"/><path d="M200 114a100 100 0 0 1 100 100H200z" fill="var(--c)"/><path d="M122 196a80 80 0 0 1 46-56" fill="none" stroke="var(--b)" stroke-width="10" stroke-linecap="round"/><rect x="191" y="92" width="18" height="24" fill="${D}"/><rect x="174" y="78" width="52" height="18" rx="9" fill="${D}"/><rect x="80" y="214" width="240" height="22" rx="11" fill="var(--a)"/>`,
  gears: `<path d="M123 65L299 63A59 59 0 0 1 324 176L162 247A95 95 0 1 1 123 65z" fill="none" stroke="var(--c)" stroke-width="16"/>${wheel(124, 160, 78, 'var(--a)', 6)}${wheel(300, 122, 42, W, 5)}${coin(150, 31, 25)}${coin(212, 31, 25)}${coin(274, 31, 25)}<g transform="translate(332 252)">${wheel(0, 0, 52, 'var(--c)', 5)}</g>`,
  umbrella: `${Array.from({ length: 77 }, (_, i) => { const x = (i % 11) * 42 - 6 + (Math.floor(i / 11) % 2) * 21, y = Math.floor(i / 11) * 46 - 14; return `<path d="M${x} ${y}l-9 24" stroke="${W}" stroke-width="6" stroke-linecap="round"/>`; }).join('')}<g transform="translate(200 40) rotate(-9) scale(.84) translate(-200 -22)"><path d="M44 172h312l-26 230H70z" fill="var(--g)"/><path d="M200 60v182a26 26 0 0 0 52 0" fill="none" stroke="${D}" stroke-width="13" stroke-linecap="round"/><path d="M44 172a156 140 0 0 1 312 0q-26-24-52 0-26-24-52 0-52-28-104 0-26-24-52 0-26-24-52 0z" fill="var(--a)"/><path d="M96 172q4-104 104-140-52 50-52 140-26-24-52 0zM304 172q-4-104-104-140 52 50 52 140 26-24 52 0z" fill="var(--b)"/><path d="M148 172q0-90 52-140 52 50 52 140-52-28-104 0z" fill="${W}"/><path d="M200 34V16" stroke="${D}" stroke-width="10" stroke-linecap="round"/></g>`,
  safe: `<rect x="26" y="88" width="60" height="30" rx="6" fill="${D}"/><rect x="26" y="182" width="60" height="30" rx="6" fill="${D}"/><circle cx="208" cy="150" r="138" fill="${D}"/><circle cx="208" cy="150" r="122" fill="var(--a)"/>${ring(16, a => `<circle cy="-104" r="7" transform="translate(208 150) rotate(${a})" fill="${W}"/>`)}<circle cx="208" cy="150" r="84" fill="${D}"/><circle cx="208" cy="150" r="76" fill="var(--c)"/><path d="M208 74a76 76 0 0 1 0 152z" fill="${W}" opacity=".35"/>${ring(5, a => `<g transform="translate(208 150) rotate(${a})"><path d="M0 0V-60" stroke="${D}" stroke-width="11"/><circle cy="-62" r="14" fill="var(--b)"/></g>`)}<circle cx="208" cy="150" r="25" fill="${D}"/><circle cx="208" cy="150" r="10" fill="var(--b)"/>`,
  cables: `${Array.from({ length: 40 }, (_, i) => { const x = 25 + (i % 8) * 50, y = 30 + Math.floor(i / 8) * 60; return `<circle cx="${x}" cy="${y}" r="15" fill="${W}" opacity=".2"/><circle cx="${x}" cy="${y}" r="7" fill="${D}"/>`; }).join('')}${[['75 30', '275 210', 'var(--a)', 'C75 190 275 60 275 210'], ['25 210', '225 90', 'var(--b)', 'C40 330 225 280 225 90'], ['325 30', '125 150', 'var(--c)', 'C325 160 125 20 125 150'], ['375 270', '325 150', W, 'C340 330 300 260 325 150']].map(([a, b, c, d]) => `<path d="M${a}${d}" fill="none" stroke="${D}" stroke-width="22" stroke-linecap="round" opacity=".35" transform="translate(0 7)"/><path d="M${a}${d}" fill="none" stroke="${c}" stroke-width="16" stroke-linecap="round"/>${[a, b].map(p => `<circle cx="${p.split(' ')[0]}" cy="${p.split(' ')[1]}" r="18" fill="${c}"/><circle cx="${p.split(' ')[0]}" cy="${p.split(' ')[1]}" r="7" fill="${D}"/>`).join('')}`).join('')}`,
  windows: [[blind, 0], [plant, 1], [lamp, 1], [worker, 1], [worker, 1], ['', 0], [plant, 1], [lamp, 0], [lamp, 1], [worker, 1], [blind, 0], [plant, 1]].map(([inside, lit], i) => pane(18 + (i % 4) * 100, 14 + Math.floor(i / 4) * 106 - 8, lit ? 'var(--b)' : D, inside)).join(''),
  plane: `${cloud(70, 84, .9)}${cloud(318, 232, 1.1)}${cloud(330, 60, .6)}<path d="M-20 330Q120 250 150 200" fill="none" stroke="${W}" stroke-width="7" stroke-dasharray="4 18" stroke-linecap="round"/><g transform="translate(206 146) rotate(48)"><path d="M-20-22L-148 52v26L-20 40zM20-22L148 52v26L20 40z" fill="var(--a)"/><path d="M-12 92l-52 34v18l52-14zM12 92l52 34v18l-52-14z" fill="var(--b)"/><path d="M-22-86a22 48 0 0 1 44 0v176l-22 44-22-44z" fill="${W}"/><path d="M0-134a22 48 0 0 1 22 48v176L0 134z" fill="${D}" opacity=".14"/><path d="M-13-96a13 20 0 0 1 26 0z" fill="${D}"/><rect x="-92" y="22" width="16" height="34" rx="8" fill="${D}"/><rect x="76" y="22" width="16" height="34" rx="8" fill="${D}"/></g>`,
  heart: `${grid(9, 7, 50, (x, y) => `<path d="M${x - 9} ${y}h18M${x} ${y - 9}v18" stroke="${W}" stroke-width="6" stroke-linecap="round" opacity=".45"/>`)}<path d="M200 274C46 184 56 52 136 42c36-4 58 20 64 40 6-20 28-44 64-40 80 10 90 142-64 232z" fill="var(--a)"/><path d="M200 82c6-20 28-44 64-40 80 10 90 142-64 232z" fill="${D}" opacity=".16"/><path d="M-10 160h120l22-46 34 96 34-122 26 72h50" fill="none" stroke="${W}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/><path d="M276 160h140" stroke="var(--b)" stroke-width="13" stroke-linecap="round"/><circle cx="276" cy="160" r="15" fill="var(--b)"/>`,
  flask: `<rect y="244" width="400" height="60" fill="${D}"/><circle cx="332" cy="62" r="13" fill="var(--b)"/><circle cx="296" cy="104" r="8" fill="${W}"/><circle cx="350" cy="116" r="9" fill="var(--a)"/><path d="M172 40v70L92 226a14 14 0 0 0 12 22h192a14 14 0 0 0 12-22L228 110V40z" fill="${W}"/><path d="M142 154L92 226a14 14 0 0 0 12 22h192a14 14 0 0 0 12-22l-50-72q-30 18-58 0t-58 0z" fill="var(--a)"/><rect x="160" y="26" width="80" height="20" rx="10" fill="${D}"/><circle cx="170" cy="206" r="15" fill="var(--b)"/><circle cx="222" cy="188" r="10" fill="${W}"/><circle cx="244" cy="222" r="12" fill="var(--c)"/><g transform="translate(22 96)"><path d="M0 0h42v122a21 21 0 0 1-42 0z" fill="${W}"/><path d="M0 62h42v60a21 21 0 0 1-42 0z" fill="var(--b)"/><rect x="-7" y="-8" width="56" height="14" rx="7" fill="${D}"/></g><g transform="translate(334 146)"><path d="M0 0h36v80a18 18 0 0 1-36 0z" fill="${W}"/><path d="M0 30h36v50a18 18 0 0 1-36 0z" fill="var(--c)"/><rect x="-6" y="-8" width="48" height="13" rx="6" fill="${D}"/></g>`,
  pills: grid(5, 4, 92, (x, y, i, j) => `<g transform="translate(${x + 6} ${y + 4}) rotate(${(i + j) % 2 ? 45 : -45})">${(i * 2 + j) % 5 === 2 ? `<circle r="29" fill="${W}"/><path d="M-18 0h36" stroke="var(--g)" stroke-width="6"/>` : `<path d="M-40-18h40v36h-40a18 18 0 0 1 0-36z" transform="translate(4 0)" fill="var(--${'ab'[(i + j) % 2]})"/><path d="M4-18h32a18 18 0 0 1 0 36H4z" fill="${W}"/><path d="M-36-8h22" stroke="${W}" stroke-width="5" stroke-linecap="round" opacity=".6"/>`}</g>`),
  lock: `${grid(9, 7, 50, (x, y, i, j) => (i + j) % 2 ? `<circle cx="${x}" cy="${y}" r="7" fill="${W}" opacity=".4"/>` : `<rect x="${x - 8}" y="${y - 8}" width="16" height="16" rx="3" fill="${D}" opacity=".28"/>`)}<path d="M136 146V98a64 64 0 0 1 128 0v48" fill="none" stroke="${D}" stroke-width="28"/><path d="M136 146V98a64 64 0 0 1 128 0v48" fill="none" stroke="${W}" stroke-width="12"/><rect x="98" y="130" width="204" height="150" rx="24" fill="var(--b)"/><path d="M200 130h78a24 24 0 0 1 24 24v102a24 24 0 0 1-24 24h-78z" fill="var(--a)"/><circle cx="200" cy="192" r="24" fill="${D}"/><path d="M190 200h20l8 46h-36z" fill="${D}"/>`,
  megaphone: `<g fill="none" stroke-linecap="round" stroke-width="13"><path d="M306 104a62 62 0 0 1 0 84" stroke="${W}"/><path d="M332 78a100 100 0 0 1 0 136" stroke="var(--b)"/><path d="M358 52a140 140 0 0 1 0 188" stroke="${W}"/></g><path d="M112 184l22 84a14 14 0 0 0 14 10h26a10 10 0 0 0 10-13l-22-80z" fill="${D}"/><path d="M92 98h62v96H92a48 48 0 0 1 0-96z" fill="var(--a)"/><path d="M154 98L268 36v220l-114-62z" fill="${W}"/><path d="M154 146h114v110l-114-62z" fill="${D}" opacity=".14"/><rect x="258" y="26" width="22" height="240" rx="11" fill="var(--b)"/><rect x="60" y="136" width="62" height="20" rx="10" fill="${D}"/>`,
  truck: `<circle cx="78" cy="70" r="38" fill="var(--b)"/>${cloud(300, 58, .8)}<rect y="238" width="400" height="70" fill="${D}"/><path d="M12 268h52M112 268h52M212 268h52M312 268h52" stroke="var(--b)" stroke-width="8" stroke-linecap="round"/><rect x="42" y="96" width="208" height="122" rx="10" fill="${W}"/><rect x="42" y="96" width="104" height="122" fill="var(--a)"/><path d="M64 132h62M64 156h40" stroke="${W}" stroke-width="10" stroke-linecap="round"/><path d="M176 96v122M206 96v122M236 96v122" stroke="${D}" stroke-width="4" opacity=".25"/><path d="M258 130h58q12 0 18 10l30 46v32H258z" fill="var(--c)"/><path d="M276 146h36q6 0 9 5l18 29h-63z" fill="${D}"/><rect x="30" y="212" width="344" height="14" rx="7" fill="${D}"/>${tyre(106, 230)}${tyre(166, 230)}${tyre(312, 230)}`,
  chart: `${[0, 1, 2, 3, 4].map(i => `<path d="M0 ${40 + i * 50}h400" stroke="${W}" stroke-width="3" opacity=".35"/>`).join('')}<rect x="34" y="176" width="52" height="94" fill="var(--c)"/><rect x="104" y="134" width="52" height="136" fill="var(--a)"/><rect x="174" y="158" width="52" height="112" fill="var(--b)"/><rect x="244" y="96" width="52" height="174" fill="${W}"/><rect x="314" y="58" width="52" height="212" fill="var(--a)"/><path d="M340 58h26v212h-26zM270 96h26v174h-26zM200 158h26v112h-26zM130 134h26v136h-26zM60 176h26v94H60z" fill="${D}" opacity=".16"/><rect y="264" width="400" height="40" fill="${D}"/><path d="M60 128l70-46 70 26 70-62 70-24" fill="none" stroke="${D}" stroke-width="10" stroke-linejoin="round" stroke-linecap="round"/>${[[60, 128], [130, 82], [200, 108], [270, 46], [340, 22]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="13" fill="var(--b)" stroke="${D}" stroke-width="6"/>`).join('')}`,
  scales: `<circle cx="200" cy="140" r="122" fill="${W}" opacity=".28"/><path d="M200 44v210" stroke="${D}" stroke-width="16"/><path d="M128 272a72 34 0 0 1 144 0z" fill="${D}"/><rect y="270" width="400" height="34" fill="var(--a)"/><g transform="rotate(-9 200 74)"><path d="M62 74h276" stroke="${D}" stroke-width="14" stroke-linecap="round"/></g><circle cx="200" cy="74" r="18" fill="var(--b)" stroke="${D}" stroke-width="7"/><path d="M64 96L22 184M64 96l42 88M336 53l-42 88M336 53l42 88" stroke="${D}" stroke-width="5"/><path d="M8 182h112a56 46 0 0 1-112 0z" fill="var(--a)"/><path d="M280 139h112a56 46 0 0 1-112 0z" fill="var(--c)"/><circle cx="46" cy="160" r="22" fill="var(--b)"/><circle cx="84" cy="164" r="18" fill="${W}"/><rect x="316" y="100" width="40" height="39" rx="5" fill="var(--b)"/>`,
  clock: `<g transform="translate(200 150)"><circle r="134" fill="${D}"/><circle r="114" fill="${W}"/><path d="M0-114a114 114 0 0 1 98.7 171L0 0z" fill="var(--b)"/>${ring(12, a => `<rect x="-5" y="-104" width="10" height="${a % 90 ? 16 : 26}" rx="5" transform="rotate(${a})" fill="${D}"/>`)}<path d="M0 0V-78" stroke="${D}" stroke-width="14" stroke-linecap="round"/><path d="M0 0l52 30" stroke="var(--a)" stroke-width="14" stroke-linecap="round"/><circle r="15" fill="${D}"/><circle r="6" fill="${W}"/></g><circle cx="34" cy="40" r="17" fill="var(--b)"/><circle cx="366" cy="40" r="17" fill="var(--b)"/><circle cx="34" cy="260" r="17" fill="var(--a)"/><circle cx="366" cy="260" r="17" fill="var(--a)"/>`,
  wrench: `${grid(5, 4, 96, (x, y, i, j) => hexagon(x + (j % 2) * 48 - 10, y, 26, W, .22))}<g transform="translate(200 150) rotate(42)"><path d="M-20-62V96a20 20 0 0 0 40 0V-62a50 50 0 0 0 26-74l-24 32h-44l-24-32a50 50 0 0 0 26 74z" fill="var(--a)"/><circle cy="94" r="9" fill="var(--g)"/></g><g transform="translate(200 150) rotate(-42)"><rect x="-9" y="-136" width="18" height="140" fill="${W}"/><path d="M-13-150h26l-4 26h-18z" fill="${W}"/><path d="M-24 8h48v96a24 24 0 0 1-48 0z" fill="var(--b)"/><path d="M-10 20v78M10 20v78" stroke="${D}" stroke-width="6" stroke-linecap="round"/><rect x="-18" y="-6" width="36" height="18" rx="5" fill="${D}"/></g>${hexagon(200, 44, 32, D, 1)}<circle cx="200" cy="44" r="14" fill="var(--b)"/>`,
  lighthouse: `<path d="M208 74L-20-10v128zM232 74l190-90v140z" fill="var(--b)"/><circle cx="60" cy="42" r="4" fill="${W}"/><circle cx="130" cy="26" r="3" fill="${W}"/><circle cx="318" cy="30" r="4" fill="${W}"/><circle cx="370" cy="160" r="4" fill="${W}"/><circle cx="40" cy="164" r="3" fill="${W}"/><path d="M186 104h68l20 156H166z" fill="${W}"/><path d="M181 142h78l5 38h-88zM172 216h96l6 44H166z" fill="var(--a)"/><path d="M220 104h34l20 156h-54z" fill="${D}" opacity=".16"/><rect x="172" y="94" width="96" height="14" rx="5" fill="${D}"/><rect x="194" y="54" width="52" height="42" fill="var(--b)"/><path d="M208 54v42M232 54v42" stroke="${D}" stroke-width="5"/><path d="M186 56a34 34 0 0 1 68 0z" fill="var(--a)"/><path d="M206 260v-24a14 14 0 0 1 28 0v24z" fill="${D}"/><path d="M-10 264q26-20 52 0t52 0 52 0 52 0 52 0 52 0 52 0 52 0v50H-10z" fill="var(--c)"/><path d="M-30 282q26-18 52 0t52 0 52 0 52 0 52 0 52 0 52 0 52 0 52 0v40H-30z" fill="${D}"/>`,
  cards: `${coin(66, 236, 34)}${coin(140, 254, 24)}<g transform="rotate(12 230 130)"><rect x="118" y="54" width="246" height="154" rx="18" fill="${W}"/><rect x="118" y="84" width="246" height="30" fill="${D}"/></g><g transform="rotate(-9 180 150)"><rect x="48" y="66" width="258" height="162" rx="18" fill="var(--a)"/><path d="M177 66h111a18 18 0 0 1 18 18v126a18 18 0 0 1-18 18H96z" fill="${D}" opacity=".14"/><rect x="74" y="104" width="50" height="38" rx="7" fill="var(--b)"/><path d="M74 123h50M99 104v38" stroke="${D}" stroke-width="3"/><path d="M74 172h34M122 172h34M170 172h34M218 172h34" stroke="${W}" stroke-width="10" stroke-linecap="round"/><path d="M74 200h74" stroke="${W}" stroke-width="7" stroke-linecap="round" opacity=".7"/><circle cx="250" cy="104" r="20" fill="var(--b)"/><circle cx="274" cy="104" r="20" fill="${W}" opacity=".8"/></g>${coin(348, 246, 30)}`,
  book: `<rect y="262" width="400" height="40" fill="${D}"/><rect x="86" y="222" width="236" height="40" rx="6" fill="var(--a)"/><rect x="112" y="230" width="210" height="24" fill="${W}"/><rect x="66" y="182" width="222" height="40" rx="6" fill="var(--b)"/><rect x="66" y="190" width="196" height="24" fill="${W}"/><rect x="100" y="142" width="214" height="40" rx="6" fill="var(--c)"/><rect x="126" y="150" width="188" height="24" fill="${W}"/><path d="M146 92v34q58 30 116 0V92z" fill="${D}"/><path d="M204 32l122 50-122 48L82 82z" fill="${D}"/><path d="M204 32l122 50-122 48z" fill="var(--a)"/><path d="M204 82l84 16v36" fill="none" stroke="var(--b)" stroke-width="6"/><path d="M278 130h20l5 28h-30z" fill="var(--b)"/>`,
  bulb: `${ring(12, a => `<path d="M0-136v-90" transform="translate(200 128) rotate(${a})" stroke="${W}" stroke-width="12" stroke-linecap="round" stroke-dasharray="26 22"/>`)}<path d="M200 20a98 98 0 0 0-56 178q14 12 14 28h84q0-16 14-28a98 98 0 0 0-56-178z" fill="var(--b)"/><path d="M200 20a98 98 0 0 1 56 178q-14 12-14 28h-42z" fill="${D}" opacity=".12"/><path d="M172 226v-62l-22-38q28 14 50-6 22 20 50 6l-22 38v62" fill="none" stroke="${D}" stroke-width="8" stroke-linejoin="round"/><rect x="156" y="224" width="88" height="18" rx="9" fill="var(--a)"/><rect x="160" y="244" width="80" height="18" rx="9" fill="${W}"/><path d="M168 264h64l-14 22h-36z" fill="${D}"/>`,
  pylon: `<circle cx="312" cy="72" r="40" fill="var(--b)"/><path d="M-20 238q120-50 220-6t220-14v90H-20z" fill="var(--c)"/><path d="M-20 262q120-30 220 0t220-8v60H-20z" fill="${D}"/><g fill="none" stroke="${W}" stroke-width="4"><path d="M-20 60q80 60 114 32M94 92q90 70 206 26M300 118q50 20 120-8M-20 100q80 40 114 24M94 124q90 60 206 18M300 142q50 14 120-8"/></g>${tower(94, 40, 1.12)}${tower(300, 86, .86)}`,
  phone: `<path d="M44 40h180a26 26 0 0 1 26 26v76a26 26 0 0 1-26 26H124l-46 44v-44H44a26 26 0 0 1-26-26V66a26 26 0 0 1 26-26z" fill="${W}"/><path d="M52 82h142M52 114h96" stroke="var(--g)" stroke-width="14" stroke-linecap="round"/><path d="M186 120h166a26 26 0 0 1 26 26v70a26 26 0 0 1-26 26h-22v42l-46-42h-98a26 26 0 0 1-26-26v-70a26 26 0 0 1 26-26z" fill="var(--a)"/><circle cx="222" cy="181" r="13" fill="${W}"/><circle cx="269" cy="181" r="13" fill="var(--b)"/><circle cx="316" cy="181" r="13" fill="${W}"/><circle cx="324" cy="62" r="30" fill="var(--b)"/><path d="M311 62l10 10 17-20" fill="none" stroke="${D}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`,
  tree: `<circle cx="82" cy="72" r="42" fill="var(--b)"/><path d="M-20 230q130-90 250-22t200-30v140H-20z" fill="var(--c)"/><path d="M-20 266q150-50 440-6v60H-20z" fill="${D}"/><path d="M228 268V120" stroke="${D}" stroke-width="16"/><path d="M228 200l44-40M228 176l-40-40" stroke="${D}" stroke-width="10"/><circle cx="228" cy="86" r="66" fill="var(--a)"/><circle cx="170" cy="126" r="42" fill="var(--a)"/><circle cx="286" cy="138" r="46" fill="var(--a)"/><path d="M228 20a66 66 0 0 1 58 98 46 46 0 0 1 0 66q-40-6-58-60z" fill="${D}" opacity=".15"/><circle cx="200" cy="82" r="9" fill="var(--b)"/><circle cx="246" cy="56" r="9" fill="var(--b)"/><circle cx="290" cy="130" r="9" fill="var(--b)"/><circle cx="160" cy="124" r="9" fill="var(--b)"/><g transform="translate(66 270)"><path d="M0 0v-50" stroke="${D}" stroke-width="6"/><path d="M0-30q-34 2-36-32 34 0 36 32zM0-36q34 0 34-34-34 0-34 34z" fill="${W}"/></g>`,
  target: `<g transform="translate(180 160)"><circle r="136" fill="${W}"/><circle r="108" fill="var(--a)"/><circle r="80" fill="${W}"/><circle r="52" fill="var(--a)"/><circle r="24" fill="var(--b)"/><path d="M0-136a136 136 0 0 1 0 272z" fill="${D}" opacity=".1"/></g><path d="M184 156L344 34" stroke="${D}" stroke-width="12" stroke-linecap="round"/><path d="M318 54l8-48 40 2-6 30 34-4 2 40-46-2z" fill="var(--c)"/><path d="M318 54l48-46M318 54l78 12" stroke="${D}" stroke-width="5"/>`,
  bags: `<circle cx="200" cy="170" r="150" fill="${W}" opacity=".25"/><rect y="262" width="400" height="40" fill="${D}"/><path d="M78 118V94a32 32 0 0 1 64 0v24" fill="none" stroke="${D}" stroke-width="9"/><path d="M50 112h120l12 150H38z" fill="var(--a)"/><path d="M110 112h60l12 150h-72z" fill="${D}" opacity=".14"/><path d="M200 86V64a40 40 0 0 1 80 0v22" fill="none" stroke="${D}" stroke-width="10"/><path d="M168 78h144l14 184H154z" fill="${W}"/><path d="M160 158h158l3 40H157z" fill="var(--b)"/><path d="M240 78h72l14 184h-86z" fill="${D}" opacity=".1"/><path d="M306 156v-14a20 20 0 0 1 40 0v14" fill="none" stroke="${D}" stroke-width="8"/><path d="M282 150h88l10 112H272z" fill="var(--c)"/><circle cx="326" cy="204" r="16" fill="var(--b)"/>`,
  factory: `${cloud(118, 34, .7)}${cloud(196, 50, .5)}<path d="M70 78h40l8 184H62zM140 96h36l8 166h-52z" fill="var(--a)"/><path d="M69 100h42l1 22H68zM139 118h38l1 20h-40z" fill="${W}"/><path d="M24 262V176h152v86z" fill="var(--c)"/><path d="M176 262v-96l66-40v40l66-40v40l66-40v136z" fill="${W}"/><path d="M308 262V126l66-40v176z" fill="${D}" opacity=".12"/>${[44, 84, 124, 200, 250, 300, 344].map((x, i) => `<rect x="${x}" y="200" width="22" height="26" fill="${i % 3 === 1 ? 'var(--b)' : D}"/>`).join('')}<rect y="258" width="400" height="46" fill="${D}"/><circle cx="60" cy="280" r="8" fill="var(--b)"/><circle cx="120" cy="280" r="8" fill="var(--b)"/><circle cx="180" cy="280" r="8" fill="var(--b)"/><circle cx="240" cy="280" r="8" fill="var(--b)"/><circle cx="300" cy="280" r="8" fill="var(--b)"/><circle cx="360" cy="280" r="8" fill="var(--b)"/>`,
  bridge: `<circle cx="200" cy="104" r="62" fill="var(--b)"/><path d="M-10 150Q60 150 100 56 200 250 300 56q40 94 110 94" fill="none" stroke="${W}" stroke-width="8"/>${[20, 50, 130, 165, 200, 235, 270, 350, 380].map(x => `<path d="M${x} ${x < 100 ? 132 - (x - 20) * .7 : x > 300 ? 111 + (x - 350) * .7 : 176 - Math.abs(200 - x) * .95}V200" stroke="${W}" stroke-width="4"/>`).join('')}<rect x="88" y="44" width="24" height="210" fill="var(--a)"/><rect x="288" y="44" width="24" height="210" fill="var(--a)"/><rect y="194" width="400" height="20" fill="${D}"/><path d="M-10 250q26-18 52 0t52 0 52 0 52 0 52 0 52 0 52 0 52 0v60H-10z" fill="var(--c)"/><path d="M-30 274q26-16 52 0t52 0 52 0 52 0 52 0 52 0 52 0 52 0 52 0v40H-30z" fill="${D}"/>`,
  paper: `<g transform="rotate(8 200 150)"><rect x="112" y="24" width="200" height="262" rx="8" fill="var(--c)"/></g><g transform="rotate(-6 200 150)"><path d="M92 18h152l54 54v218H92z" fill="${W}"/><path d="M244 18l54 54h-54z" fill="${D}" opacity=".25"/><path d="M122 66h84M122 100h144M122 130h144M122 160h100" stroke="${D}" stroke-width="10" stroke-linecap="round"/><path d="M122 236q16-34 26-8t22-10 24 6" fill="none" stroke="var(--a)" stroke-width="7" stroke-linecap="round"/></g><g transform="translate(286 222)">${ring(12, a => `<circle cy="-42" r="13" transform="rotate(${a})" fill="var(--a)"/>`)}<circle r="44" fill="var(--a)"/><circle r="28" fill="none" stroke="${W}" stroke-width="5"/><path d="M-13 0l9 10 17-20" fill="none" stroke="${W}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></g>`,
  screen: `<rect y="252" width="400" height="50" fill="${D}"/><path d="M172 222h56l10 34h-76z" fill="${W}"/><rect x="50" y="34" width="300" height="194" rx="16" fill="${D}"/><rect x="64" y="48" width="272" height="166" rx="6" fill="${W}"/><rect x="64" y="48" width="272" height="28" fill="var(--c)"/><circle cx="82" cy="62" r="6" fill="var(--a)"/><circle cx="102" cy="62" r="6" fill="var(--b)"/><circle cx="122" cy="62" r="6" fill="${W}"/><g stroke-width="11" stroke-linecap="round"><path d="M88 102h54" stroke="var(--a)"/><path d="M164 102h92" stroke="${D}"/><path d="M110 128h76" stroke="var(--b)"/><path d="M208 128h42" stroke="${D}"/><path d="M110 154h40" stroke="${D}"/><path d="M172 154h104" stroke="var(--a)"/><path d="M88 180h70" stroke="var(--c)"/></g><rect x="112" y="250" width="176" height="18" rx="9" fill="var(--b)"/>`,
  compass: `<circle cx="200" cy="150" r="138" fill="${D}"/><circle cx="200" cy="150" r="120" fill="${W}"/>${ring(24, a => `<path d="M0-114v${a % 90 ? 10 : 22}" transform="translate(200 150) rotate(${a})" stroke="${D}" stroke-width="${a % 90 ? 4 : 9}"/>`)}<circle cx="200" cy="150" r="82" fill="var(--c)"/><g transform="translate(200 150) rotate(34)"><path d="M0-104l25 104h-50z" fill="var(--a)"/><path d="M0-104l25 104H0z" fill="${D}" opacity=".2"/><path d="M0 104L25 0h-50z" fill="var(--b)"/><path d="M0 104L25 0H0z" fill="${D}" opacity=".2"/><circle r="13" fill="${D}"/></g>`,
  glass: `${grid(8, 6, 54, (x, y, i, j) => `<rect x="${x - 6}" y="${y - 4}" width="34" height="34" rx="6" fill="${(i * 3 + j * 5) % 7 === 0 ? 'var(--b)' : W}" opacity="${(i * 3 + j * 5) % 7 === 0 ? 1 : .32}"/>`)}<path d="M246 196l84 84" stroke="${D}" stroke-width="42" stroke-linecap="round"/><path d="M262 212l66 66" stroke="var(--a)" stroke-width="24" stroke-linecap="round"/><circle cx="176" cy="126" r="104" fill="${D}"/><circle cx="176" cy="126" r="84" fill="${W}"/><rect x="118" y="126" width="26" height="46" fill="var(--c)"/><rect x="156" y="98" width="26" height="74" fill="var(--b)"/><rect x="194" y="76" width="26" height="96" fill="var(--a)"/><path d="M116 98a66 66 0 0 1 34-36" fill="none" stroke="var(--g)" stroke-width="10" stroke-linecap="round"/>`,
  water: `${grid(6, 3, 76, (x, y, i, j) => `<path d="M${x + (j % 2) * 36} ${y - 30}q22 32 22 44a22 22 0 0 1-44 0q0-12 22-44z" fill="${(i + j) % 3 ? W : 'var(--b)'}" opacity="${(i + j) % 3 ? .7 : 1}"/>`)}<path d="M-10 196q26-26 52 0t52 0 52 0 52 0 52 0 52 0 52 0 52 0v120H-10z" fill="var(--c)"/><path d="M-36 228q26-26 52 0t52 0 52 0 52 0 52 0 52 0 52 0 52 0 52 0v90H-36z" fill="var(--a)"/><path d="M-10 262q26-26 52 0t52 0 52 0 52 0 52 0 52 0 52 0 52 0v60H-10z" fill="${D}"/>`,
  bed: `<rect y="244" width="400" height="60" fill="${D}"/><circle cx="318" cy="72" r="44" fill="var(--c)"/><path d="M318 48v48M294 72h48" stroke="${W}" stroke-width="16" stroke-linecap="round"/><path d="M40 86v160M360 176v70" stroke="${D}" stroke-width="16" stroke-linecap="round"/><rect x="40" y="186" width="320" height="28" rx="8" fill="${W}"/><path d="M150 186v-18a26 26 0 0 1 26-26h120a64 44 0 0 1 64 44z" fill="var(--c)"/><path d="M230 142h66a64 44 0 0 1 64 44H230z" fill="${D}" opacity=".14"/><rect x="54" y="152" width="90" height="34" rx="17" fill="var(--b)"/><circle cx="112" cy="138" r="28" fill="#c98a5e"/><path d="M84 138a28 28 0 0 1 50-17q-16 12-50 17z" fill="${D}"/><path d="M196 36v106" stroke="${D}" stroke-width="7"/><path d="M176 42h40v44a20 20 0 0 1-40 0z" fill="var(--b)"/>`,
  ship: `<circle cx="318" cy="66" r="36" fill="var(--b)"/>${cloud(92, 52, .8)}<path d="M28 176h344l-38 82H66z" fill="var(--a)"/><path d="M28 176h344l-9 20H37z" fill="${W}"/><rect x="58" y="136" width="56" height="40" fill="var(--c)"/><rect x="118" y="136" width="56" height="40" fill="var(--b)"/><rect x="178" y="136" width="56" height="40" fill="${W}"/><rect x="88" y="94" width="56" height="40" fill="${W}"/><rect x="148" y="94" width="56" height="40" fill="var(--c)"/><path d="M72 142v28M86 142v28M100 142v28M132 142v28M146 142v28M160 142v28M192 142v28M206 142v28M220 142v28M102 100v28M116 100v28M130 100v28M162 100v28M176 100v28M190 100v28" stroke="${D}" stroke-width="4" opacity=".22"/><rect x="258" y="96" width="78" height="80" fill="${W}"/><rect x="250" y="84" width="94" height="14" rx="4" fill="${D}"/><path d="M268 110h14v16h-14zM290 110h14v16h-14zM312 110h14v16h-14z" fill="${D}"/><rect x="282" y="46" width="30" height="38" fill="var(--a)"/><rect x="282" y="54" width="30" height="10" fill="${W}"/><path d="M-10 244q26-22 52 0t52 0 52 0 52 0 52 0 52 0 52 0 52 0v70H-10z" fill="var(--c)"/><path d="M-36 268q26-20 52 0t52 0 52 0 52 0 52 0 52 0 52 0 52 0 52 0v50H-36z" fill="${D}"/>`,

}

/** For each picture: three grounds, one for each group that uses the picture, and then the inks a, b and c. */
export const COLOURS = {
  people: [['#f5b82e', '#7fb8e0', '#f0876a'], '#d9402b', '#1f6f54', '#2f5fc4'],
  house: [['#2f62cf', '#1f7a5c', '#e2583a'], '#f08a78', '#f7c33c', '#b5dcf2'],
  bell: [['#e0452f', '#2c67c9', '#1c7257'], '#f7c33c', '#f3a08f', '#dfe8ee'],
  gears: [['#1b6b50', '#34589f', '#a93a4e'], '#f28b74', '#f7c33c', '#a9d8c1'],
  umbrella: [['#8cc3e6', '#f2a65a', '#86c8a6'], '#d9402b', '#f7c33c', '#fff'],
  safe: [['#86c8a6', '#f7c33c', '#9cc6ec'], '#d9402b', '#f7c33c', '#8fb7ea'],
  cables: [['#2a4a9c', '#17705a', '#b63a48'], '#f0705a', '#f7c33c', '#9ed4ea'],
  windows: [['#ef7d57', '#4b86d0', '#3b9272'], '#d9402b', '#ffd873', '#c98a5e'],
  plane: [['#5fa8dc', '#f2a65a', '#3b9272'], '#d9402b', '#f7c33c', '#b5dcf2'],
  heart: [['#8cc3e6', '#f7c33c', '#86c8a6'], '#d9402b', '#1f6f54', '#2f5fc4'],
  flask: [['#f7c33c', '#8cc3e6', '#f3a08f'], '#d9402b', '#2f7fd0', '#1f8a68'],
  pills: [['#2f62cf', '#1f7a5c', '#f2a65a'], '#d9402b', '#f7c33c', '#b5dcf2'],
  lock: [['#3b9272', '#5b8fd6', '#ef7d57'], '#f2a93b', '#ffd45e', '#b5dcf2'],
  megaphone: [['#2f62cf', '#1f7a5c', '#8a4a9e'], '#e2583a', '#f7c33c', '#b5dcf2'],
  truck: [['#8cc3e6', '#f3a08f', '#86c8a6'], '#d9402b', '#f7c33c', '#2f62cf'],
  chart: [['#f3a08f', '#8cc3e6', '#f7c33c'], '#d9402b', '#f9d65c', '#2f62cf'],
  scales: [['#f2a65a', '#86c8a6', '#8cc3e6'], '#d9402b', '#f9d65c', '#2f62cf'],
  clock: [['#e2583a', '#2f62cf', '#1f7a5c'], '#d9402b', '#f7c33c', '#b5dcf2'],
  wrench: [['#34589f', '#1b6b50', '#d9573d'], '#f7c33c', '#f28b74', '#a9d8c1'],
  lighthouse: [['#34589f', '#1f6f63', '#7a4a8e'], '#e2583a', '#f7c33c', '#8cc3e6'],
  cards: [['#1f7a5c', '#8cc3e6', '#f3a08f'], '#2f62cf', '#f7c33c', '#b5dcf2'],
  book: [['#8cc3e6', '#f2a65a', '#86c8a6'], '#d9402b', '#f7c33c', '#2f62cf'],
  bulb: [['#2f62cf', '#1f7a5c', '#e2583a'], '#f28b74', '#f7c33c', '#b5dcf2'],
  pylon: [['#5b8fd6', '#ef7d57', '#3b9272'], '#d9402b', '#f7c33c', '#86c8a6'],
  phone: [['#f7c33c', '#86c8a6', '#8cc3e6'], '#d9402b', '#ffd873', '#2f62cf'],
  tree: [['#8cc3e6', '#f3a08f', '#ffd873'], '#1f7a5c', '#f2703f', '#86c8a6'],
  target: [['#1f7a5c', '#f7c33c', '#2f62cf'], '#d9402b', '#f9d65c', '#8cc3e6'],
  bags: [['#f3a08f', '#5fa8dc', '#86c8a6'], '#d9402b', '#f7c33c', '#2f62cf'],
  factory: [['#8cc3e6', '#f2a65a', '#f3a08f'], '#d9402b', '#f7c33c', '#2f62cf'],
  bridge: [['#ef7d57', '#5b8fd6', '#3b9272'], '#b8321f', '#ffd873', '#8cc3e6'],
  paper: [['#2f62cf', '#1f7a5c', '#f2a65a'], '#d9402b', '#f7c33c', '#f3a08f'],
  screen: [['#f3a08f', '#5b8fd6', '#86c8a6'], '#d9402b', '#f7c33c', '#8cc3e6'],
  compass: [['#d9573d', '#2f62cf', '#1f7a5c'], '#d9402b', '#f7c33c', '#b5dcf2'],
  glass: [['#5b8fd6', '#3b9272', '#ef7d57'], '#d9402b', '#f7c33c', '#2f62cf'],
  water: [['#2f62cf', '#1f7a5c', '#ef7d57'], '#5fa8dc', '#f7c33c', '#b5dcf2'],
  bed: [['#86c8a6', '#8cc3e6', '#f3a08f'], '#d9402b', '#f7c33c', '#2f62cf'],
  ship: [['#f2a65a', '#8cc3e6', '#f3a08f'], '#d9402b', '#f7c33c', '#2f7fd0'],
}

/** Words that choose a picture. The picture with the best score wins. */
const WORDS = {
  plane: 'flights flight airline aircraft travel boarding crew airport',
  ship: 'port vessel vessels ship ships shipping harbour berth berths cargo marine mooring pilotage towage container containers dredging crane',
  bed: 'inpatient ward maternity surgery emergency nursing hospital elder',
  heart: 'care patient clinical health wellbeing social welfare support loyalty relationship',
  pills: 'medicine medicines prescribing dispensing pharmacy drug drugs',
  flask:
    'laboratory lab diagnostics research science imaging test tests testing quality sample infection chemistry',
  umbrella: 'risk insurance claim claims reinsurance underwriting solvency protection actuarial',
  lock: 'security crime fraud privacy identity authentication authorisation sanctions laundering safeguarding cyber protection safety vulnerability vulnerabilities verification',
  scales:
    'compliance legal law regulation regulatory audit conduct policy duties ethics governance tax reconciliation',
  safe: 'balance balancing pooling account accounts treasury finance accounting capital liquidity cash funds custody savings investment investments',
  cards:
    'debit instant transfer transfers clearing payment payments card cards billing charging checkout merchant wallet tariffs revenue collections fare fares fee fees',
  chart:
    'reporting analytics insight data performance forecast forecasting statistics planning demand outlook',
  target: 'pricing sales selling steering strategy goals selection promotions acquisition advice',
  compass:
    'strategy direction portfolio development programme architecture planning transformation route routes journey',
  house:
    'product products lending loan loans mortgage housing collateral property proposition propositions credit',
  bell: 'service servicing hospitality reception customer desk contact order orders joining onboarding requests',
  phone:
    'contact communication conversation call help support engagement citizen customer complaints media sponsorship dispute disputes',
  megaphone: 'marketing brand campaign communication market promotion advertising publication',
  people:
    'people workforce staff human employee recruitment customer team talent market employer rosters segmentation talent know',
  windows:
    'facilities workplace building buildings office estate property campus administration site sites permits',
  cables: 'technology network platform infrastructure integration it systems connections metering',
  screen: 'software digital application applications online website app development design automation self',
  gears:
    'operations production process processing execution assembly settlement fulfilment equipment methods lifecycle',
  wrench:
    'maintenance repair engineering installation field service spare parts uptime plant exception fault',
  truck:
    'logistics delivery distribution transport supply procurement purchasing sourcing inbound stock warehouse returns stores streets',
  bags: 'shop retail range buying merchandise store offers consumer marketplace discovery wholesale baggage luggage',
  factory: 'factory manufacturing plant production construction shop floor industrial parts',
  clock:
    'schedule scheduling timetable booking resources registration flow time control event events disruption time queue',
  paper:
    'document documents contract contracts admission enrolment permits register records assessment application policy opening election elections vote terms conditions check permit licence consent intake',
  book: 'education learning teaching training library knowledge school schools programmes student academic study',
  bulb: 'innovation idea ideas energy flexibility product creative trend light lighting launch',
  pylon: 'grid power electricity energy outages voltage control fuel gas',
  tree: 'environment climate sustainability parks green nature waste recycling recreation sport leisure',
  water: 'water drains drainage sea weather heating',
  bridge: 'partner partners partnerships broker brokers alliances society reinsurance',
  glass: 'insight research analysis investigation review search inspection monitoring market validation',
  lighthouse:
    'supervision oversight incident resilience continuity crisis major operational governance leadership',
}
/** These pictures need a clear word: a hospital bed on a card about payments is a joke that nobody understands. */
const SPECIAL = new Set(
  'plane ship bed heart pills flask pylon tree water factory bags truck book'.split(' '),
)
const stem = (w) =>
  w
    .toLowerCase()
    .replace(/ies$/, 'y')
    .replace(/([^s])s$/, '$1')
const split = (s) =>
  s
    .split(/[^A-Za-zÀ-ž]+/)
    .filter((w) => w.length > 1)
    .map(stem)
const INDEX = Object.entries(WORDS).map(([art, words]) => [art, new Set(split(words))])
const hits = (words, list) => new Set(list.filter((w) => words.has(w))).size

/**
 * A picture for each card: Map(card -> { art, tint }).
 * The name of the capability says the most, then its group, then its domain.
 * A picture that the group or the deck has already is a little worse, so a deck shows many pictures.
 */
export function choose(cards) {
  const out = new Map(),
    used = new Map(),
    near = new Map(),
    tints = new Map()
  for (const c of cards) {
    const group = c.group ?? c.domain,
      own = split(c.full),
      around = group ? split(group.name) : [],
      top = c.domain && c.domain !== group ? split(c.domain.name) : []
    if (!near.has(group)) (near.set(group, new Map()), tints.set(group, tints.size % 3))
    const here = near.get(group)
    let best = null
    for (const [art, words] of INDEX) {
      const mine = hits(words, own) * 3,
        shared = hits(words, around) * 1.3
      if (SPECIAL.has(art) && !mine && !shared) continue
      const score = mine + shared + hits(words, top) * 0.7
      const worth = score * 0.82 ** (here.get(art) ?? 0) - (used.get(art) ?? 0) * 0.06
      if (!best || worth > best.worth) best = { art, worth }
    }
    out.set(c, { art: best.art, tint: tints.get(group) })
    here.set(best.art, (here.get(best.art) ?? 0) + 1)
    used.set(best.art, (used.get(best.art) ?? 0) + 1)
  }
  return out
}
