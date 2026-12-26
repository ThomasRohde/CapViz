import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  createAtlas,
  draw,
  fromArchimate,
  drawSlide,
  fromTable,
  fromWorkbook,
  openFile,
  overview,
  parseTable,
  readWorkbook,
  slideSize,
  systemFonts,
  toDeckBytes,
  toPlainSvg,
  toPptx,
  toPptxBytes,
  toSvg,
  toWorkbookBytes,
  views,
} from '../dist/capviz.js'
import { clip, cut, windowOf } from '../dist/office/clip.js'
import { readPath } from '../dist/office/paint.js'
import { toShapes } from '../dist/office/picture.js'
import { childOf, childrenOf, parseXml } from '../dist/office/xml.js'
import { crc32, readZip, writeZip } from '../dist/office/zip.js'

const file = (name) => new Uint8Array(readFileSync(new URL('files/' + name, import.meta.url)))
const model = (name) => JSON.parse(readFileSync(new URL('../models/' + name, import.meta.url), 'utf8'))
const text = (s) => new TextEncoder().encode(s)
const read = async (zip, name) => new TextDecoder().decode(await zip.get(name).read())
const fails = (code) => (error) => error.name === 'ModelError' && error.code === code
const day = new Date('2026-12-01T00:00:00Z')

/** The tree as one line for each capability: its id, and the names from the top. */
const tree = (roots) => {
  const out = []
  const visit = (n, above) => {
    out.push([n.id, ...above, n.name].join(' / '))
    n.children?.forEach((c) => visit(c, [...above, n.name]))
  }
  roots.forEach((r) => visit(r, []))
  return out
}

/** A small workbook with one sheet, as another program could write it. */
const workbook = (sheet, { more = {}, book = '', names = 'Sheet1' } = {}) =>
  writeZip(
    Object.entries({
      '[Content_Types].xml': '<Types xmlns="x"/>',
      '_rels/.rels':
        '<Relationships xmlns="x"><Relationship Id="a" Type="http://x/officeDocument" Target="/xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml': `<workbook xmlns:r="r">${book}<sheets><sheet name="${names}" sheetId="1" r:id="b"/></sheets></workbook>`,
      'xl/_rels/workbook.xml.rels':
        '<Relationships><Relationship Id="b" Type="http://x/worksheet" Target="worksheets/one.xml"/><Relationship Id="c" Type="http://x/styles" Target="styles.xml"/></Relationships>',
      'xl/worksheets/one.xml': sheet,
      ...more,
    }).map(([name, data]) => ({ name, data })),
  )

// ZIP and XML -------------------------------------------------------------------------------------

test('a ZIP file reads back what it wrote, and the same files give the same bytes', async () => {
  const files = [
    { name: 'a.txt', data: 'a '.repeat(5000) },
    { name: 'folder/æ.bin', data: new Uint8Array([0, 1, 2, 255]), store: true },
    { name: 'empty', data: '' },
  ]
  const bytes = await writeZip(files)
  assert.ok(bytes.length < 1000)
  assert.deepEqual(bytes, await writeZip(files))
  const zip = readZip(bytes)
  assert.deepEqual([...zip.keys()], ['a.txt', 'folder/æ.bin', 'empty'])
  assert.equal(await read(zip, 'a.txt'), files[0].data)
  assert.deepEqual(await zip.get('folder/æ.bin').read(), files[1].data)
  assert.equal((await zip.get('empty').read()).length, 0)
  assert.equal(crc32(text('123456789')), 0xcbf43926)
})

test('a damaged ZIP file, or one that is too large, gives a clear error', async () => {
  const bytes = await writeZip([{ name: 'a', data: 'x'.repeat(100000) }])
  assert.throws(() => readZip(bytes.subarray(0, 60)), fails('broken-zip'))
  assert.throws(() => readZip(text('no zip at all, only words')), fails('not-a-zip'))
  await assert.rejects(readZip(bytes, { limit: 1000 }).get('a').read(), fails('too-large'))
  // A small file that says it is small, but is not.
  const lie = bytes.slice()
  const at = lie.length - 22 - 47
  new DataView(lie.buffer).setUint32(at + 24, 10, true)
  await assert.rejects(readZip(lie, { limit: 1000 }).get('a').read(), fails('too-large'))
  const changed = bytes.slice()
  changed[40] ^= 255
  await assert.rejects(readZip(changed).get('a').read(), (e) => e.name === 'ModelError')
})

test('XML has no entities of its own, and stops at the first fault', () => {
  const root = parseXml('<a x="1 &amp; 2"><b>&#230;&#x41;</b><![CDATA[<c>]]><!-- no --></a>')
  assert.equal(root.attrs.x, '1 & 2')
  assert.equal(childOf(root, 'b').text, 'æA')
  assert.equal(parseXml('<n:a xmlns:n="u"><n:b/><n:b/></n:a>').children.length, 2)
  for (const bad of [
    '<a><b></a>',
    '<a',
    '<a/><b/>',
    '',
    '<a x=1/>',
    '<!DOCTYPE a [<!ENTITY b "c">]><a>&b;</a>',
  ])
    assert.throws(() => parseXml(bad), fails('invalid-xml'), bad)
  assert.throws(() => parseXml('<a>'.repeat(5000)), fails('invalid-xml'))
  assert.equal(parseXml('<a __proto__="x"/>').attrs.polluted, undefined)
})

