import { genreOf } from './genres'
import type { GenreId, Mode } from './genres'
import { boom, crackle, drum, midiToHz, MUSIC_RATE, NOTES, randomFrom, rise } from './instruments'
import type { DrumName, NoteName, Sound } from './instruments'

/**
 * Writes and plays a complete song: an opening, a main part that comes in with
 * a hit, a quieter middle and an ending. The same number always gives the same
 * song and another number another one, so nobody has to share theirs.
 */

const SCALES: Record<Mode, readonly number[]> = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], mixolydian: [0, 2, 4, 5, 7, 9, 10] }
const STEPS = 16
export const LONGEST_SONG = 150
/** Their tune is calm enough to begin right away. */
const OPENS_WITH_TUNE: ReadonlySet<GenreId> = new Set(['piano', 'ambient'])

type Part = 'intro' | 'verse' | 'main' | 'break' | 'end'

/** One note of the score. `at` and `length` are in sixteenths from the start. */
export interface Note {
  sound: NoteName
  bus: 'bass' | 'music' | 'lead'
  midi: number
  at: number
  length: number
  gain: number
  strength: number
  pan: number
}
interface Hit {
  drum: DrumName
  at: number
  gain: number
  pan: number
}

export interface Score {
  genre: GenreId
  seed: number
  name: string
  tempo: number
  bars: number
  parts: Part[]
  notes: Note[]
  hits: Hit[]
  /** When each beat falls, in seconds. */
  beats: number[]
  /** When the main part comes in, in seconds. */
  drop: number
  seconds: number
}

const FIRST = ['Golden', 'Velvet', 'Silver', 'Midnight', 'Open', 'Paper', 'Crimson', 'Quiet', 'Electric', 'Amber', 'Distant', 'Rising', 'Wild', 'Slow', 'Northern', 'Sunlit', 'Hidden', 'Neon', 'Coastal', 'Endless', 'Copper', 'Brave', 'Restless', 'Tender']
const SECOND = ['Horizon', 'Streets', 'Letters', 'Harbour', 'Skyline', 'Rivers', 'Motion', 'Garden', 'Signals', 'Echoes', 'Summit', 'Lanterns', 'Tides', 'Parade', 'Windows', 'Embers', 'Voyage', 'Seasons', 'Avenue', 'Orbit', 'Savanna', 'Mirrors', 'Dreams', 'Footsteps']

/** Which part each bar belongs to. */
export function planParts(bars: number): Part[] {
  if (bars <= 2) return Array.from({ length: bars }, (_, bar) => (bar === bars - 1 && bars > 1 ? 'end' : 'main'))
  const intro = bars <= 6 ? 1 : bars <= 14 ? 2 : 4
  const body = bars - intro - 1
  const quiet = body >= 14 ? 4 : body >= 9 ? 2 : 0
  const quietFrom = Math.round((body * 0.55) / 2) * 2
  return [
    ...Array.from({ length: intro }, (): Part => 'intro'),
    // The tune joins after a few bars, so that something is left to come.
    ...Array.from({ length: body }, (_, bar): Part => (quiet > 0 && bar >= quietFrom && bar < quietFrom + quiet ? 'break' : bar < Math.min(4, Math.floor(body / 4)) ? 'verse' : 'main')),
    'end',
  ]
}

interface Choice {
  next: () => number
  pick: <T>(from: readonly T[]) => T
}

/** Notes of the chord on a step of the scale, as steps away from the key. */
const chordSteps = (degree: number, sevenths: boolean) => (sevenths ? [0, 2, 4, 6] : [0, 2, 4]).map((third) => degree + third)

/** Reads a pattern: where a note starts and how many sixteenths it lasts. */
export function readPattern(pattern: string): { at: number; length: number; mark: string }[] {
  const notes: { at: number; length: number; mark: string }[] = []
  for (let at = 0; at < pattern.length; at += 1) {
    const mark = pattern[at]
    if (mark === '-') {
      const last = notes[notes.length - 1]
      if (last && last.at + last.length === at) last.length += 1
    } else if (mark !== '.') notes.push({ at, length: 1, mark })
  }
  return notes
}

