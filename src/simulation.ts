export const WIDTH = 720
export const HEIGHT = 400
export const STEP = 1 / 60
export const MAX_SHOTS = 5
export const TANK_LENGTH = 25
export const TANK_WIDTH = 18
const radius = 2.5
const speed = 205
const epsilon = 1e-7

type Box = { left: number; top: number; right: number; bottom: number }
// Endpoints on the 9 × 5 cell grid of the reference arena.
const segments = [
  [0, 0, 9, 0], [0, 5, 9, 5], [0, 0, 0, 5], [9, 0, 9, 5],
  [1, 1, 4, 1], [4, 0, 4, 1], [6, 1, 7, 1], [8, 1, 9, 1],
  [7, 0, 7, 4], [5, 1, 5, 2], [1, 2, 6, 2], [7, 2, 8, 2],
  [0, 3, 1, 3], [2, 3, 2, 4], [1, 4, 2, 4], [3, 3, 3, 5],
  [3, 3, 4, 3], [4, 4, 4, 5], [5, 3, 5, 4], [5, 3, 7, 3],
  [6, 4, 6, 5], [7, 4, 8, 4], [8, 3, 9, 3],
]
export const walls: Box[] = segments.map(([x, y, x2, y2]) => ({
  left: x * 80 - 1.7, top: y * 80 - 1.7,
  right: x2 * 80 + 1.7, bottom: y2 * 80 + 1.7,
}))

export type Tank = { x: number; y: number; angle: number }
export type Bullet = { x: number; y: number; vx: number; vy: number; life: number; armed: boolean; owner: number }
export type ArenaEvent = { kind: 'fire' | 'bounce' | 'armor' | 'hit'; x: number; y: number; bullet: Bullet; target?: number }
export type Impact = { x: number; y: number; life: number }
export type Input = { drive: number; turn: number; fire: boolean }
export type Fighter = Tank & { id: number; alive: boolean; hp: number; lastHit: number; cooldown: number; kills: number; shots: number }
export function createGame(spawns: Tank[] = [{ x: 328, y: 217, angle: 1.14 }], maxHp = 1) {
  return {
    maxHp,
    tanks: spawns.map((spawn, id): Fighter => ({ ...spawn, id, alive: true, hp: maxHp, lastHit: -1000, cooldown: 0, kills: 0, shots: 0 })),
    bullets: [] as Bullet[], impacts: [] as Impact[], events: [] as ArenaEvent[], shots: 0, bounces: 0, ticks: 0,
  }
}
export type Game = ReturnType<typeof createGame>

// Separating axes for the rotated chassis and an axis-aligned wall.
export function canOccupy({ x, y, angle }: Tank) {
  const c = Math.cos(angle), s = Math.sin(angle)
  const a = TANK_LENGTH / 2, b = TANK_WIDTH / 2
  return !walls.some(wall => {
    const dx = x - (wall.left + wall.right) / 2, dy = y - (wall.top + wall.bottom) / 2
    const w = (wall.right - wall.left) / 2, h = (wall.bottom - wall.top) / 2
    return Math.abs(dx) < w + a * Math.abs(c) + b * Math.abs(s)
      && Math.abs(dy) < h + a * Math.abs(s) + b * Math.abs(c)
      && Math.abs(dx * c + dy * s) < a + w * Math.abs(c) + h * Math.abs(s)
      && Math.abs(-dx * s + dy * c) < b + w * Math.abs(s) + h * Math.abs(c)
  })
}

