import { advanceBullet, createGame, hitWall, moveTank, step, STEP, type Fighter, type Game, type Input, type Tank } from './simulation.ts'

export const roster = [
  { name: 'Claude Fable 5.2', short: 'Fable', color: '#c46642' },
  { name: 'GPT 6.2 Astra', short: 'Astra', color: '#a4adb2' },
  { name: 'Gemini v4 Hyd', short: 'Gemini', color: '#9674b7' },
  { name: 'DeepSeek 4.1f', short: 'DeepSeek', color: '#547dc0' },
  { name: 'DouBao 2.1', short: 'DouBao', color: '#ce5996' },
  { name: 'Grok 4.7', short: 'Grok', color: '#494e47' },
]
export const ROUND_LIMIT = 60
export const MATCH_LENGTH = 100
const DECISION_TICKS = 7
const BATTLE_HP = 5
export const SAMPLE_DT = 0.075
export const SAMPLES = 12
const idle = { drive: 0, turn: 0, fire: false }
export type Point = { x: number; y: number }
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const cell = (p: Point) => Math.floor(p.x / 80) + Math.floor(p.y / 80) * 9
const center = (n: number) => ({ x: (n % 9) * 80 + 40, y: Math.floor(n / 9) * 80 + 40 })
const clear = (a: Point, b: Point) => hitWall(a.x, a.y, b.x - a.x, b.y - a.y).time === Infinity

// The maze is fixed. Cache shortest paths between its open cell centers.
const graph = Array.from({ length: 45 }, (_, n) => [n - 1, n + 1, n - 9, n + 9].filter(m =>
  m >= 0 && m < 45 && distance(center(n), center(m)) === 80 && clear(center(n), center(m))))
const paths = graph.map((_, start) => {
  const first = Array<number>(45).fill(-1)
  const queue = [start]
  first[start] = start
  for (let i = 0; i < queue.length; i++) {
    const here = queue[i]
    for (const next of graph[here]) {
      if (first[next] !== -1) continue
      first[next] = here === start ? next : first[here]
      queue.push(next)
    }
  }
  return first
})

function route(tank: Tank, target: Tank) {
  const start = cell(tank), next = paths[start][cell(target)]
  if (start === cell(target)) return target
  const waypoint = center(next < 0 ? start : next)
  // Keep the whole chassis clear of the inside corner when cutting diagonally.
  const length = distance(tank, waypoint) || 1
  const nx = -(waypoint.y - tank.y) * 16 / length, ny = (waypoint.x - tank.x) * 16 / length
  for (const side of [-1, 1]) {
    if (!clear({ x: tank.x + side * nx, y: tank.y + side * ny },
      { x: waypoint.x + side * nx, y: waypoint.y + side * ny })) return center(start)
  }
  return waypoint
}

function forecast(game: Game) {
  return game.bullets.map(original => {
    const bullet = { ...original }
    const samples = []
    for (let i = 0; i < SAMPLES && bullet.life > 0; i++) {
      advanceBullet(bullet, SAMPLE_DT)
      samples.push({ x: bullet.x, y: bullet.y, armed: bullet.armed })
    }
    return { owner: bullet.owner, start: original, samples }
  })
}
type Tracks = ReturnType<typeof forecast>
function danger(tank: Fighter, input: Input, tracks: Tracks, path?: Point[]) {
  const pose: Tank = { ...tank }
  let risk = 0
  for (let i = 0; i < SAMPLES; i++) {
    moveTank(pose, input, SAMPLE_DT)
    path?.push({ x: pose.x, y: pose.y })
    for (const track of tracks) {
      const p = track.samples[i]
      if (!p || (tank.id === track.owner && !p.armed)) continue
      const gap = distance(pose, p)
      if (gap < 29) risk += (29 - gap) * (SAMPLES - i) * (gap < 17 ? 4 : 1)
    }
  }
  return risk
}

