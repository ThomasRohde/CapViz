import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Atlas, draw, views } from '../dist/capviz.js'
import { headlines } from '../dist/answers.js'
import {
  viewOf,
  samples,
  read,
  picture,
  filled,
  mean,
  sum,
  top,
  Unknown,
  Plain,
  months,
  monthNames,
  numbers,
  size,
  has,
  words,
  share,
  big,
  lower,
  says,
  isEnd,
  isOld,
  topWord,
  leafWord,
  groupWord,
  plural,
  linkWord,
  links,
  many,
  manyLinks,
  sound,
  cap,
  measures,
  randomModel,
  bare,
  withHoles,
} from './answer-head-plain.mjs'
import { odd } from './answer-heada-models.mjs'

// The headlines of the families connection and change. Each number is computed a second time here, from the plain
// JSON and in another way than the library does it. The library only gives the picture and the sentence.

const mine = [
  ...[
    'transit',
    'contact',
    'shockwave',
    'outage',
    'bedrock',
    'compass',
    'iceberg',
    'clockwork',
    'division',
  ],
  ...[
    'pinball',
    'pulse',
    'score',
    'loom',
    'redline',
    'zipper',
    'eyes',
    'forecast',
    'arrivals',
    'table',
    'ascent',
  ],
  ...['chains', 'freight', 'regatta'],
]
// The first headline of each view -----------------------------------------------------------------

/**
 * How long a failure needs to reach each other one: the shortest way, by looking again until nothing changes. It goes
 * through the links of the full model, and then each capability of the picture has the time of its first part.
 */
function reach(p, id) {
  const full = p.wired()
  const links = full.links()
  const timed = links.some((l) => l.delay !== undefined)
  const time = new Map(full.leaves.filter((l) => full.way(l).some((x) => x.id === id)).map((l) => [l, 0]))
  assert.ok(time.size, 'no capability with a link stands for ' + id)
  for (let again = true; again; ) {
    again = false
    for (const l of links) {
      const t = (time.get(l.from) ?? Infinity) + (timed ? (l.delay ?? 24) : 1)
      if (t < (time.get(l.to) ?? Infinity)) {
        time.set(l.to, t)
        again = true
      }
    }
  }
  const first = new Map()
  for (const [l, t] of time) {
    const seen = p.seen(l)
    if (seen && seen.id !== id) first.set(seen, Math.min(t, first.get(seen) ?? Infinity))
  }
  return { timed, within: (h) => [...first.values()].filter((t) => t <= h).length }
}

/** Let one capability stop and look at all of them in each quarter of an hour. Returns the ones that stop. */
function stopped(p, from, hours, until = 168) {
  const links = p.links()
  const timed = links.some((l) => l.delay !== undefined)
  const suppliers = new Map(p.leaves.map((l) => [l, []]))
  for (const l of links) suppliers.get(l.to).push([l.from, (l.delay ?? (timed ? 24 : 1)) * 4])
  const key = p.measure('restart')?.key
  const restart = (l) => (key ? (p.value(l, key) ?? 0) : 0) * 4
  const since = new Map(),
    ready = new Map(),
    out = new Set([from])
  since.set(from, 0)
  for (let t = 0; t < until * 4; t++) {
    const held = (l) =>
      (l === from && t < hours * 4) ||
      suppliers.get(l).some(([s, wait]) => since.has(s) && t - since.get(s) >= wait)
    for (let again = true; again; ) {
      again = false
      for (const l of [...since.keys()]) {
        // A supplier that comes back at this moment is back in time, so this one goes on with its restart.
        if (held(l)) continue
        if (!ready.has(l)) ready.set(l, t + restart(l))
        if (ready.get(l) <= t) {
          since.delete(l)
          ready.delete(l)
          again = true
        }
      }
    }
    for (let again = true; again; ) {
      again = false
      for (const l of p.leaves)
        if (!since.has(l) && held(l)) {
          since.set(l, t)
          out.add(l)
          again = true
        }
    }
    for (const l of ready.keys()) if (held(l)) ready.delete(l)
  }
  // Without a cold start, a loop that waits for itself stays down. Then this test knows less than the library.
  return { out, stuck: since.size > 0 }
}

/** All that a capability needs, directly or not, or all that need it. */
function closure(links, start, from, to) {
  const seen = new Set()
  const next = [start]
  while (next.length) {
    const x = next.pop()
    for (const l of links)
      if (l[from] === x && !seen.has(l[to])) {
        seen.add(l[to])
        next.push(l[to])
      }
  }
  return seen
}

