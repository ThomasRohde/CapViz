import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { createAtlas, draw, toPptxBytes } from '../dist/capviz.js'
import { templateLook } from '../dist/office/company.js'
import { linesOf } from '../dist/office/measure.js'
import { childOf, childrenOf, parseXml, xmlText } from '../dist/office/xml.js'
import { readZip, writeZip } from '../dist/office/zip.js'
import { json } from './samples.mjs'

// `python3 tests/files/templates.py` makes these files. Each company in them is invented.
const folder = new URL('files/templates/', import.meta.url)
const templates = new Map(
  readdirSync(folder).map((f) => [
    f.replace(/\.\w+$/, ''),
    new Uint8Array(readFileSync(new URL(f, folder))),
  ]),
)
const bank = createAtlas(json('retail-bank'))
const inch = 914400
const views = ['relief', 'balance', 'iris', 'patchwork']
const long = '11 of 87 capabilities are at their target now, and Know your customer has the largest gap'

/** All parts of a file by their name, and those with XML as a tree. */
async function open(bytes) {
  const zip = readZip(bytes)
  const xml = new Map()
  const text = new Map()
  for (const [name, entry] of zip) {
    const data = await entry.read()
    text.set(name, Buffer.from(data).toString('latin1'))
    if (/\.(xml|rels)$/.test(name)) xml.set(name, parseXml(xmlText(data)))
  }
  return { zip, xml, text }
}
const all = (node, name, out = []) => {
  if (node.name === name) out.push(node)
  node.children.forEach((c) => all(c, name, out))
  return out
}
const words = (node) =>
  all(node, 't')
    .map((t) => t.text)
    .join('')