export function writeSong(genreId: GenreId, seed: number, seconds: number): Score {
  const genre = genreOf(genreId)
  // Neighbouring numbers must not give similar songs.
  const next = randomFrom(Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ genreId.length * 7919)
  const { pick }: Choice = { next, pick: (from) => from[Math.floor(next() * from.length)] }
  const tempo = Math.round(genre.tempo[0] + next() * (genre.tempo[1] - genre.tempo[0]))
  const bar = 240 / tempo
  const bars = Math.max(2, Math.ceil(Math.min(seconds, LONGEST_SONG) / bar))
  const parts = planParts(bars)
  const mode = pick(genre.modes)
  const scale = SCALES[mode]
  const key = 53 + Math.floor(next() * 10)
  const progression = pick(genre.chords)
  // The answer to it, now and then.
  const other = pick(genre.chords)
  const pitch = (step: number) => key + scale[((step % 7) + 7) % 7] + 12 * Math.floor(step / 7)

  const beat = pick(genre.beats)
  const bassSound = pick(genre.bass.sounds)
  const bassLine = pick(genre.bass.patterns)
  const compSound = pick(genre.comp.sounds)
  const compLine = pick(genre.comp.patterns)
  const padSound = genre.pad && pick(genre.pad.sounds)
  const leadSound = pick(genre.lead.sounds.filter((sound) => genre.lead.sounds.length === 1 || sound !== compSound))
  const arpSound = genre.arp && pick(genre.arp.sounds)
  const arpLine = genre.arp && pick(genre.arp.patterns)
  const arpOrder = pick([[0, 1, 2, 1], [0, 1, 2, 3], [0, 2, 1, 2], [2, 1, 0, 1]])

  // A tune of two bars. It is told again over other chords, which is what makes it a tune.
  const phrase = (rhythm: string) => {
    let step = 2 + Math.floor(next() * 3)
    return readPattern(rhythm).map(({ at, length }) => {
      const jump = next()
      step += jump < 0.38 ? 1 : jump < 0.72 ? -1 : jump < 0.84 ? 2 : jump < 0.94 ? -2 : 0
      step = Math.max(-1, Math.min(8, step))
      return { at, length, step }
    })
  }
  const [question, answer] = [phrase(pick(genre.lead.rhythms)), phrase(pick(genre.lead.rhythms))]

  const notes: Note[] = []
  const hits: Hit[] = []
  let voicing: number[] = []
  let spoken = 0
  parts.forEach((part, index) => {
    const start = index * STEPS
    const turned = part === 'break' && index % 4 >= 2
    const degree = part === 'end' ? progression[0] : (turned ? other : progression)[index % progression.length]
    const steps = chordSteps(degree, genre.sevenths)
    const last = part === 'end'
    const [busy, full] = [part === 'main' || part === 'verse', part === 'main']
    const lift = parts[index + 1] !== undefined && parts[index + 1] !== part && !last && part !== 'verse'

    // Each chord stays close to the one before, as hands would play it.
    const around = voicing.length > 0 ? voicing.reduce((sum, note) => sum + note, 0) / voicing.length : key + 7
    voicing = steps.map((step) => {
      const note = pitch(step)
      return note + 12 * Math.round((around - note) / 12)
    }).sort((a, b) => a - b)

    const comp = last ? [{ at: 0, length: STEPS, mark: 'x' }] : readPattern(part === 'intro' && genre.pad ? 'x---------------' : part === 'break' ? 'x-------x-------' : compLine)
    for (const { at, length } of comp) {
      voicing.forEach((midi, voice) =>
        notes.push({ sound: compSound, bus: 'music', midi, at: start + at + (at === 0 && last ? voice * 0.12 : 0), length: Math.max(length, compSound === 'staccato' || compSound === 'muted' ? 1 : 1.5), gain: genre.comp.gain * (at % 4 === 0 ? 1 : 0.8) * (voice === voicing.length - 1 ? 1.05 : 0.9), strength: at % 4 === 0 ? 0.85 : 0.6, pan: (voice / voicing.length - 0.4) * 0.5 }),
      )
    }
    if (padSound && genre.pad && (part !== 'verse' || genre.epic)) for (const [voice, midi] of voicing.slice(0, 3).entries()) notes.push({ sound: padSound, bus: 'music', midi: midi + (voice === 0 ? 0 : 12 * (genre.epic && full ? 1 : 0)), at: start, length: STEPS, gain: genre.pad.gain * (full ? 1 : 0.85), strength: full ? 0.8 : 0.45, pan: (voice - 1) * 0.4 })

    if (part !== 'intro' && !(part === 'break' && genreId !== 'amapiano')) {
      const line = last ? '1---------------' : part === 'break' ? '1-------........' : bassLine
      const low = pitch(degree)
      const root = low - 12 * Math.ceil((low - 45) / 12)
      for (const { at, length, mark } of readPattern(line)) {
        const midi = root + (mark === '8' ? 12 : mark === '5' ? pitch(degree + 4) - pitch(degree) : mark === '3' ? pitch(degree + 2) - pitch(degree) : 0)
        notes.push({ sound: bassSound, bus: 'bass', midi: bassSound === 'fingerBass' ? midi : midi - (midi > 40 ? 12 : 0) + (midiToHz(midi - 12) < 30 ? 12 : 0), at: start + at, length: Math.max(0.8, length - 0.1), gain: genre.bass.gain * (mark === '8' ? 0.8 : 1), strength: at % 8 === 0 ? 0.9 : 0.65, pan: 0 })
      }
    }

    if (arpSound && genre.arp && arpLine && !last && part !== 'verse') for (const [count, { at, length }] of readPattern(arpLine).entries()) {
      const chord = [...voicing.slice(0, 3), voicing[0] + 12]
      notes.push({ sound: arpSound, bus: 'music', midi: chord[arpOrder[count % arpOrder.length]] + 12, at: start + at, length: length + 1, gain: genre.arp.gain * (at % 8 === 0 ? 1 : 0.75), strength: 0.55, pan: count % 2 === 0 ? -0.35 : 0.35 })
    }

    // The tune: question, question, question, answer.
    if ((full || (part === 'break' && index % 2 === 0) || (part === 'intro' && OPENS_WITH_TUNE.has(genreId))) && !last) {
      const line = spoken % 8 >= 6 ? answer : question
      const half = spoken % 2
      for (const { at, length, step } of line.filter((note) => Math.floor(note.at / STEPS) === half)) {
        // On strong beats a note of the chord, in between any of the scale.
        const strong = at % 4 === 0
        const wanted = degree + ((step % 7) + 7) % 7
        const fitting = strong ? steps.concat(steps.map((each) => each + 7)).reduce((best, each) => (Math.abs(each - wanted) < Math.abs(best - wanted) ? each : best), steps[0]) : wanted
        let midi = pitch(fitting) + 12 * genre.lead.octave
        while (midi > key + 21 + 12 * genre.lead.octave) midi -= 12
        notes.push({ sound: leadSound, bus: 'lead', midi, at: start + (at % STEPS), length: Math.max(1, Math.min(length, STEPS * 2 - at) - 0.2), gain: genre.lead.gain * (part === 'break' ? 0.75 : 1), strength: strong ? 0.85 : 0.6, pan: 0.08 })
      }
      spoken += 1
    }

    if (busy || (part === 'intro' && index > 0 && !genre.epic)) {
      for (const [name, pattern, gain] of beat) {
        // The opening only hints at the beat.
        if (part === 'intro' && !['shaker', 'hat', 'rim', 'snap', 'congaHigh'].includes(name)) continue
        for (let at = 0; at < STEPS; at += 1) {
          const mark = pattern[at]
          if (mark === '.' || (lift && at >= 12)) continue
          hits.push({ drum: name, at: start + at, gain: gain * (mark === 'x' ? 1 : 0.5) * (part === 'intro' ? 0.7 : 1) * (0.93 + next() * 0.1), pan: name === 'hat' ? 0.22 : name === 'shaker' ? -0.28 : name === 'congaHigh' ? 0.35 : name === 'congaLow' ? -0.35 : 0 })
        }
      }
    }
    // A run on the drums where a new part begins.
    if (lift && beat.length > 0) for (let at = part === 'main' ? 12 : 8; at < STEPS; at += 1) if (next() < 0.8) hits.push({ drum: genre.epic ? 'tom' : at % 2 === 0 ? 'snare' : 'tom', at: start + at, gain: 0.12 + (0.32 * (at - 8)) / 8, pan: (at - 12) * 0.08 })
    const enters = index > 0 && parts[index - 1] !== part && (part === 'main' || part === 'verse' || last) && !(part === 'main' && parts[index - 1] === 'verse')
    if (enters && beat.length > 0 && genreId !== 'lofi') hits.push({ drum: 'crash', at: start, gain: 0.3, pan: 0.15 })
    if (last && beat.length > 0) hits.push({ drum: genre.epic ? 'bigDrum' : 'kick', at: start, gain: 0.7, pan: 0 })
  })

  const dropBar = Math.max(0, parts.findIndex((part) => part === 'verse' || part === 'main'))
  return {
    genre: genreId,
    seed,
    name: `${pick(FIRST)} ${pick(SECOND)}`,
    tempo,
    bars,
    parts,
    notes,
    hits,
    beats: Array.from({ length: bars * 4 }, (_, count) => (count * 60) / tempo),
    drop: dropBar * bar,
    seconds: bars * bar,
  }
}