const first = {
  transit(p, s, h) {
    // Without a set of journeys, the picture draws the products as lines.
    const all = p.items(s.support.encoding.journeys).filter((i) => i.nodes.length > 1)
    const plain = all.filter((i) => i.steps.every((x) => x.start === undefined))
    const items = plain.length ? plain : all
    if (items.length === 1) return has(h.text, many(items[0].nodes.length, leafWord(p)))
    const uses = p.leaves.map((l) => [l, items.filter((i) => i.nodes.includes(l)).length])
    const most = top(uses.map((u) => u[1]))
    const best = uses.filter((u) => u[1] === most).map((u) => u[0])
    const picked = items.find((i) => String(i.id) === String(s.values.journey))
    if (picked) {
      const places = new Set(picked.nodes.map((l) => p.domain(l)))
      if (picked.nodes.length > 1) has(h.text, many(picked.nodes.length, leafWord(p)))
      if (/ in \d+ \w+$/.test(h.text)) has(h.text, many(places.size, topWord(p)))
      return assert.equal(size(h), picked.nodes.length)
    }
    if (most < 2) return says(h.text, `no ${leafWord(p)} is on more than one`)
    says(
      h.text,
      most === items.length
        ? most === 2
          ? 'on both '
          : `on all ${most} `
        : `on ${most} of the ${items.length} `,
    )
    if (best.length > 3) says(h.text, `${many(best.length, leafWord(p))} are each`)
    assert.deepEqual([...h.nodes].sort(), best.map((l) => l.id).sort())
    assert.equal(h.proof.rows[0].values[0], most)
  },
  contact(p, s, h, list) {
    // The links of the full model count, at each level of the picture.
    const all = p.written()
    const joins = (home, a, b) =>
      all.filter((l) => {
        const two = [home(l.from), home(l.to)]
        return two.includes(a) && two.includes(b)
      }).length
    // The borders between two domains side by side, and the pairs of groups in different domains.
    const seams = p.domains.slice(1).map((d, i) => ({ d, before: p.domains[i] }))
    for (const s of seams) s.n = joins(p.domain, s.before, s.d)
    // A link of a domain with groups is not a link of one of them.
    const group = (n) => (p.domains.includes(n) && n.below.some(p.isGroup) ? undefined : p.group(n))
    const pairs = new Map()
    for (const l of all) {
      const two = [group(l.from), group(l.to)]
      if (!two[0] || !two[1] || p.domain(l.from) === p.domain(l.to)) continue
      const key = two
        .map((g) => g.id)
        .sort()
        .join('|')
      pairs.set(key, (pairs.get(key) ?? 0) + 1)
    }
    const [least, most] = [Math.min, Math.max].map((f) => f(...seams.map((s) => s.n)))
    for (const h of list) {
      const text = h.text.replace(' of the ', ' of ')
      if (/split|no link joins/.test(text)) {
        const at = /o not split/.test(text) ? most : least
        const found = seams.filter((s) => s.n === at)
        assert.equal(found.length, 1, 'a tie has no single best or worst border')
        assert.deepEqual(h.nodes, [found[0].before.id, found[0].d.id])
        says(text, at ? manyLinks(at, 'link') : 'no link')
        assert.equal(size(h), at)
      } else if (/the most links/.test(text)) {
        const n = top([...pairs.values()])
        const equal = [...pairs.values()].filter((x) => x === n).length
        assert.match(text, equal === 1 ? RegExp(`border: ${n}$`) : RegExp(`${equal} pairs .*: ${n} each$`))
      } else {
        const across = all.filter((l) => p.domain(l.from) !== p.domain(l.to)).length
        if (all.length > 1) says(text, share(across, all.length, 'link', 'links'))
      }
    }
    // What is there to say must be said.
    if (seams.filter((s) => s.n === most).length === 1 && most > 2 && most > least)
      assert.ok(list.some((h) => /o not split/.test(h.text)) || list[0].text.length > 90, 'no worst border')
  },
  shockwave(p, s, h) {
    const from = p.all.get(h.nodes[0])
    const { timed, within } = reach(p, from.id)
    const [one, day] = timed ? [within(1), within(24)] : [within(1), within(4)]
    // A name can have a number, so only the words after it count.
    const end = h.text.replace(/^.* (stays down|stops), /, '')
    const said = numbers(end)
    const time = Number(s.values.hours ?? (timed ? 168 : 6))
    if (!within(timed ? 168 : 6)) return has(end, within(Infinity) ? 'within ' : 'no other')
    if (time < (timed ? 168 : 6)) {
      if (within(time) && within(time) < p.leaves.length - 1) assert.equal(said[0], within(time))
      return assert.equal(size(h), within(time))
    }
    if (/ hour and .* day$|directly and/.test(end)) assert.deepEqual([said[0], said.at(-2)], [one, day])
    else if (/ (1 day|4 steps)$/.test(end)) assert.equal(said[0], day)
    else if (/ (1 week|6 steps)\b/.test(end)) assert.deepEqual([day, said[0]], [0, within(timed ? 168 : 6)])
    else assert.deepEqual([said[0], day], [one, one])
  },
  outage(p, s, h) {
    // The hour before the end and a system have other sentences.
    if (s.values.system || !/ stops? .*other capabilit|^If /.test(h.text)) return
    const from = p.all.get(s.values.capability)
    // This test lets one capability stop, and not all that are inside a group.
    if (from.below.length) return 'skipped'
    const { out, stuck } = stopped(p, from, Number(s.values.hours))
    const others = out.size - 1
    if (stuck) return 'skipped'
    if (!others) return says(h.text, 'no other capability stops')
    assert.equal(size(h), others)
    if (/^8 hours|without/.test(h.text)) has(h.text, `stops ${many(others, 'other capability')}`)
    else if (/ at the lowest level/.test(h.text))
      assert.match(
        h.text,
        RegExp(`, ${big(others)} (other )?capabilit(y|ies) at the lowest level stops? too`),
      )
    else if (others < p.leaves.length - 1)
      says(h.text, `${others} of ${p.leaves.length - 1} other capabilities`)
  },
  bedrock(p, s, h) {
    const items = p.items('systems')
    const ends = items.filter((i) => isEnd(i.state))
    const many = p.groups().length > 44
    const place = (l) => (many ? p.domain(l) : p.group(l))
    const all = many ? p.domains : p.groups()
    const word = many ? topWord(p) : groupWord(p)
    const above = new Set(ends.flatMap((i) => i.nodes.map(place)))
    if (!ends.length) {
      if (items.some((i) => isOld(i.state))) return
      // A word that CapViz does not know, such as "ended", is no reason to say that the support goes on.
      const without = items.filter((i) => i.state === 'none').length
      if (without) has(h.text, `but ${without} ${without === 1 ? 'has' : 'have'} no support`)
      if (items.some((i) => i.state && !['supported', 'none'].includes(i.state)))
        return assert.ok(
          !/none of the|no system/i.test(h.text) && /does not know the state/.test(h.proof.how),
        )
      return (
        items.some((i) => i.state) &&
        assert.match(h.text, /none of the|neither of the|the only system is not/i)
      )
    }
    if (ends.length > 1) says(h.text, share(ends.length, items.length, 'system'))
    says(h.text, share(above.size, all.length, word, plural(word)))
    // The sentence counts the systems first, so they are the rows, and each one tells who stands on it.
    assert.equal(size(h), ends.length > 1 ? ends.length : above.size)
    if (ends.length > 1 && !h.proof.more) {
      const named = new Set(h.proof.rows.flatMap((r) => String(r.values.at(-1)).split('; ')))
      // Capabilities side by side in a domain are a group with the name of the domain.
      assert.deepEqual([...named].sort(), [...new Set([...above].map((g) => g.name ?? g.up.name))].sort())
    }
  },
  compass(p, s, h) {
    const id = s.values.capability
    // The others can be outside the part, so this counts them in the full model, at the level of the picture.
    const wide = new Plain(p.model, { level: p.all.get(id).below.length ? p.all.get(id).depth : p.level })
    const me = wide.all.get(id)
    const pairs = p
      .wired()
      .links()
      .map((l) => [wide.seen(l.from), wide.seen(l.to)])
      .filter(([a, b]) => a !== b)
    const out = new Set(pairs.filter(([a]) => a === me).map(([, b]) => b)).size,
      into = new Set(pairs.filter(([, b]) => b === me).map(([a]) => a)).size
    const text = h.text
      .replace(/^In .*?, (?=\d|no |the )/i, '')
      // The name can have its place after it, such as "Twin (Group 0.1)".
      .replaceAll(me.name, '')
      .replaceAll(me.short, '')
      .replace(/\([^)]*\)/g, '')
      .replace(/ at level \d/g, '')
    if (out && into) assert.deepEqual(numbers(text), / it needs /.test(text) ? [out, into] : [out])
    else if (out || into) assert.equal(numbers(text).at(-1), out || into)
    assert.equal(size(h), out + into)
  },
  iceberg(p, s, h, list) {
    const seen = p.measure('visibility')
    if (!seen || s.values.top) return
    const cost = p.measure('cost')
    const [low, high] = seen.domain ?? [0, 100]
    // Nobody knows if the customer sees a capability without a value.
    const known = p.leaves.filter((l) => p.value(l, seen.key) !== undefined)
    const open = p.leaves.length - known.length
    const dark = known.filter((l) => p.value(l, seen.key) < (low + high) / 2)
    // When no capability is half in sight, the picture uses the journeys, and this test does not know that.
    if (dark.length === known.length) return
    // A higher level needs the sum of the money, and that is not the mean that this test knows.
    if (p.leaves.some((l) => l.below.length)) return
    if (open) {
      const text = list.find((x) => /not known if/.test(x.text))
      if (list.length < 4) assert.ok(text, 'nothing about the unknown ones')
      if (text) assert.equal(size(text), open)
      for (const x of list) assert.ok(!/ no path to /.test(x.text), 'a path can go through an unknown one')
    }
    if (!dark.length) return
    assert.equal(size(h), dark.length)
    const paid = cost && dark.some((l) => p.value(l, cost.key) !== undefined)
    const count = open ? `${dark.length} of ${known.length} capabilities with a value` : undefined
    // Without this amount, the picture can take another one, such as the number of people.
    if (!paid) return count && !/%/.test(h.text) && says(h.text.replace(' of the ', ' of '), count)
    const money = (l) => Math.max(0, p.value(l, cost.key) ?? 0)
    const part = Math.round((100 * sum(dark.map(money))) / sum(p.leaves.map(money)))
    const blank = p.leaves.some((l) => p.value(l, cost.key) === undefined)
    says(h.text, `${part}% of the ${blank ? 'known ' : ''}${lower(cost.label ?? 'cost')}`)
    if (open && h.text.length < 80) assert.match(h.text, /[Aa]t least/)
    if (/capabilities$/.test(h.text)) has(h.text, `${dark.length} of ${p.leaves.length} capabilities`)
  },
  clockwork(p, s, h) {
    if (Number(s.values.cuts)) return
    const full = p.wired()
    const links = full.links()
    const after = new Map(full.leaves.map((l) => [l, closure(links, l, 'from', 'to')]))
    // A loop is one for the full model, and an open part tells about its own capabilities.
    const loop = full.leaves.filter((l) => after.get(l).has(l))
    const inside = loop.filter(p.isInside)
    const loops = new Set(inside.map((l) => loop.find((x) => after.get(l).has(x) && after.get(x).has(l))))
    const behind = full.leaves.filter(
      (l) => p.isInside(l) && !loop.includes(l) && loop.some((x) => after.get(x).has(l)),
    )
    if (!inside.length && !behind.length)
      return assert.match(
        h.text,
        loop.length || p.focus
          ? /no capability waits for (a loop|itself)/i
          : /no capability waits for itself/i,
      )
    if (!inside.length)
      return says(
        h.text,
        `no loop goes through it, but ${many(behind.length, 'capability')} ${behind.length > 1 ? 'wait' : 'waits'} for one`,
      )
    says(h.text, inside.length === full.leaves.length ? '' : String(inside.length > 2 ? inside.length : ''))
    says(h.text, loops.size === 1 ? 'in one loop' : `in ${loops.size} loops`)
    if (behind.length) says(h.text, `${behind.length} more wait`)
    assert.equal(size(h), inside.length + behind.length)
  },
  division(q, s, h) {
    // The links are below the picture, and an open part has only the links inside it.
    const p = new Plain(q.model, { focus: q.focus?.id, level: q.wired().level })
    const [kind, id] = String(s.values.part).includes(':') ? s.values.part.split(':') : ['', s.values.part]
    const items = kind
      ? p.items(kind)
      : p.domains.map((d) => ({ id: d.id, nodes: p.leaves.filter((l) => p.domain(l) === d) }))
    const me = items.find((i) => String(i.id) === id)
    const shared = new Set(kind ? items.filter((i) => i !== me).flatMap((i) => i.nodes) : [])
    const own = me.nodes.filter((l) => !shared.has(l))
    // A link must be cut when the part needs one that it does not have, or when the rest needs one that leaves.
    const cuts = p
      .links()
      .filter(
        (l) =>
          (me.nodes.includes(l.to) && !me.nodes.includes(l.from)) ||
          (own.includes(l.from) && !own.includes(l.to)),
      )
    const copies = new Set([...cuts.map((l) => l.from), ...me.nodes.filter((l) => shared.has(l))])
    if (!copies.size) return says(h.text, 'without a copy')
    has(h.text, `${copies.size} `)
    if (cuts.length) has(h.text, manyLinks(cuts.length, linkWord(p)))
    else has(h.text, `no ${linkWord(p)}`)
    assert.equal(size(h), copies.size)
  },
  pinball(p, s, h) {
    if (s.values.by === 'units') return
    const item = [...p.items('journeys'), ...p.items('products')].find(
      (i) => String(i.id) === s.values.journey && h.text.includes(i.name),
    )
    if (!item) return
    const steps = [...item.steps].sort((a, b) => (a.start ?? 0) - (b.start ?? 0))
    if (steps.some((x) => x.start !== undefined)) return
    const way = steps.map((x) => p.domain(x.node))
    const changes = way.filter((d, i) => i && d !== way[i - 1]).length
    const text = h.text.replace(item.name, '')
    if (!changes) return has(text, 'stays in one')
    has(
      text,
      `changes hands ${changes === 1 ? 'once' : changes === 2 ? 'twice' : changes + ' times'} in ${steps.length} steps`,
    )
    assert.equal(h.proof.rows.filter((r) => r.values[2]).length <= changes, true)
    if (!h.proof.more) assert.equal(h.proof.rows.filter((r) => r.values[2]).length, changes)
  },
  pulse(p, s, h) {
    const m = p.measure('load')
    const load = p
      .groups()
      .map((g) => loadOf(p, g, m.key))
      .filter(Boolean)
    if (m.limit === undefined || load.length < 2) return
    const over = load[0].map((_, i) => load.filter((v) => v[i] > m.limit).length)
    const most = top(over)
    const word = groupWord(p)
    const dark = p.leaves.flatMap(p.ends).some((l) => !Array.isArray(p.value(l, m.key)))
    if (!most) {
      const sure = dark ? ` with a known ${lower(m.label ?? 'load')}` : ''
      return says(h.text, `no ${word}${sure} has more work than its limit`)
    }
    // When some have no load, the others are not all of them. So the sentence has only their number.
    if (load.length < p.groups().length)
      assert.match(h.text, RegExp(`(^|[ :])(${most} (${word}|${plural(word)}) ha|one .* at a time)`, 'i'))
    else says(h.text, share(most, load.length, word, plural(word)))
    const at = over.flatMap((n, i) => (n === most ? [i] : []))
    if (at.length === 1)
      says(h.text, load[0].length === 12 && m.labels ? monthNames[at[0]] : ` ${at[0] + 1}`)
    else assert.ok(!/busiest time is/.test(h.text))
    assert.equal(size(h), most)
  },
  score(p, s, h) {
    const item = p.items('journeys').find((i) => String(i.id) === String(s.values.journey))
    if (!item || !/at the same time/.test(h.text) || /never/.test(h.text)) return
    const notes = item.steps.filter((x) => x.start !== undefined && x.end !== undefined)
    // Look at many moments. One of them must have as many domains as the headline says.
    const [a, b] = [Math.min(...notes.map((x) => x.start)), top(notes.map((x) => x.end))]
    const counts = Array.from({ length: 4000 }, (_, i) => a + ((i + 0.5) / 4000) * (b - a)).map(
      (t) => new Set(notes.filter((x) => x.start <= t && t < x.end).map((x) => p.domain(x.node))).size,
    )
    const word = topWord(p)
    has(h.text, share(top(counts), p.domains.length, word, plural(word)))
    // The rows are steps that are all at work at one moment.
    const from = top(h.proof.rows.map((r) => r.values[1])),
      to = Math.min(...h.proof.rows.map((r) => r.values[2]))
    assert.ok(from < to, 'the steps of the proof are at work at the same time')
    if (!h.proof.more) assert.equal(new Set(h.proof.rows.map((r) => r.values[0])).size, top(counts))
  },
  loom(p, s, h) {
    const items = p.items('programmes')
    if (!items.every((i) => typeof i.start === 'string') || items.length < 2) return
    const time = items.map((i) => [months(i.start), months(i.end)])
    const long = top(time.map((t) => t[1])) - Math.min(...time.map((t) => t[0]))
    if (long <= 8 || long > 48) return
    const many = p.groups().length > 44
    const all = many ? p.domains : p.groups()
    const quarter = (m) => Math.floor(m / 3)
    const load = all.map((g) => {
      const own = items.flatMap((i, k) =>
        i.nodes.some((l) => (many ? p.domain(l) : p.group(l)) === g) ? [time[k]] : [],
      )
      const at = own.map(
        ([a]) => own.filter(([x, y]) => quarter(x) <= quarter(a) && quarter(a) <= quarter(y)).length,
      )
      return own.length ? top(at) : 0
    })
    const most = top(load)
    if (most === 1) return says(h.text, 'no two programmes change the same')
    if (!most) return
    says(h.text, `${most} programmes`)
    assert.equal(h.nodes.length, load.filter((n) => n === most).length)
    if (h.nodes.length === 1) assert.equal(size(h), most)
  },
  redline(p, s, h) {
    // One domain is hidden, and it is a change when the other version shows it.
    if (((p.model.baseline?.roots ?? p.model.roots).length === 1) !== (p.model.roots.length === 1)) return
    const old = new Plain(p.model.baseline, { focus: p.focus && p.model.baseline ? p.focus.id : undefined })
    const inside = (q) =>
      new Map(
        [...q.all.values()].filter((n) => !p.focus || q.way(n).includes(q.focus)).map((n) => [n.id, n]),
      )
    const [now, was] = [inside(p), inside(old)]
    if (p.focus) for (const m of [now, was]) m.delete(p.focus.id)
    const up = (n) => (p.focus && n.up?.id === p.focus.id ? undefined : n.up?.id)
    const both = [...now.values()].filter((n) => was.has(n.id))
    const parts = {
      added: now.size - both.length,
      removed: was.size - both.length,
      renamed: both.filter((n) => n.name !== was.get(n.id).name).length,
      moved: both.filter((n) => up(n) !== up(was.get(n.id))).length,
    }
    const all = sum(Object.values(parts))
    if (all === 1) return says(h.text, 'one change since')
    if (!all) return assert.match(h.text, /same as in the earlier|no capability is added/i)
    has(h.text, `${all} changes`)
    for (const [word, n] of Object.entries(parts))
      if (n) has(h.text, `${n} ${word}`)
      else assert.ok(!h.text.includes(' ' + word))
    assert.equal(size(h), all)
  },
  zipper(p, s, h) {
    const [ours, theirs, choice] = ['maturity', 'partner', 'decision'].map((r) => p.measure(r)?.key)
    if (!choice) return
    // A line can hide more than one decision. Then the sentence counts the capabilities that have them.
    const named = [...p.all.values()].filter((n) => filled(n.raw[choice]) && (!p.focus || p.isInside(n)))
    // Without a decision in this part, the sentence is about the values.
    if (!named.length) return assert.ok(!/decision|keep/.test(h.text))
    const made = new Plain(p.model, { focus: p.focus?.id, level: top([1, ...named.map((n) => n.depth)]) })
    const kinds = new Map()
    for (const l of made.leaves) {
      const g = p.group(p.seen(l) ?? p.all.get(l.id)).id
      kinds.set(g, (kinds.get(g) ?? new Set()).add(made.value(l, choice)))
    }
    const mixed = [...kinds.values()].some((k) => k.size > 1)
    const rows =
      mixed || made.leaves.length !== p.groups().length
        ? made.leaves.map((l) => ({ v: made.value(l, choice) }))
        : p.groups().map((g) => ({ v: p.mean(g, choice) }))
    for (const [word, start] of [
      ['ours', /keep ours in (all |both |the only )?(\d*)/],
      ['theirs', /use .*? in (all |both |the only )?(\d*)/],
      ['new', /build (?:new in )?(all |both |the only )?(\d*)/],
    ]) {
      const n = rows.filter((r) => r.v === word).length
      if (h.text.includes(' have a decision') || h.text.includes(' has a decision')) {
        if (n) has(h.text, `${n} ${word}`)
        continue
      }
      const found = start.exec(h.text)
      assert.equal(Boolean(found), n > 0, word)
      if (found && !found[1]) assert.equal(Number(found[2]), n, word)
      if (found?.[1]) assert.equal(n, rows.length, word)
    }
    const open = rows.filter((r) => !r.v).length
    if (open && open < rows.length && !/ ha(ve|s) a decision/.test(h.text))
      has(h.text, `${open} ${open === 1 ? 'is' : 'are'} open`)
    assert.equal(size(h), rows.length)
  },
  eyes(p, s, h) {
    const items = p.items('programmes')
    const gaps = gapsOf(p)
    const dark = gaps.filter((g) => !items.some((i) => i.nodes.includes(g.l)))
    if (Number(s.values.month)) {
      const at = Math.min(...items.map((i) => months(i.start))) + Number(s.values.month) - 1
      const runs = (i) => months(i.start) <= at && months(i.end) >= at
      const work = gaps.filter((g) => items.some((i) => i.nodes.includes(g.l) && runs(i)))
      const wait = gaps.filter(
        (g) => !work.includes(g) && items.some((i) => i.nodes.includes(g.l) && months(i.start) > at),
      )
      has(h.text, `${monthNames[at % 12]} ${Math.floor(at / 12)}`)
      const some = gaps.length > 1 ? `${work.length || 'any'} of the ${gaps.length} ` : 'the only '
      has(h.text, `${work.length ? 'a' : 'no'} programme works on ${some}${leafWord(p).slice(0, 5)}`)
      return assert.equal(size(h), work.length + wait.length)
    }
    const word = leafWord(p)
    const sure = notAll(p) ? 'known to be ' : ''
    if (!gaps.length) return assert.match(h.text, /is below its target$/)
    if (dark.length && dark.length < gaps.length && / ha(s|ve) no programme$/.test(h.text)) {
      const [one, place] = word.split(/(?= at )/)
      const end = `${plural(one)}${place ?? ''} ${sure}below target ${dark.length === 1 ? 'has' : 'have'} no programme`
      says(h.text, `${big(dark.length)} of the ${big(gaps.length)} ${end}`)
      return assert.equal(size(h), dark.length)
    }
    const start = `${dark.length ? 'no' : 'a'} programme works on `
    if (gaps.length === 1) return says(h.text, `${start}the only ${word} ${sure}below its target`)
    const mean = p.leaves.some((l) => l.below.length) ? 'with a mean ' : ''
    const end = `${plural(word)} ${mean}${sure}below their target`
    if (!dark.length)
      says(h.text, `${start}${gaps.length === 2 ? 'both' : `each of the ${big(gaps.length)}`} ${end}`)
    else if (dark.length < gaps.length)
      says(h.text, `${start}${big(dark.length)} of the ${big(gaps.length)} ${end}`)
    else says(h.text, `${start}${gaps.length === 2 ? 'the two' : `any of the ${big(gaps.length)}`} ${end}`)
    assert.equal(size(h), dark.length || gaps.length)
  },
  forecast(p, s, h) {
    const load = p.measure('load')
    if (!p.items('programmes').every((i) => typeof i.start === 'string') || !p.model.asOf || !load.labels)
      return
    if (load.labels.length !== 12 || load.limit === undefined) return
    const inGroups = p.groups().some((g) => p.isGroup(g))
    const places = (inGroups || p.leaves.length > 140 ? p.groups() : p.leaves).filter((g) =>
      inGroups ? loadOf(p, g, load.key) : p.value(g, load.key),
    )
    const grade = p.measure('maturity')
    const items = p.items('programmes')
    const start = months(p.model.asOf) + 1
    // The storms of each month, where the first one is the month after the date of the model.
    const storms = Array.from({ length: 12 }, (_, k) => {
      const month = start + k
      return places.filter((g) => {
        const v = inGroups ? loadOf(p, g, load.key) : p.value(g, load.key)
        if (!v) return false
        const own = v.filter((_, i) => Math.floor((i * 12) / v.length + 1e-9) === month % 12)
        const work = items.filter(
          (i) =>
            i.nodes.some((l) => l === g || p.group(l) === g) &&
            months(i.start) <= month &&
            months(i.end) >= month,
        )
        const level = inGroups ? p.mean(g, grade.key) : p.value(g, grade.key)
        const [low, high] = grade.domain
        const weak =
          level === undefined ? 0 : 10 * (1 - Math.min(1, Math.max(0, (level - low) / (high - low))))
        return (100 * mean(own)) / load.limit + 5 * work.length + weak > 100 + 1e-9
      }).length
    })
    const picked = Number(s.values.month)
    const usual = s.params.find((x) => x.key === 'month').default
    const name = (k) => monthNames[(start + k) % 12]
    if (picked !== Number(usual)) {
      has(h.text, name(picked - 1))
      if (!storms[picked - 1]) return says(h.text, 'no ')
      return says(h.text, share(storms[picked - 1], places.length, '', '').trim())
    }
    const most = top(storms)
    if (!most) return says(h.text, 'no ')
    const worst = storms.flatMap((n, k) => (n === most ? [name(k)] : []))
    if (worst.length < 4) for (const m of worst) has(h.text, m)
    // A sentence that is too long has the number without the total.
    const end = bare(h.text).replaceAll(',', '')
    const [some, total] = /\d of /.test(end) ? [most, places.length] : [most]
    if (total) assert.match(end, RegExp(`(^| )${some} of (the )?${total} `))
    else
      assert.match(
        end,
        RegExp(`(^| )(${some}|${{ 1: 'the only', 2: 'both' }[some]}|all ${some}) [^:]*ha(s|ve) too`, 'i'),
      )
    assert.equal(size(h), most)
  },
  arrivals(p, s, h) {
    const items = p.items('programmes')
    const gate = s.values.gate && p.all.get(s.values.gate)
    const gaps = gapsOf(p, 1e-9).filter((g) => !gate || p.domain(g.l) === gate)
    const ends = gaps
      .map((g) => items.filter((i) => i.nodes.includes(g.l)).map((i) => i.end))
      .filter((e) => e.length)
    const none = gaps.length - ends.length
    if (!gaps.length) return assert.match(h.text, /at (its|their) target/)
    const text = gate ? h.text.replace(gate.short, '').replace(gate.name, '') : h.text
    const late = /(\d+) (is|are) late/.exec(text)
    const closes = ends.length - Number(late?.[1] ?? 0)
    const sure = notAll(p, gate) ? 'known ' : ''
    const count = p.leaves.some((l) => l.below.length)
      ? `${big(gaps.length)} ${plural(leafWord(p))} with a mean ${sure && 'known to be '}below their target`
      : `${big(gaps.length)} ${sure}gaps ${/ at .*/.exec(leafWord(p))?.[0].trim() ?? 'to the target'}`
    if (!ends.length)
      return assert.ok(
        gaps.length < 2 || (/no programme works on any of the /i.test(text) && text.includes(count)),
      )
    // The date of the model can make an end late, and this test does not know it.
    if (/none of|still open/.test(text)) return
    if (closes < gaps.length) has(text, `${big(closes)} of the ${count}`)
    else if (gaps.length > 1)
      has(text.toLowerCase(), gaps.length > 2 ? `all ${count}` : count.replace('2 ', 'both '))
    const said = /nobody works on (?:the other )?(\d+)/.exec(text)
    if (said) assert.equal(Number(said[1]), none)
    if (!late && ends.every((e) => e.every((x) => typeof x === 'string'))) {
      const last = top(ends.flat().map(months))
      has(text, `${monthNames[last % 12]} ${Math.floor(last / 12)}`)
    }
    // The rows are the things that the sentence counts, and not the times.
    assert.equal(size(h), closes)
  },
  table(p, s, h) {
    const item = p.items('programmes').find((i) => String(i.id) === String(s.values.programme))
    const units = p.items('units')
    const seats = units.length
      ? units.filter((u) => u.nodes.some((l) => item.nodes.includes(l))).length
      : new Set(item.nodes.map((l) => p.domain(l))).size
    const feel = new Set(
      p
        .links()
        .filter((l) => item.nodes.includes(l.from) && !item.nodes.includes(l.to))
        .map((l) => l.to),
    ).size
    const text = h.text.replace(item.name, '')
    if (!seats) return
    // The model gives the word: the owners of a hospital are its sites.
    const { label } = [...s.atlas.sets.values()].find((x) => x.role === 'units') ?? {}
    const kind = units.length ? label.toLowerCase().split(' ').at(-1).replace(/s$/, '') : topWord(p)
    if (/changes the work of/.test(text)) {
      const all = units.length || p.domains.length
      if (all > 1) says(text, `the work of ${share(seats, all, kind, plural(kind))}`)
      const said = /(\d+) other .* feels? it/.exec(text)
      if (said) assert.equal(Number(said[1]), feel)
      assert.equal(size(h), seats + feel)
    }
  },
  ascent(p, s, h) {
    const least = Number(s.values.gap)
    const usual = s.params.find((x) => x.key === 'capability').default
    // The climb is at the level of the links, or of the picture when that one is deeper. It goes through the ones
    // outside an open part that its own ones need. A customer of a group waits for each part of the group.
    const wire = p.wired()
    const deep = !(wire.level < p.level) ? wire : new Plain(p.model, { level: p.level })
    const all = [...deep.leaves.filter(p.isInside), ...wire.leaves.filter((l) => !p.isInside(l))]
    const low = gapsOf(wire, 0, least - 1e-9, all).map((g) => g.l)
    const parts = (id) => [
      ...deep.resolve(id).filter(p.isInside),
      ...wire.resolve(id).filter((l) => !p.isInside(l)),
    ]
    const links = p.model.links
      .flatMap((l) => parts(l.from).flatMap((from) => parts(l.to).map((to) => ({ from, to }))))
      .filter((l) => low.includes(l.from) && low.includes(l.to) && l.from !== l.to)
    const [after, before] = [
      ['from', 'to'],
      ['to', 'from'],
    ].map((way) => new Map(low.map((l) => [l, closure(links, l, ...way)])))
    for (const m of [after, before]) for (const [l, set] of m) set.delete(l)
    const own = low.filter(p.isInside)
    const gaps = low.filter((l) => own.includes(l) || own.some((x) => before.get(x).has(l)))
    if (own.length < 2) return
    const waits = (l) => [...after.get(l)].filter(p.isInside).length
    if (s.values.capability !== usual && own.some((l) => l.id === s.values.capability)) {
      const me = own.find((l) => l.id === s.values.capability)
      const [b, a] = [before.get(me).size, waits(me)]
      if (b) assert.match(h.text, RegExp(`waits? for ${b} other`))
      else has(h.text, 'can start now')
      if (/ for it$/.test(h.text)) has(h.text, a ? `${a} ` : 'no ')
      return assert.equal(size(h), a + b)
    }
    // A capability can start when it needs no other one, or only those that also need it.
    const free = gaps.filter((l) => [...before.get(l)].every((x) => after.get(l).has(x)))
    if (/^(In .*, )?improve/i.test(h.text)) {
      const most = top(free.map(waits))
      const best = free.filter((l) => waits(l) === most)
      const seen = best.filter(p.isInside).map((l) => p.seen(l).id)
      assert.deepEqual([...h.nodes].sort(), [...new Set(seen)].sort())
      if (!/together/.test(h.text)) assert.match(h.text, RegExp(`: ${most} (other|waits? for)`))
      // The rows are the ones that wait. With one name in the sentence, they are as many as its number.
      const waiting = new Set(best.flatMap((l) => [...after.get(l)].filter(p.isInside)))
      // The members of a loop start together, so they do not wait for each other.
      const loop = (l, x) => after.get(l).has(x) && before.get(l).has(x)
      if (/together/.test(h.text))
        for (const x of waiting) if (best.some((l) => loop(l, x))) waiting.delete(x)
      assert.equal(size(h), waiting.size)
    } else if (/can start now/.test(h.text)) {
      const start = free.filter(p.isInside).length
      if (/^(In .*, )?only 1 of the/i.test(h.text)) assert.equal(start, 1)
      else if (start < own.length)
        assert.match(h.text, RegExp(`\\b${start || 'no'} (of (the )?${own.length} |capabilit)`))
      else has(lower(h.text), share(own.length, own.length, 'capability'))
    }
  },
  chains(p, s, h) {
    if (Number(s.values.repairs)) return
    const [now, aim] = [p.measure('maturity'), p.measure('target')]
    const own = Object.entries(p.model.sets).find(([id]) => id === s.values.loads)?.[1]
    // A goal is as strong as the weakest capability that it names, and it can name one at each level.
    const goals = (own?.items ?? []).flatMap((i) => {
      const ids = new Set((i.capabilities ?? []).map((c) => c.capability ?? c))
      const list = [...ids].flatMap((id) =>
        p.all.has(id) && p.isInside(p.all.get(id)) ? p.all.get(id) : [],
      )
      const links = list.map((n) => {
        const [v, t] = [p.value(n, now.key), aim && p.value(n, aim.key)]
        const all = t ?? now.domain?.[1]
        if (all === undefined || all <= 0) throw new Unknown()
        return { n, s: v === undefined ? undefined : Math.min(1, v / all) }
      })
      return links.length ? [{ i, links, s: Math.min(...links.map((l) => l.s ?? Infinity)) }] : []
    })
    // A name above the open part stands for all that is in it.
    if (p.focus && !goals.length) return
    const known = goals.filter((g) => g.s < Infinity)
    assert.equal(size(h), goals.length)
    if (!known.length) return assert.match(h.text, /nobody knows the weakest one|name no capability with a/)
    const floor = Math.min(...known.map((g) => g.s))
    if (floor > 1 - 1e-9) return assert.match(h.text, / holds: |no capability with a value is below/i)
    const near = (x) => Math.abs(x - floor) < 1e-9
    const first = known.filter((g) => near(g.s))
    const weak = new Set(first.flatMap((g) => g.links.filter((l) => near(l.s ?? Infinity)).map((l) => l.n)))
    if (first.length > 1) says(h.text, share(first.length, goals.length, '', '').trim())
    else assert.ok(h.text.includes(first[0].i.name.split(' ')[0]), 'the goal that breaks first')
    if (weak.size === 1) {
      const [n] = weak
      assert.ok(h.text.includes(n.name) || h.text.includes(n.short), 'the weakest one is ' + n.name)
    }
    assert.deepEqual(h.proof.rows[0].values[0], Math.round(1000 * floor) / 10)
  },
  freight(p, s, h) {
    const wide = new Plain(p.model, { level: p.focus ? top(p.leaves.map((l) => l.depth)) : p.level })
    const pairs = new Map()
    for (const l of p.model.links ?? []) {
      const [a, b] = [wide.resolve(l.from), wide.resolve(l.to)]
      if (a.length > 1 || b.length > 1) throw new Unknown()
      if (a.length && b.length && a[0] !== b[0]) pairs.set(a[0].id + '>' + b[0].id, [a[0], b[0]])
    }
    const mine = [...pairs.values()].filter((x) => x.some(p.isInside))
    const others = p.leaves.map((l) => [l, mine.filter(([a]) => a.id === l.id).length])
    const most = top(others.map((x) => x[1]))
    if (!mine.length) return says(h.text, `no ${leafWord(p)} here has a link`)
    if (!most) return
    const best = others.filter((x) => x[1] === most).map((x) => x[0].id)
    if (s.values.capability !== s.params.find((x) => x.key === 'capability').default) {
      const id = s.values.capability
      return assert.equal(size(h), mine.filter((x) => x.some((n) => n.id === id)).length)
    }
    assert.deepEqual([...h.nodes].sort(), best.sort())
    assert.equal(h.proof.rows[0].values[0], most)
    const end = bare(h.text)
    if (best.length === 1 && !p.focus)
      assert.ok(
        end.startsWith(share(most, p.leaves.length, leafWord(p)).replace(/^./, (c) => c.toUpperCase())),
      )
    else if (p.leaves.length === 1) assert.match(end, / is needed by /)
    else if (best.length === 1) assert.match(end, RegExp(`^${many(most, 'other')} needs? `))
    else if (best.length < p.leaves.length) has(end, `needed the most: by ${many(most, 'other')} each`)
    assert.equal(size(h), others.filter((x) => x[1]).length)
  },
  regatta(p, s, h, list) {
    const [now, aim] = [p.measure('maturity').key, p.measure('target').key]
    const items = p.items('programmes')
    if (s.values.project || Number(s.values.month) || items.some((i) => typeof i.end !== 'string')) return
    // Without a date, the time of the model is the start of the first project.
    if (!p.model.asOf) return
    // A project that ended before the date of the model has no effect on what comes.
    const today = months(p.model.asOf)
    const ahead = items.filter((i) => months(i.end) + 1 > today)
    const parts = p.leaves
      .flatMap(p.ends)
      .map((e) => ({
        e,
        now: p.value(e, now),
        goal: p.value(e, aim),
        // An item names a capability at any level, and changes all that is in it.
        moves: ahead.some((i) =>
          (i.capabilities ?? []).some((c) => p.way(e).includes(p.all.get(c.capability ?? c))),
        ),
      }))
      .filter((x) => x.now !== undefined && x.goal !== undefined)
    if (!parts.length) return assert.match(h.text, /nobody knows its gap/)
    const gaps = parts.filter((x) => x.goal > x.now)
    if (!gaps.length) return assert.match(h.text, /at the target or above it/)
    const close = (text, v) => {
      const said = numbers(text)[0]
      const digits = /\.(\d+)/.exec(String(text).trim())?.[1].length ?? 0
      assert.ok(Math.abs(said - v) <= 0.5001 * 10 ** -digits + 1e-9, `${text} is not ${v}`)
    }
    const start = mean(parts.map((x) => x.now)),
      end = mean(parts.map((x) => (x.moves && x.goal > x.now ? x.goal : x.now)))
    const [, a, b] = / from (\S+) to (\S+)/.exec(h.text) ?? []
    if (b) {
      close(a, start)
      close(b.replace(/,$/, ''), end)
    } else {
      assert.ok(!gaps.some((x) => x.moves), 'a project moves one of them')
      close(/ is (\S+?),/.exec(h.text)[1], start)
    }
    // Look at the second sentence too: it counts at the lowest level, whatever the picture shows.
    const left = gaps.filter((x) => !x.moves).length
    const next = list.find((x) => / no project(: |$)/.test(x.text))
    if (!left || !next) return
    if (left < gaps.length) has(next.text, `${big(left)} of the ${big(gaps.length)} capabilit`)
    assert.equal(size(next), left)
  },
}
/** True when a capability has no maturity or no target, so nobody knows its gap. */
const notAll = (p, gate) =>
  p.leaves.some(
    (l) =>
      (!gate || p.domain(l) === gate) &&
      ['maturity', 'target'].some((r) => p.value(l, p.measure(r).key) === undefined),
  )
