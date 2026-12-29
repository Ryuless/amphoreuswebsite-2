/**
 * Photorealistic GPU Volumetric Shader & Physics Particle Engine
 * Renders fire (blackbody radiation + curl turbulence + carbon smoke + ballistic embers),
 * spiral galaxies (inclined Keplerian arms + dark dust absorption lanes + parallax starfield),
 * and spectral soul energy (ridged caustic plasma ribbons + volumetric mist + wisp trails).
 *
 * Architecture:
 * - One shared offscreen WebGL1 GLSL fragment shader (512x256 buffer, ACES filmic tone map)
 *   copied per visible <canvas>, preventing browser WebGL context-limit exhaustion.
 * - Automatic high-detail Canvas 2D multi-octave fBm fallback if WebGL is unavailable.
 * - Native DPR Canvas 2D physics particle pass composited sharply on top.
 * - Global single RAF scheduler with IntersectionObserver visibility culling and
 *   prefers-reduced-motion static high-detail frame support.
 */

const THEME_BANNER_MODE = { api: 0, galaksi: 1, soul: 2 };
const THEME_RING_MODE = { api: 3, galaksi: 4, soul: 5 };

const VERTEX_SHADER_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `
#ifdef GL_ES
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
#endif

varying vec2 v_uv;

uniform vec2 u_res;
uniform float u_time;
uniform int u_mode;
uniform vec2 u_mouse;
uniform float u_hover;
uniform float u_seed;
uniform float u_compact;
uniform float u_aspect;

float hash21(vec2 p) {
  vec2 wp = mod(p, 256.0);
  return fract(sin(dot(wp, vec2(127.1, 311.7))) * 43758.5453123);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.02 + vec2(7.1, 13.7);
    a *= 0.5;
  }
  return v;
}

float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.04 + vec2(5.3, 11.9);
    a *= 0.5;
  }
  return v;
}

vec3 acesFilmic(vec3 x) {
  float a = 2.51;
  float b = 0.03;
  float c = 2.43;
  float d = 0.59;
  float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 blackbodyFire(float temp) {
  float t = clamp(temp, 0.0, 1.35);
  vec3 ember = vec3(0.45, 0.04, 0.01);
  vec3 orange = vec3(1.18, 0.28, 0.03);
  vec3 gold = vec3(1.75, 0.88, 0.22);
  vec3 core = vec3(2.40, 2.15, 1.65);
  vec3 col = mix(vec3(0.0), ember, smoothstep(0.05, 0.30, t));
  col = mix(col, orange, smoothstep(0.28, 0.58, t));
  col = mix(col, gold, smoothstep(0.55, 0.84, t));
  col = mix(col, core, smoothstep(0.82, 1.15, t));
  return col;
}

// ============================================================
// MODE 0: PHOTOREALISTIC VOLUMETRIC FIRE & CARBON SMOKE BANNER
// ============================================================
vec4 renderApiBanner(vec2 uv) {
  float t = u_time + u_seed * 19.3;
  vec2 mp = vec2(u_mouse.x, 1.0 - u_mouse.y);
  vec2 deltaM = (uv - mp) * vec2(u_aspect, 1.0);
  float distM = length(deltaM);
  float mouseInfl = u_hover * exp(-distM * 2.8);

  // Aspect-normalized physical coordinates
  vec2 p = vec2((uv.x - 0.5) * u_aspect, uv.y);

  // Keep slight dark atmospheric shelter on far-left where typography lives
  float stageMask = mix(0.48, 1.12, smoothstep(-0.15, 0.95, uv.x));
  if (u_compact > 0.5) {
    stageMask = mix(0.62, 1.10, smoothstep(0.05, 0.88, uv.x));
  }

  // Upward buoyancy stretching plumes vertically ~1.8:1 + interactive thermal wind bending near pointer
  vec2 flow = vec2(p.x * 2.85, p.y * 1.55);
  flow.x += sin(uv.y * 5.6 - t * 1.8) * 0.16 - deltaM.x * mouseInfl * 1.25;
  flow.y -= t * 0.98 + mouseInfl * 0.35;

  // Domain-warped fluid turbulence
  vec2 q = vec2(
    fbm(flow + vec2(0.0, -t * 0.45)),
    fbm(flow + vec2(5.2, 1.3 - t * 0.55))
  );
  vec2 r = vec2(
    fbm(flow + 2.65 * q + vec2(1.7, 9.2 - t * 0.72)),
    fbm(flow + 2.65 * q + vec2(8.3, 2.8 - t * 0.65))
  );
  float turb = fbm(flow + 2.4 * r);

  // Fine high-frequency flickering heat filaments
  float detail = fbm3(flow * 2.7 - vec2(q.x * 1.6, t * 1.65));

  // Vertical combustion profile anchored at molten hearth along lower rim
  float heightDecay = pow(1.0 - smoothstep(0.02, 0.95, uv.y), 1.45);
  float hearthGlow = exp(-uv.y * 6.5) * (0.65 + 0.35 * sin(uv.x * 14.0 + t * 2.1));

  float heat = (turb * 0.82 + detail * 0.38) * (0.35 + 1.05 * heightDecay) * stageMask;
  heat += hearthGlow * 0.34 * stageMask;
  heat += mouseInfl * (0.28 + 0.25 * detail);
  heat -= (1.0 - heightDecay) * 0.24;

  // Curling dark carbon smoke silhouettes billowing above embers
  vec2 smokeUv = p * 1.85 - vec2(q.x * 0.45, t * 0.38);
  float smokeNoise = fbm(smokeUv + r * 0.85);
  float smokeMask = smoothstep(0.42, 0.78, smokeNoise) * smoothstep(0.10, 0.86, uv.y);

  // Charcoal volcanic backdrop with warm ambient furnace scatter
  vec3 bgCol = vec3(0.032, 0.020, 0.018);
  bgCol += vec3(0.14, 0.028, 0.008) * (0.45 * heightDecay + 0.55 * hearthGlow) * stageMask;

  // Composite soot occlusion before luminous flame cores so smoke casts physical depth
  vec3 fireCol = blackbodyFire(heat * 1.08);
  float fireDensity = smoothstep(0.14, 0.62, heat);

  vec3 col = mix(bgCol, bgCol * 0.42, smokeMask * 0.72);
  col = mix(col, col + fireCol * (0.78 + 0.22 * (1.0 - smokeMask)), fireDensity);
  // Subtle incandescent bounce light on smoke edges
  col += vec3(0.32, 0.08, 0.015) * smokeMask * smoothstep(0.24, 0.7, heat) * 0.45;

  // Dark subtle left-edge contrast veil for readable display typography
  float textGuard = smoothstep(0.55, 0.0, uv.x) * (1.0 - 0.35 * u_compact);
  col = mix(col, col * 0.62, textGuard * 0.55);

  return vec4(acesFilmic(col), 0.96);
}

// ============================================================
// MODE 1: WEBB / HUBBLE INCLINED SPIRAL GALAXY & DUST LANES
// ============================================================
vec4 renderGalaksiBanner(vec2 uv) {
  float t = mod(u_time + u_seed * 17.3, 628.3185);
  vec2 mp = vec2(u_mouse.x, 1.0 - u_mouse.y);
  vec2 parallax = (mp - 0.5) * u_hover * 0.045;

  // Position galaxy core balanced right-of-center so left names & right metrics stay crisp
  vec2 center = mix(vec2(0.73, 0.50), vec2(0.56, 0.52), u_compact) + parallax * 0.45;
  vec2 d = vec2((uv.x - center.x) * u_aspect, uv.y - center.y);

  // Perspective scale calibrated to keep spiral arms lush & un-squished on wide leaderboard rows
  float scaleDisk = mix(1.0, 0.82, u_compact);
  d /= scaleDisk;

  float tiltAngle = -0.30 + parallax.y * 0.55;
  float cs = cos(tiltAngle);
  float sn = sin(tiltAngle);
  vec2 dp = mat2(cs, -sn, sn, cs) * d;
  dp.y *= mix(1.95, 1.75, u_compact);

  float r = length(dp);
  float ang = atan(dp.y, dp.x);

  // Rotate nebula coordinate field smoothly in Euclidean 2D space (eliminates cos/log folding moire)
  float rotAng = -t * 0.075 + 0.55 / (r + 0.42);
  float rc = cos(rotAng);
  float rs = sin(rotAng);
  vec2 smoothDiskUv = mat2(rc, -rs, rs, rc) * dp;

  float nGas = fbm3(smoothDiskUv * 2.15 + vec2(t * 0.018, -t * 0.014));
  float nDetail = fbm3(smoothDiskUv * 4.10 - vec2(nGas * 0.65, t * 0.012));

  // Continuous logarithmic spiral arms modulated by smooth organic clouds
  float phaseTwist = log(max(r, 0.035)) * 2.35 - t * 0.11 + ang * 2.0 + (nGas - 0.5) * 1.45;
  float armWave = 0.5 + 0.5 * cos(phaseTwist);
  float spurWave = 0.5 + 0.5 * cos(phaseTwist * 2.0 - 1.1 + (nDetail - 0.5) * 1.2);
  float armDensity = pow(armWave, 2.2) * 0.72 + pow(spurWave, 3.0) * 0.26;

  // Radial disk falloff & soft golden core without blinding white hotspots behind text
  float diskExtent = mix(1.05, 0.92, u_compact);
  float radialFade = exp(-r * (1.65 / diskExtent)) * smoothstep(diskExtent * 1.6, 0.04, r);
  float bulge = exp(-r * r * mix(16.0, 20.0, u_compact)) * 0.88;
  float corePinpoint = exp(-r * r * 95.0) * 0.75;

  // Subtle dark cosmic dust absorption lanes along concave inner arm edges
  float innerDustWave = 0.5 + 0.5 * sin(phaseTwist + 0.42);
  float dustMask = pow(innerDustWave, 2.4) * smoothstep(0.32, 0.74, nDetail) * smoothstep(0.08, 0.42, r) * radialFade;

  // Deep cosmic sky & subtle outer ambient haze
  vec3 voidBg = vec3(0.014, 0.018, 0.036);
  vec2 bgUv = vec2((uv.x - 0.5) * u_aspect, uv.y) * 1.15 + parallax * 0.5;
  float bgNebula = fbm3(bgUv + vec2(t * 0.01, 0.0));
  vec3 bgHaze = mix(vec3(0.016, 0.024, 0.054), vec3(0.048, 0.038, 0.092), smoothstep(0.28, 0.82, bgNebula));

  // Stellar emission palette: warm gold bulge -> cobalt/sapphire arms -> soft rose H-alpha knots
  vec3 oldBulgeCol = vec3(1.05, 0.84, 0.58);
  vec3 youngArmCol = vec3(0.38, 0.62, 1.08);
  vec3 hAlphaKnotCol = vec3(0.88, 0.34, 0.56);
  vec3 oiiiTraceCol = vec3(0.28, 0.72, 0.86);

  float hKnotMask = pow(smoothstep(0.55, 0.85, nDetail), 2.0) * armDensity * radialFade;
  vec3 armCol = mix(youngArmCol, oiiiTraceCol, smoothstep(0.38, 0.76, nGas) * 0.45);
  armCol = mix(armCol, hAlphaKnotCol, clamp(hKnotMask * 1.65, 0.0, 0.55));

  vec3 galaxyLight =
    armCol * armDensity * radialFade * (0.68 + 0.58 * nGas) * 1.05 +
    oldBulgeCol * (bulge * 0.72 + corePinpoint * (1.0 - 0.35 * u_compact));

  // Attenuate starlight along dark interstellar dust lanes cleanly
  galaxyLight *= (1.0 - dustMask * 0.68);
  galaxyLight += vec3(0.14, 0.06, 0.03) * dustMask * 0.14;

  // Interactive gravitational lensing shimmer near pointer
  float distCursor = length(vec2((uv.x - mp.x) * u_aspect, uv.y - mp.y));
  float lensHalo = exp(-abs(distCursor - 0.11) * 30.0) * u_hover * 0.22
                 + exp(-distCursor * 6.0) * u_hover * 0.14;
  vec3 lensTint = vec3(0.50, 0.74, 1.10) * lensHalo;

  vec3 col = voidBg + bgHaze * 0.42 + galaxyLight + lensTint;

  // Keep left typography zone & compact row metrics crisply readable
  float leftShade = smoothstep(0.46, 0.0, uv.x) * (1.0 - 0.25 * u_compact);
  float compactSoften = u_compact * 0.18;
  col = mix(col, voidBg + bgHaze * 0.32, clamp(leftShade * 0.45 + compactSoften, 0.0, 0.62));

  return vec4(acesFilmic(col), 0.97);
}

// ============================================================
// MODE 2: DARK-FANTASY SPECTRAL CAUSTIC MIST & WISPS (SOUL)
// ============================================================
vec4 renderSoulBanner(vec2 uv) {
  float t = u_time + u_seed * 13.7;
  vec2 mp = vec2(u_mouse.x, 1.0 - u_mouse.y);
  vec2 deltaM = (uv - mp) * vec2(u_aspect, 1.0);
  float distM = length(deltaM);

  // Magnetic spectral pull distorting cold-plasma field smoothly around pointer
  vec2 p = vec2((uv.x - 0.5) * u_aspect, uv.y - 0.5);
  vec2 warpPush = deltaM / (distM * distM + 0.12) * (0.042 * u_hover * exp(-distM * 2.1));
  vec2 sp = p * 1.75 - warpPush;

  // Two opposing organic flow vectors for ectoplasmic tendrils
  vec2 q = vec2(
    fbm(sp + vec2(t * 0.16, -t * 0.09)),
    fbm(sp + vec2(-t * 0.12, t * 0.14) + vec2(4.1, 7.3))
  );
  vec2 r = vec2(
    fbm(sp + 2.35 * q + vec2(t * 0.21, 3.2)),
    fbm(sp + 2.35 * q + vec2(6.8, -t * 0.18))
  );

  // Ridged caustic filaments (sharp silk-like plasma veins rather than blobs!)
  float fieldA = fbm(sp + 2.15 * r);
  float ridgeA = 1.0 - abs(fieldA * 2.0 - 1.0);
  float causticA = pow(clamp(ridgeA, 0.0, 1.0), 4.2);

  float fieldB = fbm(sp * 1.35 - 1.85 * q + vec2(-t * 0.15, t * 0.11));
  float ridgeB = 1.0 - abs(fieldB * 2.0 - 1.0);
  float causticB = pow(clamp(ridgeB, 0.0, 1.0), 3.6);

  // Volumetric nocturnal mist clouds giving three-dimensional shadow occlusion
  float mist = fbm3(sp * 1.15 - vec2(t * 0.08, t * 0.04) + q * 0.7);
  float mistVeil = smoothstep(0.32, 0.82, mist);

  // Spectral chiaroscuro palette: abyssal void + seafoam ectoplasm + bruised amethyst
  vec3 abyssCol = vec3(0.015, 0.025, 0.042);
  vec3 tealFogCol = vec3(0.035, 0.16, 0.17);
  vec3 jadeCaustic = vec3(0.18, 0.92, 0.82);
  vec3 iceCore = vec3(0.85, 1.15, 1.12);
  vec3 violetDisperse = vec3(0.42, 0.22, 0.88);

  vec3 col = mix(abyssCol, tealFogCol, mistVeil * 0.68);
  col += violetDisperse * causticB * (0.45 + 0.55 * (1.0 - mistVeil)) * 0.85;
  col += mix(jadeCaustic, iceCore, pow(causticA, 2.0)) * causticA * (0.68 + 0.52 * u_hover);

  // Bioluminescent bloom near pointer wake
  float wakeGlow = exp(-distM * 3.8) * u_hover;
  col += vec3(0.24, 0.88, 0.82) * wakeGlow * (0.28 + 0.55 * causticA);

  // Soft edge framing toward right & depth darkening behind left typography
  float leftKeep = smoothstep(0.55, 0.0, uv.x) * (1.0 - 0.3 * u_compact);
  col = mix(col, col * 0.58, leftKeep * 0.48);

  return vec4(acesFilmic(col), 0.97);
}

// ============================================================
// MODES 3, 4, 5: VOLUMETRIC AVATAR CORONA / ACCRETION / VORTEX RINGS
// ============================================================
vec4 renderAvatarRing(vec2 uv, int themeMode) {
  float t = u_time + u_seed * 11.1;
  // uv centered at 0,0 spanning [-1, 1] across decoration wrapper (inset -34% -> avatar edge ~ 0.585)
  vec2 p = (uv - 0.5) * 2.0;
  float r = length(p);
  float ang = atan(p.y, p.x);

  // Avatar circular cutout: wrap the outer rim bevel sharply without encroaching on the avatar face
  float innerCut = smoothstep(0.565, 0.602, r);
  float outerCut = 1.0 - smoothstep(0.78, 0.99, r);
  float ringBand = exp(-pow((r - 0.618) / mix(0.082, 0.068, u_hover), 2.0));

  if (themeMode == 3) {
    // API RING: turbulent asymmetric corona plasma flaring off dark rim
    vec2 polar = vec2(cos(ang) * 2.6, sin(ang) * 2.6);
    float radialScroll = r * 4.8 - t * 2.25;
    vec2 warp = vec2(
      fbm3(polar + vec2(radialScroll * 0.45, t * 0.8)),
      fbm3(polar + vec2(4.2, radialScroll * 0.55 - t * 0.7))
    );
    float flameNoise = fbm(polar * 1.45 + warp * 1.7 + vec2(0.0, -radialScroll * 0.65));
    float flameReach = smoothstep(0.92 - 0.28 * flameNoise, 0.56, r);
    float intensity = (ringBand * (0.72 + 0.68 * flameNoise) + flameReach * flameNoise * 0.85) * (1.0 + 0.28 * u_hover);
    intensity *= innerCut * (1.0 - smoothstep(0.84, 0.995, r));

    vec3 col = blackbodyFire(intensity * 1.25);
    float alpha = clamp(intensity * 1.45, 0.0, 0.98) * innerCut;
    col = acesFilmic(col);
    return vec4(col * alpha, alpha);
  }

  if (themeMode == 4) {
    // GALAKSI RING: 3D tilted equatorial accretion halo + gravitational photon ring
    float tilt = -0.38;
    float cs = cos(tilt);
    float sn = sin(tilt);
    vec2 tp = mat2(cs, -sn, sn, cs) * p;
    vec2 diskP = vec2(tp.x, tp.y * 2.45);
    float dr = length(diskP);
    float da = atan(diskP.y, diskP.x);

    float photonRing = exp(-pow((r - 0.598) / 0.020, 2.0)) * 1.35;
    float diskGlow = exp(-pow((dr - 0.76) / 0.155, 2.0));
    float ringRot = -t * 0.65 + 0.5 / (dr + 0.3);
    vec2 ringUv = mat2(cos(ringRot), -sin(ringRot), sin(ringRot), cos(ringRot)) * diskP;
    float cloudR = fbm3(ringUv * 2.4 + vec2(t * 0.08));
    float armMod = 0.5 + 0.5 * cos(da * 2.0 + log(max(dr, 0.04)) * 2.6 - t * 1.15 + (cloudR - 0.5) * 1.2);
    float gas = mix(cloudR, armMod, 0.45);
    float dust = smoothstep(0.45, 0.78, fbm3(ringUv * 3.8 + vec2(t * 0.18)));

    // Only front-lower tilted arc shows slightly over outer rim; keep face strictly clean via innerCut
    vec3 ringCol = mix(vec3(0.32, 0.56, 1.05), vec3(0.75, 0.88, 1.25), gas) * photonRing;
    vec3 accCol = mix(vec3(0.38, 0.52, 1.05), vec3(0.95, 0.45, 0.68), smoothstep(0.55, 0.85, gas)) * diskGlow * (0.45 + 0.9 * gas);
    accCol *= (1.0 - dust * 0.65);

    vec3 total = (ringCol + accCol) * (1.0 + 0.25 * u_hover) * innerCut * (1.0 - smoothstep(0.88, 1.0, r));
    float alpha = clamp((photonRing * 0.95 + diskGlow * (0.38 + 0.75 * gas)) * innerCut * (1.0 - smoothstep(0.88, 1.0, r)), 0.0, 0.96);
    return vec4(acesFilmic(total) * alpha, alpha);
  }

  // SOUL RING (5): spiraling bioluminescent spectral tendrils + wispy vortex haze
  float swirlA = ang + (r - 0.55) * 4.6 - t * 1.35;
  vec2 sp = vec2(cos(swirlA), sin(swirlA)) * (r * 2.8);
  float n1 = fbm(sp + vec2(t * 0.35, -t * 0.28));
  float ridge = pow(clamp(1.0 - abs(n1 * 2.0 - 1.0), 0.0, 1.0), 3.0);
  float halo = (ringBand * 0.68 + ridge * (1.0 - smoothstep(0.56, 0.96, r)) * 0.95) * (1.0 + 0.28 * u_hover);
  float mask = innerCut * outerCut;

  vec3 col = mix(vec3(0.38, 0.18, 0.82), vec3(0.18, 0.94, 0.84), smoothstep(0.25, 0.75, ridge));
  col = mix(col, vec3(0.88, 1.15, 1.12), smoothstep(0.65, 1.0, ridge)) * halo * 1.15;
  float alpha = clamp(halo * 1.25 * mask, 0.0, 0.96);
  return vec4(acesFilmic(col) * alpha, alpha);
}

void main() {
  if (u_mode == 0) {
    gl_FragColor = renderApiBanner(v_uv);
  } else if (u_mode == 1) {
    gl_FragColor = renderGalaksiBanner(v_uv);
  } else if (u_mode == 2) {
    gl_FragColor = renderSoulBanner(v_uv);
  } else {
    gl_FragColor = renderAvatarRing(v_uv, u_mode);
  }
}
`;

