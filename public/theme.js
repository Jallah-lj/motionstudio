// Applies the saved light/dark choice before the first paint, so the page never flashes the wrong colours.
// Loaded as its own file because the security policy forbids inline scripts. Keep in step with src/stores/theme-store.ts.
;(function () {
  var choice = null
  try {
    choice = localStorage.getItem('motionstudio:theme')
  } catch {
    // Storage is blocked: follow the system.
  }
  var light = choice === 'light' || (choice !== 'dark' && window.matchMedia('(prefers-color-scheme: light)').matches)
  document.documentElement.dataset.theme = light ? 'light' : 'dark'
  var bar = document.querySelector('meta[name="theme-color"]')
  if (bar) bar.content = light ? '#f7f3eb' : '#0b0a08'
})()
