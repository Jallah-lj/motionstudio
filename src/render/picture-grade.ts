import { cubeBytes, gradeTable, TABLE_WIDTH } from '../engine/colour-grade'
import type { ColourGrade, ColourTable } from '../engine/colour-grade'
import type { PictureAdjust, RetouchSpot } from '../engine/types'
import { RETOUCH, spotUniforms } from './retouch-shader'

/**
 * Light, colour, glow and blur of a picture, worked out on the graphics card.
 * Browsers' own canvas filters don't exist in Safari, so this is also what
 * makes them work on iPhones and iPads.
 */

type Picture = CanvasImageSource & TexImageSource

const VERTEX = 'attribute vec2 corner; uniform float flip; varying vec2 at; void main() { at = vec2(corner.x, corner.y * flip) * 0.5 + 0.5; gl_Position = vec4(corner, 0.0, 1.0); }'

/** One direction of a soft blur. `step` is the distance between samples, `spread` the deviation in samples. */
const BLUR = `precision highp float;
varying vec2 at; uniform sampler2D picture; uniform vec2 step; uniform float spread;
void main() {
  vec4 sum = vec4(0.0); float total = 0.0;
  for (int i = -12; i <= 12; i++) {
    float x = float(i); float weight = exp(-x * x / (2.0 * spread * spread));
    sum += texture2D(picture, at + step * x) * weight; total += weight;
  }
  gl_FragColor = sum / total;
}`

/** The same, but colours that differ much from the middle hardly count, so edges stay where they are. */
const SMOOTH = `precision highp float;
varying vec2 at; uniform sampler2D picture; uniform vec2 step; uniform float spread;
void main() {
  vec4 middle = texture2D(picture, at); vec4 sum = vec4(0.0); float total = 0.0;
  for (int i = -12; i <= 12; i++) {
    float x = float(i); vec4 near = texture2D(picture, at + step * x); vec3 apart = near.rgb - middle.rgb;
    float weight = exp(-x * x / (2.0 * spread * spread) - dot(apart, apart) / 0.018);
    sum += near * weight; total += weight;
  }
  gl_FragColor = sum / total;
}`

