/**
 * GLSL for the landing's 3D models. Every model is a set of solid pieces; the vertex shader moves whole
 * pieces (burst, tremble, slide, twist) and the fragment shader lights them as polished metal in a studio.
 */

const PIECES = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aPiece; // centre of the piece, random
layout(location=3) in vec4 aColor; // rgb, share of the fault
layout(location=4) in vec4 aMisc;  // group / 255, light, metal, act (1 rolls with the slide, 0.5 is fire)
layout(location=5) in vec4 aGoal;  // opening only: this point in the finished rack, and the height of its sheet
uniform mat4 uModel, uViewProj, uRack;
uniform vec4 uState;     // heat, shatter, heal, distort
uniform vec4 uGroup[8];  // on, glow, twist, slide. Group 7 is the repair particles
uniform vec3 uSlide, uPivot;
uniform float uTime, uMotion;
uniform float uShow[8]; // 0..1 each group's size
uniform float uWord, uFly; // the opening: letters on their way into the rack

vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec4 axisAngle(vec3 a, float r) { return vec4(a * sin(r * 0.5), cos(r * 0.5)); }
vec3 hash3(float n) { return fract(sin(vec3(n * 91.7, n * 47.3 + 1.7, n * 73.9 + 4.1)) * vec3(43758.5, 22578.1, 19642.3)); }
vec3 twistY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
float wobble(vec3 p, float t) {
  return sin(p.x * 3.1 + t * 1.7) * sin(p.y * 2.7 - t * 2.1) + 0.6 * sin(p.z * 4.3 + t * 2.6) * sin(p.x * 2.2 - t * 1.3);
}

float flown = 0.0; // how far a piece has gone from letter to server
float broken = 0.0; // how far its letter has cracked

// A piece breaks out of its solid letter, drops and tumbles, and lands in one sheet of a server
void fly(int letter, out vec3 wp, out vec3 wn) {
  vec3 h = hash3(aPiece.w * 7.3 + float(letter) * 1.9 + 0.31);
  vec3 c = vec3(aPiece.xy, 0.0), l = aPos - c, land = vec3(aPiece.z, aGoal.w, 0.0);
  // The letter grows up from the line it stands on, already whole
  float up = uShow[letter];
  c.y = (c.y + 0.2) * up - 0.2;
  l *= vec3(1.0, up, 1.0) * step(0.002, up);
  float start = uFly - float(letter) * 0.06;
  broken = smoothstep(-0.16, 0.04, start);
  // The whole letter gives way to its pieces
  l *= (aPiece.w > 1.5) == (broken > 0.0) ? 0.0 : 1.0;
  float t = clamp((start - h.x * 0.24) / 0.74, 0.0, 1.0);
  t = t * t * (3.0 - 2.0 * t);
  flown = t;
  float mid = sin(t * 3.14159);
  vec3 crack = (h - 0.5) * vec3(0.022, 0.016, 0.03) * broken;
  vec3 from = (uModel * vec4(c + crack, 1.0)).xyz, to = (uRack * vec4(land, 1.0)).xyz;
  vec3 off = mix(mat3(uModel) * l, mat3(uRack) * (aGoal.xyz - land), smoothstep(0.25, 1.0, t));
  vec4 q = axisAngle(normalize(h - 0.5 + vec3(1e-3, 0.2, 0.0)), t * 6.28318 * (h.y > 0.5 ? 1.0 : -1.0));
  wp = mix(from, to, t) + qrot(q, off) + mid * vec3((h.x - 0.5) * 0.9, -0.12 - h.y * 0.42, 0.1 + h.z * 0.55);
  wn = normalize(qrot(q, mix(mat3(uModel) * aNormal, mat3(uRack) * aNormal, t)));
}

