import type { LayerFire } from '../engine/types'

/**
 * Flames that rise from a layer, and layers turned in depth, both worked out on
 * the graphics card. Fire only depends on the picture and the time, so playback,
 * previews and exports show exactly the same flames.
 */

const FIRE_VERTEX = 'attribute vec4 corner; varying vec2 at; void main() { at = vec2(corner.x, -corner.y) * 0.5 + 0.5; gl_Position = vec4(corner.xy, 0.0, 1.0); }'

/** Lengths are in flame heights. Each point looks down for something that burns; noise that moves up tears the flames apart. */
const FIRE = `precision highp float;
varying vec2 at; uniform sampler2D picture; uniform vec2 size; uniform float time; uniform float heat; uniform vec3 colour; uniform float only;
float chance(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float smoothNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(chance(i), chance(i + vec2(1.0, 0.0)), f.x), mix(chance(i + vec2(0.0, 1.0)), chance(i + vec2(1.0, 1.0)), f.x), f.y);
}
float cloud(vec2 p) {
  float sum = 0.0; float part = 0.5;
  for (int i = 0; i < 4; i++) { sum += smoothNoise(p) * part; p = mat2(1.6, 1.2, -1.2, 1.6) * p; part *= 0.5; }
  return sum / 0.9375;
}
float burning(vec2 q) { return q.y < 0.0 || q.y > 1.0 ? 0.0 : texture2D(picture, q).a; }
void main() {
  vec2 p = at * size;
  float sway = (smoothNoise(vec2(p.x * 2.1 + 7.0, p.y * 1.7 + time * 2.1)) - 0.5) * 0.5 + (smoothNoise(vec2(p.x * 6.0, p.y * 4.0 + time * 4.2)) - 0.5) * 0.3;
  float fuel = 0.0;
  for (int i = 0; i < 40; i++) {
    float d = float(i) / 39.0;
    // Narrower with height, so that flames end in tips.
    vec2 q = vec2(sway * d * d + sway * d * 0.4, d);
    float side = 0.09 * d;
    float body = 0.5 * (burning(at + (q + vec2(side, 0.0)) / size) + burning(at + (q - vec2(side, 0.0)) / size));
    fuel = max(fuel, body * (1.0 - d));
  }
  float torn = cloud(vec2(p.x * 3.6 + sway * 1.4, p.y * 1.5 + time * 1.7));
  float fine = cloud(vec2(p.x * 9.0 - sway * 2.0, p.y * 3.6 + time * 3.3));
  float eaten = smoothstep(0.22, 0.78, torn * 0.68 + fine * 0.32);
  float v = fuel * (0.95 + heat * 0.55) - eaten * (1.12 - 0.42 * fuel);
  float here = burning(at);
  // How deep inside what burns this is: flames lick over its edges, and the rest can still be read.
  float deep = 0.0;
  for (int i = 1; i < 7; i++) deep += burning(at - vec2(0.0, float(i) * 0.055) / size) / 6.0;
  float clear = (1.0 - only) * here * (0.45 + 0.43 * smoothstep(0.0, 0.9, deep));
  v = clamp(v, 0.0, 1.25);
  vec3 tip = colour * colour * 0.8;
  vec3 hot = mix(colour, vec3(1.0, 0.84, 0.36), 0.66);
  if (colour.b > colour.r) hot = mix(colour, vec3(0.62, 0.9, 1.0), 0.66);
  vec3 c = mix(tip, colour, smoothstep(0.05, 0.34, v));
  c = mix(c, hot, smoothstep(0.34, 0.8, v));
  c = mix(c, mix(hot, vec3(1.0), 0.75), smoothstep(0.86, 1.2, v));
  float a = smoothstep(0.0, 0.22, v);
  float halo = fuel * fuel * 0.22 * (0.8 + 0.4 * smoothNoise(vec2(time * 6.0, 3.0)));
  vec4 fire = vec4(c * a, a);
  fire += (1.0 - fire.a) * vec4(colour, 1.0) * halo;
  fire *= 1.0 - clear;
  // Sparks carried up by the heat, farther than the flames.
  float below = 0.0;
  for (int i = 1; i < 9; i++) below = max(below, burning(at + vec2(sway * 0.4, float(i) * 0.2) / size) * (1.0 - float(i) / 9.0));
  if (below > 0.0) {
    for (int layer = 0; layer < 2; layer++) {
      float near = float(layer);
      vec2 g = vec2(p.x * (7.0 + near * 5.0) + sin(p.y * 3.0 + time * 1.3) * 0.5, p.y * (4.0 + near * 3.0) + time * (4.2 + near * 1.7));
      vec2 cell = floor(g); float luck = chance(cell + near * 31.0);
      if (luck > 0.8) {
        vec2 off = fract(g) - vec2(0.25 + 0.5 * chance(cell + 5.0), 0.25 + 0.5 * chance(cell + 9.0));
        off /= vec2(7.0 + near * 5.0, 4.0 + near * 3.0);
        float r = 0.007 + 0.009 * chance(cell + 2.0);
        float spark = smoothstep(r, r * 0.2, length(off * vec2(1.0, 0.7))) * smoothstep(0.0, 0.4, below) * heat;
        fire = mix(fire, vec4(mix(hot, vec3(1.0), 0.35), 1.0), spark);
      }
    }
  }
  // Dithering, so that soft light shows no steps.
  fire = clamp(fire + (chance(at * size * 977.0 + fract(time)) - 0.5) / 255.0 * step(0.002, fire.a), 0.0, 1.0);
  gl_FragColor = vec4(min(fire.rgb, vec3(fire.a)), fire.a);
}`

