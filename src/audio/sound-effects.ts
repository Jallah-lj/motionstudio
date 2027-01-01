import { boom, drum, NOTES } from './music/instruments'
import type { DrumName, NoteName } from './music/instruments'
import type { EffectGroup, SoundDefinition } from './sound-library'
import { bell, decay, hump, noise, render, sweep, TAU, windNoise } from './sound-parts'
import type { Voice } from './sound-parts'

/** More built-in sound effects, worked out from formulas like the others. */

const effect = (group: EffectGroup, id: string, label: string, make: () => Float32Array): SoundDefinition => ({ id, label, category: 'effects', group, make })

/** Air that moves past: `from` and `to` are the brightness at both ends, `peak` where it is loudest. */
const air = (seconds: number, from: number, to: number, peak: number, width: number, seed: number) => () => {
  const wind = windNoise((t) => from + (to - from) * (t / seconds), width, seed)
  return render(seconds, (t) => wind(t) * hump(t, seconds, peak))
}
const after = (samples: Float32Array, seconds: number) => {
  const out = new Float32Array(Math.round(seconds * 44_100) + samples.length)
  out.set(samples, Math.round(seconds * 44_100))
  return out
}
const mix = (...sounds: Float32Array[]) => {
  const out = new Float32Array(Math.max(...sounds.map(({ length }) => length)))
  for (const sound of sounds) for (let i = 0; i < sound.length; i += 1) out[i] += sound[i]
  // Without a step at the very end.
  for (let i = 0; i < Math.min(200, out.length); i += 1) out[out.length - 1 - i] *= i / 200
  return out
}
const louder = (samples: Float32Array, by: number) => samples.map((sample) => sample * by)
const backwards = (samples: Float32Array) => samples.slice().reverse()
/** The same sound again and again, softer each time. */
const trail = (samples: Float32Array, gap: number, count: number, keep: number) => mix(...Array.from({ length: count }, (_, i) => after(louder(samples, keep ** i), gap * i)))
const note = (name: NoteName, midi: number, seconds: number, strength = 0.9) => NOTES[name](midi, seconds, strength)[0]
const chord = (name: NoteName, midis: number[], seconds: number, apart = 0) => mix(...midis.map((midi, index) => after(note(name, midi, seconds), index * apart)))
const beats = (...hits: [DrumName, number, number?][]) => mix(...hits.map(([name, at, gain = 1]) => after(louder(drum(name), gain), at)))
const tone = (seconds: number, frequency: Voice, level: Voice, drive = 1) => {
  const sound = sweep(frequency)
  return render(seconds, (t) => Math.tanh(drive * sound(t)) * level(t))
}
/** Soft noise whose strength follows `level`. */
const rustle = (seconds: number, center: Voice, width: number, level: Voice, seed: number) => {
  const wind = windNoise(center, width, seed)
  return render(seconds, (t) => wind(t) * level(t))
}
/** Many small sounds at random moments. */
const scatter = (seconds: number, count: number, seed: number, make: (next: () => number) => Float32Array) => {
  const next = noise(seed)
  const chance = () => (next() + 1) / 2
  const out = new Float32Array(Math.round(seconds * 44_100))
  for (let i = 0; i < count; i += 1) {
    const sound = make(chance)
    const at = Math.floor(chance() * Math.max(1, out.length - sound.length))
    for (let k = 0; k < sound.length && at + k < out.length; k += 1) out[at + k] += sound[k]
  }
  return mix(out)
}

