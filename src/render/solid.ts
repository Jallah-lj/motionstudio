import type { LayerSolid } from '../engine/types'
import { EYE } from './fire-and-depth'
import type { Turn } from './fire-and-depth'

/**
 * Gives a layer a body: what it shows is the front of a solid object with thickness, rounded
 * edges and a material, lit in a photo studio. Every pixel looks along its own line of sight
 * into the object, so any outline works: letters, logos, shapes, photos and cut-out people.
 *
 * Materials follow the usual physically based model (GGX highlights, Fresnel, energy that is
 * either scattered or mirrored). The studio is calculated too, so nothing has to be loaded.
 */

const VERTEX = `#version 300 es
in vec4 corner; out vec2 at; void main() { at = vec2(corner.x, -corner.y) * 0.5 + 0.5; gl_Position = vec4(corner.xy, 0.0, 1.0); }`

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 at; out vec4 result;
uniform sampler2D picture;
uniform vec2 size;      // of the picture, in pixels
uniform vec4 view;      // the part of the canvas that is drawn
uniform vec2 origin;    // where the picture lies on the canvas
uniform vec2 middle;    // the point it turns around
uniform mat3 turn;      // object to camera
uniform float eye; uniform float depth; uniform float bevel;
uniform float metal; uniform float rough; uniform float coat;
uniform vec4 tint;      // colour of the metal; w says how much of it replaces the layer's own
uniform float light;

float cover(vec2 p, float lod) {
  vec2 uv = (p + middle - origin) / size;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return textureLod(picture, uv, lod).a;
}
vec4 paint(vec2 p) { return textureLod(picture, (p + middle - origin) / size, 0.0); }

vec3 toLinear(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }

// A softbox: a bright rounded panel, seen in a direction. Rough materials see it blurred.
float panel(vec3 d, vec3 axis, vec3 across, vec2 reach, float blur) {
  float front = dot(d, axis);
  if (front <= 0.0) return 0.0;
  vec3 up = cross(axis, across);
  vec2 q = abs(vec2(dot(d, across), dot(d, up)) / front) - reach;
  float away = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  return 1.0 - smoothstep(-blur, blur, away);
}

vec3 studio(vec3 d, float r) {
  float c = cos(light); float s = sin(light);
  d = vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c);
  float blur = 0.05 + r * 0.95;
  // Walls: dark at the horizon, softly lit above, with a warm floor.
  float up = -d.y;
  vec3 room = mix(vec3(0.045, 0.047, 0.055), vec3(0.34, 0.36, 0.40), smoothstep(-0.05, 1.0, up));
  room = mix(room, vec3(0.20, 0.175, 0.15), smoothstep(0.0, 1.0, -up) * 0.9);
  // The far side of the studio is lighter, so that the outline of an object stands out.
  room += vec3(0.30, 0.31, 0.33) * smoothstep(0.1, 0.95, d.z);
  vec3 sum = room * (0.9 + r * 0.5);
  float dim = 1.0 / (1.0 + r * 2.4);
  sum += vec3(1.0, 0.975, 0.94) * 3.4 * dim * panel(d, normalize(vec3(-0.55, -0.72, -0.62)), normalize(vec3(0.75, -0.57, 0.0)), vec2(0.62, 0.34), blur);
  sum += vec3(0.86, 0.93, 1.0) * 2.3 * dim * panel(d, normalize(vec3(0.94, -0.12, -0.30)), normalize(vec3(0.0, 1.0, 0.0)), vec2(1.1, 0.16), blur);
  sum += vec3(1.0, 0.93, 0.84) * 1.5 * dim * panel(d, normalize(vec3(-0.98, 0.05, 0.10)), normalize(vec3(0.0, 1.0, 0.0)), vec2(0.9, 0.12), blur);
  sum += vec3(1.0) * 0.8 * dim * panel(d, normalize(vec3(0.1, -0.25, -1.0)), normalize(vec3(1.0, 0.0, 0.0)), vec2(1.5, 0.05), blur);
  // A wide, weak light beside the camera, so that a front seen straight on is not black.
  sum += vec3(1.0, 0.98, 0.95) * 0.62 * panel(d, normalize(vec3(-0.12, -0.22, -1.0)), normalize(vec3(1.0, 0.0, -0.12)), vec2(0.62, 0.34), 0.42 + blur);
  return sum;
}

vec3 brdf(vec3 f0, float r, float nv) {
  vec4 t = r * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(t.x * t.x, exp2(-9.28 * nv)) * t.x + t.y;
  vec2 ab = vec2(-1.04, 1.04) * a + t.zw;
  return f0 * ab.x + ab.y;
}

float ggx(float nh, float r) { float a = r * r; float a2 = a * a; float d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d); }