/** Corners come with their distance, so the card itself keeps the perspective of what lies between them. */
const TILT_VERTEX = 'attribute vec4 corner; attribute vec2 place; varying vec2 at; void main() { at = place; gl_Position = corner; }'
/** A turned card catches the light differently from one that faces the viewer, and a faint sheen passes over it. */
const TILT = `precision highp float; varying vec2 at; uniform sampler2D picture; uniform float shade; uniform vec2 sheen;
void main() {
  vec4 c = texture2D(picture, at);
  float away = (at.x + at.y * 0.35 - sheen.x) * 4.0;
  c.rgb = min(c.rgb * shade + c.a * sheen.y * exp(-away * away), vec3(c.a));
  gl_FragColor = c;
}`

interface Card {
  canvas: HTMLCanvasElement
  gl: WebGLRenderingContext
  modern: boolean
  fire: WebGLProgram
  tilt: WebGLProgram
  picture: WebGLTexture
  square: WebGLBuffer
  corners: WebGLBuffer
}

let card: Card | null | undefined

function link(gl: WebGLRenderingContext, vertex: string, fragment: string): WebGLProgram | null {
  const program = gl.createProgram()
  if (!program) return null
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.bindAttribLocation(program, 0, 'corner')
  gl.bindAttribLocation(program, 1, 'place')
  gl.linkProgram(program)
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null
}

function openCard(): Card | null {
  const canvas = document.createElement('canvas')
  const options = { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false, depth: false }
  const newer = canvas.getContext('webgl2', options) as WebGLRenderingContext | null
  const gl = newer ?? (canvas.getContext('webgl', options) as WebGLRenderingContext | null)
  if (!gl) return null
  const [fire, tilt] = [link(gl, FIRE_VERTEX, FIRE), link(gl, TILT_VERTEX, TILT)]
  if (!fire || !tilt) return null
  const picture = gl.createTexture() as WebGLTexture
  gl.bindTexture(gl.TEXTURE_2D, picture)
  for (const [name, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, name, value)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  const square = gl.createBuffer() as WebGLBuffer
  gl.bindBuffer(gl.ARRAY_BUFFER, square)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 1, 1, -1, 0, 1, -1, 1, 0, 1, 1, 1, 0, 1]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  canvas.addEventListener('webglcontextlost', () => (card = undefined), { once: true })
  return { canvas, gl, modern: newer !== null, fire, tilt, picture, square, corners: gl.createBuffer() as WebGLBuffer }
}