/** Brightness, contrast, saturation, warmth and vignette follow the usual CSS and canvas formulas. */
const GRADE = `precision highp float;
varying vec2 at; uniform sampler2D picture; uniform sampler2D soft; uniform sampler2D even; uniform float skin; uniform vec2 size; uniform float seed; uniform float grainSize;
uniform vec4 light; uniform vec4 colour; uniform vec4 finish; uniform vec4 detail; uniform vec4 tones; uniform vec2 complexion; uniform vec2 fine; uniform sampler2D calm;
uniform sampler2D table; uniform sampler2D cube; uniform float cubeSize; uniform float cubeStrength; uniform float graded; uniform float mixed;
vec3 row(float place, float line) { return texture2D(table, vec2((clamp(place, 0.0, 1.0) * 255.0 + 0.5) / 256.0, line)).rgb; }
/** The cube lies flat: one square of red by green for each step of blue. */
vec3 slice(vec3 c, float blue) { return texture2D(cube, vec2((blue * cubeSize + c.r * (cubeSize - 1.0) + 0.5) / (cubeSize * cubeSize), (c.g * (cubeSize - 1.0) + 0.5) / cubeSize)).rgb; }
float luma(vec3 c) { return dot(c, vec3(0.213, 0.715, 0.072)); }
vec3 softLight(vec3 base, vec3 top) {
  vec3 bright = mix(sqrt(base), ((16.0 * base - 12.0) * base + 4.0) * base, step(base, vec3(0.25)));
  return mix(base + (2.0 * top - 1.0) * (bright - base), base - (1.0 - 2.0 * top) * base * (1.0 - base), step(top, vec3(0.5)));
}
/** How likely a colour is skin, from very light to very dark: skin differs in lightness but hardly in hue. */
float skinTone(vec3 c) {
  float most = max(c.r, max(c.g, c.b)); float range = most - min(c.r, min(c.g, c.b));
  if (range <= 0.0 || most > c.r) return 0.0;
  float hue = (c.g - c.b) / range; float strength = range / most;
  return smoothstep(-0.12, 0.08, hue) * (1.0 - smoothstep(0.62, 0.82, hue)) * smoothstep(0.08, 0.2, strength) * (1.0 - smoothstep(0.66, 0.82, strength)) * smoothstep(0.1, 0.2, most);
}
float noise(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** The same sum as gradeColour in engine/colour-grade.ts. */
vec3 throughGrade(vec3 c) {
  c = vec3(row(c.r, 0.25).r, row(c.g, 0.25).g, row(c.b, 0.25).b);
  if (mixed > 0.0) {
    float most = max(c.r, max(c.g, c.b)); float range = most - min(c.r, min(c.g, c.b));
    if (range > 0.0) {
      float strength = range / most;
      float turn = most == c.r ? (c.g - c.b) / range : most == c.g ? 2.0 + (c.b - c.r) / range : 4.0 + (c.r - c.g) / range;
      float hue = fract(turn / 6.0 + 1.0);
      vec3 change = (row(hue, 0.75) * 255.0 - 128.0) / 127.0;
      float sure = smoothstep(0.04, 0.2, strength);
      hue = fract(hue + change.x * sure / 12.0 + 1.0);
      c = most * (1.0 - strength * (1.0 - clamp(abs(mod(hue * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0)));
      c = clamp(mix(vec3(luma(c)), c, 1.0 + change.y * sure), 0.0, 1.0);
      c = change.z > 0.0 ? c + (1.0 - c) * change.z * sure * 0.5 : c * (1.0 + change.z * sure * 0.7);
    }
  }
  if (cubeStrength > 0.0) {
    float blue = c.b * (cubeSize - 1.0); float low = min(floor(blue), cubeSize - 2.0);
    c = mix(c, mix(slice(c, low), slice(c, low + 1.0), blue - low), cubeStrength);
  }
  return c;
}
void main() {
  vec4 pixel = texture2D(picture, at);
  if (pixel.a <= 0.0) { gl_FragColor = vec4(0.0); return; }
  vec3 c = pixel.rgb / pixel.a;
  if (detail.z > 0.0) { vec4 quiet = texture2D(calm, at); c = mix(c, quiet.rgb / max(quiet.a, 0.001), detail.z); }
  if (detail.x > 0.0) {
    vec4 near = texture2D(picture, at + vec2(fine.x, 0.0)) + texture2D(picture, at - vec2(fine.x, 0.0)) + texture2D(picture, at + vec2(0.0, fine.y)) + texture2D(picture, at - vec2(0.0, fine.y));
    near = near * 0.17 + (texture2D(picture, at + fine) + texture2D(picture, at - fine) + texture2D(picture, at + vec2(fine.x, -fine.y)) + texture2D(picture, at + vec2(-fine.x, fine.y))) * 0.08;
    // Edges in brightness only, so no coloured rims; what is as faint as noise is left alone.
    float edge = luma(pixel.rgb / pixel.a) - luma(near.rgb / max(near.a, 0.001));
    c += clamp(edge * smoothstep(0.004, 0.02, abs(edge)) * detail.x * 2.2, -0.22, 0.22);
  }
  if (detail.y > 0.0 || detail.w != 0.0) {
    vec4 wide = texture2D(soft, at); vec3 around = wide.rgb / max(wide.a, 0.001);
    float level = luma(c);
    c += (level - luma(around)) * detail.y * 0.75 * (1.0 - abs(2.0 * clamp(level, 0.0, 1.0) - 1.0) * 0.7);
    if (detail.w > 0.0) {
      // Mist lifts even the darkest of the three colours; that much of it is taken away.
      float mist = min(around.r, min(around.g, around.b)) * detail.w * 0.82;
      c = (c - mist) / max(1.0 - mist, 0.25);
      c = mix(vec3(luma(c)), c, 1.0 + 0.16 * detail.w);
    } else c = mix(c, vec3(0.8, 0.82, 0.85), -detail.w * 0.5);
  }
  c = clamp(c, 0.0, 1.0);
  if (skin > 0.0) {
    vec4 flat_ = texture2D(even, at); vec3 smooth_ = flat_.rgb / max(flat_.a, 0.001);
    // Lashes, brows and lips differ too much from the skin around them to be touched. Some of the texture stays, or it looks like plastic.
    float keep = 1.0 - smoothstep(0.07, 0.2, distance(c, smooth_));
    c = mix(c, smooth_, skinTone(smooth_) * keep * skin * 0.85);
  }
  if (complexion.x > 0.0 || complexion.y != 0.0) {
    vec4 flat_ = texture2D(even, at); float is = skinTone(flat_.rgb / max(flat_.a, 0.001));
    vec3 lit = 1.0 - (1.0 - c) * (1.0 - 0.3 * complexion.x * (1.0 - luma(c) * 0.6));
    vec3 warm = lit * vec3(1.0 + 0.08 * complexion.y, 1.0, 1.0 - 0.13 * complexion.y);
    c = clamp(mix(c, warm * (luma(lit) / max(luma(warm), 0.001)), is), 0.0, 1.0);
  }
  c = clamp(c * (1.0 + light.x * 0.8), 0.0, 1.0);
  c = clamp((c - 0.5) * (1.0 + light.y * 0.8) + 0.5, 0.0, 1.0);
  float l = luma(c);
  c = mix(c, pow(c, vec3(exp2(-light.w * 1.1))), 1.0 - smoothstep(0.05, 0.65, l));
  c = clamp(c * (1.0 + light.z * 0.32 * smoothstep(0.4, 0.95, l)), 0.0, 1.0);
  c = clamp(c * (1.0 + tones.y * 0.28 * smoothstep(0.6, 1.0, l)) + tones.z * 0.22 * (1.0 - smoothstep(0.0, 0.4, l)), 0.0, 1.0);
  c = clamp(mix(vec3(luma(c)), c, 1.0 + colour.x), 0.0, 1.0);
  if (tones.x != 0.0) {
    float most = max(c.r, max(c.g, c.b)); float strength = most > 0.0 ? (most - min(c.r, min(c.g, c.b))) / most : 0.0;
    c = clamp(mix(vec3(luma(c)), c, 1.0 + tones.x * (1.0 - strength) * (1.0 - 0.6 * skinTone(c))), 0.0, 1.0);
  }
  c = mix(c, softLight(c, colour.y > 0.0 ? vec3(1.0, 0.604, 0.122) : vec3(0.122, 0.545, 1.0)), abs(colour.y) / 1.3);
  c *= vec3(1.0 + colour.z * 0.06, 1.0 - colour.z * 0.12, 1.0 + colour.z * 0.06);
  c += colour.w * mix(vec3(-0.07, 0.025, 0.075), vec3(0.08, 0.02, -0.07), smoothstep(0.18, 0.75, l));
  c = clamp(c, 0.0, 1.0);
  if (graded > 0.0) c = throughGrade(c);
  if (finish.x > 0.0) {
    vec4 around = texture2D(soft, at);
    vec3 shine = clamp((around.rgb / max(around.a, 0.001) - 0.35) * 1.25, 0.0, 1.0) * finish.x * 0.8;
    c = 1.0 - (1.0 - c) * (1.0 - shine);
  }
  c = mix(c, c * 0.8 + vec3(0.115, 0.108, 0.105), finish.y);
  if (finish.z > 0.0) c += (noise(floor(at * size / grainSize) + seed) - 0.5) * finish.z * 0.26 * (1.0 - 0.55 * abs(2.0 * luma(c) - 1.0));
  float reach = length(size) * 0.5;
  c *= 1.0 - finish.w * clamp((distance(at * size, size * 0.5) / reach - 0.35) / 0.65, 0.0, 1.0);
  gl_FragColor = vec4(clamp(c, 0.0, 1.0) * pixel.a, pixel.a);
}`