// ---- Playing it ----

interface Bus {
  left: Float32Array
  right: Float32Array
}
const bus = (length: number): Bus => ({ left: new Float32Array(length), right: new Float32Array(length) })

function lay(onto: Bus, sound: Sound, at: number, gain: number, pan: number, echo?: Bus, wet = 0): void {
  const start = Math.round(at * MUSIC_RATE)
  const [l, r] = [sound[0], sound[1] ?? sound[0]]
  const [gl, gr] = [gain * Math.min(1, 1 - pan), gain * Math.min(1, 1 + pan)]
  const end = Math.min(l.length, onto.left.length - start)
  for (let i = 0; i < end; i += 1) {
    onto.left[start + i] += l[i] * gl
    onto.right[start + i] += r[i] * gr
    if (echo) {
      echo.left[start + i] += l[i] * gl * wet
      echo.right[start + i] += r[i] * gr * wet
    }
  }
}

/** A room: many short echoes that lose their edge (after Schroeder and Moorer). */
function room(input: Bus, size: number): Bus {
  const out = bus(input.left.length)
  const side = (source: Float32Array, target: Float32Array, wider: number) => {
    const combs = [1557, 1617, 1491, 1422, 1277, 1356].map((length) => ({ line: new Float32Array(length + wider), at: 0, low: 0 }))
    const passes = [225, 556, 441].map((length) => ({ line: new Float32Array(length + wider), at: 0 }))
    const [keep, damp] = [0.72 + 0.22 * size, 0.32]
    for (let i = 0; i < source.length; i += 1) {
      let sum = 0
      for (const comb of combs) {
        const value = comb.line[comb.at]
        comb.low = value * (1 - damp) + comb.low * damp
        comb.line[comb.at] = source[i] * 0.12 + comb.low * keep
        comb.at = (comb.at + 1) % comb.line.length
        sum += value
      }
      for (const pass of passes) {
        const value = pass.line[pass.at]
        pass.line[pass.at] = sum + value * 0.5
        pass.at = (pass.at + 1) % pass.line.length
        sum = value - sum
      }
      target[i] = sum
    }
  }
  side(input.left, out.left, 0)
  side(input.right, out.right, 23)
  return out
}

