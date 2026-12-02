import { HEIGHT, WIDTH, walls, type Game } from './simulation'
import { roster } from './battle'
import type { TankTracks } from './tank-tracks'

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fill()
  ctx.stroke()
}
// The card and the arena share one tank drawing. Local +X points down the barrel.
export function drawTank(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, scale: number, color?: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(scale, scale)
  ctx.lineJoin = 'round'
  ctx.lineWidth = 0.85
  ctx.strokeStyle = '#3a2d25'
  for (const side of [-1, 1]) {
    const trackY = side * 6.6 - 2.5
    rounded(ctx, -12.5, trackY, 25, 5, 1.7, '#50483c')
    ctx.fillStyle = '#a69981'
    for (let i = -10.5; i <= 11; i += 3) ctx.fillRect(i, trackY + 0.7, 1.15, 3.6)
  }
  rounded(ctx, -11, -6.5, 22, 13, 2, color || '#b74b32')
  ctx.fillStyle = color ? '#ffffff66' : '#e99869'
  ctx.fillRect(-9.8, -5.9, 18.6, 1.1)
  ctx.fillStyle = '#773e2d'
  for (let i = -9; i < -5; i += 1.5) ctx.fillRect(i, -3.5, 0.7, 7)
  rounded(ctx, 2, -1.6, 17, 3.2, 0.6, color || '#d88054')
  rounded(ctx, 15.8, -1.9, 3.6, 3.8, 0.5, color || '#975038')
  rounded(ctx, -5.3, -4.9, 11.1, 9.8, 3.2, color || '#e37b50')
  ctx.beginPath()
  ctx.arc(-0.7, -0.2, 2.8, 0, Math.PI * 2)
  ctx.fillStyle = color ? '#00000022' : '#c56041'
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#f5b686'
  ctx.fillRect(-2, -2, 2.2, 0.7)
  ctx.restore()
}

function drawTracks(ctx: CanvasRenderingContext2D, game: Game, tracks: TankTracks) {
  ctx.save()
  ctx.lineJoin = ctx.lineCap = 'round'
  for (const tank of game.tanks) {
    const path = tracks.history[tank.id]
    ctx.strokeStyle = ctx.fillStyle = roster[tank.id].color
    ctx.globalAlpha = tank.alive ? 1 : 0.65
    ctx.lineWidth = 2.8
    ctx.beginPath()
    ctx.moveTo(path[0].x, path[0].y)
    for (const p of path) ctx.lineTo(p.x, p.y)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(path[0].x, path[0].y, 2.6, 0, 2 * Math.PI)
    ctx.fill()
    if (!tank.alive) continue
    ctx.setLineDash([4, 3])
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.moveTo(tank.x, tank.y)
    for (const sample of tracks.future) {
      const next = sample[tank.id]
      ctx.lineTo(next.x, next.y)
      if (!next.alive) break
    }
    ctx.stroke()
    ctx.setLineDash([])
  }
  ctx.restore()
}

export function drawArena(canvas: HTMLCanvasElement, game: Game, tracks?: TankTracks) {
  const bounds = canvas.getBoundingClientRect()
  const w = Math.max(1, Math.round(bounds.width * devicePixelRatio))
  const h = Math.max(1, Math.round(bounds.height * devicePixelRatio))
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(w / WIDTH, 0, 0, h / HEIGHT, 0, 0)
  ctx.fillStyle = '#eae9e1'
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  ctx.fillStyle = '#d1d2c7'
  for (let y = 10; y < HEIGHT; y += 16) {
    for (let x = 10; x < WIDTH; x += 16) ctx.fillRect(x, y, 0.85, 0.85)
  }
  ctx.fillStyle = '#2e302b'
  for (const wall of walls) ctx.fillRect(wall.left, wall.top, wall.right - wall.left, wall.bottom - wall.top)
  if (tracks) drawTracks(ctx, game, tracks)
  ctx.textAlign = 'center'
  ctx.font = 'bold 10px Consolas, monospace'
  const battle = game.tanks.length > 1
  for (const tank of game.tanks) {
    const { x, y, angle } = tank
    if (!tank.alive) {
      if (battle) {
        ctx.globalAlpha = 0.16
        drawTank(ctx, x, y, angle, 1, '#55584e')
        ctx.globalAlpha = 1
      }
      continue
    }
    const name = battle ? roster[tank.id].short : 'P1'
    const labelX = Math.max(28, Math.min(WIDTH - 28, x))
    const labelY = y < 28 ? y + 23 : y - 17
    ctx.strokeStyle = '#eae9e1'
    ctx.lineWidth = 2.5
    ctx.strokeText(name, labelX, labelY)
    ctx.fillStyle = battle ? '#383a34' : '#a2452d'
    ctx.fillText(name, labelX, labelY)
    drawTank(ctx, x, y, angle, 1, battle ? roster[tank.id].color : undefined)
  }
  for (const bullet of game.bullets) {
    ctx.fillStyle = '#302c26'
    ctx.beginPath()
    ctx.arc(bullet.x, bullet.y, 2.5, 0, Math.PI * 2)
    ctx.fill()
  }
  for (const impact of game.impacts) {
    ctx.strokeStyle = 'rgba(195,84,42,' + impact.life / 0.16 + ')'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.arc(impact.x, impact.y, 3 + (0.16 - impact.life) * 26, 0, Math.PI * 2)
    ctx.stroke()
  }
}
