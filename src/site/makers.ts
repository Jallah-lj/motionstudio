export interface Maker {
  /** The address: /make/<slug>. */
  slug: string
  /** Short, for links to it. */
  name: string
  title: string
  description: string
  heading: string
  intro: string
  /** Template ids, the best one first. */
  templates: readonly string[]
  steps: readonly { title: string; text: string }[]
  questions: readonly { ask: string; answer: string }[]
}

/** One page for each thing people look for. Everything said here must be true of the app. */
export const MAKERS: readonly Maker[] = [
  {
    slug: 'video-without-watermark',
    name: 'Video editor without watermark',
    title: 'Free online video editor with no watermark · MotionStudio',
    description: 'Cut clips, add music, captions, transitions and effects in your browser. Save an MP4 with no watermark. Free, and no account needed.',
    heading: 'A free video editor that leaves no mark on your video',
    intro: 'Cut your clips, add a song, titles, captions and effects, then save an MP4. Nothing is stamped on it, and you can start without an account.',
    templates: ['kinetic-opener', 'film-trailer', 'photo-grid', 'camcorder', 'three-tips', 'year-in-review'],
    steps: [
      { title: 'Bring your clips', text: 'Open MotionStudio and import videos and photos from your phone or computer.' },
      { title: 'Cut and arrange', text: 'Split a clip where it gets boring, delete that part, and add a transition between the rest.' },
      { title: 'Save the video', text: 'Choose Export and pick MP4. The file is saved to your device.' },
    ],
    questions: [
      { ask: 'Is there really no watermark?', answer: 'Yes. No logo or text is added to the videos you export.' },
      { ask: 'Do I have to install anything?', answer: 'No. MotionStudio opens in your browser on a phone or a computer. There is also a Windows app if you prefer one.' },
      { ask: 'Where do my videos go?', answer: 'They are edited on your own device. A project is only uploaded when you choose to, for example to save it in your account or to share it.' },
    ],
  },
  {
    slug: 'tiktok-video',
    name: 'TikTok video editor',
    title: 'TikTok video editor in your browser, no watermark · MotionStudio',
    description: 'Make tall 9:16 videos with captions, music and pro transitions, then send them to your TikTok as a draft. Free and without a watermark.',
    heading: 'Edit your TikTok here, then send it straight to your drafts',
    intro: 'Start with a tall 9:16 video, add captions and moves that hold attention, and send it to your TikTok inbox. You write the caption and post it from the TikTok app.',
    templates: ['three-tips', 'top-five', 'story-poll', 'chat-story', 'solid-words', 'gym-challenge'],
    steps: [
      { title: 'Pick a tall template', text: 'They are all 1080 × 1920, the size TikTok uses. A blank portrait canvas works too.' },
      { title: 'Make it yours', text: 'Swap in your clips, change the words, and let MotionStudio write captions from your voice.' },
      { title: 'Send it to TikTok', text: 'Export, connect your account once, and choose Send as a draft. It arrives in your TikTok inbox.' },
    ],
    questions: [
      { ask: 'Will people see it as soon as I send it?', answer: 'No. A draft is only visible to you until you post it in the TikTok app.' },
      { ask: 'Can I use the same video on Reels and Shorts?', answer: 'Yes. Save the MP4 and upload it there. They use the same tall shape.' },
      { ask: 'Which music can I use?', answer: 'Use a song you have the rights to. For a trending sound, send the draft first and add the sound inside TikTok.' },
    ],
  },
  {
    slug: 'photo-video-with-music',
    name: 'Photo video with music',
    title: 'Photo video maker with music, free · MotionStudio',
    description: 'Turn your photos and a song into a video that is cut to the beat. Choose a style, change anything, and save it with no watermark.',
    heading: 'Turn your photos and a song into a video',
    intro: 'Choose your pictures and a song. MotionStudio finds the beat, cuts the photos to it and adds movement. Every part can still be changed afterwards.',
    templates: ['photo-grid', 'instant-photos', 'glass-gallery', 'film-strip', 'scrapbook', 'year-in-review'],
    steps: [
      { title: 'Choose Start with my photos', text: 'It is on the first screen. Select the pictures in the order you want them.' },
      { title: 'Add a song and a style', text: 'Bring your own song or search the free music in the app, then try a few edit styles.' },
      { title: 'Change what you like', text: 'Swap a photo, add a title or slow a moment down. Then export the video.' },
    ],
    questions: [
      { ask: 'Can I mix photos and videos?', answer: 'Yes. Add both, and they are cut together to the same song.' },
      { ask: 'Do I need to know how to edit?', answer: 'No. The first version is made for you, and you can export it as it is.' },
      { ask: 'Does the free music need a credit?', answer: 'Some songs do. Select the song in your video to see its licence and copy the credit.' },
    ],
  },
  {
    slug: 'birthday-video',
    name: 'Birthday video maker',
    title: 'Birthday video maker with photos, free · MotionStudio',
    description: 'Make a birthday video with your own photos, a name and a wish. Confetti, candles and gifts are ready to use. Free, with no watermark.',
    heading: 'Make a birthday video they will want to keep',
    intro: 'Pick a birthday template, add photos of the person, and write their name and your wish. It is ready to send on WhatsApp or to post.',
    templates: ['birthday', 'birthday-candles', 'gift', 'party-flyer', 'scrapbook', 'photo-grid'],
    steps: [
      { title: 'Open a birthday template', text: 'Start with confetti, a cake with living flames, or a present that opens.' },
      { title: 'Add photos and the name', text: 'Choose pictures from your phone, then tap the words to write your own.' },
      { title: 'Save it and send it', text: 'Export an MP4 and share it like any other video.' },
    ],
    questions: [
      { ask: 'How many photos do I need?', answer: 'Three fill the Birthday template. Photo grid has room for six.' },
      { ask: 'Can I add a birthday song or my voice?', answer: 'Yes. Import a song, or record a message with your microphone.' },
      { ask: 'Can I use it as an invitation?', answer: 'Yes. Party flyer has space for the date and the place.' },
    ],
  },
  {
    slug: 'wedding-invitation-video',
    name: 'Wedding invitation video',
    title: 'Wedding invitation video maker, free · MotionStudio',
    description: 'Make a wedding invitation video with your photos, names, date and place. Elegant templates to send on WhatsApp. Free, no watermark.',
    heading: 'A wedding invitation that moves',
    intro: 'Two photos, your names, the date and the place. Change the words and colours to match your day, then send the video to your guests.',
    templates: ['wedding', 'valentine', 'magazine-cover', 'postcard', 'glass-gallery', 'instant-photos'],
    steps: [
      { title: 'Open the Wedding template', text: 'It has space for two photos and the details of the day.' },
      { title: 'Write your details', text: 'Tap a line to change names, date, time and place. Pick a font and colour you like.' },
      { title: 'Send it to your guests', text: 'Export an MP4. It is tall, so it fills a phone screen on WhatsApp.' },
    ],
    questions: [
      { ask: 'Can I make a save the date first?', answer: 'Yes. Make a copy of your project, keep only the names and the date, and export both.' },
      { ask: 'Can I write in my own language?', answer: 'Yes. Type any words you like. If a letter is missing from a font, choose another font.' },
      { ask: 'Can we change it later?', answer: 'Yes. Your project stays saved. Open it, change the detail and export again.' },
    ],
  },
  {
    slug: 'memorial-video',
    name: 'Memorial video maker',
    title: 'Memorial and funeral tribute video maker, free · MotionStudio',
    description: 'Make a quiet tribute video with a portrait, a name, dates and photos of someone you love. Free, private on your device, no watermark.',
    heading: 'Remember someone with a quiet video',
    intro: 'A portrait between candles, with a name and dates. Add more photos and a song that meant something to them, and take all the time you need.',
    templates: ['in-loving-memory', 'instant-photos', 'glass-gallery', 'museum-frame', 'scrapbook', 'film-strip'],
    steps: [
      { title: 'Choose a portrait', text: 'Open In loving memory and add the picture you want people to remember.' },
      { title: 'Write the name and dates', text: 'Tap the words to change them. A short line is often enough.' },
      { title: 'Show it or share it', text: 'Save the video to play at the service or to send to family.' },
    ],
    questions: [
      { ask: 'Are the photos private?', answer: 'You edit them on your own device. They are only uploaded if you choose to save the project in your account or share it.' },
      { ask: 'Can I play it on a big screen?', answer: 'Yes. Make a wide copy of your project for a television or projector, then save the MP4.' },
      { ask: 'Can I add more photos?', answer: 'Yes. Import as many as you need and place them one after another.' },
    ],
  },
  {
    slug: 'logo-animation',
    name: 'Logo animation maker',
    title: 'Logo animation maker and video intro, free · MotionStudio',
    description: 'Animate your logo in gold, chrome or fire for a video intro. Add your own logo, change the name and save it with no watermark.',
    heading: 'Bring your logo to life',
    intro: 'Add your logo and watch it turn in gold, chrome or a ring of fire. Use it to open your videos, or to end them.',
    templates: ['gold-logo', 'chrome-logo', 'clean-logo', 'ember-logo', 'slat-intro', 'end-screen'],
    steps: [
      { title: 'Pick a reveal', text: 'Clean suits a company. Gold, chrome and embers are louder.' },
      { title: 'Add your logo', text: 'A PNG with a clear background works best. You can also remove the background in the app.' },
      { title: 'Save the intro', text: 'Export an MP4 and put it at the start of your next video.' },
    ],
    questions: [
      { ask: 'What if I have no logo yet?', answer: 'Write your name instead. Text can be made into solid gold, chrome or glossy letters.' },
      { ask: 'Can I add a sound to it?', answer: 'Yes. Import one, and line it up with the moment the logo lands.' },
      { ask: 'Can I change the size?', answer: 'Yes. Make other sizes turns a wide intro into a square or tall one.' },
    ],
  },
  {
    slug: 'product-video',
    name: 'Product video maker',
    title: 'Product video maker for small shops, free · MotionStudio',
    description: 'Show a product, its price and how to order in a short video for WhatsApp, Instagram or TikTok. Free templates with no watermark.',
    heading: 'Sell it with a short video',
    intro: 'A photo of your product, the price and your WhatsApp number are enough. Choose a template and have an advert ready for your status or your page.',
    templates: ['shop-promo', 'product-podium', 'product-spotlight', 'hot-sale', 'colour-drop', 'before-after'],
    steps: [
      { title: 'Take a clear photo', text: 'Daylight and a plain wall are enough. The app can remove the background.' },
      { title: 'Add the price and contact', text: 'Open Shop promo, change the prices and write your own number.' },
      { title: 'Post it everywhere', text: 'Export a tall video for your status, then make a square copy for your page.' },
    ],
    questions: [
      { ask: 'Can I show more than one product?', answer: 'Yes. Shop promo has room for two, and Fashion lookbook shows three.' },
      { ask: 'Can I save my colours and logo?', answer: 'Yes. Keep them in My brand and use them in every video.' },
      { ask: 'Can customers order from the video?', answer: 'Put your number or address in it, and write it in the caption too so people can tap or copy it.' },
    ],
  },
]
