const pattern = [0.02, 0.14, 0.24, 0.36, 0.58, 0.71, 0.8, 0.92, 1.11, 1.23, 1.5, 1.59, 1.72, 1.91]
const voicing: Record<string, [pitch: number, cutoff: number, gain: number]> = {
  Thocky: [132, 790, .4],
  Clacky: [390, 3400, .44],
  Creamy: [184, 1150, .36],
  Marbly: [270, 2000, .38],
  Quiet: [206, 850, .15],
}

let context: AudioContext | undefined
let active: GainNode | undefined
let generation = 0

export function stopPreview() {
  generation++
  active?.disconnect()
  active = undefined
}

export async function playPreview(profile = 'Thocky') {
  stopPreview()
  const attempt = generation
  context ??= new AudioContext()
  const audio = context
  if (audio.state !== 'running') {
    await Promise.race([
      audio.resume(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Playback needs a tap')), 450)),
    ])
  }
  if (attempt !== generation) return
  const output = audio.createGain()
  active = output
  output.connect(audio.destination)
  const [pitch, cutoff, gain] = voicing[profile] ?? voicing.Thocky
  const noise = audio.createBuffer(1, Math.round(audio.sampleRate * .053), audio.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) {
    samples[i] = (Math.random() * 2 - 1) * Math.exp(-5.7 * i / samples.length)
  }
  const start = audio.currentTime + .02
  for (const [i, delay] of pattern.entries()) {
    const at = start + delay
    const hit = audio.createBufferSource()
    const filter = audio.createBiquadFilter()
    const transient = audio.createGain()
    hit.buffer = noise
    filter.frequency.value = cutoff * (.85 + (i % 4) * .1)
    transient.gain.value = gain * (i === 7 ? .85 : .58)
    hit.connect(filter).connect(transient).connect(output)
    hit.start(at)
    const tone = audio.createOscillator()
    const decay = audio.createGain()
    tone.frequency.value = pitch * (i === 7 ? .8 : .98 + (i % 3) * .04)
    decay.gain.setValueAtTime(gain * .14, at)
    decay.gain.exponentialRampToValueAtTime(.001, at + .048)
    tone.connect(decay).connect(output)
    tone.start(at)
    tone.stop(at + .052)
  }
  setTimeout(() => {
    if (active === output) stopPreview()
  }, 2100)
}
