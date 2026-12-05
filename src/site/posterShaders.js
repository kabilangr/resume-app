/* Poster shaders, byte-identical to the B2 module (docs/site-build/redesign-b2/index.html).
   Do not reformat: the face lock (kV/kF masks), the hairline and the halftone depend on these exact strings. */
export const VERT = `
uniform float uTime;
uniform vec2 uSize;
uniform vec2 uSeg;
uniform float uWind;
uniform float uGust;
uniform float uSeed;
uniform float uPin;
uniform vec3 uDent;
uniform float uDentDepth;
uniform float uDentR2;
uniform vec4 uRip[4];
uniform float uRoll;
uniform float uRollDir;
uniform float uCurl;
#ifdef RIBBON
uniform float uScroll;
uniform float uLen;
uniform float uH;
#endif
#ifdef PHOTO
uniform vec4 uInset;
uniform vec2 uPhotoSize;
uniform vec4 uProtect;
uniform float uGrow;
uniform vec4 uPull;
varying vec3 vNormalO;
#endif
varying vec2 vUv;
varying vec3 vNormalV;

float rippleZ(vec2 p) {
  float z = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 r = uRip[i];
    if (r.w > 0.0) {
      float age = uTime - r.z;
      if (age >= 0.0 && age < 2.4) {
        float rr = distance(p, r.xy) - 1.4 * age;
        z += r.w * exp(-1.6 * age) * exp(-rr * rr / 0.08) * sin(14.0 * rr);
      }
    }
  }
  return z;
}
float dentZ(vec2 p) {
  vec2 d = p - uDent.xy;
  return -uDent.z * uDentDepth * exp(-dot(d, d) / uDentR2);
}
#ifdef PHOTO
float sdBox(vec2 p, vec4 b) {
  vec2 d = max(b.xy - p, p - b.zw);
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
/* mesh-local (undisplaced) point to signed distance from the protect box, in world units */
float sdW(vec2 q) {
  vec2 mUv = q / uSize + 0.5;
  vec2 pUv = (mUv - uInset.xy) / (uInset.zw - uInset.xy);
  return sdBox(pUv * uPhotoSize, uProtect * uPhotoSize.xyxy);
}
#endif
#ifdef RIBBON
vec3 base(float sx, float w) {
  float t = uTime;
  float a = 0.6 + 0.4 * clamp(uWind, 0.0, 1.5);
  float yc = a * 0.32 * sin(0.75 * sx + 0.5 * t);
  float zc = a * 0.45 * sin(0.42 * sx - 0.35 * t);
  float ph = a * 0.5 * sin(0.33 * sx + 0.3 * t);
  return vec3(sx, yc + w * cos(ph), zc + w * sin(ph));
}
vec3 P(vec2 q) {
  float sx = (q.x - uScroll) * uLen;
  float w = (q.y - 0.5) * uH;
  vec3 b = base(sx, w);
  vec3 n = normalize(cross(base(sx + 0.01, w) - b, base(sx, w + 0.01) - b));
  vec2 f = vec2(q.x * uLen, w);
  return b + n * (dentZ(f) + rippleZ(f));
}
#else
vec3 P(vec2 q) {
  float H = uSize.y;
  float s = clamp((0.5 * H - q.y) / H, 0.0, 1.0);
#ifndef PHOTO
  float sAbs = s * H;
  float sL = (1.0 - uRoll) * H;
  if (uRoll > 0.0001 && sAbs > sL) {
    float A = H - sL;
    float r0 = 0.05;
    float g = 0.008;
    float N = A / (6.2831853 * (r0 + g * A / (12.5663706 * r0)));
    float rMax = r0 + g * N;
    float yA = 0.5 * H - sL;
    float zA = -uRollDir * rMax;
    float a = sAbs - sL;
    float th = a / (0.5 * (rMax + r0));
    float r = max(r0, rMax - g * th / 6.2831853);
    return vec3(q.x, yA - r * sin(th), zA + uRollDir * r * cos(th));
  }
#endif
  float pin = mix(1.0, smoothstep(0.0, 0.08, s), uPin);
  float t = uTime;
  float x = q.x;
  float y = q.y;
  float sd = uSeed;
  float wz = uWind * pow(s, 1.3) * (0.10 * sin(1.9 * x + 1.3 * y - 1.6 * t + sd) + 0.05 * sin(3.7 * x - 0.8 * y + 2.3 * t + 1.7 * sd) + 0.03 * sin(7.1 * x + 4.0 * y - 3.1 * t));
  float sw = uWind * pow(s, 1.5) * 0.04 * sin(0.9 * t + sd);
  float gz = uGust * pow(s, 1.2) * 0.25 * sin(1.2 * x - 2.0 * t);
#ifdef PHOTO
  /* vertex face lock: the protect box grown by two cell diagonals, then feathered */
  float kV = 1.0 - smoothstep(uGrow, uGrow + 0.15, sdW(q));
  float fr = pin * (1.0 - kV);
  vec2 dp = q - uPull.xy;
  float g = exp(-dot(dp, dp) / 0.5);
  vec2 pxy = uPull.zw * g;
  float pz = -0.5 * length(uPull.zw) * g;
  return vec3(x + fr * (sw + pxy.x), y + fr * pxy.y, fr * (wz + gz + dentZ(q) + rippleZ(q) + pz));
#else
  float z = pin * (wz + gz + dentZ(q) + rippleZ(q));
  float cx = x * 0.5;
  z += uCurl * cx * cx;
  return vec3(x + pin * sw, y, z);
#endif
}
#endif
void main() {
  vUv = uv;
#ifdef RIBBON
  vec2 q = uv;
  vec2 e = 1.0 / uSeg;
#else
  vec2 q = position.xy;
  vec2 e = uSize / uSeg;
#endif
  vec3 p0 = P(q);
  vec3 px = P(q + vec2(e.x, 0.0));
  vec3 py = P(q + vec2(0.0, e.y));
  vec3 n = normalize(cross(px - p0, py - p0));
  vNormalV = normalize(normalMatrix * n);
#ifdef PHOTO
  vNormalO = n;
#endif
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p0, 1.0);
}`;

