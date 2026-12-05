// Contact signature: the "Bot visor K" logo head in 3D. It turns to look at the cursor, spins
// when dragged and thrown, and hops with happy eyes when tapped. Loaded lazily by ContactBot.js.
//
// Motion follows Apple's fluid-interface rules (apple-motion skill):
// - drag tracks 1:1 from where it was grabbed, from the live (presentation) angle, so grabbing a
//   spinning head mid-flight just catches it;
// - release hands the finger's velocity to a spring and projects momentum (decay 0.998) to choose
//   which full turn to land on, so a flick throws the head round and it settles facing you;
// - springs use damping ratio + response: 1.0 / 0.4 for following the cursor (no overshoot),
//   0.8 / 0.45 only after a throw (momentum earns the bounce);
// - reduced motion: no follow, no throw, no hop; a drag still turns the head and it settles back.
//
// Rendering (r3f-best-practices): frameloop "demand" and invalidate() only while something moves,
// so an idle robot costs no frames; physics lives in a ref, never React state, inside useFrame.
import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { cssToken } from '../utils/webgl';

const TAU = Math.PI * 2;
const S = 0.05; // logo SVG units -> scene units (the 46-unit head is 2.3 wide)
const svg = (x, y) => [(x - 32) * S, (33 - y) * S];

// Spring with Apple's parameters: damping ratio and response (seconds).
const stepSpring = (x, v, target, ratio, response, dt) => {
  const k = (TAU / response) ** 2;
  const c = (4 * Math.PI * ratio) / response;
  let pos = x;
  let vel = v;
  const n = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / n;
  for (let i = 0; i < n; i += 1) {
    vel += (-k * (pos - target) - c * vel) * h;
    pos += vel * h;
  }
  return [pos, vel];
};

// Apple's momentum projection (Designing Fluid Interfaces), here in radians.
const project = (velocity, decel = 0.998) => ((velocity / 1000) * decel) / (1 - decel);

// Stadium-shaped stroke between two SVG points: the K and the happy eyes are drawn with these.
function Stroke({ a, b, r, z, material, geoCache }) {
  const [ax, ay] = svg(a[0], a[1]);
  const [bx, by] = svg(b[0], b[1]);
  const len = Math.hypot(bx - ax, by - ay);
  const key = `${r}:${len.toFixed(3)}`;
  if (!geoCache.has(key)) geoCache.set(key, new THREE.CapsuleGeometry(r, len, 4, 10));
  return (
    <mesh
      geometry={geoCache.get(key)}
      material={material}
      position={[(ax + bx) / 2, (ay + by) / 2, z]}
      rotation={[0, 0, Math.atan2(by - ay, bx - ax) - Math.PI / 2]}
    />
  );
}

const roundedRect = (w, h, r) => {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
};

