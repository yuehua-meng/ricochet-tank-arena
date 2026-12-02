import type { ArenaEvent } from './simulation'
import { createMusicLoop } from './music'

type Cue = ArenaEvent['kind'] | 'round'
const duration = { fire: 0.14, bounce: 0.13, armor: 0.19, hit: 0.68, round: 0.49 }
const tau = Math.PI * 2

// Short, pre-rendered mono samples can be reused for simultaneous spatial voices.
export function synthesize(kind: Cue, rate: number) {
  const samples = new Float32Array(Math.ceil(duration[kind] * rate))
  let seed = 23, lowNoise = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    lowNoise += (noise - lowNoise) * (1 - Math.exp(-tau * 950 / rate))
    let sample: number
    switch (kind) {
      case 'fire':
        sample = 0.64 * Math.sin(tau * (74 * t + 2.1 * (1 - Math.exp(-65 * t)))) * Math.exp(-33 * t)
          + 0.38 * noise * Math.exp(-88 * t)
        break
      case 'bounce':
        sample = 0.28 * Math.sin(tau * 1280 * t) * Math.exp(-36 * t)
          + 0.16 * Math.sin(tau * 2137 * t) * Math.exp(-56 * t)
        break
      case 'armor':
        sample = (0.35 * Math.sin(tau * 385 * t) + 0.26 * Math.sin(tau * 614 * t)) * Math.exp(-24 * t)
          + 0.34 * noise * Math.exp(-74 * t)
        break
      case 'hit': {
        const boom = Math.sin(tau * (45 * t + 2.8 * (1 - Math.exp(-28 * t))))
        const debris = Math.max(0, t - 0.055)
        sample = (0.59 * boom + 0.85 * lowNoise) * Math.exp(-7.4 * t)
          + 0.4 * noise * Math.exp(-78 * t)
          + 0.25 * (noise - lowNoise) * Math.sin(54 * debris) ** 6 * Math.exp(-8 * debris)
        break
      }
      case 'round': {
        // Let the final impact land before the two-note cadence.
        const local = t - (t < 0.24 ? 0.095 : 0.24)
        const freq = t < 0.24 ? 440 : 659.25
        const end = t < 0.24 ? 0.24 : duration.round
        sample = local < 0 ? 0 : 0.32 * Math.sin(tau * freq * local) * Math.exp(-13 * local)
          * Math.min(1, local / 0.006, (end - t) / 0.012)
        break
      }
    }
    samples[i] = sample * Math.min(1, t / 0.002, (duration[kind] - t) / 0.008)
  }
  return samples
}

const settingsKey = 'tank-trouble.audio.v1'
function readSettings() {
  let enabled = true, music = false, volume = 60
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey) || 'null')
    if (typeof saved?.enabled === 'boolean') enabled = saved.enabled
    if (typeof saved?.music === 'boolean') music = saved.music
    if (Number.isFinite(saved?.volume)) volume = Math.round(Math.max(0, Math.min(100, saved.volume)))
  } catch { /* Storage is optional in a private session. */ }
  return { enabled, music, volume }
}