// ============================================================
// SINGLETON SHARED WEBGL RENDERER + 2D PROCEDURAL FALLBACK
// ============================================================

const GL_MAX_W = 1024;
const GL_MAX_H = 512;

let sharedGlState = null;

function initSharedWebGL() {
  if (sharedGlState !== null) return sharedGlState;
  if (typeof document === 'undefined') return null;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = GL_MAX_W;
    canvas.height = GL_MAX_H;
    const gl = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      sharedGlState = false;
      return null;
    }

    const compileShader = (type, source) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, source);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compileShader(gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) {
      sharedGlState = false;
      return null;
    }

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      sharedGlState = false;
      return null;
    }

    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const aPos = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    gl.useProgram(prog);
    const uniforms = {
      u_res: gl.getUniformLocation(prog, 'u_res'),
      u_time: gl.getUniformLocation(prog, 'u_time'),
      u_mode: gl.getUniformLocation(prog, 'u_mode'),
      u_mouse: gl.getUniformLocation(prog, 'u_mouse'),
      u_hover: gl.getUniformLocation(prog, 'u_hover'),
      u_seed: gl.getUniformLocation(prog, 'u_seed'),
      u_compact: gl.getUniformLocation(prog, 'u_compact'),
      u_aspect: gl.getUniformLocation(prog, 'u_aspect'),
    };

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      sharedGlState = null;
    });

    sharedGlState = { canvas, gl, prog, uniforms };
    return sharedGlState;
  } catch {
    sharedGlState = false;
    return null;
  }
}