const folderOf = (name) => name.replace(/[^/]*$/, '')
const relsOf = (name) => folderOf(name) + '_rels/' + name.replace(/^.*\//, '') + '.rels'
/** The links of a part: the id, the last word of the type, and the name of the other part. */
const linksOf = ({ xml }, name) =>
  (xml.get(relsOf(name))?.children ?? []).map((r) => ({
    id: r.attrs.Id,
    type: r.attrs.Type.replace(/^.*\//, ''),
    outside: r.attrs.TargetMode === 'External',
    part: decodeURIComponent(new URL(r.attrs.Target, 'http://x/' + name).pathname.slice(1)),
  }))

const made = new Map()
/** A deck of the bank in a template: a cover, the answer on one page, and four pictures. */
async function deck(name, options = {}, key = name) {
  if (made.has(key)) return made.get(key)
  const template = templates.get(name)
  const look = await templateLook(template)
  const scenes = views.map((v) => draw(bank, v, { ...look.picture, theme: look.theme }))
  const bytes = await toPptxBytes(
    [
      {
        id: 'answer',
        title: 'The answer on one page',
        label: 'Where should we invest?',
        points: scenes.map((s, i) => ({ text: s.findings[0].text, more: s.view.question, to: 'v' + i })),
        source: bank.source,
        section: 'The answer',
        notes: 'Say the first sentence.',
      },
      ...scenes.map((scene, i) => ({
        scene,
        id: 'v' + i,
        title: i ? scene.view.question : long,
        source: bank.source,
        section: 'The pictures',
        links: [{ to: 'answer', label: 'Back to the answer' }],
      })),
    ],
    {
      template,
      date: new Date('2026-12-25T00:00:00Z'),
      cover: {
        title: 'Where should we invest?',
        subtitle: 'Retail bank: where the money goes',
        note: bank.source,
      },
      ...options,
    },
  )
  const out = { bytes, look, scenes, ...(await open(bytes)) }
  made.set(key, out)
  return out
}

/** The order of the children in the schema of PresentationML. PowerPoint repairs a file with another order. */
const order = {
  presentation:
    'sldMasterIdLst notesMasterIdLst handoutMasterIdLst sldIdLst sldSz notesSz smartTags embeddedFontLst custShowLst photoAlbum custDataLst kinsoku defaultTextStyle modifyVerifier extLst',
  sld: 'cSld clrMapOvr transition timing extLst',
  cSld: 'bg spTree custDataLst controls extLst',
  sp: 'nvSpPr spPr style txBody extLst',
  pic: 'nvPicPr blipFill spPr style extLst',
  spPr: 'xfrm custGeom prstGeom noFill solidFill gradFill blipFill pattFill grpFill ln effectLst effectDag scene3d sp3d extLst',
  txBody: 'bodyPr lstStyle p',
  p: 'pPr r br fld endParaRPr',
  pPr: 'lnSpc spcBef spcAft buClrTx buClr buSzTx buSzPct buSzPts buFontTx buFont buNone buAutoNum buChar buBlip tabLst defRPr extLst',
  rPr: 'ln noFill solidFill gradFill blipFill pattFill grpFill effectLst effectDag highlight uLnTx uLn uFillTx uFill latin ea cs sym hlinkClick hlinkMouseOver rtl extLst',
}
/** The elements that can stand in any order between the others. */
const free = { p: ['r', 'br', 'fld'] }
function inOrder(node, where) {
  const list = order[node.name]?.split(' ')
  if (list) {
    const loose = free[node.name] ?? []
    const at = node.children.map((c) => {
      assert.ok(list.includes(c.name), `${where}: ${c.name} in ${node.name}`)
      return loose.includes(c.name) ? list.indexOf(loose[0]) : list.indexOf(c.name)
    })
    at.forEach((n, i) => assert.ok(!i || n >= at[i - 1], `${where}: the order in ${node.name}`))
  }
  node.children.forEach((c) => inOrder(c, where))
}

function sound(file, where) {
  const { zip, xml, text } = file
  const types = xml.get('[Content_Types].xml')
  const own = childrenOf(types, 'Override').map((o) => [o.attrs.PartName.slice(1), o.attrs.ContentType])
  const endings = childrenOf(types, 'Default').map((d) => [
    d.attrs.Extension.toLowerCase(),
    d.attrs.ContentType,
  ])
  const once = (list, what) =>
    assert.equal(new Set(list).size, list.length, `${where}: twice in ${what}: ${list}`)
  once(
    [...zip.keys()].map((n) => n.toLowerCase()),
    'the names of the parts',
  )
  once(
    own.map(([n]) => n.toLowerCase()),
    'the types',
  )
  once(
    endings.map(([e]) => e),
    'the types of the endings',
  )
  const type = new Map(own)
  for (const [name] of own) assert.ok(zip.has(name), `${where}: a type for ${name}, which is not there`)
  const reached = new Set(['[Content_Types].xml'])
  for (const name of zip.keys()) {
    if (name === '[Content_Types].xml') continue
    if (!type.has(name)) type.set(name, new Map(endings).get(name.split('.').pop().toLowerCase()))
    assert.ok(type.get(name), `${where}: no type for ${name}`)
    if (!name.endsWith('.rels')) assert.notEqual(type.get(name), 'application/xml', `${where}: ${name}`)
    if (!name.endsWith('.rels')) continue
    reached.add(name)
    const from = name.replace(/_rels\/([^/]*)\.rels$/, '$1')
    assert.ok(!from || zip.has(from), `${where}: links of ${from}, which is not there`)
    const links = linksOf(file, from)
    once(
      links.map((l) => l.id),
      name,
    )
    for (const l of links.filter((l) => !l.outside)) {
      assert.ok(zip.has(l.part), `${where}: ${name} goes to ${l.part}, which is not there`)
      reached.add(l.part)
    }
    if (!from) continue
    const ids = new Set(links.map((l) => l.id))
    for (const [, id] of text.get(from).matchAll(/\br:(?:id|embed|link|pict)="([^"]+)"/g))
      assert.ok(ids.has(id), `${where}: ${from} uses ${id}, which is no link`)
  }
  for (const name of zip.keys()) assert.ok(reached.has(name), `${where}: nothing uses ${name}`)

  assert.equal(
    type.get('ppt/presentation.xml'),
    'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml',
  )
  const main = xml.get('ppt/presentation.xml')
  const slides = all(main, 'sldIdLst')[0].children.map((s) => Number(s.attrs.id))
  once(slides, 'the numbers of the slides')
  assert.ok(
    slides.every((id) => id >= 256 && id < 2 ** 31),
    where,
  )
  const sections = all(main, 'sectionLst').flatMap((l) => all(l, 'sldId').map((s) => Number(s.attrs.id)))
  assert.deepEqual(sections, slides, `${where}: the sections have each slide once`)
  const large = [...xml]
    .filter(([n]) => /^ppt\/slideMasters\/[^/]+\.xml$/.test(n))
    .flatMap(([, x]) => all(x, 'sldLayoutId'))
    .concat(all(main, 'sldMasterId'))
    .map((n) => Number(n.attrs.id))
  once(large, 'the numbers of the masters and the layouts')
  assert.ok(
    large.every((id) => id >= 2 ** 31),
    where,
  )
  inOrder(main, where)
  for (const [name, x] of xml) {
    if (!/^ppt\/(slides|notesSlides)\/[^/]+\.xml$/.test(name)) continue
    inOrder(x, where + ' ' + name)
    once(
      all(x, 'cNvPr').map((c) => c.attrs.id),
      name,
    )
    const kinds = linksOf(file, name).map((l) => l.type)
    const one = name.includes('notes') ? ['notesMaster', 'slide'] : ['slideLayout']
    for (const k of one) assert.equal(kinds.filter((t) => t === k).length, 1, `${where}: ${k} of ${name}`)
  }
  return type
}

const slidesOf = ({ xml }) =>
  [...xml.keys()]
    .filter((n) => /^ppt\/slides\/[^/]+\.xml$/.test(n))
    .sort((a, b) => a.length - b.length || (a < b ? -1 : 1))
const phOf = (sp) =>
  all(
    sp.children.find((c) => /^nv\w*Pr$/.test(c.name)),
    'ph',
  )[0]
const nameOf = (sp) => all(sp, 'cNvPr')[0].attrs.name
function spotOf(node) {
  const frame = node && childOf(childOf(node, 'spPr') ?? childOf(node, 'grpSpPr'), 'xfrm')
  if (!frame) return undefined
  const [off, ext] = ['off', 'ext'].map((n) => childOf(frame, n).attrs)
  return { x: off.x / inch, y: off.y / inch, width: ext.cx / inch, height: ext.cy / inch }
}
/** The place of a shape on its slide, also when it only has the one of the layout or the master. */
function placeOf(file, slide, shape) {
  const own = spotOf(shape)
  if (own) return own
  const { idx, type = 'obj' } = phOf(shape).attrs
  const layout = linksOf(file, slide).find((l) => l.type === 'slideLayout').part
  const master = linksOf(file, layout).find((l) => l.type === 'slideMaster').part
  const same = (sp) => {
    const ph = phOf(sp)?.attrs
    return (
      ph &&
      (type.toLowerCase().endsWith('title')
        ? /title/i.test(ph.type)
        : ph.idx === idx && (ph.type ?? 'obj') === type)
    )
  }
  const kind = /title/i.test(type) ? 'title' : /dt|ftr|sldNum/.test(type) ? type : 'body'
  const [near, far] = [layout, master].map((n) => all(file.xml.get(n), 'sp'))
  return spotOf(near.find(same)) ?? spotOf(far.find((sp) => phOf(sp)?.attrs.type === kind))
}
const apart = (a, b) =>
  a.x + a.width <= b.x + 0.01 ||
  b.x + b.width <= a.x + 0.01 ||
  a.y + a.height <= b.y + 0.01 ||
  b.y + b.height <= a.y + 0.01

test('each template gives a file that PowerPoint opens without a repair', async () => {
  assert.ok(templates.size >= 6)
  for (const name of templates.keys()) {
    const file = await deck(name)
    sound(file, name)
    assert.equal(slidesOf(file).length, 6, name)
    // Nothing of the old slides, their notes, their comments and their people comes with the template.
    for (const [part, text] of file.text)
      assert.ok(!text.includes('SECRET'), `${name}: old text in ${part}`)
    for (const part of file.zip.keys())
      assert.ok(
        !/comment|customXml|changesInfo|chart|embeddings\/Microsoft|media1\.mp4/i.test(part),
        name + ' ' + part,
      )
  }
})

test('the texts and the pictures are in the places of the company', async () => {
  // The parts of the design that a slide must not cover, in inches. They are the same numbers as in templates.py.
  const design = {
    logo: [
      { x: 11.4, y: 0.35, width: 1.5, height: 0.56 },
      { x: 0, y: 7.05, width: 13.334, height: 0.45 },
    ],
    left: [{ x: 0, y: 0, width: 3.2, height: 7.5 }],
    low: [{ x: 0.6, y: 5.8, width: 12.1, height: 0.02 }],
    one: [{ x: 0.4, y: 0.2, width: 1.8, height: 0.3 }],
    company: [
      { x: 11.6, y: 6.85, width: 1.2, height: 0.5 },
      { x: 0.5, y: 6.7, width: 12.33, height: 0.015 },
    ],
  }
  for (const name of templates.keys()) {
    const file = await deck(name)
    const size = childOf(file.xml.get('ppt/presentation.xml'), 'sldSz').attrs
    const page = { width: size.cx / inch, height: size.cy / inch }
    for (const [i, part] of slidesOf(file).entries()) {
      const slide = file.xml.get(part)
      const where = `${name}, slide ${i + 1}`
      const tree = childOf(childOf(slide, 'cSld'), 'spTree')
      const shapes = tree.children.filter((c) => /^(sp|pic|grpSp)$/.test(c.name))
      const title = shapes.find((s) => nameOf(s) === 'Title')
      if (name === 'one') assert.equal(phOf(title), undefined)
      else assert.match(phOf(title).attrs.type, /^(title|ctrTitle)$/, where)
      const expected = i
        ? i === 1
          ? 'The answer on one page'
          : i === 2
            ? long
            : file.scenes[i - 2].view.question
        : 'Where should we invest?'
      assert.equal(words(title), expected, where)
      const spots = shapes.map((s) => ({
        name: nameOf(s),
        foot: /^(dt|ftr|sldNum)$/.test(phOf(s)?.attrs.type),
        ...placeOf(file, part, s),
      }))
      for (const s of spots) {
        assert.ok(s.width > 0 && s.height > 0, `${where}: ${s.name}`)
        const inside =
          s.x > -0.01 &&
          s.y > -0.01 &&
          s.x + s.width < page.width + 0.01 &&
          s.y + s.height < page.height + 0.01
        assert.ok(inside, `${where}: ${s.name} is not on the slide`)
        if (i && !s.foot && !(name === 'left' && s.name === 'Title'))
          for (const d of design[name] ?? [])
            assert.ok(apart(s, d), `${where}: ${s.name} covers the design`)
      }
      if (i)
        spots.forEach((a, m) =>
          spots.slice(m + 1).forEach((b) => assert.ok(apart(a, b), `${where}: ${a.name} and ${b.name}`)),
        )
      // The picture is large: it is the reason for the slide.
      const picture = spots.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a))
      if (i > 1) assert.ok(picture.width * picture.height > 0.3 * page.width * page.height, where)
    }
  }
})

