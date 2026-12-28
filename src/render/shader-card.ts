/** The graphics card, shared by everything that restyles a picture: transitions and effects. */

export interface Area {
  x: number
  y: number
  width: number
  height: number
}

export interface Card {
  canvas: HTMLCanvasElement
  gl: WebGLRenderingContext
  programs: Map<string, WebGLProgram | null>
}

/** The library's small previews play while the canvas does. One card for both would change its size several times a frame. */
const SMALL = 256
const cards = new Map<'small' | 'large', Card | null>()

function open(size: 'small' | 'large'): Card | null {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false, depth: false })
  if (!gl) return null
  // The second one is for effects that also need a soft copy of the picture.
  for (const unit of [gl.TEXTURE1, gl.TEXTURE0]) {
    gl.activeTexture(unit)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    for (const [name, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, name, value)
  }
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 1, 1, -1, 0, 1, -1, 1, 0, 1, 1, 1, 0, 1]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0)
  canvas.addEventListener('webglcontextlost', () => cards.delete(size), { once: true })
  return { canvas, gl, programs: new Map() }
}

/** An empty card of the given size; null where there is none. */
export function cardFor(to: Area): Card | null {
  const size = to.width <= SMALL && to.height <= SMALL ? 'small' : 'large'
  let card = cards.get(size)
  if (card === undefined) cards.set(size, (card = open(size)))
  if (!card) return null
  const { canvas, gl } = card
  if (canvas.width !== to.width || canvas.height !== to.height) Object.assign(canvas, { width: to.width, height: to.height })
  gl.viewport(0, 0, to.width, to.height)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT)
  return card
}

export function programFor({ gl, programs }: Card, name: string, vertex: string, fragment: () => string): WebGLProgram | null {
  const known = programs.get(name)
  if (known !== undefined) return known
  const program = gl.createProgram()
  if (!program) return null
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment()]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (import.meta.env.DEV && !gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(`${name}: ${gl.getShaderInfoLog(shader)}`)
    gl.attachShader(program, shader)
  }
  gl.bindAttribLocation(program, 0, 'corner')
  gl.linkProgram(program)
  const ready = gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null
  programs.set(name, ready)
  return ready
}