function drawShaderToCanvas(targetCtx, targetW, targetH, params) {
  const glState = initSharedWebGL();
  if (!glState) return false;

  const { canvas: glCanvas, gl, prog, uniforms } = glState;
  if (gl.isContextLost()) {
    sharedGlState = null;
    return false;
  }

  const aspect = Math.max(0.25, targetW / Math.max(1, targetH));
  // Match true aspect ratio cleanly up to 1024x512 so wide leaderboard rows never alias
  let drawW = params.isRing
    ? Math.max(112, Math.min(256, Math.round(targetW * 1.5)))
    : Math.max(256, Math.min(GL_MAX_W, Math.round(targetW * 0.92)));
  let drawH = params.isRing
    ? drawW
    : Math.max(48, Math.min(GL_MAX_H, Math.round(drawW / aspect)));
  if (drawH > GL_MAX_H) {
    drawH = GL_MAX_H;
    drawW = Math.max(96, Math.min(GL_MAX_W, Math.round(drawH * aspect)));
  }

  gl.useProgram(prog);
  // Viewport sits cleanly at TOP-LEFT in 2D Canvas source space (y = GL_MAX_H - drawH in WebGL)
  gl.viewport(0, GL_MAX_H - drawH, drawW, drawH);
  gl.scissor(0, GL_MAX_H - drawH, drawW, drawH);
  gl.enable(gl.SCISSOR_TEST);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);

  gl.uniform2f(uniforms.u_res, drawW, drawH);
  gl.uniform1f(uniforms.u_time, params.time);
  gl.uniform1i(uniforms.u_mode, params.mode);
  gl.uniform2f(uniforms.u_mouse, params.mouseX, params.mouseY);
  gl.uniform1f(uniforms.u_hover, params.hover);
  gl.uniform1f(uniforms.u_seed, params.seed);
  gl.uniform1f(uniforms.u_compact, params.compact ? 1.0 : 0.0);
  gl.uniform1f(uniforms.u_aspect, aspect);

  gl.drawArrays(gl.TRIANGLES, 0, 6);

  targetCtx.save();
  targetCtx.imageSmoothingEnabled = true;
  targetCtx.imageSmoothingQuality = 'high';
  if (params.isRing) {
    targetCtx.drawImage(glCanvas, 0, 0, drawW, drawH, 0, 0, targetW, targetH);
  } else {
    targetCtx.drawImage(glCanvas, 0.5, 0.5, drawW - 1, drawH - 1, 0, 0, targetW, targetH);
  }
  targetCtx.restore();
  return true;
}