/** The gaps to the target that are larger than `more` and at least `least`. */
const gapsOf = (p, more = 0, least = 0, leaves = p.leaves) => {
  const [now, goal] = [p.measure('maturity').key, p.measure('target').key]
  return leaves
    .map((l) => ({ l, gap: (p.value(l, goal) ?? NaN) - (p.value(l, now) ?? NaN) }))
    .filter((g) => g.gap > more && g.gap >= least)
}
/** The load of a group: its own list, the list above it, or the mean of its capabilities. */
function loadOf(p, g, key) {
  if (p.isGroup(g) && filled(g.raw[key])) return g.raw[key]
  const lists = p.leaves
    .filter((l) => p.group(l) === g)
    .map((l) => p.value(l, key))
    .filter(Array.isArray)
  return lists.length ? lists[0].map((_, i) => mean(lists.map((v) => v[i]))) : undefined
}
/** The decision that most capabilities of a group have. When two are equal, the first one in the list. */
function voteOf(p, g, key) {
  if (p.isGroup(g) && filled(g.raw[key])) return g.raw[key]
  const votes = p.leaves.filter((l) => p.group(l) === g).flatMap((l) => p.value(l, key) ?? [])
  const n = (v) => votes.filter((x) => x === v).length
  return [...new Set(votes)].sort((a, b) => n(b) - n(a))[0]
}