interface Program {
  use: () => void
  uniform: (name: string) => WebGLUniformLocation | null
}

interface Target {
  texture: WebGLTexture
  frame: WebGLFramebuffer
  width: number
  height: number
}

interface Card {
  canvas: HTMLCanvasElement
  gl: WebGLRenderingContext
  /** Smaller copies for shrinking large photos smoothly need WebGL 2. */
  mipmaps: boolean
  most: number
  blur: Program
  smooth: Program
  grade: Program
  live: WebGLTexture
  targets: Record<'glow' | 'skin' | 'calm', [Target, Target]>
  retouch: Program | null
  retouched: Target
  /** Photos stay on the card, as sending one of several megapixels takes longer than a frame. */
  photos: Map<object, WebGLTexture>
  /** The curves and colours of the grade that was used last. */
  table: WebGLTexture
  tableOf: ColourGrade | null
  /** LUTs by their data. */
  cubes: Map<string, WebGLTexture>
}

/** Full blur, as a share of the picture's shorter side. */
const MOST_BLUR = 0.06
const PHOTOS_KEPT = 8
const CUBES_KEPT = 6
/** Larger photos are made smaller once, before they go to the card. */
const PHOTO_SIDE = 3072
/** Deviation of the blur in samples: wide enough to be smooth, within the 12 samples on each side. */
const SPREAD = 4.5

