import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, delimiter, join } from 'node:path'
import { createAtlas, readWorkbook, views } from '../dist/capviz.js'
import { readZip } from '../dist/office/zip.js'
import { commands } from '../dist/cli/commands.js'
import { browser } from '../dist/cli/png.js'
import { fitList } from '../dist/office/measure.js'

// The tests use a copy of the file in an empty folder, because a person can copy it to any place. With the path of
// a program in CAPVIZ_PROGRAM, they test the program that has Node.js in it: see tools/program.mjs.
const program = process.env.CAPVIZ_PROGRAM
const folder = mkdtempSync(join(tmpdir(), 'capviz-command-'))
test.after(() => rmSync(folder, { recursive: true, force: true }))
const file = join(folder, program ? basename(program) : 'capviz.mjs')
copyFileSync(program ?? 'dist/bin/capviz.mjs', file)
const start = program ? [file] : [process.execPath, file]
const work = join(folder, 'work')
mkdirSync(work)

/** Start the program. It gives the text, or stops the test when the exit code is not the expected one. */
function run(args, { code = 0, input, env } = {}) {
  return new Promise((done, no) => {
    const child = spawn(start[0], [...start.slice(1), ...args], {
      cwd: work,
      env: { ...process.env, ...env },
      windowsHide: true,
    })
    const out = { stdout: '', stderr: '' }
    for (const key of ['stdout', 'stderr'])
      child[key].setEncoding('utf8').on('data', (d) => (out[key] += d))
    child.on('close', (status) =>
      status === code
        ? done(out)
        : no(new Error(`${args.join(' ')}: exit code ${status}, not ${code}\n${out.stdout}${out.stderr}`)),
    )
    child.stdin.on('error', () => {})
    child.stdin.end(input)
  })
}
const text = async (...args) => (await run(args)).stdout
const json = async (...args) => JSON.parse(await text(...args, '--json'))
const write = (name, data) => writeFileSync(join(work, name), data)
const read = (name) => readFileSync(join(work, name), 'utf8')

test('the first page is short, and leads to all other help', async () => {
  const first = await text()
  assert.equal(await text('help'), first)
  assert.equal(await text('--help'), first)
  // It has the usual work in full, so that an agent needs no other page. That must stay one screen or two.
  assert.ok(first.length < 3200, `${first.length} characters`)
  assert.ok(first.split('\n').length <= 44)
  assert.ok(Math.max(...first.split('\n').map((l) => l.length)) <= 125)
  for (const c of commands.filter((c) => c.group)) assert.match(first, new RegExp(`\\b${c.name}\\b`))
  const topics = await text('help', 'topics')
  assert.ok(topics.length < 1500, `${topics.length} characters`)
})

test('the help knows each command, topic, guide, part and view', async () => {
  const { topics, guides } = await json('help', 'topics')
  const names = [...commands.map((c) => c.name), ...topics.map((t) => t.id), ...guides.map((g) => g.id)]
  const all = [...names, ...views.map((v) => v.id)]
  assert.equal(new Set(all).size, all.length, 'Two parts of the help have the same name')
  const places = [...all, ...topics.map((t) => t.place), ...guides.flatMap((g) => g.parts)]
  const known = new Set([...places, 'topics'])
  for (const c of commands)
    for (const see of c.see ?? []) assert.ok(known.has(see), `help ${c.name}: ${see}`)
  // One start of the program for each place takes long, so some work at the same time.
  const queue = [...known]
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let place = queue.pop(); place; place = queue.pop()) {
        const page = await text('help', place)
        assert.doesNotMatch(page, /^Help with/, `help ${place} makes a search`)
        if (commands.some((c) => c.name === place)) assert.ok(page.length < 2600, `help ${place}`)
        // A link in a guide becomes a command that exists.
        for (const [, to] of page.matchAll(/\(help ([^)\s]+)\)/g))
          assert.ok(known.has(to), `help ${place} sends to ${to}`)
      }
    }),
  )
})

test('a search finds help, and a wrong word finds the correct one', async () => {
  assert.match(await text('help', 'brand', 'colours'), /help library\/colours-and-fonts/)
  assert.match(await text('help', 'where', 'can', 'we', 'save', 'money'), /help autumn/)
  for (const [args, message] of [
    [['help', 'zzz'], /no help for "zzz"/],
    [['drw', 'a.xlsx'], /Did you mean draw\?/],
    [['slides', 'a.xlsx'], /Did you mean deck\?/],
    [['ask', 'a.xlsx'], /Did you mean answer\?/],
    [['views', 'sample:airline', '--al'], /has no option --al\. It has --ask --family --limit/],
    [['draw', 'sample:airline', '--veiw', 'map'], /Did you mean --view/],
    [['draw', 'sample:airline'], /Give --view/],
    [['draw', 'sample:airline', '--view', 'teritory'], /Did you mean territory/],
    [['draw', 'sample:airline', '--view', 'map', '--out', 'map.bmp'], /\.html/],
    [['convert', 'sample:airline'], /Give --out/],
    [['query', 'sample:airline', '--limit', 'many'], /--limit/],
    [['inspect'], /FILE/],
  ]) {
    const { stdout, stderr } = await run(args, { code: 2 })
    assert.equal(stdout, '')
    assert.match(stderr, message, args.join(' '))
    assert.match(
      stderr,
      program ? /\nNext\n {2}\S+capviz(\.exe)? / : /\nNext\n {2}node \S+capviz\.mjs /,
      args.join(' '),
    )
  }
})

test('a problem with a file has its own exit code, and says what to do', async () => {
  write('bad.json', '{"a":')
  write('empty.csv', '')
  write('bikes.csv', 'Domain,Capability,Cost\nShop,Buy,3\nShop,Sell,4\n')
  for (const [args, message] of [
    [['inspect', 'bike.csv'], /There is no file .+ The folder has bikes\.csv/],
    [['inspect', '.'], /is a folder\. Files in it to try: .*bikes\.csv/],
    [['inspect', 'airline'], /write sample:airline/],
    [['views', 'iris'], /iris is a view/],
    [['inspect', 'bad.json'], /not complete/],
    [['inspect', 'empty.csv'], /empty/],
    [['show', 'bikes.csv', 'Bye'], /No capability has the id or the name Bye/],
    [['query', 'bikes.csv', '--sort', 'coast'], /Did you mean Cost\?/],
    [['draw', 'bikes.csv', '--view', 'iris'], /needs/i],
    [['simulate', 'bikes.csv', '--fail', 'Buy'], /links/],
  ]) {
    const { stderr } = await run(args, { code: 3 })
    assert.match(stderr, message, args.join(' '))
  }
  const { stderr } = await run(['inspect', 'none.csv', '--json'], { code: 3 })
  const { error } = JSON.parse(stderr)
  assert.equal(error.code, 'no-file')
  assert.ok(error.next.length)
})

test('inspect and views tell the shape of a sheet', async () => {
  const page = await text('inspect', 'sample:airline')
  assert.match(page, /^text with rows\. 19 capabilities in 5 domains, so 24 names on 2 levels\./m)
  assert.match(page, /^- Cost: number, 2\.1 to 52\.7, 260\.5 in total, read as cost$/m)
  assert.match(page, /^- Links: 16, 16 with a delay$/m)
  const list = await text('views', 'sample:airline')
  assert.match(list, /^- territory: Where does the money go\? Uses Cost\.\n {2}- Says: Five capabilities/m)
  // The sheet has a maturity and no lead over the market.
  assert.match(list, /^- sealevel: .+\n.+\n {2}- Doubt: it shows Maturity, .+ about advantage\.$/m)
  assert.match(list, /programmes.+loom, eyes, arrivals/)
  assert.match(await text('views', 'sample:airline', '--ask', 'who owns what'), /^- patchwork: /m)
  // The airline has no products, so the receipt is not the first view for the cost.
  assert.match(
    await text('views', 'sample:airline', '--ask', 'cost', '--limit', '9'),
    /the nearest first\..+\n- territory: [^]+\n- receipt: /,
  )
})

