import type { DrumName, NoteName } from './instruments'

/**
 * What each kind of music is made of. A song chooses from these with its own
 * number, so two songs of one kind share a feeling and not a tune.
 *
 * Patterns are sixteenth notes: a bar has 16. For drums `x` is loud and `o` soft.
 * For notes a letter or digit starts one, `-` holds it and `.` is silence;
 * in the bass 1 is the root, 3 the third, 5 the fifth and 8 the octave.
 */

export type Mode = 'major' | 'minor' | 'dorian' | 'mixolydian'
type Beat = readonly (readonly [drum: DrumName, pattern: string, gain: number])[]

export interface Genre {
  id: string
  name: string
  mood: string
  tempo: readonly [slowest: number, fastest: number]
  /** How late every second sixteenth comes, 0..0.33. */
  swing: number
  modes: readonly Mode[]
  /** Steps of the scale, one for each bar. */
  chords: readonly (readonly number[])[]
  sevenths: boolean
  beats: readonly Beat[]
  bass: { sounds: readonly NoteName[]; patterns: readonly string[]; gain: number }
  comp: { sounds: readonly NoteName[]; patterns: readonly string[]; gain: number }
  pad?: { sounds: readonly NoteName[]; gain: number }
  lead: { sounds: readonly NoteName[]; gain: number; rhythms: readonly string[]; octave: number }
  arp?: { sounds: readonly NoteName[]; gain: number; patterns: readonly string[] }
  /** How far everything makes room for the bass drum, 0..1. */
  duck: number
  /** Size of the room, 0..1. */
  room: number
  dust?: boolean
  /** Big drums and hits where parts begin. */
  epic?: boolean
}

const CALM = ['x-------x---x---x-----------....', 'x-----x-x-------x-------........', 'x---x---x-------....x---x-------']
const LIVELY = ['x--x--x-x---x---x--x--x-x-------', 'x-x-x--x--x-x---x-x-x--x........', '..x-x-x-x--x----..x-x-x-x-------', 'x--x--x---x-x-x-x--x--x-........']
const SPARSE = ['x-------........x---x-------....', '....x---x-------....x-------....', 'x-----------....x-----x-x-------']