// Excel -------------------------------------------------------------------------------------------

test('a workbook from another program becomes a model', async () => {
  const sheets = await readWorkbook(file('harbour.xlsx'))
  assert.deepEqual(
    sheets.map((s) => s.name),
    ['Read me', 'Capabilities', 'Coded'],
    'A hidden sheet stays hidden',
  )
  const m = await fromWorkbook(file('harbour.xlsx'))
  assert.equal(m.name, 'Harbour Ferries')
  assert.deepEqual(tree(m.roots), [
    'sail / Sail',
    'fleet / Sail / Fleet',
    'timetable-planning / Sail / Fleet / Timetable Planning',
    'crew-rostering / Sail / Fleet / Crew Rostering',
    'safety / Sail / Safety',
    'harbour-clearance / Sail / Safety / Harbour Clearance',
    'sell / Sell',
    'tickets / Sell / Tickets',
    'fare-management / Sell / Tickets / Fare Management',
    'booking / Sell / Tickets / Booking',
  ])
  const atlas = createAtlas(m)
  const value = (id, key) => atlas.value(key, atlas.find(id))
  assert.equal(value('crew-rostering', 'Maturity'), 2, 'The number of "2 - Repeatable"')
  assert.equal(value('harbour-clearance', 'Maturity'), undefined, 'n/a is no value')
  assert.equal(value('harbour-clearance', 'Yearly cost'), 0.3, 'No noise in the last digits')
  assert.equal(value('booking', 'Reviewed'), '2026-06-02')
  assert.equal(value('booking', 'Digital share'), 95)
  assert.equal(atlas.measures.get('Digital share').unit, '%')
  assert.deepEqual(
    atlas.links.map((l) => [l.from.id, l.to.id, l.delay]),
    [
      ['timetable-planning', 'crew-rostering', 48],
      ['crew-rostering', 'harbour-clearance', 6],
      ['fare-management', 'booking', undefined],
      ['timetable-planning', 'booking', 1],
    ],
  )
  assert.equal(atlas.sets.get('systems').items.length, 4)
  assert.deepEqual(
    atlas.issues.map((i) => i.code),
    ['no-result', 'sheet-value'],
    'The atlas tells about the formulas without a result, and about a value that is not a number',
  )
  assert.match(
    atlas.issues[1].message,
    /^Maturity: one value is not a number.* n\/a \(Harbour Clearance\)$/,
  )
  assert.ok(overview(atlas).filter((s) => s.ready).length >= 15)
})

test('another sheet can be chosen, and its codes make the tree', async () => {
  const sheets = await readWorkbook(file('harbour.xlsx'))
  assert.deepEqual(tree((await fromWorkbook(sheets, { sheet: 'Coded' })).roots), [
    '1.0 / Sail',
    '1.1 / Sail / Fleet',
    '1.10 / Sail / Safety',
    '2.0 / Sell',
    '2.1 / Sell / Tickets',
  ])
  await assert.rejects(fromWorkbook(sheets, { sheet: 'Old list' }), fails('unknown-sheet'))
})

test('a workbook with prefixes, no references, inline text and dates from 1904', async () => {
  const cell = (s) => `<x:c t="inlineStr"><x:is><x:t>${s}</x:t></x:is></x:c>`
  const sheet = `<x:worksheet xmlns:x="m"><x:sheetData><x:row>${['Domain', 'Capability', 'Reviewed'].map(cell).join('')}</x:row><x:row>${cell('Sail')}${cell('Crew_x0020_&amp; ship')}<x:c s="1"><x:v>0</x:v></x:c></x:row></x:sheetData></x:worksheet>`
  const styles =
    '<styleSheet><numFmts><numFmt numFmtId="170" formatCode="[$-406]d. mmmm yyyy;@"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="170"/></cellXfs></styleSheet>'
  const bytes = await workbook(sheet, {
    more: { 'xl/styles.xml': styles },
    book: '<workbookPr date1904="1"/>',
  })
  const m = await fromWorkbook(bytes)
  assert.deepEqual(tree(m.roots), ['sail / Sail', 'crew-ship / Sail / Crew & ship'])
  assert.equal(m.roots[0].children[0].Reviewed, '1904-01-01')
})

test('a file that is not a workbook gives a clear error', async () => {
  const old = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0])
  await assert.rejects(fromWorkbook(old), fails('old-workbook'))
  await assert.rejects(fromWorkbook(text('Domain;Capability')), fails('not-a-workbook'))
  await assert.rejects(fromWorkbook(await writeZip([{ name: 'a', data: 'b' }])), fails('not-a-workbook'))
  await assert.rejects(
    fromWorkbook(await workbook('<worksheet><sheetData/></worksheet>')),
    fails('empty-table'),
  )
  // A cell far away from the list is an accident, and costs no memory.
  const far = await workbook(
    '<worksheet><sheetData><row r="1048576"><c r="XFD1048576"><v>1</v></c></row></sheetData></worksheet>',
  )
  assert.deepEqual((await readWorkbook(far))[0].rows, [])
})

