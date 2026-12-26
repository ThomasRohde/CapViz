import { aliveCss } from '../views/alive.js'

/** The style of the mounted view. All names begin with `cv-`, and a host can change the variables. */
export const css = `
.cv-host{position:relative;display:flex;flex-direction:column;min-width:0;font-family:var(--cv-font,inherit);color:var(--cv-ink)}
.cv-stage{position:relative;flex:1 1 auto;min-height:0;min-width:0;overflow:hidden;outline:none;transition:background-color .5s;-webkit-tap-highlight-color:transparent}
.cv-stage>svg{display:block;width:100%;height:auto;user-select:none;-webkit-user-select:none}
.cv-fixed .cv-stage>svg{height:100%}
.cv-stage>svg.cv-old{position:absolute;inset:0;pointer-events:none}
.cv-stage>svg.cv-new{position:relative}
.cv-stage [data-cap],.cv-stage [data-set],.cv-stage [data-item]{transition:opacity .22s}
.cv-stage [data-cap],.cv-stage [data-set]{cursor:pointer}
.cv-stage .cv-fade{opacity:var(--cv-fade);transition:none}
.cv-soft [data-mark]{transition:fill .28s,opacity .22s}
.cv-dim .cv-figure [data-cap]:not([data-group]):not(.cv-on),.cv-dim.cv-groups .cv-figure [data-cap]:not(.cv-on){opacity:var(--cv-rest,.16)}
.cv-zoomed{cursor:grab;touch-action:none}
.cv-zoomed.cv-drag,.cv-zoomed.cv-drag *{cursor:grabbing!important}
.cv-deep{touch-action:pan-y}
.cv-deep.cv-zoomed{touch-action:none}
.cv-rings{pointer-events:none}
.cv-stage:focus-visible{box-shadow:inset 0 0 0 3px var(--cv-focus,#1F5FA8)}
.cv-tip{position:absolute;z-index:3;left:0;top:0;max-width:300px;padding:10px 12px 11px;border-radius:8px;background:var(--cv-tip,#102B35);color:var(--cv-tip-ink,#fff);font:500 13px/1.35 var(--cv-font,inherit);pointer-events:none;opacity:0;transition:opacity .12s;box-shadow:0 1px 2px rgba(6,24,32,.2),0 8px 28px rgba(6,24,32,.22)}
.cv-tip.cv-show{opacity:1}
.cv-tip b{display:block;font-size:15px;font-weight:700;line-height:1.2}
.cv-tip small{display:block;margin-top:2px;font-size:12px;opacity:.72}
.cv-tip dl{display:grid;grid-template-columns:auto auto;gap:3px 16px;margin:8px 0 0}
.cv-tip dt{opacity:.78}
.cv-tip dd{margin:0;text-align:right;font-weight:700;font-variant-numeric:tabular-nums}
.cv-tip p{margin:8px 0 0;font-size:12px;opacity:.86}
.cv-path{container-type:inline-size;padding:7px 12px;min-width:0;font-size:14px;color:var(--cv-ink);background:var(--cv-ground)}
.cv-path>div{display:flex;align-items:center;gap:8px;height:32px}
.cv-path[hidden],.cv-path [hidden]{display:none!important}
.cv-path ol{display:flex;flex:1 1 0;min-width:0;align-items:center;margin:0;padding:0;list-style:none;overflow-x:auto;scrollbar-width:none;white-space:nowrap}
.cv-path li{display:flex;align-items:center}
.cv-path li+li::before{content:'/';margin:0 7px;opacity:.5}
.cv-path button{font:inherit;font-weight:600;color:inherit;background:none;border:1px solid transparent;border-radius:6px;padding:4px 7px;cursor:pointer}
.cv-path ol button{text-decoration:underline;text-decoration-color:var(--cv-line);text-underline-offset:3px}
.cv-path li:first-child button,.cv-path li:first-child strong{margin-left:-7px}
.cv-path strong{padding:4px 7px;font-weight:700}
.cv-path button:hover:not(:disabled){background:var(--cv-surface)}
.cv-path button:focus-visible{outline:3px solid var(--cv-focus);outline-offset:1px}
.cv-path .cv-step{flex:none;width:30px;height:30px;padding:0;border-color:var(--cv-line);font-size:17px;line-height:1}
.cv-path .cv-step:disabled{opacity:.4;cursor:default}
.cv-path .cv-enter{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:var(--cv-ink);color:var(--cv-ground)}
.cv-path .cv-enter:hover{background:var(--cv-accent)!important}
.cv-says{flex:none;font-variant-numeric:tabular-nums}
@container (max-width:640px){.cv-path>div{display:grid;grid-template-columns:minmax(0,1fr) 34px 34px;height:66px;gap:4px 6px}.cv-path ol{grid-column:1/-1}.cv-rest{display:none}.cv-path .cv-enter{justify-self:start;max-width:100%}.cv-path .cv-enter:not([hidden])+.cv-says{display:none}}
.cv-live{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.cv-controls{display:flex;flex-wrap:wrap;gap:10px 24px;padding:12px 14px;font-size:14px;background:var(--cv-ground)}
.cv-controls:empty,.cv-controls[hidden]{display:none}
.cv-controls label{display:flex;align-items:center;gap:10px;font-weight:600;min-width:0}
.cv-range{display:flex;align-items:center;gap:12px}
.cv-play{flex:none;width:32px;height:32px;padding:0;border:0;border-radius:50%;background:var(--cv-ink);cursor:pointer;display:grid;place-items:center}
.cv-play::before{content:'';width:0;height:0;margin-left:3px;border:solid transparent;border-width:6px 0 6px 10px;border-left-color:var(--cv-ground)}
.cv-play.cv-on::before{width:10px;height:10px;margin:0;border:0;background:var(--cv-ground)}
.cv-play:focus-visible{outline:3px solid var(--cv-focus);outline-offset:2px}
.cv-controls input[type=range]{width:min(320px,42vw);accent-color:var(--cv-accent)}
.cv-controls select{font:inherit;font-weight:500;color:inherit;appearance:none;-webkit-appearance:none;background:linear-gradient(45deg,transparent 50%,currentColor 0) right 14px center/5px 5px no-repeat,linear-gradient(-45deg,transparent 50%,currentColor 0) right 9px center/5px 5px no-repeat var(--cv-surface);border:1px solid var(--cv-line);border-radius:6px;padding:6px 26px 6px 9px;max-width:260px;text-overflow:ellipsis;cursor:pointer}
.cv-controls option,.cv-controls optgroup{background:var(--cv-surface);color:var(--cv-ink)}
.cv-controls output{font-weight:700;font-variant-numeric:tabular-nums;min-width:5.5em}
.cv-empty{display:grid;place-content:center;gap:8px;min-height:240px;height:100%;padding:32px;text-align:center;font-size:15px;line-height:1.45}
.cv-empty strong{font-size:21px;line-height:1.2}
.cv-empty p{margin:0 auto;max-width:46ch;opacity:.82}
@media (prefers-reduced-motion:reduce){.cv-host *{transition:none!important}}
${aliveCss}`
const id = 'capviz-style'
/** Add the style one time for each document or shadow root. */
export function addStyle(host: Element) {
  const root = host.getRootNode()
  const place = root instanceof ShadowRoot ? root : document.head
  if (place.querySelector('#' + id)) return
  const el = document.createElement('style')
  el.id = id
  el.textContent = css
  place.append(el)
}