// ============================================================
// PROCEDURAL CANVAS 2D FALLBACK (ZERO SVG / ZERO FLAT WAVES)
// ============================================================
let fallbackCloudCache = null;

function getFallbackFbmSprings() {
  if (fallbackCloudCache || typeof document === 'undefined') return fallbackCloudCache;
  const size = 96;
  const makePlume = (stops) => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const half = size * 0.5;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const nx = (x - half) / half;
        const ny = (y - half) / half;
        const r = Math.hypot(nx, ny);
        if (r >= 1) continue;
        // Multi-octave trigonometric pseudo-fBm
        const n =
          0.5 * Math.sin(nx * 4.1 + Math.cos(ny * 3.7)) +
          0.3 * Math.cos(nx * 8.3 - ny * 7.1) +
          0.2 * Math.sin((nx + ny) * 14.2);
        const falloff = Math.pow(Math.max(0, 1 - r), 2.1) * Math.max(0.1, 0.72 + n * 0.35);
        const idx = (y * size + x) * 4;
        data[idx] = stops[0];
        data[idx + 1] = stops[1];
        data[idx + 2] = stops[2];
        data[idx + 3] = Math.min(255, Math.round(falloff * stops[3]));
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  };
  fallbackCloudCache = {
    fire: makePlume([255, 132, 34, 155]),
    smoke: makePlume([18, 12, 12, 140]),
    galaxy: makePlume([110, 155, 255, 135]),
    soul: makePlume([45, 224, 198, 130]),
  };
  return fallbackCloudCache;
}