/** Echoes in time with the music that go from side to side. */
function echoes(input: Bus, seconds: number): Bus {
  const out = bus(input.left.length)
  const gap = Math.max(1, Math.round(seconds * MUSIC_RATE))
  for (let i = gap; i < out.left.length; i += 1) {
    out.left[i] = (input.left[i - gap] + input.right[i - gap]) * 0.5 + out.right[i - gap] * 0.42
    out.right[i] = out.left[i - gap] * 0.42
  }
  return out
}

/** Where the bands of the master meet, in hertz, and the share of the energy each has in well-made records, in decibels. */
const CROSSINGS = [90, 260, 900, 3200, 8000]
const RECORD = [-7.5, -4.5, -6.5, -8.5, -14, -20]

/** Brings bass, middle and treble closer to how records are balanced, as a mastering engineer would. */
function balance({ left, right }: Bus): void {
  const count = RECORD.length
  const split = (samples: Float32Array, each: (band: number, value: number, at: number) => void) => {
    const smooth = CROSSINGS.map((crossing) => 1 - Math.exp((-2 * Math.PI * crossing) / MUSIC_RATE))
    const [first, second] = [new Float64Array(CROSSINGS.length), new Float64Array(CROSSINGS.length)]
    for (let i = 0; i < samples.length; i += 1) {
      let rest = samples[i]
      for (let band = 0; band < CROSSINGS.length; band += 1) {
        first[band] += smooth[band] * (rest - first[band])
        second[band] += smooth[band] * (first[band] - second[band])
        // What is left over goes on, so together the bands are exactly the sound itself.
        rest -= second[band]
        each(band, second[band], i)
      }
      each(count - 1, rest, i)
    }
  }
  const power = new Float64Array(count)
  split(left, (band, value) => (power[band] += value * value))
  const total = power.reduce((sum, value) => sum + value, 0) || 1
  const gains = [...power].map((value, band) => 10 ** (Math.max(-6, Math.min(9, (RECORD[band] - 10 * Math.log10(value / total + 1e-9)) * 0.75)) / 20))
  for (const channel of [left, right]) {
    const out = new Float32Array(channel.length)
    split(channel, (band, value, at) => (out[at] += value * gains[band]))
    channel.set(out)
  }
}

