import type { ProEffectId } from '../engine/pro-effects'
import { NOISE } from './transition-shaders'

/**
 * The look of every pro effect: `look(u, q)` gives what is seen at a place.
 *
 * `u` goes from 0 to 1 over the canvas (or over the object, when it does not
 * fill the canvas), with 0 at the top left. `q` is the same place measured from
 * the middle, in lengths of the shorter side, so nothing is stretched and an
 * export looks like the preview. Colours carry their alpha multiplied in.
 *
 * `amt` is the strength, `siz` the size (both 0..1) and `now` the time in
 * seconds. `blurred` reads a small, soft copy of the picture for wide glows.
 */

const TOOLS = `precision highp float;
varying vec2 at;
uniform sampler2D picture; uniform sampler2D small; uniform vec4 place; uniform vec4 view;
uniform float now; uniform float amt; uniform float siz; uniform float whole; uniform float ratio; uniform vec2 dir; uniform vec3 tint;
${NOISE}const vec3 LUMA = vec3(0.299, 0.587, 0.114);
float inside(vec2 u) { vec2 e = step(0.0, u) * step(u, vec2(1.0)); return e.x * e.y; }
/* Beyond its edges a whole picture goes on in a mirror; an object just ends. */
vec4 pic(vec2 u) {
  if (whole > 0.5) u = abs(mod(u + 1.0, 2.0) - 1.0);
  vec2 q = u * place.zw + place.xy;
  if (whole < 0.5 && inside(q) < 0.5) return vec4(0.0);
  return texture2D(picture, q);
}
vec2 sides() { return vec2(ratio, 1.0) / min(ratio, 1.0); }
vec2 mid(vec2 u) { return (u - 0.5) * sides(); }
vec2 unmid(vec2 q) { return q / sides() + 0.5; }
vec4 see(vec2 q) { return pic(unmid(q)); }
mat2 turn(float a) { return mat2(cos(a), -sin(a), sin(a), cos(a)); }
vec3 raw(vec4 c) { return c.rgb / max(c.a, 0.001); }
vec4 paint(vec4 c, vec3 rgb) { return vec4(clamp(rgb, 0.0, 1.0) * c.a, c.a); }
/* Light on top. It rolls off instead of clipping, and shines past the edge of an object. */
vec4 shine(vec4 c, vec3 light) {
  light = clamp(light, 0.0, 1.0);
  return vec4(c.rgb + light * (1.0 - c.rgb), c.a + (1.0 - c.a) * max(light.r, max(light.g, light.b)));
}
/* Light that belongs on the picture only. */
vec4 lit(vec4 c, vec3 light) { return paint(c, 1.0 - (1.0 - raw(c)) * (1.0 - clamp(light, 0.0, 1.0))); }
vec4 little(vec2 u) {
  if (whole > 0.5) u = abs(mod(u + 1.0, 2.0) - 1.0);
  vec2 q = u * place.zw + place.xy;
  if (whole < 0.5 && inside(q) < 0.5) return vec4(0.0);
  return texture2D(small, q);
}
vec4 blurred(vec2 u, float r) {
  vec4 sum = vec4(0.0); float all = 0.0;
  for (int i = 0; i < 36; i++) {
    float n = (float(i) + 0.5) / 36.0; float a = float(i) * 2.39996; float w = exp(-n * 2.2);
    sum += little(u + vec2(cos(a), sin(a)) * sqrt(n) * r / sides()) * w; all += w;
  }
  return sum / all;
}
/* Out of focus, with bright places spreading into discs. */
vec4 soft(vec2 u, float r) {
  if (r < 0.0008) return pic(u);
  vec4 sum = vec4(0.0); float all = 0.0; float start = chance(floor(u * 1400.0)) * 0.9;
  for (int i = 0; i < 48; i++) {
    float n = float(i) + 0.5; float a = n * 2.39996 + start;
    vec4 c = pic(u + vec2(cos(a), sin(a)) * sqrt(n / 48.0) * r / sides());
    float w = 1.0 + pow(bright(c), 4.0) * 6.0;
    sum += c * w; all += w;
  }
  return sum / all;
}
float grain(vec2 q, float t, float s) { return hum(q * s + vec2(chance(vec2(t, 1.0)), chance(vec2(t, 2.0))) * 90.0) - 0.5; }
float scratches(vec2 q, float t) {
  float sum = 0.0;
  for (int i = 0; i < 4; i++) {
    float n = float(i); float hold = floor(t / (3.0 + n * 5.0));
    float x = (chance(vec2(hold, n + 0.5)) - 0.5) * sides().x + 0.003 * sin(q.y * (3.0 + n) + t);
    sum += smoothstep(0.0022, 0.0004, abs(q.x - x)) * step(0.5, chance(vec2(hold, n + 9.0))) * (0.4 + 0.6 * hum(vec2(q.y * 7.0, hold)));
  }
  return min(sum, 1.0);
}
/* Dirt that lies on one frame of the film. */
float specks(vec2 q, float t) {
  float sum = 0.0;
  for (int i = 0; i < 7; i++) {
    float n = float(i); vec2 k = vec2(t, n);
    vec2 d = q - (vec2(chance(k + 0.3), chance(k + 5.7)) - 0.5) * sides();
    float r = 0.003 + 0.011 * pow(chance(k + 2.1), 5.0);
    d = turn(chance(k) * 6.28) * d; d.x *= 0.35 + 0.65 * chance(k + 8.0);
    sum += smoothstep(r, r * 0.6, length(d) + (hum(q * 160.0 + t) - 0.5) * r) * step(0.35, chance(k + 4.0));
  }
  return min(sum, 1.0);
}
float vignette(vec2 u, float k) { vec2 v = (u - 0.5) * 2.0; return 1.0 - k * smoothstep(0.35, 1.9, dot(v, v)); }
float lumaAt(vec2 q) { vec4 c = see(q); return bright(c) + (1.0 - c.a) * 0.5; }
/* How sharply the picture changes here, and which way. */
vec3 slope(vec2 q, float s) {
  float a = lumaAt(q + vec2(-s, -s)); float b = lumaAt(q + vec2(0.0, -s)); float c = lumaAt(q + vec2(s, -s));
  float d = lumaAt(q + vec2(-s, 0.0)); float e = lumaAt(q + vec2(s, 0.0));
  float f = lumaAt(q + vec2(-s, s)); float g = lumaAt(q + vec2(0.0, s)); float h = lumaAt(q + vec2(s, s));
  vec2 v = vec2(c + 2.0 * e + h - a - 2.0 * d - f, f + 2.0 * g + h - a - 2.0 * b - c);
  return vec3(v, length(v));
}
/* Kuwahara: each place takes the calmest of the four patches around it, as a brush would. */
vec4 brushed(vec2 q, float r) {
  vec4 best = vec4(0.0); float calm = 1e5;
  for (int k = 0; k < 4; k++) {
    vec2 way = k == 0 ? vec2(1.0) : k == 1 ? vec2(-1.0, 1.0) : k == 2 ? vec2(1.0, -1.0) : vec2(-1.0);
    vec4 sum = vec4(0.0); vec3 squares = vec3(0.0);
    for (int x = 0; x < 5; x++) for (int y = 0; y < 5; y++) {
      vec4 c = see(q + way * vec2(float(x), float(y)) * r / 4.0);
      sum += c; squares += c.rgb * c.rgb;
    }
    sum /= 25.0; vec3 apart = abs(squares / 25.0 - sum.rgb * sum.rgb); float v = apart.r + apart.g + apart.b;
    if (v < calm) { calm = v; best = sum; }
  }
  return best;
}
/* Irregular cells: the middle of the nearest one, and how far the border is. */
vec3 cells(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); float one = 9.0; float two = 9.0; vec2 who = vec2(0.0);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    vec2 n = vec2(float(x), float(y)); vec2 d = n + 0.15 + 0.7 * vec2(chance(i + n), chance(i + n + 31.7)) - f; float l = length(d);
    if (l < one) { two = one; one = l; who = p + d; } else if (l < two) two = l;
  }
  return vec3(who, two - one);
}
/* One ink of a printed picture: dots on a turned grid. */
float dots(vec2 q, float n, float a, float ink) {
  vec2 g = turn(a) * q * n; vec2 f = fract(g) - 0.5;
  return smoothstep(0.09, -0.09, length(f) - sqrt(clamp(ink, 0.0, 1.0)) * 0.71);
}
vec3 steps(vec3 c, float n) { return floor(c * n + 0.5) / n; }
/* Bayer pattern: which places of a 4 by 4 block turn light first. */
float order(vec2 g) {
  vec2 a = mod(g, 2.0); vec2 b = mod(floor(g / 2.0), 2.0);
  float low = a.x < 0.5 ? (a.y < 0.5 ? 0.0 : 3.0) : (a.y < 0.5 ? 2.0 : 1.0);
  float high = b.x < 0.5 ? (b.y < 0.5 ? 0.0 : 3.0) : (b.y < 0.5 ? 2.0 : 1.0);
  return (low * 4.0 + high + 0.5) / 16.0;
}
vec3 hue(float h) { return clamp(abs(fract(h + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
`

/** Letters from light to dense, four dots wide and five high. */
const LETTERS = [
  '.... .... .... .... ....', '.... .... .... .... .#..', '.... .#.. .... .#.. ....', '.... .... ###. .... ....', '.... .#.. ###. .#.. ....',
  '.... ###. .... ###. ....', '#.#. .#.. ###. .#.. #.#.', '#..# ..#. .#.. #..# ....', '#.#. ###. #.#. ###. #.#.', '.##. #.## #.## #... .##.',
].map((rows) => [...rows.replaceAll(' ', '')].reduce((sum, dot, index) => sum + (dot === '#' ? 2 ** index : 0), 0))
const LETTER = `float letter(float n) {
${LETTERS.map((bits, index) => `  if (n < ${index}.5) return ${bits}.0;`).join('\n')}
  return ${LETTERS.at(-1)}.0;
}
`

/** A body for `look`, or helpers and the body. Those that only restyle are mixed with the picture by strength; the others use it themselves. */
type Look = string | { tools?: string; body: string; mix?: boolean }
const restyle = (body: string, tools?: string): Look => ({ body, tools, mix: true })

