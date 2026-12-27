import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  allRows,
  ask,
  careOf,
  deckAnswer,
  deckBytes,
  deckScenes,
  headlines,
  pictureOf,
  planDeck,
  purposesFor,
} from '../dist/answers.js'
import { createAtlas, draw, openFile, rank, support, templateLook, viewOf, views } from '../dist/capviz.js'
import { namesStart } from '../dist/answer/start.js'
import { clashesIn, pointsOf, readingOf } from '../dist/scene/slide.js'
import { slideSize } from '../dist/office/size.js'
import { systemFonts, TextTools } from '../dist/scene/text.js'
import { xmlText } from '../dist/office/xml.js'
import { readZip } from '../dist/office/zip.js'

// The rules for a sentence and its picture. Each one is general, so each one runs on four models: a workbook of a bank
// with five levels and holes in its data, the same bank with all its data, and two models of three levels.

const json = async (name) => createAtlas(JSON.parse(await readFile(`models/${name}.json`, 'utf8')))
const { model } = await openFile(await readFile('tests/files/bank-november.xlsx'), {
  name: 'bank-november.xlsx',
})
const atlases = {
  november: createAtlas(model),
  'universal-bank': await json('universal-bank'),
  'retail-bank': await json('retail-bank'),
  insurer: await json('insurer'),
}
const whole = (text) => Number(text.replace(/,/g, ''))
/** Each text of a drawing or of one mark, with its lines as one text. */
const textsOf = (marks) => {
  const words = (m) => m.children.map((c) => (typeof c === 'string' ? c : words(c))).join(' ')
  const visit = (m) =>
    typeof m === 'string'
      ? []
      : m.tag === 'text'
        ? [words(m).replace(/\s+/g, ' ').trim()]
        : m.children.flatMap(visit)
  return marks.flatMap(visit).filter(Boolean)
}
/** The figure or the legend of a drawing. */
const partOf = (scene, name) => scene.marks.filter((m) => m.attrs.class === name)
/** The room for a picture in each design: the one of CapViz, and some templates with a low, a small or a dark place. */
const papers = { own: slideSize }
for (const file of ['company.potx', 'left.pptx', 'low.pptx', 'night.pptx', 'one.pptx', 'plain.pptx']) {
  const look = await templateLook(new Uint8Array(await readFile('tests/files/templates/' + file)))
  papers[file] = { ...look.picture, theme: look.theme }
}
/** The numbers of a sentence, with their digits only. */
const numbersOf = (text) => (text.match(/\d[\d,]*(\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, ''))

for (const [name, atlas] of Object.entries(atlases)) {
  test(`${name}: each way names the same worst single point of failure`, () => {
    const { fact } = ask('What are our single points of failure?', atlas)
    const [worst] = fact.nodes
    // The two pictures, on a page and on a slide.
    for (const view of ['outage', 'shockwave'])
      for (const size of [
        { width: 1440, height: 900 },
        { width: 800, height: 473, minText: 10 },
      ])
        assert.equal(draw(atlas, view, size).values.capability, worst, view)
    // The sentence has the number that decides, and no other row has more.
    const rows = allRows(fact.proof)
    const hours = whole(/ with ([\d,.]+) hours down in all$/.exec(fact.text)[1])
    assert.equal(rows[0].id, worst)
    assert.ok(Math.abs(rows[0].values[0] - hours) < 1)
    assert.ok(rows.every((r) => r.values[0] <= rows[0].values[0]))
    // The number is right, and the text says what stopped in turn.
    const level = /at level (\d)/.exec(fact.proof.how)?.[1]
    const at = level ? atlas.with({ level: Number(level) }) : atlas
    const list = rank(at, { hours: 8, coldStart: 4, by: 'hours' })
    assert.equal(list[0].id, worst)
    assert.ok(fact.proof.how.includes(`each of the ${list.length} `), fact.proof.how)
    // The headline of the picture tells it with the same number.
    const said = headlines(draw(atlas, 'outage', { width: 1440, height: 900 }))
    const best = said.find((h) => /none does more damage|no other stop/.test(h.text))
    assert.equal(allRows(best.proof)[0].id, worst)
    assert.equal(allRows(best.proof)[0].values[0], Number(list[0].hours.toFixed(1)))
  })

  test(`${name}: each deck has one start and one answer, with the numbers of its slides`, async () => {
    for (const { id: about } of purposesFor(atlas)) {
      const deck = planDeck(atlas, { about })
      const { slides } = await deckScenes(deck, atlas)
      const [first, ...pictures] = slides
      const where = `${name}, ${about}`
      assert.equal(deck.about, about)
      assert.ok(first.lead?.text, where + ' has no answer')
      assert.equal(first.lead.text, deckAnswer(deck, atlas))
      // Two slides, or a sentence beside a picture, never tell a board to start at two different places.
      assert.ok(pictures.filter((s) => namesStart(s.title)).length <= 1, where)
      assert.deepEqual(
        pictures.flatMap((s) => s.findings.filter(namesStart)),
        [],
        where,
      )
      // Each number of the answer is in a sentence or in a proof of the slides, or it is how many rows a proof has.
      const said = deck.slides.flatMap((s) => pictureOf(atlas, s).headlines)
      const known = new Set(
        said.flatMap((h) => {
          const rows = allRows(h.proof)
          const low = rows.filter((r) => r.values[0] < 100).length
          return [...numbersOf(h.text + ' ' + h.proof.how), ...[rows.length, low].map(String)]
        }),
      )
      // The model tells its own size, and `and 4 others` counts the names that have no room.
      const text = first.lead.text.replace(/ and \d+ others?\b/, '')
      assert.deepEqual(
        numbersOf(text).filter((n) => !known.has(n)),
        [],
        `${where}: ${first.lead.text}`,
      )
      // The sentence is there one time: as the answer, with a link to its slide.
      assert.ok(!first.points.some((p) => p.text === first.lead.text), where)
      const same = pictures.find((s) => s.title === first.lead.text)
      assert.equal(first.lead.to, same?.id)
    }
  })

  test(`${name}: the slide tells when its title has the numbers of another level`, async () => {
    const slides = views
      .filter((v) => support(atlas, v).ready)
      .map((v) => ({ id: v.id, view: v.id, headline: '' }))
    const made = await deckScenes({ version: 1, title: 'All', slides }, atlas, {
      summary: false,
      cover: false,
    })
    let other = 0
    for (const { scene, title, label, findings, notes } of made.slides) {
      // A title without the word `level` can have the numbers of the lowest one, and the label tells it too.
      if (label.includes('Picture at level ')) other++
      const { full } = atlas
      const { level = full.levels.length } = scene.atlas.options
      const named = /\bat (?:level (\d)|the lowest level)/i.exec(title)
      const from = named && (named[1] ? Number(named[1]) : full.levels.length)
      if (from === null) continue
      const last = full.levels.length
      const words = from === last ? 'the lowest level' : `level ${from}`
      const told = `The title uses the numbers of ${words}.`
      const where = `${name}, ${scene.view.id}: ${label} ${title}`
      // Some pictures have the level of the title too: the camps of the ascent are capabilities at level 3.
      const both = new RegExp(`\\bat (level ${from}|${words})\\b`).test(textsOf(scene.marks).join(' | '))
      if (from !== level && both) {
        const [one, two] = [level, from].sort()
        assert.ok(label.includes(`Levels ${one} and ${two} of ${last}`), where)
      }
      const apart = from !== level && !both
      assert.equal(label.includes(`Picture at level ${level} of ${last}`), apart, where)
      assert.equal([...findings, notes].join(' ').includes(told), apart, where)
    }
    // The models have some of these titles, so the test looks at something.
    assert.ok(other > 0)
  })

  test(`${name}: when a headline counts what waits, closes or belongs to one owner, its rows are these`, () => {
    const count = {
      ascent: / first: ([\d,]+) /,
      arrivals: /\bcloses (?:all |only )?([\d,]+) /,
      jugglers: /\bhas the most[^:]*: ([\d,]+)/,
    }
    let seen = 0
    for (const [view, words] of Object.entries(count)) {
      if (!support(atlas, viewOf(view)).ready) continue
      for (const h of pictureOf(atlas, { view }).headlines) {
        const n = words.exec(h.text)?.[1]
        if (!n) continue
        seen++
        const rows = allRows(h.proof)
        assert.equal(rows.length, whole(n), h.text)
        // Rows of capabilities, and not of months or of owners.
        assert.ok(
          rows.every((r) => atlas.full.find(r.id)),
          h.text,
        )
      }
    }
    assert.ok(seen > 0)
  })

  test(`${name}: on a slide in each design, each box of the map has its name`, () => {
    const levels = atlas.full.levels.length
    for (const [design, paper] of Object.entries(papers))
      // The lowest level of the small models takes a second for each design, so the three most different ones have it.
      for (const detail of /own|company|plain/.test(design) ? [2, 3] : [2]) {
        const look = { view: 'map', detail }
        const { scene, hard, from } = pictureOf(atlas, look, paper)
        const { level = levels } = scene.atlas.options
        const where = `${name}, level ${detail}, ${design}`
        const names = new Set(textsOf(scene.marks).map((t) => t.replace(/- /g, '').replace(/\s/g, '')))
        const cells = new Map()
        const visit = (m) => {
          if (typeof m === 'string') return
          if (m.attrs['data-cap'] !== undefined && !m.attrs['data-group'])
            cells.set(m.attrs['data-cap'], textsOf([m]))
          m.children.forEach(visit)
        }
        scene.marks.forEach(visit)
        for (const leaf of scene.atlas.leaves) {
          const said = (cells.get(leaf.id) ?? []).some((t) => /\p{L}{2}/u.test(t))
          assert.ok(said || names.has(leaf.short.replace(/\s/g, '')), `${where}: ${leaf.name} has no name`)
        }
        const reading = readingOf(scene, pointsOf(scene, paper))
        assert.ok(reading.least >= 9.95, `${where}: ${reading.least}`)
        assert.equal(hard, false, where)
        // When this level has no room, the slide has a higher one, and the person hears it before the file is there.
        assert.equal(from, level === detail ? undefined : detail, where)
        const care = careOf(atlas, look, paper)
        if (from === undefined) assert.equal(care, undefined, where)
        else assert.ok(care.level === level && care.says.includes(`shows level ${level}.`), where)
      }
  })

  test(`${name}: no name stands over another one in the weakest link, in each design`, () => {
    for (const [design, paper] of Object.entries(papers)) {
      const { scene, hard } = pictureOf(atlas, { view: 'chains' }, paper)
      assert.equal(clashesIn(scene), 0, design)
      assert.ok(readingOf(scene, pointsOf(scene, paper)).least >= 9.95, design)
      assert.equal(hard, false, design)
      // The weakest link of the first chain has its name, its value and its target.
      const texts = textsOf(scene.marks).join(' | ')
      assert.match(texts, /\d of \d/, design)
    }
  })

  test(`${name}: a patch and a stand explain only what the slide has, with the words of the model`, () => {
    const { label } = [...atlas.sets.values()].find((x) => x.role === 'units')
    const word = label.toLowerCase().split(' ').at(-1).replace(/s$/, '')
    let noted = 0
    for (const [design, paper] of Object.entries(papers)) {
      const patchwork = pictureOf(atlas, { view: 'patchwork' }, paper).scene
      const [figure] = partOf(patchwork, 'cv-figure')
      const texts = textsOf([figure])
      /** The texts of a capability: beside its patches, and in its own one. */
      const own = (id) => textsOf(figure.children.filter((m) => m.attrs?.['data-cap'] === id))
      for (const { id, name: whole, children } of patchwork.atlas.domains) {
        const names = own(id).filter((t) => !/^[\d.]+ /.test(t))
        // At level 1, the name is in the patch or beside it. At a lower level, each domain has one beside its patches.
        assert.equal(names.length, 1, `${design}: ${whole} has ${names.join(' and ') || 'no name'}`)
        for (const c of children)
          assert.ok(
            own(c.id).some((t) => /\p{L}{2}/u.test(t)),
            `${design}: ${c.name}`,
          )
      }
      for (const t of texts.filter((t) => /^[\d.]+ \p{L}+( each)?$/u.test(t))) {
        assert.ok(t.includes(' ' + word), `${design}: ${t} for ${label}`)
        noted++
      }

      const stadium = pictureOf(atlas, { view: 'stadium' }, paper).scene
      const legend = textsOf(partOf(stadium, 'cv-legend'))
      const wall = partOf(stadium, 'cv-figure')[0].children.filter(
        (m) => m.attrs?.['data-group'] !== undefined,
      )
      const told = legend.some((t) => t.startsWith('Count on the wall'))
      assert.equal(
        told,
        wall.some((m) => textsOf([m]).some((t) => /^[1-9]\d*$/.test(t))),
        design,
      )
      const field = partOf(stadium, 'cv-figure')[0].children.filter(
        (m) => m.attrs?.['data-group'] === undefined,
      )
      const names = field.filter((m) => /\p{L}{3}/u.test(textsOf([m]).join(' ')) && m.attrs?.['data-cap'])
      assert.ok(names.length >= 5, `${design}: the field has ${names.length} names`)
      // Each part of the wall has the name of its domain, also a name of one word.
      for (const m of wall)
        assert.match(textsOf([m]).join(' '), /\p{L}{2}/u, `${design}: ${m.attrs['data-cap']}`)
    }
    assert.ok(noted > 0)
  })

  test(`${name}: no crate of the orchard covers a text, in each design`, () => {
    for (const [design, paper] of Object.entries(papers)) {
      const { scene } = pictureOf(atlas, { view: 'orchard' }, paper)
      const texts = []
      const crates = []
      const visit = (m) => {
        if (typeof m === 'string') return
        const [rect] = m.children
        // A crate has the colour of wood behind its name, and it is the only group that starts with a rectangle.
        if (m.attrs['data-cap'] !== undefined && rect?.tag === 'rect') {
          const own = m.children.filter((c) => c.tag === 'text')
          const paperOf = m.children.filter((c) => c.tag === 'rect').at(-1).attrs
          crates.push({ x: rect.attrs.x - 3, y: rect.attrs.y, own, paper: paperOf })
        } else if (m.tag === 'text') texts.push(m)
        else m.children.forEach(visit)
      }
      scene.marks.forEach(visit)
      assert.ok(crates.length > 0, design)
      const left = Math.min(...crates.map((c) => c.x))
      const tools = new TextTools(systemFonts.body)
      for (const t of texts.filter((t) => /^of the (value|effort)$/.test(textsOf([t])[0]))) {
        const { x, 'font-size': size, 'font-weight': weight } = t.attrs
        assert.ok(x + tools.width(textsOf([t])[0], size, weight) < left, `${design}: ${textsOf([t])[0]}`)
      }
      // The name of a crate stands on its paper, and not on the wood.
      for (const { own, paper } of crates)
        for (const t of own)
          for (const line of t.children.filter((c) => c.attrs)) {
            const y = Number(line.attrs.y)
            assert.ok(y <= paper.y + paper.height && y - t.attrs['font-size'] * 0.7 >= paper.y, design)
          }
    }
  })
}

test('the own words of a person are the answer of a deck, and a deck by hand has none', () => {
  const atlas = atlases['retail-bank']
  const deck = planDeck(atlas, { about: 'first' })
  const own = 'We fix the data first'
  const at = deck.slides.findIndex((s) => s.view === 'ascent')
  assert.ok(at >= 0)
  const mine = {
    ...deck,
    slides: deck.slides.map((s, i) => (i === at ? { ...s, own: true, headline: own } : s)),
  }
  assert.equal(deckAnswer(mine, atlas), own)
  assert.equal(deckAnswer({ version: 1, title: 'My own deck', slides: deck.slides }, atlas), undefined)
  // The answer to a question is the title of the slide that answers it.
  const asked = planDeck(atlas, { about: 'What are our single points of failure?' })
  const direct = asked.slides.find((s) => s.answers)
  assert.equal(deckAnswer(asked, atlas), direct.headline)
})

test('a deck without the data for its question says so, and what the model needs', () => {
  const atlas = atlases.november
  const answer = deckAnswer(planDeck(atlas, { about: 'changed' }), atlas)
  assert.match(answer, /^The model cannot answer this question yet\. Add the earlier version of the model/)
})

test('the page with all headlines has the answer as its first and largest text, in each design', async () => {
  const atlas = atlases.november
  const deck = planDeck(atlas, { about: 'invest', slides: 4 })
  const answer = deckAnswer(deck, atlas)
  for (const file of [undefined, 'company.potx', 'low.pptx']) {
    const template = file && new Uint8Array(await readFile('tests/files/templates/' + file))
    const zip = readZip(await deckBytes(deck, atlas, { template }))
    const slide = xmlText(await zip.get('ppt/slides/slide2.xml').read())
    const texts = [...slide.matchAll(/<a:r><a:rPr[^>]*?(?: sz="(\d+)")?[^>]*>.*?<a:t>([^<]*)<\/a:t>/gs)]
    const words = texts.map((t) => t[2]).join(' ')
    assert.ok(words.includes(answer.split(':')[0]), `${file}: ${words}`)
    const at = (text) => words.indexOf(text)
    for (const s of deck.slides) assert.ok(at(s.headline) < 0 || at(answer) < at(s.headline), file)
  }
})