test('a text is never larger than its place', async () => {
  const lines = [1, 3, 8].map((n) =>
    Array.from({ length: n }, (_, i) => ({
      text: `${i + 1} of the domains spends more than the budget of last year, and nobody works on it`,
      more: 'Where does the money go?',
    })),
  )
  for (const name of templates.keys())
    for (const points of lines) {
      const bytes = await toPptxBytes(
        { title: long, points, source: bank.source, label: 'Budget' },
        { template: templates.get(name) },
      )
      const file = await open(bytes)
      const [part] = slidesOf(file)
      const shapes = all(file.xml.get(part), 'sp')
      for (const sp of shapes) {
        const spot = placeOf(file, part, sp)
        const own = all(sp, 'rPr').map((r) => Number(r.attrs.sz) / 100)
        // A text without a size has that of the company, which it chose for its own place.
        if (own.some(Number.isNaN)) continue
        const high = childrenOf(childOf(sp, 'txBody'), 'p').reduce((sum, p) => {
          const size = Math.max(...all(p, 'rPr').map((r) => Number(r.attrs.sz) / 100))
          const parts = words(p).length
            ? [
                words({
                  ...p,
                  children: p.children.slice(0, p.children.findIndex((c) => c.name === 'br') >>> 0),
                }),
                ...(all(p, 'br').length ? [words(childrenOf(p, 'r').at(-1))] : []),
              ]
            : []
          return (
            sum +
            parts.reduce(
              (s, t, i) =>
                s +
                linesOf(t, i ? size * 0.7 : size, spot.width * 72 - 14, { font: 'Arial' }) *
                  (i ? size * 0.7 : size),
              0,
            )
          )
        }, 0)
        assert.ok(
          high <= spot.height * 72 * 1.15,
          `${name}: ${nameOf(sp)} with ${points.length} points: ${high} in ${spot.height * 72}`,
        )
      }
    }
})

