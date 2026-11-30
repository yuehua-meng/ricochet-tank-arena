import { captureHighlight, maneuver, type Clip } from './replay'
import { roster, type Point } from './battle'
import { STEP, walls } from './simulation'
import { drawTank } from './render'
import type { GameAudio } from './sound'

const colors = ['#f2ce82', '#e99578', '#a1b2ae']
const letters = ['A', 'B', 'C']
function path(ctx: CanvasRenderingContext2D, points: Point[]) {
  ctx.beginPath()
  points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))
  ctx.stroke()
}
function dot(ctx: CanvasRenderingContext2D, p: Point, radius: number) {
  ctx.beginPath()
  ctx.arc(p.x, p.y, radius, 0, 2 * Math.PI)
  ctx.fill()
}
function camera(clip: Clip) {
  const points = [...clip.routes.flatMap(r => r.path), ...clip.frames.map(f => f.tanks[clip.tank]),
    ...clip.tracks[clip.threat.id].path]
  const xs = points.map(p => p.x), ys = points.map(p => p.y)
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys)
  const width = Math.max(right - left + 54, (bottom - top + 48) * 16 / 9, 260)
  return { x: (left + right - width) / 2, y: (top + bottom - width * 9 / 16) / 2, width }
}
function paint(canvas: HTMLCanvasElement, clip: Clip, view: ReturnType<typeof camera>, tick: number) {
  const w = Math.max(1, Math.round(canvas.clientWidth * devicePixelRatio))
  const h = Math.max(1, Math.round(w * 9 / 16))
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  const ctx = canvas.getContext('2d')!
  const scale = w / view.width
  ctx.setTransform(scale, 0, 0, scale, -view.x * scale, -view.y * scale)
  const height = view.width * 9 / 16
  const fr = clip.frames[tick], focus = fr.tanks[clip.tank]
  const glow = ctx.createRadialGradient(focus.x, focus.y, 5, focus.x, focus.y, view.width * 0.73)
  glow.addColorStop(0, '#24251d'); glow.addColorStop(1, '#0c0e0c')
  ctx.fillStyle = glow
  ctx.fillRect(view.x, view.y, view.width, height)
  ctx.fillStyle = '#535344'
  for (let x = Math.floor(view.x / 10) * 10; x < view.x + view.width; x += 10) {
    for (let y = Math.floor(view.y / 10) * 10; y < view.y + height; y += 10) ctx.fillRect(x, y, 0.45, 0.45)
  }
  for (const wall of walls) {
    ctx.fillStyle = '#a28a59'
    ctx.fillRect(wall.left, wall.top, wall.right - wall.left, wall.bottom - wall.top)
    ctx.fillStyle = '#efd9a2'
    ctx.fillRect(wall.left, wall.top, wall.right - wall.left, 0.55)
    ctx.fillRect(wall.left, wall.top, 0.55, wall.bottom - wall.top)
  }
  ctx.save()
  ctx.lineWidth = 0.42
  ctx.strokeStyle = tick ? '#80837848' : '#93968b88'
  for (const [id, track] of clip.tracks.entries()) {
    if (id !== clip.threat.id) path(ctx, track.path)
  }
  const threat = clip.tracks[clip.threat.id]
  ctx.strokeStyle = '#eee9d6'
  ctx.lineWidth = 0.9
  ctx.setLineDash([3, 2])
  path(ctx, threat.path)
  ctx.setLineDash([])
  for (const p of threat.bounces) {
    ctx.beginPath()
    ctx.moveTo(p.x, p.y - 2.6); ctx.lineTo(p.x + 2.6, p.y)
    ctx.lineTo(p.x, p.y + 2.6); ctx.lineTo(p.x - 2.6, p.y); ctx.closePath()
    ctx.fillStyle = '#22231d'; ctx.fill(); ctx.stroke()
  }
  ctx.globalAlpha = tick ? 0.40 : 1
  for (let i = clip.routes.length - 1; i >= 0; i--) {
    const route = clip.routes[i]
    ctx.strokeStyle = colors[i]
    ctx.lineWidth = i === 0 ? 1.25 : 0.95
    ctx.setLineDash(i === 2 ? [1, 1.4] : [3, 1.6])
    path(ctx, route.path)
    ctx.setLineDash([])
    const end = route.path.at(-1)!
    ctx.fillStyle = '#1a1c16'
    dot(ctx, end, 4)
    ctx.stroke()
    ctx.fillStyle = colors[i]
    ctx.font = 'bold 5px Consolas, monospace'
    ctx.textAlign = 'center'
    ctx.fillText(letters[i], end.x, end.y + 1.7)
  }
  ctx.restore()
  ctx.strokeStyle = colors[0]
  ctx.lineWidth = 1.8
  path(ctx, clip.frames.slice(0, tick + 1).map(f => f.tanks[clip.tank]))
  for (const [id, tank] of fr.tanks.entries()) {
    if (!tank.alive) continue
    ctx.globalAlpha = id === clip.tank ? 1 : 0.5
    drawTank(ctx, tank.x, tank.y, tank.angle, 1, roster[id].color)
  }
  ctx.globalAlpha = 1
  ctx.strokeStyle = '#dbc281'
  ctx.lineWidth = 0.65
  for (let i = 0; i < 4; i++) {
    ctx.beginPath()
    ctx.arc(focus.x, focus.y, 17.4, i * Math.PI / 2 + 0.32, i * Math.PI / 2 + 1.25)
    ctx.stroke()
  }
  ctx.font = 'bold 4.7px Consolas, monospace'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#f6dfac'
  ctx.fillText(roster[clip.tank].short.toUpperCase(), focus.x, focus.y - 21)
  for (const p of fr.bullets) {
    const hot = p.id === clip.threat.id
    ctx.fillStyle = hot ? '#fff4ce32' : '#eeeee21c'
    dot(ctx, p, hot ? 6.2 : 3.3)
    ctx.fillStyle = hot ? '#fff4cf' : '#c9cbbd'
    dot(ctx, p, hot ? 2.5 : 1.65)
  }
}

