import type { GenreId } from '../audio/music/genres'

/**
 * What each kind of film is made of: its parts in order, and the shots that
 * tell each part. A production starts as this plan, laid out on the timeline.
 */

export const SHOT_SIZES = {
  aerial: { name: 'Aerial', how: 'From above: a drone, a roof or a high window' },
  wide: { name: 'Wide', how: 'Show the whole place, camera still' },
  medium: { name: 'Medium', how: 'From the waist up' },
  close: { name: 'Close-up', how: 'Fill the picture with the face' },
  detail: { name: 'Detail', how: 'Hands, objects, textures, very near' },
  move: { name: 'Moving', how: 'Walk with it, slowly and level' },
  talk: { name: 'Interview', how: 'Eyes on the upper third, looking just past the camera, microphone near' },
} as const
export type ShotSize = keyof typeof SHOT_SIZES

/** `[size, what is seen, seconds]` */
export type ShotPlan = readonly [ShotSize, string, number]

export interface PartPlan {
  name: string
  /** What it has to do for the person watching. */
  aim: string
  shots: readonly ShotPlan[]
  /** Shows the part's name on screen. */
  card?: boolean
}

export interface ProductionKind {
  id: string
  name: string
  hint: string
  group: 'film' | 'business' | 'people' | 'online'
  shape: 'wide' | 'tall'
  fps: 24 | 25 | 30
  /** Black bars of the cinema, as width over height. */
  frame: number | null
  look: string
  grain: boolean
  music: readonly GenreId[]
  title: 'serif' | 'didone' | 'tall' | 'heavy' | 'clean' | 'script' | 'gold'
  /** The ready-made title that names people. */
  names: string
  cut: 'hard' | 'crossfade'
  parts: readonly PartPlan[]
}

export const PRODUCTION_GROUPS = [
  { id: 'film', name: 'Film' },
  { id: 'business', name: 'Business' },
  { id: 'people', name: 'People and events' },
  { id: 'online', name: 'Online and TV' },
] as const

const film = { group: 'film', shape: 'wide', fps: 24, grain: true, names: 'name-line', cut: 'hard' } as const
const work = { group: 'business', shape: 'wide', fps: 25, frame: null, grain: false, names: 'name-line', cut: 'hard' } as const
const people = { group: 'people', shape: 'wide', fps: 25, frame: null, grain: false, names: 'name-line', cut: 'crossfade' } as const
const online = { group: 'online', shape: 'wide', fps: 30, frame: null, grain: false, names: 'handle', cut: 'hard' } as const