// All headlines ---------------------------------------------------------------------------------

/** All pictures of a model that have their data, and their headlines. Returns the number of first headlines tested. */
function check(model, name, options = {}, atlas = new Atlas(model), ids = mine) {
  let tested = 0
  for (const id of ids) {
    const scene = picture(atlas, id, options)
    if (!scene) continue
    const list = headlines(scene)
    const where = `${name} ${id} ${JSON.stringify(options)}`
    sound(atlas, scene, list, where)
    if (!list.length) continue
    // The headline says what it counts: the capabilities of the last level, or the ones of the picture.
    const deep =
      ['eyes', 'arrivals'].includes(id) &&
      !/ on average | groups? | subgroups? | at level \d/.test(list[0].text)
    const plain = new Plain(model, {
      focus: id === 'outage' ? undefined : options.focus,
      level: deep ? undefined : shownAt(id, atlas, scene),
    })
    try {
      first[id](plain, scene, list[0], list)
      tested++
    } catch (e) {
      if (e instanceof Unknown) continue
      e.message = `${where}: "${list[0].text}"\n${e.message}`
      throw e
    }
  }
  return tested
}
/** The level of the picture, for a view whose sentence is the same at each level. */
const shownAt = (id, atlas, scene) =>
  atlas.full.levels.length > 3 && !['outage', 'redline', 'pulse'].includes(id)
    ? Math.max(...scene.atlas.leaves.map((l) => atlas.full.find(l.id).depth))
    : undefined