export function replayPlayer(audio: GameAudio) {
  const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
  const canvas = byId<HTMLCanvasElement>('replay-canvas'), slider = byId<HTMLInputElement>('clip-seek')
  let clip: Clip | undefined, view: ReturnType<typeof camera>
  let position = 0, playing = false, lastDraw = ''
  const seconds = (frame: number) => (frame * STEP).toFixed(2)
  function refresh() {
    if (!clip) return
    const tick = Math.floor(position)
    const key = [tick, playing, canvas.clientWidth, devicePixelRatio].join(',')
    if (key === lastDraw) return
    lastDraw = key
    paint(canvas, clip, view, tick)
    slider.value = String(tick)
    const end = tick === clip.length
    byId('clip-time').textContent = seconds(tick)
    byId('clip-play').textContent = playing ? 'Ⅱ 暂停慢放' : end ? '▶ 再看一次' : tick ? '▶ 继续慢放' : '▶ 慢放实况'
    byId('play-status').textContent = end ? '回放结束' : playing ? '实况慢放 · 0.25×' : tick ? '逐帧定格' : '决策定格'
    const note = tick < clip.threat.bounce ? '白色虚线是来弹的预测路线，菱形标出撞墙位置。'
      : tick < clip.threat.crossing ? '来弹已折返。金色实线逐帧描出坦克实际走过的位置。'
      : '来弹穿过原计划的走位区域时，坦克已经移开。'
    const caption = byId('replay-caption')
    if (caption.textContent !== note) caption.textContent = note
  }
  function seek(tick: number) {
    audio.stop()
    playing = false
    position = tick
    refresh()
  }
  byId('clip-play').onclick = () => {
    if (!clip) return
    if (position >= clip.length) position = 0
    playing = !playing
    if (!playing) audio.stop()
    refresh()
  }
  slider.oninput = () => seek(Number(slider.value))
  byId('clip-reset').onclick = () => seek(0)
  byId('seek-bounce').onclick = () => { if (clip) seek(clip.threat.bounce) }
  byId('seek-clear').onclick = () => { if (clip) seek(clip.threat.crossing) }
  function open() {
    if (!clip) {
      try { clip = captureHighlight() }
      catch (error) {
        byId('replay-error').textContent = error instanceof Error ? error.message : '回放未能载入。'
        byId('replay-error').hidden = false
        byId('replay-content').hidden = true
        return
      }
      view = camera(clip)
      byId('replay-source').textContent = '六车混战　/　第 ' + String(clip.round).padStart(2, '0') + ' 回合　/　' + seconds(clip.tick) + ' s'
      byId('scope-tag').textContent = '局部放大　' + (720 / view.width).toFixed(1) + '×'
      byId('subject-name').textContent = roster[clip.tank].name
      byId('decision-note').textContent = roster[clip.shooter].short + ' 的弹丸即将撞墙折返。' + roster[clip.tank].short + ' 放弃原定的' + maneuver(clip.routes[1].input) + '，选择' + maneuver(clip.routes[0].input) + '。'
      byId('route-count').textContent = '显示 ' + clip.routes.length + ' / ' + clip.optionCount + ' 种'
      byId('route-list').replaceChildren(...clip.routes.map((r, i) => {
        const row = document.createElement('li'), key = document.createElement('i'), detail = document.createElement('small')
        key.textContent = letters[i]
        key.style.color = colors[i]
        detail.textContent = ['当时选择', '原计划', '备选'][i]
        row.append(key, maneuver(r.input), detail)
        return row
      }))
      byId('clip-length').textContent = seconds(clip.length)
      byId('seek-bounce').textContent = '◇ 撞墙反弹　+' + seconds(clip.threat.bounce) + ' s'
      byId('seek-clear').textContent = '↗ 避开来弹　+' + seconds(clip.threat.crossing) + ' s'
      slider.max = String(clip.length)
    }
    lastDraw = ''
    seek(0)
  }
  return { open, frame(elapsed: number) {
    if (!clip) return
    if (playing) {
      const previousTick = Math.floor(position)
      position = Math.min(clip.length, position + elapsed * 0.25 / STEP)
      // Only actual forward playback crosses cue frames. Seeking and redrawing
      // the same frozen frame do not dispatch anything.
      for (let i = previousTick + 1; i <= Math.floor(position); i++) {
        for (const event of clip.frames[i].sounds) {
          const featured = event.kind === 'bounce' && event.bulletId === clip.threat.id
          const pan = 2 * (event.x - view.x) / view.width - 1
          audio.play(event.kind, pan, featured ? 1.4 : 0.14, featured)
        }
      }
      if (position >= clip.length) playing = false
    }
    refresh()
  } }
}