let card: Card | null | undefined

function compile(gl: WebGLRenderingContext, fragment: string): Program | null {
  const program = gl.createProgram()
  if (!program) return null
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.bindAttribLocation(program, 0, 'corner')
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  const places = new Map<string, WebGLUniformLocation | null>()
  return {
    use: () => gl.useProgram(program),
    uniform: (name) => {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name))
      return places.get(name) ?? null
    },
  }
}

function newTexture(gl: WebGLRenderingContext): WebGLTexture {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  for (const [name, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, name, value)
  return texture as WebGLTexture
}

function openCard(): Card | null {
  const canvas = document.createElement('canvas')
  const options = { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false, depth: false }
  const modern = canvas.getContext('webgl2', options) as WebGLRenderingContext | null
  const gl = modern ?? (canvas.getContext('webgl', options) as WebGLRenderingContext | null)
  if (!gl) return null
  const blur = compile(gl, BLUR)
  const smooth = compile(gl, SMOOTH)
  const grade = compile(gl, GRADE)
  if (!blur || !smooth || !grade) return null
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  const table = newTexture(gl)
  sendBytes(gl, table, TABLE_WIDTH, 2, gradeTable({}))
  const target = (): Target => ({ texture: newTexture(gl), frame: gl.createFramebuffer() as WebGLFramebuffer, width: 0, height: 0 })
  // The card can be taken away, for example when the computer sleeps; the next picture opens it again.
  canvas.addEventListener('webglcontextlost', () => (card = undefined), { once: true })
  return { canvas, gl, mipmaps: modern !== null, most: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, blur, smooth, grade, live: newTexture(gl), targets: { glow: [target(), target()], skin: [target(), target()], calm: [target(), target()] }, retouch: compile(gl, RETOUCH), retouched: target(), photos: new Map(), table, tableOf: null, cubes: new Map() }
}

function sendBytes(gl: WebGLRenderingContext, texture: WebGLTexture, width: number, height: number, bytes: Uint8Array) {
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
}

const tables = new WeakMap<ColourGrade, Uint8Array>()

/** The table for a grade, on the texture unit that is active. */
function bindTable(open: Card, grade: ColourGrade | null) {
  const { gl, table } = open
  gl.bindTexture(gl.TEXTURE_2D, table)
  if (!grade || open.tableOf === grade) return
  let bytes = tables.get(grade)
  if (!bytes) tables.set(grade, (bytes = gradeTable(grade)))
  sendBytes(gl, table, TABLE_WIDTH, 2, bytes)
  open.tableOf = grade
}

function bindCube({ gl, cubes }: Card, lut: ColourTable) {
  let texture = cubes.get(lut.data)
  if (texture) cubes.delete(lut.data)
  else {
    const { size } = lut
    const source = cubeBytes(lut)
    const flat = new Uint8Array(size ** 3 * 4).fill(255)
    for (let index = 0; index < size ** 3; index += 1) {
      const red = index % size
      const green = Math.floor(index / size) % size
      const blue = Math.floor(index / (size * size))
      flat.set(source.subarray(index * 3, index * 3 + 3), (green * size * size + blue * size + red) * 4)
    }
    texture = newTexture(gl)
    sendBytes(gl, texture, size * size, size, flat)
    if (cubes.size >= CUBES_KEPT) {
      const [oldest, old] = cubes.entries().next().value!
      gl.deleteTexture(old)
      cubes.delete(oldest)
    }
  }
  cubes.set(lut.data, texture)
  gl.bindTexture(gl.TEXTURE_2D, texture)
}

function send({ gl, mipmaps }: Card, texture: WebGLTexture, picture: TexImageSource) {
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture)
  if (!mipmaps) return
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
}