const LOOKS: Record<ProEffectId, Look> = {
  // ---- Film ----
  super8: `float t = floor(now * 18.0);
    u += (vec2(chance(vec2(t, 1.0)), chance(vec2(t, 2.0))) - 0.5) * vec2(0.004, 0.008) * amt;
    vec4 c = mix(pic(u), blurred(u, 0.012), 0.35 * amt); vec3 s = raw(c);
    s = mix(s, pow(s, vec3(0.85, 0.98, 1.25)) * vec3(1.1, 0.98, 0.8) + vec3(0.07, 0.03, 0.01), amt);
    s *= 1.0 + (chance(vec2(t, 3.0)) - 0.5) * 0.16 * amt;
    s += grain(q, t, 330.0) * 0.3 * amt * (1.1 - dot(s, LUMA));
    s = mix(s, vec3(0.95, 0.9, 0.75), scratches(q, t) * 0.45 * amt); s *= 1.0 - specks(q, t) * 0.8 * amt;
    return paint(c, s * vignette(u, 0.85 * amt));`,
  silentFilm: `float t = floor(now * 14.0);
    u += (vec2(chance(vec2(t, 1.0)), chance(vec2(t, 2.0))) - 0.5) * vec2(0.004, 0.012) * amt;
    vec4 c = pic(u); vec3 was = raw(c); float l = smoothstep(0.06, 0.88, dot(was, vec3(0.2, 0.6, 0.2)));
    l *= 0.88 + 0.2 * chance(vec2(t, 4.0)); l += grain(q, t, 260.0) * 0.3;
    l = mix(l, 0.95, scratches(q, t) * 0.7); l = mix(l, chance(vec2(t, 8.0)) > 0.5 ? 0.95 : 0.03, specks(q, t) * 0.9);
    vec3 s = mix(vec3(0.07, 0.045, 0.03), vec3(1.0, 0.93, 0.79), clamp(l, 0.0, 1.0)) * vignette(u, 1.1);
    return paint(c, mix(was, s, amt));`,
  halation: `vec4 c = pic(u); float r = 0.02 + 0.11 * siz;
    vec3 wide = blurred(u, r).rgb; vec3 tight = blurred(u, r * 0.35).rgb;
    float hot = smoothstep(0.16, 0.85, dot(tight, LUMA)) * 0.75 + smoothstep(0.12, 0.8, dot(wide, LUMA)) * 0.6;
    vec4 o = shine(c, tint * hot * amt * 1.7 * (1.0 - 0.8 * smoothstep(0.55, 0.95, bright(c))));
    return shine(o, wide * wide * 0.18 * amt);`,
  film16: `float t = floor(now * 24.0); vec4 c = pic(u); vec3 s = raw(c); float n = mix(620.0, 170.0, siz); float l = dot(s, LUMA);
    vec3 g = vec3(grain(q, t, n), grain(q + 3.1, t, n), grain(q + 7.7, t, n)) + grain(q, t + 0.5, n * 0.45) * 0.6;
    s += mix(vec3(dot(g, LUMA)), g, 0.45) * amt * 0.42 * (0.3 + 0.9 * sqrt(max(0.0, l * (1.0 - l))) * 2.0);
    return paint(c, mix(s, s * 0.93 + vec3(0.035, 0.03, 0.04), amt));`,
  dust: `float t = floor(now * 16.0); vec4 c = pic(u); vec3 s = raw(c);
    s = mix(s, vec3(0.98, 0.96, 0.9), scratches(q, t) * 0.8 * amt);
    float dirt = max(specks(q, t), specks(q * 0.8 + 0.4, t + 41.0)); s = mix(s, vec3(chance(vec2(t, 6.0)) > 0.4 ? 0.04 : 0.97), dirt * amt);
    vec2 h = q - (vec2(chance(vec2(floor(t / 9.0), 3.0)), chance(vec2(floor(t / 9.0), 4.0))) - 0.5) * sides() * 0.8;
    float hair = abs(length(h - vec2(0.05, 0.0)) - 0.06 - 0.012 * sin(atan(h.y, h.x) * 3.0));
    s = mix(s, vec3(0.05), smoothstep(0.0022, 0.0006, hair) * step(0.0, h.y + h.x * 0.4) * step(0.45, chance(vec2(floor(t / 9.0), 5.0))) * amt);
    return paint(c, s);`,
  filmBurn: `vec4 c = pic(u); vec2 e = abs(u - 0.5) * 2.0; float rim = max(e.x * 0.95, e.y * 0.7);
    float n = cloud(q * 1.3 + vec2(now * 0.35, -now * 0.22)); float m = cloud(q * 2.6 - vec2(now * 0.5, now * 0.1) + 9.0);
    float f = rim * 0.95 + n * 0.85 - 0.98 + 0.12 * sin(now * 2.1) * m;
    float burn = smoothstep(-0.12, 0.55, f) * amt * 1.5;
    vec3 light = tint * burn * 1.1 + vec3(1.0, 0.72, 0.25) * smoothstep(0.35, 0.95, burn) + vec3(1.0, 0.95, 0.8) * smoothstep(0.85, 1.35, burn);
    return lit(c, light);`,
  gateSlip: `float beat = now * 0.55; float k = fract(beat); float n = floor(beat); float len = 0.24 + 0.12 * chance(vec2(n, 2.0));
    float go = k < len ? k / len : 0.0; float slip = go > 0.0 ? go * go * (3.0 - 2.0 * go) : 0.0; float jump = (slip + 0.05 * sin(go * 18.0) * (1.0 - go) * step(0.001, go)) * step(0.02, amt);
    float bar = 0.035; float y = u.y + jump * (1.0 + bar); float line = step(1.0, y) * step(y, 1.0 + bar);
    float over = step(1.0 + bar, y); vec2 p = vec2(u.x + 0.004 * sin(go * 40.0) * step(0.001, go), y - over * (1.0 + bar));
    float smear = sin(PI * go) * 0.05 * amt; vec4 c = vec4(0.0); for (int i = 0; i < 10; i++) c += pic(p + vec2(0.0, (float(i) / 9.0 - 0.5) * smear)); c /= 10.0;
    vec3 s = raw(c) * (1.0 - line * 0.97); float t = floor(now * 18.0);
    s *= 1.0 + sin(PI * go) * 0.35 * amt; s += grain(q, t, 330.0) * 0.16 * amt; s = mix(s, vec3(0.95), scratches(q, t) * 0.35 * amt);
    return paint(c, s);`,
  bleach: `vec4 c = pic(u); vec3 s = raw(c); float l = dot(s, LUMA);
    vec3 o = mix(2.0 * s * l, 1.0 - 2.0 * (1.0 - s) * (1.0 - l), smoothstep(0.4, 0.6, l));
    o = mix(vec3(dot(o, LUMA)), o, 0.62) * vec3(0.97, 1.0, 1.02); return paint(c, mix(s, o, amt));`,
  twoStrip: `vec4 c = pic(u); vec3 s = raw(c); float r = smoothstep(0.02, 0.95, s.r); float g = smoothstep(0.02, 0.95, s.g * 0.65 + s.b * 0.35);
    vec3 o = vec3(r * 1.03, g * 0.72 + r * 0.22, g * 0.82 + 0.02); o = mix(vec3(dot(o, LUMA)), o, 1.45);
    return paint(c, mix(s, o, amt));`,
  infrared: `vec4 c = pic(u); vec3 s = raw(c); float green = clamp((s.g - max(s.b, s.r * 0.72)) * 5.0 + 0.1, 0.0, 1.0) * smoothstep(0.03, 0.2, s.g);
    float l = dot(s, LUMA); vec3 leaf = mix(vec3(0.55, 0.04, 0.2), vec3(1.0, 0.72, 0.82), smoothstep(0.05, 0.75, l * 1.35));
    vec3 rest = vec3(s.g * 0.9 + s.r * 0.1, s.b * 0.75 + s.g * 0.25, s.b * 1.05); rest = mix(rest, s.brg * vec3(0.8, 0.95, 1.05), 0.25);
    vec3 o = mix(rest, leaf, green); o = shine(vec4(o, 1.0), blurred(u, 0.05).rgb * 0.16).rgb; return paint(c, mix(s, o, amt));`,

  // ---- Retro screens ----
  vhs: `float t = floor(now * 30.0); float line = floor(u.y * 300.0);
    float bend = (hum(vec2(u.y * 9.0, now * 1.7)) - 0.5) * 0.008 + (chance(vec2(line, t)) - 0.5) * 0.0022;
    float foot = smoothstep(0.945, 0.965, u.y); bend += foot * (0.05 + 0.06 * hum(vec2(line * 0.4, t)));
    float roll = fract(now * 0.13); float band = smoothstep(0.06, 0.0, abs(u.y - roll * 1.3 + 0.1)); bend += band * 0.012 * (chance(vec2(line, t + 5.0)) - 0.2);
    u.x += bend * amt; vec4 c = pic(u); float a = 0.0035 * amt;
    vec4 smear = vec4(0.0); for (int i = 0; i < 12; i++) smear += pic(u - vec2((float(i) - 2.0) * a, 0.0));
    vec3 s = raw(c); vec3 k = raw(smear / 12.0); float l = dot(raw((pic(u - vec2(a * 0.5, 0.0)) + c) * 0.5), LUMA); l += (l - dot(raw(pic(u - vec2(a * 1.2, 0.0))), LUMA)) * 0.7;
    vec3 o = l + (k - dot(k, LUMA)) * vec3(1.3, 1.1, 1.35); o = o * 0.93 + vec3(0.035, 0.02, 0.055);
    o += grain(q * vec2(0.4, 1.0), t, 420.0) * 0.2; o *= 0.95 + 0.05 * sin(u.y * 940.0);
    float snow = step(0.985 - band * 0.12 - foot * 0.3, chance(vec2(floor(u.x * 130.0 + chance(vec2(line, t)) * 90.0), line + t))); o = mix(o, vec3(0.92), snow * (0.25 + band + foot) * 0.8);
    return paint(c, mix(s, o, amt));`,
  crt: `vec2 v = (u - 0.5) * 2.0; vec2 w = v * (1.0 + v.yx * v.yx * vec2(0.055, 0.075) * amt); vec2 p = w * 0.5 + 0.5;
    vec2 e = smoothstep(1.0, 0.985, abs(w)); float glass = e.x * e.y; float n = mix(420.0, 130.0, siz);
    vec2 g = mid(p) * n; float line = 0.5 + 0.5 * cos(g.y * 2.0 * PI); vec4 c = pic(p);
    vec3 s = raw(c); s = mix(s, raw(blurred(p, 0.012)), 0.25); float col = fract(g.x);
    vec3 mask = 0.55 + 0.9 * vec3(smoothstep(0.34, 0.1, abs(col - 0.17)), smoothstep(0.34, 0.1, abs(col - 0.5)), smoothstep(0.34, 0.1, abs(col - 0.83)));
    vec3 o = s * mix(vec3(1.0), mask * 1.28, 0.75) * mix(0.42, 1.3, pow(line, mix(1.5, 0.45, dot(s, LUMA)))); o += raw(blurred(p, 0.05)) * 0.2;
    o *= 0.97 + 0.03 * sin(now * 50.0 + u.y * 5.0); o *= 1.0 + 0.12 * smoothstep(0.12, 0.0, abs(u.y - fract(now * 0.16) * 1.3 + 0.15));
    o *= vignette(u, 0.75); o += vec3(1.0) * 0.05 * smoothstep(0.9, 0.0, length(v - vec2(-0.55, -0.7)));
    return paint(vec4(1.0, 1.0, 1.0, max(c.a, (1.0 - glass) * amt * whole)), mix(s, o, amt) * mix(1.0, glass, step(0.02, amt)));`,
  badSignal: `float t = floor(now * 24.0); float tear = hum(vec2(u.y * 4.0, now * 2.3)); float bad = smoothstep(0.62 - amt * 0.28, 0.9, tear);
    float line = floor(u.y * 170.0); u.x += (bad * 0.12 * (hum(vec2(line * 0.13, t)) - 0.35) + (chance(vec2(line, t)) - 0.5) * 0.006) * amt;
    float roll = smoothstep(0.86, 1.0, hum(vec2(now * 0.7, 4.0))) * amt; u.y = u.y + roll * fract(now * 1.4) * 0.5;
    vec4 c = pic(u); vec3 s = raw(c); vec3 ghost = raw(pic(u + vec2(0.035, 0.0))); vec3 o = mix(s, ghost, 0.25 * amt);
    o = mix(vec3(dot(o, LUMA)), o, 1.0 - 0.75 * amt * (0.4 + bad)); float n = chance(floor(q * vec2(150.0, 260.0)) + t * 1.7);
    o = mix(o, vec3(n), clamp(amt * (0.22 + bad * 0.75), 0.0, 0.92)); o *= 1.0 - 0.25 * amt * step(0.5, fract(u.y * 130.0)); return paint(c, o);`,
  ledWall: restyle(`float n = mix(150.0, 34.0, siz); vec2 g = q * n; vec2 m = (floor(g) + 0.5) / n; vec4 c = see(m);
    vec3 s = pow(raw(c), vec3(1.15)) * 1.55; float d = length(fract(g) - 0.5); float bulb = smoothstep(0.46, 0.3, d);
    vec3 o = s * bulb * (1.0 + 0.6 * smoothstep(0.3, 0.0, d)) + raw(blurred(u, 0.03)) * 0.13; return vec4(clamp(o, 0.0, 1.0) * max(c.a, 0.0), c.a);`),
  pixelArt: restyle(`float n = mix(220.0, 44.0, siz); vec2 g = floor(q * n); vec4 c = see((g + 0.5) / n); vec3 s = raw(c);
    s = mix(vec3(dot(s, LUMA)), s, 1.35); s = (s - 0.5) * 1.12 + 0.5; s = floor(clamp(s, 0.0, 1.0) * 5.0 + order(g)) / 5.0; return vec4(s * step(0.5, c.a), step(0.5, c.a));`),
  handheld: restyle(`float n = mix(230.0, 60.0, siz); vec2 g = floor(q * n); vec4 c = see((g + 0.5) / n); float l = smoothstep(0.04, 0.92, dot(raw(c), LUMA));
    float k = floor(l * 3.0 + order(g)) / 3.0; vec3 dark = tint * vec3(0.1, 0.3, 0.25); vec3 o = mix(dark, tint, pow(k, 0.85)); o = mix(o, min(tint * 1.25 + 0.08, 1.0), step(0.99, k));
    vec2 f = fract(q * n); o *= 1.0 - 0.16 * max(step(0.88, f.x), step(0.88, f.y)); return vec4(o * step(0.5, c.a), step(0.5, c.a));`),
  ascii: restyle(`float n = mix(110.0, 30.0, siz); vec2 grid = vec2(n * 1.25, n * 0.86); vec2 g = floor(q * grid); vec4 c = (see((g + vec2(0.3, 0.3)) / grid) + see((g + vec2(0.7, 0.7)) / grid) + see((g + vec2(0.7, 0.3)) / grid) + see((g + vec2(0.3, 0.7)) / grid)) * 0.25;
    float l = pow(smoothstep(0.02, 0.8, bright(c)), 0.7); vec2 f = fract(q * grid) * vec2(5.0, 6.0); float bits = letter(floor(l * 9.0 + 0.5));
    float spot = floor(f.x) + floor(f.y) * 4.0; float on = mod(floor(bits / floor(exp2(spot) + 0.5) + 0.0001), 2.0) * step(f.x, 4.0) * step(f.y, 5.0);
    vec2 e = abs(fract(f) - 0.5); on *= smoothstep(0.62, 0.4, max(e.x, e.y));
    vec3 ink = mix(tint, raw(c) * 1.4, 0.3) * (0.45 + 0.75 * l); vec3 o = tint * 0.045 + ink * on + tint * 0.12 * bright(blurred(u, 0.03)); return vec4(clamp(o, 0.0, 1.0) * c.a, c.a);`, LETTER),
  nightVision: `vec4 c = pic(u); vec3 s = raw(c); float l = pow(dot(s, LUMA), 0.62) * 1.12; l += bright(blurred(u, 0.05)) * 0.3; float t = floor(now * 24.0);
    l += grain(q, t, 380.0) * 0.4 + (chance(floor(q * 260.0) + t) > 0.993 ? 0.35 : 0.0); l *= 0.93 + 0.07 * sin(u.y * 700.0);
    vec3 o = mix(vec3(0.0, 0.07, 0.02), vec3(0.35, 1.0, 0.42), clamp(l, 0.0, 1.0)); o = mix(o, vec3(0.85, 1.0, 0.85), smoothstep(0.9, 1.3, l));
    o *= smoothstep(0.86, 0.42, length((u - 0.5) * vec2(1.15, 1.05))); return paint(c, mix(s, o, amt));`,
  thermal: restyle(`vec4 c = pic(u); float l = dot(raw(mix(c, blurred(u, 0.012), 0.6)), vec3(0.5, 0.42, 0.08)); l = smoothstep(0.02, 0.9, l);
    vec3 o = mix(vec3(0.02, 0.0, 0.14), vec3(0.3, 0.02, 0.62), smoothstep(0.0, 0.2, l)); o = mix(o, vec3(0.86, 0.1, 0.45), smoothstep(0.2, 0.42, l));
    o = mix(o, vec3(1.0, 0.5, 0.06), smoothstep(0.42, 0.63, l)); o = mix(o, vec3(1.0, 0.92, 0.25), smoothstep(0.63, 0.83, l)); o = mix(o, vec3(1.0), smoothstep(0.86, 1.0, l)); return paint(c, o);`),

  // ---- Glitch ----
  rgbSplit: `float k = 0.55 + 0.45 * sin(now * 2.3) * sin(now * 5.1 + 1.0) + 0.9 * smoothstep(0.8, 1.0, hum(vec2(now * 5.0, 2.0)));
    vec2 d = dir * 0.05 * amt * k / sides(); vec4 a = pic(u + d); vec4 b = pic(u); vec4 e = pic(u - d); return vec4(a.r, b.g, e.b, max(b.a, max(a.a, e.a)));`,
  blockGlitch: `float t = floor(now * 11.0); float on = step(0.32, chance(vec2(floor(now * 2.6), 3.0))); vec2 n = mix(vec2(16.0, 34.0), vec2(4.0, 9.0), siz);
    vec2 g = floor(q * n); vec2 big = floor(q * n * vec2(0.4, 0.5)); float hit = step(1.0 - 0.34 * amt, chance(big + t * 3.7)); float fine = step(1.0 - 0.2 * amt, chance(g + t * 1.3));
    float row = step(1.0 - 0.22 * amt, chance(vec2(floor(q.y * n.y * 1.4), t))); vec2 d = vec2(hit * (chance(big + t) - 0.5) * 0.45 + row * (chance(vec2(g.y, t + 2.0)) - 0.5) * 0.25, fine * (chance(g + t + 5.0) - 0.5) * 0.09) * amt * on;
    float s = (0.004 + 0.022 * max(hit, row)) * amt * on; vec4 a = pic(u + d + vec2(s, 0.0)); vec4 b = pic(u + d); vec4 e = pic(u + d - vec2(s, 0.0)); vec4 c = vec4(a.r, b.g, e.b, max(b.a, max(a.a, e.a)));
    float odd = fine * hit * on; c.rgb = mix(c.rgb, (chance(g + 9.0) > 0.5 ? c.gbr : vec3(c.a) - c.rgb) , odd * amt); return c;`,
  signalTear: `float t = floor(now * 15.0); float shift = 0.0; float hot = 0.0;
    for (int i = 0; i < 5; i++) { float n = float(i); float y = fract(chance(vec2(floor(t / (2.0 + n)), n)) + now * 0.07 * n); float h = 0.012 + 0.11 * chance(vec2(floor(t / 2.0), n + 7.0)); float on = step(abs(u.y - y), h) * step(0.35, chance(vec2(floor(t / 3.0), n + 3.0)));
      shift += on * (chance(vec2(t, n + 1.0)) - 0.5) * 0.4; hot = max(hot, on); }
    shift += (hum(vec2(u.y * 60.0, t)) - 0.5) * 0.02; u.x += shift * amt; vec2 d = vec2(0.008 + 0.018 * hot, 0.0) * amt; vec4 a = pic(u + d); vec4 b = pic(u); vec4 e = pic(u - d);
    vec4 c = vec4(a.r, b.g, e.b, max(b.a, max(a.a, e.a))); return lit(c, vec3(0.1, 0.12, 0.2) * hot * amt * step(0.5, fract(u.y * 150.0)));`,
  dataMelt: `float cyc = now * 0.45; float k = fract(cyc); float seed = floor(cyc); float n = mix(46.0, 12.0, siz); vec2 g = floor(q * n);
    float grow = smoothstep(0.12, 0.85, k) * (1.0 - smoothstep(0.93, 1.0, k)); vec2 flow = vec2(hum(g * 0.17 + seed * 9.0) - 0.5, hum(g * 0.13 + seed * 5.0 + 40.0) - 0.25);
    float hit = smoothstep(0.62 - 0.5 * amt * grow, 0.75, hum(g * 0.31 + seed * 3.0)); vec2 d = flow * hit * grow * amt * vec2(0.5, 0.62);
    vec4 far = pic(u - d); vec4 block = see((g + 0.5) / n - d * sides()); vec4 c = mix(far, block, hit * grow * 0.55 * step(0.45, chance(g + seed)));
    c.rgb = mix(c.rgb, c.rgb * vec3(1.12, 0.92, 1.15), hit * grow); return c;`,
  pixelSort: `vec2 way = dir / sides(); vec2 across = vec2(-dir.y, dir.x); float wide = 210.0; float lane = floor(dot(q, across) * wide); float h = chance(vec2(lane, floor(now * 2.0))); float len = (0.18 + 0.82 * h * h) * 0.75 * amt; vec2 p = unmid(dir * dot(q, dir) + across * (lane + 0.5) / wide); float low = 0.3 + 0.12 * sin(now * 0.6); vec4 c = pic(u);
    float score = 0.0; vec4 best = c; float far = 1.0; for (int i = 1; i <= 48; i++) { float f = float(i) / 48.0; vec4 s = pic(p - way * len * f); float e = bright(s); float k = (e - bright(c)) * (1.0 - f) * smoothstep(low, low + 0.15, e); if (k > score) { score = k; best = s; far = f; } }
    return mix(c, best, smoothstep(0.02, 0.09, score) * (1.0 - 0.75 * far));`,
  hologram: `float t = floor(now * 20.0); float jump = step(0.9, chance(vec2(t, 2.0))) * (chance(vec2(t, floor(u.y * 14.0))) - 0.5) * 0.06; u.x += jump * amt; vec4 c = pic(u); vec3 s = raw(c); float l = dot(s, LUMA);
    float e = slope(mid(u), 0.003).z; float line = 0.62 + 0.38 * sin((q.y * 150.0 - now * 3.0) * 2.0 * PI * 0.8); float sweep = smoothstep(0.16, 0.0, abs(fract(u.y * 0.8 - now * 0.22) - 0.5));
    float k = (pow(l, 1.25) * 0.85 + e * 0.6) * line + sweep * 0.28 * l + 0.03; k *= 0.92 + 0.08 * sin(now * 37.0); vec3 o = tint * k * 1.35 + vec3(1.0) * smoothstep(0.75, 1.25, k) * 0.6; o += vec3(0.2, 0.0, 0.25) * raw(pic(u + vec2(0.012, 0.0))).r * 0.35 * line;
    return paint(c, mix(s, o, amt));`,
  cyberScan: `vec4 c = pic(u); vec3 s = raw(c); vec2 far = 0.5 * sides(); float reach = abs(dir.x) * far.x + abs(dir.y) * far.y; float at_ = dot(q, dir) / reach * 0.5 + 0.5; float head = 0.5 - 0.62 * cos(now * 1.1); float d = at_ - head; float way = sign(sin(now * 1.1));
    float tail = smoothstep(0.42, 0.0, -d * way) * step(0.0, -d * way + 0.001); vec3 e = slope(q, 0.0028); vec2 g = abs(fract(q * 17.0 + e.xy * 0.12) - 0.5); float net = smoothstep(0.045, 0.012, 0.5 - max(g.x, g.y));
    vec3 o = s * mix(1.0, 0.45, tail * amt); o += tint * (net * 0.55 + smoothstep(0.25, 1.1, e.z) * 0.9) * tail * amt; o += (tint + 0.35) * smoothstep(0.006, 0.0, abs(d)) * amt + tint * smoothstep(0.09, 0.0, abs(d)) * 0.5 * amt; return paint(c, o);`,
  xray: restyle(`vec4 c = pic(u); float l = 1.0 - dot(raw(mix(c, blurred(u, 0.01), 0.35)), vec3(0.35, 0.5, 0.15)); float e = slope(q, 0.003).z; l = pow(smoothstep(0.08, 1.0, l), 1.5); l = l * 0.85 + e * 0.32; l *= vignette(u, 0.7);
    vec3 o = mix(vec3(0.0, 0.015, 0.05), vec3(0.32, 0.62, 0.86), smoothstep(0.0, 0.62, l)); o = mix(o, vec3(0.94, 1.0, 1.0), smoothstep(0.55, 1.1, l)); return paint(c, o);`),

  // ---- Light ----
  dreamGlow: `vec4 c = pic(u); vec3 s = raw(c); vec3 b = blurred(u, 0.02 + 0.1 * siz).rgb; vec4 o = shine(c, b * b * 1.25 * amt); vec3 r = raw(o); r = mix(r, r * vec3(1.03, 0.99, 1.02) + 0.02, amt); return vec4(clamp(r, 0.0, 1.0) * o.a, o.a);`,
  godRays: `vec4 c = pic(u); vec2 from = unmid(dir * vec2(0.72, 0.72) * sides()); vec3 sum = vec3(0.0); float w = 1.0; float all = 0.0; vec2 d = (from - u) / 56.0;
    vec2 p = u + d * chance(floor(u * 900.0)); for (int i = 0; i < 56; i++) { vec3 s = little(clamp(p, 0.0, 1.0)).rgb; float l = dot(s, LUMA); sum += mix(vec3(l), s, 0.4) * smoothstep(0.45, 0.95, l) * w; all += w; w *= 0.975; p += d; }
    vec2 a = mid(u) - mid(from); float ang = atan(a.y, a.x); float beam = 0.45 + 0.9 * hum(vec2(ang * 9.0, now * 0.35)) * hum(vec2(ang * 23.0 + 5.0, now * 0.5 + 3.0)) * 1.6;
    float air = exp(-length(a) * 0.95) * 0.75; return shine(c, tint * (sum / all * 2.1 + air * vec3(0.55)) * beam * amt);`,
  anamorphic: `vec4 c = pic(u); vec3 sum = vec3(0.0); float all = 0.0; float len = 0.18 + 0.7 * siz;
    for (int i = -26; i <= 26; i++) { float n = float(i) / 26.0; float w = exp(-abs(n) * 2.6); vec3 s = little(u + vec2(n * abs(n) * len, 0.0)).rgb; float l = dot(s, LUMA); sum += s * smoothstep(0.2, 0.85, l) * w; all += w; }
    vec3 k = sum / all; float l = dot(k, LUMA); return shine(c, (tint * 2.6 * l + k * 0.35) * 2.0 * amt * (1.0 - 0.85 * smoothstep(0.35, 0.9, bright(c))));`,
  starGlints: `vec4 c = pic(u); float len = 0.05 + 0.2 * siz; vec3 o = vec3(0.0); float n = 7.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec2 id = floor(q * n) + vec2(float(x), float(y)); vec2 best = vec2(0.0); float top = 0.0;
      for (int k = 0; k < 9; k++) { vec2 p = (id + 0.15 + 0.7 * vec2(chance(id + float(k)), chance(id + float(k) + 40.0))) / n; float l = bright(see(p)) - 0.35 * bright(little(unmid(p))); if (l > top) { top = l; best = p; } }
      float on = smoothstep(0.32, 0.6, top) * step(0.45, chance(id + 77.0)); float tw = pow(0.5 + 0.5 * sin(now * (1.3 + chance(id) * 1.6) + chance(id + 5.0) * 6.28), 2.0) * on; vec2 d = turn(0.3) * (q - best) / (len * (0.5 + 0.6 * chance(id + 9.0))); vec2 b = abs(d); float star = exp(-b.x * 50.0) * smoothstep(1.0, 0.0, b.y) * exp(-b.y * 2.5) + exp(-b.y * 50.0) * smoothstep(1.0, 0.0, b.x) * exp(-b.x * 2.5); o += (vec3(1.0, 0.97, 0.9) * star + vec3(1.0, 0.85, 0.6) * exp(-length(d) * 13.0) * 0.8) * tw; }
    return shine(c, o * amt * 1.3);`,
  lightLeak: `vec4 c = pic(u); float a = now * 0.35; vec2 p = q + vec2(sin(a) * 0.35, cos(a * 0.7) * 0.2); float n = cloud(p * 0.85 + vec2(a * 0.5, 0.0)); float m = cloud(p * 1.25 - vec2(0.0, a * 0.4) + 11.0);
    float left = smoothstep(0.75, -0.05, u.x + (n - 0.5) * 0.7 + 0.12 * sin(a * 1.7)); float right = smoothstep(0.7, 0.0, 1.0 - u.x + (m - 0.5) * 0.8 + 0.25 + 0.2 * cos(a * 1.3));
    vec3 o = tint * left * 1.05 + mix(tint, vec3(1.0, 0.8, 0.35), 0.7) * pow(left, 2.6) + mix(tint.gbr, vec3(1.0, 0.25, 0.45), 0.75) * right * 0.75; return lit(c, o * amt * 1.15);`,
  lensFlare: `vec4 c = pic(u); vec2 far = 0.5 * sides(); vec2 s = vec2(-0.62 + 0.3 * sin(now * 0.4), -0.58 + 0.08 * cos(now * 0.53)) * far; vec2 d = q - s; float r = length(d); float a = atan(d.y, d.x);
    float rays = 0.6 + 0.4 * hum(vec2(a * 11.0, now * 0.3)) + 0.35 * pow(abs(sin(a * 3.0 + 0.4)), 24.0); vec3 o = tint * exp(-r * 3.6) * rays * 1.1 + vec3(1.0, 0.97, 0.9) * exp(-r * 17.0) * 1.7;
    o += tint.bgr * exp(-abs(d.y) * 75.0) * exp(-abs(d.x) * 2.1) * 0.75; o += hue(0.02 + (r - 0.33) * 5.5) * smoothstep(0.035, 0.0, abs(r - 0.36)) * 0.2;
    for (int i = 0; i < 6; i++) { float n = float(i); vec2 g = -s * (0.25 + n * 0.34); float size = 0.03 + 0.085 * chance(vec2(n, 4.0)); vec2 p = turn(0.5) * (q - g); vec2 b = abs(p); float hex = max(b.x * 0.866 + b.y * 0.5, b.y); float body = smoothstep(size, size * 0.92, hex) * (0.35 + 0.65 * smoothstep(size * 0.55, size, hex)); o += mix(tint, hue(n * 0.17 + 0.05), 0.55) * body * 0.2; }
    return shine(c, o * amt * 1.15);`,
  rainbow: `vec4 c = pic(u); float along = dot(q, dir) + 0.05 * sin(q.y * 2.0 + now * 0.3); vec3 o = vec3(0.0);
    for (int i = 0; i < 3; i++) { float n = float(i); float at_ = along - (n - 1.0) * 0.42 - 0.08 * sin(now * (0.3 + 0.12 * n) + n * 2.0); float w = 0.075 + 0.04 * n; float x = at_ / w; vec3 band = hue(0.78 - clamp(x * 0.5 + 0.5, 0.0, 1.0) * 0.78); o += band * smoothstep(1.0, 0.25, abs(x)) * (0.75 - 0.18 * n) * (0.45 + 0.75 * cloud(q * 1.2 + n * 7.0 + now * 0.08)); }
    float l = dot(raw(c), LUMA); return lit(c, o * amt * (0.55 + 0.75 * l) * 1.2);`,
  windowLight: `vec4 c = pic(u); vec3 s = raw(c); vec2 p = q - vec2(0.05 + 0.02 * sin(now * 0.3), 0.0); p.x += p.y * 0.42; p.y += p.x * 0.12; float z = mix(0.55, 1.5, siz); p /= z; float blur = 0.045;
    vec2 g = p * vec2(3.1, 2.0) + 0.5; vec2 id = floor(g); vec2 f = abs(fract(g) - 0.5); float pane = smoothstep(0.46, 0.46 - blur * 2.0, f.x) * smoothstep(0.46, 0.46 - blur * 1.6, f.y) * smoothstep(1.6, 1.45, abs(id.x)) * smoothstep(1.6, 1.45, abs(id.y));
    vec2 w = p + vec2(0.05 * sin(now * 0.9 + p.y * 3.0), 0.03 * sin(now * 0.7)); float leaf = smoothstep(0.42, 0.62, cloud(w * vec2(3.2, 5.2) + 3.0)); pane *= mix(1.0, 0.3, leaf);
    vec3 o = s * mix(vec3(1.0), mix(vec3(0.36, 0.37, 0.46), tint * 1.55, pane), amt); return paint(c, o + tint * pane * 0.07 * amt);`,
  clubLights: `vec4 c = pic(u); vec3 s = raw(c); vec2 far = 0.5 * sides(); vec3 o = vec3(0.0);
    for (int i = 0; i < 5; i++) { float n = float(i); vec2 from = vec2((n / 4.0 - 0.5) * 2.0 * far.x, -far.y - 0.12); float a = 1.571 + 0.62 * sin(now * (0.7 + 0.17 * n) + n * 1.9); vec2 d = q - from; float r = length(d); float off = abs(atan(d.y, d.x) - a); float beam = smoothstep(0.2, 0.0, off) * (0.35 + 0.65 * smoothstep(0.075, 0.0, off)); vec3 col = 0.15 + 0.95 * hue(n * 0.21 + now * 0.04 + 0.55);
      o += col * beam * exp(-r * 0.42) * (0.55 + 0.45 * cloud(q * 2.2 + vec2(now * 0.2, n))); }
    vec3 base = s * mix(1.0, 0.55, amt); return paint(c, base + (o * (0.35 + s * 1.25)) * amt);`,
  bokeh: `vec4 c = pic(u); vec3 o = vec3(0.0); vec2 far = 0.5 * sides();
    for (int i = 0; i < 26; i++) { float n = float(i); float r = mix(0.02, 0.15, siz) * (0.45 + 0.85 * chance(vec2(n, 1.0))); vec2 p = (vec2(chance(vec2(n, 2.0)), chance(vec2(n, 3.0))) * 2.0 - 1.0) * (far + r); p += vec2(sin(now * 0.22 + n), -fract(now * 0.03 * (0.5 + chance(vec2(n, 6.0))) )) * 0.1; float d = length(q - p) / r;
      float disc = smoothstep(1.0, 0.93, d) * (0.38 + 0.62 * smoothstep(0.55, 0.98, d)); vec3 col = mix(tint, hue(chance(vec2(n, 5.0))), 0.22); o += col * disc * (0.22 + 0.3 * chance(vec2(n, 7.0))) * (0.65 + 0.35 * sin(now * (0.8 + chance(vec2(n, 8.0))) + n * 2.0)); }
    return shine(c, o * amt * 1.25);`,
  neonEdges: `vec4 c = pic(u); float s = 0.0016 + 0.0035 * siz; float e = smoothstep(0.28, 1.25, slope(q, s).z); float wide = 0.0;
    for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996; wide += smoothstep(0.3, 1.4, slope(q + vec2(cos(a), sin(a)) * sqrt(float(i) + 1.0) * s * 2.4, s * 1.6).z); } wide /= 12.0;
    float pulse = 0.88 + 0.12 * sin(now * 3.0 + q.y * 5.0); vec3 two = mix(tint, tint.gbr + 0.12, smoothstep(-0.5, 0.5, sin(q.x * 2.2 + q.y * 1.4 + now * 0.8)));
    vec3 o = raw(c) * mix(1.0, 0.1, amt); return shine(paint(c, o), (two * (e * 1.1 + wide * 1.15) + vec3(1.0) * e * e * 0.55) * pulse * amt);`,

  // ---- Lens ----
  fisheye: `vec2 v = (u - 0.5) * sides(); float far = length(0.5 * sides()); float r = length(v) / far; float k = amt * 1.25; float bent = tan(r * k * 0.95) / tan(k * 0.95 + 0.0001); bent = mix(r, bent, step(0.01, amt)); float grow = mix(1.0, 0.92, amt);
    vec2 p = v / max(r, 0.0001) * bent * grow; float ca = 0.012 * amt * r * r; vec4 b = see(p); vec4 c = vec4(see(p * (1.0 + ca)).r, b.g, see(p * (1.0 - ca)).b, b.a); return paint(c, raw(c) * (1.0 - 0.6 * amt * smoothstep(0.6, 1.02, r)));`,
  miniature: `float band = mix(0.06, 0.3, siz); float d = max(0.0, abs(u.y - 0.55) - band) / 0.5; float r = d * 0.075 * amt; vec4 c = soft(u, r); vec3 s = raw(c); s = mix(vec3(dot(s, LUMA)), s, 1.0 + 0.55 * amt); s = (s - 0.5) * (1.0 + 0.16 * amt) + 0.5 + 0.02 * amt; return paint(c, s);`,
  portraitBlur: `float d = length(q * vec2(1.0, 0.82)); float clear = mix(0.12, 0.62, siz); float r = smoothstep(clear, clear + 0.45, d) * 0.055 * amt; return paint(soft(u, r), raw(soft(u, r)) * (1.0 - 0.18 * amt * smoothstep(clear, clear + 0.6, d)));`,
  zoomBlur: `vec4 sum = vec4(0.0); float all = 0.0; float j = chance(floor(u * 1500.0)); float d = 0.42 * amt * smoothstep(0.04, 0.6, length(q)); for (int i = 0; i < 44; i++) { float f = (float(i) + j) / 44.0; float w = 1.0 - f * 0.6; sum += pic(0.5 + (u - 0.5) * (1.0 - d * f)) * w; all += w; } return sum / all;`,
  spinBlur: `vec4 sum = vec4(0.0); float j = chance(floor(u * 1500.0)) - 0.5; float a = 0.42 * amt * smoothstep(0.03, 0.4, length(q)); for (int i = 0; i < 44; i++) { float f = (float(i) + 0.5 + j) / 44.0 - 0.5; sum += see(turn(a * f) * q); } return sum / 44.0;`,
  lensFringe: `float r = dot(q, q); vec4 sum = vec4(0.0); vec3 all = vec3(0.0); float a = 0.0; for (int i = 0; i < 18; i++) { float f = float(i) / 17.0; vec3 w = vec3(smoothstep(0.55, 0.0, f), smoothstep(0.5, 0.0, abs(f - 0.5)), smoothstep(0.45, 1.0, f)); vec4 c = see(q * (1.0 + (f - 0.5) * 0.24 * amt * (0.15 + r * 1.5))); sum.rgb += c.rgb * w; a = max(a, c.a); all += w; } return vec4(sum.rgb / all, a);`,
  prism: `vec4 c = pic(u); vec3 o = c.rgb; float clear = smoothstep(mix(0.5, 0.12, siz), mix(0.85, 0.45, siz), length(q)); float t = now * 0.35; vec3 sum = vec3(0.0); float a = c.a;
    for (int i = 0; i < 5; i++) { float n = float(i); float w = n * 1.2566 + t; vec2 d = vec2(cos(w), sin(w)) * (0.13 + 0.17 * amt); vec2 p = turn(0.18 * sin(w)) * q * 0.94 + d; vec4 r = see(p + d * 0.07); vec4 g = see(p); vec4 b = see(p - d * 0.07); vec3 col = mix(vec3(1.0), 0.45 + hue(n * 0.2 + t * 0.2), 0.55); sum += vec3(r.r, g.g, b.b) * col * 0.29; a = max(a, g.a * clear); }
    return vec4(mix(o, clamp(c.rgb * 0.22 + sum * 0.98, 0.0, 1.0), clear * amt * 1.05 > 1.0 ? 1.0 : clear * min(1.0, amt * 1.4)), a);`,
  kaleidoscope: `float n = floor(mix(12.0, 4.0, siz) + 0.5); float r = length(q); float a = atan(q.y, q.x) + now * 0.12; float seg = 2.0 * PI / n; a = abs(mod(a, seg) - seg * 0.5); vec2 p = vec2(cos(a), sin(a)) * r; p = turn(now * 0.08) * p * 0.85 + vec2(0.08 * sin(now * 0.3), 0.1 * cos(now * 0.23)); return mix(pic(u), see(p), step(0.02, amt) * smoothstep(0.0, 0.35, amt));`,
  mirror: `float d = dot(q, dir); vec2 p = q - dir * (d - abs(d)); p = mix(q, p, step(0.02, amt)); return see(p);`,

  // ---- Glass and water ----
  flutedGlass: `float n = mix(42.0, 7.0, siz); float x = dot(q, dir) * n; float f = fract(x) - 0.5; float bend = f * abs(f) * 4.0; float push = bend / n * 2.3 * amt; vec2 p = q + dir * push; float s = 0.55 / n * amt; vec4 c = vec4(0.0); for (int i = 0; i < 10; i++) { float k = float(i) / 9.0 - 0.5; c += see(p + dir * k * s + vec2(-dir.y, dir.x) * k * 0.004); } c /= 10.0;
    float ca = 0.12 / n * amt; c.r = mix(c.r, see(p + dir * ca).r, 0.5); c.b = mix(c.b, see(p - dir * ca).b, 0.5); float edge = smoothstep(0.4, 0.5, abs(f)); vec3 o = raw(c) * (1.0 - 0.26 * edge * amt) + (smoothstep(0.12, 0.0, abs(f + 0.27)) * 0.11 - 0.03) * amt; return paint(c, o);`,
  glassBlocks: `float n = mix(16.0, 3.5, siz); vec2 g = q * n; vec2 f = fract(g) - 0.5; vec2 id = floor(g); vec2 e = smoothstep(vec2(0.3), vec2(0.5), abs(f)); vec2 push = -f * (0.75 + 0.5 * dot(f, f)) * amt * 1.25 + sign(f) * e * 0.4 * amt + (vec2(chance(id), chance(id + 4.0)) - 0.5) * 0.35 * amt; vec2 p = q + push / n; vec4 c = vec4(see(p + push * 0.03 / n).r, see(p).ga, see(p - push * 0.03 / n).b).xywz;
    float line = max(smoothstep(0.465, 0.49, abs(f.x)), smoothstep(0.465, 0.49, abs(f.y))); vec3 s = raw(c); s *= 1.0 - 0.45 * line * amt; s += (smoothstep(0.06, 0.0, abs(f.x + 0.42)) + smoothstep(0.06, 0.0, abs(f.y + 0.42))) * 0.16 * amt; return paint(c, s);`,
  frostedGlass: `vec4 sum = vec4(0.0); vec2 p = q; vec2 rough = vec2(hum(q * 95.0), hum(q * 95.0 + 40.0)) - 0.5; float r = 0.05 * amt; for (int i = 0; i < 30; i++) { float n = float(i); float a = n * 2.39996 + chance(floor(q * 700.0)) * 6.28; sum += see(p + rough * 0.05 * amt + vec2(cos(a), sin(a)) * sqrt((n + 0.5) / 30.0) * r); } vec4 c = mix(sum / 30.0, blurred(u, 0.04 * amt), 0.4 * amt); vec3 s = raw(c); s = mix(s, s * 0.88 + 0.12, amt); s += (rough.x + rough.y) * 0.05 * amt; return paint(c, s);`,
  brokenGlass: {
    tools: `vec3 shard(vec2 p) {
      vec2 i = floor(p); vec2 f = fract(p); float one = 9.0; float two = 9.0; vec2 who = i;
      for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec2 n = vec2(float(x), float(y)); float l = length(n + 0.15 + 0.7 * vec2(chance(i + n), chance(i + n + 31.7)) - f); if (l < one) { two = one; one = l; who = i + n; } else if (l < two) two = l; }
      return vec3(who, two - one); }
    `,
    body: `float n = mix(4.6, 1.7, siz); vec2 d = q - vec2(0.12, -0.1); float r = length(d); vec2 bent = d / max(r, 0.0001) * log(r * 9.0 + 1.0) * n; bent += (vec2(hum(q * 3.0), hum(q * 3.0 + 30.0)) - 0.5) * 0.5; vec3 v = shard(bent + 20.0); vec2 id = v.xy; vec2 push = (vec2(chance(id + 3.0), chance(id + 17.0)) - 0.5) * 0.2 * amt; vec2 w = turn((chance(id + 8.0) - 0.5) * 0.32 * amt) * q + push; vec4 b = see(w); vec4 c = vec4(see(w * 1.008).r, b.g, see(w * 0.992).b, b.a);
    vec3 s = raw(c) * (1.0 + (chance(id + 6.0) - 0.5) * 0.45 * amt); float per = (r + 0.111) / n; float gap = v.z * 0.5 * per; float a = atan(d.y, d.x); float k = 11.0; float ray = (a / (2.0 * PI) + 0.5) * k + 0.4 * hum(vec2(r * 9.0, 3.0)); float at_ = 0.2 + 0.6 * chance(vec2(floor(ray), 5.0)); float reach = 0.12 + 0.55 * chance(vec2(floor(ray), 8.0)); gap = min(gap, abs(fract(ray) - at_) * r * 2.0 * PI / k + smoothstep(reach * 0.5, reach, r) * 0.01);
    float line = smoothstep(0.0026, 0.0005, gap); float shade = smoothstep(0.016, 0.0, gap); s = s * (1.0 - 0.42 * shade * amt) + line * 0.7 * amt + smoothstep(0.022, 0.0, r) * 0.4 * amt; return paint(c, s);`,
  },
  rainGlass: {
    tools: `vec3 drops(vec2 q, float n, float t) {
      vec2 g = q * vec2(n, n * 0.42); float col = floor(g.x); g.y += chance(vec2(col, 3.0)) * 7.0 - t * (0.16 + 0.12 * chance(vec2(col, 5.0))); vec2 id = vec2(col, floor(g.y)); vec2 f = fract(g) - 0.5; float h = chance(id + 0.7); if (h < 0.35) return vec3(0.0);
      float life = fract(t * (0.22 + 0.2 * h) + h * 7.0); float y = -0.34 + 0.68 * (life < 0.7 ? life / 0.7 * 0.25 : 0.25 + 0.75 * smoothstep(0.7, 1.0, life)); float x = (chance(id + 4.0) - 0.5) * 0.55; x += 0.05 * sin(f.y * 14.0 + h * 9.0);
      vec2 d = (f - vec2(x, y)) * vec2(1.0, 2.38); float r = 0.13 + 0.09 * h; float m = smoothstep(r, r * 0.7, length(d * vec2(1.0, d.y < 0.0 ? 0.72 : 1.0))); float up = step(f.y, y) * smoothstep(-0.5, y, f.y); float trail = smoothstep(r * 0.62, r * 0.35, abs(f.x - x)) * up; float bead = smoothstep(0.32, 0.18, length(vec2((f.x - x) / r * 0.7, fract(g.y * 7.0) - 0.5))) * up;
      return vec3(d / r * m + vec2((f.x - x) / r, fract(g.y * 7.0) - 0.5) * bead * 0.8 * (1.0 - m), max(m, max(bead * 0.95, trail * 0.55))); }
    vec3 still(vec2 q, float n, float t) { vec2 g = q * n; vec2 id = floor(g); vec2 f = fract(g) - 0.5; float h = chance(id + 2.3); vec2 d = f - (vec2(chance(id), chance(id + 9.0)) - 0.5) * 0.6; float r = 0.1 + 0.2 * h; float on = smoothstep(0.0, 0.15, fract(t * 0.07 + h)) * smoothstep(1.0, 0.75, fract(t * 0.07 + h)) * step(0.45, h); float m = smoothstep(r, r * 0.65, length(d)) * on; return vec3(d / r * m, m); }
    `,
    body: `float n = mix(13.0, 4.0, siz); vec3 a = drops(q, n, now); vec3 b = drops(q * 1.0 + 3.7, n * 1.9, now * 1.15); vec3 s = still(q, n * 4.2, now); vec3 w = a; if (b.z > w.z) w = b; if (s.z > w.z) w = s; float k = min(1.0, amt * 1.25);
    vec4 mist = blurred(u, 0.045 * k); vec3 m = raw(mist) * 0.9 + 0.055 * k; vec4 clear = pic(u); vec4 lens = see(q - w.xy * 0.085); vec3 o = mix(raw(clear), m, k); vec3 inside_ = raw(lens) * (1.0 - 0.45 * smoothstep(0.55, 1.0, length(w.xy))) + smoothstep(0.34, 0.12, length(w.xy - vec2(-0.35, -0.4))) * 0.4; o = mix(o, inside_, w.z * k); return paint(clear, o);`,
  },
  ripples: `vec2 push = vec2(0.0); float light = 0.0; float n = mix(60.0, 18.0, siz); for (int i = 0; i < 4; i++) { float k = float(i); float life = fract(now * 0.28 + k * 0.25); float seed = floor(now * 0.28 + k * 0.25) * 4.0 + k; vec2 c = (vec2(chance(vec2(seed, 1.0)), chance(vec2(seed, 2.0))) - 0.5) * sides() * 0.8; vec2 d = q - c; float r = length(d); float front = life * 1.15; float wave = sin((r - front) * n) * exp(-pow((r - front) * 5.5, 2.0)) * (1.0 - life) * smoothstep(0.0, 0.08, life); push += d / max(r, 0.001) * wave; light += wave; }
    vec4 c = see(q + push * 0.055 * amt); return paint(c, raw(c) + light * 0.26 * amt);`,
  underwater: `vec2 w = vec2(sin(q.y * 7.0 + now * 1.3) + 0.6 * sin(q.y * 15.0 - now * 1.7), cos(q.x * 6.0 + now * 1.1)) * 0.011 * amt; vec4 c = see(q + w); vec3 s = raw(c); float deep = smoothstep(0.0, 1.0, u.y);
    vec2 p = q * 4.5; float ca = 0.0; for (int i = 0; i < 3; i++) { float n = float(i); p += vec2(sin(p.y * 1.3 + now * 0.8 + n), cos(p.x * 1.4 - now * 0.7 + n * 2.0)) * 0.75; ca += abs(sin(p.x + p.y * 0.6)); } ca = pow(1.0 - clamp(ca / 3.0, 0.0, 1.0), 2.6) * 3.4;
    vec3 o = s * mix(vec3(1.0), vec3(0.5, 0.95, 1.08), amt); o = mix(o, tint * (0.35 + dot(s, LUMA)), 0.42 * amt); o += vec3(0.65, 1.0, 0.98) * ca * 0.4 * amt * (1.1 - 0.6 * deep); float a = atan(q.x + 0.15, q.y + 1.5); o += vec3(0.5, 0.9, 1.0) * pow(hum(vec2(a * 26.0, now * 0.5)), 3.0) * 0.34 * (1.0 - deep) * amt; return paint(c, o * mix(1.0, 1.08 - 0.42 * deep, amt));`,
  heatHaze: `float rise = now * 0.75; vec2 n = vec2(cloud(vec2(q.x * 7.0, q.y * 4.0 + rise)), cloud(vec2(q.x * 7.0 + 20.0, q.y * 4.5 + rise * 1.3))) - 0.5; float k = 0.35 + 0.65 * smoothstep(0.1, 1.0, u.y); vec2 p = q + n * vec2(0.05, 0.03) * amt * k; vec4 c = mix(see(p), see(p + n.yx * 0.012 * amt), 0.5); return paint(c, raw(c) * mix(vec3(1.0), vec3(1.05, 1.0, 0.93), amt));`,
  liquid: `float z = mix(5.0, 1.4, siz); vec2 p = q * z; for (int i = 1; i < 5; i++) { float n = float(i); p += 0.55 / n * vec2(sin(n * p.y * 1.4 + now * 0.6 + n), cos(n * p.x * 1.3 + now * 0.5 + n * 2.0)); } vec2 d = (p - q * z) / z; vec4 c = see(q + d * 0.42 * amt); float g = sin(p.x * 2.2 + p.y * 1.7); return paint(c, raw(c) + pow(max(0.0, g), 2.5) * 0.13 * amt - pow(max(0.0, -g), 2.0) * 0.1 * amt);`,
  swirl: `float r = length(q); float a = 5.2 * amt * pow(max(0.0, 1.0 - r / 0.72), 2.0); return see(turn(a) * q);`,

  // ---- Print and art ----
  comicDots: restyle(`float n = mix(120.0, 32.0, siz); vec4 c = pic(u); vec4 k = brushed(q, 0.008); vec3 s = raw(k); s = mix(vec3(dot(s, LUMA)), s, 1.75); vec2 g = turn(0.45) * q * n; vec3 cell = raw(see(turn(-0.45) * (floor(g) + 0.5) / n)); float l = dot(cell, LUMA); vec3 flat_ = steps(clamp(s * 1.12 + 0.06, 0.0, 1.0), 3.0); float dot_ = dots(q, n, 0.45, smoothstep(0.78, 0.12, l) * 0.62); vec3 o = mix(min(flat_ + 0.13, 1.0), flat_ * 0.45, dot_); o = mix(o, vec3(0.07, 0.06, 0.13), smoothstep(0.24, 0.12, dot(raw(k), LUMA)) * 0.88); float ink = smoothstep(0.7, 1.3, slope(q, 0.0032).z); return paint(c, mix(o, vec3(0.05, 0.04, 0.08), ink));`),
  cmyk: restyle(`float n = mix(190.0, 42.0, siz); vec4 c = pic(u); vec3 o = vec3(0.98, 0.965, 0.93); vec3 e; float k;
    e = 1.0 - raw(see(q)); k = min(e.r, min(e.g, e.b)); float cy = dots(q, n, 0.262, (e.r - k * 0.7) * 0.95); float ma = dots(q + 0.003, n, 1.309, (e.g - k * 0.7) * 0.95); float ye = dots(q - vec2(0.002, 0.003), n, 0.0, (e.b - k * 0.7) * 0.95); float bl = dots(q, n, 0.785, pow(k, 1.7) * 0.9);
    o *= mix(vec3(1.0), vec3(0.0, 0.62, 0.88), cy); o *= mix(vec3(1.0), vec3(0.9, 0.05, 0.5), ma); o *= mix(vec3(1.0), vec3(1.0, 0.89, 0.05), ye); o *= mix(vec3(1.0), vec3(0.13), bl); return paint(c, o);`),
  riso: restyle(`vec4 c = pic(u); vec3 a = raw(see(q + vec2(0.006, -0.004))); vec3 b = raw(see(q - vec2(0.005, 0.0))); vec3 paper = vec3(0.965, 0.945, 0.9) - 0.035 * hum(q * 260.0); float t1 = cloud(q * 5.0) * 0.16 + hum(q * 480.0) * 0.36; float t2 = hum(q * 460.0 + 30.0) * 0.36;
    float ink = smoothstep(0.1, 0.85, 1.0 - dot(a, vec3(0.15, 0.6, 0.25)) + (t1 - 0.25) * 0.55); float dark = smoothstep(0.42, 0.95, 1.0 - dot(b, vec3(0.6, 0.3, 0.1)) + (t2 - 0.18) * 0.6); vec3 second = vec3(0.05, 0.28, 0.48); vec3 o = paper * mix(vec3(1.0), tint, ink * 0.95); o *= mix(vec3(1.0), second, dark * 0.95); return paint(c, o);`),
  newsprint: restyle(`float n = mix(180.0, 48.0, siz); vec4 c = pic(u); vec2 g = turn(0.785) * q * n; float l = dot(raw(see(turn(-0.785) * (floor(g) + 0.5) / n)), LUMA); l = smoothstep(0.03, 0.93, l); float ink = dots(q, n, 0.785, 1.0 - l); ink *= 0.86 + 0.14 * hum(q * 380.0); vec3 paper = vec3(0.89, 0.86, 0.78) - 0.07 * cloud(q * 3.0) - 0.05 * hum(q * vec2(240.0, 60.0)); return paint(c, mix(paper, vec3(0.1, 0.095, 0.1), ink));`),
  engraving: restyle(`float n = mix(150.0, 44.0, siz); vec4 c = pic(u); float l = smoothstep(0.02, 0.95, dot(raw(mix(c, blurred(u, 0.01), 0.45)), LUMA)); vec2 w = q + vec2(0.0, 0.035 * sin(q.x * 9.0)) + (l - 0.5) * 0.035; float a = abs(fract(w.y * n) - 0.5) * 2.0; float ink = smoothstep(l * 1.12 - 0.17, l * 1.12 + 0.17, 1.0 - a + 0.04) ; ink = mix(1.0, ink, step(0.0, 1.0)); float b = abs(fract((w.x * 0.8 + w.y * 0.6) * n) - 0.5) * 2.0; float cross_ = smoothstep(0.17, -0.17, b - (0.42 - l) * 2.2); ink = max(ink * smoothstep(1.0, 0.84, l), cross_); vec3 paper = vec3(0.95, 0.94, 0.87) - 0.035 * hum(q * 200.0); return paint(c, mix(paper, tint, ink));`),
  popArt: restyle(`vec2 g = floor(u * 2.0); vec2 p = fract(u * 2.0); vec4 c = pic(p); float l = smoothstep(0.08, 0.9, dot(raw(mix(c, little(p), 0.25)), LUMA)); float id = g.x + g.y * 2.0; vec3 a; vec3 b; vec3 d; vec3 e;
    if (id < 0.5) { a = vec3(0.1, 0.05, 0.35); b = vec3(0.93, 0.13, 0.47); d = vec3(1.0, 0.55, 0.12); e = vec3(1.0, 0.92, 0.25); } else if (id < 1.5) { a = vec3(0.35, 0.02, 0.2); b = vec3(0.0, 0.6, 0.65); d = vec3(0.5, 0.88, 0.75); e = vec3(1.0, 0.83, 0.85); } else if (id < 2.5) { a = vec3(0.02, 0.2, 0.22); b = vec3(0.98, 0.38, 0.1); d = vec3(1.0, 0.75, 0.2); e = vec3(0.7, 0.95, 0.98); } else { a = vec3(0.12, 0.08, 0.1); b = vec3(0.35, 0.2, 0.75); d = vec3(0.98, 0.42, 0.65); e = vec3(0.8, 0.98, 0.35); }
    float s = 0.018; vec3 o = mix(a, b, smoothstep(0.24 - s, 0.24 + s, l)); o = mix(o, d, smoothstep(0.46 - s, 0.46 + s, l)); o = mix(o, e, smoothstep(0.68 - s, 0.68 + s, l)); return paint(c, o);`),
  duotone: restyle(`vec4 c = pic(u); float l = smoothstep(0.03, 0.93, dot(raw(c), LUMA)); vec3 deep = mix(vec3(0.07, 0.03, 0.22), tint.brg * 0.35, 0.35); vec3 o = mix(deep, tint, smoothstep(0.0, 0.78, l)); o = mix(o, mix(tint, vec3(1.0, 0.98, 0.93), 0.82), smoothstep(0.68, 1.0, l)); return paint(c, o);`),
  poster: restyle(`vec4 c = pic(u); vec4 k = brushed(q, 0.014); float l = smoothstep(0.05, 0.9, dot(raw(k), LUMA)) + (cloud(q * 9.0) - 0.5) * 0.05; float s = 0.014; vec3 ink = vec3(0.08, 0.13, 0.22); vec3 paper = vec3(0.96, 0.9, 0.76); vec3 o = mix(ink, tint, smoothstep(0.3 - s, 0.3 + s, l)); float line = smoothstep(0.32, 0.18, abs(fract(q.y * 70.0) - 0.5)); o = mix(o, mix(tint, paper, line), smoothstep(0.5 - s, 0.5 + s, l)); o = mix(o, paper, smoothstep(0.64 - s, 0.64 + s, l)); o *= 0.94 + 0.09 * hum(q * 190.0); return paint(c, o);`),
  pencil: restyle(`float t = floor(now * 7.0); vec4 c = pic(u); vec2 w = q + (vec2(hum(q * 26.0 + t), hum(q * 26.0 + t + 30.0)) - 0.5) * 0.006; float s = 0.0014 + 0.0035 * siz; float line = smoothstep(0.16, 0.85, slope(w, s).z); float l = dot(raw(see(w)), LUMA); float n = 0.35 + 0.65 * hum(q * 420.0);
    float h1 = smoothstep(0.55, 0.15, abs(fract(dot(w, vec2(0.76, 0.65)) * 95.0 + 0.6 * hum(q * 13.0)) - 0.5) * 2.0) * smoothstep(0.62, 0.28, l); float h2 = smoothstep(0.55, 0.15, abs(fract(dot(w, vec2(0.95, -0.3)) * 105.0) - 0.5) * 2.0) * smoothstep(0.36, 0.1, l); float ink = clamp(line * 0.95 + (h1 * 0.5 + h2 * 0.5) * n + smoothstep(0.5, 0.0, l) * 0.22, 0.0, 1.0); vec3 paper = vec3(0.97, 0.96, 0.93) - 0.045 * hum(q * 240.0); return paint(c, mix(paper, vec3(0.15, 0.15, 0.18), ink * (0.72 + 0.28 * n)));`),
  oil: restyle(`vec4 c = brushed(q, 0.006 + 0.02 * siz); vec4 k = brushed(q + vec2(0.0015, 0.0015), 0.006 + 0.02 * siz); vec3 s = raw(c); s = mix(vec3(dot(s, LUMA)), s, 1.28); vec3 e = slope(q, 0.006); float a = atan(e.y, e.x) + 1.57; vec2 d = vec2(cos(a), sin(a)); float hair = hum(vec2(dot(q, d) * 30.0, dot(q, vec2(-d.y, d.x)) * 300.0)) - 0.5; float bump_ = (dot(s, LUMA) - dot(raw(k), LUMA)) * 3.2; return paint(c, s * (1.0 + hair * 0.26 * smoothstep(0.03, 0.3, e.z)) + bump_ * 0.55 + 0.01);`),
  watercolour: restyle(`vec2 w = q + (vec2(cloud(q * 7.0), cloud(q * 7.0 + 20.0)) - 0.5) * 0.022; vec4 c = brushed(w, 0.009 + 0.018 * siz); vec4 b = blurred(unmid(w), 0.03); vec3 s = raw(mix(c, b, 0.18)); s = mix(vec3(dot(s, LUMA)), s, 1.35); float rough = cloud(q * 4.0); float fibre = hum(q * 210.0) * 0.6 + hum(q * 420.0) * 0.4; vec3 paper = vec3(0.985, 0.975, 0.95); vec3 o = mix(paper, paper * pow(s + 0.06, vec3(0.72)), 0.9 - 0.22 * rough); float rim = smoothstep(0.1, 0.7, slope(w, 0.007).z); o *= 1.0 - rim * 0.2; o *= 0.93 + 0.1 * fibre;
    vec2 e = 0.5 - abs(u - 0.5); float edge = min(e.x * sides().x, e.y * sides().y); o = mix(paper * (0.95 + 0.06 * fibre), o, mix(1.0, smoothstep(0.012, 0.05, edge + (cloud(q * 6.0) - 0.5) * 0.06), whole)); return paint(c, o);`),
  cartoon: restyle(`float s = 0.0016 + 0.003 * siz; vec4 c = brushed(q, 0.007 + 0.014 * siz); vec3 k = raw(c); float l = dot(k, LUMA); float step_ = 5.0; float f = l * step_; float st = (floor(f) + smoothstep(0.42, 0.58, fract(f))) / step_; vec3 o = k * (st + 0.07) / max(l, 0.04); o = mix(vec3(dot(o, LUMA)), o, 1.55); float ink = smoothstep(0.42, 0.95, slope(q, s).z); return paint(c, mix(o, vec3(0.05, 0.04, 0.07), ink));`),
  stainedGlass: restyle(`float n = mix(26.0, 6.0, siz); vec3 v = cells(q * n); vec4 c = see(v.xy / n); vec3 s = raw(mix(c, little(unmid(v.xy / n)), 0.35)); s = mix(vec3(dot(s, LUMA)), s, 2.0) * 1.2 + 0.03; vec2 d = (q * n - v.xy); s *= 0.82 + 0.34 * hum(q * 24.0 + v.xy) + 0.22 * dot(d, vec2(-0.6, -0.8)); float lead = smoothstep(0.11, 0.055, v.z); vec3 o = mix(s, vec3(0.055, 0.055, 0.065) + 0.17 * smoothstep(0.05, 0.0, abs(v.z - 0.035)), lead); return paint(vec4(1.0, 1.0, 1.0, pic(u).a), o);`),
  crossStitch: restyle(`float n = mix(120.0, 32.0, siz); vec2 g = floor(q * n); vec2 f = fract(q * n) - 0.5; vec4 c = see((g + 0.5) / n); vec3 s = raw(c); s = mix(vec3(dot(s, LUMA)), s, 1.3) * 1.1 + 0.05; float a = abs(f.x - f.y); float b = abs(f.x + f.y); float ends = smoothstep(0.5, 0.42, max(abs(f.x), abs(f.y))); float one = smoothstep(0.36, 0.24, a) * ends; float two = smoothstep(0.36, 0.24, b) * ends; vec3 cloth = mix(vec3(0.86, 0.83, 0.76), s, 0.55) * 0.62; vec3 o = mix(cloth, s * (0.8 - a * 0.7), one); o = mix(o, s * (1.16 - b * 1.5) * (0.94 + 0.1 * sin((f.x - f.y) * 30.0)), two); return paint(c, o);`),
  blueprint: restyle(`vec4 c = pic(u); float e = smoothstep(0.18, 0.95, slope(q, 0.0022).z); float l = dot(raw(c), LUMA); vec2 g = abs(fract(q * 10.0) - 0.5); vec2 m = abs(fract(q * 50.0) - 0.5); float grid = smoothstep(0.012, 0.004, 0.5 - max(g.x, g.y)) * 0.32 + smoothstep(0.05, 0.02, 0.5 - max(m.x, m.y)) * 0.09; float hatch = smoothstep(0.3, 0.1, abs(fract((q.x + q.y) * 75.0) - 0.5) * 2.0) * smoothstep(0.35, 0.12, l) * 0.22; vec3 o = tint * (0.82 + 0.25 * cloud(q * 2.0)) + tint * l * 0.35; o = mix(o, vec3(0.93, 0.97, 1.0), clamp(e + grid + hatch, 0.0, 1.0)); return paint(c, o);`),

  // ---- Weather ----
  rain: `vec4 c = pic(u); vec3 s = raw(c); vec2 fall = dir; vec2 side_ = vec2(-dir.y, dir.x); float o = 0.0; for (int i = 0; i < 5; i++) { float n = float(i); float z = 11.0 + n * 9.0; vec2 p = vec2(dot(q, side_), dot(q, fall)); vec2 g = vec2(p.x * z * 1.6, p.y * z * 0.13 - now * (2.6 - n * 0.22)); float col = floor(g.x); g.y += chance(vec2(col, n)) * 9.0; vec2 id = vec2(col, floor(g.y)); vec2 f = fract(g); float h = chance(id + n * 13.0); float x = abs(f.x - 0.2 - 0.6 * chance(id + 5.0)); float len = 0.25 + 0.35 * h; o += smoothstep(0.075, 0.0, x) * smoothstep(0.0, len, f.y) * smoothstep(len + 0.08, len, f.y) * step(0.5, h) * (0.75 - n * 0.09); }
    vec3 b = mix(s, mix(vec3(dot(s, LUMA)), s, 0.55) * vec3(0.78, 0.86, 0.96), amt); float mist = smoothstep(0.55, 1.0, u.y) * cloud(q * 3.0 + vec2(now * 0.5, 0.0)) * 0.24; return paint(c, b + (vec3(0.78, 0.86, 0.95) * o * 0.75 + mist) * amt);`,
  snowfall: `vec4 c = pic(u); float o = 0.0; for (int i = 0; i < 7; i++) { float n = float(i); float z = mix(15.0, 5.0, siz) * (0.55 + n * 0.42); vec2 g = q * z; g.y -= now * (1.05 + 0.12 * n); g.x += sin(now * 0.45 + n * 2.0 + q.y * 1.5) * 0.45 + now * 0.12; vec2 id = floor(g); vec2 f = fract(g) - 0.5; float h = chance(id + n * 19.0); vec2 p = (vec2(chance(id + 3.0), chance(id + 8.0)) - 0.5) * 0.55; float r = 0.055 + 0.085 * h; float soft_ = n < 1.5 ? 0.12 : 0.045; o += smoothstep(r + soft_, r - soft_ * 0.6, length(f - p)) * step(0.42, h) * (n < 1.5 ? 0.6 : 0.95 - n * 0.06); }
    vec3 s = raw(c); s = mix(s, mix(vec3(dot(s, LUMA)), s, 0.78) * vec3(0.95, 0.99, 1.06) + 0.025, amt); return lit(paint(c, s), vec3(0.97, 0.985, 1.0) * min(o, 1.0) * min(1.0, amt * 1.25));`,
  fog: `vec4 c = pic(u); float a = cloud(q * vec2(1.3, 2.4) + vec2(now * 0.13, 0.0)); float b = cloud(q * vec2(2.3, 4.2) + vec2(now * 0.21, now * 0.03) + 6.0); float low = smoothstep(-0.1, 0.95, u.y); float d = clamp((a * 0.95 + b * 0.6 - 0.42) * (0.35 + 1.05 * low), 0.0, 1.0); d = smoothstep(0.0, 0.85, d) * amt * 1.15; vec3 s = mix(raw(c), raw(blurred(u, 0.02)), min(1.0, d)); return paint(c, mix(s, tint, clamp(d, 0.0, 0.94)));`,
  storm: `vec4 c = pic(u); vec3 s = raw(c); vec3 b = mix(vec3(dot(s, LUMA)), s, 0.45) * vec3(0.42, 0.5, 0.68); float beat = now * 0.42; float n = floor(beat); float k = fract(beat); float flash = (exp(-k * 9.0) + 0.65 * exp(-abs(k - 0.17) * 26.0)) * step(0.3, chance(vec2(n, 2.0)));
    float bx = (chance(vec2(n, 5.0)) - 0.5) * sides().x * 0.7; float y = q.y + 0.5 * sides().y; float x = bx + (hum(vec2(y * 6.0, n)) - 0.5) * 0.3 + (hum(vec2(y * 24.0, n + 3.0)) - 0.5) * 0.07; float end = sides().y * (0.42 + 0.2 * chance(vec2(n, 9.0))); float d = abs(q.x - x); float bolt = (smoothstep(0.005, 0.001, d) + 0.35 * exp(-d * 26.0)) * smoothstep(end, end - 0.1, y); float split = bx + 0.02 + (y - 0.25) * 0.65 + (hum(vec2(y * 17.0, n + 7.0)) - 0.5) * 0.12; float d2 = abs(q.x - split); bolt += (smoothstep(0.0035, 0.001, d2) + 0.2 * exp(-d2 * 34.0)) * step(0.25, y) * smoothstep(end * 0.95, end * 0.7, y) * 0.75;
    float o = 0.0; for (int i = 0; i < 4; i++) { float m = float(i); float z = 13.0 + m * 9.0; vec2 g = vec2((q.x + q.y * 0.2) * z * 1.6, q.y * z * 0.13 - now * 2.7); float col = floor(g.x); g.y += chance(vec2(col, m)) * 9.0; vec2 f = fract(g); float h = chance(vec2(col, floor(g.y)) + m * 13.0); o += smoothstep(0.09, 0.0, abs(f.x - 0.5)) * smoothstep(0.0, 0.4, f.y) * smoothstep(0.48, 0.4, f.y) * step(0.5, h) * 0.45; }
    b = b * (1.0 + flash * 1.5) + vec3(0.12, 0.14, 0.2) * flash * cloud(q * 2.0 + n) ; b += vec3(0.7, 0.8, 0.95) * o * (0.45 + flash); b += vec3(0.88, 0.92, 1.0) * bolt * min(1.0, flash * 1.8); return paint(c, mix(s, b, amt));`,
  embers: `vec4 c = pic(u); vec3 o = vec3(0.0); for (int i = 0; i < 6; i++) { float n = float(i); float z = mix(15.0, 5.5, siz) * (0.6 + n * 0.4); vec2 g = q * z; g.y += now * (1.25 + 0.2 * n); g.x += sin(now * 0.8 + n + g.y * 0.8) * 0.4; vec2 id = floor(g); vec2 f = fract(g) - 0.5; float h = chance(id + n * 23.0); vec2 p = (vec2(chance(id + 3.0), chance(id + 8.0)) - 0.5) * 0.6; vec2 d = turn(h * 3.0 + now) * (f - p); d.x *= 1.9; float l = length(d); float r = 0.03 + 0.06 * h; float tw = 0.55 + 0.45 * sin(now * (4.0 + 5.0 * h) + h * 40.0); float on = step(0.62, h) * tw; o += (tint * exp(-l / r * 0.75) * 1.15 + vec3(1.0, 0.85, 0.5) * smoothstep(r * 0.8, r * 0.25, l)) * on; }
    float heat = smoothstep(0.35, 1.05, u.y) * (0.5 + 0.5 * cloud(q * 2.0 + vec2(0.0, now * 0.6))); vec3 s = raw(c); s = mix(s, s * vec3(0.92, 0.78, 0.7), amt); return lit(paint(c, s), (o + tint * heat * 0.42) * amt * 1.15);`,
  goldDust: `vec4 c = pic(u); vec3 o = vec3(0.0); for (int i = 0; i < 6; i++) { float n = float(i); float z = mix(19.0, 6.0, siz) * (0.55 + n * 0.42); vec2 g = q * z; g += vec2(sin(now * 0.22 + n * 1.7) * 0.8 + now * 0.07, -now * 0.12 + cos(now * 0.19 + n) * 0.5); vec2 id = floor(g); vec2 f = fract(g) - 0.5; float h = chance(id + n * 29.0); vec2 p = (vec2(chance(id + 3.0), chance(id + 8.0)) - 0.5) * 0.6; float l = length(f - p); float r = 0.028 + 0.075 * h * h; float tw = pow(0.5 + 0.5 * sin(now * (1.2 + 2.5 * h) + h * 50.0), 2.0); float big = n < 0.5 ? 1.0 : 0.0; float disc = smoothstep(r * 2.6, r * 2.1, l) * 0.32 * big; o += (tint * exp(-l / r) * 1.2 + vec3(1.0, 0.97, 0.88) * smoothstep(r * 0.55, 0.0, l) * 0.9) * tw * step(0.5, h) * (1.0 - big) + tint * disc * tw * step(0.6, h); }
    return shine(c, (o + tint * 0.07 * cloud(q * 1.5 + now * 0.1)) * amt * 1.15);`,
  frost: `vec4 c = pic(u); vec2 e = 0.5 - abs(u - 0.5); float edge = min(e.x * sides().x, e.y * sides().y); float grow = cloud(q * 3.2) * 0.6 + cloud(q * 9.0) * 0.4; float k = smoothstep(0.06 + 0.4 * amt, 0.0, edge + (0.5 - grow) * 0.36); float fern = 0.0;
    for (int i = 0; i < 3; i++) { float n = float(i); vec3 v = cells(q * (5.0 + n * 6.0) + n * 5.0); vec2 d = q * (5.0 + n * 6.0) + n * 5.0 - v.xy; float a = atan(d.y, d.x) + sin(v.x * 1.7 + v.y * 2.3) * 3.0; float r = length(d); float arm = abs(mod(a, 1.0472) - 0.5236); float spine = smoothstep(0.05, 0.0, arm * r); float barb = smoothstep(0.35, 0.0, abs(fract((r - arm * r * 0.9) * 11.0) - 0.5)) * smoothstep(0.45, 0.1, arm); fern = max(fern, max(spine, barb * 0.75) * smoothstep(0.85, 0.2, r) * (1.0 - n * 0.15)); }
    vec2 push = (vec2(hum(q * 34.0), hum(q * 34.0 + 50.0)) - 0.5) * 0.045 * k; vec4 b = mix(see(q + push), blurred(u, 0.035), min(1.0, k * 1.3) * 0.8); vec3 o = raw(b) * mix(vec3(1.0), vec3(0.88, 0.97, 1.05), amt); vec3 ice = vec3(0.86, 0.94, 1.0) * (0.78 + 0.25 * fern + 0.1 * hum(q * 260.0)); return paint(c, mix(o, ice, clamp(k * (0.38 + 0.55 * fern), 0.0, 0.94)));`,

  // ---- Movement ----
  handShake: `float t = now * 1.35; vec2 d = vec2(hum(vec2(t, 1.0)) + 0.4 * hum(vec2(t * 2.7, 5.0)) - 0.7, hum(vec2(t, 9.0)) + 0.4 * hum(vec2(t * 2.9, 13.0)) - 0.7) * 0.062 * amt; float a = (hum(vec2(t * 0.8, 21.0)) - 0.5) * 0.06 * amt; return see(turn(a) * q * (1.0 - 0.1 * amt * whole) + d);`,
  beatZoom: `float k = fract(now * 1.0); float hit = exp(-k * 5.0) * smoothstep(0.0, 0.03, k); float z = 1.0 - 0.22 * amt * hit; vec4 sum = vec4(0.0); for (int i = 0; i < 16; i++) sum += see(q * (z - float(i) / 16.0 * 0.12 * amt * hit)); vec4 c = sum / 16.0; float s = 0.02 * amt * hit; c.r = mix(c.r, see(q * (z - s)).r, 0.5); c.b = mix(c.b, see(q * (z + s)).b, 0.5); return paint(c, raw(c) * (1.0 + 0.16 * hit * amt));`,
  echoZoom: `vec4 c = pic(u); vec4 o = c; float k = 0.5 + 0.5 * sin(now * 1.4); for (int i = 1; i <= 6; i++) { float n = float(i); float z = 1.0 / (1.0 + n * (0.05 + 0.07 * k) * amt * 1.25); vec4 e = see(turn(0.012 * n * sin(now * 0.9) * amt) * q * z); vec3 col = mix(vec3(1.0), 0.35 + hue(n * 0.13 + now * 0.06), 0.45); float w = 0.62 * pow(0.74, n) * min(1.0, amt * 1.5); o = vec4(max(o.rgb, e.rgb * col * w * 1.5), max(o.a, e.a * w)); } return o;`,
  doubleVision: `float a = now * 0.8; vec2 d = vec2(cos(a), sin(a * 1.3) * 0.45) * 0.085 * amt; vec2 w = vec2(sin(q.y * 4.0 + now * 1.2), cos(q.x * 4.0 + now)) * 0.012 * amt; vec4 l = see(q + d + w); vec4 r = see(q - d + w); vec4 o = mix(l, r, 0.5 + 0.18 * sin(now * 1.7)); vec4 b = blurred(u, 0.03); return mix(o, b, 0.22 * amt * (0.6 + 0.4 * sin(now * 1.1)));`,
  jitter: `float t = floor(now * 9.0); vec2 d = (vec2(chance(vec2(t, 1.0)), chance(vec2(t, 2.0))) - 0.5) * 0.05 * amt; float a = (chance(vec2(t, 3.0)) - 0.5) * 0.07 * amt; float z = 1.0 - (0.05 * whole + 0.06 * chance(vec2(t, 4.0))) * amt; vec4 c = see(turn(a) * q * z + d); return paint(c, raw(c) * (1.0 + (chance(vec2(t, 5.0)) - 0.5) * 0.14 * amt));`,
  cameraFlash: `vec4 c = pic(u); vec3 s = raw(c); float beat = now * 0.95; float k = fract(beat); float n = floor(beat); float f = exp(-k * 7.0) * smoothstep(0.0, 0.04, k); vec2 at_ = (vec2(chance(vec2(n, 1.0)), chance(vec2(n, 2.0))) - 0.5) * sides() * vec2(1.0, 0.7); vec2 d = q - at_; float r = length(d); float star = exp(-abs(d.x) * 60.0) * exp(-abs(d.y) * 5.0) + exp(-abs(d.y) * 60.0) * exp(-abs(d.x) * 5.0); vec3 o = mix(s, pow(s, vec3(0.6)) * 1.35 + 0.12, f * amt); o = mix(vec3(dot(o, LUMA)), o, 1.0 - 0.35 * f * amt); return lit(paint(c, o), vec3(0.95, 0.98, 1.0) * (exp(-r * 4.0) * 1.15 + star * 0.7) * f * amt);`,
}

/** Reads the small soft copy, which is made only for those that need it. */
export const needsSoftCopy = (kind: ProEffectId): boolean => {
  const look = LOOKS[kind]
  return /\b(blurred|little)\(/.test(typeof look === 'string' ? look : look.body)
}

export function effectShader(kind: ProEffectId): string {
  const look = LOOKS[kind]
  const { tools = '', body, mix: mixed = false } = typeof look === 'string' ? { body: look } : look
  return `${TOOLS}${tools}
vec4 look(vec2 u, vec2 q) { ${body} }
void main() { vec2 u = view.xy + at * view.zw; vec4 c = look(u, mid(u)); gl_FragColor = clamp(${mixed ? 'mix(pic(u), c, amt)' : 'c'}, 0.0, 1.0); }`
}