function interval(p: number, d: number, lo: number, hi: number) {
  if (Math.abs(d) < epsilon) return p < lo || p > hi ? null : [-Infinity, Infinity]
  const t1 = (lo - p) / d, t2 = (hi - p) / d
  return [Math.min(t1, t2), Math.max(t1, t2)]
}
export function hitWall(x: number, y: number, dx: number, dy: number) {
  let time = Infinity, flipX = false, flipY = false
  for (const wall of walls) {
    const tx = interval(x, dx, wall.left - radius, wall.right + radius)
    const ty = interval(y, dy, wall.top - radius, wall.bottom + radius)
    if (!tx || !ty) continue
    const entry = Math.max(tx[0], ty[0])
    if (entry < -epsilon || entry > 1 || entry > time + epsilon || entry > Math.min(tx[1], ty[1])) continue
    if (entry < time - epsilon) { flipX = false; flipY = false }
    time = Math.max(0, entry)
    flipX ||= tx[0] >= ty[0] - epsilon
    flipY ||= ty[0] >= tx[0] - epsilon
  }
  return { time, flipX, flipY }
}
function tankHitTime(tank: Tank, bullet: Bullet, dx: number, dy: number) {
  const c = Math.cos(tank.angle), s = Math.sin(tank.angle)
  const x = bullet.x - tank.x, y = bullet.y - tank.y
  const a = TANK_LENGTH / 2 + radius, b = TANK_WIDTH / 2 + radius
  const tx = interval(x * c + y * s, dx * c + dy * s, -a, a)
  const ty = interval(-x * s + y * c, -dx * s + dy * c, -b, b)
  if (!tx || !ty) return Infinity
  const entry = Math.max(0, tx[0], ty[0])
  return entry <= Math.min(1, tx[1], ty[1]) ? entry : Infinity
}
// With no world supplied this same integrator predicts ricochets for the AI.
export function advanceBullet(bullet: Bullet, dt: number, game?: Game, onBounce?: (x: number, y: number) => void) {
  let remaining = Math.min(dt, bullet.life)
  for (let i = 0; i < 4 && remaining > epsilon; i++) {
    const dx = bullet.vx * remaining, dy = bullet.vy * remaining
    const { time, flipX, flipY } = hitWall(bullet.x, bullet.y, dx, dy)
    const fraction = Math.min(1, time)
    if (game) {
      let victim: Fighter | undefined, first = Infinity
      for (const tank of game.tanks) {
        if (!tank.alive || (tank.id === bullet.owner && !bullet.armed)) continue
        const hit = tankHitTime(tank, bullet, dx * fraction, dy * fraction)
        if (hit < first) { first = hit; victim = tank }
      }
      if (victim) {
        victim.hp--
        victim.lastHit = game.ticks
        victim.alive = victim.hp > 0
        game.events.push({ kind: victim.alive ? 'armor' : 'hit', target: victim.id, x: bullet.x + dx * fraction * first, y: bullet.y + dy * fraction * first, bullet })
        if (!victim.alive && victim.id !== bullet.owner) game.tanks[bullet.owner].kills++
        bullet.life = 0
        return
      }
    }
    bullet.x += dx * fraction
    bullet.y += dy * fraction
    if (time === Infinity) break
    onBounce?.(bullet.x, bullet.y)
    game?.events.push({ kind: 'bounce', x: bullet.x, y: bullet.y, bullet })
    if (flipX) bullet.vx *= -1
    if (flipY) bullet.vy *= -1
    bullet.x += Math.sign(bullet.vx) * 0.00001
    bullet.y += Math.sign(bullet.vy) * 0.00001
    bullet.armed = true
    if (game) {
      game.bounces++
      game.impacts.push({ x: bullet.x, y: bullet.y, life: 0.16 })
    }
    remaining *= 1 - fraction
  }
  bullet.life -= dt
}
export function moveTank(tank: Tank, input: Input, dt: number, others: Fighter[] = []) {
  const angle = tank.angle + input.turn * 3.1 * dt
  if (canOccupy({ ...tank, angle })) tank.angle = angle
  const c = Math.cos(tank.angle), s = Math.sin(tank.angle)
  const move = input.drive * (input.drive < 0 ? 68 : 94) * dt
  const next = { ...tank, x: tank.x + c * move, y: tank.y + s * move }
  const occupied = others.some(other => other !== tank && other.alive && Math.hypot(other.x - next.x, other.y - next.y) < 25)
  if (!occupied && canOccupy(next)) { tank.x = next.x; tank.y = next.y }
}
export function step(game: Game, inputs: Input[]) {
  game.ticks++
  game.events.length = 0
  for (const tank of game.tanks) {
    if (!tank.alive) continue
    const input = inputs[tank.id]
    moveTank(tank, input, STEP, game.tanks)
    tank.cooldown = Math.max(0, tank.cooldown - STEP)
    if (!input.fire || tank.cooldown > epsilon || game.bullets.filter(b => b.owner === tank.id).length >= MAX_SHOTS) continue
    const c = Math.cos(tank.angle), s = Math.sin(tank.angle)
    const muzzle = 20
    const wall = hitWall(tank.x, tank.y, c * muzzle, s * muzzle)
    const offset = Math.max(0, Math.min(1, wall.time - 0.0001)) * muzzle
    const bullet = { x: tank.x + c * offset, y: tank.y + s * offset, vx: c * speed, vy: s * speed, life: 7, armed: false, owner: tank.id }
    game.bullets.push(bullet)
    game.events.push({ kind: 'fire', x: bullet.x, y: bullet.y, bullet })
    tank.cooldown = game.maxHp > 1 ? 0.52 : 0.3
    tank.shots++
    game.shots++
  }
  game.impacts = game.impacts.filter(impact => (impact.life -= STEP) > 0)
  for (const bullet of game.bullets) advanceBullet(bullet, STEP, game)
  game.bullets = game.bullets.filter(bullet => bullet.life > 0)
}