for (const name of samples)
  test(`${name}: the numbers are true, and the sentences are correct`, () => {
    const model = read(name)
    const tested = check(model, name)
    if (name !== 'small-city') assert.ok(tested >= 18, 'only ' + tested + ' views')
  })

test('an opened domain has its own numbers and says so', () => {
  for (const name of ['retail-bank', 'city-hospital', 'telecom-operator']) {
    const model = read(name)
    const atlas = new Atlas(model)
    for (const d of model.roots) {
      check(model, name, { focus: d.id }, atlas)
      // The outage and the compass count in the full model, so their sentences do not start with the part.
      for (const id of mine.filter((x) => !['outage', 'compass'].includes(x))) {
        const scene = picture(atlas, id, { focus: d.id })
        for (const h of scene ? headlines(scene) : []) {
          assert.ok(
            h.text.startsWith(`In ${d.short ?? d.name},`) || h.text.startsWith(`In ${d.name},`),
            h.text,
          )
        }
      }
    }
  }
})

test('other settings give other sentences, and they are true too', () => {
  let changed = 0
  for (const name of ['retail-bank', 'university']) {
    const model = read(name)
    const atlas = new Atlas(model)
    for (const id of mine) {
      const usual = picture(atlas, id)
      if (!usual) continue
      const before = headlines(usual)[0]?.text
      for (const p of usual.params) {
        const all =
          p.type === 'capability'
            ? atlas.leaves.map((l) => l.id)
            : p.type === 'range'
              ? [p.min, (p.min + p.max) / 2, p.max].map(
                  (v) => p.min + Math.round((v - p.min) / p.step) * p.step,
                )
              : p.options.map((o) => o.value)
        const some = all.filter((_, i) => i % Math.ceil(all.length / 9) === 0)
        for (const value of some) {
          check(model, name, { params: { [p.key]: value } }, atlas, [id])
          const now = headlines(draw(atlas, viewOf.get(id), { params: { [p.key]: value } }))[0]?.text
          if (now !== before) changed++
        }
      }
    }
  }
  assert.ok(changed > 80, 'only ' + changed + ' settings change the headline')
})

