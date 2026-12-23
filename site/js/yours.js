// The playground: an outline on the left, a live drawing on the right.
import { near } from './near.js'
import { parse } from './outline.js'

const $ = (s) => document.querySelector(s)
const starts = {
  'A coffee shop': `Coffee
  Buy beans: 9
  Roast: 6
  Make espresso: 12
  Test new recipes: 2
Customers
  Take orders: 5
  Serve tables: 7
  Loyalty card: 1
  Handle complaints: 1
Kitchen
  Bake: 8
  Prepare lunch: 6
  Food safety: 2
Business
  Rent and energy: 14
  Hire and train: 4
  Payroll: 1
  Bookkeeping: 2
  Local marketing: 3`,
  'A football club': `First team
  Coaching: 11
  Match analysis: 3
  Medical care: 5
  Player transfers: 24
Academy
  Scouting: 4
  Youth coaching: 6
  Schooling: 2
Match day
  Ticket sales: 3
  Stadium security: 5
  Food and drink: 6
  Pitch care: 2
Fans and partners
  Membership: 2
  Media and video: 4
  Sponsorship: 3
  Club shop: 5`,
  'A software company': `Product
  User research: 3
  Design: 6
  Roadmap: 2
Engineering
  Build: 28
  Test: 7
  Release: 4
  Run in production: 12
  Incident response: 3
Growth
  Marketing: 9
  Sales: 14
  Onboarding: 4
  Customer support: 8
Company
  Hiring: 5
  Finance: 3
  Legal: 2
  Security: 4`,
}

export function yours({ kit }) {
  const text = $('#outline')
  const tabs = $('#yoursViews')
  const sheet = $('#yoursSheet')
  const note = $('#yoursNote')
  let view = 'map'
  let handle
  const buttons = ['map', 'territory', 'wordmap'].map((id) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = kit.view(id).title
    b.addEventListener('click', () => {
      view = id
      draw()
    })
    tabs.append(b)
    return { id, b }
  })
  for (const [name, body] of Object.entries(starts)) {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'link'
    b.textContent = name
    b.addEventListener('click', () => {
      text.value = body
      draw()
    })
    $('#starts').append(b)
  }
  const draw = () => {
    const model = parse(text.value)
    for (const { id, b } of buttons) b.setAttribute('aria-pressed', String(id === view))
    if (!model.count) {
      note.textContent = 'Type a name to start.'
      return
    }
    try {
      handle = kit.own(sheet, model, view, handle)
      const land =
        view === 'territory' && !model.sized ? ' Add a number after a colon to give a name more land.' : ''
      note.textContent = `${model.count} names.${land}`
    } catch (error) {
      // Text that is half typed is not an error. The last good drawing stays.
      note.textContent = 'This text does not make a map yet. ' + error.message
    }
  }
  let timer
  text.addEventListener('input', () => {
    clearTimeout(timer)
    timer = setTimeout(draw, 160)
  })
  $('#yoursSave').addEventListener('click', () => {
    if (handle?.scene) kit.save(kit.ownSvg(parse(text.value), view), 'my-capability-' + view + '.svg')
  })
  text.value = starts['A coffee shop']
  near($('#yours'), draw)
}
