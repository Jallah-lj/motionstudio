export const topics = ['Getting started', 'The editor', 'Editing', 'Animation & 3D', 'Templates', 'Projects', 'Motion AI', 'Saving & sharing', 'Troubleshooting'] as const
export interface Guide {
  topic: typeof topics[number]
  title: string
  keywords: string
  steps: string[]
}

export const guides: Guide[] = [
  {
    topic: 'Getting started', title: 'How do I make my first video?', keywords: 'new blank beginner template start',
    steps: [
      'On Home, choose a template you like or start with a blank project. Pick portrait for a phone or landscape for a wide screen.',
      'Choose Import on desktop or Photos on your phone. Pick a photo or video from your device. A blank project takes the shape of your first video, so nothing is cut off.',
      'Press Play to watch it. When you’re happy with the result, choose Export to save a video.',
    ],
  },
  {
    topic: 'Templates', title: 'How do I replace the pictures in a template?', keywords: 'import media photos change placeholder',
    steps: [
      'Open the template from Home. Choose Import on desktop or Photos on your phone.',
      'Select the pictures in the order you want them to appear. MotionStudio fills the available photo spaces first.',
      'Play the template and check each picture before exporting.',
    ],
  },
  {
    topic: 'The editor', title: 'What are the parts of the editor?', keywords: 'overview screen panels canvas timeline library properties layers understand',
    steps: [
      'The picture in the middle is your canvas. Click anything on it to select it, drag it to move it.',
      'The Library on the left holds media, audio, text, elements, effects and transitions. On a phone, open it from the bar under the picture; Text and Elements have buttons of their own there.',
      'The timeline at the bottom shows when each thing is on screen. Drag the ends of a bar to make it start earlier or end later.',
      'The panel on the right changes whatever you selected. On a phone, choose Adjust.',
    ],
  },
  {
    topic: 'The editor', title: 'Which keyboard shortcuts save the most time?', keywords: 'keys hotkeys undo redo play split copy',
    steps: [
      'Space plays and pauses. S splits at the playhead. Ctrl+Z undoes and Ctrl+Shift+Z brings it back.',
      'V, R, O and T choose the Select, Rectangle, Circle and Text tools. L opens the Library.',
      'Hold Ctrl and scroll to zoom the timeline. Hold Alt while dragging to stop things from snapping.',
    ],
  },
  {
    topic: 'Animation & 3D', title: 'How do I make something move?', keywords: 'keyframe animate motion diamond preset entrance',
    steps: [
      'The quick way: select it, open Motion, and choose one of the ready animations. Each shows a moving preview.',
      'The exact way: move the playhead to where it should start and press the diamond beside X, Y, Scale or Opacity.',
      'Move the playhead later and change the value. MotionStudio adds a second keyframe and moves between the two.',
      'Click a keyframe on the timeline to change its easing, which is how it speeds up and slows down.',
    ],
  },
  {
    topic: 'Animation & 3D', title: 'How do I turn text or a photo into a 3D object?', keywords: 'solid depth gold chrome metal material extrude thickness light reflection',
    steps: [
      'Select a text, shape, logo or photo. Open Look and find 3D object, then choose Make it solid.',
      'Pick a material. Gold and Chrome replace the colours; Glossy, Matte and Metal keep them.',
      'Thickness and Soft edges shape it, Turn and Lean rotate it, and Light moves the lamps around it. Floor adds a reflection.',
      'To make it spin, add keyframes to 3D tilt under Basic. 3D objects are included in MP4 and GIF exports, but are flat in Lottie files.',
    ],
  },
  {
    topic: 'Animation & 3D', title: 'Why does my 3D object look flat?', keywords: 'solid tilt nothing changed thin webgl',
    steps: [
      'Seen straight from the front, thickness cannot show. Set Turn to about 30 degrees.',
      'Thin letters have little room for an edge. Try a heavier font such as Archivo Black or Anton, or more Thickness.',
      'If nothing changes at all, your browser may have graphics acceleration turned off. Turn it on in the browser’s settings and reload.',
    ],
  },
  {
    topic: 'Templates', title: 'How do I find the right template?', keywords: 'search browse category filter preview tall square wide',
    steps: [
      'On Home, go to Templates. Pick a kind, or search for what you need, such as “sale” or “logo”.',
      'Choose Tall for Reels, Status and TikTok, Square for a feed post, or Wide for YouTube.',
      'Point at a template and choose the button in its corner to watch it large and see its length and how many photos it takes.',
    ],
  },
  {
    topic: 'Templates', title: 'Can I change everything in a template?', keywords: 'edit customise colours words timing layers',
    steps: [
      'Yes. A template is an ordinary project: every word, shape, colour and movement is a layer you can change or delete.',
      'Double-click a text to change the words. Select a shape to change its colour under Basic.',
      'Your version is a copy, so the template stays as it was.',
    ],
  },
  {
    topic: 'Projects', title: 'How do I find, rename or delete a project?', keywords: 'organise organize all projects list recent menu remove',
    steps: [
      'Open Projects at the top of the editor. Your latest projects are listed; All projects shows every one, with search and sorting by name.',
      'To rename the open project, click its name at the top and type a new one.',
      'The bin beside a project deletes it for good, after asking you. Save a project file first if you might want it back.',
    ],
  },
  {
    topic: 'Projects', title: 'How do I make the same video in another size?', keywords: 'resize reel square portrait landscape format copy',
    steps: [
      'Open the project, then choose Projects and Make other sizes.',
      'Pick Reel, Portrait, Square or Wide. Each becomes a new project; the original is not touched.',
      'Play the copy and check that the words still sit where you want them.',
    ],
  },
  {
    topic: 'Projects', title: 'How do I delete my account?', keywords: 'remove account privacy data erase leave',
    steps: [
      'Save project files of anything you want to keep. Projects that are only in your account will be gone.',
      'Open Projects, or the circle with your initial, and choose Delete account.',
      'Read what will be deleted, tick the box, and confirm that it is you. This cannot be undone.',
    ],
  },
  {
    topic: 'Editing', title: 'How do I split a video into clips?', keywords: 'cut scissors parts trim divide',
    steps: [
      'Select the video on the timeline, the strip below the picture.',
      'Move the vertical line to the point where the next clip should start. Choose the scissors or press S on a keyboard.',
      'For equal pieces, select your video and ask Motion AI to “Split this into three equal clips”. Check the preview before applying.',
    ],
  },
  {
    topic: 'Editing', title: 'How do I add a title or change the words?', keywords: 'text font type captions',
    steps: [
      'On a phone, tap Text and then Type text, or pick a ready-made style. On desktop, choose the Text tool and click the picture where you want your title. Enter your words.',
      'To change existing words, select the title. Open Adjust on a phone or use the properties panel on desktop.',
      'Play the video to check that the title stays visible long enough to read.',
    ],
  },
  {
    topic: 'Editing', title: 'How do I make the music quieter?', keywords: 'voice audio volume sound mute',
    steps: [
      'Select the music clip on the timeline. Open Adjust on your phone or use the properties panel on desktop.',
      'Lower the volume. Try 25% as a starting point if someone is speaking.',
      'Play a section with both music and speech. Keep lowering the music until you can hear every word.',
    ],
  },
  {
    topic: 'Motion AI', title: 'What can I ask Motion AI to do?', keywords: 'assistant ai help prompt suggest beginner agent',
    steps: [
      'Select a title, video, photo or sound, then open Motion AI at the top of the editor.',
      'Describe what you want in everyday words. Try “Make this title easier to read” or “Give this video warmer colours”.',
      'If you’re unsure, ask “What would you suggest?” Choose Show me to see an available suggestion.',
    ],
  },
  {
    topic: 'Motion AI', title: 'Can I try an AI edit without saving it?', keywords: 'before after undo cancel preview discard',
    steps: [
      'In the preview, choose Before and After to compare the original with the suggested edit. Press Play to check sound or movement.',
      'Uncheck anything you don’t want. Choose Discard to keep the original, or apply the changes you like.',
      'If you change your mind after applying, choose Undo edit.',
    ],
  },
  {
    topic: 'Saving & sharing', title: 'Where is my project saved?', keywords: 'autosave reopen missing recovery projects local browser',
    steps: [
      'Open Projects to find your recent work. If you started without signing in, use the same browser and device.',
      'Wait for saving to finish before leaving the editor. Avoid clearing browser storage while your only copy is on this device.',
      'For a backup you can edit later, open Projects and save a project file. Use Export when you want a finished video.',
    ],
  },
  {
    topic: 'Saving & sharing', title: 'How do I export a video to my phone or computer?', keywords: 'download mp4 gif share tiktok save',
    steps: [
      'Choose Export at the top of the editor. Pick MP4 for a video you can play and share.',
      'Start the export and keep MotionStudio open while it finishes.',
      'Save the finished file. If you can’t find it, look in your browser’s downloads or your device’s Files app.',
    ],
  },
  {
    topic: 'Getting started', title: 'How do I switch between light and dark mode?', keywords: 'appearance theme system settings',
    steps: [
      'MotionStudio follows your device from the start, so there is usually nothing to do.',
      'On desktop, click the sun or moon at the top to switch at once. Your browser remembers it. Switching back to what your device uses follows the device again.',
      'On a phone, or to choose System, Light or Dark yourself, open Projects and then Settings.',
    ],
  },
  {
    topic: 'Getting started', title: 'Where can I sign in or sign out?', keywords: 'account profile avatar login logout sync',
    steps: [
      'Choose the person icon at the top right of Home or the editor to sign in.',
      'When you’re signed in, your initial replaces the person icon. Choose it to see your account and check when your projects last synced.',
      'Wait for syncing to finish before you choose Sign out, especially if you’re switching devices.',
    ],
  },
  {
    topic: 'Troubleshooting', title: 'What if an export stops or gets stuck?', keywords: 'error crash freeze slow failed download mp4',
    steps: [
      'Keep the editor open and check that your project has finished saving.',
      'Check the free space on your device, close other heavy apps and try exporting again at a smaller size if available.',
      'If it stops again, choose Report a problem above. Include the export format and the last progress number you saw.',
    ],
  },
  {
    topic: 'Troubleshooting', title: 'What should I do if my project won’t save?', keywords: 'storage full autosave failed retry offline error',
    steps: [
      'Keep this tab open. Save a separate project file from Projects if you can.',
      'Free up space on the device without clearing this browser’s site data. Check your connection if you’re signed in.',
      'Choose Try again on the save warning. If it still fails, report the message you see.',
    ],
  },
]
