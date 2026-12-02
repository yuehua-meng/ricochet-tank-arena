import { advanceBattle, type Battle, type Point } from './battle'
import type { Game } from './simulation'

function positions(world: Game) {
  return world.tanks.map(({ x, y, alive }) => ({ x, y, alive }))
}

// Keep a second deterministic match one second ahead of the visible match.
// Both copies run the same six controllers, collisions and elimination rules.
export function createTankTracks(battle: Battle) {
  const ahead: Battle = structuredClone(battle)
  const history: Point[][] = positions(battle.world).map(p => [p])
  const future = [positions(ahead.world)]
  function extend() {
    if (ahead.result) return
    advanceBattle(ahead)
    future.push(positions(ahead.world))
  }
  for (let i = 0; i < 60 && !ahead.result; i++) extend()
  function record() {
    for (const tank of battle.world.tanks) {
      const path = history[tank.id], last = path[path.length - 1]
      if (tank.x === last.x && tank.y === last.y) continue
      // Collapse straight runs without removing corners or doubling back.
      const a = path[path.length - 2]
      if (a) {
        const dx = last.x - a.x, dy = last.y - a.y
        const ex = tank.x - last.x, ey = tank.y - last.y
        if (Math.abs(dx * ey - dy * ex) < 0.00001 && dx * ex + dy * ey > 0) path.pop()
      }
      path.push({ x: tank.x, y: tank.y })
    }
    if (future.length > 1) future.shift()
    extend()
  }
  return { history, future, record }
}
export type TankTracks = ReturnType<typeof createTankTracks>
