import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GameId } from '../../lib/firebase';
import { arcadeAudio } from './soundEffects';

export type CameraMode = 'chase' | 'cockpit';

export interface ArcadeHudSnapshot {
  status: 'ready' | 'playing' | 'paused' | 'gameover';
  score: number;
  speedOrWave: string;
  health: number;
  maxHealth: number;
  combo: number;
  bestCombo: number;
  nitroPercent: number; // 0..100 (Drift Nitro / Runner Magnet or Jetpack / Starforge Overdrive)
  meterLabel: string;
  shieldActive: boolean;
  activeBuff: string | null; // e.g. 'TRIPLE LASER 6s' | 'MAGNET 5s' | 'NITRO'
  bossHp: number;
  bossMaxHp: number;
  callout: string | null;
  calloutTone: 'accent' | 'success' | 'danger' | 'info';
  cameraMode: CameraMode;
  runStatLabel: string;
  runStatValue: number;
}

export interface ArcadeInputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  action: boolean;
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  colorHex: number;
  gravity: number;
}

// Pre-allocated scratch helpers (zero GC inside animation loop)
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3(1, 1, 1);
const _color = new THREE.Color();
const _euler = new THREE.Euler();

const MAX_PARTICLES = 160;

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.72)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.3)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRoadTexture(maxAniso: number, theme: 'highway' | 'runner'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  if (theme === 'highway') {
    ctx.fillStyle = '#181b22';
    ctx.fillRect(0, 0, 512, 512);
    // Subtle asphalt specular grain
    for (let i = 0; i < 2000; i++) {
      const x = (i * 73) % 512;
      const y = (i * 137) % 512;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.09)';
      ctx.fillRect(x, y, 2, 2);
    }
    // Outer double shoulder lines
    ctx.fillStyle = '#D65F24';
    ctx.fillRect(18, 0, 10, 512);
    ctx.fillRect(484, 0, 10, 512);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(34, 0, 3, 512);
    ctx.fillRect(475, 0, 3, 512);
    // Dashed 3-lane dividers + subtle lane rumble chevrons
    ctx.fillStyle = '#f3f4f6';
    for (let y = 16; y < 512; y += 64) {
      ctx.fillRect(172, y, 6, 34);
      ctx.fillRect(334, y, 6, 34);
    }
  } else {
    ctx.fillStyle = '#14171f';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 2;
    for (let y = 0; y < 512; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }
    // Glowing emerald rails & directional chevrons
    ctx.fillStyle = '#00B050';
    ctx.fillRect(16, 0, 8, 512);
    ctx.fillRect(488, 0, 8, 512);
    ctx.fillStyle = 'rgba(214,95,36,0.72)';
    for (let y = 0; y < 512; y += 128) {
      ctx.fillRect(174, y, 4, 52);
      ctx.fillRect(334, y, 4, 52);
    }
    ctx.strokeStyle = 'rgba(0,176,80,0.24)';
    ctx.lineWidth = 3;
    for (let y = 32; y < 512; y += 128) {
      for (const cx of [96, 256, 416]) {
        ctx.beginPath();
        ctx.moveTo(cx - 22, y + 18);
        ctx.lineTo(cx, y);
        ctx.lineTo(cx + 22, y + 18);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 14);
  tex.anisotropy = maxAniso;
  return tex;
}

function createShieldBubble(radius: number): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.75,
    transparent: true,
    opacity: 0.28,
    roughness: 0.12,
    metalness: 0.2,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 1), mat);
  mesh.visible = false;
  mesh.renderOrder = 6;
  return mesh;
}

// --- Composite 3–12 Part Procedural Models ---

function createSportsCar(
  primaryColor: number,
  accentColor: number,
  shadowTex: THREE.Texture,
  isPlayer = false
): {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  nitroFlames: THREE.Mesh[];
  shieldMesh: THREE.Mesh | null;
} {
  const group = new THREE.Group();
  const wheels: THREE.Mesh[] = [];
  const nitroFlames: THREE.Mesh[] = [];

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: primaryColor,
    metalness: 0.76,
    roughness: 0.18,
    clearcoat: 0.95,
    clearcoatRoughness: 0.1,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x15171c,
    metalness: 0.25,
    roughness: 0.7,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.18,
    roughness: 0.08,
    clearcoat: 1.0,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111111,
    metalness: 0.05,
    roughness: 0.88,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xd4d4d8,
    metalness: 0.92,
    roughness: 0.16,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff7ed,
    emissive: 0xffedd5,
    emissiveIntensity: 2.5,
    roughness: 0.1,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 2.8,
    roughness: 0.15,
  });

  // 1. Contact shadow plane grounded slightly above asphalt
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.35, 4.35),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.68 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  // 2. Beveled main chassis silhouette (ExtrudeGeometry)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-0.82, -1.78);
  hullShape.lineTo(0.82, -1.78);
  hullShape.lineTo(0.94, -0.92);
  hullShape.lineTo(0.94, 1.38);
  hullShape.lineTo(0.68, 1.85);
  hullShape.lineTo(-0.68, 1.85);
  hullShape.lineTo(-0.94, 1.38);
  hullShape.lineTo(-0.94, -0.92);
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.44,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.07,
    bevelSegments: 2,
  });
  hullGeo.rotateX(-Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, bodyMat);
  hull.position.y = 0.34;
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  // 3. Lower front splitter & side skirts
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.12, 3.72), trimMat);
  splitter.position.set(0, 0.24, 0.02);
  group.add(splitter);

  // 4. Sculpted cabin greenhouse
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.46, 1.65), glassMat);
  cabin.position.set(0, 0.96, 0.12);
  cabin.castShadow = true;
  group.add(cabin);

  // 5. Roof cap panel + racing center stripe
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.08, 1.15), bodyMat);
  roof.position.set(0, 1.2, 0.16);
  group.add(roof);

  if (isPlayer) {
    const hoodStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.04, 1.45),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.3, roughness: 0.25 })
    );
    hoodStripe.position.set(0, 0.85, -1.0);
    group.add(hoodStripe);
  }

  // 6. Rear GT spoiler wing + dual struts
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.07, 0.34), trimMat);
  wing.position.set(0, 1.08, 1.64);
  wing.castShadow = true;
  group.add(wing);

  for (const sx of [-0.58, 0.58]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.18), trimMat);
    strut.position.set(sx, 0.88, 1.62);
    group.add(strut);
  }

  // 7. Twin headlights (facing -Z)
  for (const hx of [-0.58, 0.58]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.11, 0.12), headlightMat);
    lamp.position.set(hx, 0.56, -1.84);
    group.add(lamp);
  }

  // 8. Full-width rear LED taillight bar (facing +Z)
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.1, 0.08), taillightMat);
  tailBar.position.set(0, 0.62, 1.85);
  group.add(tailBar);

  // 9. Twin exhaust pipes + nitro flame cones (for player)
  if (isPlayer) {
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
    });
    for (const ex of [-0.46, 0.46]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.28, 10), rimMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(ex, 0.34, 1.88);
      group.add(pipe);

      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.35, 8), flameMat);
      flame.rotation.x = Math.PI / 2;
      flame.position.set(ex, 0.34, 2.55);
      flame.visible = false;
      group.add(flame);
      nitroFlames.push(flame);
    }
  }

  // 10. Four composite wheels (tire + alloy hub)
  const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.28, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 12);
  rimGeo.rotateZ(Math.PI / 2);

  const wheelOffsets: [number, number][] = [
    [-0.96, -1.1],
    [0.96, -1.1],
    [-0.96, 1.12],
    [0.96, 1.12],
  ];
  for (const [wx, wz] of wheelOffsets) {
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.position.set(wx, 0.34, wz);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    tire.add(rim);
    group.add(tire);
    wheels.push(tire);
  }

  let shieldMesh: THREE.Mesh | null = null;
  if (isPlayer) {
    shieldMesh = createShieldBubble(2.15);
    shieldMesh.position.set(0, 0.85, 0);
    group.add(shieldMesh);
  }

  return { group, wheels, nitroFlames, shieldMesh };
}

function createHighwayTruck(shadowTex: THREE.Texture): { group: THREE.Group; wheels: THREE.Mesh[] } {
  const group = new THREE.Group();
  const wheels: THREE.Mesh[] = [];

  const trailerMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.3,
    roughness: 0.55,
  });
  const cabMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e293b,
    metalness: 0.55,
    roughness: 0.28,
    clearcoat: 0.6,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xd65f24,
    roughness: 0.35,
    metalness: 0.3,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 2.5,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 6.2),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.7 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  const trailer = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.2, 4.1), trailerMat);
  trailer.position.set(0, 1.55, 0.6);
  trailer.castShadow = true;
  group.add(trailer);

  const band = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.32, 4.12), stripeMat);
  band.position.set(0, 1.45, 0.6);
  group.add(band);

  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.96, 1.65, 1.55), cabMat);
  cab.position.set(0, 1.25, -2.25);
  cab.castShadow = true;
  group.add(cab);

  const rearLights = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.16, 0.08), tailMat);
  rearLights.position.set(0, 0.72, 2.68);
  group.add(rearLights);

  const tireGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.32, 14);
  tireGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [-1.06, -2.2],
    [1.06, -2.2],
    [-1.06, 0.6],
    [1.06, 0.6],
    [-1.06, 1.9],
    [1.06, 1.9],
  ]) {
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.position.set(wx, 0.4, wz);
    group.add(tire);
    wheels.push(tire);
  }

  return { group, wheels };
}

