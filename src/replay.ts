import { advanceBattle, createBattle, nextRound, SAMPLE_DT, SAMPLES, type DecisionObserver, type Option, type Point } from './battle.ts'
import { advanceBullet, STEP, type Bullet, type Game, type Input } from './simulation.ts'

// Bookmark in the deterministic tournament. Replay the same controllers and
// physics into an isolated world, then keep only the selected 1.25 seconds.
const bookmark = { round: 2, tick: 567, tank: 5, length: 75 }
type Frame = ReturnType<typeof snapshot>
function snapshot(world: Game, ids: Map<Bullet, number>) {
  return {
    tanks: world.tanks.map(t => ({ x: t.x, y: t.y, angle: t.angle, alive: t.alive })),
    bullets: world.bullets.map(b => {
      if (!ids.has(b)) ids.set(b, ids.size)
      return { x: b.x, y: b.y, id: ids.get(b)!, vx: b.vx, vy: b.vy }
    }),
    sounds: world.events.map(e => ({ kind: e.kind, x: e.x, bulletId: ids.get(e.bullet) })),
  }
}
function prediction(source: Bullet) {
  const b = { ...source }
  const path: Point[] = [{ x: b.x, y: b.y }]
  const bounces: Point[] = []
  for (let t = 0; t < Math.round(SAMPLE_DT * SAMPLES / STEP) && b.life > 0; t++) {
    advanceBullet(b, STEP, undefined, (x, y) => {
      bounces.push({ x, y })
      path.push({ x, y })
    })
    path.push({ x: b.x, y: b.y })
  }
  return { path, bounces }
}
// Look for a recorded bouncing shell that passes through the AI's original
// projected route while the recorded tank has already moved clear of it.
function findThreat(frames: Frame[], original: Option) {
  let best = { id: -1, bounce: 0, crossing: 0, gap: 0 }
  for (const start of frames[0].bullets) {
    let last = start, bounce = 0
    for (let tick = 1; tick <= Math.round(SAMPLE_DT * SAMPLES / STEP); tick++) {
      const round = frames[tick].bullets.find(b => b.id === start.id)
      if (!round) break
      if (!bounce && (round.vx * last.vx < 0 || round.vy * last.vy < 0)) bounce = tick
      last = round
      if (!bounce || tick <= bounce) continue
      const index = Math.min(tick * STEP / SAMPLE_DT, SAMPLES)
      const a = original.path[Math.floor(index)], b = original.path[Math.ceil(index)]
      const mix = index % 1
      const intendedGap = Math.hypot(round.x - a.x - (b.x - a.x) * mix, round.y - a.y - (b.y - a.y) * mix)
      const actual = frames[tick].tanks[bookmark.tank]
      const gap = Math.hypot(round.x - actual.x, round.y - actual.y)
      if (intendedGap < 10 && gap > Math.max(22, best.gap)) best = { id: start.id, bounce, crossing: tick, gap }
    }
  }
  if (best.id < 0) throw new Error('所选回合已变化，未能核实反弹避让片段。')
  return best
}
export function captureHighlight() {
  const battle = createBattle()
  while (battle.round < bookmark.round) {
    while (!battle.result) advanceBattle(battle)
    nextRound(battle)
  }
  while (battle.world.ticks < bookmark.tick && !battle.result) advanceBattle(battle)
  const initialBullets = battle.world.bullets.map(b => ({ ...b }))
  const ids = new Map<Bullet, number>()
  const frames = [snapshot(battle.world, ids)]
  let options: Option[] = [], chosen = -1
  const observe: DecisionObserver = (id, choices, input) => {
    if (id !== bookmark.tank) return
    options = choices
    chosen = choices.findIndex(o => o.input === input)
  }
  for (let i = 0; i < bookmark.length && !battle.result; i++) {
    advanceBattle(battle, i === 0 ? observe : undefined)
    frames.push(snapshot(battle.world, ids))
  }
  if (chosen < 1 || frames.length !== bookmark.length + 1 || !frames.at(-1)!.tanks[bookmark.tank].alive)
    throw new Error('未找到完整的实战避弹记录。')
  const alternate = options.findIndex((o, i) => i !== chosen && i !== 0 && o.input.drive === -1 && !o.input.turn)
  const routes = [options[chosen], options[0], options[alternate]].filter((o): o is Option => !!o)
  const threat = findThreat(frames, options[0])
  return { ...bookmark, frames, routes, optionCount: options.length, threat,
    tracks: initialBullets.map(prediction), shooter: initialBullets[threat.id].owner }
}
export type Clip = ReturnType<typeof captureHighlight>
export function maneuver({ drive, turn }: Input) {
  const steering = turn > 0.05 ? '右转' : turn < -0.05 ? '左转' : ''
  return [drive > 0 ? '前进' : drive < 0 ? '后退' : '', steering].filter(Boolean).join('＋') || '原地等待'
}