/** The contrast of two colours, as WCAG defines it. */
const light = (c) =>
  [1, 3, 5]
    .map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = (a, b) => {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

test('the drawings have the colours and the font of the company, and a person can read them', async () => {
  const own = {
    logo: ['#0B5D4B', '#E07A1F', '#2E6FA7', '#8A3B6E'],
    night: ['#38C6B4', '#F2A65A', '#7C9CF5', '#E36397'],
    left: ['#7A1F2B', '#C8553D', '#2F4858'],
    low: ['#1B4965', '#CA6702'],
    company: ['#00395D', '#0089C4', '#F26B38'],
  }
  const fonts = { logo: 'Calibri', night: 'Segoe UI', low: 'Verdana', company: 'Example Sans' }
  for (const name of templates.keys()) {
    const { theme } = (await deck(name)).look
    assert.equal(theme.dark, name === 'night', name)
    for (const c of own[name] ?? []) assert.ok(theme.domains.includes(c), `${name} has no ${c}`)
    assert.ok(theme.domains.length >= 6, name)
    assert.ok(contrast(theme.ink, theme.ground) >= 7, name)
    assert.ok(contrast(theme.quiet, theme.ground) >= 4.5, name)
    for (const c of theme.domains) assert.ok(contrast(c, theme.ground) >= 2, `${name}: ${c}`)
    if (fonts[name])
      assert.ok(theme.fonts.body.family.startsWith(`'${fonts[name]}'`), theme.fonts.body.family)
  }
  // The layouts of the company, also when their names are its own. The unused masters do not win.
  const { layouts, notes } = (await deck('company')).look
  assert.deepEqual(layouts, {
    cover: 'Title Slide',
    view: '1_Headline & kicker – free',
    text: 'Title and Content',
  })
  assert.equal(notes.length, 2)
  assert.match(notes[0], /Example Sans/)
  assert.match(notes[1], /sensitivity label/)
  assert.match((await deck('one')).look.notes[0], /No layout of the template has a title/)
})

test('the file keeps what belongs to the company, and not what belongs to the old document', async () => {
  const file = await deck('company')
  const { xml, text, zip } = file
  const main = text.get('ppt/presentation.xml')
  const root = xml.get('ppt/presentation.xml')
  assert.equal(all(root, 'sldMasterId').length, 3)
  assert.equal([...zip.keys()].filter((n) => /^ppt\/slideLayouts\/[^/]+\.xml$/.test(n)).length, 19)
  // Its fonts, its guides, its number for the first page and its label stay.
  assert.ok(zip.has('ppt/fonts/font1.fntdata'))
  assert.match(main, /sldGuideLst/)
  assert.equal(root.attrs.firstSlideNum, '0')
  assert.match(text.get('docProps/custom.xml'), /MSIP_Label_0f1e2d3c_Name/)
  assert.ok(zip.has('docMetadata/LabelInfo.xml'))
  // A slide show, a password for changes, the mark of a final file and the data of a tool do not.
  for (const word of ['custShow', 'modifyVerifier', 'custDataLst']) assert.ok(!main.includes(word), word)
  assert.ok(!text.get('docProps/custom.xml').includes('_MarkAsFinal'))
  // The number on the page follows the first number of the company.
  const second = xml.get(slidesOf(file)[1])
  const number = all(second, 'fld').find((f) => f.attrs.type === 'slidenum')
  assert.equal(words(number), '1')
  const view = all(xml.get(slidesOf(file)[2]), 'sp').map((s) => [nameOf(s), words(s)])
  const said = new Map(view)
  assert.equal(said.get('Footer'), 'Example Company. Internal')
  assert.equal(said.get('Label'), 'Relief')
  assert.equal(said.get('Source'), bank.source)
})

test('a click in the slide show goes to the correct slide', async () => {
  for (const name of ['plain', 'one', 'company']) {
    const file = await deck(name)
    const [, answer, ...pictures] = slidesOf(file)
    const goal = (part, id) => linksOf(file, part).find((l) => l.id === id)
    const jumps = all(file.xml.get(answer), 'hlinkClick').map(
      (h) => goal(answer, h.attrs['r:id'] ?? h.attrs.id).part,
    )
    assert.deepEqual(jumps, pictures, name)
    for (const p of pictures) {
      const [back] = all(file.xml.get(p), 'hlinkClick')
      assert.equal(back.attrs.action, 'ppaction://hlinksldjump')
      assert.equal(goal(p, back.attrs['r:id'] ?? back.attrs.id).part, answer, name)
    }
  }
})

test('a picture as SVG has its PNG, also in a template', async () => {
  const png = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47])
  const file = await deck('company', { png }, 'company with png')
  sound(file, 'company with pictures')
  const [, , third] = slidesOf(file)
  const kinds = linksOf(file, third)
    .filter((l) => l.type === 'image')
    .map((l) => l.part.split('.').pop())
  assert.deepEqual(kinds, ['png', 'svg'])
})