export const GENRES = [
  {
    id: 'cinematic', name: 'Cinematic', mood: 'Wide strings that grow', tempo: [76, 92], swing: 0, modes: ['minor', 'dorian'],
    chords: [[0, 5, 2, 6], [0, 5, 3, 4], [0, 2, 5, 6], [0, 6, 5, 6]], sevenths: false,
    beats: [[['bigDrum', 'x.......o.......', 0.6], ['tom', '..........o.o.oo', 0.35]], [['bigDrum', 'x.....o.x.......', 0.6], ['shaker', 'o.o.o.o.o.o.o.o.', 0.12]]],
    bass: { sounds: ['sub'], patterns: ['1---------------', '1-------1-------'], gain: 0.42 },
    comp: { sounds: ['staccato', 'piano'], patterns: ['x.x.x.x.x.x.x.x.', 'x..x..x.x..x..x.', 'x.xxx.x.x.xxx.x.'], gain: 0.2 },
    pad: { sounds: ['strings', 'choir'], gain: 0.24 }, lead: { sounds: ['brass', 'strings', 'piano'], gain: 0.27, rhythms: CALM, octave: 0 },
    duck: 0.1, room: 0.75, epic: true,
  },
  {
    id: 'trailer', name: 'Epic trailer', mood: 'Heavy drums, brass, tension', tempo: [88, 104], swing: 0, modes: ['minor'],
    chords: [[0, 0, 5, 6], [0, 5, 0, 6], [0, 3, 5, 4]], sevenths: false,
    beats: [[['bigDrum', 'x..x..x.x..x..x.', 0.75], ['snare', '....o.......x...', 0.25], ['tom', '..o..o....o..ooo', 0.35]], [['bigDrum', 'x...x...x...x.xx', 0.75], ['tom', '..oo..oo..oo..oo', 0.3], ['clap', '....x.......x...', 0.22]]],
    bass: { sounds: ['boomBass', 'synthBass'], patterns: ['1---------------', '1--1--1-1--1--1-'], gain: 0.42 },
    comp: { sounds: ['staccato'], patterns: ['xxxxxxxxxxxxxxxx', 'x.xxx.xxx.xxx.xx', 'x..x..x.x..x..x.'], gain: 0.24 },
    pad: { sounds: ['choir', 'strings'], gain: 0.22 }, lead: { sounds: ['brass'], gain: 0.34, rhythms: CALM, octave: -1 },
    duck: 0.15, room: 0.8, epic: true,
  },
  {
    id: 'afrobeats', name: 'Afrobeats', mood: 'Warm, bouncing, made to dance', tempo: [100, 112], swing: 0.08, modes: ['minor', 'major', 'dorian'],
    chords: [[0, 5, 2, 6], [0, 3, 4, 3], [5, 3, 0, 4], [0, 3, 5, 4]], sevenths: true,
    beats: [
      [['kick', 'x.....x...x.....', 0.75], ['rim', '...x..x.....x...', 0.5], ['shaker', 'xoxoxoxoxoxoxoxo', 0.3], ['congaHigh', '..o....x..o...x.', 0.32], ['congaLow', '....x....o...x..', 0.32]],
      [['kick', 'x..x....x..x....', 0.72], ['snap', '...x..x...x.x...', 0.42], ['shaker', 'o.xoo.xoo.xoo.xo', 0.32], ['congaHigh', 'o..x..o...ox..o.', 0.28]],
      [['kick', 'x...x...x...x...', 0.66], ['rim', '...x..x..x..x...', 0.5], ['shaker', 'xoxoxoxoxoxoxoxo', 0.26], ['cowbell', '..x...x...x..x..', 0.13], ['congaLow', '......x......xo.', 0.34]],
    ],
    bass: { sounds: ['fingerBass', 'sub'], patterns: ['1--1..5-..1-5...', '1-....1-..5-8-..', '1..1..1-..3-5-..'], gain: 0.5 },
    comp: { sounds: ['muted', 'electricPiano', 'marimba'], patterns: ['..x..x..x..x..x.', 'x..x..x...x..x..', '..x-..x-..x-.x..'], gain: 0.27 },
    pad: { sounds: ['pad'], gain: 0.13 }, lead: { sounds: ['guitar', 'flute', 'marimba', 'synth'], gain: 0.28, rhythms: LIVELY, octave: 1 },
    duck: 0.28, room: 0.3,
  },
  {
    id: 'amapiano', name: 'Amapiano', mood: 'Deep log drum, jazzy keys', tempo: [110, 115], swing: 0.06, modes: ['minor', 'dorian'],
    chords: [[0, 3, 5, 4], [0, 5, 3, 6], [3, 4, 0, 0]], sevenths: true,
    beats: [
      [['softKick', 'x...x...x...x...', 0.6], ['shaker', 'oxoooxoooxoooxoo', 0.34], ['rim', '...x..x....x..x.', 0.36], ['openHat', '..o...o...o...o.', 0.14]],
      [['softKick', 'x...x...x...x...', 0.6], ['shaker', 'xoxxoxoxxoxxoxox', 0.3], ['snap', '....x.......x..x', 0.36], ['congaHigh', '.o..o..x.o....o.', 0.25]],
    ],
    bass: { sounds: ['logDrum'], patterns: ['..1..1.8..1.5.1.', '1..1..1...8.1.5.', '..11..8...1.1..5', '1.....1.8..5..1.'], gain: 0.62 },
    comp: { sounds: ['electricPiano', 'piano', 'organ'], patterns: ['x--...x--...x-..', '..x--...x---....', 'x-----..x--x--..'], gain: 0.24 },
    pad: { sounds: ['pad'], gain: 0.14 }, lead: { sounds: ['flute', 'electricPiano', 'bell'], gain: 0.22, rhythms: SPARSE, octave: 1 },
    duck: 0.3, room: 0.4,
  },
  {
    id: 'hiphop', name: 'Hip hop', mood: 'Head nodding and confident', tempo: [84, 96], swing: 0.16, modes: ['minor', 'dorian'],
    chords: [[0, 5, 3, 4], [0, 3, 0, 4], [0, 6, 5, 4]], sevenths: true,
    beats: [
      [['kick', 'x......x..x.....', 0.8], ['snare', '....x.......x...', 0.55], ['hat', 'x.x.x.x.x.x.x.xo', 0.3]],
      [['kick', 'x..x....x.x..x..', 0.78], ['dustySnare', '....x.......x..o', 0.55], ['hat', 'x.xox.x.x.xox.x.', 0.28], ['openHat', '..............o.', 0.2]],
    ],
    bass: { sounds: ['fingerBass', 'boomBass'], patterns: ['1------1..1-3-5-', '1--...1-..5-....', '1-----..8-..5-3-'], gain: 0.52 },
    comp: { sounds: ['electricPiano', 'piano', 'guitar'], patterns: ['x-------..x-----', 'x---..x---..x---', 'x..x..x..x..x-..'], gain: 0.25 },
    lead: { sounds: ['brass', 'flute', 'bell', 'strings'], gain: 0.22, rhythms: SPARSE, octave: 0 }, duck: 0.22, room: 0.25,
  },
  {
    id: 'trap', name: 'Trap', mood: 'Dark, slow and heavy', tempo: [132, 148], swing: 0, modes: ['minor'],
    chords: [[0, 0, 5, 5], [0, 5, 0, 4], [0, 0, 3, 5]], sevenths: false,
    beats: [
      [['deepKick', 'x.........x.....', 0.75], ['clap', '........x.......', 0.6], ['hat', 'x.x.x.x.x.xxx.x.', 0.26], ['openHat', '......o.........', 0.18]],
      [['deepKick', 'x..x......x..x..', 0.72], ['snare', '........x.......', 0.6], ['hat', 'x.xxx.x.xxx.x.xx', 0.24]],
    ],
    bass: { sounds: ['boomBass'], patterns: ['1---------1-----', '1--1------5--8--', '1-------....1---'], gain: 0.62 },
    comp: { sounds: ['bell', 'piano', 'muted'], patterns: ['x..x..x...x..x..', 'x---x---x---x---', 'x.....x...x.....'], gain: 0.26 },
    pad: { sounds: ['choir', 'pad'], gain: 0.15 }, lead: { sounds: ['synth', 'flute', 'bell'], gain: 0.2, rhythms: SPARSE, octave: 1 }, duck: 0.3, room: 0.45,
  },
  {
    id: 'drill', name: 'Drill', mood: 'Sliding bass and restless hats', tempo: [140, 146], swing: 0, modes: ['minor'],
    chords: [[0, 0, 5, 4], [0, 5, 3, 4]], sevenths: false,
    beats: [
      [['deepKick', 'x.....x.........', 0.72], ['snare', '......x.......x.', 0.5], ['hat', 'x..x..x.x..x..xx', 0.26], ['rim', '...........x....', 0.25]],
      [['deepKick', 'x.......x..x....', 0.72], ['clap', '......x........x', 0.52], ['hat', 'x..x..xxx..x..x.', 0.26]],
    ],
    bass: { sounds: ['boomBass'], patterns: ['1-----8---5-----', '1---....1--5--8-', '1--------3--5---'], gain: 0.62 },
    comp: { sounds: ['staccato', 'piano', 'bell'], patterns: ['x..x..x..x..x...', 'x.....x.....x...'], gain: 0.27 },
    pad: { sounds: ['strings', 'choir'], gain: 0.17 }, lead: { sounds: ['strings', 'flute'], gain: 0.22, rhythms: SPARSE, octave: 1 }, duck: 0.28, room: 0.5,
  },
  {
    id: 'lofi', name: 'Lo-fi', mood: 'Soft, dusty and unhurried', tempo: [72, 86], swing: 0.2, modes: ['major', 'dorian'],
    chords: [[1, 4, 0, 5], [3, 2, 1, 0], [0, 5, 1, 4], [3, 4, 2, 5]], sevenths: true,
    beats: [[['softKick', 'x......x..x.....', 0.7], ['dustySnare', '....x.......x...', 0.4], ['hat', 'x.o.x.o.x.o.x.o.', 0.18]], [['softKick', 'x.....x...x..x..', 0.68], ['rim', '....x.......x...', 0.42], ['shaker', 'o.x.o.x.o.x.o.x.', 0.16]]],
    bass: { sounds: ['fingerBass'], patterns: ['1-----..5---....', '1---..1-3---5---'], gain: 0.45 },
    comp: { sounds: ['electricPiano', 'guitar'], patterns: ['x-------x-------', 'x-----x-------..', 'x---x-----x-----'], gain: 0.3 },
    lead: { sounds: ['piano', 'kalimba', 'flute', 'guitar'], gain: 0.2, rhythms: SPARSE, octave: 1 }, duck: 0.25, room: 0.35, dust: true,
  },
  {
    id: 'house', name: 'House', mood: 'Bright club energy', tempo: [120, 126], swing: 0.04, modes: ['minor', 'major'],
    chords: [[0, 5, 2, 6], [5, 3, 0, 4], [0, 3, 5, 4]], sevenths: true,
    beats: [[['kick', 'x...x...x...x...', 0.85], ['clap', '....x.......x...', 0.45], ['openHat', '..x...x...x...x.', 0.26], ['shaker', 'oooooooooooooooo', 0.14]], [['kick', 'x...x...x...x...', 0.85], ['snare', '....x.......x...', 0.3], ['openHat', '..x...x...x...x.', 0.28], ['congaHigh', '...x..x....x..o.', 0.22]]],
    bass: { sounds: ['synthBass', 'sub'], patterns: ['..1-..1-..1-..1-', '1..1..1..1..8-5-', '..11..11..88..55'], gain: 0.45 },
    comp: { sounds: ['stab', 'piano', 'organ'], patterns: ['x..x..x...x..x..', '..x...x..x...x..', 'x..x..x..x..x.x.'], gain: 0.28 },
    pad: { sounds: ['pad', 'strings'], gain: 0.17 }, lead: { sounds: ['synth', 'bell'], gain: 0.22, rhythms: LIVELY, octave: 1 }, duck: 0.6, room: 0.4,
  },
  {
    id: 'pop', name: 'Feel good pop', mood: 'Sunny, clear and catchy', tempo: [108, 122], swing: 0, modes: ['major'],
    chords: [[0, 4, 5, 3], [5, 3, 0, 4], [0, 5, 3, 4], [3, 0, 4, 5]], sevenths: false,
    beats: [[['kick', 'x...x...x...x...', 0.75], ['clap', '....x.......x...', 0.5], ['hat', '..x...x...x...x.', 0.28], ['tambourine', 'o.o.o.o.o.o.o.o.', 0.14]], [['kick', 'x.....x.x.......', 0.78], ['snare', '....x.......x...', 0.48], ['hat', 'x.x.x.x.x.x.x.x.', 0.24]]],
    bass: { sounds: ['fingerBass', 'synthBass'], patterns: ['1.1.1.1.1.1.1.1.', '1--1--1-1--1--5-', '1-------1---5---'], gain: 0.42 },
    comp: { sounds: ['guitar', 'piano', 'muted'], patterns: ['x.x.x.xxx.x.x.xx', 'x---x---x---x---', 'x..x..x.x..x..x.'], gain: 0.27 },
    pad: { sounds: ['strings', 'pad'], gain: 0.14 }, lead: { sounds: ['bell', 'marimba', 'synth', 'piano'], gain: 0.24, rhythms: LIVELY, octave: 1 }, duck: 0.35, room: 0.35,
  },
  {
    id: 'acoustic', name: 'Acoustic', mood: 'Guitar, honest and close', tempo: [88, 108], swing: 0.05, modes: ['major', 'mixolydian'],
    chords: [[0, 4, 5, 3], [0, 3, 0, 4], [3, 0, 4, 5]], sevenths: false,
    beats: [[['softKick', 'x.......x.......', 0.55], ['snap', '....x.......x...', 0.36], ['shaker', 'o.x.o.x.o.x.o.x.', 0.2]], [['softKick', 'x.....x.x.......', 0.55], ['tambourine', '....x.......x...', 0.3], ['shaker', 'oxoxoxoxoxoxoxox', 0.14]]],
    bass: { sounds: ['fingerBass'], patterns: ['1-------5-------', '1-----1-5-----3-'], gain: 0.38 },
    comp: { sounds: ['guitar'], patterns: ['x-.xx-.xx-.xx-.x', 'x---x-x-x---x-x-', 'x--x--x-x--x--x-'], gain: 0.36 },
    lead: { sounds: ['piano', 'kalimba', 'flute', 'strings'], gain: 0.24, rhythms: CALM, octave: 1 },
    arp: { sounds: ['guitar'], gain: 0.16, patterns: ['x.x.x.x.x.x.x.x.'] }, duck: 0.08, room: 0.3,
  },
  {
    id: 'piano', name: 'Tender piano', mood: 'For love, weddings and memories', tempo: [66, 82], swing: 0, modes: ['major'],
    chords: [[0, 4, 5, 3], [0, 5, 3, 4], [3, 4, 2, 5], [0, 2, 3, 4]], sevenths: false,
    beats: [[['bigDrum', 'o...............', 0.22]], [['softKick', 'x.......o.......', 0.35], ['shaker', 'o...o...o...o...', 0.09]]],
    bass: { sounds: ['sub', 'fingerBass'], patterns: ['1---------------', '1-------5-------'], gain: 0.3 },
    comp: { sounds: ['piano'], patterns: ['x---------------', 'x-------x-------'], gain: 0.26 },
    pad: { sounds: ['strings'], gain: 0.2 }, lead: { sounds: ['piano', 'strings', 'flute'], gain: 0.33, rhythms: CALM, octave: 1 },
    arp: { sounds: ['piano'], gain: 0.24, patterns: ['x-x-x-x-x-x-x-x-', 'x---x---x---x---'] }, duck: 0, room: 0.65,
  },
  {
    id: 'ambient', name: 'Ambient', mood: 'Calm air for nature and slow travel', tempo: [70, 80], swing: 0, modes: ['major', 'dorian'],
    chords: [[0, 3, 0, 4], [0, 5, 3, 3], [3, 0, 4, 0]], sevenths: true, beats: [[], [['shaker', 'o.......o.......', 0.07]]],
    bass: { sounds: ['sub'], patterns: ['1---------------'], gain: 0.32 }, comp: { sounds: ['pad'], patterns: ['x---------------'], gain: 0.24 },
    pad: { sounds: ['strings', 'choir'], gain: 0.2 }, lead: { sounds: ['bell', 'kalimba', 'flute', 'electricPiano'], gain: 0.23, rhythms: SPARSE, octave: 1 },
    arp: { sounds: ['kalimba', 'electricPiano'], gain: 0.13, patterns: ['x...x...x...x...', 'x..x..x...x..x..'] }, duck: 0, room: 0.9,
  },
  {
    id: 'gospel', name: 'Gospel', mood: 'Organ, claps and joy', tempo: [92, 116], swing: 0.12, modes: ['major'],
    chords: [[0, 3, 0, 4], [0, 5, 3, 4], [3, 4, 2, 5]], sevenths: true,
    beats: [[['kick', 'x.....x.x.......', 0.7], ['clap', '....x.......x...', 0.6], ['tambourine', 'x.x.x.x.x.x.x.x.', 0.2]], [['kick', 'x..x....x..x....', 0.7], ['clap', '....x.......x.x.', 0.55], ['hat', 'x.x.x.x.x.x.x.x.', 0.2]]],
    bass: { sounds: ['fingerBass'], patterns: ['1---3---5---3---', '1--1..5-8--5..3-'], gain: 0.48 },
    comp: { sounds: ['organ', 'piano'], patterns: ['x-----x-x-----x-', 'x--x--x---x-x---'], gain: 0.27 },
    pad: { sounds: ['choir'], gain: 0.22 }, lead: { sounds: ['piano', 'brass', 'organ'], gain: 0.25, rhythms: LIVELY, octave: 1 }, duck: 0.12, room: 0.55,
  },
  {
    id: 'reggae', name: 'Reggae', mood: 'Laid back island groove', tempo: [72, 84], swing: 0.12, modes: ['major', 'minor'],
    chords: [[0, 3, 0, 4], [0, 4, 5, 3], [0, 1, 3, 0]], sevenths: false,
    beats: [[['kick', '........x.......', 0.75], ['rim', '........x.......', 0.5], ['hat', 'x.oxx.oxx.oxx.ox', 0.24]], [['kick', 'x.......x.......', 0.72], ['snare', '........x.......', 0.4], ['hat', 'o.x.o.x.o.x.o.xo', 0.24]]],
    bass: { sounds: ['fingerBass', 'sub'], patterns: ['1-..1-3-5-......', '..1-1-..5-3-1-..', '1---..5-..8-5-3-'], gain: 0.58 },
    comp: { sounds: ['organ', 'muted'], patterns: ['....x.......x...', '....x.x.....x.x.'], gain: 0.32 },
    lead: { sounds: ['brass', 'organ', 'guitar'], gain: 0.22, rhythms: SPARSE, octave: 0 }, duck: 0.12, room: 0.45,
  },
  {
    id: 'latin', name: 'Latin', mood: 'Dembow and summer nights', tempo: [90, 100], swing: 0, modes: ['minor'],
    chords: [[0, 5, 2, 6], [0, 3, 6, 2], [5, 6, 0, 0]], sevenths: false,
    beats: [[['kick', 'x...x...x...x...', 0.78], ['snare', '...x..x....x..x.', 0.44], ['hat', 'x.x.x.x.x.x.x.x.', 0.2], ['congaHigh', '..o.....o.x.....', 0.25]], [['kick', 'x...x...x...x...', 0.78], ['rim', '...x..x....x..x.', 0.5], ['shaker', 'xoxoxoxoxoxoxoxo', 0.2], ['cowbell', '........x.x.....', 0.1]]],
    bass: { sounds: ['sub', 'synthBass'], patterns: ['1--1--1-1--1--1-', '1--...5-1--...5-'], gain: 0.5 },
    comp: { sounds: ['guitar', 'piano', 'muted'], patterns: ['x..x..x.x..x..x.', 'x--x--x---x-x---'], gain: 0.27 },
    pad: { sounds: ['pad'], gain: 0.12 }, lead: { sounds: ['brass', 'flute', 'guitar', 'synth'], gain: 0.25, rhythms: LIVELY, octave: 1 }, duck: 0.3, room: 0.35,
  },
  {
    id: 'synthwave', name: 'Synthwave', mood: 'Neon, night drives, the eighties', tempo: [96, 114], swing: 0, modes: ['minor'],
    chords: [[0, 5, 2, 6], [0, 6, 5, 6], [5, 6, 0, 2]], sevenths: false,
    beats: [[['kick', 'x...x...x...x...', 0.75], ['snare', '....x.......x...', 0.6], ['hat', 'x.x.x.x.x.x.x.x.', 0.2]], [['kick', 'x.....x.x.......', 0.78], ['snare', '....x.......x...', 0.6], ['hat', 'xxx.xxx.xxx.xxx.', 0.16], ['tom', '.............ooo', 0.3]]],
    bass: { sounds: ['synthBass'], patterns: ['1.1.1.1.1.1.1.1.', '1.181.181.181.18', '1111111111111111'], gain: 0.42 },
    comp: { sounds: ['pad', 'stab'], patterns: ['x---------------', 'x-----x-----x---'], gain: 0.24 },
    pad: { sounds: ['strings'], gain: 0.12 }, lead: { sounds: ['synth', 'brass'], gain: 0.25, rhythms: CALM, octave: 1 },
    arp: { sounds: ['synth', 'bell'], gain: 0.1, patterns: ['xxxxxxxxxxxxxxxx', 'x.xxx.xxx.xxx.xx'] }, duck: 0.4, room: 0.55,
  },
  {
    id: 'corporate', name: 'Business', mood: 'Clean, hopeful, moving forward', tempo: [104, 118], swing: 0, modes: ['major'],
    chords: [[0, 4, 5, 3], [3, 0, 4, 5], [0, 2, 3, 4]], sevenths: false,
    beats: [[['softKick', 'x...x...x...x...', 0.55], ['snap', '....x.......x...', 0.38], ['shaker', 'o.x.o.x.o.x.o.x.', 0.14]], [['softKick', 'x.....x.x.......', 0.58], ['clap', '....x.......x...', 0.3], ['hat', '..x...x...x...x.', 0.18]]],
    bass: { sounds: ['fingerBass', 'sub'], patterns: ['1-------1-------', '1--1--1-1--1--1-'], gain: 0.4 },
    comp: { sounds: ['muted', 'piano', 'marimba'], patterns: ['x.x.x.x.x.x.x.x.', 'x..x..x.x..x..x.'], gain: 0.27 },
    pad: { sounds: ['strings', 'pad'], gain: 0.17 }, lead: { sounds: ['bell', 'piano', 'marimba'], gain: 0.22, rhythms: CALM, octave: 1 }, duck: 0.2, room: 0.4,
  },
] as const satisfies readonly Genre[]

export type GenreId = (typeof GENRES)[number]['id']
export const genreOf = (id: GenreId): Genre => GENRES.find((genre) => genre.id === id)!