test('a small file cannot make a sheet that fills the memory', async () => {
  const row = (r, column) => `<row r="${r}"><c r="${column}${r}" t="str"><v>x</v></c></row>`
  const lines = (n, column) => Array.from({ length: n }, (_, i) => row(i + 1, column(i))).join('')
  const sheet = (rows, rest = '') => `<worksheet><sheetData>${rows}</sheetData>${rest}</worksheet>`
  // One cell far to the right in each row.
  const wide = await workbook(sheet(lines(25_000, () => 'ALL')))
  assert.ok(wide.length < 400_000)
  await assert.rejects(fromWorkbook(wide), fails('too-large'))
  // Many merged cells, one over the other.
  const merges = '<mergeCell ref="A2:A60000"/>'.repeat(500)
  const deep = sheet(
    lines(60_000, () => 'A'),
    `<mergeCells>${merges}</mergeCells>`,
  )
  await assert.rejects(fromWorkbook(await workbook(deep)), fails('too-large'))
})

test('levels as columns keep all five levels, all ids and branches of different depth', () => {
  const m = fromTable(
    parseTable(
      [
        'ID;L1;L2;L3;L4;L5;Level;Path;Maturity',
        '1;Pay;;;;;1;Pay;',
        '1.1;Pay;Cards;;;;2;Pay / Cards;3',
        '1.1.1;Pay;Cards;Issue;;;3;Pay / Cards / Issue;',
        '1.1.1.1;Pay;Cards;Issue;Print;;4;Pay / Cards / Issue / Print;2',
        '1.1.1.1.1;Pay;Cards;Issue;Print;Cut;5;Pay / Cards / Issue / Print / Cut;2',
        '1.1.1.1.2;Pay;Cards;Issue;Print;Cut;5;Pay / Cards / Issue / Print / Cut;4',
        '1.2;Pay;Cash;;;;2;Pay / Cash;4',
        '1.2;Pay;Cheque;;;;2;Pay / Cheque;4',
      ].join('\n'),
    ),
  )
  assert.deepEqual(tree(m.roots), [
    '1 / Pay',
    '1.1 / Pay / Cards',
    '1.1.1 / Pay / Cards / Issue',
    '1.1.1.1 / Pay / Cards / Issue / Print',
    '1.1.1.1.1 / Pay / Cards / Issue / Print / Cut',
    '1.1.1.1.2 / Pay / Cards / Issue / Print / Cut',
    '1.2 / Pay / Cash',
    '1.2-2 / Pay / Cheque',
  ])
  const atlas = createAtlas(m)
  assert.deepEqual([...atlas.measures.keys()], ['Maturity'], 'Level and Path only repeat the tree')
  assert.match(atlas.issues[0].message, /Two rows have the ID 1\.2\. CapViz uses 1\.2-2 for Cheque/)
})

test('a model goes to Excel and back', async () => {
  for (const name of ['retail-bank.json', 'city-hospital.json', 'small-city.json']) {
    const before = createAtlas(model(name))
    const bytes = await toWorkbookBytes(before, { date: day })
    assert.deepEqual(bytes, await toWorkbookBytes(model(name), { date: day }), 'The same bytes each time')
    const sheets = await readWorkbook(bytes)
    const count = before.nodes.length
    assert.equal(sheets[0].rows.length, count + 1, 'One row for each capability')
    const after = createAtlas(await fromWorkbook(bytes))
    assert.deepEqual(after.issues, [])
    assert.equal(after.name, before.name)
    assert.equal(after.source, before.source)
    const nodes = (a) => a.nodes.map((n) => [n.id, n.name, n.short, n.description, n.depth, n.parent?.id])
    assert.deepEqual(nodes(after), nodes(before), name)
    assert.deepEqual([...after.measures.keys()], [...before.measures.keys()])
    for (const [id, m] of before.measures) {
      const n = after.measures.get(id)
      assert.deepEqual(
        [n.label, n.type, n.role, n.unit, n.domain, n.aggregate],
        [m.label, m.type, m.role, m.unit, m.domain, m.aggregate],
      )
      for (const node of before.nodes) {
        const [a, b] = [after.value(id, after.find(node.id)), before.value(id, node)]
        // A date in Excel always has a day.
        assert.deepEqual(
          m.type === 'date' ? String(a).slice(0, 7) : a,
          m.type === 'date' ? String(b).slice(0, 7) : b,
          id,
        )
      }
    }
    const links = (a) => a.links.map((l) => [l.from.id, l.to.id, l.delay, l.weight, l.kind])
    assert.deepEqual(links(after), links(before))
    for (const [id, set] of before.sets) {
      const s = after.sets.get(id)
      assert.deepEqual([s.label, s.role, s.layers], [set.label, set.role, set.layers])
      for (const item of set.items) {
        const other = s.items.find((i) => i.id === item.id)
        const facts = (i) => [i.name, i.layer, i.state, i.start, i.end, i.color, i.nodes.map((n) => n.id)]
        assert.deepEqual(facts(other), facts(item))
        if (set.role === 'journeys')
          assert.deepEqual(
            other.steps.map((x) => [x.node.id, x.start, x.end]),
            item.steps.map((x) => [x.node.id, x.start, x.end]),
          )
      }
    }
  }
})

test('a workbook keeps words that a program could take for something else', async () => {
  const roots = [
    {
      id: '1.10',
      name: '=1+1',
      note: '_x0041_ <b> & "c"',
      kind: '007',
      children: [{ id: '1.10.1', name: ' Æ; ø ', kind: '1.0' }],
    },
  ]
  const bytes = await toWorkbookBytes({ name: 'A', roots, measures: { kind: { type: 'category' } } })
  const back = await fromWorkbook(bytes)
  assert.deepEqual(tree(back.roots), ['1.10 / =1+1', '1.10.1 / =1+1 / Æ; ø'])
  assert.equal(back.roots[0].note, '_x0041_ <b> & "c"')
  assert.equal(back.roots[0].kind, '007')
  assert.doesNotMatch(await read(readZip(bytes), 'xl/worksheets/sheet1.xml'), /<f>/)
})