test('a large model: each sentence names its level, or counts the last one', () => {
  const model = read('universal-bank')
  const atlas = new Atlas(model)
  assert.ok(check(model, 'universal-bank', {}, atlas) >= 18)
  for (const id of ['2', '5', '11']) check(model, 'universal-bank', { focus: id }, atlas)
  // In a model with many levels, "capabilities" alone can be the ones of any level. So the sentence names the level,
  // or the rule does when there is no room.
  // A change and a link of a goal can be at each level.
  for (const options of [{}, { detail: 2 }, { detail: 3 }, { focus: '5' }])
    for (const id of mine) {
      const scene = picture(atlas, id, options)
      for (const h of scene ? headlines(scene) : []) {
        assert.ok(!/^At level/.test(h.text), h.text)
        if (/\bcapabilit(y|ies)\b/.test(h.text) && !['redline', 'chains'].includes(id))
          assert.match(h.text + h.proof.how, /at level \d|at the lowest level/, id + ': ' + h.text)
      }
    }
  // The outage view follows each capability at the last level.
  const scene = picture(atlas, 'outage')
  const [h] = headlines(scene)
  assert.ok(size(h) > 1000)
  assert.equal(numbers(h.text.replace(/^.*?hours/, ''))[0], size(h))
})

test('a headline takes less than a moment, also for a large model', () => {
  const atlas = new Atlas(read('universal-bank'))
  for (const id of mine) {
    const scene = picture(atlas, id)
    if (!scene) continue
    const start = performance.now()
    headlines(scene)
    // It is below 50 ms on a quiet computer. The test permits more, because other tests run beside it.
    assert.ok(performance.now() - start < 400, id)
  }
})