/** Even loudness, without a single sample too loud. */
function finish({ left, right }: Bus): void {
  const slice = Math.round(MUSIC_RATE * 0.4)
  const powers: number[] = []
  for (let from = 0; from + slice <= left.length; from += slice) {
    let sum = 0
    for (let i = from; i < from + slice; i += 2) sum += left[i] ** 2 + right[i] ** 2
    powers.push(Math.sqrt(sum / slice))
  }
  const sorted = [...powers].sort((a, b) => b - a)
  const loudest = Math.max(1, Math.ceil(sorted.length * 0.4))
  const loud = sorted.slice(0, loudest).reduce((sum, level) => sum + level, 0) / loudest || 1
  // Quiet parts come up by half of what they lack: still quieter, but heard on a phone.
  const wanted = powers.map((level) => (0.18 / loud) * Math.min(2.4, Math.sqrt(loud / Math.max(level, loud * 0.05))))
  const smooth = wanted.map((_, index) => [-2, -1, 0, 1, 2].reduce((sum, by) => sum + wanted[Math.max(0, Math.min(wanted.length - 1, index + by))], 0) / 5)
  const bend = (value: number) => {
    const size = Math.abs(value)
    return size < 0.55 ? value : Math.sign(value) * (0.55 + 0.4 * Math.tanh((size - 0.55) / 0.4))
  }
  for (let i = 0; i < left.length; i += 1) {
    const place = Math.max(0, i / slice - 0.5)
    const at = Math.min(smooth.length - 1, Math.floor(place))
    const gain = smooth[at] + ((smooth[Math.min(smooth.length - 1, at + 1)] ?? smooth[at]) - smooth[at]) * Math.min(1, place - at)
    left[i] = bend(left[i] * gain)
    right[i] = bend(right[i] * gain)
  }
}