function shrink(photo: HTMLImageElement): TexImageSource {
  const scale = PHOTO_SIDE / Math.max(photo.naturalWidth, photo.naturalHeight)
  if (scale >= 1) return photo
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(photo.naturalWidth * scale)
  canvas.height = Math.round(photo.naturalHeight * scale)
  canvas.getContext('2d')?.drawImage(photo, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** The picture on the card. Only a photo element is sure to stay the same; canvases and videos are sent each time. */
function textureOf(open: Card, picture: Picture): WebGLTexture {
  if (!(picture instanceof HTMLImageElement)) {
    send(open, open.live, picture)
    return open.live
  }
  const { gl, photos } = open
  let texture = photos.get(picture)
  if (!texture) {
    texture = newTexture(gl)
    send(open, texture, shrink(picture))
    if (photos.size >= PHOTOS_KEPT) {
      const [oldest, old] = photos.entries().next().value!
      gl.deleteTexture(old)
      photos.delete(oldest)
    }
  } else photos.delete(picture)
  // Last in line is the most recently used.
  photos.set(picture, texture)
  return texture
}

function drawTo({ gl }: Card, program: Program, target: Target | null, width: number, height: number) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, target?.frame ?? null)
  gl.viewport(0, 0, width, height)
  // Pictures are stored from the top, the screen counts from the bottom.
  gl.uniform1f(program.uniform('flip'), target ? 1 : -1)
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
}

function fit(gl: WebGLRenderingContext, target: Target, width: number, height: number) {
  if (target.width === width && target.height === height) return
  gl.bindTexture(gl.TEXTURE_2D, target.texture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0)
  Object.assign(target, { width, height })
}

/** The picture with its retouched places, before any colours change. */
function retouch(open: Card, source: WebGLTexture, spots: readonly RetouchSpot[], width: number, height: number): WebGLTexture {
  const { gl, retouch: program, retouched } = open
  const { count, place, how } = spotUniforms(spots, width, height)
  if (!program || count === 0) return source
  const short = Math.min(width, height)
  const even = soften(open, source, short * 0.011, width, height, 'skin')
  const wide = soften(open, source, short * 0.03, width, height, 'glow')
  gl.activeTexture(gl.TEXTURE0)
  fit(gl, retouched, width, height)
  program.use()
  for (const [unit, name, texture] of [[2, 'soft', wide], [1, 'even', even], [0, 'picture', source]] as const) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.uniform1i(program.uniform(name), unit)
  }
  gl.uniform2f(program.uniform('size'), width, height)
  gl.uniform1f(program.uniform('count'), count)
  gl.uniform4fv(program.uniform('place[0]'), place)
  gl.uniform4fv(program.uniform('how[0]'), how)
  drawTo(open, program, retouched, width, height)
  return retouched.texture
}

/** Blurs with the given deviation in pixels, on a smaller copy when it is large. */
function soften(open: Card, source: WebGLTexture, deviation: number, width: number, height: number, kind: 'glow' | 'skin' | 'calm' = 'glow'): WebGLTexture {
  const { gl } = open
  const blur = kind === 'glow' ? open.blur : open.smooth
  const targets = open.targets[kind]
  const scale = Math.min(1, SPREAD / deviation)
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  blur.use()
  gl.activeTexture(gl.TEXTURE0)
  gl.uniform1i(blur.uniform('picture'), 0)
  gl.uniform1f(blur.uniform('spread'), Math.max(0.3, deviation * scale))
  targets.forEach((target, index) => {
    fit(gl, target, w, h)
    gl.bindTexture(gl.TEXTURE_2D, index === 0 ? source : targets[0].texture)
    gl.uniform2f(blur.uniform('step'), index === 0 ? 1 / w : 0, index === 0 ? 0 : 1 / h)
    drawTo(open, blur, target, w, h)
  })
  return targets[1].texture
}

/**
 * The picture at `width` × `height` with its light and colours changed; null
 * without a graphics card. The result is only valid until the next call.
 * `density` is the number of output pixels for one project pixel.
 */