test('the same template and slides give the same bytes', async () => {
  const [a, b] = [await deck('logo'), await deck('logo', {}, 'logo again')]
  assert.deepEqual(a.bytes, b.bytes)
})

test('a file that cannot be a template gets a sentence that says what to do', async () => {
  const slide = { title: 'One', points: [{ text: 'A sentence' }] }
  const refuse = async (template, code, says) => {
    const fault = (e) => e.name === 'ModelError' && e.code === code && says.test(e.message)
    await assert.rejects(toPptxBytes(slide, { template }), fault)
    await assert.rejects(templateLook(template), fault)
  }
  /** The plain template with a change in its parts. */
  const change = async (edit) => {
    const parts = []
    for (const [name, entry] of readZip(templates.get('plain'))) {
      const data = Buffer.from(await entry.read())
      parts.push({ name, data: /\.(xml|rels)$/.test(name) ? edit(data.toString(), name) : data })
    }
    return writeZip(parts)
  }
  const main = 'presentationml.presentation.main+xml'
  const macro = await change((s) =>
    s.replace(
      'application/vnd.openxmlformats-officedocument.' + main,
      'application/vnd.ms-powerpoint.template.macroEnabled.main+xml',
    ),
  )
  await refuse(macro, 'macro-template', /has macros.*save it as \.potx or \.pptx/i)
  const hidden = await change((s, name) =>
    name === 'ppt/_rels/presentation.xml.rels'
      ? s.replace(
          '</Relationships>',
          '<Relationship Id="rId900" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject" Target="vbaProject.bin"/></Relationships>',
        )
      : s,
  )
  await refuse(hidden, 'macro-template', /has macros/)
  // A file with a password, and an old .ppt, are in the old form of Office.
  const old = new Uint8Array(2048)
  old.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
  await refuse(old, 'locked-template', /password.*Save it as \.pptx or \.potx/)
  const strict = await change((s, name) =>
    name === 'ppt/presentation.xml'
      ? s.replace('<p:presentation ', '<p:presentation conformance="strict" ')
      : s,
  )
  await refuse(strict, 'strict-template', /strict form/)
  await refuse(new TextEncoder().encode('%PDF-1.7'), 'not-powerpoint', /not a PowerPoint file/)
  await refuse(new Uint8Array(), 'not-powerpoint', /not a PowerPoint file/)
  await refuse(
    new Uint8Array(readFileSync(new URL('files/harbour.xlsx', import.meta.url))),
    'not-powerpoint',
    /not a PowerPoint/,
  )
  await refuse(templates.get('plain').slice(0, 9000), 'broken-zip', /damaged/)
  const bare = await change((s, name) =>
    name.startsWith('ppt/slideMasters/slideMaster')
      ? s.replace(/<p:sldLayoutIdLst>.*<\/p:sldLayoutIdLst>/s, '')
      : s,
  )
  await refuse(bare, 'empty-template', /no slide layout/)
})