// The direction out of the object at an edge, from a ring of samples, and how much of the ring is filled.
vec3 edge(vec2 p, float reach) {
  vec2 sum = vec2(0.0); float filled = 0.0;
  float lod = max(0.0, log2(reach) - 1.6);
  for (int i = 0; i < 28; i++) {
    float angle = float(i) * 0.224399; vec2 way = vec2(cos(angle), sin(angle));
    float near = cover(p + way * reach, lod); float mid = cover(p + way * reach * 0.5, max(0.0, lod - 1.0));
    sum -= way * (near + mid); filled += near + mid;
  }
  return vec3(sum / 28.0, filled / 56.0);
}

void main() {
  vec2 seen = view.xy + at * view.zw - middle;
  // Into the object's own space, where the front lies flat at z = 0 and the back at z = depth.
  vec3 from = vec3(0.0, 0.0, -eye) * turn;
  vec3 ray = normalize(vec3(seen, eye)) * turn;
  float slope = abs(ray.z) < 1e-4 ? 1e-4 : ray.z;
  float t0 = -from.z / slope; float t1 = (depth - from.z) / slope;
  bool behind = t0 > t1;
  if (behind) { float t = t0; t0 = t1; t1 = t; }
  vec3 first = from + ray * t0; vec3 last = from + ray * t1;
  float travel = length(last.xy - first.xy);
  // About one look for each pixel it passes sideways.
  int steps = int(clamp(travel * 1.1, 1.0, 128.0));
  float start = cover(first.xy, 0.0);
  float hit = start > 0.4 ? 0.0 : -1.0; float before = 0.0;
  if (hit < 0.0) {
    for (int i = 1; i <= steps; i++) {
      float k = float(i) / float(steps);
      if (cover(mix(first.xy, last.xy, k), 0.0) > 0.4) { hit = k; break; }
      before = k;
    }
    if (hit > 0.0) for (int i = 0; i < 5; i++) {
      float k = 0.5 * (before + hit);
      if (cover(mix(first.xy, last.xy, k), 0.0) > 0.4) hit = k; else before = k;
    }
  }
  float solidness = 1.0;
  if (hit < 0.0) {
    // The softened rim of the front, so that edges are smooth.
    if (start < 0.04) { result = vec4(0.0); return; }
    hit = 0.0; solidness = smoothstep(0.0, 0.4, start);
  }
  vec3 p = mix(first, last, hit);
  bool side = hit > 0.0;
  float reach = max(1.5, bevel);
  vec3 rim = edge(p.xy, reach);
  float slant = length(rim.xy);
  vec2 out2 = slant > 1e-4 ? rim.xy / slant : vec2(0.0);
  float face = behind ? 1.0 : -1.0;
  vec3 n;
  if (side) {
    // Rounded where the side meets the front and the back.
    float toFace = min(p.z, depth - p.z); float round = 1.0 - smoothstep(0.0, min(reach, depth * 0.5), toFace);
    n = normalize(vec3(out2, p.z < depth * 0.5 ? -0.9 * round : 0.3 * round));
  } else {
    float bend = smoothstep(0.03, 0.62, slant);
    n = normalize(vec3(out2 * bend * 1.1, face));
  }
  vec3 normal = normalize(turn * n);
  vec3 v = normalize(vec3(-seen, -eye));
  // At an edge the colour just inside is the true one.
  vec4 own = paint(p.xy - out2 * (side ? 2.0 : 0.0));
  vec3 base = own.a > 0.01 ? own.rgb / own.a : vec3(0.5);
  vec3 albedo = mix(toLinear(base), tint.rgb, tint.w);
  float nv = max(dot(normal, v), 0.02);
  vec3 f0 = mix(vec3(0.04), albedo, metal);
  float r = clamp(rough + (side ? 0.04 : 0.0), 0.05, 1.0);
  vec3 mirror = reflect(-v, normal);
  // Crevices and the far end of the sides get less light.
  float open = side ? mix(1.0, 0.6, smoothstep(0.0, 1.0, p.z / depth)) * mix(1.0, 0.72, smoothstep(0.35, 0.8, rim.z)) : 1.0;

  float c = cos(light); float s = sin(light);
  vec3 key = normalize(vec3(-0.55 * c - 0.62 * s, -0.72, 0.55 * s - 0.62 * c));
  float nl = max(dot(normal, key), 0.0);
  vec3 h = normalize(key + v);
  float straight = max(dot(vec3(0.0, 0.0, -1.0), key), 0.0);
  // A surface that faces the viewer keeps the brightness the layer had.
  float sky = 0.5 - 0.5 * normal.y;
  float soft = (nl * 0.85 + 0.40 + 0.18 * sky) / (straight * 0.85 + 0.49);
  vec3 color = albedo * (1.0 - metal) * soft * open;
  vec3 shine = f0 + (1.0 - f0) * pow(1.0 - max(dot(h, v), 0.0), 5.0);
  color += shine * ggx(max(dot(normal, h), 0.0), max(r, 0.12)) * nl * 0.32 * open;
  vec3 room = studio(mirror, r);
  color += room * brdf(f0, r, nv) * open * mix(0.24, 1.12, metal);
  if (coat > 0.0) {
    float f = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
    color = mix(color, studio(mirror, 0.04) * open, f * coat);
  }
  // Only what is brighter than paper is rolled off; everything else keeps its colour.
  vec3 over = max(color - 0.8, 0.0);
  color = min(color, 0.8) + 0.2 * (1.0 - exp(-over / 0.2 * 0.7));
  color = pow(color, vec3(1.0 / 2.2));
  float alpha = solidness;
  result = vec4(color * alpha, alpha);
}`

interface Studio {
  canvas: HTMLCanvasElement
  gl: WebGL2RenderingContext
  at: (name: string) => WebGLUniformLocation | null
}

let studio: Studio | null | undefined

function open(): Studio | null {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false, depth: false })
  if (!gl) return null
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.bindAttribLocation(program, 0, 'corner')
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Solid objects are not available', gl.getProgramInfoLog(program))
    return null
  }
  gl.useProgram(program)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  for (const [name, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, name, value)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 1, 1, -1, 0, 1, -1, 1, 0, 1, 1, 1, 0, 1]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0)
  canvas.addEventListener('webglcontextlost', () => (studio = undefined), { once: true })
  const places = new Map<string, WebGLUniformLocation | null>()
  return { canvas, gl, at: (name) => (places.has(name) ? places.get(name)! : (places.set(name, gl.getUniformLocation(program, name)), places.get(name)!)) }
}

interface Finish {
  metal: number
  rough: number
  coat: number
  /** Linear colour, and how much of it replaces the layer's own. */
  tint?: [number, number, number, number]
}

const FINISHES: Record<LayerSolid['material'], Finish> = {
  matte: { metal: 0, rough: 0.78, coat: 0 },
  gloss: { metal: 0, rough: 0.34, coat: 0.7 },
  metal: { metal: 1, rough: 0.26, coat: 0 },
  chrome: { metal: 1, rough: 0.05, coat: 0, tint: [0.78, 0.8, 0.83, 1] },
  gold: { metal: 1, rough: 0.17, coat: 0, tint: [1.0, 0.63, 0.2, 1] },
}

/** Twice as fine as the canvas where that is affordable, for smooth edges on small objects. */
const FINE = 2_400_000

/**
 * The flat `picture`, which lies at `from`, as a solid object. The result shows the part `to` of the
 * same canvas and may be finer than it. `zoom` is how large a canvas pixel is. Null without WebGL 2.
 */
export function solidified(picture: HTMLCanvasElement, from: { x: number; y: number }, to: { x: number; y: number; width: number; height: number }, turn: Turn, solid: LayerSolid): HTMLCanvasElement | null {
  if (studio === undefined) studio = open()
  if (!studio) return null
  const { canvas, gl, at } = studio
  const fine = Math.min(2, Math.max(1.3, Math.sqrt(FINE / (to.width * to.height))))
  const [width, height] = [Math.round(to.width * fine), Math.round(to.height * fine)]
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
  gl.viewport(0, 0, width, height)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture)
  gl.generateMipmap(gl.TEXTURE_2D)
  const [a, b] = [(turn.x * Math.PI) / 180, (turn.y * Math.PI) / 180]
  const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)]
  // Written down by columns. The same turn as `turned`, so a solid and a flat layer stay together.
  gl.uniformMatrix3fv(at('turn'), false, [cb, -sa * sb, ca * sb, 0, ca, sa, -sb, -sa * cb, ca * cb])
  const { metal, rough, coat, tint = [0, 0, 0, 0] } = FINISHES[solid.material]
  const depth = Math.max(0.5, solid.depth * turn.zoom)
  gl.uniform2f(at('size'), picture.width, picture.height)
  gl.uniform4f(at('view'), to.x, to.y, to.width, to.height)
  gl.uniform2f(at('origin'), from.x, from.y)
  gl.uniform2f(at('middle'), turn.at.x, turn.at.y)
  gl.uniform1f(at('eye'), EYE * turn.zoom)
  gl.uniform1f(at('depth'), depth)
  gl.uniform1f(at('bevel'), Math.min(depth * 0.45, Math.max(1.5, solid.edge * turn.zoom)))
  gl.uniform1f(at('metal'), metal)
  gl.uniform1f(at('rough'), rough)
  gl.uniform1f(at('coat'), coat)
  gl.uniform4f(at('tint'), ...tint)
  gl.uniform1f(at('light'), (solid.light * Math.PI) / 180)
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  return canvas
}