test('a change in Excel comes back: a new row, a new value and a new link', async () => {
  const sheets = await readWorkbook(await toWorkbookBytes(model('retail-bank.json')))
  const [main] = sheets
  const [head, ...rows] = main.rows
  const row = rows.find((r) => r[0] === 'market-research')
  row[head.indexOf('Maturity (1-5)')] = '5'
  main.rows.push(['', '', 'Customer and market', 'Market insight', 'Trend Watching'])
  sheets.find((s) => s.name === 'Links').rows.push(['', 'Trend Watching', 'market-research', '', '3'])
  const atlas = createAtlas(await fromWorkbook(sheets))
  const own = atlas.nodes.find((n) => n.name === 'Trend Watching')
  assert.equal(own.parent.id, 'market-insight')
  assert.equal(atlas.value('maturity', atlas.find('market-research')), 5)
  assert.ok(atlas.links.some((l) => l.from === own && l.to.id === 'market-research' && l.delay === 3))
})

test('links on a sheet of their own find a name that two domains have', async () => {
  const sheets = (links) => [
    {
      name: 'Map',
      rows: [
        ['Domain', 'Capability'],
        ['Pay', 'Reporting'],
        ['Pay', 'Cards'],
        ['Risk', 'Reporting'],
        ['Risk', 'Fraud'],
      ],
    },
    { name: 'Links', rows: [['From', 'To'], ...links] },
  ]
  const read = async (links) => createAtlas(await fromWorkbook(sheets(links), { sheet: 'Map' }))
  const near = await read([
    ['Reporting', 'Fraud'],
    ['Reporting', 'Cards'],
  ])
  assert.deepEqual(
    near.links.map((l) => [l.from.id, l.to.id]),
    [
      ['risk-reporting', 'fraud'],
      ['reporting', 'cards'],
    ],
  )
  assert.deepEqual(
    near.issues.map((i) => i.code),
    ['ambiguous-name'],
  )
  const clear = await read([['Pay / Reporting', 'Fraud']])
  assert.deepEqual([clear.links[0].from.id, clear.issues.length], ['reporting', 0])
})

test('a workbook with 3,300 capabilities in five levels loads in less than two seconds', async () => {
  const roots = Array.from({ length: 12 }, (_, a) => ({
    id: String(a + 1),
    name: 'Domain ' + (a + 1),
    children: Array.from({ length: 7 }, (_, b) => ({
      id: [a + 1, b + 1].join('.'),
      name: 'Area ' + (b + 1),
      children: Array.from({ length: 5 }, (_, c) => ({
        id: [a + 1, b + 1, c + 1].join('.'),
        name: 'Group ' + (c + 1),
        // Some branches stop here.
        ...(c === 4
          ? { maturity: 3, cost: 1 }
          : {
              children: Array.from({ length: 4 }, (_, d) => ({
                id: [a + 1, b + 1, c + 1, d + 1].join('.'),
                name: 'Part ' + (d + 1),
                ...(d === 3
                  ? { maturity: 2, cost: 2 }
                  : {
                      children: [1, 2].map((e) => ({
                        id: [a + 1, b + 1, c + 1, d + 1, e].join('.'),
                        name: 'Task ' + e,
                        maturity: e,
                        cost: e / 10,
                      })),
                    }),
              })),
            }),
      })),
    })),
  }))
  const before = tree(roots)
  assert.ok(before.length > 3300)
  const bytes = await toWorkbookBytes({ name: 'Large', roots })
  const start = performance.now()
  const back = await fromWorkbook(bytes)
  createAtlas(back)
  assert.ok(performance.now() - start < 2000)
  assert.deepEqual(tree(back.roots), before)
})

// ArchiMate ---------------------------------------------------------------------------------------

test('the exchange format of ArchiMate becomes a model, and its faults become notes', async () => {
  const m = await fromArchimate(file('harbour-exchange.xml'))
  assert.equal(m.name, 'Harbour Ferries')
  assert.deepEqual(tree(m.roots), [
    'c-sail / Sail',
    'c-plan / Sail / Timetable Planning',
    'c-crew / Sail / Crew Rostering',
    'c-sell / Sell',
    'c-book / Sell / Booking',
    'c-fare / Sell / Fare Management',
  ])
  const atlas = createAtlas(m)
  assert.deepEqual(
    atlas.issues.map((i) => i.code),
    ['two-parents', 'parent-loop'],
  )
  assert.equal(atlas.value('Maturity', atlas.find('c-crew')), 2)
  assert.equal(atlas.measures.get('Yearly cost').unit, 'million euro')
  // The flow goes through a junction to two capabilities.
  assert.deepEqual(
    atlas.links.map((l) => [l.from.id, l.to.id, l.kind]),
    [
      ['c-fare', 'c-book', 'serving'],
      ['c-plan', 'c-crew', 'flow'],
      ['c-plan', 'c-book', 'flow'],
    ],
  )
  const systems = atlas.sets.get('systems')
  assert.deepEqual(
    systems.items.map((i) => [i.name, i.layer, i.nodes.map((n) => n.id).join()]),
    [
      ['Web shop', 'Applications', 'c-book'],
      ['Ticket order', 'Application services', 'c-book'],
      ['Database', 'Platforms', 'c-plan'],
      ['Server room', 'Infrastructure', 'c-plan'],
    ],
  )
  const [trip] = atlas.sets.get('journeys').items
  assert.deepEqual(
    trip.data.stages.map((s) => s.name),
    ['Find a ferry', 'Buy a ticket', 'Go on board'],
    'The arrows give the order',
  )
  assert.equal(atlas.sets.get('programmes').items[0].data.start, '2027-01-15')
  assert.deepEqual(
    tree((await fromArchimate(file('harbour-exchange.xml'), { language: 'da' })).roots)[1],
    'c-plan / Sejle / Køreplan',
  )
})