function Robot({ theme, reduced, motion, invalidateRef }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    invalidateRef.current = invalidate;
  }, [invalidate, invalidateRef]);

  const head = useRef(null);
  const face = useRef(null);
  const happy = useRef(null);

  const res = useMemo(() => {
    const geoCache = new Map();
    const shell = new RoundedBoxGeometry(2.3, 2.3, 1.5, 6, 0.6);
    const visor = new THREE.ExtrudeGeometry(roundedRect(34 * S, 28 * S, 11 * S), {
      depth: 0.06, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 3, curveSegments: 12,
    });
    const ear = new THREE.CylinderGeometry(0.3, 0.3, 0.32, 32);
    const ring = new THREE.TorusGeometry(0.15, 0.035, 10, 32);
    const dot = new THREE.SphereGeometry(0.095, 20, 14);
    const mats = {
      shell: new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.02 }),
      visor: new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0.35 }),
      ear: new THREE.MeshStandardMaterial({ roughness: 0.6 }),
      glow: new THREE.MeshBasicMaterial({ toneMapped: false }),
      gold: new THREE.MeshBasicMaterial({ toneMapped: false }),
      seam: new THREE.MeshStandardMaterial({ roughness: 0.7 }),
    };
    return { geoCache, shell, visor, ear, ring, dot, mats };
  }, []);

  useEffect(() => () => {
    res.geoCache.forEach((g) => g.dispose());
    [res.shell, res.visor, res.ear, res.ring, res.dot].forEach((g) => g.dispose());
    Object.values(res.mats).forEach((m) => m.dispose());
  }, [res]);

  // Colours from tokens; <html> gets the theme in ThemeProvider's effect, so read on the next frame.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const m = res.mats;
      m.shell.color.set(cssToken('--bot-shell', '#f6ecdd'));
      m.visor.color.set(cssToken('--bot-visor', '#1a1220'));
      m.glow.color.set(cssToken('--bot-glow', '#6fdcff'));
      m.gold.color.set(cssToken('--bot-gold', '#ffcf7a'));
      m.ear.color.set(cssToken('--logo-ear', '#2b1912'));
      m.seam.color.set(cssToken('--bot-shell', '#f6ecdd')).multiplyScalar(0.86);
      if (invalidateRef.current) invalidateRef.current();
    });
    return () => cancelAnimationFrame(id);
  }, [theme, res, invalidateRef]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const m = motion.current;
    const lookYaw = reduced ? 0 : m.look.x * 0.55;
    const lookPitch = reduced ? 0 : -m.look.y * 0.32;

    if (!m.dragging) {
      const target = m.turn * TAU + lookYaw;
      const [ratio, response] = m.thrown ? [0.8, 0.45] : [1, 0.4];
      [m.yaw, m.yawV] = stepSpring(m.yaw, m.yawV, target, ratio, response, dt);
      if (m.thrown && Math.abs(m.yaw - target) < 0.002 && Math.abs(m.yawV) < 0.01) m.thrown = false;
    }
    [m.pitch, m.pitchV] = stepSpring(m.pitch, m.pitchV, lookPitch, 1, 0.4, dt);
    [m.hop, m.hopV] = stepSpring(m.hop, m.hopV, 0, 0.5, 0.36, dt);
    m.happyTime = Math.max(0, m.happyTime - dt);
    const happyTarget = m.happyTime > 0 ? 1 : 0;
    m.happy = THREE.MathUtils.damp(m.happy, happyTarget, 14, dt);

    const h = head.current;
    h.rotation.set(m.pitch, m.yaw, -m.yawV * 0.006);
    h.position.y = m.hop;
    // Squash one face into the other; hide a face once flat, or it leaves a hairline on the visor.
    face.current.scale.y = Math.max(0.001, 1 - m.happy);
    face.current.visible = m.happy < 0.98;
    happy.current.scale.y = Math.max(0.001, m.happy);
    happy.current.visible = m.happy > 0.02;

    const moving =
      m.dragging ||
      Math.abs(m.yawV) > 0.001 || Math.abs(m.yaw - (m.turn * TAU + lookYaw)) > 0.001 ||
      Math.abs(m.pitchV) > 0.001 || Math.abs(m.pitch - lookPitch) > 0.001 ||
      Math.abs(m.hopV) > 0.001 || Math.abs(m.hop) > 0.0005 ||
      Math.abs(m.happy - happyTarget) > 0.002;
    if (moving) invalidateRef.current();
  });

  const zFace = 0.75 + 0.1 + 0.03;
  return (
    <group ref={head}>
      <mesh geometry={res.shell} material={res.mats.shell} />
      <mesh geometry={res.visor} material={res.mats.visor} position={[0, 0, 0.74]} />
      <group ref={face}>
        <Stroke a={[26, 24]} b={[26, 42]} r={0.1} z={zFace} material={res.mats.glow} geoCache={res.geoCache} />
        <Stroke a={[26, 34]} b={[37, 24]} r={0.1} z={zFace} material={res.mats.glow} geoCache={res.geoCache} />
        <Stroke a={[30, 30.4]} b={[38, 42]} r={0.1} z={zFace} material={res.mats.glow} geoCache={res.geoCache} />
      </group>
      <group ref={happy}>
        <Stroke a={[20, 35]} b={[24.5, 29]} r={0.085} z={zFace} material={res.mats.glow} geoCache={res.geoCache} />
        <Stroke a={[24.5, 29]} b={[29, 35]} r={0.085} z={zFace} material={res.mats.glow} geoCache={res.geoCache} />
        <Stroke a={[35, 35]} b={[39.5, 29]} r={0.085} z={zFace} material={res.mats.glow} geoCache={res.geoCache} />
        <Stroke a={[39.5, 29]} b={[44, 35]} r={0.085} z={zFace} material={res.mats.glow} geoCache={res.geoCache} />
      </group>
      <Stroke a={[22, 51.5]} b={[42, 51.5]} r={0.04} z={0.75} material={res.mats.seam} geoCache={res.geoCache} />
      <mesh geometry={res.dot} material={res.mats.gold} position={[...svg(43, 15), 0.7]} />
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 1.22, svg(0, 34)[1], 0]} rotation={[0, 0, Math.PI / 2]}>
          <mesh geometry={res.ear} material={res.mats.ear} />
          <mesh geometry={res.ring} material={res.mats.glow} position={[0, side * -0.165, 0]} rotation={[Math.PI / 2, 0, 0]} />
        </group>
      ))}
    </group>
  );
}

