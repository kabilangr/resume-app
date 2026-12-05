// Hero signature: strings of café fairy lights in real depth, continuing the lights in the
// portrait. Loaded lazily (its own chunk) by HeroLights.js, only on desktop pointers with
// motion allowed and WebGL available.
//
// Budget (three-best-practices / r3f-best-practices):
// - 2 draw calls: every bulb is one THREE.Points, every wire one THREE.LineSegments.
// - Sway runs in the vertex shaders; the CPU only advances one time uniform and the camera.
// - No React state in useFrame; motion is scaled by delta; nothing is allocated per frame.
// - Geometry is rebuilt only when the viewport size changes, and the old one is disposed.
// - Colours come from the theme tokens (--fairy-*) in src/index.css, never from this file.
import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

// Strings in viewport-relative units (fractions of the half-width / half-height at z = 0).
// The canvas sits in front of the portrait card, so the strings are placed by hand: above the
// head (y >= 0.48 over the card), below the nav bar (y <= 0.84), and right of the copy (x >= -0.15).
// Far strings (negative z) still draw in front of the card but smaller and slower: depth, not layering.
const STRINGS = [
  { x0: -0.15, y0: 0.64, x1: 1.3, y1: 0.7, sag: 0.13, z: 1.5, bulbs: 22, phase: 0.0 },
  { x0: 0.55, y0: 0.83, x1: 1.35, y1: 0.05, sag: 0.12, z: 0.4, bulbs: 16, phase: 1.7 },
  { x0: 0.0, y0: 0.84, x1: 1.3, y1: 0.8, sag: 0.3, z: -2.0, bulbs: 22, phase: 3.1 },
  { x0: 0.92, y0: 0.82, x1: 1.4, y1: -0.7, sag: 0.08, z: -4.5, bulbs: 14, phase: 4.4 },
];
const WIRE_SEGMENTS = 48;
const CAMERA_Z = 10;
const FOV = 35;

// Shared sway, so the wire and its bulbs move together. aT is 0..1 along the string; the ends
// are tied down (sin(pi * t) is 0 there) and the middle swings most.
// Interaction: the pointer is compared in screen space (NDC, aspect-corrected), so no raycast is
// needed. Near the cursor a string is pushed away and its bulbs brighten; uEnergy (pointer speed,
// decayed on the CPU) makes a fast swipe "pluck" the strings harder than a slow pass.
const SWAY = /* glsl */ `
  uniform float uTime;
  uniform vec2 uPointer;
  uniform float uEnergy;
  uniform float uAspect;
  attribute float aT;
  attribute float aPhase;
  float vNear;
  vec3 sway(vec3 p) {
    float tie = sin(3.14159265 * aT);
    float s = sin(uTime * 0.55 + aPhase) * 0.5 + sin(uTime * 0.9 + aPhase * 1.7) * 0.18;
    p.y += s * 0.09 * tie;
    p.z += s * 0.16 * tie;
    return p;
  }
  vec4 project(vec3 p) {
    vec4 mv = modelViewMatrix * vec4(sway(p), 1.0);
    vec4 clip = projectionMatrix * mv;
    vec2 ndc = clip.xy / clip.w;
    vec2 d = (ndc - uPointer) * vec2(uAspect, 1.0);
    float near = exp(-dot(d, d) * 9.0);
    vNear = near;
    float tie = sin(3.14159265 * aT);
    vec2 dir = normalize(d + vec2(0.0001));
    mv.xy += dir * near * tie * (0.12 + uEnergy * 0.55);
    return mv;
  }
`;

const bulbVertex = /* glsl */ `
  ${SWAY}
  attribute float aSeed;
  attribute float aSize;
  uniform float uScale;
  varying float vTwinkle;
  void main() {
    vec4 mv = project(position);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uScale / -mv.z * (1.0 + vNear * 0.35);
    vTwinkle = 0.72 + 0.28 * sin(uTime * (0.8 + aSeed * 1.6) + aSeed * 6.2831) + vNear * (0.45 + uEnergy);
  }
`;

const bulbFragment = /* glsl */ `
  precision mediump float;
  uniform vec3 uBulb;
  uniform vec3 uCore;
  uniform float uHalo;
  varying float vTwinkle;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float core = smoothstep(0.11, 0.03, d);
    float halo = exp(-d * d * 30.0) * uHalo;
    float a = clamp((core + halo) * vTwinkle, 0.0, 1.0);
    if (a < 0.004) discard;
    gl_FragColor = vec4(mix(uBulb, uCore, core), a);
  }
`;