test('views gives the same answer when other copies of the program draw a part', async () => {
  const bank = readFileSync('models/retail-bank.json', 'utf8')
  write('bank.json', bank)
  const alone = JSON.parse((await run(['views', '-', '--json'], { input: bank })).stdout)
  const shared = JSON.parse((await run(['views', 'bank.json', '--json'])).stdout)
  assert.ok(alone.ready.length > 30)
  assert.deepEqual(shared.ready, alone.ready)
  // A copy gives its own part only.
  const env = { CAPVIZ_PART: '1/4' }
  const { part } = JSON.parse((await run(['views', 'bank.json'], { env })).stdout)
  assert.deepEqual(
    part,
    alone.ready.filter((_, i) => i % 4 === 1),
  )
})

test('views tells when a view has data, but nothing to say', async () => {
  write(
    'flat.csv',
    'Domain,Capability,Maturity,Cost,Owner,Needs\nShop,Buy,3,,Ann,\nShop,Sell,3,4,Ann,Buy\nWeb,Show,3,,Ann,Sell\n',
  )
  const page = await text('views', 'flat.csv')
  const doubt = (id) =>
    new RegExp(`^- ${id}: .+(?:\n {2}- Says: .+)?\n {2}- Doubt: (.+)$`, 'm').exec(page)?.[1]
  assert.match(doubt('spread'), /Maturity is the same for all/)
  assert.match(doubt('territory'), /Cost is known for 33% only/)
  assert.match(doubt('patchwork'), /has one item only/)
  assert.match(doubt('shockwave'), /2 of 2 links have no delay/)
  const rows = 'Thing\nA\nB\nC\nD\nE\nF\n'
  assert.match((await run(['inspect', '-'], { input: rows })).stdout, /each name is a domain/)
})

test('the user can tell what a column means', async () => {
  write('own.csv', 'Pillar,Function,Run 2026,Team\nShop,Buy,3,Ann\nShop,Sell,4,Ann\nWeb,Show,5,Bo\n')
  const words = [
    'own.csv',
    '--tree',
    'Pillar,Function',
    '--role',
    'cost=Run 2026',
    '--unit',
    'Run 2026=euro',
  ]
  const { columns, domains } = await json('inspect', ...words)
  assert.deepEqual(
    domains.map((d) => d.name),
    ['Shop', 'Web'],
  )
  const cost = columns.find((c) => c.role === 'cost')
  assert.equal(cost.label, 'Run 2026')
  // The other order works too, and the next commands keep what the user told.
  const swapped = await text('inspect', 'own.csv', '--role', 'Run 2026=cost')
  assert.match(swapped, /Run 2026.+read as cost/)
  assert.match(swapped, /views own\.csv --role "Run 2026=cost"/)
  assert.match(
    (await run(['inspect', 'own.csv', '--role', 'price=Run 2026'], { code: 2 })).stderr,
    /roles are/,
  )
})

test('inspect tells which column it did not understand', async () => {
  write(
    'levels.csv',
    'Pillar,Function,Capability,Run cost,Accountable,Apps used\n' +
      'Front,Shop,Buy,3,Ann,Till; Web\nFront,Shop,Sell,4,Bo,Till\nFront,Web,Show,5,Bo,Web\nBack,Tax,File,2,Ann,Till\n',
  )
  const page = await text('inspect', 'levels.csv')
  assert.match(page, /^Look out: all capabilities of one domain have the same Pillar\./m)
  assert.match(page, /^No role: Accountable\./m)
  assert.match(page, /^- Apps used /m)
  // A column keeps its own name when the user gives it a role.
  const words = ['--tree', 'Pillar,Function,Capability', '--role', 'units=Accountable']
  const better = await text('inspect', 'levels.csv', ...words)
  assert.match(better, /^Domains: Front and Back\.$/m)
  assert.match(better, /^- Accountable .+ read as owners/m)
  assert.doesNotMatch(better, /Look out|No role/)
  await text('convert', 'levels.csv', ...words, '--out', 'levels.json')
  assert.match(
    await text('query', 'levels.json', '--by', 'Accountable', '--select', 'cost'),
    /^Bo \| 2 \| 9$/m,
  )
})

test('a role changes the name of a column, and not the same word in a row', async () => {
  const rows = 'Accountable,Ann,3,Accountable\nBuy,Bo,4,None\nSell,Ann,2,None\n'
  for (const above of ['', 'Our capabilities,,,\n']) {
    write('same.csv', above + 'Capability,Accountable,Maturity,Comment\n' + rows)
    await text('convert', 'same.csv', '--role', 'units=Accountable', '--out', 'same.json')
    const { roots, sets } = JSON.parse(read('same.json'))
    assert.deepEqual(
      roots.map((r) => r.name),
      ['Accountable', 'Buy', 'Sell'],
    )
    assert.equal(roots[0].id, 'accountable')
    assert.match(JSON.stringify(roots[0]), /"Comment":"Accountable"/i)
    assert.deepEqual(
      Object.values(sets)[0]
        .items.map((i) => i.name)
        .sort(),
      ['Ann', 'Bo'],
    )
  }
})

test('query filters, sorts, groups and adds up', async () => {
  const { rows, found } = await json(
    'query',
    'sample:retail-bank',
    ...['--where', 'maturity<2.5', '--where', 'importance>=4', '--sort', '-cost', '--limit', '3'],
  )
  assert.equal(found, 9)
  assert.equal(rows.length, 3)
  const bank = createAtlas(JSON.parse(readFileSync('models/retail-bank.json', 'utf8')))
  const right = bank.leaves
    .filter((l) => l.data.maturity < 2.5 && l.data.importance >= 4)
    .sort((a, b) => b.data.spend - a.data.spend)
  assert.equal(right.length, found)
  assert.deepEqual(
    rows.map((r) => r.id),
    right.slice(0, 3).map((n) => n.id),
  )
  const total = bank.leaves.reduce((a, l) => a + l.data.spend, 0)
  const domains = await json('query', 'sample:retail-bank', '--level', '1', '--select', 'cost')
  assert.ok(Math.abs(domains.rows.reduce((a, r) => a + r.spend, 0) - total) < 0.5)
  assert.match(await text('query', 'sample:retail-bank', '--by', 'units'), /^Technology \| 22/m)
})

