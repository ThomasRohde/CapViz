import type { Theme } from '../scene/theme.js'

/** The style of a page for other people. The page of one view, of some views and of a deck have the same look. */
export const pageStyle = (theme: Theme) => `
:root { color-scheme: ${theme.dark ? 'dark' : 'light'}; --ground: ${theme.ground}; --surface: ${theme.surface}; --ink: ${theme.ink}; --quiet: ${theme.quiet}; --line: ${theme.line}; --accent: ${theme.accent}; --alert: ${theme.alert}; --title: 'Barlow Semi Condensed', Arial, sans-serif; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
body { margin: 0; padding: 28px clamp(16px, 4vw, 56px) 40px; background: var(--ground); color: var(--ink); font: 16px/1.5 'DM Sans', Arial, sans-serif; }
/* The picture and its legend stay on one screen. */
main, header, footer { max-width: clamp(960px, calc((100vh - 270px) * 1.75), 1500px); margin: auto; }
p { margin: 0 0 10px; }
h1 { margin: 2px 0 14px; font: 700 clamp(28px, 3.6vw, 44px)/1.08 var(--title); text-wrap: balance; }
h2 { margin: 0 0 6px; font: 600 19px/1.3 var(--title); }
ul, ol { margin: 0; padding: 0; list-style: none; }
button { font: inherit; color: inherit; text-align: left; cursor: pointer; }
button:is(:hover, [aria-pressed='true']):not(:disabled) { box-shadow: inset 0 0 0 2px var(--accent); }
button:disabled { opacity: .35; cursor: default; }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
[tabindex='-1']:focus { outline: none; }
.over, .hint, .more { color: var(--quiet); }
.over { margin: 0; }
.date { margin: 0 0 12px; color: var(--quiet); font-size: 15px; }
header > .date { margin: 8px 0 0; }
.date.old { width: fit-content; padding: 2px 10px; border: 1px solid currentColor; border-radius: 6px; color: var(--ink); font-weight: 600; }
header > p { margin: 0; color: var(--quiet); }
header .sub { max-width: 80ch; font-size: 19px; }
header .own-text { max-width: 80ch; margin: 0 0 10px; color: var(--ink); }
.own-text { max-width: 80ch; }
header .question { margin: 0 0 14px; font-size: 19px; }
h1.own { margin-bottom: 2px; }
#views { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 16px; }
#views button, #bar button, #zoom button, #changed button, .acts button { min-height: 40px; padding: 6px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
#views button[aria-pressed='true'] { background: var(--ink); border-color: var(--ink); color: var(--ground); }

/* All headlines on one page. */
#all { margin-top: 22px; }
#all .answer { max-width: 60ch; margin: 0 0 20px; padding-left: 14px; border-left: 4px solid var(--accent); font: 600 clamp(22px, 2.3vw, 29px)/1.25 var(--title); text-wrap: pretty; }
#answers { counter-reset: answer; border-bottom: 1px solid var(--line); }
#answers a { counter-increment: answer; display: grid; grid-template-columns: 40px minmax(0, 1fr) 148px; align-items: center; gap: 0 20px; min-height: 103px; padding: 7px 0; border-top: 1px solid var(--line); color: inherit; text-decoration: none; }
#answers a::before { content: counter(answer); font: 600 30px/1 var(--title); color: var(--accent); }
#answers .say { font: 600 clamp(20px, 2vw, 25px)/1.22 var(--title); text-wrap: pretty; }
#answers a:hover .say { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 4px; text-decoration-color: var(--accent); }
#answers .small { display: block; aspect-ratio: 5 / 3; border-radius: 6px; overflow: hidden; background: color-mix(in srgb, var(--line) 35%, transparent); }
#answers img { display: block; width: 100%; height: 100%; object-fit: cover; }
.hint { margin: 14px 0 0; font-size: 15px; }
body:not(.live) .script { display: none; }
@media (hover: none) { .keys { display: none; } }

/* One answer. */
#bar { display: flex; align-items: center; gap: 8px; margin: -8px 0 16px; }
#bar p { margin: 0 6px; color: var(--quiet); }
#of { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#bar #where { white-space: nowrap; font-variant-numeric: tabular-nums; }
#bar #before, #bar #next { width: 48px; padding: 0; text-align: center; font-size: 20px; }
.deck #headline { margin: 0 0 12px; font: 700 clamp(25px, 2.9vw, 38px)/1.12 var(--title); text-wrap: balance; }
.marked { padding-left: 12px; border-left: 4px solid var(--accent); }
#tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin: 0 0 10px; }
#find-box { position: relative; display: flex; align-items: center; gap: 10px; }
#find-box label { color: var(--quiet); font-size: 15px; }
#find { width: 230px; height: 40px; padding: 6px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); color: inherit; font: inherit; }
#hits { position: absolute; z-index: 9; top: 44px; right: 0; width: max(100%, 330px); max-width: 92vw; max-height: 60vh; overflow: auto; padding: 5px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); box-shadow: 0 10px 34px rgba(6, 24, 32, .2); }
#hits li { padding: 7px 10px; border-radius: 7px; cursor: pointer; }
#hits li[aria-selected='true'], #hits li[role]:hover { background: var(--ink); color: var(--ground); }
#hits .none { cursor: default; }
#hits small { display: block; font-size: 13px; opacity: .75; }
#changed { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; font-size: 15px; }
#changed button { min-height: 32px; padding: 3px 12px; border-color: var(--accent); }
#zoom { display: flex; align-items: center; gap: 6px; margin-left: auto; }
#zoom span { margin-right: 4px; color: var(--quiet); font-size: 15px; }
#zoom button:not(:last-child) { width: 40px; padding: 0; text-align: center; font-size: 20px; }
#map { width: 100%; max-width: max(640px, calc((100vh - 270px) * var(--aspect, 1.75))); margin: auto; border-radius: 12px; overflow: hidden; }
#map button { text-align: center; }
#card { margin-top: 12px; padding: 14px 18px 6px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); }
.card-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 20px; margin-bottom: 8px; }
.card-head .over { font-size: 14px; }
.card-head h2 { margin: 0; font-size: 23px; }
.acts { display: flex; gap: 8px; }
.acts button { min-height: 36px; padding: 4px 12px; }
#card dl { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 8px 28px; margin: 0 0 12px; }
#card dt { color: var(--quiet); font-size: 14px; }
#card dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
.also button { padding: 0; margin-right: 14px; border: 0; background: none; text-decoration: underline; text-underline-offset: 3px; }
.notes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 22px 48px; margin-top: 22px; align-items: start; }
.notes section + section { margin-top: 24px; }
#findings button { width: calc(100% + 10px); padding: 7px 10px; margin-left: -10px; border: 0; border-radius: 8px; background: none; }
#findings li:not(:has(button)) { padding: 7px 0; }
.doubt { padding-left: 12px; border-left: 4px solid var(--alert); }
.rows { overflow-x: auto; }
.rows > button { margin: 4px 2px; padding: 5px 12px; border: 1px solid var(--line); border-radius: 9px; background: var(--surface); }
table { width: 100%; margin: 2px 0 8px; border-collapse: collapse; font-size: 15px; line-height: 1.35; }
th, td { padding: 6px 14px 6px 0; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; font-weight: 400; }
thead th { color: var(--quiet); font-size: 14px; vertical-align: bottom; }
tbody th button { padding: 0; border: 0; background: none; text-decoration: underline; text-decoration-color: var(--line); text-underline-offset: 3px; }
tbody th button:hover { box-shadow: none; text-decoration-color: currentColor; }
.number { text-align: right; font-variant-numeric: tabular-nums; }
td.number { white-space: nowrap; }
.more { font-size: 15px; }
#after { margin-top: 26px; }
.then { display: block; width: 100%; padding: 14px 18px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); font: 600 20px/1.25 var(--title); }
.then::before { content: 'Next'; display: block; font: 14px/1.4 'DM Sans', Arial, sans-serif; color: var(--quiet); }
.then:only-child:last-child::after { content: ' →'; }
footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid var(--line); color: var(--quiet); font-size: 14px; }
footer p { margin: 0 0 4px; }

@media (max-width: 800px) {
  .notes { grid-template-columns: minmax(0, 1fr); }
  .notes > div { display: contents; }
  .notes .last { order: 1; }
  .notes section + section { margin-top: 0; }
  #answers a { grid-template-columns: 30px minmax(0, 1fr) 92px; gap: 0 12px; min-height: 92px; }
  #answers a::before { font-size: 24px; }
}
@media (max-width: 640px) {
  body { padding: 18px 4vw 32px; }
  #bar { position: sticky; z-index: 8; top: 0; margin: -10px -4vw 12px; padding: 8px 4vw; background: var(--ground); border-bottom: 1px solid var(--line); }
  #find-box { flex: 1 1 100%; }
  #find-box label { position: absolute; clip-path: inset(50%); }
  #find { width: 100%; }
  #find::placeholder { color: var(--quiet); }
  #hits { left: 0; right: 0; width: auto; }
  #zoom { margin-left: 0; }
  #of { visibility: hidden; }
  /* The names stay when a person moves a wide table to the side. A shadow shows that there is more: the first layer
     moves with the table and covers the shadow at its end. */
  .rows { background: linear-gradient(to left, var(--ground) 40%, transparent) right / 40px 100% no-repeat local, linear-gradient(to left, color-mix(in srgb, var(--ink) 22%, transparent), transparent) right / 14px 100% no-repeat scroll; }
  .rows th, .rows td { padding-right: 10px; }
  .rows tr > :first-child { position: sticky; left: 0; max-width: 38vw; background: var(--ground); }
}

/* On paper, each answer has a page of its own. The page measures its sheets on the screen before it prints them. */
#paper { display: none; --ink: #000; --quiet: #404040; --line: #c4c4c4; --accent: ${theme.dark ? '#087961' : theme.accent}; font-size: 10.5pt; line-height: 1.35; }
#paper.measure { display: block; position: absolute; visibility: hidden; width: 257mm; }
.sheet { position: relative; break-after: page; break-inside: avoid; min-height: 184mm; padding-bottom: 7mm; }
.sheet:last-child { break-after: auto; }
.sheet h1 { font-size: 30pt; margin: 2mm 0 4mm; }
.sheet h2 { font: 700 21pt/1.12 var(--title); margin: 0 0 4mm; }
.sheet h3 { font: 600 12pt/1.2 var(--title); margin: 4mm 0 1mm; }
.sheet.cover .sub { font-size: 14pt; color: var(--quiet); }
.sheet.cover .answer { margin-top: 6mm; font: 600 17pt/1.25 var(--title); }
.sheet.cover ol { counter-reset: line; margin-top: 8mm; }
.sheet.cover li { counter-increment: line; display: grid; grid-template-columns: 11mm 1fr; padding: 3.2mm 0; border-top: 1px solid var(--line); font: 600 15pt/1.2 var(--title); break-inside: avoid; }
.sheet.cover li::before { content: counter(line); color: var(--accent); }
/* The width of the picture is the same on A4 and on Letter, and so its height is too. */
.parts { display: grid; grid-template-columns: 172mm minmax(0, 1fr); gap: 7mm; align-items: start; }
.image svg { display: block; width: 100%; height: auto; }
.side p { margin: 0 0 2mm; }
.side h3 { margin-top: 5mm; }
.sheet .how, .sheet .more { margin: 0 0 1mm; font-size: 9pt; color: var(--quiet); }
.sheet table { font-size: 9pt; margin: 0 0 1mm; }
.sheet th, .sheet td { padding: .7mm 5mm .7mm 0; }
.sheet thead th { font-size: 8.5pt; }
.foot { position: absolute; bottom: 0; left: 0; right: 0; display: flex; justify-content: space-between; margin: 0; font-size: 8.5pt; color: var(--quiet); }
@page { size: landscape; margin: 11mm; }
@media print {
  :root { color-scheme: light; }
  body { padding: 0; background: #fff; color: #000; }
  body.live > :not(#paper) { display: none !important; }
  #paper { display: block; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}`