const wireVertex = /* glsl */ `
  ${SWAY}
  void main() {
    gl_Position = projectionMatrix * project(position);
  }
`;

const wireFragment = /* glsl */ `
  precision mediump float;
  uniform vec3 uWire;
  uniform float uWireAlpha;
  void main() { gl_FragColor = vec4(uWire, uWireAlpha); }
`;

// "#rrggbb" -> raw sRGB components. The canvas is created with `linear` and `flat`, so values
// written by the shader reach the screen unchanged and match the CSS token exactly.
const toVec3 = (hex, fallback) => {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || '').trim());
  const h = m ? m[1] : fallback;
  return new THREE.Vector3(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
};

const readPalette = () => {
  const cs = getComputedStyle(document.documentElement);
  const get = (n) => cs.getPropertyValue(n).trim();
  return {
    bulb: toVec3(get('--fairy-bulb'), 'ffc768'),
    core: toVec3(get('--fairy-core'), 'fff4d6'),
    wire: toVec3(get('--fairy-wire'), '5e4636'),
    additive: get('--fairy-blend') === 'additive',
    halo: parseFloat(get('--fairy-halo')) || 0.6,
    wireAlpha: parseFloat(get('--fairy-wire-alpha')) || 0.35,
  };
};

// Deterministic pseudo-random, so the lights do not jump between theme switches or resizes.
const rand = (i) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function buildGeometry(halfW, halfH) {
  const pointOf = (s, t) => {
    // Depth scales the frame, so distant strings still reach the edges of the screen.
    const k = (CAMERA_Z - s.z) / CAMERA_Z;
    const x = THREE.MathUtils.lerp(s.x0, s.x1, t) * halfW * k;
    const y = (THREE.MathUtils.lerp(s.y0, s.y1, t) - s.sag * Math.sin(Math.PI * t)) * halfH * k;
    return [x, y, s.z];
  };

  const bPos = [];
  const bT = [];
  const bPhase = [];
  const bSeed = [];
  const bSize = [];
  const wPos = [];
  const wT = [];
  const wPhase = [];
  let n = 0;
  STRINGS.forEach((s) => {
    for (let i = 0; i < s.bulbs; i += 1) {
      const t = (i + 0.5) / s.bulbs;
      bPos.push(...pointOf(s, t));
      bT.push(t);
      bPhase.push(s.phase);
      bSeed.push(rand(n));
      bSize.push(26 + rand(n + 99) * 22);
      n += 1;
    }
    for (let i = 0; i < WIRE_SEGMENTS; i += 1) {
      const a = i / WIRE_SEGMENTS;
      const b = (i + 1) / WIRE_SEGMENTS;
      wPos.push(...pointOf(s, a), ...pointOf(s, b));
      wT.push(a, b);
      wPhase.push(s.phase, s.phase);
    }
  });

  const bulbs = new THREE.BufferGeometry();
  bulbs.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
  bulbs.setAttribute('aT', new THREE.Float32BufferAttribute(bT, 1));
  bulbs.setAttribute('aPhase', new THREE.Float32BufferAttribute(bPhase, 1));
  bulbs.setAttribute('aSeed', new THREE.Float32BufferAttribute(bSeed, 1));
  bulbs.setAttribute('aSize', new THREE.Float32BufferAttribute(bSize, 1));

  const wires = new THREE.BufferGeometry();
  wires.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
  wires.setAttribute('aT', new THREE.Float32BufferAttribute(wT, 1));
  wires.setAttribute('aPhase', new THREE.Float32BufferAttribute(wPhase, 1));

  return { bulbs, wires };
}