test('query takes two columns to sort, two tests in one, and the gap to the target', async () => {
  const bank = 'sample:retail-bank'
  const { rows, found } = await json(
    'query',
    ...[bank, '--where', 'gap>=1.5 and importance>=4', '--sort', '-gap,-importance'],
  )
  assert.ok(found > 5)
  for (const [i, r] of rows.entries()) {
    assert.ok(r.gap >= 1.5 && r.importance >= 4)
    const last = rows[i - 1]
    if (last) assert.ok(last.gap > r.gap || (last.gap === r.gap && last.importance >= r.importance))
  }
  // Three ways to ask for no value, and a name with the word `and` stays one name.
  const none = await Promise.all(
    ['programmes=', "programmes=''", 'programmes=(none)'].map((w) => json('query', bank, '--where', w)),
  )
  assert.ok(none[0].found > 0)
  assert.deepEqual(new Set(none.map((n) => n.found)).size, 1)
  assert.equal((await json('query', bank, '--where', 'domain=Risk and compliance')).found, 13)
  // Two owners of one capability: the groups together are more than the total.
  assert.match(await text('query', bank, '--by', 'owners'), /capabilities are in more than one group/)
  write('no-target.csv', 'Domain,Capability,Maturity\nShop,Buy,2\nShop,Sell,4\n')
  const { stderr } = await run(['query', 'no-target.csv', '--where', 'gap>1'], { code: 3 })
  assert.match(stderr, /the model has no target.+--role "target=/)
})

test('show gives a domain in short, and find looks in the lists too', async () => {
  const bank = 'sample:retail-bank'
  const page = await text('show', bank, 'Risk and compliance')
  assert.match(page, /It has 13 capabilities\. The values are combined\./)
  assert.match(
    page,
    /^id \| name \| capabilities \| Maturity \| Target \| gap .+ \| Yearly spend \(million euro\)$/m,
  )
  assert.match(page, /^Below the target: 12 of 13, and \d+ by 1 or more\. .+ The largest gaps:$/m)
  const { parts, below } = await json('show', bank, 'Risk and compliance')
  assert.equal(
    parts.reduce((a, p) => a + p.capabilities, 0),
    13,
  )
  assert.ok(below.every((b, i) => !i || below[i - 1].gap >= b.gap))
  assert.match(
    await text('find', bank, 'Customer platform'),
    /is not a capability.+\n- Customer platform, in Technology: 30 capabilities\n[^]+--where "systems=Customer platform"/,
  )
  // Other words for the same work: the first name is the correct one.
  assert.match(await text('find', bank, 'customer check'), /nearest ones:\n- Know your customer assessment/)
})

test('compare has the values, and makes a picture of all changes', async () => {
  const head = 'Domain;Capability;Owner;Cost;Maturity\n'
  write('2025.csv', head + 'Shop;Buy;Ann;12,2;2\nShop;Sell;Bo;4;3\nShop;Ads;Bo;3,1;3\n')
  write('2026.csv', head + 'Shop;Buy;Ann;10,8;3\nShop;Sell;Ann;4;3\nShop;Help;Bo;5,2;1\n')
  const page = await text('compare', '2025.csv', '2026.csv', '--out', 'changes.html')
  assert.match(page, /^3 capabilities before, 3 now/)
  assert.match(page, /^- Help `help` \(Cost 5\.2, Maturity 1, Owners Bo\)$/m)
  assert.match(page, /^- Ads `ads` \(Cost 3\.1, Maturity 3, Owners Bo\)$/m)
  assert.match(page, /^- Cost: 1 change\. The sum goes from 19\.3 to 20\. Buy from 12\.2 to 10\.8$/m)
  assert.match(page, /^- Owners: 1 change\. Sell from Bo to Ann$/m)
  assert.match(page, /^Wrote .+changes\.html/m)
  assert.ok(read('changes.html').includes('redline'))
})

test('a page and a deck take the words of the user, for all and for one view', async () => {
  const bank = 'sample:retail-bank'
  const words = [
    '--title',
    'The board',
    '--title',
    'map=We do 87 things',
    '--text',
    'map=Payments is strong.',
  ]
  await text('draw', bank, '--view', 'map,relief', ...words, '--text', 'In short.', '--out', 'own.html')
  const page = read('own.html')
  assert.match(page, /<h1 class="own">The board<\/h1>/)
  for (const own of ['We do 87 things', 'Payments is strong.', '<p class="own-text">In short.</p>'])
    assert.ok(page.includes(own), own)
  const deck = await text(
    'draw',
    bank,
    '--view',
    'map,relief',
    ...words,
    '--text',
    'In short.',
    '--out',
    'own.pptx',
  )
  assert.match(deck, /own\.pptx \(.+, 3 slides\)/)
  assert.match(deck, /^The cover has: In short\.$/m)
  // Without a cover, a sentence for no slide does not go away without a word.
  const two = await text('draw', bank, '--view', 'map,relief', '--text', 'In short.', '--out', 'two.pptx')
  assert.match(two, /two\.pptx \(.+, 2 slides\)/)
  assert.match(two, /The deck does not have: In short\./)
  const { stderr } = await run(['draw', bank, '--view', 'map', '--title', 'iris=No'], { code: 2 })
  assert.match(stderr, /--title has words for iris, and --view does not have it/)
})

test('a picture can have the gap, the owners and red for low', async () => {
  const bank = 'sample:retail-bank'
  const words = ['draw', bank, '--view', 'map', '--theme', 'traffic']
  const gap = await text(...words, '--by', 'color=gap', '--by', 'list=owners', '--out', 'gap.svg')
  assert.match(gap, /The lowest maturity minus target is -2\.5: /)
  assert.match(gap, /^gap is the maturity minus the target here/m)
  assert.match(read('gap.svg'), /Maturity minus target/)
  assert.match(read('gap.svg'), /Group risk/)
  const { stderr } = await run(['draw', 'sample:airline', '--view', 'map', '--by', 'color=owners'], {
    code: 2,
  })
  assert.match(stderr, /--by list=owners/)
})

test('a sheet in Danish needs no roles', async () => {
  write(
    'udtræk.csv',
    'Område;Kapabilitet;Ansvarlig;Nu;Mål;Udgift 2026 (mio);Systemer\n' +
      'Drift;Lager;Logistik;1,9;4;18,3;ERP\nDrift;Forsyning;Logistik;2,4;4;22,7;ERP\n' +
      'Salg;Data;Digital;1,2;4;4,4;CRM\nSalg;Butik;Butikker;2,1;3;n/a;CRM\n',
  )
  const { rows } = await json(
    'query',
    'udtræk.csv',
    '--where',
    'gap>1.5',
    '--by',
    'owners',
    '--sort',
    '-cost',
  )
  assert.equal(rows[0].name, 'Logistik')
  assert.equal(Object.values(rows[0]).includes(41), true)
  // A note says which capability has the fault.
  assert.match(await text('inspect', 'udtræk.csv'), /one value is not a number.+n\/a \(Butik\)/)
})

test('answer gives one true sentence, its rows and two other views, in few lines', async () => {
  const bank = 'sample:retail-bank'
  const leaves = createAtlas(JSON.parse(readFileSync('models/retail-bank.json', 'utf8')))
  const said = await text('answer', bank, 'Where do we spend a lot on weak work?')
  assert.ok(said.split('\n').length <= 30, said)
  // The answer has the level of its picture. The text also gives the number of the lowest level.
  assert.match(
    said,
    /^Answer: \d+% of the yearly spend is in the \d+ capabilities at level 2 with a mean maturity below 3$/m,
  )
  // The same numbers from the plain values.
  const [now, cost] = ['maturity', 'cost'].map((role) =>
    [...leaves.measures.values()].find((m) => m.role === role),
  )
  const sum = (list) => list.reduce((a, l) => a + leaves.number(cost, l), 0)
  const weak = (list) => list.filter((l) => leaves.number(now, l) < 3)
  const share = (list) => Math.round((100 * sum(weak(list))) / sum(list))
  const groups = leaves.nodes.filter((n) => n.depth === 2)
  assert.match(
    said,
    new RegExp(`Answer: ${share(groups)}% .+ the ${weak(groups).length} capabilities at level 2`),
  )
  assert.match(
    said,
    new RegExp(
      `^- ${share(leaves.leaves)}% of .+ capabilities at the lowest level with a maturity below 3$`,
      'm',
    ),
  )
  assert.match(said, /^Rows \(.+\):\n- .+\n/m)
  assert.equal(said.split('Other views:')[1].match(/^- /gm).length, 2)
  // A question that chooses capabilities gives the list, and the sum of its money.
  const list = await json('answer', bank, 'Which important capabilities have a maturity below 2.5?')
  const importance = [...leaves.measures.values()].find((m) => m.role === 'importance')
  const own = leaves.leaves.filter((l) => leaves.number(now, l) < 2.5 && leaves.number(importance, l) >= 4)
  assert.equal(list.count, own.length)
  assert.deepEqual(new Set(list.proof.rows.map((r) => r.id)), new Set(own.map((l) => l.id)))
  assert.ok(list.also.some((s) => s.includes(`${Math.round(sum(own) * 10) / 10} million euro`)))
})

test('query takes the filter in words, and tells how it reads them', async () => {
  const bank = 'sample:retail-bank'
  const wish = 'only the weak and important ones of Group operations'
  const rows = await json('query', bank, '--where', wish)
  const same = 'maturity<3 and importance>=4 and units=Group operations'
  assert.equal(rows.where, same)
  assert.deepEqual(rows.rows, (await json('query', bank, '--where', same)).rows)
  assert.match(await text('query', bank, '--where', wish), /reads the words of --where as "maturity<3 and/)
})

test('answer gives the number that the question asks for, and says what the data does not have', async () => {
  const bank = 'sample:retail-bank'
  const spend = (list) => list.reduce((a, n) => a + (n.children ? spend(n.children) : (n.spend ?? 0)), 0)
  const total = spend(JSON.parse(readFileSync('models/retail-bank.json', 'utf8')).roots)
  const said = await text('answer', bank, 'What is our total spend?')
  const [, value] = /^Answer: The total yearly spend is ([\d.]+) million euro$/m.exec(said)
  assert.ok(Math.abs(Number(value) - total) < 0.051, `${value}, and not ${total}`)
  // The picture has this number as its headline, and it is a picture of the money.
  assert.match(said, /^Picture: territory /m)
  const { fact, headline } = await json('answer', bank, 'What is our total spend?')
  assert.ok(fact.text.includes(value))
  assert.equal(headline, fact.text)
  // `--limit` gives all rows of a fact and of a picture, and not only those of a filter.
  const rows = async (...more) => (await json('answer', bank, ...more)).proof
  const some = await rows('What does Payments cost?', '--limit', '2')
  const all = await rows('What does Payments cost?', '--limit', '3000')
  assert.equal(some.rows.length + some.more, all.rows.length)
  assert.equal(all.more, undefined)
  const gaps = await rows('How far are we from our target maturity?', '--limit', '3000')
  assert.equal(gaps.rows.length, 76)
  // A number without a picture is an answer too.
  assert.match(
    await text('answer', bank, 'How many domains do we have?'),
    /^Answer: The model has 8 domains$/m,
  )
  const near = await text('answer', bank, 'Which partner is our largest risk?')
  assert.match(near, /nothing about partners or risks,.*\n.*[^]*^Near to the question: /m)
  assert.doesNotMatch(near, /^Answer: /m)
})

test('answer makes the file with the answer as its title', async () => {
  const bank = 'sample:retail-bank'
  const question = 'What happens if the payment hub stops at 9 am for 6 hours?'
  const { headline, file, params } = await json('answer', bank, question, '--out', 'hub.svg')
  assert.deepEqual(params, { system: 'systems/payment-hub', hours: 6, start: '9' })
  assert.ok(existsSync(file.path))
  // A long title goes on in a second line, and nothing of it is lost.
  const words = read('hub.svg')
    .replace(/<style[^]*?<\/style>|<(?:title|desc)[^]*?<\/(?:title|desc)>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
  assert.ok(words.includes(headline), headline)
  await text('answer', bank, question, '--out', 'hub.html')
  assert.ok(read('hub.html').includes(headline))
  const pptx = await text('answer', bank, question, '--out', 'hub.pptx')
  assert.match(pptx, /hub\.pptx \(.+\) with the answer as the title/)
})

test('answer does not answer about something else', async () => {
  const bank = 'sample:retail-bank'
  for (const command of [
    ['answer', bank, 'What happens if SAP stops?'],
    ['deck', bank, '--about', 'What happens if SAP stops?'],
  ]) {
    const { stderr } = await run(command, { code: 3 })
    assert.match(stderr, /The model has no name "SAP".+The systems in the model: /)
  }
  const { stdout } = await run(['answer', bank, 'who won the football match'], { code: 1 })
  assert.match(stdout, /found no view for .+\n- Where do we spend a lot on weak capabilities\? \(relief\)/)
  const { stderr } = await run(['answer', 'sample:small-city', 'Where do we spend too much?'], { code: 3 })
  assert.match(stderr, /need more data[^]+territory: Add an amount/)
  assert.match(await text('answer', bank), /^Give a question[^]+Says: /)
})

test('one command makes a deck, and tells what each slide says', async () => {
  const bank = 'sample:retail-bank'
  assert.match(await text('deck'), /^- invest: Where should we invest\?/m)
  const order = 'Make a deck for the board about where we should invest'
  const made = await text('deck', bank, '--about', order, '--out', 'board.pptx', '--save', 'deck.json')
  assert.match(made, /^# Where should we invest\?$/m)
  assert.match(made, /^Wrote .+board\.pptx/m)
  const { slides } = JSON.parse(read('deck.json'))
  assert.ok(slides.length >= 4)
  slides.forEach((s, i) => {
    assert.ok(made.includes(`\n${i + 1}. ${s.view}: ${s.headline}\n   - Proof: `), s.headline)
  })
  assert.ok(made.length < 6000, `${made.length} characters`)
  const short = await json('deck', bank, 'Where should we invest?', '--slides', '2', '--out', 'two.html')
  assert.equal(short.slides.length, 2)
  for (const s of short.slides) assert.ok(read('two.html').includes(s.headline))
  const part = await json('deck', bank, '--about', 'domain', '--focus', 'Risk and compliance')
  assert.ok(part.slides.every((s) => s.focus === 'risk-compliance'))
})

test('a page about one part has all slides that need only this part', async () => {
  const said = await text(
    ...['deck', 'sample:retail-bank', '--about', 'target', '--focus', 'Risk and compliance'],
    ...['--out', 'part-deck.html'],
  )
  const slides = said.match(/^\d+\. .+/gm)
  assert.ok(slides.length > 2)
  const page = read('part-deck.html')
  for (const s of slides) {
    const [, id, headline] = /^\d+\. ([\w-]+): (.+)$/.exec(s)
    assert.ok(page.includes(headline) || said.includes(`the page does not have ${id}.`), s)
  }
  assert.ok(slides.filter((s) => page.includes(s.replace(/^\d+\. [\w-]+: /, ''))).length > 2)
})

test('a headline of the user that is not true gives the correct one', async () => {
  const bank = 'sample:retail-bank'
  const wrong = 'Technology and data takes 38% of the yearly spend'
  const right = wrong.replace('38', '28')
  const warned = new RegExp(`Look out: .+ is not true: "${wrong}"\\. .+ Correct: "${right}"`)
  const draws = (title, ...more) => text('draw', bank, '--view', 'territory', '--title', title, ...more)
  assert.match(await draws(wrong), warned)
  assert.match(await draws(wrong, '--out', 'wrong.pptx'), warned)
  assert.match(await draws('The plan', '--text', wrong), /Look out: a sentence is not true/)
  for (const good of [right, 'Time to act', 'Our plan for 2027'])
    assert.doesNotMatch(await draws(good), /is not true|Not checked/, good)
  const two = ['draw', bank, '--view', 'map,territory']
  assert.match(await text(...two, '--title', `territory=${wrong}`), warned)
  assert.match(await text('answer', bank, 'Where does the money go?', '--title', wrong), warned)
  const deck = ['deck', bank, '--about', 'save', '--slides', '3']
  assert.match(await text(...deck, '--headline', `balance=${wrong}`), warned)
  const { stderr } = await run([...deck, '--headline', `iris=${wrong}`], { code: 2 })
  assert.match(stderr, /The deck has no slide iris\. Its slides: balance, /)
})

test('a saved deck with new data tells what changed', async () => {
  const sheet = (cost) =>
    `Domain,Capability,Maturity,Target maturity,Importance,Cost\nSales,Order entry,2,4,5,${cost}\n` +
    'Sales,Pricing,3,4,4,20\nSupply,Stock control,4,4,3,30\nSupply,Transport,2,3,2,40\n'
  write('november.csv', sheet(10))
  write('december.csv', sheet(110))
  const about = ['--about', 'Where should we invest?', '--headline', 'relief=Sales has 30% of the cost']
  const first = await text('deck', 'november.csv', ...about, '--save', 'month.json')
  assert.doesNotMatch(first, /Look out/)
  const next = await text('deck', 'december.csv', '--from', 'month.json', '--out', 'next.pptx')
  assert.match(
    next,
    /With the new data, 3 headlines changed \(1 of them with your own words: look at it\) and 1 sentence of a person is not true now\./,
  )
  assert.match(next, /Look out: your headline is not true: "Sales has 30% of the cost"\..+65%/)
  assert.match(next, /- Before: .+\n {3}- Changed: /)
  // The cover has the name of the new model.
  assert.match(next, /^december: /m)
  const { stderr } = await run(['deck', 'december.csv', '--from', 'december.csv'], { code: 3 })
  assert.match(stderr, /is not a deck of CapViz/)
})

test('own words of last month: before and now, a correct count, and none of them for another organisation', async () => {
  // Below 3: 40 of 100, and with the new data 60 of 100. The largest range goes from 2 to 3 points.
  const sheet = (cost, top) =>
    `Domain,Capability,Maturity,Target,Cost\nSales,Orders,2,4,${cost}\nSales,Pricing,3,4,${60 - cost}\n` +
    `Supply,Stock,${top},5,20\nSupply,Transport,3,4,20\n`
  write('one.csv', sheet(40, 5))
  write('two.csv', sheet(60, 5))
  const words = [
    ...[
      '--headline',
      'relief=40% of the money goes to weak work',
      '--text',
      'relief=Sales has 99% of the cost',
    ],
    ...['--text', 'relief=Supply has 98% of the cost'],
  ]
  await text('deck', 'one.csv', '--about', 'Where should we invest?', ...words, '--save', 'own.json')
  const next = await text('deck', 'two.csv', '--from', 'own.json')
  assert.match(
    next,
    /With the new data, .+with your own words: look at .+ and 2 sentences of a person are not true/,
  )
  assert.match(
    next,
    /money goes to weak work \(your words\)\n {3}- Before, with your words, CapViz said: 40% /,
  )
  assert.match(next, /\n {3}- Changed: It was 40%, and now it is 60%\./)
  assert.doesNotMatch(next, /different model/)

  const other =
    'Domain,Capability,Maturity,Target,Cost\nCare,Surgery,2,4,10\nCare,Nursing,3,4,20\nSales,Shop,4,5,3\n'
  write('hospital.csv', other)
  const wrong = await text('deck', 'hospital.csv', '--from', 'own.json')
  // Of Sales, Supply and the four below them, only Sales is in the hospital.
  assert.match(
    wrong,
    /Look out: this deck was made for a different model, one\. 5 of its 6 capabilities .+ not in hospital\./,
  )
  assert.match(wrong, /does not have these words .+ relief "40% of the money goes to weak work"/)
  assert.doesNotMatch(wrong.split('in their order')[1], /weak work|your words|99%|98%/)
})

test('a CSV file starts no formula, and comes back without a loss', async () => {
  const cells = [
    '=1+1',
    '=HYPERLINK("http://x")',
    '@SUM(1)',
    '+Ann',
    '-Discounts',
    "'=quoted",
    "O'Hara",
    '-',
  ]
  const roots = cells.map((name, i) => ({ id: `c${i}`, name, cost: -5 - i, note: `=${i}` }))
  write('hostile.json', JSON.stringify({ roots }))
  const told = await text('convert', 'hostile.json', '--out', 'hostile.csv')
  // Six names and eight notes. The costs are numbers, and Excel can calculate with them.
  assert.match(told, /14 texts start as a formula, such as =1\+1\. The file has an apostrophe before each/)
  const lines = read('hostile.csv').trim().split('\n').slice(1)
  assert.equal(lines.length, 8)
  for (const l of lines) assert.match(l, /,-(5|6|7|8|9|10|11|12),/)
  for (const cell of lines.flatMap((l) => l.split(',')))
    assert.doesNotMatch(cell, /^"?(=|@|\+|-(?!\d|$))/, cell)
  await text('convert', 'hostile.csv', '--out', 'hostile-2.json')
  const back = JSON.parse(read('hostile-2.json'))
  assert.deepEqual(
    back.roots.map((r) => r.name),
    cells,
  )
  assert.ok(Object.values(back.roots[3]).includes('=3'))
})

test('a control character in a name is left out, and CapViz names its row', async () => {
  write('bell.csv', 'Domain,Capability,Maturity,Cost\nA,Alarm,2,5\nA,Bell\u0007 name,2,5\nA,Clock,3,5\n')
  const said = await text('draw', 'bell.csv', '--view', 'map', '--out', 'bell.svg')
  assert.match(said, /1 cell has a control character, .+ CapViz leaves it out: row 3 \(Bell name\)/)
  assert.ok(!read('bell.svg').includes('\u0007'))
  assert.match(await text('views', 'bell.csv'), /map/)
  write('bell.json', JSON.stringify({ roots: [{ id: 'a', name: 'Bell\u0007 name', children: [] }] }))
  assert.match(await text('inspect', 'bell.json'), /1 name has a control character, .+: Bell name/)
  await text('draw', 'bell.json', '--view', 'map', '--out', 'bell-2.svg')
})

test('a page of draw has the columns of its views, and names each column with people', async () => {
  const head = 'Domain,Capability,Maturity,Cost,Capability owner,Comments,Status'
  write(
    'people.csv',
    `${head}\nA,Buy,2,5,Ann Berg,See mail from June,Agreed\nA,Sell,3,9,Bo Holm,Ask Ann,Draft\n`,
  )
  const draws = ['draw', 'people.csv', '--view', 'relief', '--out']
  const said = await text(...draws, 'small.html')
  assert.match(said, /^This file has 3 names, the maturity and the cost\.$/m)
  const lacks = /does not have the 3 columns that no view here uses: (.+)\. For a page .+ --all-columns/
  assert.deepEqual(
    lacks
      .exec(said)[1]
      .split(/, | and /)
      .sort(),
    ['Capability owners', 'Comments', 'Status'],
  )
  const secret = /Ann Berg|Bo Holm|See mail|Ask Ann|Draft/
  assert.doesNotMatch(read('small.html'), secret)
  const all = await text(...draws, 'all.html', '--all-columns')
  assert.match(all, /Names of people can be in the comments and the capability owners\./)
  assert.match(read('all.html'), secret)
  // A view of the owners has them, and the message says it.
  const owners = await text('draw', 'people.csv', '--view', 'jugglers', '--out', 'owners.html')
  assert.match(owners, /Names of people can be in the capability owners\./)
})

test('a deck stops before its first file, and an error names the file that is damaged', async () => {
  const model = { roots: [1, 2, 3].map((n) => ({ id: `c${n}`, name: `Part ${n}`, cost: n, maturity: n })) }
  write('mine.json', JSON.stringify(model))
  write('old.pptx', 'the deck of last week')
  const make = ['deck', 'mine.json', '--about', 'save', '--out', 'old.pptx']
  const { stderr } = await run([...make, '--save', 'mine.json'], { code: 2 })
  assert.match(stderr, /mine\.json is a file that this command reads\. Give --save another name/)
  assert.equal(read('old.pptx'), 'the deck of last week')
  const good = readFileSync('tests/files/templates/left.pptx')
  write('broken.pptx', good.subarray(0, good.length / 2))
  const damaged = await run([...make, '--template', 'broken.pptx'], { code: 3 })
  assert.match(damaged.stderr, /broken\.pptx is damaged/)
  assert.doesNotMatch(damaged.stderr, /mine\.json/)
})

test('no command writes over the template of a company', async () => {
  const model = { roots: [1, 2, 3].map((n) => ({ id: `c${n}`, name: `Part ${n}`, cost: n, maturity: n })) }
  write('parts.json', JSON.stringify(model))
  const own = readFileSync('tests/files/templates/left.pptx')
  write('company.pptx', own)
  const same = ['--template', 'company.pptx', '--out', './company.pptx']
  for (const words of [
    ['answer', 'parts.json', 'Which part has the highest cost?'],
    ['deck', 'parts.json', '--about', 'save'],
    ['draw', 'parts.json', '--view', 'map'],
  ]) {
    const { stderr } = await run([...words, ...same], { code: 2 })
    assert.match(stderr, /company\.pptx is a file that this command reads\. Give --out another name/)
  }
  assert.deepEqual(readFileSync(join(work, 'company.pptx')), own)
})

test('the title above the list is the name of the organisation, and a note is not', async () => {
  const list = 'Domain,Capability,Maturity,Cost\nA,Buy,2,5\nA,Sell,3,9\nB,Pay,4,2\n'
  const name = 'Universal bank: business capability model'
  write('march.csv', `${name},,,\nVersion March 2026,,,\n${list}`)
  const said = await text('deck', 'march.csv', '--about', 'save')
  assert.match(said, new RegExp(`^${name}\\. [A-Z]`, 'm'))
  write('april.csv', `Contact: Ann Berg,,,\n${list}`)
  assert.match(await text('deck', 'april.csv', '--about', 'save'), /^april\. /m)
})

test('a question in plain words finds the view, also for one domain', async () => {
  const bank = 'sample:retail-bank'
  const firstOf = async (question) =>
    (await json('views', bank, '--ask', question)).views.map((v) => v.view)[0]
  assert.equal(await firstOf('what do we do'), 'map')
  assert.equal(await firstOf('what can stop us'), 'shockwave')
  assert.equal(await firstOf('where do we spend most, and are we good at it?'), 'relief')
  const part = await text('views', bank, '--ask', 'How far is Risk and compliance from the target?')
  assert.match(part, /this is about that part alone \(--focus risk-compliance\)/)
  assert.match(part, /--focus risk-compliance --view iris/)
})

test('query does not say 0 when the test cannot work', async () => {
  write(
    'words.csv',
    'Domain,Capability,Criticality,Assessed\nShop,Buy,High,2026-06-02\nShop,Sell,Low,2026-07-01\n',
  )
  const { stderr } = await run(['query', 'words.csv', '--where', 'importance>=4'], { code: 3 })
  assert.match(stderr, /Criticality has words.+: Low is 1 and High is 3\. No word is >= 4/)
  assert.match(
    await text('query', 'words.csv', '--where', 'Criticality=Hihg'),
    /^0 of 2 capabilities\.\nCriticality has: Low and High$/m,
  )
  // A month is complete: June is not after June.
  for (const [test, count] of [
    ['assessed>2026-06', 1],
    ['assessed<=2026-06', 1],
    ['assessed>=2026-06', 2],
    ['assessed<2026-06', 0],
  ])
    assert.equal((await json('query', 'words.csv', '--where', test)).found, count, test)
})

test('a large model gives short answers', async () => {
  const bank = 'sample:universal-bank'
  await Promise.all(
    [
      [3200, 'inspect', bank],
      [800, 'tree', bank],
      [4200, 'tree', bank, '--level', '5'],
      [1600, 'find', bank, 'risk'],
      [2600, 'show', bank, '9.4'],
      [3600, 'show', bank, '9'],
      [2300, 'query', bank, '--sort', '-cost'],
      [11200, 'views', bank],
      [2600, 'views', bank, '--ask', 'where does the money go'],
      [1100, 'draw', bank, '--view', 'iris'],
      [2700, 'simulate', bank, '--fail', '11.4'],
      [1500, 'rank', bank],
    ].map(async ([most, ...args]) => {
      const { length } = await text(...args)
      assert.ok(length > 200 && length < most, `${args.join(' ')}: ${length} characters`)
    }),
  )
  const { needs } = await json('show', bank, '9.4')
  assert.equal(new Set(needs.map((n) => n.id)).size, needs.length, 'Each supplier is there one time')
})

test('convert keeps the model, and tells what is lost', async () => {
  await text('convert', 'sample:airline', '--out', 'airline.xlsx')
  await text('convert', 'airline.xlsx', '--out', 'airline.csv')
  await text('convert', 'airline.csv', '--out', 'airline.json')
  for (const to of ['airline.xlsx', 'airline.csv', 'airline.json'])
    assert.match(await text('compare', 'sample:airline', to), /No changes in the tree or in the values/, to)
  const links = (atlas) => atlas.links.map((l) => `${l.from.name} ${l.to.name} ${l.delay}`).sort()
  const { model } = await import('../dist/capviz.js').then((c) =>
    c.openFile(readFileSync('models/airline.tsv')),
  )
  const now = createAtlas(JSON.parse(read('airline.json')))
  assert.deepEqual(links(now), links(createAtlas(model)))
  const [sheet] = await readWorkbook(readFileSync(join(work, 'airline.xlsx')))
  assert.ok(sheet.rows.length > 19)
  assert.match(
    await text('convert', 'sample:retail-bank', '--out', 'bank.xlsx'),
    /does not keep the earlier version and the stages of journeys/,
  )
  const { stdout } = await run(['convert', '-', '--out', '-'], { input: read('airline.csv') })
  assert.equal(createAtlas(JSON.parse(stdout)).total, 24)
  // It never writes on the file that it reads.
  await run(['convert', 'airline.csv', '--out', './airline.csv'], { code: 2 })
})

test('compare and inspect can stop a build', async () => {
  await text('sample', 'airline', '--out', 'before.tsv')
  write('after.tsv', read('before.tsv').replace('Fare Management\t4', 'Fare Management\t2'))
  await run(['compare', 'before.tsv', 'before.tsv', '--strict'])
  const { stdout } = await run(['compare', 'before.tsv', 'after.tsv', '--strict'], { code: 1 })
  assert.match(stdout, /Maturity: 1 change\. The mean goes from 3\.\d+ to/)
  await run(['inspect', 'before.tsv', '--strict'])
  write('fault.json', '{"roots":[{"id":"a","name":"A"}],"links":[{"from":"a","to":"b"}]}')
  await run(['inspect', 'fault.json'])
  await run(['inspect', 'fault.json', '--strict'], { code: 1 })
})

test('the picture of a failure has the same answer as its text', async () => {
  const words = ['sample:retail-bank', '--fail', 'operations-tech', '--hours', '24']
  const picture = join(folder, 'failure.svg')
  for (const [help, ...more] of [['4'], ['8', '--cold-start', '8'], ['', '--cold-start', 'never']]) {
    const answer = await json('simulate', ...words, ...more, '--out', picture)
    assert.deepEqual(
      answer.files.map((f) => f.path),
      [picture],
    )
    const drawn = await text(
      'draw',
      ...['sample:retail-bank', '--view', 'outage', '--set', 'capability=operations-tech'],
      ...['--set', 'hours=24', '--set', 'help=' + help],
    )
    assert.ok(drawn.includes(answer.findings[0].text), help)
  }
  // Two loops never start again without help, and with help all is well after some hours.
  const never = await text('simulate', ...words, '--cold-start', 'never')
  assert.match(never, /^Nobody helps the loops here/m)
  assert.doesNotMatch(never, /All capabilities work again/)
  assert.match(await text('simulate', ...words), /^People start the loops by hand after 4 h\./m)
  await run(['simulate', ...words, '--cold-start', 'soon'], { code: 2 })
  // The time of day is in the sentences, in the rows and in the picture.
  const morning = await text(
    'simulate',
    ...words.slice(0, 3),
    '--hours',
    '8',
    '--at',
    '09:00',
    '--out',
    picture,
  )
  assert.match(morning, /^# Technology operations stops at 09:00 for 8 h, until 17:00$/m)
  assert.match(morning, /The repair is ready at 17:00\./)
  assert.match(readFileSync(picture, 'utf8'), />10:00</)
})

test('simulate and rank agree with the library', async () => {
  const { simulate, rank } = await import('../dist/capviz.js')
  const bank = JSON.parse(readFileSync('models/retail-bank.json', 'utf8'))
  const right = simulate(bank, { fail: { id: 'payment-processing', hours: 8 } })
  const page = await text('simulate', 'sample:retail-bank', '--fail', 'Payment processing', '--hours', '8')
  for (const f of right.findings) assert.ok(page.includes(f.text), f.text)
  // People help a loop after 4 hours, as in the view of the outage. Without help is a choice.
  for (const [coldStart, ...more] of [[4], [undefined, '--cold-start', 'never']]) {
    const { worst } = await json('rank', 'sample:retail-bank', '--limit', '5', ...more)
    assert.deepEqual(
      worst.map((w) => w.id),
      rank(bank, { hours: 8, coldStart, by: 'hours' })
        .slice(0, 5)
        .map((w) => w.id),
    )
  }
  assert.match(await text('rank', 'sample:retail-bank', '--of', 'systems'), /--fail systems\//)
  // A capability of the large bank without own links does not stop anything, but the links can stand above it.
  assert.match(
    await text('rank', 'sample:universal-bank', '--level', 'all'),
    /^\d+ of 2,518 stop nothing else\. The links of [\d,]+ more stand above them\.$/m,
  )
  assert.doesNotMatch(await text('rank', 'sample:retail-bank'), /stand above them/)
  // A large model takes the level of the picture, and the text says which one.
  assert.match(
    await text('rank', 'sample:universal-bank'),
    /^Each of 90 capabilities at level 2 stops for 8 h\./,
  )
  assert.match(
    await text('rank', 'sample:universal-bank', '--level', '1'),
    /^Each of 12 capabilities at level 1 /,
  )
  const { stderr } = await run(['rank', 'sample:retail-bank', '--level', 'low'], { code: 2 })
  assert.match(stderr, /needs a number or all, and not low/)
  // The airline has delays, and no restart times and no tolerance.
  assert.match(await text('rank', 'sample:airline'), /Doubt: the model has no restart times.+no tolerance/)
  assert.doesNotMatch(await text('rank', 'sample:airline', '--restart', '2', '--tolerance', '8'), /Doubt/)
})

test('draw makes a page, an SVG and slides', async () => {
  const bank = 'sample:retail-bank'
  const said = await text('draw', bank, '--view', 'territory')
  assert.match(said, /Five capabilities take 21% of the total/)
  assert.match(said, /No file yet/)
  await text('draw', bank, '--view', 'territory,shockwave', '--set', 'hours=12', '--out', 'new/map.svg')
  for (const id of ['territory', 'shockwave'])
    assert.match(read(`new/map-${id}.svg`), /^<svg[^]*<\/svg>\s*$/)
  assert.match(await text('draw', bank, '--view', 'map', '--out', '-'), /^<svg/)
  assert.match(await text('draw', bank, '--view', 'iris,map', '--out', 'two.pptx'), /two\.pptx .+slides/)
  assert.equal(readFileSync(join(work, 'two.pptx')).subarray(0, 2).toString(), 'PK')
  // With a focus, the page does not hold the names of the rest.
  await text('draw', bank, '--view', 'map', '--focus', 'payments', '--out', 'part.html')
  assert.ok(read('part.html').includes('Payment processing'))
  assert.ok(!read('part.html').includes('Market research'))
  // A name is never HTML, and it cannot end the script.
  write(
    'tags.csv',
    'Domain,Capability,Cost\n<b>Shop</b>,</script><script>alert(1)</script>,3\nWeb,Show,4\n',
  )
  await text('draw', 'tags.csv', '--view', 'territory', '--title', '<i>Mine</i>', '--out', 'tags.html')
  const page = read('tags.html')
  assert.equal(page.match(/<\/script/g).length, 1)
  assert.ok(!page.includes('<b>Shop') && !page.includes('<i>Mine'))
})

test('a PNG needs a browser, and the program says so', async () => {
  const words = ['draw', 'sample:airline', '--view', 'map', '--scale', '1', '--out', 'map.png']
  const none = { CAPVIZ_BROWSER: join(folder, 'none') }
  assert.match((await run(words, { code: 3, env: none })).stderr, /CAPVIZ_BROWSER/)
  if (!browser()) return
  // The browser takes its own files away. Windows can keep one of them open for a short time.
  const own = join(folder, 'temporary')
  mkdirSync(own)
  await run(words, { env: { TMPDIR: own } })
  if (process.platform !== 'win32') assert.deepEqual(readdirSync(own), [])
  const png = readFileSync(join(work, 'map.png'))
  assert.equal(png.subarray(1, 4).toString(), 'PNG')
  assert.equal(png.readUInt32BE(16), 1440)
})

test('skill install writes the skills one time, and keeps the changes of a person', async () => {
  assert.match(await text('skill', 'install'), /^Installed capviz and pick-capability-view/)
  for (const place of ['.claude', '.agents'])
    for (const name of ['capviz', 'pick-capability-view'])
      assert.equal(
        read(`${place}/skills/${name}/SKILL.md`),
        readFileSync(`skills/${name}/SKILL.md`, 'utf8').replace(/\r\n/g, '\n'),
      )
  assert.match(await text('skill', 'install'), /Nothing changed/)
  write('.claude/skills/capviz/SKILL.md', 'mine')
  assert.match((await run(['skill', 'install'], { code: 1 })).stderr, /Nothing was written/)
  assert.equal(read('.claude/skills/capviz/SKILL.md'), 'mine')
  await text('skill', 'install', '--force')
  assert.notEqual(read('.claude/skills/capviz/SKILL.md'), 'mine')
  if (program) {
    const { stderr } = await run(['skill', 'install', '--with-cli', '--to', 'own'], { code: 2 })
    assert.match(stderr, /too large for a copy/)
    assert.ok(!existsSync(join(work, 'own')))
    assert.match(await text('skill', 'install', '--to', 'own'), /Put this folder in the PATH/)
    const env = { PATH: folder + delimiter + process.env.PATH }
    const { stdout } = await run(['skill', 'install', '--to', 'own'], { env })
    assert.doesNotMatch(stdout, /PATH/)
    assert.match((await run(['views', 'sample:airline'], { env })).stdout, /^ {2}capviz views /m)
    return
  }
  await text('skill', 'install', '--with-cli', '--to', 'own')
  assert.ok(!existsSync(join(work, 'own/pick-capability-view/scripts')))
  const copy = join(work, 'own/capviz/scripts/capviz.mjs')
  const { stdout } = spawnSync(process.execPath, [copy, 'views', 'sample:airline'], {
    cwd: work,
    encoding: 'utf8',
  })
  assert.match(stdout, /territory/)
  assert.match(stdout, /^ {2}node own\/capviz\/scripts\/capviz\.mjs /m)
})

test(
  'the next command works in the old command window of Windows',
  {
    skip: !program || process.platform !== 'win32',
  },
  () => {
    const env = { ...process.env, PROMPT: '$P$G', MSYSTEM: '', SHELL: '' }
    const window = (command, cwd) => {
      const { stdout, stderr, status } = spawnSync(command, {
        cwd,
        env,
        shell: 'cmd.exe',
        encoding: 'utf8',
      })
      assert.equal(status, 0, `${command}: ${stderr}`)
      return stdout
    }
    const other = join(folder, 'a & b')
    mkdirSync(other)
    copyFileSync(file, join(other, 'capviz.exe'))
    for (const [start, cwd] of [
      ['.\\capviz.exe', folder],
      [`"${file}"`, work],
      [`"${join(other, 'capviz.exe')}"`, work],
    ]) {
      const next = window(`${start} inspect sample:airline`, cwd).split('Next')[1].trim().split(/\r?\n/)[0]
      assert.match(window(next.trim(), cwd), /territory/, next)
    }
  },
)

test('the old commands of the engine still work in the package', () => {
  const start = (...args) =>
    spawnSync(process.execPath, ['dist/bin/capviz.mjs', ...args], { encoding: 'utf8', maxBuffer: 1e8 })
  const old = start('list')
  assert.equal(old.status, 0)
  assert.equal(JSON.parse(old.stdout).length, 26)
  assert.match(old.stderr, /layout engine/)
  assert.equal(start('engine', 'validate', '--fixture', 'matched-bank').status, 0)
})

test('a slide has the answer as its title, from the picture that is on the slide', async () => {
  const slide = async (file, n = 1) => {
    const entry = readZip(readFileSync(join(work, file))).get(`ppt/slides/slide${n}.xml`)
    const xml = Buffer.from(await entry.read()).toString()
    return [...xml.matchAll(/<a:t>([^<]*)/g)].map((m) => m[1])
  }
  const large = 'sample:universal-bank'
  // The title of the slide, the title in the report and the level are those of one drawing.
  const said = await text(
    'draw',
    large,
    '--view',
    'relief,outage',
    '--set',
    'hours=4',
    '--out',
    'said.pptx',
  )
  const titles = [...said.matchAll(/^Title: (.+)$/gm)].map((m) => m[1])
  assert.equal(titles.length, 2)
  for (const [i, title] of titles.entries()) assert.equal((await slide('said.pptx', i + 1))[0], title)
  const all = (n) => (n.children?.length ? n.children.flatMap(all) : [n])
  const domains = JSON.parse(readFileSync('models/universal-bank.json')).roots.map((root) => {
    const leaves = all(root)
    const sum = (key) => leaves.reduce((total, l) => total + l[key], 0)
    return { spend: sum('spend'), maturity: sum('maturity') / leaves.length }
  })
  const sum = (list) => list.reduce((total, d) => total + d.spend, 0)
  const weak = domains.filter((d) => d.maturity < 3)
  const part = Math.round((100 * sum(weak)) / sum(domains))
  assert.equal(
    titles[0],
    `${part}% of the yearly spend is in the ${weak.length} capabilities at level 1 with a mean maturity below 3`,
  )
  // A setting of one view does not take away the slide of another one.
  assert.match(titles[1], /stops for 4 hours/)
  const [, level] = /Shows \d+ capabilities at level (\d)/.exec(said)
  assert.ok((await slide('said.pptx')).some((t) => t.includes(`Level ${level} of 5`)))
  // The words of a person stay.
  await text('draw', large, '--view', 'relief', '--title', 'Our weak ground', '--out', 'mine.pptx')
  assert.equal((await slide('mine.pptx'))[0], 'Our weak ground')
  // A picture as a file says its level too. A complete model has nothing to say.
  await text('draw', large, '--view', 'map', '--out', 'level.svg')
  assert.match(read('level.svg'), /90 capabilities at level 2 of 5/)
  await text('draw', 'sample:retail-bank', '--view', 'map', '--out', 'full.svg')
  assert.doesNotMatch(read('full.svg'), /at level/)
})

test('a slide without room for all names still tells how many are missing', () => {
  const names = Array.from({ length: 9 }, (_, i) => `Capability ${i + 1}: maturity 2, owner Anna Berg`)
  const { shown } = fitList([...names, 'And 1,995 more.'], { width: 2.5, height: 2 }, [14, 12])
  const last = shown[shown.length - 1]
  assert.ok(shown.length > 1 && shown.length < 10)
  assert.equal(last, `And ${(1995 + 9 - (shown.length - 1)).toLocaleString('en-GB')} more.`)
})

test('a word that stands for zero finds the zero', async () => {
  const measures = { rating: { label: 'Rating', categories: { 0: 'Absent', 1: 'Present' } } }
  const roots = [
    { name: 'Sales', rating: 0 },
    { name: 'Risk', rating: 1 },
  ]
  write('zero.json', JSON.stringify({ measures, roots }))
  for (const [where, name] of [
    ['rating=Absent', 'Sales'],
    ['rating<=Absent', 'Sales'],
    ['rating=0', 'Sales'],
    ['rating!=Absent', 'Risk'],
    ['rating>Absent', 'Risk'],
  ]) {
    const { rows } = await json('query', 'zero.json', '--where', where)
    assert.deepEqual([where, ...rows.map((r) => r.name)], [where, name])
  }
})

test('words such as Low and High stay words, and an old name of a column still finds it', async () => {
  const rows = [
    'Domain,Capability,Risk,Importance,Cost EUR,Owner',
    'Sales,Pricing,High,High,1200,Ann',
    'Sales,Quotes,Low,Low,800,Bo',
    'Legal,Contracts,Medium,High,1600,Cy',
    'Legal,Claims,Medium,Medium,300,Cy',
  ]
  write('words.csv', rows.join('\n'))
  const found = async (where) =>
    (await json('query', 'words.csv', '--where', where)).rows.map((r) => r.name).join(', ')
  for (const [where, names] of [
    ['Risk=High', 'Pricing'],
    ['Risk=3', 'Pricing'],
    ['Risk!=Low', 'Pricing, Contracts, Claims'],
    ['risk>=medium', 'Pricing, Contracts, Claims'],
    ['Risk<2', 'Quotes'],
    ['Risk~igh', 'Pricing'],
    ['Importance=High and Risk!=High', 'Contracts'],
    ['Cost EUR>1500', 'Contracts'],
    ['Cost>1500', 'Contracts'],
  ])
    assert.equal(await found(where), names, where)
  const sorted = await json('query', 'words.csv', '--select', 'Risk', '--sort', '-Risk')
  assert.deepEqual(
    sorted.rows.map((r) => r.Risk),
    ['High', 'Medium', 'Medium', 'Low'],
  )
  assert.match(await text('query', 'words.csv', '--by', 'Risk'), /\nMedium \| 2 \| /)
  assert.match(await text('query', 'words.csv', '--where', 'Risk=Never'), /Risk has: Low, Medium and High/)
  await text('convert', 'words.csv', '--out', 'words-2.csv')
  assert.match(read('words-2.csv'), /pricing,2,Sales,Pricing,High,High,1200,Ann/)
  await text('convert', 'words.csv', '--out', 'words.xlsx')
  await text('convert', 'words.xlsx', '--out', 'words-3.csv')
  assert.equal(read('words-3.csv'), read('words-2.csv'))
  // A month without the word Low has the same numbers.
  write(
    'later.csv',
    rows
      .filter((r) => !/Low/.test(r))
      .join('\n')
      .replace('Claims,Medium', 'Claims,High'),
  )
  const { values } = await json('compare', 'words.csv', 'later.csv')
  assert.match(JSON.stringify(values), /Claims/)
  assert.doesNotMatch(JSON.stringify(values), /Contracts|Pricing/)
})