function begin(program: 'fire' | 'tilt', picture: HTMLCanvasElement, width: number, height: number): Card | null {
  if (card === undefined) card = openCard()
  if (!card) return null
  const { canvas, gl } = card
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
  gl.viewport(0, 0, width, height)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT)
  gl.useProgram(card[program])
  gl.bindTexture(gl.TEXTURE_2D, card.picture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture)
  return card
}

const parts = (color: string) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255) as [number, number, number]

/** Flames for what is in `picture`, as large as it. `reach` is their height in its pixels. Null where there is no graphics card. */
export function flames(picture: HTMLCanvasElement, fire: LayerFire, reach: number, seconds: number): HTMLCanvasElement | null {
  const open = begin('fire', picture, picture.width, picture.height)
  if (!open) return null
  const { gl, fire: program, canvas } = open
  const at = (name: string) => gl.getUniformLocation(program, name)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.uniform2f(at('size'), picture.width / reach, picture.height / reach)
  gl.uniform1f(at('time'), seconds)
  gl.uniform1f(at('heat'), fire.heat / 100)
  gl.uniform3f(at('colour'), ...parts(fire.color))
  gl.uniform1f(at('only'), fire.only ? 1 : 0)
  gl.bindBuffer(gl.ARRAY_BUFFER, open.square)
  gl.disableVertexAttribArray(1)
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0)
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  return canvas
}

/** How far away the eye is, in canvas pixels. */
export const EYE = 2200
const NEAR = 0.12

export interface Turn {
  /** Degrees over the level axis and around the upright one. */
  x: number
  y: number
  /** Point it turns around, and how large a canvas pixel is there. */
  at: { x: number; y: number }
  zoom: number
}

/** Where a point (z pixels behind the front face) is seen after the turn; `far` is its distance, with 1 for where it was. */
export function turned(x: number, y: number, { x: over, y: around, at, zoom }: Turn, z = 0): { x: number; y: number; far: number } {
  const [a, b] = [(over * Math.PI) / 180, (around * Math.PI) / 180]
  const [dx, dy] = [x - at.x, y - at.y]
  const [tx, depth] = [dx * Math.cos(b) - z * Math.sin(b), dx * Math.sin(b) + z * Math.cos(b)]
  const [ty, tz] = [dy * Math.cos(a) - depth * Math.sin(a), dy * Math.sin(a) + depth * Math.cos(a)]
  const far = Math.max(NEAR, 1 + tz / (EYE * zoom))
  return { x: at.x + tx / far, y: at.y + ty / far, far }
}

/** A flat picture turned in depth. It lies at `from`, and the result shows the part `to` of the same canvas. */
export function tilted(picture: HTMLCanvasElement, from: { x: number; y: number }, to: { x: number; y: number; width: number; height: number }, turn: Turn): HTMLCanvasElement | null {
  const open = begin('tilt', picture, to.width, to.height)
  if (!open) return null
  const { gl, canvas } = open
  if (open.modern) {
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  }
  const [over, around] = [Math.sin((turn.x * Math.PI) / 180), Math.sin((turn.y * Math.PI) / 180)]
  // Nothing changes for a card that faces the viewer. The light is above and to the left.
  gl.uniform1f(gl.getUniformLocation(open.tilt, 'shade'), 1 - 0.34 * Math.abs(around) ** 1.5 * (around > 0 ? 0.55 : 1) - 0.3 * Math.abs(over) ** 1.5 * (over > 0 ? 1 : 0.4))
  gl.uniform2f(gl.getUniformLocation(open.tilt, 'sheen'), 0.68 - around * 1.7 - over * 0.8, 0.13 * Math.min(1, Math.hypot(over, around) * 3))
  const values = [[0, 0], [1, 0], [0, 1], [1, 1]].flatMap(([u, v]) => {
    const seen = turned(from.x + u * picture.width, from.y + v * picture.height, turn)
    const [x, y] = [((seen.x - to.x) / to.width) * 2 - 1, 1 - ((seen.y - to.y) / to.height) * 2]
    return [x * seen.far, y * seen.far, 0, seen.far, u, v]
  })
  gl.bindBuffer(gl.ARRAY_BUFFER, open.corners)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.DYNAMIC_DRAW)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0)
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16)
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  return canvas
}