export function gradePicture(picture: Picture, adjust: PictureAdjust, width: number, height: number, density = 1, spots?: readonly RetouchSpot[]): HTMLCanvasElement | null {
  if (card === undefined) card = openCard()
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  if (!card || Math.max(w, h) > card.most) return null
  const { canvas, gl, grade } = card
  try {
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
    gl.activeTexture(gl.TEXTURE0)
    let texture = textureOf(card, picture)
    const short = Math.min(w, h)
    if (spots?.length) texture = retouch(card, texture, spots, w, h)
    // Something blurred has no fine light to glow, so one blur is enough.
    if (adjust.blur > 0) texture = soften(card, texture, (adjust.blur / 100) * MOST_BLUR * short, w, h)
    const sharp = adjust.blur === 0
    const glowing = adjust.glow > 0 || adjust.clarity > 0 || adjust.dehaze !== 0
    const halo = glowing && adjust.blur === 0 ? soften(card, texture, short * 0.03, w, h) : texture
    const even = (adjust.skin > 0 || adjust.skinLight > 0 || adjust.skinTone !== 0) && sharp ? soften(card, texture, short * 0.009, w, h, 'skin') : texture
    const calm = adjust.denoise > 0 && sharp ? soften(card, texture, Math.max(0.8, short * 0.0022), w, h, 'calm') : texture
    const own = adjust.grade ?? null
    const lut = own?.lut && own.lut.strength > 0 ? own.lut : null
    grade.use()
    gl.activeTexture(gl.TEXTURE3)
    bindTable(card, own)
    gl.activeTexture(gl.TEXTURE4)
    // Something has to be there, also when it isn't looked at.
    if (lut) bindCube(card, lut)
    else gl.bindTexture(gl.TEXTURE_2D, card.table)
    gl.uniform1i(grade.uniform('table'), 3)
    gl.uniform1i(grade.uniform('cube'), 4)
    gl.uniform1f(grade.uniform('graded'), own ? 1 : 0)
    gl.uniform1f(grade.uniform('mixed'), own?.mix ? 1 : 0)
    gl.uniform1f(grade.uniform('cubeSize'), lut?.size ?? 2)
    gl.uniform1f(grade.uniform('cubeStrength'), (lut?.strength ?? 0) / 100)
    gl.activeTexture(gl.TEXTURE5)
    gl.bindTexture(gl.TEXTURE_2D, calm)
    gl.uniform1i(grade.uniform('calm'), 5)
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, even)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, halo)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.uniform1i(grade.uniform('picture'), 0)
    gl.uniform1i(grade.uniform('soft'), 1)
    gl.uniform1i(grade.uniform('even'), 2)
    gl.uniform1f(grade.uniform('skin'), adjust.blur > 0 ? 0 : adjust.skin / 100)
    gl.uniform2f(grade.uniform('size'), w, h)
    // Film grain is different in every frame.
    gl.uniform1f(grade.uniform('seed'), adjust.grain > 0 ? Math.floor(Math.random() * 997) : 0)
    gl.uniform1f(grade.uniform('grainSize'), Math.max(1, 1.6 * density))
    const part = (value: number) => value / 100
    gl.uniform4f(grade.uniform('light'), part(adjust.brightness), part(adjust.contrast), part(adjust.highlights), part(adjust.shadows))
    gl.uniform4f(grade.uniform('colour'), part(adjust.saturation), part(adjust.warmth), part(adjust.tint), part(adjust.tone))
    gl.uniform4f(grade.uniform('finish'), part(adjust.glow), part(adjust.fade), part(adjust.grain), part(adjust.vignette))
    gl.uniform4f(grade.uniform('detail'), sharp ? part(adjust.sharpness) : 0, part(adjust.clarity), sharp ? part(adjust.denoise) : 0, part(adjust.dehaze))
    gl.uniform4f(grade.uniform('tones'), part(adjust.vibrance), part(adjust.whites), part(adjust.blacks), 0)
    gl.uniform2f(grade.uniform('complexion'), part(adjust.skinLight), part(adjust.skinTone))
    // As fine in a small preview as in the finished video.
    const reach = Math.max(1, density * 1.1)
    gl.uniform2f(grade.uniform('fine'), reach / w, reach / h)
    drawTo(card, grade, null, w, h)
    return gl.getError() === gl.NO_ERROR ? canvas : null
  } catch (error) {
    console.warn('The picture could not be adjusted on the graphics card', error)
    return null
  }
}
