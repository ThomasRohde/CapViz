import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, delimiter, join } from 'node:path'
import { createAtlas, readWorkbook, views } from '../dist/capviz.js'
import { commands } from '../dist/cli/commands.js'
import { browser } from '../dist/cli/png.js'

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
  assert.ok(first.length < 1400, `${first.length} characters`)
  assert.ok(first.split('\n').length <= 26)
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
    [['deck', 'a.xlsx'], /draw/],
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
  assert.match(page, /^text with rows\. 24 names in 5 domains and 2 levels\. 19 are capabilities/m)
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
    await text('views', 'sample:airline', '--ask', 'cost'),
    /^.+\n- territory: [^]+\n- receipt: /,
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
  assert.match(better, /^- Accountable .+ read as units/m)
  assert.doesNotMatch(better, /Look out|No role/)
  await text('convert', 'levels.csv', ...words, '--out', 'levels.json')
  assert.match(
    await text('query', 'levels.json', '--by', 'Accountable', '--select', 'cost'),
    /^Bo \| 2 \| 9$/m,
  )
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

test('query does not say 0 when the test cannot work', async () => {
  write(
    'words.csv',
    'Domain,Capability,Criticality,Assessed\nShop,Buy,High,2026-06-02\nShop,Sell,Low,2026-07-01\n',
  )
  const { stderr } = await run(['query', 'words.csv', '--where', 'importance>=4'], { code: 3 })
  assert.match(stderr, /Criticality has no numbers.+High and Low/)
  assert.match(
    await text('query', 'words.csv', '--where', 'Criticality=Hihg'),
    /^0 of 2 capabilities\.\nCriticality has: High and Low$/m,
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
      [2900, 'inspect', bank],
      [800, 'tree', bank],
      [4200, 'tree', bank, '--level', '5'],
      [1600, 'find', bank, 'risk'],
      [2600, 'show', bank, '9.4'],
      [2300, 'query', bank, '--sort', '-cost'],
      [9500, 'views', bank],
      [2600, 'views', bank, '--ask', 'where does the money go'],
      [1100, 'draw', bank, '--view', 'iris'],
      [2700, 'simulate', bank, '--fail', '11.4'],
      [1300, 'rank', bank],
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
  for (const more of [[], ['--cold-start', '4']]) {
    const answer = await json('simulate', ...words, ...more)
    const next = answer.next.find((n) => / draw /.test(n))
    const help = /--set help=(\d*)/.exec(next)[1]
    assert.equal(help, more[1] ?? '')
    const drawn = await text(
      'draw',
      ...['sample:retail-bank', '--view', 'outage', '--set', 'capability=operations-tech'],
      ...['--set', 'hours=24', '--set', 'help=' + help, '--out', join(folder, 'failure.svg')],
    )
    assert.ok(drawn.includes(answer.findings[0].text), help)
  }
})

test('simulate and rank agree with the library', async () => {
  const { simulate, rank } = await import('../dist/capviz.js')
  const bank = JSON.parse(readFileSync('models/retail-bank.json', 'utf8'))
  const right = simulate(bank, { fail: { id: 'payment-processing', hours: 8 } })
  const page = await text('simulate', 'sample:retail-bank', '--fail', 'Payment processing', '--hours', '8')
  for (const f of right.findings) assert.ok(page.includes(f.text), f.text)
  const { worst } = await json('rank', 'sample:retail-bank', '--limit', '5')
  assert.deepEqual(
    worst.map((w) => w.id),
    rank(bank, { hours: 24 })
      .slice(0, 5)
      .map((w) => w.id),
  )
  assert.match(await text('rank', 'sample:retail-bank', '--of', 'systems'), /--fail systems\//)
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
  await text(...words)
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