const evasions: Input[] = [-1, 0, 1].flatMap(turn => [-1, 1].map(drive => ({ drive, turn, fire: false }))).concat([idle])
export type Option = { input: Input; risk: number; path: Point[] }
export type DecisionObserver = (id: number, options: Option[], chosen: Input) => void
function decide(game: Game, tank: Fighter, tracks: Tracks, observe?: DecisionObserver): Input {
  const targets = game.tanks.filter(t => t.alive && t !== tank)
    .sort((a, b) => distance(tank, a) - distance(tank, b))
  if (!targets.length) return idle
  const visible = targets.find(t => clear(tank, t))
  const aim = visible || route(tank, targets[0])
  const error = Math.atan2(aim.y - tank.y, aim.x - tank.x) - tank.angle
  const delta = Math.atan2(Math.sin(error), Math.cos(error))
  const range = distance(tank, aim)
  const underFire = visible && game.ticks - tank.lastHit < 62
  const backingOff = visible && (range < 58 || (underFire && range < 175))
  const flank = visible && tank.cooldown > 0.18 && range < 175
    ? ((tank.id + tank.shots) % 2 ? 0.45 : -0.45) : 0
  const closingIn = Math.abs(delta) < 0.8 && (!visible || range > 90 || flank !== 0)
  const normal = {
    drive: backingOff ? -1 : Number(closingIn),
    turn: Math.max(-1, Math.min(1, (delta + flank) / (DECISION_TICKS * STEP * 3.1))),
    fire: !!visible && Math.abs(delta) < Math.atan2(12, range),
  }
  const nearby = tracks.filter(t => distance(tank, t.start) < 315)
  if (!nearby.length) return normal
  const options: Option[] = []
  function evaluate(input: Input) {
    if (!observe) return danger(tank, input, nearby)
    const path: Point[] = [{ x: tank.x, y: tank.y }]
    const risk = danger(tank, input, nearby, path)
    options.push({ input, risk, path })
    return risk
  }
  let best = normal, risk = evaluate(normal)
  for (const move of evasions) {
    if (risk === 0) break
    const candidate = evaluate(move)
    if (candidate < risk) { risk = candidate; best = move }
  }
  if (observe && best !== normal) observe(tank.id, options, best)
  return { ...best, fire: normal.fire }
}

const starts = [
  { x: 328, y: 217, angle: 1.14 }, { x: 667, y: 153, angle: 1.32 },
  { x: 684, y: 274, angle: -0.5 }, { x: 393, y: 24, angle: 0.86 },
  { x: 535, y: 313, angle: 1.74 }, { x: 279, y: 327, angle: -1.16 },
]
export type Standing = { id: number; wins: number; kills: number }
export type Battle = {
  world: Game; round: number; scores: Standing[]; inputs: Input[]
  result: { winner: number | null; timeout: boolean } | null
}
export function createBattle(): Battle {
  return { world: createGame(starts, BATTLE_HP), round: 1, scores: roster.map((_, id) => ({ id, wins: 0, kills: 0 })),
    inputs: roster.map(() => idle), result: null }
}
export function nextRound(b: Battle) {
  if (!b.result || b.round >= MATCH_LENGTH) return
  b.round++
  // Rotate starting positions for all six players and vary initial headings.
  b.world = createGame(starts.map((_, id) => {
    const p = starts[(id + b.round - 1) % starts.length]
    return { ...p, angle: p.angle + (b.round - 1) * 0.73 }
  }), BATTLE_HP)
  b.inputs = roster.map(() => idle)
  b.result = null
}
export function advanceBattle(b: Battle, observe?: DecisionObserver) {
  if (b.result) return
  const game = b.world
  if (game.ticks % DECISION_TICKS === 0) {
    const tracks = forecast(game)
    b.inputs = game.tanks.map(tank => tank.alive ? decide(game, tank, tracks, observe) : idle)
  }
  step(game, b.inputs)
  const alive = game.tanks.filter(t => t.alive)
  if (alive.length > 1 && game.ticks < ROUND_LIMIT / STEP) return
  const winner = alive.length === 1 ? alive[0].id : null
  b.result = { winner, timeout: alive.length > 1 }
  if (winner !== null) b.scores[winner].wins++
  for (const tank of game.tanks) b.scores[tank.id].kills += tank.kills
}
export function standings(b: Battle) {
  return b.scores.map(s => ({ ...s, kills: s.kills + (b.result ? 0 : b.world.tanks[s.id].kills) }))
    .sort((a, c) => c.wins - a.wins || c.kills - a.kills || a.id - c.id)
}