function draw2DFallbackBackdrop(ctx, w, h, params) {
  const sprites = getFallbackFbmSprings();
  if (!sprites) return;
  const t = params.time + params.seed * 7;

  if (params.isRing) {
    const cx = w * 0.5;
    const cy = h * 0.5;
    const rRing = w * 0.31;
    const sprite =
      params.mode === 3 ? sprites.fire : params.mode === 4 ? sprites.galaxy : sprites.soul;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + t * (params.mode === 4 ? 0.6 : -0.9);
      const sx = cx + Math.cos(a) * rRing;
      const sy = cy + Math.sin(a) * rRing;
      const sz = w * 0.24;
      ctx.globalAlpha = 0.28 + 0.14 * Math.sin(t * 2 + i);
      ctx.drawImage(sprite, sx - sz * 0.5, sy - sz * 0.5, sz, sz);
    }
    // Cut out center circle so avatar face remains untouched
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.292, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.fillStyle =
    params.mode === 0 ? '#0c0807' : params.mode === 1 ? '#040712' : '#050912';
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
  const sprite =
    params.mode === 0 ? sprites.fire : params.mode === 1 ? sprites.galaxy : sprites.soul;
  for (let i = 0; i < 10; i++) {
    const px = ((i / 9) * w + Math.sin(t * 0.5 + i * 1.7) * 28) % (w + 60);
    const py =
      params.mode === 0
        ? h * (0.85 - ((t * 0.25 + i * 0.13) % 0.72))
        : h * (0.5 + Math.cos(t * 0.4 + i) * 0.24);
    const sz = Math.max(48, h * (0.75 + (i % 3) * 0.22));
    ctx.globalAlpha = 0.34;
    ctx.drawImage(sprite, px - sz * 0.5, py - sz * 0.5, sz, sz);
  }
  ctx.restore();
}

// ============================================================
// NATIVE HIGH-DPI PHYSICS PARTICLE & OPTICS SYSTEMS
// ============================================================

function createSeededRng(seedNum) {
  let s = Math.floor((seedNum + 1) * 987654.321) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function initParticleState(theme, surfaceKind, w, h, seed, compact) {
  const rng = createSeededRng(seed);
  const isRing = surfaceKind === 'ring';

  if (theme === 'api') {
    const count = isRing ? 18 : compact ? 22 : 44;
    const embers = [];
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const dist = isRing ? 0.295 + rng() * 0.08 : 0;
      const x = isRing ? w * 0.5 + Math.cos(a) * w * dist : (0.12 + rng() * 0.88) * w;
      const y = isRing ? h * 0.5 + Math.sin(a) * h * dist : h * (0.15 + rng() * 0.85);
      embers.push({
        x,
        y,
        px: x,
        py: y,
        vx: (rng() - 0.5) * 14,
        vy: -(16 + rng() * 44),
        life: rng(),
        speed: 0.26 + rng() * 0.55,
        size: isRing ? 0.7 + rng() * 1.15 : 0.75 + rng() * 1.7,
        temp: 0.55 + rng() * 0.45,
        phase: rng() * Math.PI * 2,
      });
    }
    return { embers };
  }

  if (theme === 'galaksi') {
    const count = isRing ? 22 : compact ? 34 : 88;
    const planckColors = [
      [206, 224, 255], // O-type blue-white
      [248, 250, 255], // A-type pure white
      [255, 241, 212], // G-type warm solar
      [255, 209, 168], // K-type amber giant
    ];
    const stars = [];
    for (let i = 0; i < count; i++) {
      const z = 0.22 + rng() * 0.78;
      const bright = !isRing && i < (compact ? 2 : 3);
      stars.push({
        x: rng() * w,
        y: rng() * h,
        ang: rng() * Math.PI * 2,
        orbitR: isRing ? 0.305 + rng() * 0.145 : 0,
        orbitSpd: (0.14 + rng() * 0.28) * (rng() > 0.2 ? 1 : -0.6),
        z,
        size: bright ? 1.55 + rng() * 0.55 : (0.45 + rng() * 1.1) * (0.45 + z * 0.55),
        bright,
        col: planckColors[Math.floor(rng() * planckColors.length)],
        phase: rng() * Math.PI * 2,
        twinkleSpd: 1.2 + rng() * 2.8,
      });
    }
    return { stars };
  }

  // Soul: continuous multi-node fluid ribbons + fine bokeh dust motes
  const wispCount = isRing ? 5 : compact ? 4 : 7;
  const wisps = [];
  for (let i = 0; i < wispCount; i++) {
    const nodes = [];
    const baseAngle = (i / wispCount) * Math.PI * 2;
    const sx = isRing
      ? w * 0.5 + Math.cos(baseAngle) * w * 0.325
      : (0.18 + rng() * 0.74) * w;
    const sy = isRing
      ? h * 0.5 + Math.sin(baseAngle) * h * 0.325
      : (0.2 + rng() * 0.65) * h;
    for (let k = 0; k < 10; k++) {
      nodes.push({ x: sx, y: sy });
    }
    wisps.push({
      nodes,
      x: sx,
      y: sy,
      angle: baseAngle,
      orbitR: isRing ? 0.31 + (i % 3) * 0.036 : 0,
      speed: isRing ? (0.85 + rng() * 0.55) : (22 + rng() * 24),
      hue: rng() > 0.35 ? 'cyan' : 'violet',
      phase: rng() * Math.PI * 2,
    });
  }
  const sporesCount = isRing ? 12 : compact ? 16 : 36;
  const spores = [];
  for (let i = 0; i < sporesCount; i++) {
    spores.push({
      x: rng() * w,
      y: rng() * h,
      vx: (rng() - 0.5) * 10,
      vy: -(4 + rng() * 14),
      size: 0.6 + rng() * 1.6,
      alpha: 0.25 + rng() * 0.55,
      phase: rng() * Math.PI * 2,
    });
  }
  return { wisps, spores };
}

