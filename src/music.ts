// Eight bars in A minor. The last bar turns back into the opening bass note.
export function createMusicLoop(context: BaseAudioContext) {
  const rate = 22050, beat = 0.5
  const buffer = context.createBuffer(1, 8 * 4 * beat * rate, rate)
  const samples = buffer.getChannelData(0)
  const chords = [
    [45, 60, 64, 67], [41, 60, 65, 69], [48, 60, 64, 67], [43, 59, 62, 67],
    [45, 60, 64, 69], [41, 60, 65, 69], [38, 62, 65, 69], [40, 59, 64, 68],
  ]
  function note(start: number, pitch: number, length: number, level: number, bass = false) {
    const hz = 440 * 2 ** ((pitch - 69) / 12)
    const offset = Math.round(start * rate)
    const count = Math.min(Math.round(length * rate), samples.length - offset)
    for (let i = 0; i < count; i++) {
      const t = i / rate, phase = 2 * Math.PI * hz * t
      const tone = Math.sin(phase) + (bass ? 0.32 : 0.19) * Math.sin(2 * phase) + 0.12 * Math.sin(3 * phase)
      const envelope = Math.min(1, t / 0.009, (count - 1 - i) / (rate * 0.032))
      samples[offset + i] += level * tone * envelope * Math.exp(-(bass ? 4 : 7) * t)
    }
  }
  chords.forEach(([root, low, mid, high], bar) => {
    const start = bar * 4 * beat
    note(start, root, 0.42, 0.45, true)
    note(start + 1.5 * beat, root + 12, 0.17, 0.22, true)
    note(start + 2 * beat, root + 7, 0.36, 0.33, true)
    note(start + 3.5 * beat, root, 0.18, 0.22, true)
    const melody = bar % 2 ? [high, mid, low, mid, high] : [low, mid, high, mid, low]
    const rhythm = [0.5, 1, 1.75, 2.5, 3]
    melody.forEach((pitch, i) => note(start + rhythm[i] * beat, pitch, i === 4 ? 0.39 : 0.21, 0.28))
  })
  return buffer
}