test('a file of Archi becomes a model, also when it is a ZIP file', async () => {
  const m = await fromArchimate(file('harbour.archimate'))
  assert.deepEqual(tree(m.roots), [
    'group-1 / Sail',
    'c-plan / Sail / Timetable Planning',
    'c-crew / Sail / Crew Rostering',
    'group-2 / Sell',
    'c-book / Sell / Booking',
    'c-none / Sell / (no name)',
  ])
  assert.deepEqual(m.links, [{ from: 'c-plan', to: 'c-crew', kind: 'serving', delay: 48 }])
  assert.deepEqual(
    m.issues.map((i) => i.code),
    ['no-name', 'tree-from-folder'],
  )
  const zip = await writeZip([
    { name: 'images/a.png', data: 'x' },
    { name: 'model.xml', data: file('harbour.archimate') },
  ])
  assert.deepEqual(await fromArchimate(zip), m)
  assert.equal((await openFile(zip)).kind, 'archimate')
})

test('capabilities in a circle keep all their names', async () => {
  const names = ['a', 'b', 'c', 'd']
  const xml = `<model xmlns:xsi="i"><elements>${names.map((n) => `<element identifier="${n}" xsi:type="Capability"><name>${n}</name></element>`).join('')}</elements><relationships>${names.map((n, i) => `<relationship identifier="r${i}" xsi:type="Composition" source="${n}" target="${names[(i + 1) % 4]}"/>`).join('')}</relationships></model>`
  const m = await fromArchimate(xml)
  assert.equal(tree(m.roots).length, 4)
  assert.equal(m.issues[0].code, 'parent-loop')
  await assert.rejects(fromArchimate('<html/>'), fails('not-archimate'))
  await assert.rejects(
    fromArchimate('<model><elements/><relationships/></model>'),
    fails('no-capabilities'),
  )
})

test('a file tells itself what it is', async () => {
  const kind = async (f, options) => (await openFile(f, options)).kind
  assert.equal(await kind(file('harbour.xlsx')), 'workbook')
  assert.equal(await kind(new Blob([file('harbour-exchange.xml')])), 'archimate')
  assert.equal(await kind(text('\uFEFFDomain;Capability\nSail;Fleet')), 'table')
  assert.equal(await kind('[{"id":"a","name":"A"}]'), 'json')
  const opened = await openFile(file('harbour.xlsx'))
  assert.equal(opened.sheet, 'Capabilities')
  assert.equal(opened.sheets.length, 3)
  await assert.rejects(openFile('{"roots": ['), fails('invalid-json'))
  await assert.rejects(openFile(new Uint8Array()), fails('empty-file'))
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]
  await assert.rejects(openFile(new Uint8Array(png)), fails('unknown-file'))
  await assert.rejects(openFile(text('%PDF-1.7\n1 0 obj')), fails('unknown-file'))
  // A table in UTF-16 has zeros in it, and it is text.
  const wide = new Uint8Array([
    0xff,
    0xfe,
    ...[...'Capability\nFleet'].flatMap((c) => [c.charCodeAt(0), 0]),
  ])
  assert.equal(await kind(wide), 'table')
})

// PowerPoint --------------------------------------------------------------------------------------

/** All parts of a file, after a check of the types and the relations. */
async function parts(bytes) {
  const zip = readZip(bytes)
  const xml = new Map()
  for (const name of zip.keys())
    if (/\.(xml|rels|svg)$/.test(name)) xml.set(name, parseXml(await read(zip, name)))
  const types = xml.get('[Content_Types].xml')
  const known = new Set(childrenOf(types, 'Override').map((o) => o.attrs.PartName))
  const endings = new Set(childrenOf(types, 'Default').map((d) => d.attrs.Extension))
  for (const part of known) assert.ok(zip.has(part.slice(1)), part)
  for (const name of zip.keys()) {
    const ending = name.split('.').pop()
    assert.ok(
      name === '[Content_Types].xml' || (ending === 'xml' ? known.has('/' + name) : endings.has(ending)),
      name,
    )
    if (!name.endsWith('.rels')) continue
    const from = name.replace(/_rels\/[^/]+$/, '')
    for (const r of childrenOf(xml.get(name), 'Relationship')) {
      const target = r.attrs.Target.startsWith('/') ? r.attrs.Target : '/' + from + r.attrs.Target
      assert.ok(zip.has(new URL(target, 'http://x').pathname.slice(1)), name + ' to ' + r.attrs.Target)
    }
  }
  return { zip, xml }
}
const all = (node, name, out = []) => {
  if (node.name === name) out.push(node)
  node.children.forEach((c) => all(c, name, out))
  return out
}
const wordsOf = (node) =>
  all(node, 'p')
    .map((p) =>
      all(p, 't')
        .map((t) => t.text)
        .join(''),
    )
    .filter(Boolean)