export const MORE_EFFECTS: readonly SoundDefinition[] = [
  effect('move', 'whoosh-soft', 'Soft whoosh', air(1.1, 250, 1400, 0.5, 0.7, 31)),
  effect('move', 'whoosh-fast', 'Fast whoosh', air(0.38, 700, 6200, 0.62, 0.45, 32)),
  effect('move', 'whoosh-deep', 'Deep whoosh', () => mix(air(1.3, 120, 800, 0.55, 0.6, 33)(), louder(tone(1.3, (t) => 60 + 40 * t, (t) => hump(t, 1.3, 0.55)), 0.5))),
  effect('move', 'whoosh-double', 'Double whoosh', () => mix(air(0.42, 500, 4000, 0.5, 0.5, 34)(), after(air(0.5, 4500, 600, 0.4, 0.5, 35)(), 0.3))),
  effect('move', 'whip', 'Whip', () => mix(air(0.22, 900, 9000, 0.85, 0.4, 36)(), after(louder(drum('snap'), 0.8), 0.19))),
  effect('move', 'fly-by', 'Fly by', () => {
    const engine = sweep((t) => 210 - 90 * Math.tanh((t - 0.8) * 5))
    const wind = windNoise((t) => 900 - 500 * Math.tanh((t - 0.8) * 5), 0.5, 37)
    return render(1.7, (t) => (Math.tanh(3 * engine(t)) * 0.35 + wind(t)) / (1 + ((t - 0.8) * 4.5) ** 2))
  }),
  effect('move', 'paper', 'Page turn', () => rustle(0.55, (t) => 2500 + 3500 * Math.sin(t * 5), 0.9, (t) => hump(t, 0.55, 0.35) * (0.6 + 0.4 * Math.sin(t * 160)), 38)),
  effect('move', 'zip', 'Zip', () => tone(0.32, (t) => 260 + 2600 * (t / 0.32) ** 2, (t) => hump(t, 0.32, 0.8) * (Math.sin(TAU * 70 * t) > 0 ? 1 : 0.35), 2)),
  effect('move', 'rewind', 'Rewind', () => tone(0.9, (t) => 700 + 1900 * t + 260 * Math.sin(TAU * 17 * t), (t) => hump(t, 0.9, 0.7) * 0.8, 2.4)),
  effect('move', 'tape-stop', 'Tape stop', () => tone(0.9, (t) => 320 * Math.max(0.02, 1 - t / 0.85) ** 1.6, (t) => Math.max(0, 1 - t / 0.9), 2)),

  effect('hit', 'boom', 'Deep boom', () => boom()),
  effect('hit', 'punch', 'Punch', () => mix(drum('kick'), louder(drum('dustySnare'), 0.6), louder(drum('clap'), 0.25))),
  effect('hit', 'slam', 'Slam', () => mix(drum('bigDrum'), louder(drum('snare'), 0.5), louder(trail(drum('dustySnare'), 0.055, 6, 0.6), 0.35))),
  effect('hit', 'thud', 'Thud', () => drum('softKick')),
  effect('hit', 'taiko', 'Big drum', () => trail(drum('bigDrum'), 0.27, 3, 0.55)),
  effect('hit', 'metal-hit', 'Metal hit', () => mix(louder(note('bell', 38, 1.6), 0.8), louder(note('bell', 45, 1.2), 0.5), louder(drum('crash'), 0.35))),
  effect('hit', 'cymbal', 'Cymbal', () => mix(drum('crash'))),
  effect('hit', 'sub-drop', 'Bass drop', () => tone(1.8, (t) => 32 + 95 * decay(t, 0.4), (t) => decay(t, 0.75), 1.8)),
  effect('hit', 'snap', 'Finger snap', () => mix(drum('snap'))),
  effect('hit', 'clap', 'Clap', () => mix(drum('clap'))),
  effect('hit', 'drum-roll', 'Drum roll', () => mix(beats(...Array.from({ length: 44 }, (_, i): [DrumName, number, number] => ['snare', i * 0.038, 0.18 + 0.5 * (i / 44) ** 2])), after(mix(drum('kick'), drum('crash')), 1.7))),

  effect('film', 'braam', 'Trailer horn', () => mix(chord('brass', [31, 38, 43], 1.9), louder(note('boomBass', 31, 1.9), 0.8), louder(boom(), 0.5))),
  effect('film', 'riser-long', 'Long riser', () => {
    const [low, high] = [sweep((t) => 90 * 2 ** (t * 0.62)), sweep((t) => 90.8 * 2 ** (t * 0.625) * 1.5)]
    const wind = windNoise((t) => 250 + 4200 * (t / 4) ** 2, 0.5, 41)
    return render(4, (t) => (low(t) * 0.3 + high(t) * 0.2 + wind(t)) * (t / 4) ** 2.2)
  }),
  effect('film', 'reverse', 'Reverse swell', () => backwards(mix(drum('crash'), louder(note('piano', 57, 2.2), 0.5)))),
  effect('film', 'tension', 'Tension', () => mix(chord('strings', [62, 63, 69], 3), louder(tone(3.2, () => 46, (t) => 0.6 + 0.4 * Math.sin(TAU * 1.3 * t)), 0.5))),
  effect('film', 'heartbeat', 'Heartbeat', () => mix(...[0, 0.9, 1.8].flatMap((at) => [after(drum('softKick'), at), after(louder(drum('softKick'), 0.7), at + 0.24)]))),
  effect('film', 'clock', 'Ticking clock', () => beats(...Array.from({ length: 8 }, (_, i): [DrumName, number, number] => ['rim', i * 0.5, i % 2 === 0 ? 1 : 0.6]))),
  effect('film', 'projector', 'Film projector', () => mix(beats(...Array.from({ length: 48 }, (_, i): [DrumName, number, number] => ['rim', i / 18, i % 2 === 0 ? 0.5 : 0.3])), louder(rustle(2.8, () => 700, 0.9, () => 0.4, 42), 0.6))),
  effect('film', 'camera-burst', 'Camera burst', () => trail(mix(drum('rim'), louder(drum('hat'), 1.5)), 0.11, 6, 0.97)),
  effect('film', 'focus-beep', 'Focus beep', () => mix(tone(0.09, () => 2050, () => 0.6), after(tone(0.12, () => 2050, () => 0.6), 0.14))),
  effect('film', 'glitch', 'Glitch', () => {
    const next = noise(43)
    let hold = 0
    return render(0.6, (t) => {
      const part = Math.floor(t * 34)
      if (Math.floor(t * 44_100) % (3 + (part % 7) * 5) === 0) hold = next()
      return part % 5 === 3 ? 0 : hold * (part % 3 === 0 ? 1 : 0.5) + (part % 4 === 0 ? Math.sign(Math.sin(TAU * (180 + part * 60) * t)) * 0.4 : 0)
    })
  }),
  effect('film', 'static', 'TV static', () => rustle(1.2, () => 5200, 1.2, (t) => 0.7 + 0.3 * Math.sin(TAU * 50 * t), 44)),
  effect('film', 'vinyl', 'Needle on a record', () => mix(louder(drum('rim'), 0.6), scatter(2.4, 60, 45, (chance) => louder(drum('hat').slice(0, 260), 0.15 + 0.5 * chance())))),

  effect('tap', 'tap', 'Tap', () => mix(drum('rim'))),
  effect('tap', 'bubble', 'Bubble', () => tone(0.2, (t) => 330 + 2600 * t, (t) => decay(t, 0.05) * Math.min(1, t / 0.01))),
  effect('tap', 'bubbles', 'Bubbles', () => scatter(1.5, 14, 46, (chance) => { const base = 280 + 700 * chance(); return tone(0.14, (t) => base + 3000 * t, (t) => decay(t, 0.04)) })),
  effect('tap', 'toggle', 'Switch', () => mix(drum('rim'), after(louder(drum('hat'), 0.8), 0.045))),
  effect('tap', 'notify', 'Notification', () => mix(note('marimba', 76, 0.4), after(note('marimba', 83, 0.5), 0.13))),
  effect('tap', 'message', 'Message sent', () => mix(tone(0.16, (t) => 520 + 2600 * t, (t) => decay(t, 0.06)), after(louder(tone(0.12, () => 1250, (t) => decay(t, 0.04)), 0.6), 0.09))),
  effect('tap', 'countdown', 'Countdown', () => mix(...[0, 1, 2].map((at) => after(tone(0.14, () => 880, (t) => decay(t, 0.09)), at)), after(tone(0.7, () => 1760, (t) => decay(t, 0.3)), 3))),
  effect('tap', 'keyboard', 'Fast typing', () => { const next = noise(47); return beats(...Array.from({ length: 22 }, (_, i): [DrumName, number, number] => ['rim', i * 0.075 + (next() + 1) * 0.018, 0.35 + 0.3 * Math.abs(next())])) }),
  effect('tap', 'pencil', 'Pencil', () => rustle(1.1, (t) => 3400 + 900 * Math.sin(t * 38), 0.6, (t) => Math.max(0, Math.sin(t * 19)) ** 0.5 * 0.7, 48)),

  effect('magic', 'shimmer', 'Shimmer', () => scatter(2, 34, 49, (chance) => louder(note('bell', 84 + Math.floor(chance() * 5) * 3, 0.4, 0.5), 0.2 + 0.3 * chance()))),
  effect('magic', 'harp', 'Harp', () => chord('guitar', [48, 52, 55, 60, 64, 67, 72, 76, 79, 84], 1.6, 0.055)),
  effect('magic', 'chimes', 'Wind chimes', () => scatter(2.8, 13, 50, (chance) => louder(note('bell', [79, 81, 84, 86, 91][Math.floor(chance() * 5)], 1.1, 0.7), 0.3 + 0.5 * chance()))),
  effect('magic', 'level-up', 'Level up', () => chord('synth', [60, 64, 67, 72], 0.3, 0.09)),
  effect('magic', 'reveal', 'Reveal', () => mix(air(0.9, 500, 5000, 0.9, 0.5, 51)(), after(chord('bell', [72, 76, 79, 84], 1.5, 0.03), 0.8))),
  effect('magic', 'big-bell', 'Big bell', () => render(3.4, (t) => bell(t, 196, 1.4) + 0.5 * bell(t, 294, 0.9))),
  effect('magic', 'fanfare', 'Fanfare', () => mix(chord('brass', [60, 64, 67], 0.14), after(chord('brass', [60, 64, 67], 0.14), 0.18), after(chord('brass', [60, 64, 67], 0.14), 0.36), after(mix(chord('brass', [64, 67, 72], 1.2), louder(drum('crash'), 0.4)), 0.54))),
  effect('magic', 'orchestra-hit', 'Orchestra hit', () => mix(chord('stab', [48, 55, 60, 63, 67, 72], 0.4), louder(chord('brass', [48, 60], 0.35), 0.8), louder(drum('bigDrum'), 0.8))),

  effect('fun', 'boing', 'Boing', () => tone(0.75, (t) => 170 + 130 * Math.sin(TAU * 11 * t) * decay(t, 0.3) + 90 * t, (t) => decay(t, 0.28), 1.6)),
  effect('fun', 'slide-up', 'Slide up', () => tone(0.55, (t) => 380 + 1500 * (t / 0.55) ** 1.4, (t) => hump(t, 0.55, 0.7) ** 0.5 * 0.7)),
  effect('fun', 'slide-down', 'Slide down', () => tone(0.7, (t) => 1700 - 1350 * (t / 0.7) ** 0.7, (t) => hump(t, 0.7, 0.25) ** 0.5 * 0.7)),
  effect('fun', 'trombone', 'Sad trombone', () => mix(...[[58, 0], [57, 0.38], [56, 0.76]].map(([midi, at]) => after(note('brass', midi - 5, 0.32), at)), after(tone(1.1, (t) => 155 * (1 - 0.05 * t) * (1 + 0.025 * Math.sin(TAU * 6 * t)), (t) => decay(t, 0.7) * 0.5, 3), 1.14))),
  effect('fun', 'rimshot', 'Joke drums', () => beats(['snare', 0], ['tom', 0.17], ['kick', 0.42], ['crash', 0.42, 0.8])),
  effect('fun', 'squeak', 'Squeak', () => tone(0.24, (t) => 1500 + 900 * Math.sin(TAU * 4 * t), (t) => hump(t, 0.24, 0.4) ** 0.5 * 0.6)),
  effect('fun', 'buzzer', 'Buzzer', () => tone(0.8, () => 116, (t) => (t < 0.76 ? 0.8 : 0), 9)),
  effect('fun', 'arcade', 'Arcade win', () => mix(...[72, 76, 79, 84, 88, 91].map((midi, i) => after(louder(tone(0.12, () => 440 * 2 ** ((midi - 69) / 12), (t) => decay(t, 0.09), 6), 0.5), i * 0.075)))),
  effect('fun', 'jump', 'Jump', () => tone(0.28, (t) => 240 + 1700 * t, (t) => decay(t, 0.14), 5)),
  effect('fun', 'record-scratch', 'Record scratch', () => { const wind = windNoise((t) => 900 + 2600 * Math.abs(Math.sin(t * 15)), 0.25, 52); return render(0.5, (t) => wind(t) * Math.abs(Math.sin(t * 15)) ** 0.7 * (t < 0.44 ? 1 : 0)) }),

  effect('nature', 'thunder', 'Thunder', () => rustle(3.6, (t) => 260 * decay(t, 2) + 60, 0.7, (t) => decay(t, 1.1) * (0.55 + 0.45 * Math.sin(t * 9 + Math.sin(t * 23) * 2)) + 0.7 * decay(Math.abs(t - 0.5), 0.12), 53)),
  effect('nature', 'rain', 'Rain', () => mix(louder(rustle(5, () => 3600, 1.3, () => 0.5, 54), 0.5), scatter(5, 260, 55, (chance) => louder(tone(0.03, () => 1800 + 2600 * chance(), (t) => decay(t, 0.006)), 0.1 + 0.22 * chance())))),
  effect('nature', 'waves', 'Sea waves', () => rustle(6, (t) => 500 + 900 * Math.max(0, Math.sin((t * TAU) / 6 - 0.4)), 0.95, (t) => 0.18 + 0.82 * Math.max(0, Math.sin((t * TAU) / 6 - 0.4)) ** 1.6, 56)),
  effect('nature', 'wind', 'Wind', () => rustle(5, (t) => 420 + 260 * Math.sin(t * 1.7) + 90 * Math.sin(t * 5.1), 0.28, (t) => 0.6 + 0.4 * Math.sin(t * 1.7), 57)),
  effect('nature', 'fire', 'Campfire', () => mix(louder(rustle(4, () => 420, 0.9, (t) => 0.6 + 0.3 * Math.sin(t * 7), 58), 0.6), scatter(4, 48, 59, (chance) => louder(drum('snap').slice(0, 900), 0.12 + 0.6 * chance() ** 2)))),
  effect('nature', 'birds', 'Birds', () => scatter(3.6, 15, 60, (chance) => { const [base, turn] = [2500 + 1900 * chance(), 14 + 20 * chance()]; return louder(tone(0.18, (t) => base + 700 * Math.sin(TAU * turn * t), (t) => hump(t, 0.18, 0.4)), 0.25 + 0.4 * chance()) })),
  effect('nature', 'crickets', 'Night crickets', () => render(3.6, (t) => Math.sin(TAU * 4300 * t) * Math.max(0, Math.sin(TAU * 27 * t)) * (t % 0.9 < 0.42 ? 0.6 : 0) + 0.35 * Math.sin(TAU * 3900 * t) * Math.max(0, Math.sin(TAU * 24 * t)) * ((t + 0.5) % 1.2 < 0.4 ? 1 : 0))),
  effect('nature', 'drip', 'Water drop', () => trail(tone(0.16, (t) => 900 + 900 * decay(t, 0.012) + 1400 * t, (t) => decay(t, 0.035)), 0.16, 4, 0.35)),
]