export const FRAG = `
uniform sampler2D uMapA;
uniform sampler2D uMapB;
uniform vec4 uCellA;
uniform vec4 uCellB;
uniform vec3 uLightDir;
uniform vec3 uInk;
uniform float uGrid;
uniform vec2 uSeg;
varying vec2 vUv;
varying vec3 vNormalV;
#ifdef PHOTO
uniform sampler2D uPhoto;
uniform vec4 uInset;
uniform vec2 uPhotoSize;
uniform vec4 uProtect;
uniform vec2 uSize;
uniform vec4 uLens;
uniform float uLensBox;
uniform float uPlate;
uniform float uDot;
uniform float uPx;
uniform sampler2D uMarq;
uniform float uMarqOff;
uniform float uMarqRep;
uniform float uBandIn;
uniform sampler2D uBandTex;
uniform vec4 uBand;
uniform vec3 uOrangeL;
uniform vec3 uInkL;
uniform float uMat;
varying vec3 vNormalO;
float sdBox(vec2 p, vec4 b) {
  vec2 d = max(b.xy - p, p - b.zw);
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
/* the photo bitmap is uploaded upright (flipY false), so photo v = 0 (bottom) is texture row 1 */
vec3 photoAt(vec2 p) { return textureLod(uPhoto, vec2(p.x, 1.0 - p.y), 0.0).rgb; }
float bar(float d, float hw) { return 1.0 - smoothstep(hw - 0.5 * uPx, hw + 0.5 * uPx, d); }
#endif
void main() {
  bool fr = gl_FrontFacing;
  vec2 g = uSeg * vUv;
  vec2 fw = max(fwidth(g), vec2(1e-4));
  float lx = abs(fract(g.x - 0.5) - 0.5) / fw.x;
  float ly = abs(fract(g.y - 0.5) - 0.5) / fw.y;
  float line = 1.0 - min(1.0, min(lx, ly));
#ifdef PHOTO
  vec2 pUv = (vUv - uInset.xy) / (uInset.zw - uInset.xy);
  vec2 pW = pUv * uPhotoSize;
  float sd = sdBox(pW, uProtect * uPhotoSize.xyxy);
  float kF = 1.0 - smoothstep(0.0, max(fwidth(sd), 1e-6), sd);
  float inP = step(0.0, pUv.x) * step(pUv.x, 1.0) * step(0.0, pUv.y) * step(pUv.y, 1.0);
  /* halftone cell (45 degrees), computed for every fragment so derivatives stay uniform */
  const float C = 0.70710678;
  vec2 r = vec2(C * pW.x - C * pW.y, C * pW.x + C * pW.y) / uDot;
  vec2 ci = floor(r) + 0.5;
  vec2 f = r - ci;
  vec2 cc = ci * uDot;
  vec2 cW = vec2(C * cc.x + C * cc.y, -C * cc.x + C * cc.y);
  float aa = max(0.5 * length(fwidth(r)), 1e-4);
  float sdPh = sdBox(pW, vec4(0.0, 0.0, uPhotoSize));
  float aw = max(fwidth(sdPh), 1e-6);
  vec3 col;
  if (!fr) {
    col = texture2D(uMapB, uCellB.xy + vec2(1.0 - vUv.x, vUv.y) * uCellB.zw).rgb;
  } else {
    vec3 base = vec3(1.0);
    vec2 bq = (vUv - uBand.xy) / max(uBand.zw - uBand.xy, vec2(1e-6));
    float inB = (1.0 - inP) * step(1e-6, uBand.z - uBand.x) * step(0.0, bq.x) * step(bq.x, 1.0) * step(0.0, bq.y) * step(bq.y, 1.0);
    vec3 ph = photoAt(clamp(pUv, 0.0, 1.0));
    vec3 bandC = texture2D(uBandTex, clamp(bq, 0.0, 1.0)).rgb;
    base = mix(base, bandC, inB);
    /* 1px hairline just outside the photo, as the fallback's box-shadow: 10% black over white = 0.7874 linear */
    float hl = smoothstep(-0.5 * aw, 0.5 * aw, sdPh) * (1.0 - smoothstep(uPx - 0.5 * aw, uPx + 0.5 * aw, sdPh));
    base *= mix(1.0, 0.7874, hl * (1.0 - inB));
    base = mix(base, ph, inP);
    float want = inP * max(uPlate, uLens.w);
    if (want > 0.0) {
      vec3 cs = photoAt(clamp(cW / uPhotoSize, 0.0, 1.0));
      float Lc = dot(cs, vec3(0.2126, 0.7152, 0.0722));
      float Lp = pow(max(Lc, 0.0), 1.0 / 2.2);
      float rho = 0.62 * sqrt(max(1.0 - Lp, 0.0));
      float ink = 1.0 - smoothstep(rho - aa, rho + aa, length(f));
      vec3 ht = mix(uOrangeL, uInkL, ink);
      base = mix(base, ht, uPlate * (1.0 - kF) * inP);
      float dL = length((pUv - uLens.xy) * uPhotoSize);
      float R = uLens.z;
      float m = (1.0 - smoothstep(R - uPx, R + uPx, dL)) * uLens.w * (1.0 - kF) * inP;
      base = mix(base, ht, m);
      float ring = (1.0 - smoothstep(0.75 * uPx, 1.5 * uPx, abs(dL - R))) * uLens.w * (1.0 - kF) * inP;
      base = mix(base, uInkL, ring);
    }
    /* marquee band, hero only; geometrically below the protect box */
    if (uBandIn >= 0.0) {
      float pxU = uPx / uPhotoSize.x, pxV = uPx / uPhotoSize.y;
      float inY = smoothstep(0.08 - 0.5 * pxV, 0.08 + 0.5 * pxV, pUv.y) * (1.0 - smoothstep(0.24 - 0.5 * pxV, 0.24 + 0.5 * pxV, pUv.y));
      float edge = uBandIn * 1.12 - 0.06;
      float inX = 1.0 - smoothstep(edge - 0.5 * pxU, edge + 0.5 * pxU, pUv.x);
      vec3 mq = texture2D(uMarq, vec2(pUv.x * uMarqRep + uMarqOff, clamp((pUv.y - 0.08) / 0.16, 0.0, 1.0))).rgb;
      base = mix(base, mq, inY * inX * inP);
    }
    /* keyline just outside the protect box */
    float kl = max(max(uPlate, uGrid), uLensBox);
    float onK = step(0.5 * uPx, sd) * step(sd, 2.5 * uPx);
    base = mix(base, uInkL, kl * onK);
    /* crop marks and registration targets in the mat */
    if (uGrid > 0.0) {
      vec2 q = (vUv - 0.5) * uSize;
      vec2 a0 = (uInset.xy - 0.5) * uSize, a1 = (uInset.zw - 0.5) * uSize;
      float Lm = 0.7 * uMat, mk = 0.0;
      for (int i = 0; i < 4; i++) {
        float sx = (i == 0 || i == 2) ? -1.0 : 1.0;
        float sy = (i < 2) ? -1.0 : 1.0;
        vec2 c = vec2(sx < 0.0 ? a0.x : a1.x, sy < 0.0 ? a0.y : a1.y);
        float ty = (q.y - c.y) * sy, tx = (q.x - c.x) * sx;
        mk = max(mk, bar(abs(q.x - c.x), uPx) * step(0.0, ty) * step(ty, Lm));
        mk = max(mk, bar(abs(q.y - c.y), uPx) * step(0.0, tx) * step(tx, Lm));
      }
      float topY = a1.y + 0.5 * uMat;
      float botY = (uBand.z > uBand.x) ? ((uBand.y - 0.5) * uSize.y - 0.5 * uMat) : (a0.y - 0.5 * uMat);
      for (int j = 0; j < 2; j++) {
        vec2 c = vec2(0.0, j == 0 ? topY : botY);
        vec2 d = q - c;
        mk = max(mk, bar(abs(length(d) - 0.3 * uMat), 0.75 * uPx));
        mk = max(mk, bar(abs(d.x), 0.5 * uPx) * step(abs(d.y), 0.42 * uMat));
        mk = max(mk, bar(abs(d.y), 0.5 * uPx) * step(abs(d.x), 0.42 * uMat));
      }
      base = mix(base, uInkL, mk * uGrid * (1.0 - inP) * (1.0 - inB));
      base = mix(base, uInkL, 0.55 * line * uGrid * (1.0 - kF));
    }
    col = base;
  }
  /* object-space shading: depends only on cloth deformation, which never reaches the face */
  vec3 nO = normalize(vNormalO);
  /* the back face is shaded in its own frame (a half turn about y), so a flat back reads as flat */
  vec3 n = fr ? nO : vec3(nO.x, -nO.y, nO.z);
  float sh = clamp(1.0 + 0.9 * (dot(n, uLightDir) - uLightDir.z), 0.55, 1.12);
  float t1 = 1.0 - abs(n.z);
  sh += 0.06 * t1 * t1;
  sh = mix(sh, 1.0, fr ? kF : 0.0);
  col *= sh;
  gl_FragColor = vec4(col, 1.0);
#else
  vec4 ta = texture2D(uMapA, uCellA.xy + vUv * uCellA.zw);
  vec4 tb = texture2D(uMapB, uCellB.xy + vec2(1.0 - vUv.x, vUv.y) * uCellB.zw);
  vec3 tex = fr ? ta.rgb : tb.rgb;
  vec3 n = normalize(fr ? vNormalV : -vNormalV);
  float shade = clamp(1.0 + 0.9 * (dot(n, uLightDir) - uLightDir.z), 0.55, 1.12);
  shade += 0.06 * pow(1.0 - abs(n.z), 2.0);
  vec3 col = tex * shade;
  col = mix(col, uInk, 0.55 * line * uGrid);
  gl_FragColor = vec4(col, 1.0);
#endif
  #include <colorspace_fragment>
}`;