function Lights({ theme, pointer }) {
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const camera = useThree((s) => s.camera);

  const halfH = CAMERA_Z * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const halfW = halfH * (size.width / Math.max(1, size.height));

  const geo = useMemo(() => buildGeometry(halfW, halfH), [halfW, halfH]);
  useEffect(() => () => {
    geo.bulbs.dispose();
    geo.wires.dispose();
  }, [geo]);

  // One uniforms object shared by both materials, so uTime is written once per frame.
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uScale: { value: 1 },
      uPointer: { value: new THREE.Vector2(9, 9) },
      uEnergy: { value: 0 },
      uAspect: { value: 1 },
      uBulb: { value: new THREE.Vector3(1, 0.78, 0.41) },
      uCore: { value: new THREE.Vector3(1, 0.96, 0.84) },
      uWire: { value: new THREE.Vector3(0.37, 0.27, 0.21) },
      uHalo: { value: 0.6 },
      uWireAlpha: { value: 0.35 },
    }),
    []
  );

  const materials = useMemo(() => {
    const bulb = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: bulbVertex,
      fragmentShader: bulbFragment,
      transparent: true,
      depthWrite: false,
    });
    const wire = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: wireVertex,
      fragmentShader: wireFragment,
      transparent: true,
      depthWrite: false,
    });
    return { bulb, wire };
  }, [uniforms]);
  useEffect(() => () => {
    materials.bulb.dispose();
    materials.wire.dispose();
  }, [materials]);

  // Point size follows the canvas height, so the bulbs keep their look at every window size.
  useEffect(() => {
    uniforms.uScale.value = (size.height / 900) * dpr * 10;
    uniforms.uAspect.value = size.width / Math.max(1, size.height);
  }, [size.width, size.height, dpr, uniforms]);

  // Theme tokens are applied to <html> by ThemeProvider's effect, which runs after this child's
  // effect, so read them on the next frame.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const p = readPalette();
      uniforms.uBulb.value.copy(p.bulb);
      uniforms.uCore.value.copy(p.core);
      uniforms.uWire.value.copy(p.wire);
      uniforms.uHalo.value = p.halo;
      uniforms.uWireAlpha.value = p.wireAlpha;
      materials.bulb.blending = p.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
      materials.bulb.needsUpdate = true;
    });
    return () => cancelAnimationFrame(id);
  }, [theme, uniforms, materials]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1); // a tab coming back from the background must not jump
    uniforms.uTime.value += dt;
    const p = pointer.current;
    // Pointer speed (NDC units per second) feeds the pluck energy, which then decays.
    // 9 marks "pointer outside the page": entering or leaving must not register as a fast swipe.
    const tracked = p.ndcX !== 9 && p.lastX !== 9;
    const speed = tracked ? Math.hypot(p.ndcX - p.lastX, p.ndcY - p.lastY) / dt : 0;
    p.lastX = p.ndcX;
    p.lastY = p.ndcY;
    const e = uniforms.uEnergy;
    e.value = Math.max(Math.min(1, speed * 0.25), THREE.MathUtils.damp(e.value, 0, 2.5, dt));
    uniforms.uPointer.value.set(p.ndcX, p.ndcY);
    camera.position.x = THREE.MathUtils.damp(camera.position.x, p.x * 0.55, 2.2, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, p.y * 0.3, 2.2, dt);
    camera.lookAt(0, 0, 0);
  });

  return (
    <>
      <lineSegments geometry={geo.wires} material={materials.wire} frustumCulled={false} />
      <points geometry={geo.bulbs} material={materials.bulb} frustumCulled={false} />
    </>
  );
}

const CAMERA = { position: [0, 0, CAMERA_Z], fov: FOV, near: 1, far: 30 };
const GL = { alpha: true, antialias: true, powerPreference: 'low-power', stencil: false, depth: false };
const DPR = [1, 1.75];
const NO_POINTER = { pointerEvents: 'none' };

export default function FairyLightsScene({ theme, active, onReady, onLost }) {
  // Pointer in -1..1, written by a passive listener; read in useFrame (no React state).
  // ndcX/ndcY are relative to the canvas (for the shader falloff); x/y to the window (camera).
  const pointer = useRef({ x: 0, y: 0, ndcX: 9, ndcY: 9, lastX: 9, lastY: 9 });
  const canvasRef = useRef(null);
  useEffect(() => {
    const onMove = (e) => {
      const p = pointer.current;
      p.x = (e.clientX / window.innerWidth) * 2 - 1;
      p.y = -((e.clientY / window.innerHeight) * 2 - 1);
      const c = canvasRef.current;
      if (!c) return;
      const r = c.getBoundingClientRect();
      p.ndcX = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
      p.ndcY = -(((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1);
    };
    const onLeave = () => {
      pointer.current.ndcX = 9;
      pointer.current.ndcY = 9;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  return (
    <Canvas
      className="hero__lights-canvas"
      frameloop={active ? 'always' : 'never'}
      dpr={DPR}
      camera={CAMERA}
      gl={GL}
      linear
      flat
      // R3F's wrapper sets pointer-events: auto inline, which would block the CTAs and the reveal
      // card under this layer. The lights read the pointer from window, so they need no events.
      style={NO_POINTER}
      aria-hidden="true"
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        const canvas = gl.domElement;
        canvasRef.current = canvas;
        canvas.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          if (onLost) onLost();
        });
        if (onReady) requestAnimationFrame(() => onReady());
      }}
    >
      <Lights theme={theme} pointer={pointer} />
    </Canvas>
  );
}