export const PRODUCTION_KINDS: readonly ProductionKind[] = [
  {
    ...film, id: 'short-film', name: 'Short film', hint: 'A story in three acts', frame: 2.39, look: 'cinematic', music: ['cinematic', 'piano', 'ambient'], title: 'serif',
    parts: [
      { name: 'Opening', aim: 'Where are we, and whose story is it?', shots: [['aerial', 'The place, early or late in the day', 5], ['wide', 'The street or room, before anyone comes', 4], ['detail', 'One object that will matter later', 3], ['medium', 'We meet the main person', 4]] },
      { name: 'The problem', aim: 'Something changes and cannot be undone.', shots: [['close', 'Their face as they find out', 4], ['detail', 'What they found', 3], ['wide', 'They leave in a hurry', 4], ['move', 'Following them from behind', 5]] },
      { name: 'The struggle', aim: 'They try, and it gets worse.', shots: [['medium', 'Two people disagree', 5], ['close', 'The one who listens', 3], ['close', 'The one who speaks', 3], ['wide', 'Alone in a large space', 4], ['detail', 'Hands that cannot rest', 3]] },
      { name: 'The turn', aim: 'The choice the whole film was leading to.', shots: [['close', 'They decide', 5], ['move', 'They walk towards it', 5], ['medium', 'Face to face', 5]] },
      { name: 'After', aim: 'What is different now?', shots: [['wide', 'The first place again, changed', 5], ['detail', 'The object from the beginning', 4], ['close', 'The last look', 5]] },
    ],
  },
  {
    ...film, id: 'trailer', name: 'Movie trailer', hint: 'Quiet, louder, then the title', frame: 2.39, look: 'blockbuster', music: ['trailer'], title: 'gold',
    parts: [
      { name: 'Quiet', aim: 'A normal world, with something wrong in it.', shots: [['aerial', 'The world of the film', 3], ['medium', 'The main person, calm', 3], ['close', 'They notice something', 2.5]] },
      { name: 'The threat', aim: 'Now we know what is at stake.', shots: [['wide', 'Something large arrives', 2.5], ['detail', 'A warning: a light, a phone, a door', 2], ['close', 'Fear', 2], ['move', 'Running', 2]] },
      { name: 'The rush', aim: 'The best pictures, faster and faster.', shots: [['medium', 'A fight or a chase', 1.5], ['wide', 'The largest picture you have', 1.5], ['close', 'A scream or a shout', 1], ['detail', 'Something breaks', 1], ['move', 'A jump or a fall', 1.2], ['close', 'Eyes open', 1]] },
      { name: 'One last look', aim: 'After the title, one surprise.', shots: [['close', 'A last line, or a smile', 3]] },
    ],
  },
  {
    ...film, id: 'documentary', name: 'Documentary', hint: 'Real people and what they saw', frame: null, look: 'film', music: ['cinematic', 'ambient', 'piano'], title: 'didone',
    parts: [
      { name: 'The question', aim: 'Open with what we want to find out.', shots: [['aerial', 'The place it is about', 5], ['wide', 'Daily life there', 4], ['talk', 'The strongest sentence of any interview', 7]] },
      { name: 'How it was', aim: 'The story so far.', card: true, shots: [['detail', 'Old photos or papers', 5], ['talk', 'Someone who was there', 8], ['wide', 'The place they speak of', 4]] },
      { name: 'What happens now', aim: 'Show it, do not only tell it.', card: true, shots: [['move', 'With them at work', 6], ['detail', 'Hands at work', 4], ['talk', 'What is hard about it', 8], ['medium', 'The people around them', 4]] },
      { name: 'What comes next', aim: 'An honest end, not always a happy one.', card: true, shots: [['talk', 'What they hope for', 7], ['close', 'Listening, after the last word', 4], ['wide', 'The day ends', 6]] },
    ],
  },
  {
    ...film, id: 'music-film', name: 'Music video', hint: 'Performance and a story, cut together', frame: 2.0, look: 'teal', music: ['afrobeats', 'amapiano', 'hiphop', 'trap'], title: 'tall',
    parts: [
      { name: 'Intro', aim: 'A mood, before the voice begins.', shots: [['wide', 'The place, with smoke or light', 3], ['detail', 'Jewellery, shoes, an instrument', 2], ['move', 'The artist walks in', 3]] },
      { name: 'Verse', aim: 'Performance, with the story in between.', shots: [['medium', 'Singing to the camera', 3], ['close', 'Lips and eyes', 2], ['wide', 'The story: the first meeting', 3], ['medium', 'Singing, second place', 3]] },
      { name: 'Chorus', aim: 'The largest pictures and the dancers.', shots: [['wide', 'Everybody dances', 2.5], ['move', 'Around the artist', 2.5], ['close', 'A dancer', 1.5], ['aerial', 'The group from above', 2.5]] },
      { name: 'Last chorus', aim: 'Everything at once, then stillness.', shots: [['wide', 'The crowd', 2], ['close', 'The artist, last line', 3], ['wide', 'The empty place', 4]] },
    ],
  },
  {
    ...film, id: 'fashion', name: 'Fashion film', hint: 'Cloth, light and attitude', frame: null, look: 'matte', music: ['house', 'ambient', 'amapiano'], title: 'didone',
    parts: [
      { name: 'Texture', aim: 'Feel the cloth before seeing it all.', shots: [['detail', 'Cloth moving in light', 3], ['detail', 'A seam, a button, a ring', 2.5], ['close', 'Face half in shadow', 3]] },
      { name: 'The looks', aim: 'Each outfit gets its moment.', shots: [['wide', 'First look, whole figure', 3.5], ['move', 'Walking towards us', 3.5], ['medium', 'Second look, turning', 3], ['wide', 'Third look', 3.5]] },
      { name: 'Together', aim: 'One picture people remember.', shots: [['wide', 'Everyone in one frame', 4], ['close', 'A last glance', 3]] },
    ],
  },
  {
    ...work, id: 'brand-film', name: 'Brand film', hint: 'Why you do it, and for whom', look: 'studio', music: ['corporate', 'cinematic'], title: 'didone',
    parts: [
      { name: 'The need', aim: 'A moment your customers know well.', shots: [['medium', 'A person with the problem', 3.5], ['close', 'How it feels', 3], ['wide', 'Where it happens', 3]] },
      { name: 'What we do', aim: 'Your people and their work.', shots: [['wide', 'Your place in the morning', 3], ['detail', 'The work itself', 2.5], ['medium', 'Someone who cares about it', 3], ['talk', 'The founder, in one sentence', 6]] },
      { name: 'The difference', aim: 'The same person, now better off.', shots: [['medium', 'They use it', 3], ['close', 'Relief or joy', 3], ['wide', 'Your customers together', 3.5]] },
      { name: 'The promise', aim: 'One line, your logo, what to do next.', shots: [['detail', 'The product or the sign on the door', 4]] },
    ],
  },
  {
    ...work, id: 'commercial', name: 'TV commercial', hint: 'Half a minute that sells one thing', look: 'vivid', music: ['pop', 'corporate', 'afrobeats'], title: 'heavy',
    parts: [
      { name: 'Hook', aim: 'The first three seconds decide.', shots: [['close', 'A surprising face or sound', 1.5], ['detail', 'The product, where nobody expects it', 1.5]] },
      { name: 'Problem', aim: 'Everybody knows this one.', shots: [['medium', 'It goes wrong', 2.5], ['close', 'The look on their face', 1.5]] },
      { name: 'Answer', aim: 'The product fixes it, plainly shown.', shots: [['detail', 'The product, well lit, turning', 3], ['medium', 'It is used', 2.5], ['detail', 'What it does, very near', 2.5]] },
      { name: 'Proof', aim: 'Why believe it?', shots: [['close', 'A happy customer', 2.5], ['wide', 'Many customers', 2.5]] },
      { name: 'Offer', aim: 'Price, place and what to do now.', shots: [['detail', 'The product on a plain background', 4]] },
    ],
  },
  {
    ...work, id: 'property', name: 'Property tour', hint: 'From the street to the view', look: 'airy', music: ['corporate', 'acoustic', 'house'], title: 'clean', names: 'place',
    parts: [
      { name: 'Outside', aim: 'The address and the first impression.', shots: [['aerial', 'The house and its street', 4], ['move', 'Up to the front door', 4]] },
      { name: 'Living', aim: 'Space and light.', card: true, shots: [['move', 'Into the living room', 4.5], ['wide', 'From the corner, lights on', 3.5], ['detail', 'A finish worth seeing', 2.5], ['wide', 'The kitchen', 3.5]] },
      { name: 'Private rooms', aim: 'Calm and tidy.', card: true, shots: [['wide', 'Main bedroom', 3.5], ['wide', 'Bathroom', 3], ['wide', 'Second bedroom', 3]] },
      { name: 'Surroundings', aim: 'Garden, view, what is near.', shots: [['wide', 'Garden or balcony', 3.5], ['aerial', 'The neighbourhood at dusk', 5]] },
    ],
  },
  {
    ...work, id: 'explainer', name: 'Explainer', hint: 'One idea, clearly told', look: 'clean', music: ['corporate', 'lofi'], title: 'heavy',
    parts: [
      { name: 'The question', aim: 'What will they know at the end?', shots: [['medium', 'You, to the camera', 5], ['detail', 'The thing itself', 3]] },
      { name: 'How it works', aim: 'Three steps, one at a time.', card: true, shots: [['detail', 'Step one', 5], ['detail', 'Step two', 5], ['detail', 'Step three', 5]] },
      { name: 'An example', aim: 'Once from beginning to end.', card: true, shots: [['wide', 'The example begins', 4], ['medium', 'It works', 5]] },
      { name: 'Remember this', aim: 'Say it again in one sentence.', shots: [['medium', 'You, to the camera', 5]] },
    ],
  },
  {
    ...people, id: 'wedding', name: 'Wedding film', hint: 'From the morning to the last dance', frame: 2.0, look: 'rose', music: ['piano', 'cinematic', 'acoustic'], title: 'script',
    parts: [
      { name: 'The morning', aim: 'Nerves, laughter and details.', shots: [['detail', 'Rings, shoes, flowers', 4], ['medium', 'Getting ready', 4], ['close', 'A parent looks on', 4], ['detail', 'The last button', 3]] },
      { name: 'The ceremony', aim: 'The words that count, in full.', shots: [['wide', 'Everybody is waiting', 4], ['move', 'Walking in', 6], ['close', 'The first look', 4], ['close', 'The promise', 7], ['detail', 'The rings', 4], ['wide', 'Just married', 5]] },
      { name: 'The two of you', aim: 'Quiet, in good light.', shots: [['wide', 'Walking away together', 5], ['close', 'Foreheads together', 5]] },
      { name: 'The party', aim: 'Speeches, dancing, family.', shots: [['medium', 'A speech', 6], ['close', 'Laughing or crying', 3], ['wide', 'The first dance', 6], ['move', 'On the dance floor', 5], ['wide', 'Lights in the dark', 5]] },
    ],
  },
  {
    ...people, id: 'event', name: 'Event film', hint: 'The energy of the day', look: 'vivid', music: ['house', 'afrobeats', 'pop'], title: 'tall', cut: 'hard',
    parts: [
      { name: 'Before', aim: 'Doors, lights, waiting.', shots: [['wide', 'The hall is being prepared', 3], ['detail', 'Badges, cables, sound check', 2], ['wide', 'People arrive', 3]] },
      { name: 'On stage', aim: 'The best moments and words.', shots: [['wide', 'The stage and the crowd', 3], ['medium', 'The main speaker or act', 5], ['close', 'Someone in the crowd', 2.5]] },
      { name: 'Between', aim: 'People meeting people.', shots: [['medium', 'Talking and laughing', 3], ['detail', 'Food and drink', 2], ['talk', 'What a guest thought', 6]] },
      { name: 'The peak', aim: 'The loudest moment, and thank you.', shots: [['wide', 'Applause or dancing', 3], ['move', 'Through the crowd', 3], ['wide', 'The whole group', 4]] },
    ],
  },
  {
    ...people, id: 'service', name: 'Church and faith', hint: 'Worship, the message, the people', look: 'gold', music: ['gospel', 'piano'], title: 'didone',
    parts: [
      { name: 'Gathering', aim: 'People come together.', shots: [['wide', 'The building in the morning', 4], ['medium', 'Greeting at the door', 3.5]] },
      { name: 'Worship', aim: 'Voices and hands.', shots: [['wide', 'The choir', 5], ['close', 'A singer', 4], ['wide', 'The congregation', 4], ['detail', 'Hands', 3]] },
      { name: 'The message', aim: 'The one thought to take home.', card: true, shots: [['medium', 'The preacher', 8], ['close', 'Someone who listens', 4], ['medium', 'The main sentence', 7]] },
      { name: 'Going out', aim: 'When and where to join.', shots: [['medium', 'People talk outside', 4], ['wide', 'Everybody together', 5]] },
    ],
  },
  {
    ...people, id: 'graduation', name: 'Graduation film', hint: 'The years, the day, the future', look: 'warm-film', music: ['pop', 'gospel', 'afrobeats'], title: 'gold',
    parts: [
      { name: 'The road here', aim: 'Where it began.', shots: [['detail', 'Old photos and first days', 5], ['wide', 'The school', 4], ['medium', 'Studying', 3]] },
      { name: 'The day', aim: 'Gowns, names, the walk.', shots: [['detail', 'The cap', 3], ['wide', 'Everyone in rows', 4], ['medium', 'The name is called', 5], ['wide', 'Caps in the air', 4]] },
      { name: 'Thank you', aim: 'Family and teachers.', shots: [['close', 'A parent', 4], ['talk', 'What it means', 7], ['wide', 'Everyone together', 5]] },
    ],
  },
  {
    ...people, id: 'memorial', name: 'Memorial film', hint: 'A life, told gently', look: 'faded', music: ['piano', 'ambient'], title: 'serif',
    parts: [
      { name: 'Early years', aim: 'Childhood and home.', shots: [['detail', 'The earliest photo', 6], ['detail', 'With family', 6], ['wide', 'Where they grew up', 5]] },
      { name: 'A full life', aim: 'Work, love, children, friends.', shots: [['medium', 'At work', 5], ['medium', 'The two of them', 6], ['detail', 'A celebration', 5], ['medium', 'With the children', 6]] },
      { name: 'What stays', aim: 'What they gave to others.', shots: [['talk', 'A memory, told by someone close', 9], ['close', 'The photo everyone loves', 7]] },
    ],
  },
  {
    ...online, id: 'interview', name: 'Interview or podcast', hint: 'Two cameras and good sound', look: 'studio', music: ['lofi', 'ambient'], title: 'didone', names: 'name-line',
    parts: [
      { name: 'The best line', aim: 'Start with the sentence people will share.', shots: [['close', 'The guest, best answer', 7]] },
      { name: 'Welcome', aim: 'Who is it, and why listen?', shots: [['wide', 'Both people', 5], ['talk', 'The host', 6], ['talk', 'The guest', 6]] },
      { name: 'The conversation', aim: 'One subject after another.', card: true, shots: [['talk', 'Guest, first subject', 10], ['close', 'The host listens', 3], ['detail', 'What they speak of', 4], ['talk', 'Guest, second subject', 10], ['wide', 'Both laugh', 4]] },
      { name: 'Last question', aim: 'Something personal, then where to find them.', shots: [['close', 'The guest', 8], ['wide', 'Goodbye', 5]] },
    ],
  },
  {
    ...online, id: 'news', name: 'News report', hint: 'What happened, who says so', look: 'clean', music: ['corporate'], title: 'heavy', names: 'name-block',
    parts: [
      { name: 'Headline', aim: 'The news in one sentence.', shots: [['wide', 'Where it happened', 4], ['medium', 'The reporter on site', 7]] },
      { name: 'What happened', aim: 'In order, with pictures that prove it.', shots: [['medium', 'The people it is about', 4], ['detail', 'A document, a sign, a number', 4], ['wide', 'The place today', 4]] },
      { name: 'Voices', aim: 'More than one side.', shots: [['talk', 'A witness', 7], ['talk', 'The other side', 7], ['talk', 'Someone who knows the subject', 7]] },
      { name: 'What next', aim: 'What we still do not know.', shots: [['medium', 'The reporter closes', 7]] },
    ],
  },
  {
    ...online, id: 'travel', name: 'Travel film', hint: 'A journey with a reason', frame: 2.0, look: 'ocean', music: ['acoustic', 'afrobeats', 'cinematic'], title: 'serif', names: 'place',
    parts: [
      { name: 'Leaving', aim: 'Why go there at all?', shots: [['detail', 'Packing, a map, a ticket', 3], ['move', 'On the road', 4], ['aerial', 'First sight of the place', 5]] },
      { name: 'The place', aim: 'Its light, streets and water.', shots: [['wide', 'Early morning', 4], ['move', 'Through the market', 4], ['detail', 'Food', 2.5], ['wide', 'The famous view', 4]] },
      { name: 'The people', aim: 'Who did you meet?', shots: [['close', 'A portrait', 4], ['medium', 'They show you something', 5], ['detail', 'Hands at a craft', 3]] },
      { name: 'Going home', aim: 'What you take with you.', shots: [['wide', 'The last sunset', 5], ['close', 'You, looking out', 4]] },
    ],
  },
  {
    ...online, id: 'vertical-drama', name: 'Vertical series', hint: 'One episode for the phone', shape: 'tall', look: 'moody', music: ['cinematic', 'trailer', 'trap'], title: 'serif', names: 'name-line',
    parts: [
      { name: 'Hook', aim: 'Begin in the middle of the quarrel.', shots: [['close', 'The slap, the letter, the secret', 2.5], ['close', 'The other face', 2]] },
      { name: 'Before', aim: 'How it came to this.', card: true, shots: [['wide', 'A few hours earlier', 3], ['medium', 'They still trust each other', 4], ['detail', 'What should not be found', 2.5]] },
      { name: 'It comes out', aim: 'Back to the quarrel, and further.', shots: [['medium', 'It is found', 3], ['close', 'The question', 3], ['close', 'The lie', 3], ['wide', 'Someone else enters', 3]] },
      { name: 'Cliffhanger', aim: 'Stop one second too early.', shots: [['close', 'They see who it is', 3]] },
    ],
  },
  {
    ...online, id: 'sport', name: 'Sports film', hint: 'Work, sweat and the win', look: 'steel', music: ['trap', 'trailer', 'drill'], title: 'tall', names: 'name-block',
    parts: [
      { name: 'Before the game', aim: 'The work nobody sees.', shots: [['detail', 'Laces, tape, breath', 2], ['close', 'Focus', 2.5], ['move', 'Training alone', 3]] },
      { name: 'The game', aim: 'Fast, near and loud.', shots: [['wide', 'Walking out', 3], ['medium', 'The first duel', 2], ['detail', 'Feet, ball, ground', 1.5], ['close', 'Effort', 1.5], ['wide', 'The crowd', 2]] },
      { name: 'The moment', aim: 'Slow motion belongs here.', shots: [['medium', 'The winning move', 4], ['close', 'The celebration', 3.5], ['wide', 'The team together', 4]] },
    ],
  },
]