test('all rows are there for a person who wants to count again', () => {
  for (const name of ['retail-bank', 'universal-bank']) {
    const atlas = new Atlas(read(name))
    for (const { id } of views) {
      const scene = picture(atlas, id)
      if (!scene) continue
      const [short, long] = [headlines(scene), headlines(scene, { rows: Infinity })]
      assert.deepEqual(
        long.map((h) => h.text),
        short.map((h) => h.text),
      )
      for (const [i, h] of long.entries()) {
        const at = `${name} ${id}: ${h.text}`
        assert.equal(h.proof.more, undefined, at)
        assert.equal(h.proof.rows.length, size(short[i]), at)
        assert.deepEqual(h.proof.rows.slice(0, 12), short[i].proof.rows, at)
        assert.ok(
          h.proof.rows.every((r) => r.name && r.values.length === h.proof.columns.length),
          at,
        )
        // The text says how many there are, but only when some are missing.
        const all = `The complete list has ${big(h.proof.rows.length)} rows.`
        assert.equal(short[i].proof.how, short[i].proof.more ? `${h.proof.how} ${all}` : h.proof.how, at)
      }
    }
  }
  const [none] = headlines(picture(new Atlas(read('retail-bank')), 'eyes'), { rows: 0 })
  assert.deepEqual([none.proof.rows.length, none.proof.more], [0, 14])
})

test('a stop and a failure that stays do not disagree', () => {
  // The outage ends after some hours, and the wave does not. So each one that an outage stops is also in the wave,
  // and not later there.
  const model = read('retail-bank')
  const atlas = new Atlas(model)
  let seen = 0
  for (const l of atlas.leaves) {
    const all = (id, params) => headlines(draw(atlas, viewOf.get(id), { params }), { rows: Infinity })
    const [stop] = all('outage', { capability: l.id, hours: 8 })
    const day = all('shockwave', { capability: l.id, hours: 24 })[0]
    const soon = new Map(day.proof.rows.map((r) => [r.id, r.values[0]]))
    for (const r of stop.proof.rows) {
      if (typeof r.values[0] !== 'number' || r.values[0] > 24) continue
      assert.ok(soon.get(r.id) <= r.values[0], `${l.name} and ${r.name}: ${soon.get(r.id)}, ${r.values[0]}`)
      seen++
    }
    assert.match(day.text, / stays down, /)
    assert.match(day.proof.how, /In the view Outage it starts again/)
  }
  assert.ok(seen > 150, 'only ' + seen + ' pairs')
})

// Unusual models ----------------------------------------------------------------------------------

const all = [1, 2, 3, 4, 5, 6]
const plainData = {
  maturity: 3,
  target: 4,
  importance: 3,
  cost: 1,
  load: [5, 5, 5, 5],
  partner: 3,
  decision: 'ours',
}
const equal = () => ({
  name: 'Equal',
  asOf: '2027-01-01',
  roots: all.map((d) => ({
    id: 'd' + d,
    name: 'Domain ' + d,
    children: [1, 2].map((k) => cap(`c${d}${k}`, `Cap ${d}${k}`, { ...plainData })),
  })),
  measures,
  links: all.flatMap((d) => [
    { from: `c${d}1`, to: `c${d}2`, delay: 1 },
    { from: `c${d}2`, to: `c${(d % 6) + 1}1`, delay: 1 },
  ]),
  sets: {
    journeys: {
      role: 'journeys',
      items: all.map((d) => ({ id: 'j' + d, name: 'J' + d, capabilities: [`c${d}1`, `c${(d % 6) + 1}1`] })),
    },
    systems: {
      role: 'systems',
      items: all.map((d) => ({
        id: 's' + d,
        name: 'S' + d,
        state: 'end-of-support',
        capabilities: [`c${d}1`],
      })),
    },
    units: {
      role: 'units',
      items: all.map((d) => ({ id: 'u' + d, name: 'U' + d, capabilities: [`c${d}1`, `c${d}2`] })),
    },
    products: {
      role: 'products',
      items: all.map((d) => ({ id: 'p' + d, name: 'P' + d, capabilities: [`c${d}1`] })),
    },
    programmes: {
      role: 'programmes',
      items: all.map((d) => ({
        id: 'g' + d,
        name: 'G' + d,
        start: '2027-01',
        end: '2027-12',
        capabilities: [`c${d}1`, `c${d}2`],
      })),
    },
  },
})
const texts = (model, id, options) => {
  const scene = picture(new Atlas(model), id, options)
  return scene ? headlines(scene).map((h) => h.text) : undefined
}

test('when all values are equal, no capability is the largest one', () => {
  check(equal(), 'equal')
  for (const id of mine)
    for (const text of texts(equal(), id) ?? [])
      assert.ok(
        !/more than any other|the strongest|the busiest|the best time|the easiest|the largest/.test(text),
        text,
      )
  assert.equal(
    texts(equal(), 'transit')[0],
    '6 capabilities are each on 2 of the 6 journeys, and no other one is on more',
  )
  assert.equal(
    texts(equal(), 'eyes')[0],
    'A programme works on each of the 12 capabilities below their target',
  )
  assert.equal(texts(equal(), 'clockwork')[0], 'All 12 capabilities wait for each other in one loop')
})

test('a value that is absent is not a low one, and the sentence says that it is absent', () => {
  for (const name of ['retail-bank', 'city-hospital', 'insurer', 'electricity-grid']) {
    const model = withHoles(read(name), 0.4)
    const atlas = new Atlas(model)
    check(model, name + ' with holes', {}, atlas)
    for (const id of ['eyes', 'arrivals', 'regatta', 'ascent'])
      for (const h of headlines(picture(atlas, id)))
        if (/ gaps? | below .*target/.test(h.text) && !/^\d+ .* at or above target/.test(h.text))
          assert.match(h.text, /known|with both values/, id)
    for (const d of model.roots) check(model, name + ' with holes', { focus: d.id }, atlas)
  }
})

test('two equal maxima are both in the sentence', () => {
  const model = equal()
  model.sets.journeys.items.push({ id: 'x', name: 'X', capabilities: ['c11', 'c31'] })
  const [text] = texts(model, 'transit')
  assert.match(text, /^Cap 11 and Cap 31 are each on 3 of the 7 journeys/)
  model.roots[1].children[0].load = [5, 9, 5, 5]
  model.measures = { ...measures, load: { role: 'load' } }
  model.roots[2].children[1].load = [5, 5, 9, 5]
  // The mean of the domain is the same for both.
  assert.equal(texts(model, 'pulse')[0], 'The highest load is 7, in 2 domains')
})

test('a model with one domain, and a model with one capability', () => {
  const small = equal()
  const ids = new Set(['c11', 'c12'])
  const only = (list) => list.map((i) => ({ ...i, capabilities: i.capabilities.filter((c) => ids.has(c)) }))
  const one = {
    ...small,
    roots: small.roots.slice(0, 1),
    links: small.links.slice(0, 1),
    sets: Object.fromEntries(
      Object.entries(small.sets).map(([k, s]) => [k, { ...s, items: only(s.items.slice(0, 2)) }]),
    ),
  }
  check(one, 'one domain')
  assert.equal(texts(one, 'outage')[0], 'If Cap 11 stops for 8 hours, the only other capability stops too')
  const single = {
    name: 'Single',
    roots: [cap('c11', 'Everything', { ...plainData })],
    measures,
    links: [],
    sets: { journeys: one.sets.journeys, programmes: one.sets.programmes, systems: one.sets.systems },
  }
  check(single, 'one capability')
  assert.equal(
    texts(single, 'eyes')[0],
    'A programme works on the only capability below its target: Everything',
  )
})

