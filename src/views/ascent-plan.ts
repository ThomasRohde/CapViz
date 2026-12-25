import type { Node } from '../model/types.js'

/** Capabilities that climb together. Most teams have one member. A loop of links makes a larger team. */
export interface Team {
  members: Node[]
  /** The camp, from 1. A team stands one camp above the highest team that it needs. */
  camp: number
  /** The teams that must be ready first. */
  needs: Set<Team>
}

/** One capability supplies another one. */
export interface Rope {
  from: Node
  to: Node
}

/** A team with more members than this has a field of snow with some rows, and not a ledge. */
const LEDGE = 8
export const isLarge = (team: Team) => team.members.length > LEDGE

export interface Plan {
  /** The teams of each camp, from the lowest one. */
  camps: Team[][]
  /** All capabilities on the mountain, and their teams. */
  team: Map<Node, Team>
  /** Who supplies whom on the mountain. */
  links: readonly Rope[]
  /** For each capability, the suppliers in the camp just below. They decide where it stands. */
  ropes: Rope[]
  /** One of the longest chains, from the base to the top. */
  route: Node[]
  /** The other capabilities of the open part that wait for this one, directly or not. */
  after: Map<Node, Set<Node>>
  /** The other capabilities that this one waits for, directly or not. */
  before: Map<Node, Set<Node>>
  /** One of the longest chains through a capability, from the base to the top. */
  through: (node: Node) => Node[]
}

/** Find the groups in which each capability needs all others: the method of Tarjan. */
function teamsOf(nodes: readonly Node[], suppliers: ReadonlyMap<Node, readonly Node[]>): Team[] {
  const seen = new Map<Node, number>(),
    low = new Map<Node, number>()
  const stack: Node[] = [],
    open = new Set<Node>()
  const teams: Team[] = []
  const visit = (x: Node) => {
    const mine = seen.size
    seen.set(x, mine)
    low.set(x, mine)
    stack.push(x)
    open.add(x)
    for (const y of suppliers.get(x)!) {
      if (!seen.has(y)) {
        visit(y)
        low.set(x, Math.min(low.get(x)!, low.get(y)!))
      } else if (open.has(y)) low.set(x, Math.min(low.get(x)!, seen.get(y)!))
    }
    if (low.get(x) !== mine) return
    const members: Node[] = []
    for (;;) {
      const y = stack.pop()!
      open.delete(y)
      members.push(y)
      if (y === x) break
    }
    teams.push({
      members: members.sort((a, b) => place.get(a)! - place.get(b)!),
      camp: 0,
      needs: new Set(),
    })
  }
  const place = new Map(nodes.map((x, i) => [x, i]))
  for (const x of nodes) if (!seen.has(x)) visit(x)
  return teams
}

/** The way from one member of a team to another one, along the links in the team. */
function within(team: Team, from: Node, to: Node, customers: ReadonlyMap<Node, readonly Node[]>): Node[] {
  const before = new Map<Node, Node | undefined>([[from, undefined]])
  const queue = [from]
  for (const x of queue) {
    if (x === to) break
    for (const y of customers.get(x)!)
      if (team.members.includes(y) && !before.has(y)) {
        before.set(y, x)
        queue.push(y)
      }
  }
  const way: Node[] = []
  for (let x: Node | undefined = to; x; x = before.get(x)) way.unshift(x)
  return way
}

/**
 * The order of the work. A capability can only reach its target when its suppliers have reached theirs,
 * so the longest chain below it decides its camp. `value` tells which chain matters most.
 */
export function plan(
  nodes: readonly Node[],
  all: readonly Rope[],
  value: (n: Node) => number,
  /** The open part. The others are on the mountain only because something in it waits for them. */
  mine: ReadonlySet<Node>,
): Plan {
  const inside = new Set(nodes)
  const links = all.filter(({ from, to }) => inside.has(from) && inside.has(to))
  const suppliers = new Map<Node, Node[]>(nodes.map((l) => [l, []])),
    customers = new Map<Node, Node[]>(nodes.map((l) => [l, []]))
  for (const { from, to } of links) {
    suppliers.get(to)!.push(from)
    customers.get(from)!.push(to)
  }
  const teams = teamsOf(nodes, suppliers)
  const team = new Map(teams.flatMap((t) => t.members.map((m): [Node, Team] => [m, t])))
  // Tarjan gives the suppliers first, so each camp is known when a team needs it.
  for (const t of teams) {
    for (const m of t.members)
      for (const s of suppliers.get(m)!) if (team.get(s) !== t) t.needs.add(team.get(s)!)
    t.camp = 1 + Math.max(0, ...[...t.needs].map((x) => x.camp))
  }
  const camps: Team[][] = []
  for (const t of teams) (camps[t.camp - 1] ??= []).push(t)
  const place = new Map(nodes.map((x, i) => [x, i]))
  for (const list of camps) list.sort((a, b) => place.get(a.members[0])! - place.get(b.members[0])!)

  const ropes = nodes.flatMap((to) =>
    suppliers
      .get(to)!
      .filter((from) => team.get(from)!.camp === team.get(to)!.camp - 1)
      .map((from) => ({ from, to })),
  )

  const best = (list: readonly Node[]) => list.reduce((x, y) => (value(y) > value(x) ? y : x))
  // The number of camps above each team, along its own customers. The suppliers come first in `teams`.
  const above = new Map<Team, number>(teams.map((t) => [t, 0]))
  for (const t of [...teams].reverse())
    for (const s of t.needs) above.set(s, Math.max(above.get(s)!, above.get(t)! + 1))

  const through = (node: Node): Node[] => {
    const route = [node]
    // Down to the base: always a supplier in the camp just below.
    for (let at = node; ; at = route[0]) {
      const t = team.get(at)!
      const down = ropes.filter((r) => team.get(r.to) === t)
      if (!down.length) break
      const next = best(down.map((r) => r.from))
      route.unshift(...within(t, down.find((r) => r.from === next)!.to, at, customers).slice(0, -1))
      route.unshift(next)
    }
    // Up to the top: always a customer that has the most camps above it.
    for (let at = node; ; at = route[route.length - 1]) {
      const t = team.get(at)!
      const up = t.members.flatMap((from) =>
        customers
          .get(from)!
          .filter((to) => team.get(to) !== t && above.get(team.get(to)!) === above.get(t)! - 1)
          .map((to) => ({ from, to })),
      )
      if (!up.length) break
      const next = best(up.map((r) => r.to))
      route.push(...within(t, at, up.find((r) => r.to === next)!.from, customers).slice(1), next)
    }
    return route
  }
  const route = camps.length ? through(best(camps[camps.length - 1].flatMap((t) => t.members))) : []

  const reach = (ways: ReadonlyMap<Node, readonly Node[]>, counts: (n: Node) => boolean) =>
    new Map(
      nodes.map((x): [Node, Set<Node>] => {
        const found = new Set<Node>([x])
        for (const y of found) for (const z of ways.get(y)!) found.add(z)
        found.delete(x)
        for (const y of found) if (!counts(y)) found.delete(y)
        return [x, found]
      }),
    )
  // These take the most time in a large model, and a test of a smallest gap does not need them.
  let after: Map<Node, Set<Node>> | undefined, before: Map<Node, Set<Node>> | undefined
  return {
    ...{ camps, team, links, ropes, route, through },
    get after() {
      return (after ??= reach(customers, (x) => mine.has(x)))
    },
    get before() {
      return (before ??= reach(suppliers, () => true))
    },
  }
}