function createStarfighter(): {
  group: THREE.Group;
  thrusters: THREE.Mesh[];
  shieldMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  const thrusters: THREE.Mesh[] = [];

  const hullMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    metalness: 0.78,
    roughness: 0.22,
    clearcoat: 0.65,
  });
  const darkAlloyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.68,
    roughness: 0.44,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xd65f24,
    metalness: 0.45,
    roughness: 0.28,
  });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x0284c7,
    metalness: 0.15,
    roughness: 0.08,
    clearcoat: 1.0,
  });
  const thrusterMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 3.0,
    roughness: 0.1,
  });

  // 1. Tapered fuselage nose (LatheGeometry)
  const nosePts = [
    new THREE.Vector2(0.02, 1.95),
    new THREE.Vector2(0.24, 1.15),
    new THREE.Vector2(0.48, 0.0),
    new THREE.Vector2(0.42, -1.2),
    new THREE.Vector2(0.28, -1.48),
  ];
  const noseGeo = new THREE.LatheGeometry(nosePts, 10);
  noseGeo.rotateX(-Math.PI / 2);
  const fuselage = new THREE.Mesh(noseGeo, hullMat);
  fuselage.castShadow = true;
  group.add(fuselage);

  // 2. Swept delta main wings (ExtrudeGeometry)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0.55);
  wingShape.lineTo(2.2, -0.95);
  wingShape.lineTo(2.08, -1.38);
  wingShape.lineTo(0.35, -0.95);
  wingShape.lineTo(-0.35, -0.95);
  wingShape.lineTo(-2.08, -1.38);
  wingShape.lineTo(-2.2, -0.95);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  wingGeo.rotateX(-Math.PI / 2);
  const wings = new THREE.Mesh(wingGeo, darkAlloyMat);
  wings.position.y = -0.06;
  wings.castShadow = true;
  group.add(wings);

  // 3. Orange wing stripes
  for (const sx of [-1.15, 1.15]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.72), accentMat);
    stripe.position.set(sx, 0.0, 0.55);
    stripe.rotation.y = sx > 0 ? -0.45 : 0.45;
    group.add(stripe);
  }

  // 4. Tinted cockpit canopy
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), canopyMat);
  canopy.scale.set(0.85, 0.65, 2.0);
  canopy.position.set(0, 0.34, -0.15);
  group.add(canopy);

  // 5. Dorsal stabilizer fin
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.65, 0.98), accentMat);
  fin.position.set(0, 0.42, 0.92);
  fin.rotation.x = -0.35;
  group.add(fin);

  // 6. Twin engine nacelles + animated afterburner plumes
  for (const nx of [-0.62, 0.62]) {
    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 1.4, 12), darkAlloyMat);
    nacelle.rotation.x = Math.PI / 2;
    nacelle.position.set(nx, -0.05, 0.85);
    group.add(nacelle);

    const glow = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.95, 10), thrusterMat);
    glow.rotation.x = Math.PI / 2;
    glow.position.set(nx, -0.05, 1.98);
    group.add(glow);
    thrusters.push(glow);
  }

  // 7. Dual plasma wing cannons
  for (const cx of [-1.85, 1.85]) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.15, 8), hullMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(cx, -0.04, 0.55);
    group.add(barrel);
  }

  const shieldMesh = createShieldBubble(2.25);
  group.add(shieldMesh);

  return { group, thrusters, shieldMesh };
}

function createEnemyDrone(kind: 'scout' | 'cruiser' | 'boss'): THREE.Group {
  const group = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({
    color: kind === 'boss' ? 0x18181b : kind === 'cruiser' ? 0x334155 : 0x27272a,
    metalness: 0.8,
    roughness: 0.24,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: kind === 'boss' ? 0xf97316 : kind === 'cruiser' ? 0xeab308 : 0xef4444,
    emissive: kind === 'boss' ? 0xea580c : kind === 'cruiser' ? 0xca8a04 : 0xdc2626,
    emissiveIntensity: 2.1,
    roughness: 0.2,
  });

  if (kind === 'boss') {
    // Dreadnought multi-part warship boss
    const hull = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.2, 2.8), shellMat);
    hull.castShadow = true;
    group.add(hull);

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.85, 1.4), shellMat);
    bridge.position.set(0, 0.9, -0.2);
    group.add(bridge);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.72, 0), trimMat);
    core.position.set(0, 0.1, 1.45);
    group.add(core);

    const halo = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.14, 10, 26), trimMat);
    halo.rotation.x = Math.PI / 2;
    halo.name = 'bossHalo';
    group.add(halo);

    for (const wx of [-2.4, 2.4]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.55, 2.1), shellMat);
      wing.position.set(wx, -0.1, 0.2);
      group.add(wing);

      const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.5, 10), trimMat);
      cannon.rotation.x = Math.PI / 2;
      cannon.position.set(wx, -0.2, 1.4);
      group.add(cannon);
    }
    return group;
  }

  if (kind === 'cruiser') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.65, 1.6), shellMat);
    body.castShadow = true;
    group.add(body);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.24, 0.25), trimMat);
    visor.position.set(0, 0.12, 0.82);
    group.add(visor);

    for (const wx of [-1.25, 1.25]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 1.35), shellMat);
      pod.position.set(wx, 0, 0.15);
      group.add(pod);
    }
    return group;
  }

  // Scout drone
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), shellMat);
  core.castShadow = true;
  group.add(core);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.1, 8, 18), shellMat);
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 10), trimMat);
  eye.position.set(0, 0, 0.55);
  group.add(eye);

  for (const wx of [-1.05, 1.05]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.6, 0.9), shellMat);
    pod.position.set(wx, 0, 0);
    group.add(pod);
  }

  return group;
}

function createPowerupOrb(kind: 'shield' | 'triple' | 'magnet' | 'repair'): THREE.Group {
  const group = new THREE.Group();
  const colorMap: Record<typeof kind, number> = {
    shield: 0x38bdf8,
    triple: 0xf59e0b,
    magnet: 0xa855f7,
    repair: 0x22c55e,
  };
  const hex = colorMap[kind];

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.09, 8, 20),
    new THREE.MeshStandardMaterial({
      color: hex,
      emissive: hex,
      emissiveIntensity: 1.9,
      metalness: 0.6,
      roughness: 0.2,
    })
  );
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.34, 0),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: hex,
      emissiveIntensity: 2.4,
      roughness: 0.15,
    })
  );
  group.add(ring, core);
  return group;
}

function createMechRunner(shadowTex: THREE.Texture): {
  group: THREE.Group;
  bodyRoot: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  shadow: THREE.Mesh;
  jetFlames: THREE.Mesh[];
  shieldMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  const bodyRoot = new THREE.Group();
  group.add(bodyRoot);
  const jetFlames: THREE.Mesh[] = [];

  const armorMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    metalness: 0.45,
    roughness: 0.24,
    clearcoat: 0.75,
  });
  const jointMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    metalness: 0.5,
    roughness: 0.65,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xd65f24,
    metalness: 0.4,
    roughness: 0.28,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x00b050,
    emissive: 0x00b050,
    emissiveIntensity: 2.3,
    roughness: 0.1,
  });

  // Ground contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.85, 1.85),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.62 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  // Pelvis & Torso
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.44), jointMat);
  pelvis.position.y = 1.02;
  bodyRoot.add(pelvis);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.82, 0.56), armorMat);
  torso.position.y = 1.56;
  torso.castShadow = true;
  bodyRoot.add(torso);

  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.36, 0.62), accentMat);
  chestPlate.position.set(0, 1.66, -0.02);
  bodyRoot.add(chestPlate);

  // Jetpack + glowing thrusters for Double Jump
  const jetpack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.64, 0.28), jointMat);
  jetpack.position.set(0, 1.56, 0.36);
  bodyRoot.add(jetpack);

  const flameMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.9 });
  for (const jx of [-0.16, 0.16]) {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.18, 8), accentMat);
    nozzle.position.set(jx, 1.18, 0.38);
    bodyRoot.add(nozzle);

    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.72, 8), flameMat);
    flame.rotation.x = Math.PI;
    flame.position.set(jx, 0.78, 0.38);
    flame.visible = false;
    bodyRoot.add(flame);
    jetFlames.push(flame);
  }

  // Helmet Head + Glowing Visor
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.46, 0.5), armorMat);
  head.position.set(0, 2.24, 0);
  head.castShadow = true;
  bodyRoot.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.12), visorMat);
  visor.position.set(0, 2.25, -0.24);
  bodyRoot.add(visor);

  // Articulated Legs
  const makeLeg = (x: number) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(x, 0.96, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.52, 0.3), jointMat);
    thigh.position.y = -0.26;
    legPivot.add(thigh);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.46, 0.34), armorMat);
    shin.position.y = -0.7;
    shin.castShadow = true;
    legPivot.add(shin);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.44), accentMat);
    boot.position.set(0, -0.9, -0.06);
    legPivot.add(boot);
    bodyRoot.add(legPivot);
    return legPivot;
  };
  const leftLeg = makeLeg(-0.24);
  const rightLeg = makeLeg(0.24);

  // Articulated Arms
  const makeArm = (x: number) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(x, 1.85, 0);
    const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.32), accentMat);
    armPivot.add(shoulder);
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.64, 0.22), jointMat);
    forearm.position.y = -0.38;
    armPivot.add(forearm);
    bodyRoot.add(armPivot);
    return armPivot;
  };
  const leftArm = makeArm(-0.58);
  const rightArm = makeArm(0.58);

  const shieldMesh = createShieldBubble(1.55);
  shieldMesh.position.set(0, 1.35, 0);
  bodyRoot.add(shieldMesh);

  return { group, bodyRoot, leftLeg, rightLeg, leftArm, rightArm, shadow, jetFlames, shieldMesh };
}

function disposeObject3D(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.geometry?.dispose();
      if (Array.isArray(m.material)) {
        m.material.forEach((mat) => mat.dispose());
      } else if (m.material) {
        m.material.dispose();
      }
    }
  });
}

export class ThreeArcadeController {
  private container: HTMLDivElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envTex: THREE.Texture;
  private shadowTex: THREE.CanvasTexture;
  private isSoftwareGl: boolean;
  private gameId: GameId;
  private onHud: (hud: ArcadeHudSnapshot) => void;
  private input: ArcadeInputState = { left: false, right: false, up: false, down: false, action: false };

  private frameId = 0;
  private disposed = false;
  private clock = new THREE.Clock();
  private lastHudEmit = 0;

  // Shared game state
  private status: 'ready' | 'playing' | 'paused' | 'gameover' = 'ready';
  private cameraMode: CameraMode = 'chase';
  private score = 0;
  private health = 3;
  private readonly maxHealth = 3;
  private combo = 1;
  private bestCombo = 1;
  private elapsed = 0;
  private invulnTimer = 0;
  private shieldActive = false;
  private shakeTrauma = 0;
  private calloutText: string | null = null;
  private calloutTone: 'accent' | 'success' | 'danger' | 'info' = 'accent';
  private calloutTimer = 0;
  private runStatValue = 0;
  private activeRoadTex: THREE.CanvasTexture | null = null;

  // Pooled 3D particle burst system
  private particleMesh: THREE.InstancedMesh | null = null;
  private particles: ParticleSlot[] = [];

  // Shared scrolling skyline & roadside props
  private sidePylons: THREE.InstancedMesh | null = null;
  private pylonOffsets: number[] = [];
  private skylineTowers: THREE.InstancedMesh | null = null;
  private skylineData: { x: number; h: number; z: number; sx: number; sz: number }[] = [];

  // Game 1: Velocity Drift
  private playerCar: ReturnType<typeof createSportsCar> | null = null;
  private carLane = 0; // -1, 0, 1
  private carSpeed = 28;
  private nitro = 50; // 0..100
  private nitroActive = false;
  private laneSwitchCooldown = 0;
  private trafficCars: {
    group: THREE.Group;
    wheels: THREE.Mesh[];
    lane: number;
    speed: number;
    length: number;
    nearMissed: boolean;
  }[] = [];
  private boostCells: { mesh: THREE.Group; lane: number; kind: 'turbo' | 'shield' | 'repair' }[] = [];
  private driftSpawnTimer = 0;