void build(out vec3 wp, out vec3 wn, out float localY) {
  int gi = int(aMisc.x * 255.0 + 0.5);
  vec4 g = uGroup[gi];
  vec3 h = hash3(aPiece.w + 0.137);
  if (uWord > 0.5) { localY = 0.0; fly(gi, wp, wn); return; }
  vec3 p = aPos, n = aNormal, c = aPiece.xyz;
  p = c + (p - c) * uShow[gi];

  if (gi == 7) { // repair particles fall into the core
    float f = fract(uTime * (0.35 + 0.5 * h.x) + h.y);
    vec3 dir = normalize(h * 2.0 - 1.0 + 1e-3);
    p = dir * mix(2.3, 0.35, f * f) + (p - c) * g.x * smoothstep(0.0, 0.15, f) * smoothstep(1.0, 0.8, f);
  } else {
    // The whole skin buckles while the model is failing
    p += normalize(p + 1e-4) * wobble(p, uTime * 1.6 * uMotion) * uState.w * 0.2;

    vec3 dir = normalize(c + (h - 0.5) * 0.35 + 1e-4);
    float k = uState.y * (0.35 + 0.8 * h.x);
    float hot = aColor.a * uState.x;
    k += hot * (0.05 + 0.07 * h.y + 0.012 * sin(uTime * 23.0 + h.z * 40.0) * uMotion) * (1.0 - uState.z);
    vec4 spin = axisAngle(normalize(h - 0.5 + 1e-4), uState.y * (1.0 + 3.0 * h.y) + uState.y * uTime * 0.3 * (h.z - 0.5) * uMotion);
    float roll = step(0.9, aMisc.w), fire = step(0.4, aMisc.w) - roll;
    if (roll > 0.0) {
      vec4 q = axisAngle(vec3(0.0, 0.0, 1.0), g.w * 26.0);
      p = c + qrot(q, p - c);
      n = qrot(q, n);
    }
    if (fire > 0.0) {
      float lick = 1.0 + (0.14 * sin(uTime * 47.0 + h.x * 30.0) + 0.09 * sin(uTime * 31.0 + p.y * 9.0)) * uMotion;
      p = c + (p - c) * vec3(g.x, g.x * lick, g.x);
    }
    p = c + qrot(spin, p - c) + dir * k;
    n = qrot(spin, n);
    p += uSlide * g.w * (1.0 - roll);
    p = uPivot + twistY(p - uPivot, g.z);
    n = twistY(n, g.z);
  }
  localY = p.y;
  wp = (uModel * vec4(p, 1.0)).xyz;
  wn = normalize(mat3(uModel) * n);
}
`;

export const MODEL_VS = PIECES + /* glsl */ `
uniform mat4 uLightProj;
out vec3 vPos; out vec3 vNormal; out vec4 vColor; out vec4 vFx; out vec4 vLight;
void main() {
  float y;
  build(vPos, vNormal, y);
  vec4 g = uGroup[int(aMisc.x * 255.0 + 0.5)];
  vColor = aColor;
  vFx = vec4(aMisc.y * g.x, g.y, aMisc.z, y);
  // The breaks light up as a letter cracks, and go out in the air, leaving bare metal
  float bare = smoothstep(0.15, 0.6, flown);
  if (uWord > 0.5 && aMisc.y > 0.0) {
    vColor.rgb = mix(vColor.rgb, vec3(0.05, 0.75, 0.82), broken);
    vFx.x *= broken * (1.0 - bare);
  }
  vFx.z = mix(vFx.z, 0.92, bare);
  vColor.rgb = mix(vColor.rgb, vec3(0.4, 0.45, 0.53), bare);
  vColor.rgb *= 0.25 + 0.75 * g.x;
  gl_Position = uViewProj * vec4(vPos, 1.0);
  vLight = uLightProj * vec4(vPos + vNormal * 0.018, 1.0);
}`;

export const DEPTH_VS = PIECES + /* glsl */ `
void main() {
  vec3 p, n; float y;
  build(p, n, y);
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

export const DEPTH_FS = /* glsl */ `#version 300 es
precision mediump float;
void main() {}`;

export const MODEL_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vPos; in vec3 vNormal; in vec4 vColor; in vec4 vFx; in vec4 vLight;
uniform sampler2DShadow uShadow;
uniform vec4 uState;
uniform vec3 uEye, uKey;
uniform float uNight, uAlarm, uTexel, uFacet, uSweep;
out vec4 outColor;

const vec3 RED = vec3(0.62, 0.012, 0.016);
const vec3 TEAL = vec3(0.0, 0.3, 0.35);

float shade() {
  vec3 c = vLight.xyz * 0.5 + 0.5;
  if (c.z > 1.0) return 1.0;
  c.z -= 0.003;
  float s = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++)
    s += texture(uShadow, vec3(c.xy + vec2(x, y) * uTexel * 1.4, c.z));
  return s / 9.0;
}

float panel(vec2 p, vec2 c, vec2 h, float soft) {
  vec2 d = smoothstep(h + soft, h - soft, abs(p - c));
  return d.x * d.y;
}

// A studio standing in for an HDR file: softboxes overhead and to the left, a lit street along the horizon.
vec3 studio(vec3 r) {
  float az = atan(r.x, r.z);
  vec2 s = vec2(az, r.y);
  float day = 1.0 - uNight;
  vec3 col = mix(mix(vec3(0.012, 0.018, 0.035), vec3(0.06, 0.09, 0.17), smoothstep(-0.3, 0.9, r.y)),
                 mix(vec3(0.12, 0.14, 0.18), vec3(0.5, 0.56, 0.65), smoothstep(-0.5, 0.7, r.y)), day);
  vec3 warm = vec3(1.0, 0.95, 0.89), cool = vec3(0.72, 0.86, 1.0);
  col += warm * mix(2.0, 1.7, day) * smoothstep(0.62, 0.8, r.y) * smoothstep(0.62, 0.42, abs(r.x + 0.1));
  col += warm * 1.7 * panel(s, vec2(-1.05, 0.28), vec2(0.34, 0.4), 0.05);
  col += cool * 1.2 * panel(s, vec2(1.25, 0.2), vec2(0.16, 0.5), 0.05);
  col += cool * 0.8 * panel(s, vec2(0.35, 0.33), vec2(0.12, 0.18), 0.04);
  float street = smoothstep(0.16, 0.0, abs(r.y + 0.03));
  float lots = step(0.45, fract(sin(floor(az * 5.0) * 12.9898) * 43758.5453));
  col += mix(cool, warm, lots) * street * lots * mix(0.75, 0.25, day);
  vec3 kick = mix(vec3(0.0, 0.62, 0.7), vec3(1.5, 0.07, 0.05), uAlarm);
  col += kick * smoothstep(-0.3, -0.95, r.y) * mix(0.18, 0.05, day);
  return col;
}