test('a slide has its title, its findings, its notes and a picture with a description', async () => {
  const scene = draw(model('retail-bank.json'), 'iris', slideSize)
  const png = (svg, width, height) => {
    assert.match(svg, /^<svg xmlns/)
    assert.ok(width > 1500 && Math.abs(width / height - slideSize.width / slideSize.height) < 0.01)
    return new Uint8Array([137, 80, 78, 71])
  }
  const options = { png, date: day }
  const bytes = await toPptxBytes({ scene, source: 'A source & more' }, options)
  assert.deepEqual(bytes, await toPptxBytes({ scene, source: 'A source & more' }, options))
  const { zip, xml } = await parts(bytes)
  const slide = xml.get('ppt/slides/slide1.xml')
  const said = wordsOf(slide)
  assert.ok(said.includes(scene.view.question))
  for (const f of scene.findings) assert.ok(said.includes(f.text))
  assert.ok(said.includes('A source & more'))
  const [picture] = all(slide, 'pic')
  assert.equal(all(picture, 'cNvPr')[0].attrs.descr, scene.description)
  assert.equal(all(picture, 'svgBlip').length, 1)
  assert.ok(zip.has('ppt/media/image1.svg') && zip.has('ppt/media/image1.png'))
  assert.match(wordsOf(xml.get('ppt/notesSlides/notesSlide1.xml')).join(' '), /How to read it/)
  const ids = all(slide, 'cNvPr').map((c) => c.attrs.id)
  assert.equal(new Set(ids).size, ids.length)
  const blob = await toPptx(scene, options)
  assert.match(blob.type, /presentationml/)
  await assert.rejects(toPptxBytes([]), RangeError)
  await assert.rejects(toPptxBytes(scene, { picture: 'svg' }), /png/)
})

test('in Node, a deck has shapes and texts that a person can edit', async () => {
  const bank = model('retail-bank.json')
  const steps = []
  const bytes = await toDeckBytes(bank, { date: day, onProgress: (...s) => steps.push(s) })
  const { zip, xml } = await parts(bytes)
  const slides = [...zip.keys()].filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
  // The map of the bank shows its groups, so each domain has a slide of its own with all its capabilities.
  assert.equal(slides.length, views.length + 1 + 8)
  assert.ok(![...zip.keys()].some((n) => n.startsWith('ppt/media')))
  assert.deepEqual(wordsOf(xml.get(slides[0])).slice(0, 2), [
    'Retail bank',
    '87 capabilities in 8 domains, seen in ' + views.length + ' ways',
  ])
  const map = xml.get('ppt/slides/slide6.xml')
  const names = all(map, 'cNvPr').map((c) => c.attrs.name)
  assert.ok(names.includes('Payment processing'), 'The list of shapes has the names of the capabilities')
  assert.ok(steps.every(([done, total], i) => done <= total && (!i || done >= steps[i - 1][0])))
  // No shape goes over the edge of the picture. PowerPoint does not cut it there.
  const edge = { left: 457200, right: 457200 + 12.33 * 914400, top: 1.36 * 914400, bottom: 6.87 * 914400 }
  for (const name of slides.slice(1))
    for (const shape of all(xml.get(name), 'sp').filter(
      (s) => !all(s, 'ph').length && !all(s, 'txBody').length,
    )) {
      const [off, ext] = ['off', 'ext'].map((t) => all(shape, t)[0].attrs)
      const [x, y, w, h] = [off.x, off.y, ext.cx, ext.cy].map(Number)
      const room = 20000
      assert.ok(
        x >= edge.left - room && x + w <= edge.right + room,
        name + ' ' + all(shape, 'cNvPr')[0].attrs.name,
      )
      assert.ok(
        y >= edge.top - room && y + h <= edge.bottom + room,
        name + ' ' + all(shape, 'cNvPr')[0].attrs.name,
      )
    }
})

test('a poster, a file and a slide say which part and which level they show', async () => {
  const atlas = createAtlas(model('universal-bank.json'))
  const small = createAtlas(model('retail-bank.json'))
  const said = (scene) => [...toSvg(scene).matchAll(/>([^<]* at (?:level|the)[^<]*)</g)].map((m) => m[1])
  const poster = draw(atlas, 'map', { frame: 'poster', width: 1000, height: 660 })
  const { level } = poster.atlas.options
  const line = `${poster.atlas.leaves.length} capabilities at level ${level} of 5`
  assert.ok(said(poster).includes(line), said(poster).join('\n'))
  assert.ok(said(draw(atlas, 'map', { level: true, width: 1000, height: 600 })).includes(line))
  // On a page, the text around the picture says it, so the picture does not.
  assert.ok(!said(draw(atlas, 'map', { width: 1000, height: 600 })).includes(line))
  // The complete model needs no line, and an opened part has its name.
  const full = { width: 1200, height: 800, level: true }
  assert.equal(toSvg(draw(small, 'map', full)), toSvg(draw(small, 'map', { ...full, level: false })))
  assert.match(
    toSvg(draw(small, 'map', { ...full, focus: 'operations' })),
    />Banking operations: 12 capabilities</,
  )
  const { xml } = await parts(await toPptxBytes(drawSlide(atlas, 'map'), { date: day }))
  assert.ok(wordsOf(xml.get('ppt/slides/slide1.xml')).includes('Capability map. Level 1 of 5'))
})