const CAMERA = { position: [0, 0, 7.2], fov: 30, near: 1, far: 20 };
const GL = { alpha: true, antialias: true, powerPreference: 'low-power', stencil: false };
const DPR = [1, 2];

export default function RobotScene({ theme, reduced, inView, wrapRef, onReady, onLost }) {
  const invalidateRef = useRef(() => {});
  const motion = useRef({
    yaw: 0, yawV: 0, pitch: 0, pitchV: 0, hop: 0, hopV: 0, turn: 0, thrown: false,
    happy: 0, happyTime: 0, dragging: false, look: { x: 0, y: 0 },
  });
  const inViewRef = useRef(inView);
  useEffect(() => {
    inViewRef.current = inView;
  }, [inView]);

  // Pointer handling on the wrapper (DOM pointer events with capture, so tracking survives the
  // pointer leaving the canvas). touch-action: pan-y in CSS keeps vertical page scroll on phones.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const m = motion.current;
    let drag = null;
    const kick = () => invalidateRef.current();

    const down = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      el.setPointerCapture(e.pointerId);
      const r = el.getBoundingClientRect();
      // Grab from the live angle: a spinning head is caught exactly where it is (interruptible).
      drag = { id: e.pointerId, x0: e.clientX, yaw0: m.yaw, t0: performance.now(), radius: r.width * 0.42, moved: false, hist: [] };
      drag.hist.push({ t: drag.t0, yaw: m.yaw });
      m.dragging = true;
      m.yawV = 0;
      m.thrown = false;
      kick();
    };
    const move = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0;
      if (Math.abs(dx) > 6) drag.moved = true; // hysteresis before a tap becomes a drag
      // 1:1: the point under the finger moves with the finger (arc length / radius).
      m.yaw = drag.yaw0 + dx / drag.radius;
      const now = performance.now();
      drag.hist.push({ t: now, yaw: m.yaw });
      while (drag.hist.length > 2 && now - drag.hist[0].t > 100) drag.hist.shift();
      kick();
    };
    const end = (e, cancelled) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { hist, moved, t0 } = drag;
      drag = null;
      m.dragging = false;
      const tap = !cancelled && !moved && performance.now() - t0 < 350;
      const lookYaw = reduced ? 0 : m.look.x * 0.55;
      if (tap) {
        m.happyTime = 1.4;
        if (!reduced) m.hopV = 4.2;
      }
      let v = 0;
      if (!reduced && hist.length > 1) {
        const a = hist[0];
        const b = hist[hist.length - 1];
        const dt = (b.t - a.t) / 1000;
        if (dt > 0.008) v = (b.yaw - a.yaw) / dt;
      }
      // Project momentum to choose the resting turn, then hand the velocity to the spring.
      m.turn = Math.round((m.yaw + project(v) - lookYaw) / TAU);
      m.yawV = v;
      m.thrown = Math.abs(v) > 0.5;
      kick();
    };
    const up = (e) => end(e, false);
    const cancel = (e) => end(e, true);

    // Follow the cursor anywhere on the page (desktop pointers only), while the robot is on screen.
    const canHover = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const look = (e) => {
      if (reduced || !canHover || !inViewRef.current || drag) return;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      m.look.x = THREE.MathUtils.clamp((e.clientX - cx) / (window.innerWidth / 2), -1, 1);
      m.look.y = THREE.MathUtils.clamp((e.clientY - cy) / (window.innerHeight / 2), -1, 1);
      kick();
    };

    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
    el.addEventListener('lostpointercapture', cancel);
    window.addEventListener('pointermove', look, { passive: true });
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      el.removeEventListener('lostpointercapture', cancel);
      window.removeEventListener('pointermove', look);
    };
  }, [wrapRef, reduced]);

  return (
    <Canvas
      className="contact__bot-canvas"
      frameloop="demand"
      dpr={DPR}
      camera={CAMERA}
      gl={GL}
      flat
      aria-hidden="true"
      onCreated={({ gl, invalidate }) => {
        gl.setClearColor(0x000000, 0);
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          if (onLost) onLost();
        });
        invalidate();
        if (onReady) requestAnimationFrame(() => onReady());
      }}
    >
      <hemisphereLight args={['#fff4e0', '#5a3a28', 1.7]} />
      <directionalLight position={[2.5, 3.2, 4]} intensity={2.1} color="#fff1d6" />
      <Robot theme={theme} reduced={reduced} motion={motion} invalidateRef={invalidateRef} />
    </Canvas>
  );
}
