import { createGame, MAX_SHOTS, STEP, step, WIDTH } from './simulation'
import { drawArena, drawTank } from './render'
import { advanceBattle, createBattle, MATCH_LENGTH, nextRound, roster, standings } from './battle'
import { replayPlayer } from './replay-view'
import { gameAudio } from './sound'
import { createTankTracks } from './tank-tracks'

const icons: Record<string, string> = {
  pause: '<path d="M8 5v14M16 5v14" stroke-width="3.5"/>',
  play: '<path d="m8 5 11 7-11 7z"/>',
  restart: '<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6"/>',
  map: '<path d="M3 3h18v18H3zM8 3v6h7v6h6M3 15h6v6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  shot: '<path d="m5 15 8-8q4-4 8-4 0 4-4 8l-8 8zM4 17l3 3M2 21l3-3"/>',
  bounce: '<path d="M3 18 11 6l8 11m-6-1 6 2 2-6M3 3h18"/>',
  keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M5 9h2m2 0h2m2 0h2m2 0h2M6 12h2m2 0h2m2 0h2M7 15h10"/>',
}
function icon(name: string) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>'
}
for (const el of document.querySelectorAll<HTMLElement>('[data-icon]')) el.innerHTML = icon(el.dataset.icon!)
function el<T extends HTMLElement = HTMLElement>(id: string) { return document.getElementById(id) as T }
const board = el<HTMLCanvasElement>('board')
const portrait = el<HTMLCanvasElement>('portrait')
drawTank(portrait.getContext('2d')!, 245, 102, -0.52, 6.5)
const bars = el('ammo-bars')
for (let i = 0; i < MAX_SHOTS; i++) bars.append(document.createElement('i'))
const keys = new Set<string>()
const pointers = new Map<number, string>()
const controls = new Set(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyA','KeyS','KeyD','Space'])
let training = createGame(), battle = createBattle()
let tracks = createTankTracks(battle)
let watching = true, paused = false, started = false, queuedShot = false
const audio = gameAudio()
const replay = replayPlayer(audio)
let reviewing = false, analyzing = false
const movie = el<HTMLVideoElement>('trajectory-video')
const movieUrl = new URL('./assets/trajectory.mp4', import.meta.url).href
el<HTMLAnchorElement>('trajectory-download').href = movieUrl
let breakTime = 0
const history: { round: number; outcome: string }[] = []
let lastRanking = ''
const rankRows = roster.map(player => {
  const row = document.createElement('tr')
  row.innerHTML = '<th scope="row"><div><small></small><canvas width="60" height="48"></canvas><span></span></div></th><td></td><td></td>'
  row.querySelector('span')!.textContent = player.name
  const canvas = row.querySelector('canvas')!
  drawTank(canvas.getContext('2d')!, 25, 25, -0.32, 1.55, player.color)
  return row
})
let previous = 0, accumulator = 0
let lastHud = ''
function clearInput() {
  keys.clear()
  pointers.clear()
  queuedShot = false
  accumulator = 0
}
function displayState() {
  const over = !watching && !training.tanks[0].alive
  const result = watching ? battle.result : null
  const finished = !!result && battle.round === MATCH_LENGTH
  const winner = result?.winner
  el('overlay').hidden = !paused && !over && !result
  let title = over ? '坦克被击中' : watching ? '赛事已暂停' : '训练已暂停'
  let note = over ? '你的坦克被自己的反弹弹击中。' : watching ? '当前回合已冻结。' : '准备好后继续驾驶。'
  let action = over ? '重新开始' : watching ? '继续观战' : '继续训练'
  if (result && !paused) {
    title = winner == null ? '本回合平局' : roster[winner].name + ' 胜出'
    note = winner != null ? '最后存活，获得 1 积分。' : result.timeout ? '回合超时，无人得分。' : '所有坦克均已出局，无人得分。'
    if (finished) {
      const rows = standings(battle)
      const leaders = rows.filter(s => s.wins === rows[0].wins && s.kills === rows[0].kills)
      title = '赛事结束'
      note = '总榜第一 · ' + leaders.map(s => roster[s.id].name).join(' / ')
    } else {
      note += ' 即将自动进入下一回合。'
    }
    action = finished ? '开始新赛事' : '进入下一回合'
  }
  el('overlay-title').textContent = title
  el('overlay-note').textContent = note
  el('overlay-action').textContent = action
  el('pause-label').textContent = paused ? '继续' : '暂停'
  el('pause').querySelector('[data-icon]')!.innerHTML = icon(paused ? 'play' : 'pause')
  el<HTMLButtonElement>('pause').disabled = over || finished
}
function restart() {
  audio.stop()
  if (watching) {
    battle = createBattle()
    tracks = createTankTracks(battle)
    history.length = 0
    updateHistory()
    lastRanking = ''
    breakTime = 0
  } else {
    training = createGame()
    started = false
  }
  paused = false
  clearInput()
  displayState()
  board.focus({ preventScroll: true })
}
function togglePause() {
  if (watching ? battle.result && battle.round === MATCH_LENGTH : !training.tanks[0].alive) return
  paused = !paused
  if (paused) audio.stop()
  clearInput()
  displayState()
  if (!paused) board.focus({ preventScroll: true })
}
el('restart').onclick = restart
el('pause').onclick = togglePause
el('overlay-action').onclick = () => {
  if (paused) return togglePause()
  if (watching && battle.result && battle.round < MATCH_LENGTH) return startNextRound()
  restart()
}
function startNextRound() {
  audio.stop()
  nextRound(battle)
  tracks = createTankTracks(battle)
  breakTime = 0
  clearInput()
  displayState()
}
function updateHistory() {
  const list = el('history-list')
  list.replaceChildren(...history.map(entry => {
    const item = document.createElement('li')
    const label = document.createElement('span')
    label.textContent = '第 ' + entry.round + ' 回合'
    const value = document.createElement('b')
    value.textContent = entry.outcome
    item.append(label, value)
    return item
  }))
  el('history').hidden = !watching || !history.length
}
function switchMode(toBattle: boolean, showTracks = false) {
  audio.setReplayMix(false)
  audio.stop()
  if (watching !== toBattle) paused = false
  reviewing = false
  analyzing = showTracks
  movie.pause()
  el('trajectory-panel').hidden = !analyzing
  el('trajectory-mode').setAttribute('aria-pressed', String(analyzing))
  if (analyzing && !movie.hasAttribute('src')) movie.src = movieUrl
  document.body.classList.remove('reviewing')
  el('replay-panel').hidden = true
  el('replay-mode').setAttribute('aria-pressed', 'false')
  watching = toBattle
  clearInput()
  document.body.classList.toggle('watching', watching)
  document.title = '坦克大战 2 · ' + (analyzing ? '六车轨迹' : watching ? 'AI 混战' : '单人训练场')
  el('battle-mode').setAttribute('aria-pressed', String(watching && !analyzing))
  el('training-mode').setAttribute('aria-pressed', String(!watching))
  el('topic').textContent = analyzing ? '六车实时轨迹' : watching ? '六车自由混战' : '单人训练'
  el('track-key').hidden = !watching
  el('restart-label').textContent = watching ? '重开赛事' : '重新开始'
  el('time-label').textContent = watching ? '回合用时' : '训练时间'
  board.setAttribute('aria-label', watching ? '六辆 AI 坦克的实时混战' : '坦克迷宫，用方向键移动，空格开火')
  el('ranking').hidden = !watching
  lastHud = ''
  lastRanking = ''
  updateHistory()
  displayState()
}
el('battle-mode').onclick = () => { if (reviewing || analyzing || !watching) switchMode(true) }
el('training-mode').onclick = () => { if (reviewing || watching) switchMode(false) }
function openReplay() {
  if (reviewing) return
  audio.stop()
  movie.pause()
  reviewing = true
  analyzing = false
  audio.setReplayMix(true)
  clearInput()
  document.body.classList.add('reviewing')
  document.title = '坦克大战 2 · 战术回放'
  el('battle-mode').setAttribute('aria-pressed', 'false')
  el('training-mode').setAttribute('aria-pressed', 'false')
  el('trajectory-mode').setAttribute('aria-pressed', 'false')
  el('trajectory-panel').hidden = true
  el('replay-mode').setAttribute('aria-pressed', 'true')
  el('replay-panel').hidden = false
  replay.open()
}
el('trajectory-mode').onclick = () => { if (!analyzing) switchMode(true, true) }
el('replay-mode').onclick = openReplay
function suspend() { if (!reviewing && !watching && started && !paused && training.tanks[0].alive) togglePause(); else clearInput() }
window.addEventListener('blur', suspend)
document.addEventListener('visibilitychange', () => { if (document.hidden) { audio.stop(); suspend() } })
window.addEventListener('keydown', e => {
  if (reviewing || e.ctrlKey || e.altKey || e.metaKey || e.target instanceof HTMLInputElement) return
  if (e.code === 'Escape') { if (!e.repeat) togglePause(); return }
  if (watching || !controls.has(e.code) || paused || !training.tanks[0].alive) return
  if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return
  e.preventDefault()
  if (e.code === 'Space' && !e.repeat) queuedShot = true
  keys.add(e.code)
  started = true
})
window.addEventListener('keyup', e => keys.delete(e.code))
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-key]')) {
  button.onpointerdown = e => {
    if (watching || paused || !training.tanks[0].alive) return
    e.preventDefault()
    button.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, button.dataset.key!)
    if (button.dataset.key === 'Space') queuedShot = true
    started = true
  }
  button.onlostpointercapture = e => { pointers.delete(e.pointerId) }
}
function held(...codes: string[]) {
  return codes.some(code => keys.has(code) || Array.from(pointers.values()).includes(code))
}
const pad = (n: number) => String(n).padStart(2, '0')
function hud() {
  const game = watching ? battle.world : training
  const seconds = Math.floor(game.ticks * STEP)
  const ammo = game.bullets.length
  const state = [seconds, game.shots, game.bounces, ammo].join(',')
  if (lastHud === state) return
  lastHud = state
  el('arena-title').textContent = watching ? '第 ' + pad(battle.round) + ' / ' + MATCH_LENGTH + ' 回合' : '迷宫训练场'
  el('time').textContent = pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60)
  el('shots').textContent = pad(game.shots)
  el('bounces').textContent = pad(game.bounces)
  el('ammo').textContent = ammo + ' / ' + MAX_SHOTS
  Array.from(bars.children).forEach((bar, i) => bar.classList.toggle('on', i < ammo))
}
function ranking() {
  const rows = standings(battle)
  const key = rows.map(s => [s.id, s.wins, s.kills, battle.world.tanks[s.id].alive].join(':')).join(',')
  if (key === lastRanking) return
  lastRanking = key
  el('alive-count').textContent = '存活 ' + battle.world.tanks.filter(t => t.alive).length + ' / 6'
  el('rank-rows').replaceChildren(...rows.map((s, i) => {
    const row = rankRows[s.id]
    row.classList.toggle('out', !battle.world.tanks[s.id].alive)
    row.querySelector('small')!.textContent = pad(i + 1)
    row.cells[1].textContent = String(s.kills)
    row.cells[2].textContent = String(s.wins)
    row.title = roster[s.id].name + (battle.world.tanks[s.id].alive ? ' · 存活' : ' · 已淘汰')
    return row
  }))
}
function frame(now: number) {
  const elapsed = previous ? Math.min((now - previous) / 1000, 0.1) : 0
  previous = now
  if (reviewing) {
    replay.frame(elapsed)
    requestAnimationFrame(frame)
    return
  }
  if (analyzing && !movie.paused) {
    requestAnimationFrame(frame)
    return
  }
  if (watching && !paused && battle.result) {
    breakTime += elapsed
    if (breakTime >= 4 && battle.round < MATCH_LENGTH) startNextRound()
  } else if (!paused && (watching || (started && training.tanks[0].alive))) {
    accumulator += elapsed
    const drive = Number(held('ArrowUp', 'KeyW')) - Number(held('ArrowDown', 'KeyS'))
    const turn = Number(held('ArrowRight', 'KeyD')) - Number(held('ArrowLeft', 'KeyA'))
    while (accumulator >= STEP) {
      if (watching) {
        advanceBattle(battle)
        tracks.record()
      }
      else step(training, [{ drive, turn, fire: held('Space') || queuedShot }])
      const world = watching ? battle.world : training
      for (const event of world.events) audio.play(event.kind, 2 * event.x / WIDTH - 1)
      queuedShot = false
      accumulator -= STEP
      if (watching && battle.result) {
        const winner = battle.result.winner
        history.unshift({ round: battle.round, outcome: winner === null ? '平局' : roster[winner].name + '  +1' })
        history.splice(3)
        updateHistory()
      }
      if (watching ? battle.result : !training.tanks[0].alive) {
        audio.play('round')
        clearInput()
        displayState()
        break
      }
    }
  }
  drawArena(board, watching ? battle.world : training, watching ? tracks : undefined)
  if (watching) ranking()
  hud()
  requestAnimationFrame(frame)
}
switchMode(true, location.hash === '#trajectory')
requestAnimationFrame(frame)