test('each slide of a deck can have the words of the user', async () => {
  const bytes = await toDeckBytes(model('retail-bank.json'), {
    date: day,
    views: ['map', 'outage'],
    parts: false,
    cover: { title: 'Where we are', subtitle: 'For the board' },
    title: (view) => (view.id === 'map' ? 'We do 87 things' : undefined),
    findings: (view) => (view.id === 'map' ? ['Payments is strong'] : undefined),
  })
  const { xml } = await parts(bytes)
  const words = (n) => wordsOf(xml.get(`ppt/slides/slide${n}.xml`))
  assert.deepEqual(words(1).slice(0, 2), ['Where we are', 'For the board'])
  assert.ok(words(2).includes('We do 87 things') && words(2).includes('Payments is strong'))
  assert.ok(!words(2).includes('Where does each capability live?'))
  assert.ok(words(3).includes('What happens, hour by hour, when this stops?'))
  // The notes have the words too, and no instructions for a live page.
  const notes = (n) => wordsOf(xml.get(`ppt/notesSlides/notesSlide${n}.xml`)).join(' ')
  assert.match(notes(2), /What it says: Payments is strong\./)
  assert.doesNotMatch(notes(3), /Select a name/)
})

test('a large model makes a deck by level, with one slide for each domain', async () => {
  const domain = (a) => ({
    id: 'd' + a,
    name: 'Domain ' + a,
    children: Array.from({ length: 6 }, (_, b) => ({
      id: ['d' + a, b].join('.'),
      name: 'Area ' + a + b,
      children: Array.from({ length: 6 }, (_, c) => ({
        id: ['d' + a, b, c].join('.'),
        name: 'Group ' + a + b + c,
        children: Array.from({ length: 7 }, (_, d) => ({
          id: ['d' + a, b, c, d].join('.'),
          name: 'Task ' + a + b + c + d,
        })),
      })),
    })),
  })
  const large = { name: 'Large', roots: Array.from({ length: 8 }, (_, a) => domain(a)) }
  const { zip, xml } = await parts(await toDeckBytes(large, { views: ['map', 'wordmap'] }))
  const slides = [...zip.keys()].filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
  assert.equal(slides.length, 1 + 1 + 8 + 1, 'A first slide, the overview, eight domains, and the word map')
  assert.match(wordsOf(xml.get(slides[0])).join(' '), /2,360 capabilities in 8 domains and 4 levels/)
  assert.ok(wordsOf(xml.get(slides[1])).includes('Capability map, Large. Level 2 of 4'))
  assert.ok(
    wordsOf(xml.get(slides[1])).includes(
      'The model has 2,360 capabilities on 4 levels. This picture shows 48 capabilities at level 2.',
    ),
  )
  const inside = wordsOf(xml.get(slides[2]))
  assert.ok(inside.includes('What is inside Domain 0?'))
  assert.ok(inside.includes('Capability map, Large. Level 3 of 4'))
  assert.ok(
    inside.some((t) =>
      t.startsWith(
        'Domain 0 has 294 capabilities on 3 levels. This picture shows 36 capabilities at level 3.',
      ),
    ),
  )
  for (const name of slides) assert.ok(wordsOf(xml.get(name)).length < 150, 'No slide has all the names')
  // The overview goes to each domain, and each domain goes back.
  assert.equal(all(xml.get(slides[1]), 'hlinkClick').length, 8)
  const back = childrenOf(xml.get('ppt/slides/_rels/slide3.xml.rels'), 'Relationship').map(
    (r) => r.attrs.Target,
  )
  assert.ok(back.includes('slide2.xml'))
})

