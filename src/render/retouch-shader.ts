import type { RetouchKind, RetouchSpot } from '../engine/types'

/** Draws retouched places of a picture on the graphics card; see engine/retouch.ts for what they are. */

export const MOST_SPOTS = 16

const CODES: Record<RetouchKind, number> = { smooth: 0, heal: 1, light: 2, tone: 3, eyes: 4, teeth: 5, detail: 6, blur: 7, slim: 20, size: 21, length: 22 }

export const RETOUCH = `precision highp float;
varying vec2 at; uniform sampler2D picture; uniform sampler2D even; uniform sampler2D soft; uniform vec2 size; uniform float count;
uniform vec4 place[${MOST_SPOTS}]; uniform vec4 how[${MOST_SPOTS}];
float luma(vec3 c) { return dot(c, vec3(0.213, 0.715, 0.072)); }
vec2 turn(vec2 p, vec2 by) { return vec2(p.x * by.x + p.y * by.y, p.y * by.x - p.x * by.y); }
vec3 colourAt(sampler2D from, vec2 p) { vec4 c = texture2D(from, p); return c.rgb / max(c.a, 0.001); }
void main() {
  vec2 from = at;
  // Shapes first: what is drawn here is fetched from somewhere else, so nothing tears.
  for (int i = 0; i < ${MOST_SPOTS}; i++) {
    if (float(i) >= count) break;
    if (how[i].w < 10.0) continue;
    vec2 local = turn((from - place[i].xy) * size, how[i].xy);
    float d = length(local / place[i].zw);
    if (d >= 1.0) continue;
    float weight = (1.0 - d * d) * (1.0 - d * d);
    float k = 1.0 - how[i].z * weight * 0.48;
    if (how[i].w < 20.5) local.x *= k;
    else if (how[i].w < 21.5) local *= k;
    else local.y *= k;
    from = place[i].xy + turn(local, vec2(how[i].x, -how[i].y)) / size;
  }
  vec4 pixel = texture2D(picture, from);
  if (pixel.a <= 0.0) { gl_FragColor = vec4(0.0); return; }
  vec3 c = pixel.rgb / pixel.a;
  for (int i = 0; i < ${MOST_SPOTS}; i++) {
    if (float(i) >= count) break;
    if (how[i].w > 10.0) continue;
    vec2 local = turn((from - place[i].xy) * size, how[i].xy);
    float d = length(local / place[i].zw);
    if (d >= 1.0) continue;
    float inside = (1.0 - smoothstep(0.55, 1.0, d)); float amount = how[i].z; float kind = how[i].w;
    if (kind < 0.5) {
      vec3 calm = colourAt(even, from);
      // Eyes, brows and lips differ too much from skin to be touched, and some texture stays.
      c = mix(c, calm, inside * amount * 0.88 * (1.0 - smoothstep(0.1, 0.26, distance(c, calm))));
    } else if (kind < 1.5) {
      // The skin around the mark, joined from its rim, with the fine grain of a clean place next to it.
      vec3 rim = vec3(0.0); float total = 0.0;
      for (int k = 0; k < 16; k++) {
        float angle = float(k) * 0.3927; vec2 way = vec2(cos(angle), sin(angle));
        vec2 edge = place[i].xy + turn(way * place[i].zw * 1.12, vec2(how[i].x, -how[i].y)) / size;
        float near = 1.0 / (0.06 + distance(local / place[i].zw, way * 1.12));
        rim += colourAt(even, edge) * near * near; total += near * near;
      }
      vec2 beside = from + turn(vec2(place[i].z * 2.1, 0.0), vec2(how[i].x, -how[i].y)) / size;
      vec3 grain = colourAt(picture, beside) - colourAt(even, beside);
      c = mix(c, rim / total + clamp(grain, -0.05, 0.05), inside * amount);
    } else if (kind < 2.5) {
      c = amount > 0.0 ? mix(c, pow(c, vec3(1.0 - 0.45 * amount)), inside) : c * (1.0 + amount * 0.5 * inside);
    } else if (kind < 3.5) {
      vec3 warm = c * vec3(1.0 + 0.09 * amount, 1.0 + 0.01 * amount, 1.0 - 0.14 * amount);
      c = mix(c, warm * (luma(c) / max(luma(warm), 0.001)), inside);
    } else if (kind < 4.5) {
      vec3 crisp = c + (c - colourAt(even, from)) * 1.3 * amount;
      float white = smoothstep(0.35, 0.75, luma(c));
      vec3 clear = mix(crisp, vec3(luma(crisp)), 0.45 * white * amount);
      c = mix(c, 1.0 - (1.0 - clear) * (1.0 - 0.2 * amount), inside);
    } else if (kind < 5.5) {
      float most = max(c.r, max(c.g, c.b)); float least = min(c.r, min(c.g, c.b));
      // Light and yellowish: teeth, and neither lips nor gums.
      float tooth = smoothstep(0.32, 0.5, most) * (1.0 - smoothstep(0.42, 0.62, (most - least) / max(most, 0.001))) * smoothstep(-0.02, 0.05, c.g - c.b + 0.03) * smoothstep(0.7, 0.82, c.g / max(c.r, 0.001));
      vec3 clean = mix(c, vec3(luma(c)) * vec3(1.0, 0.995, 0.985), 0.78 * amount);
      c = mix(c, 1.0 - (1.0 - clean) * (1.0 - 0.22 * amount), inside * tooth);
    } else if (kind < 6.5) {
      c = mix(c, c + clamp((c - colourAt(even, from)) * 1.4 + (c - colourAt(soft, from)) * 0.25, -0.3, 0.3) * amount, inside);
    } else {
      vec2 cell = max(vec2(2.0), place[i].zw * 0.2 * amount);
      // Only a few squares are left, so it can't be made out again.
      vec3 blocks = colourAt(soft, (floor(from * size / cell) + 0.5) * cell / size);
      c = mix(c, mix(blocks, colourAt(soft, from), 0.35), 1.0 - smoothstep(0.9, 1.0, d));
    }
    c = clamp(c, 0.0, 1.0);
  }
  gl_FragColor = vec4(c * pixel.a, pixel.a);
}`

/** Numbers for the shader: place and size in the first list, turn, amount and kind in the second. */
export function spotUniforms(spots: readonly RetouchSpot[], width: number, height: number) {
  const used = spots.filter(({ amount }) => amount !== 0).slice(0, MOST_SPOTS)
  const [place, how] = [new Float32Array(MOST_SPOTS * 4), new Float32Array(MOST_SPOTS * 4)]
  used.forEach(({ kind, x, y, width: w, height: h, rotation, amount }, index) => {
    const angle = (rotation * Math.PI) / 180
    place.set([x, y, Math.max(1, (w * width) / 2), Math.max(1, (h * height) / 2)], index * 4)
    how.set([Math.cos(angle), Math.sin(angle), amount / 100, CODES[kind]], index * 4)
  })
  return { count: used.length, place, how }
}
