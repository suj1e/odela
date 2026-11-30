export const HALF_H = 0.36
export const RADIUS = 0.11

const VERTEX_SHADER = `#version 300 es
in vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_fill;
uniform float u_dark;
uniform float u_critical;
uniform float u_tilt;
uniform float u_pointer;
uniform float u_hover;
uniform float u_wave[24];
uniform vec4 u_bubbles[8];
uniform vec2 u_bub_shape[8];
out vec4 outColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float sdCapsule(vec2 p, vec2 a, vec2 b, float r) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

float waveAt(float x) {
  float t = clamp(x * 0.5 + 0.5, 0.0, 1.0) * 23.0;
  int i = int(floor(t));
  float f = fract(t);
  int j = min(i + 1, 23);
  return mix(u_wave[i], u_wave[j], f);
}

float caustic(vec2 q) {
  float a = sin(q.x * 3.1 + q.y * 1.7 + u_time * 1.15);
  float b = sin(q.x * 2.3 - q.y * 2.9 - u_time * 0.86);
  float c = sin((q.x + q.y) * 2.1 + u_time * 0.62);
  return pow(max(0.0, (a + b + c) * 0.333), 3.0);
}

void layerOver(inout vec3 col, inout float alpha, vec3 src, float a) {
  float sa = clamp(a, 0.0, 1.0);
  if (sa <= 0.0001) return;
  float outA = sa + alpha * (1.0 - sa);
  col = (src * sa + col * alpha * (1.0 - sa)) / max(outA, 0.0001);
  alpha = outA;
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * u_res) / u_res.y;
  float halfH = ${HALF_H.toFixed(4)};
  float radius = ${RADIUS.toFixed(4)};
  float outer = sdCapsule(p, vec2(0.0, -halfH), vec2(0.0, halfH), radius);
  float inner = sdCapsule(p, vec2(0.0, -halfH + 0.012), vec2(0.0, halfH - 0.012), radius - 0.012);
  float inside = 1.0 - smoothstep(-0.004, 0.004, outer);
  float rim = 1.0 - smoothstep(0.0, 0.010, abs(outer));
  float bore = 1.0 - smoothstep(-0.002, 0.003, inner);
  if (inside < 0.001 && rim < 0.001) discard;

  vec3 col = vec3(0.0);
  float alpha = 0.0;
  float u = clamp(p.x / radius, -1.0, 1.0);
  float side = sqrt(max(0.0, 1.0 - u * u));

  vec3 air = mix(vec3(0.86, 0.93, 1.0), vec3(0.025, 0.055, 0.115), u_dark);
  layerOver(col, alpha, air, inside * mix(0.035, 0.09, u_dark));
  float sideRefract = smoothstep(0.52, 1.0, abs(u)) * inside;
  layerOver(col, alpha, mix(vec3(0.16, 0.40, 0.78), vec3(0.04, 0.20, 0.46), u_dark), sideRefract * 0.10);

  float fill = clamp(u_fill, 0.012, 0.988);
  float base = -halfH + fill * halfH * 2.0;
  float wave = waveAt(p.x) +
    sin(p.x * 38.0 - u_time * 1.7) * 0.0026 +
    sin(p.x * 17.0 + u_time * 1.1) * 0.0034;
  float hoverRipple =
    exp(-pow((p.x - u_pointer) * 5.0, 2.0)) *
    sin(u_time * 5.4 - (p.x - u_pointer) * 18.0) *
    0.007 * u_hover;
  float capillary = 0.006 * u * u;
  float center = base + wave + hoverRipple + capillary + u_tilt * p.x * 1.7;
  float perspective = 0.026 * side;
  float surfaceBack = center + perspective;
  float surfaceFront = center - perspective;
  float bottom = -halfH + 0.012;

  float liquidMask = bore * (1.0 - smoothstep(surfaceFront - 0.0025, surfaceFront + 0.0025, p.y));
  float depth = clamp((surfaceFront - p.y) / max(0.05, surfaceFront - bottom), 0.0, 1.0);
  float edge = smoothstep(0.56, 1.0, abs(u));
  vec3 deep = mix(vec3(0.010, 0.145, 0.46), vec3(0.012, 0.075, 0.28), u_dark);
  vec3 shallow = mix(vec3(0.26, 0.76, 0.99), vec3(0.12, 0.62, 0.96), u_dark);
  vec3 water = mix(shallow, deep, smoothstep(0.0, 0.92, depth));
  water *= 1.0 - edge * 0.24;

  float c1 = caustic(vec2(p.x * 26.0, p.y * 18.0 - u_time * 0.55));
  float c2 = caustic(vec2(p.x * 47.0 + 3.7, p.y * 32.0 + u_time * 0.8));
  vec3 causticTint = mix(vec3(0.30, 0.75, 1.0), vec3(0.44, 0.86, 1.0), u_dark);
  water += causticTint * (c1 * 0.20 + c2 * 0.10) * (0.25 + 0.75 * depth);
  water += vec3(0.18, 0.58, 0.94) * exp(-(surfaceFront - p.y) * 70.0) * 0.10;
  water += vec3(0.05, 0.18, 0.42) * smoothstep(0.55, 0.98, depth) * 0.22;
  if (u_critical > 0.5) {
    water = mix(water, vec3(0.92, 0.55, 0.12), 0.58);
  }
  layerOver(col, alpha, water, liquidMask * 0.92);

  float discMask =
    bore *
    smoothstep(-0.002, 0.002, p.y - surfaceBack) *
    (1.0 - smoothstep(-0.002, 0.002, p.y - surfaceFront));
  float discV = clamp((p.y - surfaceBack) / max(0.001, surfaceFront - surfaceBack), 0.0, 1.0);
  vec3 disc = mix(vec3(0.035, 0.30, 0.70), vec3(0.20, 0.64, 0.96), 0.22 + 0.64 * discV);
  if (u_critical > 0.5) disc = mix(disc, vec3(0.92, 0.62, 0.20), 0.52);
  layerOver(col, alpha, disc, discMask * mix(0.40, 0.36, u_dark));

  float frontBlade = (1.0 - smoothstep(0.0, 0.0028, abs(p.y - surfaceFront))) * bore;
  layerOver(col, alpha, mix(vec3(0.68, 0.93, 1.0), vec3(0.96, 0.99, 1.0), u_dark), frontBlade * 0.92);
  float underShadow = (1.0 - smoothstep(0.0, 0.032, surfaceFront - p.y)) * liquidMask;
  layerOver(col, alpha, deep * 0.62, underShadow * 0.30);
  float backArc = (1.0 - smoothstep(0.0, 0.004, abs(p.y - surfaceBack))) * bore;
  layerOver(col, alpha, mix(vec3(0.12, 0.56, 0.90), vec3(0.38, 0.82, 1.0), u_dark), backArc * 0.30);

  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float hx = hash21(vec2(fi, 2.7));
    float hy = hash21(vec2(fi, 7.1));
    float drift = fract(hy + u_time * (0.008 + hx * 0.012));
    float px = (hx - 0.5) * radius * 1.34 + sin(u_time * 0.7 + fi * 1.7) * 0.003;
    float py = -halfH + 0.02 + drift * max(0.01, surfaceFront - (-halfH + 0.02));
    float dust = (1.0 - smoothstep(0.0, 0.0019, length(p - vec2(px, py)))) *
      smoothstep(-halfH + 0.01, -halfH + 0.05, py) *
      (1.0 - smoothstep(surfaceFront - 0.02, surfaceFront, py)) * bore;
    float twinkle = 0.52 + 0.48 * sin(u_time * 1.9 + fi * 2.3);
    layerOver(col, alpha, mix(vec3(0.62, 0.90, 1.0), vec3(0.88, 0.99, 1.0), u_dark), dust * twinkle * 0.40);
  }

  for (int i = 0; i < 8; i++) {
    vec4 b = u_bubbles[i];
    if (b.w <= 0.001) continue;
    if (b.y > surfaceFront - 0.004) continue;
    float br = max(0.0015, b.z);
    vec2 q = p - b.xy;
    float aspect = clamp(u_bub_shape[i].x, 0.72, 1.38);
    q.x /= aspect;
    q.y *= aspect;
    float d = length(q) / br;
    if (d > 1.65) continue;
    float halo = exp(-d * d * 1.9) * b.w;
    float bubbleBody = (1.0 - smoothstep(0.76, 1.02, d)) * b.w;
    float bubbleRim = smoothstep(0.48, 0.72, d) * (1.0 - smoothstep(0.76, 0.98, d)) * b.w;
    vec2 glarePos = vec2(-br * 0.30, br * 0.34);
    float glare = (1.0 - smoothstep(0.0, 0.16, length(q - glarePos))) * smoothstep(0.006, 0.010, br) * b.w;
    layerOver(col, alpha, mix(water, vec3(0.64, 0.92, 1.0), 0.30), bubbleBody * 0.12);
    layerOver(col, alpha, mix(vec3(0.52, 0.88, 1.0), vec3(0.90, 0.98, 1.0), u_dark), bubbleRim * 0.56);
    layerOver(col, alpha, vec3(0.96, 0.99, 1.0), glare * 0.62);
    alpha = max(alpha, halo * 0.07);
  }

  float leftSpec = (1.0 - smoothstep(0.0, 0.0065, abs(p.x + radius * 0.58))) *
    smoothstep(-halfH + 0.03, -halfH + 0.12, p.y) *
    (1.0 - smoothstep(halfH - 0.12, halfH - 0.03, p.y));
  layerOver(col, alpha, mix(vec3(0.86, 0.96, 1.0), vec3(0.98, 1.0, 1.0), u_dark), leftSpec * 0.52);
  float coreSpec = (1.0 - smoothstep(0.0, 0.003, abs(p.x + radius * 0.30))) *
    smoothstep(-halfH + 0.08, -halfH + 0.16, p.y) *
    (1.0 - smoothstep(halfH - 0.16, halfH - 0.08, p.y));
  layerOver(col, alpha, vec3(0.95, 0.99, 1.0), coreSpec * 0.18);

  vec3 rimColor = mix(
    mix(vec3(0.18, 0.42, 0.76), vec3(0.78, 0.92, 1.0), smoothstep(-0.8, 0.8, u)),
    mix(vec3(0.22, 0.50, 0.88), vec3(0.90, 0.98, 1.0), smoothstep(-0.8, 0.8, u)),
    u_dark
  );
  layerOver(col, alpha, rimColor, rim * 0.84);
  float innerRim = (1.0 - smoothstep(0.0, 0.0035, abs(inner))) * bore;
  layerOver(col, alpha, vec3(0.82, 0.95, 1.0), innerRim * 0.18);

  float domeY = halfH - 0.05;
  float dome = exp(-pow((p.y - domeY) * 16.0, 2.0) - pow((p.x + radius * 0.30) * 13.0, 2.0));
  layerOver(col, alpha, mix(vec3(0.54, 0.82, 1.0), vec3(0.80, 0.94, 1.0), u_dark), dome * inside * 0.20);
  float floorGlow = exp(-pow((p.y + halfH - 0.03) * 12.0, 2.0)) * exp(-pow(p.x * 8.0, 2.0));
  layerOver(col, alpha, mix(vec3(0.20, 0.56, 0.95), vec3(0.35, 0.78, 1.0), u_dark), floorGlow * inside * 0.13);

  for (int i = 0; i < 3; i++) {
    float tickY = -halfH + 0.25 * halfH * 2.0 + float(i) * 0.25 * halfH * 2.0;
    float tick = (1.0 - smoothstep(0.0, 0.0018, abs(p.y - tickY))) *
      step(radius * 0.30, p.x) * step(p.x, radius * 0.88);
    layerOver(col, alpha, mix(vec3(0.32, 0.56, 0.78), vec3(0.82, 0.94, 1.0), u_dark), tick * 0.42);
  }

  if (u_critical > 0.5) {
    float aura = exp(-max(outer, 0.0) * 52.0) * 0.20;
    col += vec3(1.0, 0.44, 0.08) * aura;
    alpha = max(alpha, aura * 0.56);
  }

  float dither = (hash21(gl_FragCoord.xy + fract(u_time * 3.0)) - 0.5) / 255.0;
  col += vec3(dither);
  outColor = vec4(clamp(col, 0.0, 1.0), clamp(alpha, 0.0, 1.0));
}
`

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

export function createProgram(gl: WebGL2RenderingContext): WebGLProgram | null {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER)
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER)
  if (!vertex || !fragment) return null
  const program = gl.createProgram()
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  gl.deleteShader(vertex)
  gl.deleteShader(fragment)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return null
  }
  return program
}