test('no measures, no sets, empty sets and values that are absent', () => {
  const bare = {
    name: 'Bare',
    roots: [{ id: 'a', name: 'A', children: [cap('a1', 'One'), cap('a2', 'Two')] }, cap('b', 'B')],
  }
  check(bare, 'bare')
  check({ ...bare, links: [{ from: 'a1', to: 'b' }] }, 'only a link')
  const sparse = {
    ...bare,
    roots: [
      {
        id: 'a',
        name: 'Alpha',
        children: [
          {
            id: 'g',
            name: 'Group one',
            children: [
              cap('a1', 'One', { maturity: 2 }),
              cap('a2', 'Two', { target: 4 }),
              cap('a3', 'Three'),
            ],
          },
          cap('h', 'Loose'),
        ],
      },
      {
        id: 'b',
        name: 'Beta',
        children: [
          cap('b1', 'Four', { maturity: 120, target: 150, cost: -5 }),
          cap('b2', 'Five', { maturity: -20, target: 150 }),
        ],
      },
      { id: 'e', name: 'Empty' },
    ],
    measures: {
      maturity: { role: 'maturity', unit: '%' },
      target: { role: 'target', unit: '%' },
      cost: { role: 'cost' },
    },
    links: [
      { from: 'a1', to: 'b1' },
      { from: 'a1', to: 'b2' },
      { from: 'h', to: 'a1' },
    ],
    sets: {
      journeys: {
        role: 'journeys',
        items: [
          { id: '1', name: 'Short', capabilities: ['a1'] },
          { id: '2', name: 'None', capabilities: [] },
        ],
      },
      systems: { role: 'systems', items: [{ id: '1', name: 'S', capabilities: ['a1'] }] },
      units: { role: 'units', items: [{ id: '1', name: 'U', capabilities: ['a2'] }] },
      programmes: {
        role: 'programmes',
        items: [
          { id: '1', name: 'P', capabilities: ['a3', 'b1'] },
          { id: '2', name: 'Q', capabilities: [] },
        ],
      },
    },
  }
  check(sparse, 'sparse')
  // A value that is absent is not a gap of zero, and the proof tells how many there are.
  const [h] = headlines(picture(new Atlas(sparse), 'eyes'))
  assert.equal(h.text, 'No programme works on 1 of the 2 capabilities known to be below their target')
  assert.match(h.proof.how, /5 capabilities without one of these values do not count/)
  // No programme has a date, and then nobody knows the order. A programme changes one group in Alpha, so it is not
  // true that no programme changes Alpha.
  assert.deepEqual(texts(sparse, 'loom').slice(0, 2), [
    'No programme has a start and an end, so nobody knows which ones come at the same time',
    'No programme changes Empty and Loose',
  ])
  // The sum of the money is below zero, so there is no share.
  assert.ok(!texts(sparse, 'iceberg').some((t) => t.includes('%')))
})

test('long names, names with a comma or an "and", and two capabilities with one name', () => {
  const long =
    'The coordination of all international relations with the other public institutions of the continent'
  const model = {
    name: 'Names',
    asOf: '2027-01-01',
    roots: [
      {
        id: 'x',
        name: 'Research, development and design',
        children: [
          cap('x1', 'Search and rescue, coast', { maturity: 1, target: 5, cost: 3, load: [9, 1, 9, 1] }),
          cap('x2', 'Level 3 support', { maturity: 1, target: 5, cost: 3, load: [9, 9, 1, 1] }),
          cap('x3', 'Support', { maturity: 2, target: 5, cost: 9, load: [9, 9, 1, 1] }),
        ],
      },
      {
        id: 'y',
        name: 'Help',
        children: [
          cap('y1', 'Support', { maturity: 1, target: 5, cost: 300, load: [1, 1, 1, 9] }),
          cap('y2', long, { maturity: 4, target: 5, cost: 3 }),
        ],
      },
      {
        id: 'z',
        name: 'Mobile, fixed and TV',
        children: [
          cap('z1', 'R&D', { maturity: 4, target: 3, cost: -3 }),
          cap('z2', 'Cash, cards and cheques', { cost: 0 }),
        ],
      },
    ],
    measures,
    links: [
      { from: 'x1', to: 'y1', delay: 1 },
      { from: 'x1', to: 'y2', delay: 1 },
      { from: 'x2', to: 'x1', delay: 3 },
      { from: 'y2', to: 'z2', delay: 2 },
      { from: 'z2', to: 'x3' },
      { from: 'x3', to: 'z2', delay: 2 },
      { from: 'y2', to: 'y1', delay: 2 },
    ],
    sets: {
      journeys: {
        role: 'journeys',
        items: [
          { id: '1', name: 'From order, to cash and back', capabilities: ['x1', 'y1', 'x2', 'y2'] },
          { id: '2', name: 'B and C', capabilities: ['x1', 'y1'] },
        ],
      },
      systems: {
        role: 'systems',
        items: [
          { id: '1', name: 'Old, and new', state: 'end-of-support', capabilities: ['x1', 'y1'] },
          { id: '2', name: long, state: 'end-of-support', capabilities: ['x2', 'y2'] },
        ],
      },
      units: {
        role: 'units',
        items: [
          { id: '1', name: 'Sales, marketing and service', capabilities: ['x1', 'y1', 'x2'] },
          { id: '2', name: 'Second', capabilities: ['y2', 'x1'] },
        ],
      },
      programmes: {
        role: 'programmes',
        items: [
          {
            id: '1',
            name: 'Plan A, B and C',
            start: '2027-01',
            end: '2027-04',
            capabilities: ['x1', 'y1'],
          },
          { id: '2', name: 'Z', start: '2027-05', end: '2028-04', capabilities: ['x2', 'x1', 'z1'] },
        ],
      },
    },
  }
  check(model, 'names')
  assert.equal(
    texts(model, 'transit')[0],
    '“Search and rescue, coast”, and Support (Help) are each on both journeys, the most of all',
  )
  // The names stand in the sentence only in one way, so a reader knows which Support it is.
  for (const id of mine)
    for (const text of texts(model, id) ?? [])
      assert.ok(!/(?<!Level 3 )\bSupport\b(?! \()/.test(text), text)
  // Two programmes in one quarter, but the first one ends before the second one starts.
  assert.match(texts(model, 'loom')[0], /in one quarter: Q2 2027$/)
})

test('an earlier version with the same tree, with one change, and with other values only', () => {
  const same = { ...equal(), baseline: equal() }
  assert.equal(texts(same, 'redline')[0], 'The capabilities are the same as in the earlier version')
  const values = { ...equal(), baseline: equal() }
  values.roots[0].children[0].cost = 7.25
  assert.deepEqual(texts(values, 'redline'), [
    'No capability is added, removed, renamed or moved, but 1 has a new value',
    'The cost goes up from 12 to 18.25 million euro',
  ])
  const one = { ...equal(), baseline: equal() }
  one.roots[0].children.push(cap('n', 'Extra', { cost: 4 }))
  assert.equal(texts(one, 'redline')[0], 'One change since the earlier version: Extra is added')
  for (const [name, m] of Object.entries({ same, values, one })) check(m, name)
})

test('when the data does not answer, the headline says so', () => {
  const change = (f) => {
    const model = equal()
    f(model)
    return model
  }
  // Without a date, nobody knows which programmes come at the same time.
  const undated = change((m) => m.sets.programmes.items.forEach((i) => (delete i.start, delete i.end)))
  assert.equal(
    texts(undated, 'loom')[0],
    'No programme has a start and an end, so nobody knows which ones come at the same time',
  )
  // A state that CapViz cannot read is not the same as support, and no state at all is not either.
  const silent = change((m) => m.sets.systems.items.forEach((i) => delete i.state))
  assert.match(texts(silent, 'bedrock')[0], /^The model does not say which systems have support/)
  const strange = change((m) => m.sets.systems.items.forEach((i) => (i.state = 'blue')))
  for (const text of texts(strange, 'bedrock'))
    assert.ok(!/at the end|no system is|none of/i.test(text), text)
  const vague = change((m) => m.roots.forEach((r) => r.children.forEach((c) => delete c.maturity)))
  for (const id of ['chains', 'regatta'])
    for (const text of texts(vague, id) ?? []) assert.match(text, /nobody knows|no maturity/, id)
  const alone = change((m) => (m.links = []))
  for (const text of texts(alone, 'freight') ?? []) assert.match(text, /^No capability here has a link/)
  const idle = change((m) => (m.sets.programmes.items = []))
  for (const text of (texts(idle, 'regatta') ?? []).slice(0, 1))
    assert.match(text, /no project|has no projects/i)
})

test('the odd models of the other half', () => {
  let tested = 0
  for (const [name, make] of Object.entries(odd)) {
    const model = make()
    tested += check(model, name)
    for (const d of model.roots.slice(0, 2)) if (d.children) check(model, name, { focus: d.id })
  }
  assert.ok(tested > 100, 'only ' + tested)
})

// For more models: FIRST=1000 MODELS=5000 node --test tests/answer-headb.test.mjs
test('random models: the numbers are true, and the sentences are correct', () => {
  const start = Number(process.env.FIRST ?? 1)
  let tested = 0
  for (let seed = start; seed < start + Number(process.env.MODELS ?? 90); seed++) {
    const model = randomModel(seed)
    if (seed % 3 === 0)
      model.baseline = {
        ...randomModel(seed),
        roots: randomModel(seed + 1).roots,
        sets: undefined,
        links: undefined,
      }
    tested += check(model, 'random ' + seed)
    if (seed % 5 === 0) for (const d of model.roots) check(model, 'random ' + seed, { focus: d.id })
  }
  assert.ok(tested > 1000 || process.env.MODELS, 'only ' + tested + ' headlines')
})