/** How much of each sound goes into the room. */
const WET: Partial<Record<NoteName, number>> = { sub: 0, boomBass: 0.02, logDrum: 0.08, fingerBass: 0.04, synthBass: 0.03, pad: 0.35, strings: 0.45, choir: 0.6, staccato: 0.4, brass: 0.45, bell: 0.55, flute: 0.5, piano: 0.3, kalimba: 0.45 }

export interface PlayedSong {
  channels: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>]
  score: Score
}

export function playSong(score: Score): PlayedSong {
  const genre = genreOf(score.genre)
  const step = 15 / score.tempo
  const time = (at: number) => (at + (Math.floor(at) % 2 === 1 ? genre.swing : 0)) * step
  // The last chord rings on.
  const length = Math.round((score.seconds + 1.5) * MUSIC_RATE)
  const buses = { bass: bus(length), music: bus(length), lead: bus(length) }
  const [beat, wet, repeats] = [bus(length), bus(length), bus(length)]

  const made = new Map<string, Sound>()
  for (const { sound, bus: name, midi, at, length: held, gain, strength, pan } of score.notes) {
    const key = `${sound}:${midi}:${Math.round(held * 10)}:${Math.round(strength * 10)}`
    let played = made.get(key)
    if (!played) made.set(key, (played = NOTES[sound](midi, held * step, strength)))
    lay(buses[name], played, time(at), gain, pan, wet, WET[sound] ?? 0.22)
    if (name === 'lead') lay(repeats, played, time(at), gain * 0.3, 0)
  }
  for (const { drum: name, at, gain, pan } of score.hits) lay(beat, [drum(name)], time(at), gain, pan, wet, name.includes('ick') ? 0.02 : genre.epic ? 0.4 : 0.12)

  const bar = score.seconds / score.bars
  score.parts.forEach((part, index) => {
    const following = score.parts[index + 1]
    if (score.beats.length > 0 && genre.duck > 0.05 && following && following !== part && (following === 'verse' || following === 'main') && part !== 'verse') {
      const long = Math.min(bar * 2, (index + 1) * bar)
      lay(beat, rise(long, score.seed + index), (index + 1) * bar - long, 0.2, 0, wet, 0.3)
    }
    if (genre.epic && (part === 'end' || (index > 0 && score.parts[index - 1] !== part))) lay(beat, [boom()], index * bar, 0.5, 0, wet, 0.4)
  })
  if (genre.dust) lay(beat, [crackle(score.seconds, score.seed)], 0, 0.8, 0)

  // Everything makes room for the bass drum.
  const push = new Float32Array(length).fill(1)
  if (genre.duck > 0) {
    const span = Math.round(0.2 * MUSIC_RATE)
    for (const { drum: name, at, gain } of score.hits) {
      if (!name.includes('ick') || gain < 0.25) continue
      const start = Math.round(time(at) * MUSIC_RATE)
      for (let i = 0; i < span && start + i < length; i += 1) push[start + i] = Math.min(push[start + i], 1 - genre.duck * (1 - i / span) ** 1.5)
    }
  }
  const [around, answers] = [room(wet, genre.room), echoes(repeats, step * 3)]
  const out: PlayedSong['channels'] = [new Float32Array(length), new Float32Array(length)]
  for (const [index, side] of (['left', 'right'] as const).entries()) {
    const target = out[index]
    for (let i = 0; i < length; i += 1) {
      const pushed = push[i]
      target[i] = beat[side][i] + (buses.bass[side][i] * (0.4 + 0.6 * pushed) + buses.music[side][i] * pushed + buses.lead[side][i] * (0.5 + 0.5 * pushed)) + around[side][i] * (0.35 + 0.65 * genre.room) * pushed + answers[side][i] * 0.7
    }
  }
  const master = { left: out[0], right: out[1] }
  balance(master)
  finish(master)
  const tail = Math.round(1.2 * MUSIC_RATE)
  for (const channel of out) for (let i = 0; i < tail; i += 1) channel[length - 1 - i] *= (i / tail) ** 1.3
  return { channels: out, score }
}