  // Game 2: Starforge Interceptor
  private starfighter: ReturnType<typeof createStarfighter> | null = null;
  private shipX = 0;
  private fireCooldown = 0;
  private tripleShotTimer = 0;
  private lasers: { mesh: THREE.Mesh; vx: number; vz: number }[] = [];
  private enemyBullets: THREE.Mesh[] = [];
  private enemies: {
    group: THREE.Group;
    kind: 'scout' | 'cruiser' | 'boss';
    hp: number;
    maxHp: number;
    vx: number;
    vz: number;
    fireTimer: number;
  }[] = [];
  private spacePowerups: { mesh: THREE.Group; kind: 'shield' | 'triple' | 'repair' }[] = [];
  private starfield: THREE.InstancedMesh | null = null;
  private waveTimer = 0;
  private waveNumber = 1;
  private lastBossWave = 0;

  // Game 3: Cyber Runner
  private mech: ReturnType<typeof createMechRunner> | null = null;
  private runnerLane = 0;
  private runnerY = 0;
  private runnerVy = 0;
  private jumpCount = 0;
  private slideTimer = 0;
  private magnetTimer = 0;
  private runnerSpeed = 21;
  private runnerObstacles: {
    group: THREE.Group;
    lane: number;
    kind: 'low' | 'overhead' | 'wall';
    cleared: boolean;
  }[] = [];
  private runnerCores: {
    group: THREE.Group;
    lane: number;
    y: number;
    kind: 'core' | 'magnet' | 'shield';
  }[] = [];
  private runnerSpawnTimer = 0;

  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLDivElement,
    gameId: GameId,
    onHud: (hud: ArcadeHudSnapshot) => void
  ) {
    this.container = container;
    this.gameId = gameId;
    this.onHud = onHud;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(56, width / height, 0.1, 240);

    // Mandatory Studio PBR RoomEnvironment on every device
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex;
    pmrem.dispose();

    this.shadowTex = createContactShadowTexture();

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.buildGameScene(gameId);
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    this.emitHud(true);
    this.clock.start();
    this.tick();
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  };

  private handleContextRestored = () => {
    if (!this.disposed) {
      this.clock.start();
      this.tick();
    }
  };

  private handleResize() {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 300);
    const height = Math.max(this.container.clientHeight, 260);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  public setInput(patch: Partial<ArcadeInputState>) {
    Object.assign(this.input, patch);
  }

  public togglePause() {
    if (this.status === 'playing') {
      this.status = 'paused';
      this.emitHud(true);
    } else if (this.status === 'paused') {
      this.status = 'playing';
      this.clock.getDelta(); // flush pause delta
      this.emitHud(true);
    }
  }

  public toggleCameraMode(): CameraMode {
    this.cameraMode = this.cameraMode === 'chase' ? 'cockpit' : 'chase';
    this.showCallout(
      this.cameraMode === 'cockpit' ? 'COCKPIT CAM' : 'CHASE CAM',
      'info',
      1.0
    );
    this.emitHud(true);
    return this.cameraMode;
  }

  public triggerLaneStep(dir: -1 | 1) {
    if (this.status !== 'playing') return;
    if (this.gameId === 'velocity-drift') {
      this.carLane = THREE.MathUtils.clamp(this.carLane + dir, -1, 1);
    } else if (this.gameId === 'cyber-runner') {
      this.runnerLane = THREE.MathUtils.clamp(this.runnerLane + dir, -1, 1);
    }
  }

  public triggerJumpOrFire() {
    if (this.status !== 'playing') return;
    if (this.gameId === 'cyber-runner') {
      if (this.runnerY <= 0.06) {
        this.slideTimer = 0;
        this.runnerVy = 12.6;
        this.jumpCount = 1;
        arcadeAudio.playJump(false);
        this.spawnBurst(this.mech?.group.position.x || 0, 0.2, 2.5, 0x00b050, 8, 4.5);
      } else if (this.jumpCount < 2) {
        this.runnerVy = 11.4;
        this.jumpCount = 2;
        arcadeAudio.playJump(true);
        this.showCallout('JETPACK DOUBLE JUMP', 'accent', 0.9);
        this.spawnBurst(this.mech?.group.position.x || 0, this.runnerY + 0.5, 2.7, 0xf97316, 14, 6);
      }
    } else if (this.gameId === 'starforge-interceptor') {
      this.firePlayerLaser();
    } else if (this.gameId === 'velocity-drift') {
      if (this.nitro >= 15 && !this.nitroActive) {
        arcadeAudio.playBoost();
        this.showCallout('NITRO OVERDRIVE', 'accent', 1.0);
      }
    }
  }

  public triggerSlide() {
    if (this.status !== 'playing' || this.gameId !== 'cyber-runner') return;
    if (this.runnerY > 0.15) {
      // Fast-fall slam into slide!
      this.runnerVy = Math.min(this.runnerVy, -22);
    }
    this.slideTimer = 0.62;
    arcadeAudio.playSlide();
  }

  public startGame() {
    this.resetGameEntities();
    this.status = 'playing';
    this.clock.getDelta();
    this.emitHud(true);
  }

  public switchGame(nextId: GameId) {
    if (this.gameId === nextId) return;
    this.gameId = nextId;
    this.buildGameScene(nextId);
    this.emitHud(true);
  }

  private showCallout(
    text: string,
    tone: 'accent' | 'success' | 'danger' | 'info' = 'accent',
    duration = 1.35
  ) {
    this.calloutText = text;
    this.calloutTone = tone;
    this.calloutTimer = duration;
  }

  private addShake(amount: number) {
    this.shakeTrauma = Math.min(1, this.shakeTrauma + amount);
  }

  private initParticlePool() {
    const geo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.particleMesh.frustumCulled = false;
    this.particles = [];

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 1,
        colorHex: 0xffffff,
        gravity: 9,
      });
      _pos.set(0, -100, 0);
      _scale.set(0, 0, 0);
      _mat4.compose(_pos, _quat.identity(), _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      _color.setHex(0xffffff);
      this.particleMesh.setColorAt(i, _color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count = 16,
    speed = 7.5,
    gravity = 10
  ) {
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.x = x + (Math.random() - 0.5) * 0.4;
        p.y = y + (Math.random() - 0.5) * 0.4;
        p.z = z + (Math.random() - 0.5) * 0.4;
        const theta = Math.random() * Math.PI * 2;
        const elev = (Math.random() - 0.25) * Math.PI;
        const spd = speed * (0.45 + Math.random() * 0.85);
        p.vx = Math.cos(theta) * Math.cos(elev) * spd;
        p.vy = Math.sin(elev) * spd + 1.8;
        p.vz = Math.sin(theta) * Math.cos(elev) * spd;
        p.maxLife = 0.28 + Math.random() * 0.34;
        p.life = p.maxLife;
        p.size = 0.7 + Math.random() * 1.1;
        p.colorHex = colorHex;
        p.gravity = gravity;
        spawned++;
      }
    }
  }

  private updateParticles(dt: number) {
    if (!this.particleMesh) return;
    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _pos.set(0, -100, 0);
        _scale.set(0, 0, 0);
        _mat4.compose(_pos, _quat.identity(), _scale);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const ratio = p.life / p.maxLife;
      const s = p.size * ratio;
      _pos.set(p.x, p.y, p.z);
      _euler.set(p.life * 7, p.life * 5, 0);
      _quat.setFromEuler(_euler);
      _scale.set(s, s, s);
      _mat4.compose(_pos, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      _color.setHex(p.colorHex);
      this.particleMesh.setColorAt(i, _color);
    }
    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private buildSkyline(accentHex: number) {
    const count = 44;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x161e2e,
      metalness: 0.45,
      roughness: 0.52,
      emissive: accentHex,
      emissiveIntensity: 0.08,
    });
    this.skylineTowers = new THREE.InstancedMesh(geo, mat, count);
    this.skylineTowers.frustumCulled = false;
    this.skylineData = [];

    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (12.5 + Math.random() * 14);
      const h = 6 + Math.random() * 20;
      const sx = 2.8 + Math.random() * 3.8;
      const sz = 3.2 + Math.random() * 4.5;
      const z = 14 - Math.floor(i / 2) * 10 - Math.random() * 4;
      this.skylineData.push({ x, h, z, sx, sz });
      _pos.set(x, h / 2 - 0.1, z);
      _scale.set(sx, h, sz);
      _mat4.compose(_pos, _quat.identity(), _scale);
      this.skylineTowers.setMatrixAt(i, _mat4);
      _color.setHex(i % 4 === 0 ? 0x243047 : i % 3 === 0 ? 0x1c2538 : 0x151c2b);
      this.skylineTowers.setColorAt(i, _color);
    }
    this.skylineTowers.instanceMatrix.needsUpdate = true;
    if (this.skylineTowers.instanceColor) this.skylineTowers.instanceColor.needsUpdate = true;
    this.scene.add(this.skylineTowers);
  }

  private updateSkyline(dt: number, speed: number) {
    if (!this.skylineTowers) return;
    for (let i = 0; i < this.skylineData.length; i++) {
      const t = this.skylineData[i];
      t.z += dt * speed * 0.72;
      if (t.z > 22) t.z -= 220;
      _pos.set(t.x, t.h / 2 - 0.1, t.z);
      _scale.set(t.sx, t.h, t.sz);
      _mat4.compose(_pos, _quat.identity(), _scale);
      this.skylineTowers.setMatrixAt(i, _mat4);
    }
    this.skylineTowers.instanceMatrix.needsUpdate = true;
  }

  private clearSceneObjects() {
    while (this.scene.children.length > 0) {
      const child = this.scene.children[0];
      this.scene.remove(child);
      disposeObject3D(child);
    }
    this.activeRoadTex?.dispose();
    this.activeRoadTex = null;
    this.particleMesh = null;
    this.particles = [];
    this.playerCar = null;
    this.trafficCars = [];
    this.boostCells = [];
    this.starfighter = null;
    this.lasers = [];
    this.enemyBullets = [];
    this.enemies = [];
    this.spacePowerups = [];
    this.starfield = null;
    this.mech = null;
    this.runnerObstacles = [];
    this.runnerCores = [];
    this.sidePylons = null;
    this.pylonOffsets = [];
    this.skylineTowers = null;
    this.skylineData = [];
  }

  private addStudioLighting(skyHex: number, groundHex: number, fogDensity: number, rimHex = 0xd65f24) {
    this.scene.background = new THREE.Color(skyHex);
    this.scene.fog = new THREE.FogExp2(skyHex, fogDensity);

    const hemi = new THREE.HemisphereLight(0xcbe4ff, groundHex, 0.78);
    hemi.position.set(0, 30, 0);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1dc, 1.95);
    key.position.set(12, 22, 14);
    key.castShadow = !this.isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -16;
    key.shadow.camera.right = 16;
    key.shadow.camera.top = 16;
    key.shadow.camera.bottom = -16;
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 55;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(rimHex, 0.95);
    rim.position.set(-10, 8, -16);
    this.scene.add(rim);
  }

  private buildGameScene(gameId: GameId) {
    this.clearSceneObjects();
    this.status = 'ready';
    this.score = 0;
    this.health = this.maxHealth;
    this.combo = 1;
    this.bestCombo = 1;
    this.elapsed = 0;
    this.invulnTimer = 0;
    this.shieldActive = false;
    this.shakeTrauma = 0;
    this.calloutText = null;
    this.calloutTimer = 0;
    this.runStatValue = 0;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    if (gameId === 'velocity-drift') {
      this.addStudioLighting(0x090e1a, 0x151822, 0.013, 0xd65f24);
      this.camera.fov = 58;
      this.camera.position.set(0, 5.2, 10.2);
      this.camera.lookAt(0, 1.0, -10);
      this.camera.updateProjectionMatrix();

      // Extended outdoor night horizon ground
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(260, 260),
        new THREE.MeshStandardMaterial({ color: 0x0d121e, roughness: 0.92, metalness: 0.05 })
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(0, -0.05, -60);
      this.scene.add(ground);

      // Procedural 3-lane highway
      this.activeRoadTex = createRoadTexture(maxAniso, 'highway');
      const road = new THREE.Mesh(
        new THREE.PlaneGeometry(11.6, 220),
        new THREE.MeshStandardMaterial({
          map: this.activeRoadTex,
          roughness: 0.68,
          metalness: 0.14,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      road.rotation.x = -Math.PI / 2;
      road.position.set(0, 0.0, -70);
      road.receiveShadow = true;
      this.scene.add(road);

      // Low metallic guardrails along both highway edges
      const railMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.78, roughness: 0.3 });
      for (const rx of [-6.05, 6.05]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 220), railMat);
        rail.position.set(rx, 0.32, -70);
        this.scene.add(rail);
      }

      // Instanced roadside light pylons (44 instances)
      const pylonGeo = new THREE.BoxGeometry(0.28, 5.0, 0.28);
      const pylonMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        metalness: 0.75,
        roughness: 0.3,
        emissive: 0xd65f24,
        emissiveIntensity: 0.28,
      });
      this.sidePylons = new THREE.InstancedMesh(pylonGeo, pylonMat, 44);
      this.sidePylons.frustumCulled = false;
      this.pylonOffsets = [];
      for (let i = 0; i < 44; i++) {
        const z = 14 - Math.floor(i / 2) * 9;
        this.pylonOffsets.push(z);
        const side = i % 2 === 0 ? -6.7 : 6.7;
        _pos.set(side, 2.5, z);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat.identity(), _scale);
        this.sidePylons.setMatrixAt(i, _mat4);
      }
      this.sidePylons.instanceMatrix.needsUpdate = true;
      this.scene.add(this.sidePylons);

      this.buildSkyline(0xd65f24);

      this.playerCar = createSportsCar(0xd65f24, 0xff3b30, this.shadowTex, true);
      this.playerCar.group.position.set(0, 0, 2.4);
      this.scene.add(this.playerCar.group);
      this.carLane = 0;
      this.carSpeed = 28;
      this.nitro = 50;
      this.nitroActive = false;
    } else if (gameId === 'starforge-interceptor') {
      this.addStudioLighting(0x050914, 0x0b1222, 0.0075, 0x38bdf8);
      this.camera.fov = 56;
      this.camera.position.set(0, 6.2, 11.4);
      this.camera.lookAt(0, 0.4, -14);
      this.camera.updateProjectionMatrix();

      // Instanced starfield (240 stars with color/scale depth)
      const starGeo = new THREE.OctahedronGeometry(0.16, 0);
      const starMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      this.starfield = new THREE.InstancedMesh(starGeo, starMat, 240);
      this.starfield.frustumCulled = false;
      this.pylonOffsets = [];
      for (let i = 0; i < 240; i++) {
        const x = (Math.random() - 0.5) * 105;
        const y = (Math.random() - 0.5) * 50 + 6;
        const z = -Math.random() * 150 + 12;
        this.pylonOffsets.push(x, y, z);
        const s = 0.5 + Math.random() * 1.15;
        _pos.set(x, y, z);
        _scale.set(s, s, s);
        _mat4.compose(_pos, _quat.identity(), _scale);
        this.starfield.setMatrixAt(i, _mat4);
        _color.setHex(i % 7 === 0 ? 0xfdba74 : i % 5 === 0 ? 0x93c5fd : 0xffffff);
        this.starfield.setColorAt(i, _color);
      }
      this.starfield.instanceMatrix.needsUpdate = true;
      if (this.starfield.instanceColor) this.starfield.instanceColor.needsUpdate = true;
      this.scene.add(this.starfield);

      // Subtle horizon planetary arc + atmospheric ring below
      const planet = new THREE.Mesh(
        new THREE.SphereGeometry(42, 32, 24),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85, metalness: 0.15 })
      );
      planet.position.set(0, -47, -55);
      this.scene.add(planet);

      const planetRing = new THREE.Mesh(
        new THREE.TorusGeometry(45, 0.35, 8, 64),
        new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.35 })
      );
      planetRing.position.set(0, -45, -55);
      planetRing.rotation.x = Math.PI / 2.2;
      this.scene.add(planetRing);

      this.starfighter = createStarfighter();
      this.starfighter.group.position.set(0, 0.8, 3.2);
      this.scene.add(this.starfighter.group);
      this.shipX = 0;
      this.waveNumber = 1;
      this.lastBossWave = 0;
      this.tripleShotTimer = 0;
    } else {
      // Cyber Runner 3D
      this.addStudioLighting(0x0e1218, 0x161a22, 0.014, 0x00b050);
      this.camera.fov = 56;
      this.camera.position.set(0, 5.4, 10.6);
      this.camera.lookAt(0, 1.5, -10);
      this.camera.updateProjectionMatrix();

      const outerFloor = new THREE.Mesh(
        new THREE.PlaneGeometry(240, 240),
        new THREE.MeshStandardMaterial({ color: 0x10141d, roughness: 0.9, metalness: 0.08 })
      );
      outerFloor.rotation.x = -Math.PI / 2;
      outerFloor.position.set(0, -0.06, -55);
      this.scene.add(outerFloor);

      this.activeRoadTex = createRoadTexture(maxAniso, 'runner');
      const track = new THREE.Mesh(
        new THREE.PlaneGeometry(10.8, 210),
        new THREE.MeshStandardMaterial({
          map: this.activeRoadTex,
          roughness: 0.62,
          metalness: 0.2,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      track.rotation.x = -Math.PI / 2;
      track.position.set(0, 0, -65);
      track.receiveShadow = true;
      this.scene.add(track);

      // Instanced gantry posts
      const postGeo = new THREE.BoxGeometry(0.34, 5.4, 0.42);
      const postMat = new THREE.MeshStandardMaterial({
        color: 0x27272a,
        metalness: 0.72,
        roughness: 0.34,
        emissive: 0x00b050,
        emissiveIntensity: 0.22,
      });
      this.sidePylons = new THREE.InstancedMesh(postGeo, postMat, 40);
      this.sidePylons.frustumCulled = false;
      this.pylonOffsets = [];
      for (let i = 0; i < 40; i++) {
        const z = 12 - Math.floor(i / 2) * 10;
        this.pylonOffsets.push(z);
        const side = i % 2 === 0 ? -6.2 : 6.2;
        _pos.set(side, 2.7, z);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat.identity(), _scale);
        this.sidePylons.setMatrixAt(i, _mat4);
      }
      this.sidePylons.instanceMatrix.needsUpdate = true;
      this.scene.add(this.sidePylons);

      this.buildSkyline(0x00b050);

      this.mech = createMechRunner(this.shadowTex);
      this.mech.group.position.set(0, 0, 2.5);
      this.scene.add(this.mech.group);
      this.runnerLane = 0;
      this.runnerY = 0;
      this.runnerVy = 0;
      this.jumpCount = 0;
      this.slideTimer = 0;
      this.magnetTimer = 0;
      this.runnerSpeed = 21;
    }

    this.initParticlePool();
  }

  private resetGameEntities() {
    this.score = 0;
    this.health = this.maxHealth;
    this.combo = 1;
    this.bestCombo = 1;
    this.elapsed = 0;
    this.invulnTimer = 0;
    this.shieldActive = false;
    this.shakeTrauma = 0;
    this.calloutText = null;
    this.calloutTimer = 0;
    this.runStatValue = 0;

    for (const c of this.trafficCars) {
      this.scene.remove(c.group);
      disposeObject3D(c.group);
    }
    this.trafficCars = [];
    for (const b of this.boostCells) {
      this.scene.remove(b.mesh);
      disposeObject3D(b.mesh);
    }
    this.boostCells = [];
    for (const l of this.lasers) {
      this.scene.remove(l.mesh);
      disposeObject3D(l.mesh);
    }
    this.lasers = [];
    for (const eb of this.enemyBullets) {
      this.scene.remove(eb);
      disposeObject3D(eb);
    }
    this.enemyBullets = [];
    for (const e of this.enemies) {
      this.scene.remove(e.group);
      disposeObject3D(e.group);
    }
    this.enemies = [];
    for (const p of this.spacePowerups) {
      this.scene.remove(p.mesh);
      disposeObject3D(p.mesh);
    }
    this.spacePowerups = [];
    for (const o of this.runnerObstacles) {
      this.scene.remove(o.group);
      disposeObject3D(o.group);
    }
    this.runnerObstacles = [];
    for (const c of this.runnerCores) {
      this.scene.remove(c.group);
      disposeObject3D(c.group);
    }
    this.runnerCores = [];

    for (const p of this.particles) p.active = false;

    this.carLane = 0;
    this.carSpeed = 28;
    this.nitro = 55;
    this.nitroActive = false;
    this.driftSpawnTimer = 0.55;
    if (this.playerCar) {
      this.playerCar.group.position.set(0, 0, 2.4);
      this.playerCar.group.rotation.set(0, 0, 0);
      this.playerCar.group.visible = true;
      if (this.playerCar.shieldMesh) this.playerCar.shieldMesh.visible = false;
    }

    this.shipX = 0;
    this.waveNumber = 1;
    this.lastBossWave = 0;
    this.waveTimer = 0.5;
    this.tripleShotTimer = 0;
    if (this.starfighter) {
      this.starfighter.group.position.set(0, 0.8, 3.2);
      this.starfighter.group.rotation.set(0, 0, 0);
      this.starfighter.group.visible = true;
      this.starfighter.shieldMesh.visible = false;
    }

    this.runnerLane = 0;
    this.runnerY = 0;
    this.runnerVy = 0;
    this.jumpCount = 0;
    this.slideTimer = 0;
    this.magnetTimer = 0;
    this.runnerSpeed = 21;
    this.runnerSpawnTimer = 0.6;
    if (this.mech) {
      this.mech.group.position.set(0, 0, 2.5);
      this.mech.bodyRoot.position.y = 0;
      this.mech.bodyRoot.rotation.set(0, 0, 0);
      this.mech.bodyRoot.scale.set(1, 1, 1);
      this.mech.group.visible = true;
      this.mech.shieldMesh.visible = false;
    }
  }

  private applyPlayerDamage(impactX: number, impactY: number, impactZ: number) {
    if (this.invulnTimer > 0) return;

    if (this.shieldActive) {
      this.shieldActive = false;
      this.invulnTimer = 0.9;
      this.addShake(0.45);
      arcadeAudio.playPowerup();
      this.spawnBurst(impactX, impactY, impactZ, 0x38bdf8, 22, 8);
      this.showCallout('SHIELD ABSORBED HIT!', 'info', 1.3);
      this.emitHud(true);
      return;
    }

    arcadeAudio.playExplosion(false);
    this.spawnBurst(impactX, impactY, impactZ, 0xef4444, 24, 9);
    this.addShake(0.75);
    this.health -= 1;
    this.combo = 1;
    this.invulnTimer = 1.25;
    if (this.health <= 0) {
      this.health = 0;
      this.status = 'gameover';
      arcadeAudio.playGameOver();
      this.showCallout('HULL CRITICAL', 'danger', 1.5);
    } else {
      this.showCallout(`IMPACT! ${this.health} HP LEFT`, 'danger', 1.1);
    }
    this.emitHud(true);
  }

  private firePlayerLaser() {
    if (!this.starfighter || this.fireCooldown > 0) return;
    const isTriple = this.tripleShotTimer > 0;
    this.fireCooldown = isTriple ? 0.14 : 0.17;
    arcadeAudio.playLaser(isTriple);

    const boltMat = new THREE.MeshBasicMaterial({ color: isTriple ? 0xfacc15 : 0xff7a2f });
    const boltGeo = new THREE.CylinderGeometry(0.065, 0.065, 1.35, 6);
    boltGeo.rotateX(Math.PI / 2);

    const offsets: Array<{ dx: number; vx: number }> = isTriple
      ? [
          { dx: -1.35, vx: -5.5 },
          { dx: 0, vx: 0 },
          { dx: 1.35, vx: 5.5 },
        ]
      : [
          { dx: -1.2, vx: 0 },
          { dx: 1.2, vx: 0 },
        ];

    for (const o of offsets) {
      const bolt = new THREE.Mesh(boltGeo, boltMat);
      bolt.position.set(
        this.starfighter.group.position.x + o.dx,
        this.starfighter.group.position.y,
        this.starfighter.group.position.z - 1.2
      );
      if (o.vx !== 0) {
        bolt.rotation.y = o.vx > 0 ? -0.09 : 0.09;
      }
      this.scene.add(bolt);
      this.lasers.push({ mesh: bolt, vx: o.vx, vz: -68 });
    }
  }

  private updateVelocityDrift(dt: number) {
    if (!this.playerCar) return;
    const laneX = [-3.2, 0, 3.2];

    if (this.status === 'playing') {
      this.laneSwitchCooldown = Math.max(0, this.laneSwitchCooldown - dt);
      if (this.laneSwitchCooldown <= 0) {
        if (this.input.left) {
          this.carLane = Math.max(-1, this.carLane - 1);
          this.laneSwitchCooldown = 0.17;
        } else if (this.input.right) {
          this.carLane = Math.min(1, this.carLane + 1);
          this.laneSwitchCooldown = 0.17;
        }
      }

      const wantsBoost = this.input.up || this.input.action;
      if (wantsBoost && this.nitro > 4) {
        this.nitroActive = true;
        this.nitro = Math.max(0, this.nitro - dt * 28);
        if (Math.random() < 0.55) {
          this.spawnBurst(
            this.playerCar.group.position.x + (Math.random() > 0.5 ? 0.45 : -0.45),
            0.35,
            this.playerCar.group.position.z + 2.1,
            0x38bdf8,
            1,
            2.2,
            2
          );
        }
      } else {
        this.nitroActive = false;
        this.nitro = Math.min(100, this.nitro + dt * 4.5);
      }

      const baseSpeed = Math.min(46, 28 + this.elapsed * 0.42);
      const targetSpeed = this.nitroActive ? baseSpeed + 18 : baseSpeed;
      this.carSpeed = THREE.MathUtils.damp(this.carSpeed, targetSpeed, 5.5, dt);
      this.score += dt * this.carSpeed * (this.nitroActive ? 3.4 : 2.1);

      const targetFov =
        (this.cameraMode === 'cockpit' ? 66 : 58) +
        (this.nitroActive ? 11 : (this.carSpeed - 28) * 0.25);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();

      // Spawn oncoming traffic (sports cars + heavy freight trucks) & power-ups
      this.driftSpawnTimer -= dt;
      if (this.driftSpawnTimer <= 0) {
        this.driftSpawnTimer = Math.max(0.52, 1.12 - this.elapsed * 0.011);
        const occupiedLane = Math.floor(Math.random() * 3) - 1;
        const isTruck = Math.random() < 0.28;

        if (isTruck) {
          const truck = createHighwayTruck(this.shadowTex);
          truck.group.position.set(laneX[occupiedLane + 1], 0, -105);
          this.scene.add(truck.group);
          this.trafficCars.push({
            group: truck.group,
            wheels: truck.wheels,
            lane: occupiedLane,
            speed: 10 + Math.random() * 4,
            length: 4.5,
            nearMissed: false,
          });
        } else {
          const colors = [0x334155, 0x1d4ed8, 0x475569, 0xe2e8f0, 0x10b981];
          const carColor = colors[Math.floor(Math.random() * colors.length)];
          const npc = createSportsCar(carColor, 0xef4444, this.shadowTex, false);
          npc.group.position.set(laneX[occupiedLane + 1], 0, -102);
          this.scene.add(npc.group);
          this.trafficCars.push({
            group: npc.group,
            wheels: npc.wheels,
            lane: occupiedLane,
            speed: 12 + Math.random() * 8,
            length: 3.25,
            nearMissed: false,
          });
        }

        // Spawn collectible turbo cell / shield / repair in a free lane
        if (Math.random() < 0.52) {
          const freeLanes = [-1, 0, 1].filter((l) => l !== occupiedLane);
          const pickLane = freeLanes[Math.floor(Math.random() * freeLanes.length)];
          const roll = Math.random();
          const kind: 'turbo' | 'shield' | 'repair' =
            roll < 0.14 && !this.shieldActive
              ? 'shield'
              : roll < 0.22 && this.health < this.maxHealth
              ? 'repair'
              : 'turbo';

          let cellGroup: THREE.Group;
          if (kind === 'shield' || kind === 'repair') {
            cellGroup = createPowerupOrb(kind);
          } else {
            cellGroup = new THREE.Group();
            const outer = new THREE.Mesh(
              new THREE.TorusGeometry(0.55, 0.1, 8, 18),
              new THREE.MeshStandardMaterial({
                color: 0xd65f24,
                emissive: 0xd65f24,
                emissiveIntensity: 1.6,
                metalness: 0.6,
                roughness: 0.2,
              })
            );
            const core = new THREE.Mesh(
              new THREE.OctahedronGeometry(0.28, 0),
              new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 2 })
            );
            cellGroup.add(outer, core);
          }
          cellGroup.position.set(laneX[pickLane + 1], 0.95, -100);
          this.scene.add(cellGroup);
          this.boostCells.push({ mesh: cellGroup, lane: pickLane, kind });
        }
      }
    } else if (this.status === 'ready') {
      this.carSpeed = 16;
      this.nitroActive = false;
      this.carLane = Math.round(Math.sin(this.elapsed * 0.7) * 0.8);
    }

    const targetX = laneX[this.carLane + 1];
    const prevX = this.playerCar.group.position.x;
    this.playerCar.group.position.x = THREE.MathUtils.damp(prevX, targetX, 12, dt);
    const vx = (this.playerCar.group.position.x - prevX) / Math.max(dt, 0.001);
    this.playerCar.group.rotation.z = THREE.MathUtils.damp(
      this.playerCar.group.rotation.z,
      THREE.MathUtils.clamp(-vx * 0.025, -0.18, 0.18),
      10,
      dt
    );
    this.playerCar.group.rotation.y = THREE.MathUtils.damp(
      this.playerCar.group.rotation.y,
      THREE.MathUtils.clamp(-vx * 0.022, -0.16, 0.16),
      10,
      dt
    );
    for (const w of this.playerCar.wheels) {
      w.rotation.x -= dt * this.carSpeed * 0.52;
    }

    // Animate nitro afterburner flames & shield bubble
    for (const flame of this.playerCar.nitroFlames) {
      flame.visible = this.nitroActive && this.status === 'playing';
      if (flame.visible) {
        const pulse = 0.85 + Math.sin(this.elapsed * 42) * 0.25;
        flame.scale.set(1, pulse, 1);
      }
    }
    if (this.playerCar.shieldMesh) {
      this.playerCar.shieldMesh.visible = this.shieldActive;
      this.playerCar.shieldMesh.rotation.y += dt * 1.4;
    }
    this.playerCar.group.visible =
      this.invulnTimer <= 0 || Math.floor(this.invulnTimer * 16) % 2 === 0;

    // Smooth Chase vs Cockpit camera positioning
    const desiredCamX =
      this.cameraMode === 'cockpit'
        ? this.playerCar.group.position.x
        : this.playerCar.group.position.x * 0.48;
    const desiredCamY = this.cameraMode === 'cockpit' ? 1.55 : 5.2;
    const desiredCamZ = this.cameraMode === 'cockpit' ? 1.55 : 10.2;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, desiredCamX, 8, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, desiredCamY, 7, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, desiredCamZ, 7, dt);
    this.camera.lookAt(
      this.cameraMode === 'cockpit' ? this.playerCar.group.position.x : 0,
      this.cameraMode === 'cockpit' ? 1.15 : 1.0,
      -18
    );

    if (this.activeRoadTex) {
      this.activeRoadTex.offset.y += dt * this.carSpeed * 0.095;
    }

    if (this.sidePylons) {
      for (let i = 0; i < this.pylonOffsets.length; i++) {
        let z = this.pylonOffsets[i] + dt * this.carSpeed;
        if (z > 16) z -= 198;
        this.pylonOffsets[i] = z;
        const side = i % 2 === 0 ? -6.7 : 6.7;
        _pos.set(side, 2.5, z);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat.identity(), _scale);
        this.sidePylons.setMatrixAt(i, _mat4);
      }
      this.sidePylons.instanceMatrix.needsUpdate = true;
    }
    this.updateSkyline(dt, this.carSpeed);

    // Update traffic, near-misses & collisions
    for (let i = this.trafficCars.length - 1; i >= 0; i--) {
      const npc = this.trafficCars[i];
      npc.group.position.z += dt * (this.carSpeed - npc.speed * 0.35);
      for (const w of npc.wheels) w.rotation.x -= dt * 10;

      if (this.status === 'playing') {
        const dx = Math.abs(npc.group.position.x - this.playerCar.group.position.x);
        const dz = Math.abs(npc.group.position.z - this.playerCar.group.position.z);

        if (dx < 1.55 && dz < npc.length) {
          this.scene.remove(npc.group);
          disposeObject3D(npc.group);
          this.trafficCars.splice(i, 1);
          this.applyPlayerDamage(
            this.playerCar.group.position.x,
            0.9,
            this.playerCar.group.position.z
          );
          continue;
        }

        // Near-miss overtake bonus when grazing an adjacent lane at close Z
        if (
          !npc.nearMissed &&
          npc.group.position.z > this.playerCar.group.position.z + 0.6 &&
          dx >= 1.55 &&
          dx < 3.65
        ) {
          npc.nearMissed = true;
          this.runStatValue += 1;
          this.combo = Math.min(10, this.combo + 1);
          this.bestCombo = Math.max(this.bestCombo, this.combo);
          const bonus = 160 * this.combo;
          this.score += bonus;
          this.nitro = Math.min(100, this.nitro + 18);
          this.addShake(0.14);
          arcadeAudio.playNearMiss();
          this.showCallout(`NEAR MISS +${bonus}`, 'accent', 1.0);
        }
      }

      if (npc.group.position.z > 18) {
        this.scene.remove(npc.group);
        disposeObject3D(npc.group);
        this.trafficCars.splice(i, 1);
      }
    }

    // Update boost cells & power-ups
    for (let i = this.boostCells.length - 1; i >= 0; i--) {
      const cell = this.boostCells[i];
      cell.mesh.position.z += dt * this.carSpeed;
      cell.mesh.rotation.y += dt * 3.4;

      if (this.status === 'playing') {
        const dx = Math.abs(cell.mesh.position.x - this.playerCar.group.position.x);
        const dz = Math.abs(cell.mesh.position.z - this.playerCar.group.position.z);
        if (dx < 1.55 && dz < 2.2) {
          if (cell.kind === 'shield') {
            this.shieldActive = true;
            arcadeAudio.playPowerup();
            this.spawnBurst(cell.mesh.position.x, 1, cell.mesh.position.z, 0x38bdf8, 16, 6);
            this.showCallout('ENERGY SHIELD ACTIVE', 'info', 1.3);
          } else if (cell.kind === 'repair') {
            this.health = Math.min(this.maxHealth, this.health + 1);
            arcadeAudio.playPowerup();
            this.spawnBurst(cell.mesh.position.x, 1, cell.mesh.position.z, 0x22c55e, 16, 6);
            this.showCallout('HULL REPAIRED +1 HP', 'success', 1.3);
          } else {
            this.combo = Math.min(10, this.combo + 1);
            this.bestCombo = Math.max(this.bestCombo, this.combo);
            this.score += 150 * this.combo;
            this.nitro = Math.min(100, this.nitro + 24);
            arcadeAudio.playCollect(this.combo);
            this.spawnBurst(cell.mesh.position.x, 1, cell.mesh.position.z, 0xf97316, 12, 5.5);
          }
          this.scene.remove(cell.mesh);
          disposeObject3D(cell.mesh);
          this.boostCells.splice(i, 1);
          this.emitHud(true);
          continue;
        }
      }

      if (cell.mesh.position.z > 14) {
        this.scene.remove(cell.mesh);
        disposeObject3D(cell.mesh);
        this.boostCells.splice(i, 1);
      }
    }
  }

  private updateStarforge(dt: number) {
    if (!this.starfighter) return;

    // Move starfield
    if (this.starfield) {
      for (let i = 0; i < 240; i++) {
        const idx = i * 3;
        let z = this.pylonOffsets[idx + 2] + dt * 36;
        if (z > 14) z -= 155;
        this.pylonOffsets[idx + 2] = z;
        _pos.set(this.pylonOffsets[idx], this.pylonOffsets[idx + 1], z);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat.identity(), _scale);
        this.starfield.setMatrixAt(i, _mat4);
      }
      this.starfield.instanceMatrix.needsUpdate = true;
    }

    const activeBoss = this.enemies.find((e) => e.kind === 'boss') || null;

    if (this.status === 'playing') {
      const moveDir = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
      this.shipX = THREE.MathUtils.clamp(this.shipX + moveDir * dt * 14.5, -7.4, 7.4);

      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
      this.tripleShotTimer = Math.max(0, this.tripleShotTimer - dt);

      if (this.input.action || this.input.up) {
        this.firePlayerLaser();
      }

      this.waveNumber = 1 + Math.floor(this.elapsed / 14);

      // Spawn Dreadnought Boss every 3rd wave
      if (this.waveNumber % 3 === 0 && this.waveNumber > this.lastBossWave && !activeBoss) {
        this.lastBossWave = this.waveNumber;
        const boss = createEnemyDrone('boss');
        boss.position.set(0, 1.0, -52);
        this.scene.add(boss);
        const bossHp = 12 + this.waveNumber * 2;
        this.enemies.push({
          group: boss,
          kind: 'boss',
          hp: bossHp,
          maxHp: bossHp,
          vx: 3.4,
          vz: 8,
          fireTimer: 1.2,
        });
        arcadeAudio.playBossAlert();
        this.showCallout(`WAVE ${this.waveNumber} BOSS INCOMING!`, 'danger', 2.0);
        this.emitHud(true);
      }

      this.waveTimer -= dt;
      if (this.waveTimer <= 0 && !activeBoss) {
        this.waveTimer = Math.max(0.42, 1.1 - this.waveNumber * 0.075);
        const isCruiser = this.waveNumber >= 2 && Math.random() < 0.28;
        const kind = isCruiser ? 'cruiser' : 'scout';
        const drone = createEnemyDrone(kind);
        drone.position.set((Math.random() - 0.5) * 13.5, 0.85, -80);
        this.scene.add(drone);
        this.enemies.push({
          group: drone,
          kind,
          hp: isCruiser ? 3 : 1,
          maxHp: isCruiser ? 3 : 1,
          vx: (Math.random() - 0.5) * (isCruiser ? 1.8 : 3.2),
          vz: (isCruiser ? 12.5 : 16.5) + this.waveNumber * 2.1,
          fireTimer: isCruiser ? 1.1 + Math.random() * 0.8 : 99,
        });
      }
    } else if (this.status === 'ready') {
      this.shipX = Math.sin(this.elapsed * 0.9) * 3.4;
    }

    const prevX = this.starfighter.group.position.x;
    this.starfighter.group.position.x = THREE.MathUtils.damp(prevX, this.shipX, 13, dt);
    this.starfighter.group.position.y = 0.85 + Math.sin(this.elapsed * 3.4) * 0.14;
    const vx = (this.starfighter.group.position.x - prevX) / Math.max(dt, 0.001);
    this.starfighter.group.rotation.z = THREE.MathUtils.damp(
      this.starfighter.group.rotation.z,
      THREE.MathUtils.clamp(-vx * 0.048, -0.48, 0.48),
      10,
      dt
    );
    this.starfighter.shieldMesh.visible = this.shieldActive;
    this.starfighter.shieldMesh.rotation.y += dt * 1.6;
    this.starfighter.group.visible =
      this.invulnTimer <= 0 || Math.floor(this.invulnTimer * 16) % 2 === 0;

    for (const t of this.starfighter.thrusters) {
      const pulse = 0.85 + Math.sin(this.elapsed * 38) * 0.22;
      t.scale.set(1, pulse, 1);
    }

    // Smooth Chase vs Cockpit camera
    const desiredCamX =
      this.cameraMode === 'cockpit'
        ? this.starfighter.group.position.x
        : this.starfighter.group.position.x * 0.34;
    const desiredCamY = this.cameraMode === 'cockpit' ? 1.65 : 6.2;
    const desiredCamZ = this.cameraMode === 'cockpit' ? 2.6 : 11.4;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, desiredCamX, 8, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, desiredCamY, 7, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, desiredCamZ, 7, dt);
    this.camera.lookAt(
      this.cameraMode === 'cockpit' ? this.starfighter.group.position.x : 0,
      0.5,
      -20
    );

    // Move player lasers
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const bolt = this.lasers[i];
      bolt.mesh.position.x += bolt.vx * dt;
      bolt.mesh.position.z += bolt.vz * dt;
      if (bolt.mesh.position.z < -88) {
        this.scene.remove(bolt.mesh);
        disposeObject3D(bolt.mesh);
        this.lasers.splice(i, 1);
      }
    }

    // Move enemy plasma bullets
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const eb = this.enemyBullets[i];
      eb.position.z += dt * 32;
      if (this.status === 'playing') {
        const dx = Math.abs(eb.position.x - this.starfighter.group.position.x);
        const dz = Math.abs(eb.position.z - this.starfighter.group.position.z);
        if (dx < 1.4 && dz < 1.5) {
          this.scene.remove(eb);
          disposeObject3D(eb);
          this.enemyBullets.splice(i, 1);
          this.applyPlayerDamage(
            this.starfighter.group.position.x,
            this.starfighter.group.position.y,
            this.starfighter.group.position.z
          );
          continue;
        }
      }
      if (eb.position.z > 14) {
        this.scene.remove(eb);
        disposeObject3D(eb);
        this.enemyBullets.splice(i, 1);
      }
    }

    // Move enemy ships & handle combat
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      if (enemy.kind === 'boss') {
        // Boss hovers at Z = -22 and strafes left/right firing plasma volleys
        if (enemy.group.position.z < -22) {
          enemy.group.position.z += dt * 16;
        } else {
          enemy.group.position.x += enemy.vx * dt;
          if (enemy.group.position.x > 5.4 || enemy.group.position.x < -5.4) {
            enemy.vx = -enemy.vx;
          }
          const halo = enemy.group.getObjectByName('bossHalo');
          if (halo) halo.rotation.z += dt * 2.2;
          enemy.fireTimer -= dt;
          if (enemy.fireTimer <= 0 && this.status === 'playing') {
            enemy.fireTimer = 1.05;
            const bMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
            const bGeo = new THREE.SphereGeometry(0.28, 8, 8);
            for (const bx of [-2.2, 0, 2.2]) {
              const shot = new THREE.Mesh(bGeo, bMat);
              shot.position.set(enemy.group.position.x + bx, 0.9, enemy.group.position.z + 1.8);
              this.scene.add(shot);
              this.enemyBullets.push(shot);
            }
          }
        }
      } else {
        enemy.group.position.z += dt * enemy.vz;
        enemy.group.position.x = THREE.MathUtils.clamp(enemy.group.position.x + enemy.vx * dt, -7.2, 7.2);
        if (enemy.kind === 'scout') {
          enemy.group.rotation.y += dt * 2.2;
          enemy.group.rotation.z += dt * 1.1;
        } else {
          // Cruiser fires plasma shots
          enemy.fireTimer -= dt;
          if (enemy.fireTimer <= 0 && enemy.group.position.z < -8 && this.status === 'playing') {
            enemy.fireTimer = 1.65;
            const shot = new THREE.Mesh(
              new THREE.SphereGeometry(0.22, 8, 8),
              new THREE.MeshBasicMaterial({ color: 0xef4444 })
            );
            shot.position.set(enemy.group.position.x, 0.85, enemy.group.position.z + 1.2);
            this.scene.add(shot);
            this.enemyBullets.push(shot);
          }
        }
      }

      const hitWidth = enemy.kind === 'boss' ? 3.2 : enemy.kind === 'cruiser' ? 1.85 : 1.35;
      const hitDepth = enemy.kind === 'boss' ? 2.4 : 1.8;

      let destroyed = false;
      for (let j = this.lasers.length - 1; j >= 0; j--) {
        const bolt = this.lasers[j];
        if (
          Math.abs(bolt.mesh.position.x - enemy.group.position.x) < hitWidth &&
          Math.abs(bolt.mesh.position.z - enemy.group.position.z) < hitDepth
        ) {
          this.scene.remove(bolt.mesh);
          disposeObject3D(bolt.mesh);
          this.lasers.splice(j, 1);
          enemy.hp -= 1;
          this.spawnBurst(bolt.mesh.position.x, 0.9, bolt.mesh.position.z, 0xf97316, 8, 5, 2);
          if (enemy.hp <= 0) {
            destroyed = true;
            break;
          } else {
            arcadeAudio.playEnemyHit();
          }
        }
      }

      if (destroyed) {
        const isBoss = enemy.kind === 'boss';
        const isCruiser = enemy.kind === 'cruiser';
        this.runStatValue += 1;
        this.combo = Math.min(12, this.combo + (isBoss ? 3 : 1));
        this.bestCombo = Math.max(this.bestCombo, this.combo);
        const pts = isBoss ? 1500 : isCruiser ? 260 * this.combo : 120 * this.combo;
        this.score += pts;

        if (isBoss) {
          arcadeAudio.playExplosion(true);
          this.addShake(0.85);
          this.spawnBurst(enemy.group.position.x, 1.1, enemy.group.position.z, 0xf97316, 44, 13, 3);
          this.showCallout(`DREADNOUGHT DESTROYED +${pts}`, 'success', 2.0);
        } else {
          arcadeAudio.playCollect(this.combo);
          this.spawnBurst(
            enemy.group.position.x,
            0.9,
            enemy.group.position.z,
            isCruiser ? 0xfacc15 : 0xef4444,
            18,
            8,
            2
          );
        }

        // Chance to drop space power-up (guaranteed on Boss, 28% on Cruiser, 10% on Scout)
        const dropChance = isBoss ? 1.0 : isCruiser ? 0.3 : 0.1;
        if (Math.random() < dropChance) {
          const kinds: Array<'shield' | 'triple' | 'repair'> =
            this.health < this.maxHealth ? ['triple', 'shield', 'repair'] : ['triple', 'shield'];
          const kind = kinds[Math.floor(Math.random() * kinds.length)];
          const orb = createPowerupOrb(kind);
          orb.position.set(enemy.group.position.x, 0.9, enemy.group.position.z);
          this.scene.add(orb);
          this.spacePowerups.push({ mesh: orb, kind });
        }

        this.scene.remove(enemy.group);
        disposeObject3D(enemy.group);
        this.enemies.splice(i, 1);
        this.emitHud(true);
        continue;
      }

      if (this.status === 'playing' && enemy.kind !== 'boss') {
        const hitShip =
          Math.abs(enemy.group.position.x - this.starfighter.group.position.x) < 1.8 &&
          Math.abs(enemy.group.position.z - this.starfighter.group.position.z) < 2.0;

        if (hitShip || enemy.group.position.z > 8.5) {
          this.scene.remove(enemy.group);
          disposeObject3D(enemy.group);
          this.enemies.splice(i, 1);
          this.applyPlayerDamage(
            this.starfighter.group.position.x,
            0.9,
            this.starfighter.group.position.z
          );
          continue;
        }
      }
    }

    // Update space power-ups
    for (let i = this.spacePowerups.length - 1; i >= 0; i--) {
      const p = this.spacePowerups[i];
      p.mesh.position.z += dt * 19;
      p.mesh.rotation.y += dt * 3.5;

      if (this.status === 'playing') {
        const dx = Math.abs(p.mesh.position.x - this.starfighter.group.position.x);
        const dz = Math.abs(p.mesh.position.z - this.starfighter.group.position.z);
        if (dx < 1.8 && dz < 2.0) {
          arcadeAudio.playPowerup();
          if (p.kind === 'triple') {
            this.tripleShotTimer = 8.5;
            this.spawnBurst(p.mesh.position.x, 0.9, p.mesh.position.z, 0xfacc15, 18, 7, 2);
            this.showCallout('TRIPLE PLASMA CANNONS!', 'accent', 1.5);
          } else if (p.kind === 'shield') {
            this.shieldActive = true;
            this.spawnBurst(p.mesh.position.x, 0.9, p.mesh.position.z, 0x38bdf8, 18, 7, 2);
            this.showCallout('DEFLECTOR SHIELD ACTIVE', 'info', 1.5);
          } else {
            this.health = Math.min(this.maxHealth, this.health + 1);
            this.spawnBurst(p.mesh.position.x, 0.9, p.mesh.position.z, 0x22c55e, 18, 7, 2);
            this.showCallout('HULL REPAIRED +1 HP', 'success', 1.5);
          }
          this.scene.remove(p.mesh);
          disposeObject3D(p.mesh);
          this.spacePowerups.splice(i, 1);
          this.emitHud(true);
          continue;
        }
      }

      if (p.mesh.position.z > 12) {
        this.scene.remove(p.mesh);
        disposeObject3D(p.mesh);
        this.spacePowerups.splice(i, 1);
      }
    }
  }

  private updateCyberRunner(dt: number) {
    if (!this.mech) return;
    const laneX = [-3.0, 0, 3.0];

    if (this.status === 'playing') {
      this.laneSwitchCooldown = Math.max(0, this.laneSwitchCooldown - dt);
      if (this.laneSwitchCooldown <= 0) {
        if (this.input.left) {
          this.runnerLane = Math.max(-1, this.runnerLane - 1);
          this.laneSwitchCooldown = 0.17;
        } else if (this.input.right) {
          this.runnerLane = Math.min(1, this.runnerLane + 1);
          this.laneSwitchCooldown = 0.17;
        }
      }

      if (this.input.down && this.slideTimer <= 0.1) {
        this.triggerSlide();
      }
      this.slideTimer = Math.max(0, this.slideTimer - dt);
      this.magnetTimer = Math.max(0, this.magnetTimer - dt);

      this.runnerSpeed = Math.min(39, 21 + this.elapsed * 0.4);
      this.score += dt * this.runnerSpeed * 2.4;

      this.runnerSpawnTimer -= dt;
      if (this.runnerSpawnTimer <= 0) {
        this.runnerSpawnTimer = Math.max(0.56, 1.15 - this.elapsed * 0.01);
        const obsLane = Math.floor(Math.random() * 3) - 1;
        const r = Math.random();
        const kind: 'low' | 'overhead' | 'wall' =
          r < 0.36 ? 'overhead' : r < 0.62 ? 'wall' : 'low';

        const obsGroup = new THREE.Group();
        const postMat = new THREE.MeshStandardMaterial({ color: 0x27272a, metalness: 0.72, roughness: 0.3 });

        if (kind === 'overhead') {
          // Overhead Laser Gate — slide underneath!
          const beamMat = new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            emissive: 0x0ea5e9,
            emissiveIntensity: 2.3,
          });
          for (const px of [-1.15, 1.15]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.1, 8), postMat);
            post.position.set(px, 1.55, 0);
            obsGroup.add(post);
          }
          const topBar = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.15, 0.24), beamMat);
          topBar.position.set(0, 2.28, 0); // leaves 1.7m clearance underneath for sliding!
          obsGroup.add(topBar);
        } else if (kind === 'wall') {
          // Tall Red Laser Wall — switch lanes or jetpack double-jump!
          const beamMat = new THREE.MeshStandardMaterial({
            color: 0xef4444,
            emissive: 0xef4444,
            emissiveIntensity: 2.3,
          });
          for (const px of [-1.12, 1.12]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 2.75, 8), postMat);
            post.position.set(px, 1.38, 0);
            obsGroup.add(post);
          }
          const barrier = new THREE.Mesh(new THREE.BoxGeometry(2.22, 2.15, 0.22), beamMat);
          barrier.position.set(0, 1.38, 0);
          obsGroup.add(barrier);
        } else {
          // Low Orange Jump Hurdle — leap right over!
          const beamMat = new THREE.MeshStandardMaterial({
            color: 0xd65f24,
            emissive: 0xd65f24,
            emissiveIntensity: 2.2,
          });
          for (const px of [-1.1, 1.1]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.1, 8), postMat);
            post.position.set(px, 0.55, 0);
            obsGroup.add(post);
          }
          const beam = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.4, 0.2), beamMat);
          beam.position.set(0, 0.78, 0);
          obsGroup.add(beam);
        }

        obsGroup.position.set(laneX[obsLane + 1], 0, -90);
        this.scene.add(obsGroup);
        this.runnerObstacles.push({ group: obsGroup, lane: obsLane, kind, cleared: false });

        // Spawn collectible energy core or Magnet / Shield power-up
        const coreLane = Math.random() < 0.5 ? obsLane : ((obsLane + 2) % 3) - 1;
        const coreY =
          coreLane === obsLane && kind === 'low'
            ? 2.55
            : coreLane === obsLane && kind === 'overhead'
            ? 0.75
            : 1.15;

        const pRoll = Math.random();
        const itemKind: 'core' | 'magnet' | 'shield' =
          pRoll < 0.1 ? 'magnet' : pRoll < 0.18 && !this.shieldActive ? 'shield' : 'core';

        let coreGroup: THREE.Group;
        if (itemKind === 'magnet' || itemKind === 'shield') {
          coreGroup = createPowerupOrb(itemKind);
        } else {
          coreGroup = new THREE.Group();
          const crystal = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.42, 0),
            new THREE.MeshStandardMaterial({
              color: 0x00b050,
              emissive: 0x00b050,
              emissiveIntensity: 1.9,
              metalness: 0.3,
              roughness: 0.15,
            })
          );
          const halo = new THREE.Mesh(
            new THREE.TorusGeometry(0.58, 0.06, 6, 16),
            new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.85, roughness: 0.2 })
          );
          coreGroup.add(crystal, halo);
        }

        coreGroup.position.set(laneX[coreLane + 1], coreY, -90);
        this.scene.add(coreGroup);
        this.runnerCores.push({ group: coreGroup, lane: coreLane, y: coreY, kind: itemKind });
      }
    } else if (this.status === 'ready') {
      this.runnerSpeed = 14;
      this.runnerLane = 0;
    }

    // Jump & double-jump physics
    this.runnerVy -= 31 * dt;
    this.runnerY = Math.max(0, this.runnerY + this.runnerVy * dt);
    if (this.runnerY <= 0) {
      this.runnerY = 0;
      this.runnerVy = 0;
      this.jumpCount = 0;
    }

    this.mech.group.position.x = THREE.MathUtils.damp(
      this.mech.group.position.x,
      laneX[this.runnerLane + 1],
      13,
      dt
    );

    const isSliding = this.slideTimer > 0 && this.runnerY < 0.25;
    const targetScaleY = isSliding ? 0.56 : 1.0;
    const targetTiltX = isSliding ? -0.58 : 0;
    this.mech.bodyRoot.scale.y = THREE.MathUtils.damp(this.mech.bodyRoot.scale.y, targetScaleY, 16, dt);
    this.mech.bodyRoot.rotation.x = THREE.MathUtils.damp(this.mech.bodyRoot.rotation.x, targetTiltX, 16, dt);
    this.mech.bodyRoot.position.y = this.runnerY;

    const shadowScale = Math.max(0.42, 1 - this.runnerY * 0.16);
    this.mech.shadow.scale.set(shadowScale, shadowScale, 1);

    // Jetpack flames when airborne (especially double-jump!)
    for (const jf of this.mech.jetFlames) {
      jf.visible = this.runnerY > 0.12 && this.status === 'playing';
      if (jf.visible) {
        jf.scale.set(1, this.jumpCount >= 2 ? 1.45 : 0.85, 1);
      }
    }
    this.mech.shieldMesh.visible = this.shieldActive;
    this.mech.shieldMesh.rotation.y += dt * 1.5;
    this.mech.group.visible =
      this.invulnTimer <= 0 || Math.floor(this.invulnTimer * 16) % 2 === 0;

    // Articulated running / sliding / jumping pose
    const stride = this.elapsed * (this.runnerSpeed * 0.55);
    if (isSliding) {
      this.mech.leftLeg.rotation.x = -0.85;
      this.mech.rightLeg.rotation.x = 0.65;
      this.mech.leftArm.rotation.x = 0.7;
      this.mech.rightArm.rotation.x = 0.7;
    } else if (this.runnerY > 0.08) {
      this.mech.leftLeg.rotation.x = 0.55;
      this.mech.rightLeg.rotation.x = -0.35;
      this.mech.leftArm.rotation.x = -0.65;
      this.mech.rightArm.rotation.x = -0.65;
    } else {
      this.mech.leftLeg.rotation.x = Math.sin(stride) * 0.72;
      this.mech.rightLeg.rotation.x = -Math.sin(stride) * 0.72;
      this.mech.leftArm.rotation.x = -Math.sin(stride) * 0.6;
      this.mech.rightArm.rotation.x = Math.sin(stride) * 0.6;
    }

    // Smooth Chase vs Action/First-Person cam
    const desiredCamX =
      this.cameraMode === 'cockpit'
        ? this.mech.group.position.x
        : this.mech.group.position.x * 0.42;
    const desiredCamY =
      this.cameraMode === 'cockpit' ? (isSliding ? 1.35 : 2.35 + this.runnerY * 0.6) : 5.4;
    const desiredCamZ = this.cameraMode === 'cockpit' ? 1.85 : 10.6;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, desiredCamX, 8, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, desiredCamY, 8, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, desiredCamZ, 7, dt);
    this.camera.lookAt(
      this.cameraMode === 'cockpit' ? this.mech.group.position.x : 0,
      this.cameraMode === 'cockpit' ? 1.5 : 1.5,
      -12
    );

    if (this.activeRoadTex) {
      this.activeRoadTex.offset.y += dt * this.runnerSpeed * 0.095;
    }

    if (this.sidePylons) {
      for (let i = 0; i < this.pylonOffsets.length; i++) {
        let z = this.pylonOffsets[i] + dt * this.runnerSpeed;
        if (z > 14) z -= 200;
        this.pylonOffsets[i] = z;
        const side = i % 2 === 0 ? -6.2 : 6.2;
        _pos.set(side, 2.7, z);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat.identity(), _scale);
        this.sidePylons.setMatrixAt(i, _mat4);
      }
      this.sidePylons.instanceMatrix.needsUpdate = true;
    }
    this.updateSkyline(dt, this.runnerSpeed);

    // Obstacles
    for (let i = this.runnerObstacles.length - 1; i >= 0; i--) {
      const obs = this.runnerObstacles[i];
      obs.group.position.z += dt * this.runnerSpeed;

      if (this.status === 'playing' && !obs.cleared) {
        const dx = Math.abs(obs.group.position.x - this.mech.group.position.x);
        const dz = Math.abs(obs.group.position.z - this.mech.group.position.z);
        if (dx < 1.22 && dz < 0.95) {
          const clearedByJump = obs.kind === 'low' && this.runnerY > 0.92;
          const clearedByDoubleJump = obs.kind === 'wall' && this.runnerY > 2.25;
          const clearedBySlide = obs.kind === 'overhead' && isSliding;
          if (clearedByJump || clearedByDoubleJump || clearedBySlide) {
            obs.cleared = true;
            if (clearedBySlide) {
              this.score += 120;
              this.showCallout('CLEAN SLIDE +120', 'info', 0.85);
            }
          } else {
            obs.cleared = true;
            this.scene.remove(obs.group);
            disposeObject3D(obs.group);
            this.runnerObstacles.splice(i, 1);
            this.applyPlayerDamage(
              this.mech.group.position.x,
              1.3 + this.runnerY,
              this.mech.group.position.z
            );
            continue;
          }
        }
      }

      if (obs.group.position.z > 14) {
        this.scene.remove(obs.group);
        disposeObject3D(obs.group);
        this.runnerObstacles.splice(i, 1);
      }
    }

    // Collectible energy cores & Magnet pull
    for (let i = this.runnerCores.length - 1; i >= 0; i--) {
      const core = this.runnerCores[i];
      core.group.position.z += dt * this.runnerSpeed;
      core.group.rotation.y += dt * 3.2;

      // Magnet pulls nearby cores smoothly toward the runner!
      if (this.status === 'playing' && this.magnetTimer > 0 && core.kind === 'core') {
        const dz = Math.abs(core.group.position.z - this.mech.group.position.z);
        if (dz < 14) {
          core.group.position.x = THREE.MathUtils.damp(
            core.group.position.x,
            this.mech.group.position.x,
            10,
            dt
          );
          core.group.position.y = THREE.MathUtils.damp(
            core.group.position.y,
            this.runnerY + 1.2,
            10,
            dt
          );
          core.y = core.group.position.y;
        }
      }

      if (this.status === 'playing') {
        const dx = Math.abs(core.group.position.x - this.mech.group.position.x);
        const dz = Math.abs(core.group.position.z - this.mech.group.position.z);
        const dy = Math.abs(core.y - (this.runnerY + 1.2));
        if (dx < 1.4 && dz < 1.5 && dy < 1.65) {
          if (core.kind === 'magnet') {
            this.magnetTimer = 8.5;
            arcadeAudio.playPowerup();
            this.spawnBurst(core.group.position.x, core.y, core.group.position.z, 0xa855f7, 18, 7);
            this.showCallout('CORE MAGNET ACTIVE!', 'accent', 1.4);
          } else if (core.kind === 'shield') {
            this.shieldActive = true;
            arcadeAudio.playPowerup();
            this.spawnBurst(core.group.position.x, core.y, core.group.position.z, 0x38bdf8, 18, 7);
            this.showCallout('HOVER SHIELD ACTIVE', 'info', 1.4);
          } else {
            this.runStatValue += 1;
            this.combo = Math.min(10, this.combo + 1);
            this.bestCombo = Math.max(this.bestCombo, this.combo);
            this.score += 140 * this.combo;
            arcadeAudio.playCollect(this.combo);
            this.spawnBurst(core.group.position.x, core.y, core.group.position.z, 0x00b050, 12, 5.5);
          }
          this.scene.remove(core.group);
          disposeObject3D(core.group);
          this.runnerCores.splice(i, 1);
          this.emitHud(true);
          continue;
        }
      }

      if (core.group.position.z > 14) {
        this.scene.remove(core.group);
        disposeObject3D(core.group);
        this.runnerCores.splice(i, 1);
      }
    }
  }

  private emitHud(force = false) {
    const now = performance.now();
    if (!force && now - this.lastHudEmit < 85) return;
    this.lastHudEmit = now;

    let speedOrWave = '';
    let nitroPercent = 0;
    let meterLabel = 'NITRO';
    let activeBuff: string | null = null;
    let runStatLabel = 'Near Misses';

    const activeBoss = this.enemies.find((e) => e.kind === 'boss') || null;

    if (this.gameId === 'velocity-drift') {
      speedOrWave = `${Math.round(this.carSpeed * 4.8)} KM/H`;
      nitroPercent = Math.round(this.nitro);
      meterLabel = 'NITRO';
      if (this.nitroActive) activeBuff = 'OVERDRIVE 2x';
      runStatLabel = 'Near Misses';
    } else if (this.gameId === 'starforge-interceptor') {
      speedOrWave = `WAVE ${this.waveNumber}`;
      nitroPercent = Math.round(Math.min(100, (this.tripleShotTimer / 8.5) * 100));
      meterLabel = 'TRIPLE SHOT';
      if (this.tripleShotTimer > 0) activeBuff = `TRIPLE LASER ${Math.ceil(this.tripleShotTimer)}s`;
      runStatLabel = 'Hostiles Down';
    } else {
      speedOrWave = `${Math.round(this.runnerSpeed * 2.1)} M/S`;
      nitroPercent = Math.round(Math.min(100, (this.magnetTimer / 8.5) * 100));
      meterLabel = 'MAGNET';
      if (this.magnetTimer > 0) activeBuff = `MAGNET ${Math.ceil(this.magnetTimer)}s`;
      runStatLabel = 'Cores Banked';
    }

    this.onHud({
      status: this.status,
      score: Math.round(this.score),
      speedOrWave,
      health: this.health,
      maxHealth: this.maxHealth,
      combo: this.combo,
      bestCombo: this.bestCombo,
      nitroPercent,
      meterLabel,
      shieldActive: this.shieldActive,
      activeBuff,
      bossHp: activeBoss ? activeBoss.hp : 0,
      bossMaxHp: activeBoss ? activeBoss.maxHp : 0,
      callout: this.calloutTimer > 0 ? this.calloutText : null,
      calloutTone: this.calloutTone,
      cameraMode: this.cameraMode,
      runStatLabel,
      runStatValue: this.runStatValue,
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const rawDt = Math.min(this.clock.getDelta(), 0.06);

    if (this.status !== 'paused') {
      const dt = rawDt;
      this.elapsed += dt;
      if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      if (this.calloutTimer > 0) this.calloutTimer = Math.max(0, this.calloutTimer - dt);

      if (this.gameId === 'velocity-drift') {
        this.updateVelocityDrift(dt);
      } else if (this.gameId === 'starforge-interceptor') {
        this.updateStarforge(dt);
      } else {
        this.updateCyberRunner(dt);
      }

      this.updateParticles(dt);

      // Apply decaying trauma camera shake
      if (this.shakeTrauma > 0.005) {
        const shake = this.shakeTrauma * this.shakeTrauma * 0.42;
        this.camera.position.x += (Math.random() - 0.5) * shake;
        this.camera.position.y += (Math.random() - 0.5) * shake;
        this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.1);
      }
    }

    this.renderer.render(this.scene, this.camera);
    if (this.status === 'playing') {
      this.emitHud(false);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.clearSceneObjects();
    this.envTex.dispose();
    this.shadowTex.dispose();
    this.renderer.dispose();
  }
}