void main() {
  vec3 N = normalize(vNormal);
  if (uFacet > 0.5) { N = normalize(cross(dFdx(vPos), dFdy(vPos))); }
  vec3 V = normalize(uEye - vPos), L = uKey;
  if (dot(N, V) < 0.0) N = -N;
  float nl = max(dot(N, L), 0.0), nv = max(dot(N, V), 0.001);
  float sh = nl > 0.0 ? shade() : 0.0;

  // Fault colour, and the healing front that rises through it
  float wipe = mix(-1.25, 1.3, uState.z);
  float below = uState.z <= 0.001 ? 0.0 : 1.0 - smoothstep(wipe - 0.22, wipe + 0.22, vFx.w);
  float hot = vColor.a * uState.x;
  vec3 base = mix(vColor.rgb, mix(RED, TEAL, below), hot * 0.94);
  float metal = mix(vFx.z, 0.55, hot);

  vec3 key = mix(vec3(1.35, 1.3, 1.23), vec3(1.35, 1.25, 1.12), uNight);
  vec3 up = mix(vec3(0.5, 0.56, 0.66), vec3(0.09, 0.14, 0.26), uNight);
  vec3 down = mix(vec3(0.24, 0.27, 0.33), vec3(0.012, 0.022, 0.035), uNight);
  vec3 ambient = mix(down, up, N.y * 0.5 + 0.5);
  vec3 c = base * (1.0 - metal * 0.75) * (key * nl * sh + ambient);

  float fres = pow(1.0 - nv, 5.0);
  vec3 env = studio(reflect(-V, N));
  float lit = 0.45 + 0.55 * sh;
  c += env * mix(vec3(0.045), base * 1.15 + 0.03, metal) * lit; // metal
  c += env * (0.055 + 0.8 * fres) * lit * (1.0 - 0.75 * hot);                        // clear coat
  vec3 H = normalize(L + V);
  c += key * pow(max(dot(N, H), 0.0), 140.0) * sh * 0.9 * (1.0 - 0.5 * hot);

  vec3 kick = mix(vec3(0.0, 0.7, 0.8), vec3(1.5, 0.08, 0.06), uAlarm);
  c += kick * pow(1.0 - nv, 2.2) * max(dot(N, normalize(vec3(0.7, -0.1, -0.7))), 0.0) * mix(0.12, 0.6, uNight);

  c += mix(vColor.rgb, vec3(1.0, 0.09, 0.05), uAlarm * (1.0 - below)) * vFx.x * mix(1.6, 2.6, uNight);             // lamps
  c += vec3(0.0, 0.62, 0.7) * vFx.y * mix(0.35, 0.6, uNight);  // a lit group
  c += vec3(0.75, 1.0, 1.05) * exp(-pow((vPos.x + vPos.y * 0.45 - uSweep) * 7.0, 2.0)) * (0.35 + 0.65 * nv) * 1.5; // the opening's bar of light
  c += RED * hot * (1.0 - below) * 0.16 + vec3(0.0, 0.9, 1.0) * hot * below * (1.0 - below) * 1.8;

  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  outColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}`;

export const FLOOR_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec2 aQuad;
uniform mat4 uViewProj, uLightProj;
uniform vec4 uFloor; // centre xyz, half size
out vec4 vLight; out vec2 vQuad;
void main() {
  vec3 p = uFloor.xyz + vec3(aQuad.x, 0.0, aQuad.y) * uFloor.w;
  vQuad = aQuad;
  vLight = uLightProj * vec4(p, 1.0);
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

/** Contact shadow. On a dark set it reads as the model's own light on the floor: teal when well, red when failing. */
export const FLOOR_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec4 vLight; in vec2 vQuad;
uniform sampler2DShadow uShadow;
uniform float uNight, uAlarm, uStrength;
out vec4 outColor;
void main() {
  vec3 c = vLight.xyz * 0.5 + 0.5;
  c.z -= 0.002;
  float a = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5) * 6.2832;
  float s = 0.0;
  for (int i = 0; i < 16; i++) {
    float r = sqrt((float(i) + 0.5) / 16.0) * 0.045, t = a + float(i) * 2.39996;
    s += texture(uShadow, vec3(c.xy + r * vec2(cos(t), sin(t)), c.z));
  }
  float k = (1.0 - s / 16.0) * smoothstep(1.0, 0.3, length(vQuad)) * uStrength;
  vec3 night = mix(vec3(0.0, 0.36, 0.4), vec3(0.62, 0.05, 0.05), uAlarm);
  vec3 day = mix(vec3(0.05, 0.1, 0.18), vec3(0.4, 0.03, 0.03), uAlarm);
  float alpha = k * mix(0.36, 0.5, uNight);
  outColor = vec4(mix(day, night, uNight) * alpha, alpha);
}`;