export function gameAudio() {
  const settings = readSettings()
  const toggle = document.querySelector<HTMLButtonElement>('#audio-toggle')!
  const musicToggle = document.querySelector<HTMLButtonElement>('#music-toggle')!
  const volume = document.querySelector<HTMLInputElement>('#audio-volume')!
  const value = document.querySelector<HTMLOutputElement>('#volume-value')!
  let context: AudioContext | undefined, master: GainNode | undefined
  let loopBuffer: AudioBuffer | undefined, musicVoice: AudioBufferSourceNode | undefined
  let musicGain: GainNode | undefined, reviewing = false
  let lastBounce = -Infinity
  const buffers = new Map<Cue, AudioBuffer>()
  const voices = new Set<AudioBufferSourceNode>()
  const supported = typeof AudioContext !== 'undefined'
  function controls() {
    const audible = settings.enabled && context?.state === 'running'
    toggle.textContent = !supported ? '音效不可用' : audible ? '音效：开' : settings.enabled ? '开启音效' : '音效：关'
    toggle.setAttribute('aria-pressed', String(!!audible))
    const musicOn = settings.music && context?.state === 'running'
    musicToggle.textContent = !supported ? 'BGM 不可用' : musicOn ? 'BGM：开' : settings.music ? '开启 BGM' : 'BGM：关'
    musicToggle.setAttribute('aria-pressed', String(!!musicOn))
    toggle.disabled = musicToggle.disabled = volume.disabled = !supported
    volume.value = String(settings.volume)
    value.value = settings.volume + '%'
  }
  function save() {
    try { localStorage.setItem(settingsKey, JSON.stringify(settings)) } catch { /* Session-only settings. */ }
  }
  function setGain() {
    if (master && context) master.gain.setTargetAtTime(settings.volume / 100, context.currentTime, 0.007)
  }
  function syncMusic() {
    if (!context || !master) return
    const now = context.currentTime
    if (!settings.music || document.hidden || context.state !== 'running') {
      if (musicVoice && musicGain) {
        const level = musicGain.gain.value
        musicGain.gain.cancelScheduledValues(now)
        musicGain.gain.setValueAtTime(level, now)
        musicGain.gain.linearRampToValueAtTime(0, now + 0.025)
        musicVoice.stop(now + 0.03)
        musicVoice = undefined
        musicGain = undefined
      }
      return
    }
    if (!musicVoice) {
      loopBuffer ??= createMusicLoop(context)
      const source = context.createBufferSource(), gain = context.createGain()
      source.buffer = loopBuffer
      source.loop = true
      gain.gain.value = 0
      source.connect(gain).connect(master)
      source.onended = () => { source.disconnect(); gain.disconnect() }
      source.start()
      musicVoice = source
      musicGain = gain
    }
    musicGain!.gain.setTargetAtTime(reviewing ? 0.08 : 0.21, now, 0.055)
  }
  function unlock() {
    if ((!settings.enabled && !settings.music) || !supported) return
    if (!context) {
      context = new AudioContext({ latencyHint: 'interactive' })
      master = context.createGain()
      master.gain.value = settings.volume / 100
      const limiter = context.createDynamicsCompressor()
      limiter.threshold.value = -9
      limiter.ratio.value = 5
      master.connect(limiter).connect(context.destination)
      context.onstatechange = () => { syncMusic(); controls() }
    }
    if (context.state !== 'running') void context.resume().then(controls, controls)
    controls()
  }
  function stop() {
    for (const voice of voices) voice.stop()
    voices.clear()
    lastBounce = -Infinity
  }
  function play(kind: Cue, pan = 0, level = 1, featured = false) {
    if (!context || context.state !== 'running' || !master || !settings.enabled || !settings.volume || document.hidden) return
    const now = context.currentTime
    if (kind === 'bounce') {
      if (!featured && now - lastBounce < 0.055) return
      lastBounce = now
    }
    let buffer = buffers.get(kind)
    if (!buffer) {
      const samples = synthesize(kind, context.sampleRate)
      buffer = context.createBuffer(1, samples.length, context.sampleRate)
      buffer.getChannelData(0).set(samples)
      buffers.set(kind, buffer)
    }
    const source = context.createBufferSource()
    const gain = context.createGain()
    const panner = context.createStereoPanner()
    source.buffer = buffer
    gain.gain.value = level
    panner.pan.value = Math.max(-1, Math.min(1, pan)) * 0.8
    source.connect(gain).connect(panner).connect(master)
    voices.add(source)
    source.onended = () => {
      voices.delete(source)
      source.disconnect(); gain.disconnect(); panner.disconnect()
    }
    source.start()
  }
  toggle.onclick = () => {
    settings.enabled = !(settings.enabled && context?.state === 'running')
    if (settings.enabled) unlock()
    else stop()
    setGain()
    controls()
    save()
  }
  musicToggle.onclick = () => {
    settings.music = !(settings.music && context?.state === 'running')
    if (settings.music) unlock()
    syncMusic()
    controls()
    save()
  }
  document.addEventListener('visibilitychange', syncMusic)
  volume.oninput = () => {
    settings.volume = Number(volume.value)
    unlock()
    setGain()
    controls()
    save()
  }
  function activate(e: Event) {
    if (e.target !== toggle && e.target !== musicToggle && (!context || context.state !== 'running')) unlock()
  }
  window.addEventListener('click', activate, true)
  window.addEventListener('keydown', activate, true)
  window.addEventListener('pointerup', activate, true)
  controls()
  return { play, stop, setReplayMix(active: boolean) { reviewing = active; syncMusic() } }
}
export type GameAudio = ReturnType<typeof gameAudio>