test('more than eight sentences go on to a second slide, in each design', async () => {
  const points = Array.from({ length: 11 }, (_, i) => ({ text: 'Sentence ' + (i + 1) }))
  for (const template of [undefined, templates.get('logo')]) {
    const file = await open(
      await toPptxBytes({ title: 'The answer', points, section: 'A' }, { template, date: new Date(0) }),
    )
    const slides = slidesOf(file).map((n) => all(file.xml.get(n), 't').map((t) => t.text))
    assert.equal(slides.length, 2)
    assert.ok(slides[0].includes('The answer (1 of 2)'))
    for (const { text } of points) assert.equal(slides.flat().filter((t) => t === text).length, 1, text)
  }
})

test('the design of CapViz is as sound as a template', async () => {
  const scenes = views.slice(0, 2).map((v) => draw(bank, v))
  const slides = [
    {
      title: 'The answer',
      id: 'a',
      section: 'One',
      points: scenes.map((s, i) => ({ text: s.view.question, to: 'v' + i })),
    },
    ...scenes.map((scene, i) => ({
      scene,
      id: 'v' + i,
      section: 'Two',
      links: [{ to: 'a', label: 'Back' }],
    })),
  ]
  for (const options of [{}, { png: () => new Uint8Array([1]) }])
    sound(await open(await toPptxBytes(slides, { cover: { title: 'Cover' }, ...options })), 'CapViz')
})