test('a plain drawing uses only the parts of SVG that Office knows', async () => {
  const bank = createAtlas(model('retail-bank.json'))
  for (const view of views) {
    const svg = await toPlainSvg(draw(bank, view, slideSize))
    const root = parseXml(svg)
    const tags = new Set()
    const visit = (n) => {
      tags.add(n.name)
      for (const [k, v] of Object.entries(n.attrs)) {
        assert.ok(!/^(class|style|filter|clip-path|mask|paint-order)$/.test(k), view.id + ' ' + k)
        assert.ok(!/NaN|undefined|Infinity|var\(/.test(v), view.id + ' ' + k + '=' + v)
      }
      n.children.forEach(visit)
    }
    visit(root)
    assert.deepEqual(
      [...tags].filter(
        (t) =>
          !['svg', 'g', 'rect', 'circle', 'ellipse', 'path', 'text', 'tspan'].includes(t) &&
          !['defs', 'linearGradient', 'stop'].includes(t),
      ),
      [],
      view.id,
    )
  }
})

test('paths and clips have the correct geometry', () => {
  assert.deepEqual(readPath('m1 2 3 4h1v-1z'), [['M', 1, 2], ['L', 4, 6], ['L', 5, 6], ['L', 5, 5], ['Z']])
  const arc = readPath('M10 0A10 10 0 0110-10').pop()
  assert.deepEqual(arc.slice(-2), [10, -10])
  const frame = { x: 0, y: 0, width: 10, height: 10 }
  const ink = { color: '000000', alpha: 1 }
  const square = { type: 'rect', x: -5, y: 2, width: 10, height: 4, r: 0 }
  const [cut] = clip({ kind: 'shape', form: square, fill: ink }, frame)
  const xs = cut.form.path.flatMap((s) => (s[0] === 'Z' ? [] : [s[1]]))
  assert.deepEqual([Math.min(...xs), Math.max(...xs)], [0, 5])
  const stroke = { ...ink, width: 1, cap: 'flat', join: 'miter' }
  const [line] = clip({ kind: 'shape', form: { type: 'path', path: readPath('M-5 5H15') }, stroke }, frame)
  assert.deepEqual(line.form.path, [
    ['M', 0, 5],
    ['L', 10, 5],
  ])
  assert.deepEqual(clip({ kind: 'shape', form: { ...square, x: 20 }, fill: ink }, frame), [])
})

test('a clip of any form keeps the inside of a shape, with its holes', () => {
  const ink = { color: '000000', alpha: 1 }
  const area = (path) => {
    let sum = 0,
      from,
      x,
      y
    for (const s of path) {
      if (s[0] === 'M') from = [s[1], s[2]]
      const [a, b] = s[0] === 'Z' ? from : [s[1], s[2]]
      if (s[0] !== 'M') sum += (x * b - a * y) / 2
      ;[x, y] = [a, b]
    }
    return Math.abs(sum)
  }
  const near = (a, b, text) => assert.ok(Math.abs(a - b) < 0.02, text + ': ' + a + ' and not ' + b)
  const form = (d) => ({ type: 'path', path: readPath(d) })
  const shape = (d) => ({ kind: 'shape', form: form(d), fill: ink })
  const triangle = windowOf([form('M0 0H20L0 20z')])
  const part = (d, w = triangle) => cut(shape(d), w).reduce((sum, s) => sum + area(s.form.path), 0)
  near(part('M0 0H10V10H0z'), 100, 'inside, with a common border')
  near(part('M-5 -5H40V40H-5z'), 200, 'the shape is all around the area')
  near(part('M10 0H30V20H10z'), 50, 'one corner is cut')
  near(part('M0 30H10V40H0z'), 0, 'outside')
  // A comb with three teeth goes in and out of the area.
  near(part('M-9 1H5V3H-5V5H5V7H-5V9H5V11H-9z'), 3 * 10, 'three separate parts')
  const ring = windowOf([form('M0 0H20V20H0zM5 5V15H15V5z')])
  near(part('M-1 -1H21V21H-1z', ring), 300, 'a hole in the area')
  near(
    part('M0 0H20V20H0zM8 8V12H12V8z', windowOf([form('M0 0H10V20H0z')])),
    200 - 8,
    'a hole in the shape',
  )
  const line = {
    ...shape('M-5 5H40'),
    fill: undefined,
    stroke: { ...ink, width: 1, cap: 'flat', join: 'miter' },
  }
  const [inside] = cut(line, triangle)
  near(inside.form.path[0][1], 0, 'the start of a line')
  near(inside.form.path.at(-1)[1], 15, 'the end of a line')
})

test('the slides keep the light, the edges and the letters of each view', async () => {
  const bank = createAtlas(model('retail-bank.json'))
  const plain = (view) => toPlainSvg(draw(bank, view, { ...slideSize, fonts: systemFonts }))
  const native = (view) =>
    toShapes(draw(bank, view, { ...slideSize, fonts: systemFonts }), {
      x: 0,
      y: 0,
      scale: 9000,
      id: 10,
      names: new Map(),
      title: 'Picture',
      description: '',
    }).xml
  // The sunlight in the water becomes weaker, down to nothing.
  const beam = parseXml(await plain('iceberg'))
  const stops = all(beam, 'stop').map((s) => Number(s.attrs['stop-opacity'] ?? 1))
  assert.ok(stops.includes(0) && stops.some((v) => v > 0 && v < 0.3), 'a gradient keeps its strength')
  assert.match(native('iceberg'), /<a:gradFill[^>]*><a:gsLst>.*?<a:alpha val="0"\/>.*?<a:lin ang="5400000"/)
  // The texture of the plate is not a black surface.
  assert.doesNotMatch(await plain('clockwork'), /fill="#000000"/)
  assert.match(await plain('clockwork'), /fill-rule="evenodd"/)
  // On the board, each letter stands on its own flap. In PowerPoint, the name stays one text.
  const board = all(parseXml(await plain('arrivals')), 'text')
  assert.ok(board.filter((t) => [...t.text].length === 1).length > 100)
  const words = [...native('arrivals').matchAll(/<p:txBody>.*?<\/p:txBody>/g)].map(([w]) =>
    [...w.matchAll(/<a:t>(.*?)<\/a:t>/g)].map((m) => m[1]).join(''),
  )
  assert.ok(words.includes('Product strategy'), 'a name is one text')
})

test('a long question gets a smaller title, so it stays on one line', async () => {
  const bank = createAtlas(model('retail-bank.json'))
  const { xml } = await parts(await toDeckBytes(bank, { views: ['constellations', 'map'] }))
  const size = (n) => {
    const [title] = all(xml.get('ppt/slides/slide' + n + '.xml'), 'sp').filter((sp) =>
      all(sp, 'ph').some((ph) => ph.attrs.type === 'title'),
    )
    return all(title, 'rPr')[0].attrs.sz
  }
  assert.ok(Number(size(2)) < 2800)
  assert.equal(size(3), undefined)
})