function stepAndDrawParticles(ctx, w, h, dt, time, state, ctrl) {
  const { theme, surfaceKind, mouseX, mouseY, hover, compact } = ctrl;
  const isRing = surfaceKind === 'ring';
  const mx = mouseX * w;
  const my = mouseY * h;

  if (theme === 'api') {
    const embers = state.particles.embers;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    for (let i = 0; i < embers.length; i++) {
      const e = embers[i];
      e.px = e.x;
      e.py = e.y;
      e.life += dt * e.speed;

      if (e.life >= 1) {
        e.life = 0;
        if (isRing) {
          const a = Math.random() * Math.PI * 2;
          const r = w * (0.295 + Math.random() * 0.045);
          e.x = w * 0.5 + Math.cos(a) * r;
          e.y = h * 0.5 + Math.sin(a) * r;
          // Tangential swirl + outward escape velocity
          e.vx = Math.cos(a) * (12 + Math.random() * 16) - Math.sin(a) * 20;
          e.vy = Math.sin(a) * (12 + Math.random() * 16) + Math.cos(a) * 20 - 12;
        } else {
          e.x = (0.14 + Math.random() * 0.84) * w;
          e.y = h * (0.78 + Math.random() * 0.22);
          e.vx = (Math.random() - 0.5) * 18;
          e.vy = -(18 + Math.random() * (compact ? 28 : 48));
        }
        e.px = e.x;
        e.py = e.y;
      }

      // Curl turbulence + pointer thermal updraft attraction
      const curlX = Math.sin(time * 2.4 + e.phase + e.y * 0.05) * 16;
      const curlY = Math.cos(time * 1.9 + e.phase + e.x * 0.04) * 6;
      if (!isRing && hover > 0.05) {
        const dx = mx - e.x;
        const dy = my - e.y;
        const d = Math.hypot(dx, dy);
        if (d < 140 && d > 1) {
          const pull = (1 - d / 140) * hover * 48;
          e.vx += (dx / d) * pull * dt;
          e.vy += ((dy / d) * 0.4 - 0.6) * pull * dt;
        }
      }

      e.x += (e.vx + curlX) * dt;
      e.y += (e.vy + curlY) * dt;

      const fade = Math.sin(e.life * Math.PI);
      const alpha = fade * (0.5 + 0.45 * e.temp);
      if (alpha < 0.03) continue;

      const rCol = 255;
      const gCol = Math.round(115 + 125 * (1 - e.life) * e.temp);
      const bCol = Math.round(35 + 145 * Math.pow(Math.max(0, 1 - e.life), 2));

      // Draw motion streak + bright hot ember core
      ctx.strokeStyle = `rgba(${rCol}, ${gCol}, ${bCol}, ${(alpha * 0.88).toFixed(3)})`;
      ctx.lineWidth = e.size * (0.75 + 0.4 * (1 - e.life));
      ctx.beginPath();
      ctx.moveTo(e.px, e.py);
      ctx.lineTo(e.x, e.y);
      ctx.stroke();

      ctx.fillStyle = `rgba(255, 244, 210, ${(alpha * 0.65).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.size * 0.52, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (theme === 'galaksi') {
    const stars = state.particles.stars;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pxOff = (mouseX - 0.5) * hover * (compact ? 7 : 18);
    const pyOff = (mouseY - 0.5) * hover * (compact ? 5 : 12);

    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      let drawX;
      let drawY;

      if (isRing) {
        s.ang += dt * s.orbitSpd;
        const rad = w * s.orbitR;
        drawX = w * 0.5 + Math.cos(s.ang) * rad;
        // Slightly foreshortened inclination
        drawY = h * 0.5 + Math.sin(s.ang) * rad * 0.86;
        const distFromCenter = Math.hypot(drawX - w * 0.5, drawY - h * 0.5);
        if (distFromCenter < w * 0.298) continue;
      } else {
        drawX = ((s.x + pxOff * s.z) % w + w) % w;
        drawY = ((s.y + pyOff * s.z) % h + h) % h;
      }

      const twinkle = 0.55 + 0.45 * Math.sin(time * s.twinkleSpd + s.phase);
      const alpha = (0.35 + 0.62 * s.z) * twinkle;
      const [cr, cg, cb] = s.col;

      ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(drawX, drawY, s.size, 0, Math.PI * 2);
      ctx.fill();

      // Razor-thin 1px optical telescope diffraction spike ONLY on 2-3 bright foreground stars
      if (s.bright) {
        const spikeLen = s.size * (6.2 + twinkle * 2.5);
        const gradH = ctx.createLinearGradient(drawX - spikeLen, drawY, drawX + spikeLen, drawY);
        gradH.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        gradH.addColorStop(0.5, `rgba(255, 255, 255, ${(alpha * 0.82).toFixed(3)})`);
        gradH.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        ctx.strokeStyle = gradH;
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(drawX - spikeLen, drawY);
        ctx.lineTo(drawX + spikeLen, drawY);
        ctx.stroke();

        const gradV = ctx.createLinearGradient(drawX, drawY - spikeLen, drawX, drawY + spikeLen);
        gradV.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        gradV.addColorStop(0.5, `rgba(255, 255, 255, ${(alpha * 0.72).toFixed(3)})`);
        gradV.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        ctx.strokeStyle = gradV;
        ctx.beginPath();
        ctx.moveTo(drawX, drawY - spikeLen);
        ctx.lineTo(drawX, drawY + spikeLen);
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  // Soul: tapered ghostly silk ribbons + floating atmospheric spores
  const { wisps, spores } = state.particles;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 0; i < wisps.length; i++) {
    const wp = wisps[i];
    if (isRing) {
      wp.angle += dt * wp.speed;
      const rad = w * (wp.orbitR + 0.025 * Math.sin(time * 2.1 + wp.phase));
      wp.x = w * 0.5 + Math.cos(wp.angle) * rad;
      wp.y = h * 0.5 + Math.sin(wp.angle) * rad;
    } else {
      const steer =
        Math.sin(time * 0.95 + wp.phase) * 0.9 +
        Math.cos(time * 0.52 + wp.y * 0.03) * 0.65;
      wp.angle += steer * dt;
      let vx = Math.cos(wp.angle) * wp.speed;
      let vy = Math.sin(wp.angle) * wp.speed * 0.52;

      if (hover > 0.05) {
        const dx = mx - wp.x;
        const dy = my - wp.y;
        const d = Math.hypot(dx, dy);
        if (d < 190 && d > 8) {
          const pull = (1 - d / 190) * hover * 42;
          vx += (dx / d) * pull;
          vy += (dy / d) * pull;
        }
      }

      wp.x += vx * dt;
      wp.y += vy * dt;

      // Soft wrap across canvas boundaries cleanly resetting trail nodes
      let wrapped = false;
      if (wp.x < -16) { wp.x = w + 16; wrapped = true; }
      else if (wp.x > w + 16) { wp.x = -16; wrapped = true; }
      if (wp.y < 8) { wp.y = h - 8; wrapped = true; }
      else if (wp.y > h - 8) { wp.y = 8; wrapped = true; }
      if (wrapped) {
        for (let k = 0; k < wp.nodes.length; k++) {
          wp.nodes[k].x = wp.x;
          wp.nodes[k].y = wp.y;
        }
      }
    }

    // Shift Verlet ribbon chain
    for (let k = wp.nodes.length - 1; k > 0; k--) {
      wp.nodes[k].x += (wp.nodes[k - 1].x - wp.nodes[k].x) * Math.min(1, dt * 15);
      wp.nodes[k].y += (wp.nodes[k - 1].y - wp.nodes[k].y) * Math.min(1, dt * 15);
    }
    wp.nodes[0].x = wp.x;
    wp.nodes[0].y = wp.y;

    // Render smooth tapered ribbon segments
    for (let k = 0; k < wp.nodes.length - 1; k++) {
      const a = wp.nodes[k];
      const b = wp.nodes[k + 1];
      const frac = 1 - k / (wp.nodes.length - 1);
      const rgb =
        wp.hue === 'cyan'
          ? k < 2
            ? '216, 255, 250'
            : '45, 212, 191'
          : k < 2
            ? '226, 212, 255'
            : '139, 92, 246';
      ctx.strokeStyle = `rgba(${rgb}, ${(frac * frac * (isRing ? 0.55 : 0.48)).toFixed(3)})`;
      ctx.lineWidth = (isRing ? 2.4 : compact ? 2.6 : 3.8) * frac;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  for (let i = 0; i < spores.length; i++) {
    const sp = spores[i];
    sp.x += (sp.vx + Math.sin(time * 1.4 + sp.phase) * 7) * dt;
    sp.y += sp.vy * dt;
    if (sp.y < -4) {
      sp.y = h + 4;
      sp.x = Math.random() * w;
    }
    if (sp.x < -4) sp.x = w + 4;
    if (sp.x > w + 4) sp.x = -4;
    if (isRing) {
      const dC = Math.hypot(sp.x - w * 0.5, sp.y - h * 0.5);
      if (dC < w * 0.305 || dC > w * 0.49) continue;
    }
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.1 + sp.phase);
    ctx.fillStyle = `rgba(153, 246, 228, ${(sp.alpha * pulse).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ============================================================
// GLOBAL SINGLE-LOOP SCHEDULER & CANVAS CONTROLLER MOUNTING
// ============================================================

const activeControllers = new Set();
let rafId = 0;
let idleWakeTimerId = 0;
let lastFrameMs = 0;
let globalObserversBound = false;

function isAppReducedMotion() {
  if (typeof document === 'undefined') return false;
  return document.documentElement?.dataset?.motion === 'reduced';
}

function isCanvasNearViewport(canvas) {
  if (!canvas || typeof window === 'undefined' || !canvas.isConnected) return false;
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const vh = window.innerHeight || document.documentElement?.clientHeight || 900;
  const vw = window.innerWidth || document.documentElement?.clientWidth || 1200;
  return rect.bottom >= -120 && rect.top <= vh + 120 && rect.right >= -80 && rect.left <= vw + 80;
}

function globalTick(nowMs) {
  rafId = 0;
  if (typeof document !== 'undefined' && document.hidden) {
    return;
  }

  const dt = lastFrameMs ? Math.min(0.05, Math.max(0.008, (nowMs - lastFrameMs) / 1000)) : 0.016;
  lastFrameMs = nowMs;
  const appReduced = isAppReducedMotion();

  let anyActive = false;
  activeControllers.forEach((ctrl) => {
    ctrl.reducedMotion = appReduced;
    if (ctrl.reducedMotion) return;

    ctrl.measureCanvas?.();
    const visible = isCanvasNearViewport(ctrl.canvas);
    ctrl.inView = visible;
    if (!visible) return;

    anyActive = true;

    // Throttle passive compact background items slightly to save battery/GPU
    const minInterval = ctrl.compact && ctrl.hoverTarget < 0.1 ? 30 : 14;
    if (nowMs - ctrl.lastDrawMs < minInterval && !ctrl.forceFirstFrame) return;
    ctrl.lastDrawMs = nowMs;
    ctrl.forceFirstFrame = false;

    ctrl.mouseX += (ctrl.mouseTargetX - ctrl.mouseX) * Math.min(1, dt * 8);
    ctrl.mouseY += (ctrl.mouseTargetY - ctrl.mouseY) * Math.min(1, dt * 8);
    ctrl.hover += (ctrl.hoverTarget - ctrl.hover) * Math.min(1, dt * 7);

    renderControllerFrame(ctrl, dt, nowMs * 0.001);
  });

  if (anyActive && activeControllers.size > 0 && !appReduced) {
    rafId = window.requestAnimationFrame(globalTick);
  } else if (activeControllers.size > 0 && !appReduced && !idleWakeTimerId) {
    idleWakeTimerId = window.setTimeout(() => {
      idleWakeTimerId = 0;
      ensureSchedulerRunning();
    }, 260);
  }
}

function ensureSchedulerRunning() {
  if (typeof document !== 'undefined' && !globalObserversBound) {
    globalObserversBound = true;
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && activeControllers.size > 0) {
        lastFrameMs = 0;
        ensureSchedulerRunning();
      }
    });
    if (typeof window !== 'undefined' && typeof MutationObserver !== 'undefined') {
      const motionObs = new MutationObserver(() => {
        const reduced = isAppReducedMotion();
        activeControllers.forEach((ctrl) => {
          ctrl.reducedMotion = reduced;
          ctrl.forceFirstFrame = true;
          if (reduced) renderControllerFrame(ctrl, 0, 4.25);
        });
        if (!reduced && activeControllers.size > 0) {
          lastFrameMs = 0;
          ensureSchedulerRunning();
        }
      });
      motionObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
    }
  }
  if (idleWakeTimerId) {
    window.clearTimeout(idleWakeTimerId);
    idleWakeTimerId = 0;
  }
  if (isAppReducedMotion()) return;
  if (!rafId && activeControllers.size > 0 && typeof window !== 'undefined' && !document.hidden) {
    rafId = window.requestAnimationFrame(globalTick);
  }
}

function renderControllerFrame(ctrl, dt, timeSec) {
  const canvas = ctrl.canvas;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const rectW = Math.max(24, ctrl.width);
  const rectH = Math.max(24, ctrl.height);
  const dpr = ctrl.dpr;

  if (!ctrl.state || ctrl.stateW !== rectW || ctrl.stateH !== rectH) {
    ctrl.stateW = rectW;
    ctrl.stateH = rectH;
    ctrl.state = {
      particles: initParticleState(
        ctrl.theme,
        ctrl.surfaceKind,
        rectW,
        rectH,
        ctrl.seed,
        ctrl.compact
      ),
    };
  }

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rectW, rectH);

  const isRing = ctrl.surfaceKind === 'ring';
  const modeMap = isRing ? THEME_RING_MODE : THEME_BANNER_MODE;
  const wrappedTime = (ctrl.reducedMotion ? 4.25 : timeSec) % 628.3185;
  const shaderParams = {
    mode: modeMap[ctrl.theme] ?? 0,
    isRing,
    time: wrappedTime,
    mouseX: ctrl.mouseX,
    mouseY: ctrl.mouseY,
    hover: ctrl.hover,
    seed: ctrl.seed,
    compact: ctrl.compact,
  };

  const drewWebgl = drawShaderToCanvas(ctx, rectW, rectH, shaderParams);
  if (!drewWebgl) {
    draw2DFallbackBackdrop(ctx, rectW, rectH, shaderParams);
  }

  stepAndDrawParticles(
    ctx,
    rectW,
    rectH,
    ctrl.reducedMotion ? 0 : dt,
    shaderParams.time,
    ctrl.state,
    ctrl
  );
  ctx.restore();
}

/**
 * Attaches an animated & pointer-reactive volumetric canvas simulation to `canvas`.
 * Returns a cleanup callback suitable for `useEffect`.
 */
export function mountRealisticCosmeticCanvas(
  canvas,
  { theme, surfaceKind = 'banner', compact = false, seed = 0.5 }
) {
  if (!canvas || typeof window === 'undefined') return () => {};
  const modeLookup = surfaceKind === 'ring' ? THEME_RING_MODE : THEME_BANNER_MODE;
  if (!(theme in modeLookup)) return () => {};

  const reducedMotion = isAppReducedMotion();

  const parentEl =
    surfaceKind === 'ring'
      ? canvas.closest('.cosmetic-avatar-wrap') || canvas.parentElement
      : (canvas.parentElement && canvas.parentElement.parentElement) || canvas.parentElement;

  const ctrl = {
    canvas,
    theme,
    surfaceKind,
    compact,
    seed,
    reducedMotion,
    inView: true,
    width: 300,
    height: 120,
    dpr: Math.min(window.devicePixelRatio || 1, surfaceKind === 'ring' ? 2 : 1.75),
    mouseX: 0.72,
    mouseY: 0.45,
    mouseTargetX: 0.72,
    mouseTargetY: 0.45,
    hover: 0,
    hoverTarget: 0,
    lastDrawMs: 0,
    forceFirstFrame: true,
    state: null,
    stateW: 0,
    stateH: 0,
    measureCanvas: null,
  };

  const updateCanvasSize = () => {
    const r = canvas.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const w = Math.max(24, Math.round(r.width));
    const h = Math.max(24, Math.round(r.height));
    const targetDpr = Math.min(window.devicePixelRatio || 1, surfaceKind === 'ring' ? 2 : 1.75);
    if (
      w === ctrl.width &&
      h === ctrl.height &&
      canvas.width === Math.round(w * targetDpr) &&
      canvas.height === Math.round(h * targetDpr)
    ) {
      return;
    }
    ctrl.width = w;
    ctrl.height = h;
    ctrl.dpr = targetDpr;
    canvas.width = Math.round(w * targetDpr);
    canvas.height = Math.round(h * targetDpr);
    ctrl.forceFirstFrame = true;
    if (ctrl.reducedMotion) renderControllerFrame(ctrl, 0, 4.25);
  };
  ctrl.measureCanvas = updateCanvasSize;

  const applyClientCoords = (clientX, clientY) => {
    if (!parentEl) return;
    const rect = parentEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    ctrl.mouseTargetX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    ctrl.mouseTargetY = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    ctrl.hoverTarget = 1;
  };

  const onPointerMove = (e) => applyClientCoords(e.clientX, e.clientY);
  const onTouchMove = (e) => {
    const touch = e.touches?.[0];
    if (touch) applyClientCoords(touch.clientX, touch.clientY);
  };
  const onPointerLeave = () => {
    ctrl.hoverTarget = 0;
  };

  let resizeObs = null;
  if (typeof window.ResizeObserver !== 'undefined') {
    resizeObs = new window.ResizeObserver(() => {
      updateCanvasSize();
      ensureSchedulerRunning();
    });
    resizeObs.observe(canvas);
  }

  parentEl?.addEventListener('pointermove', onPointerMove, { passive: true });
  parentEl?.addEventListener('touchstart', onTouchMove, { passive: true });
  parentEl?.addEventListener('touchmove', onTouchMove, { passive: true });
  parentEl?.addEventListener('pointerleave', onPointerLeave, { passive: true });
  parentEl?.addEventListener('touchend', onPointerLeave, { passive: true });

  updateCanvasSize();
  renderControllerFrame(ctrl, 0.016, 4.25);

  activeControllers.add(ctrl);
  if (!reducedMotion) {
    ensureSchedulerRunning();
  }

  return () => {
    activeControllers.delete(ctrl);
    resizeObs?.disconnect();
    parentEl?.removeEventListener('pointermove', onPointerMove);
    parentEl?.removeEventListener('touchstart', onTouchMove);
    parentEl?.removeEventListener('touchmove', onTouchMove);
    parentEl?.removeEventListener('pointerleave', onPointerLeave);
    parentEl?.removeEventListener('touchend', onPointerLeave);
  };
}
