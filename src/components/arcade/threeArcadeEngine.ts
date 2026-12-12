import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GameId } from '../../lib/firebase';
import { arcadeAudio } from './soundEffects';

export interface ArcadeHudSnapshot {
  status: 'ready' | 'playing' | 'gameover';
  score: number;
  speedOrWave: string;
  health: number;
  combo: number;
}

export interface ArcadeInputState {
  left: boolean;
  right: boolean;
  up: boolean;
  action: boolean;
}

// Pre-allocated scratch helpers (zero GC inside animation loop)
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3(1, 1, 1);
const _color = new THREE.Color();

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
  grad.addColorStop(0, 'rgba(0,0,0,0.68)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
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
    ctx.fillStyle = '#1b1d22';
    ctx.fillRect(0, 0, 512, 512);
    // Subtle asphalt grain
    for (let i = 0; i < 1600; i++) {
      const x = (i * 73) % 512;
      const y = (i * 137) % 512;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, y, 2, 2);
    }
    // Outer solid orange edge lines
    ctx.fillStyle = '#D65F24';
    ctx.fillRect(22, 0, 8, 512);
    ctx.fillRect(482, 0, 8, 512);
    // Dashed lane dividers (3 lanes -> 2 dividers)
    ctx.fillStyle = '#e5e7eb';
    for (let y = 16; y < 512; y += 64) {
      ctx.fillRect(172, y, 6, 32);
      ctx.fillRect(334, y, 6, 32);
    }
  } else {
    ctx.fillStyle = '#181a1f';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 2;
    for (let y = 0; y < 512; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }
    ctx.fillStyle = '#00B050';
    ctx.fillRect(18, 0, 6, 512);
    ctx.fillRect(488, 0, 6, 512);
    ctx.fillStyle = 'rgba(214,95,36,0.65)';
    for (let y = 0; y < 512; y += 128) {
      ctx.fillRect(174, y, 4, 48);
      ctx.fillRect(334, y, 4, 48);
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

// --- Composite 3–12 Part Procedural Models ---

function createSportsCar(
  primaryColor: number,
  accentColor: number,
  shadowTex: THREE.Texture
): { group: THREE.Group; wheels: THREE.Mesh[] } {
  const group = new THREE.Group();
  const wheels: THREE.Mesh[] = [];

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: primaryColor,
    metalness: 0.72,
    roughness: 0.2,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x15171c,
    metalness: 0.2,
    roughness: 0.72,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.15,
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
    metalness: 0.9,
    roughness: 0.18,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff7ed,
    emissive: 0xffedd5,
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 2.6,
    roughness: 0.15,
  });

  // 1. Contact shadow plane grounded slightly above asphalt
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.3, 4.3),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.65 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  // 2. Beveled main chassis silhouette (ExtrudeGeometry)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-0.82, -1.75);
  hullShape.lineTo(0.82, -1.75);
  hullShape.lineTo(0.92, -0.9);
  hullShape.lineTo(0.92, 1.35);
  hullShape.lineTo(0.66, 1.82);
  hullShape.lineTo(-0.66, 1.82);
  hullShape.lineTo(-0.92, 1.35);
  hullShape.lineTo(-0.92, -0.9);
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

  // 3. Lower front splitter & diffuser skirt
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.12, 3.65), trimMat);
  splitter.position.set(0, 0.24, 0.02);
  group.add(splitter);

  // 4. Sculpted cabin greenhouse
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.46, 1.65), glassMat);
  cabin.position.set(0, 0.96, 0.12);
  cabin.castShadow = true;
  group.add(cabin);

  // 5. Roof cap panel
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.08, 1.15), bodyMat);
  roof.position.set(0, 1.2, 0.16);
  group.add(roof);

  // 6. Rear GT spoiler wing + dual struts
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.07, 0.34), trimMat);
  wing.position.set(0, 1.06, 1.62);
  wing.castShadow = true;
  group.add(wing);

  for (const sx of [-0.56, 0.56]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.18), trimMat);
    strut.position.set(sx, 0.88, 1.6);
    group.add(strut);
  }

  // 7. Twin headlights (facing -Z)
  for (const hx of [-0.58, 0.58]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.12), headlightMat);
    lamp.position.set(hx, 0.56, -1.8);
    group.add(lamp);
  }

  // 8. Full-width rear LED taillight bar (facing +Z)
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.1, 0.08), taillightMat);
  tailBar.position.set(0, 0.62, 1.82);
  group.add(tailBar);

  // 9. Four composite wheels (tire + alloy hub)
  const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.28, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 12);
  rimGeo.rotateZ(Math.PI / 2);

  const wheelOffsets: [number, number][] = [
    [-0.94, -1.1],
    [0.94, -1.1],
    [-0.94, 1.12],
    [0.94, 1.12],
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

  return { group, wheels };
}

function createStarfighter(): THREE.Group {
  const group = new THREE.Group();

  const hullMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    metalness: 0.78,
    roughness: 0.22,
    clearcoat: 0.6,
  });
  const darkAlloyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.65,
    roughness: 0.48,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xd65f24,
    metalness: 0.45,
    roughness: 0.3,
  });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x0284c7,
    metalness: 0.15,
    roughness: 0.08,
    clearcoat: 1.0,
  });
  const thrusterMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xff6b00,
    emissiveIntensity: 3.0,
    roughness: 0.1,
  });

  // 1. Tapered fuselage nose (LatheGeometry)
  const nosePts = [
    new THREE.Vector2(0.02, 1.9),
    new THREE.Vector2(0.24, 1.1),
    new THREE.Vector2(0.46, 0.0),
    new THREE.Vector2(0.42, -1.2),
    new THREE.Vector2(0.28, -1.45),
  ];
  const noseGeo = new THREE.LatheGeometry(nosePts, 10);
  noseGeo.rotateX(-Math.PI / 2);
  const fuselage = new THREE.Mesh(noseGeo, hullMat);
  fuselage.castShadow = true;
  group.add(fuselage);

  // 2. Swept delta main wings (ExtrudeGeometry)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0.55);
  wingShape.lineTo(2.15, -0.95);
  wingShape.lineTo(2.05, -1.35);
  wingShape.lineTo(0.35, -0.95);
  wingShape.lineTo(-0.35, -0.95);
  wingShape.lineTo(-2.05, -1.35);
  wingShape.lineTo(-2.15, -0.95);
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
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 0.95), accentMat);
  fin.position.set(0, 0.42, 0.92);
  fin.rotation.x = -0.35;
  group.add(fin);

  // 6. Twin engine nacelles + glowing afterburners
  for (const nx of [-0.62, 0.62]) {
    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 1.4, 12), darkAlloyMat);
    nacelle.rotation.x = Math.PI / 2;
    nacelle.position.set(nx, -0.05, 0.85);
    group.add(nacelle);

    const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.12, 0.24, 12), thrusterMat);
    glow.rotation.x = Math.PI / 2;
    glow.position.set(nx, -0.05, 1.62);
    group.add(glow);
  }

  // 7. Dual plasma wing cannons
  for (const cx of [-1.85, 1.85]) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.1, 8), hullMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(cx, -0.04, 0.55);
    group.add(barrel);
  }

  return group;
}

function createEnemyDrone(): THREE.Group {
  const group = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({
    color: 0x27272a,
    metalness: 0.78,
    roughness: 0.26,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 1.9,
    roughness: 0.2,
  });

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

function createMechRunner(shadowTex: THREE.Texture): {
  group: THREE.Group;
  bodyRoot: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  shadow: THREE.Mesh;
} {
  const group = new THREE.Group();
  const bodyRoot = new THREE.Group();
  group.add(bodyRoot);

  const armorMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    metalness: 0.45,
    roughness: 0.24,
    clearcoat: 0.7,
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
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });

  // Ground contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.8, 1.8),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.6 })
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

  // Jetpack
  const jetpack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.64, 0.28), jointMat);
  jetpack.position.set(0, 1.56, 0.36);
  bodyRoot.add(jetpack);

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

  return { group, bodyRoot, leftLeg, rightLeg, leftArm, rightArm, shadow };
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
  private input: ArcadeInputState = { left: false, right: false, up: false, action: false };

  private frameId = 0;
  private disposed = false;
  private clock = new THREE.Clock();
  private lastHudEmit = 0;

  // Shared game state
  private status: 'ready' | 'playing' | 'gameover' = 'ready';
  private score = 0;
  private health = 3;
  private combo = 1;
  private elapsed = 0;
  private activeRoadTex: THREE.CanvasTexture | null = null;

  // Game 1: Velocity Drift
  private playerCar: { group: THREE.Group; wheels: THREE.Mesh[] } | null = null;
  private carLane = 0; // -1, 0, 1
  private carSpeed = 28;
  private laneSwitchCooldown = 0;
  private trafficCars: { group: THREE.Group; wheels: THREE.Mesh[]; lane: number; speed: number }[] = [];
  private boostCells: { mesh: THREE.Group; lane: number }[] = [];
  private driftSpawnTimer = 0;

  // Game 2: Starforge Interceptor
  private starfighter: THREE.Group | null = null;
  private shipX = 0;
  private fireCooldown = 0;
  private lasers: THREE.Mesh[] = [];
  private enemies: { group: THREE.Group; hp: number; vx: number; vz: number }[] = [];
  private starfield: THREE.InstancedMesh | null = null;
  private waveTimer = 0;
  private waveNumber = 1;

  // Game 3: Cyber Runner
  private mech: ReturnType<typeof createMechRunner> | null = null;
  private runnerLane = 0;
  private runnerY = 0;
  private runnerVy = 0;
  private runnerSpeed = 20;
  private runnerObstacles: { group: THREE.Group; lane: number; high: boolean; cleared: boolean }[] = [];
  private runnerCores: { group: THREE.Group; lane: number; y: number }[] = [];
  private runnerSpawnTimer = 0;

  // Instanced roadside props
  private sidePylons: THREE.InstancedMesh | null = null;
  private pylonOffsets: number[] = [];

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
    this.renderer.toneMappingExposure = 1.12;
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
    this.camera = new THREE.PerspectiveCamera(56, width / height, 0.1, 220);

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
    if (this.gameId === 'cyber-runner' && this.runnerY <= 0.05) {
      this.runnerVy = 12.2;
      arcadeAudio.playJump();
    } else if (this.gameId === 'starforge-interceptor') {
      this.firePlayerLaser();
    }
  }

  public startGame() {
    this.resetGameEntities();
    this.status = 'playing';
    this.emitHud(true);
  }

  public switchGame(nextId: GameId) {
    if (this.gameId === nextId) return;
    this.gameId = nextId;
    this.buildGameScene(nextId);
    this.emitHud(true);
  }

  private clearSceneObjects() {
    while (this.scene.children.length > 0) {
      const child = this.scene.children[0];
      this.scene.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else if (m.material) {
            m.material.dispose();
          }
        }
      });
    }
    this.activeRoadTex?.dispose();
    this.activeRoadTex = null;
    this.playerCar = null;
    this.trafficCars = [];
    this.boostCells = [];
    this.starfighter = null;
    this.lasers = [];
    this.enemies = [];
    this.starfield = null;
    this.mech = null;
    this.runnerObstacles = [];
    this.runnerCores = [];
    this.sidePylons = null;
    this.pylonOffsets = [];
  }

  private addStudioLighting(skyHex: number, groundHex: number, fogDensity: number) {
    this.scene.background = new THREE.Color(skyHex);
    this.scene.fog = new THREE.FogExp2(skyHex, fogDensity);

    const hemi = new THREE.HemisphereLight(0xcbe4ff, groundHex, 0.72);
    hemi.position.set(0, 30, 0);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1dc, 1.9);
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

    const rim = new THREE.DirectionalLight(0xd65f24, 0.85);
    rim.position.set(-10, 8, -16);
    this.scene.add(rim);
  }

  private buildGameScene(gameId: GameId) {
    this.clearSceneObjects();
    this.status = 'ready';
    this.score = 0;
    this.health = 3;
    this.combo = 1;
    this.elapsed = 0;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    if (gameId === 'velocity-drift') {
      this.addStudioLighting(0x0b101b, 0x151822, 0.015);
      this.camera.fov = 58;
      this.camera.position.set(0, 5.2, 10.2);
      this.camera.lookAt(0, 1.0, -10);
      this.camera.updateProjectionMatrix();

      // Extended outdoor nocturnal horizon ground
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(240, 260),
        new THREE.MeshStandardMaterial({ color: 0x0f1420, roughness: 0.92, metalness: 0.05 })
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(0, -0.05, -60);
      this.scene.add(ground);

      // Procedural 3-lane highway
      this.activeRoadTex = createRoadTexture(maxAniso, 'highway');
      const road = new THREE.Mesh(
        new THREE.PlaneGeometry(11.4, 220),
        new THREE.MeshStandardMaterial({
          map: this.activeRoadTex,
          roughness: 0.72,
          metalness: 0.1,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      road.rotation.x = -Math.PI / 2;
      road.position.set(0, 0.0, -70);
      road.receiveShadow = true;
      this.scene.add(road);

      // Instanced roadside light pylons (44 instances)
      const pylonGeo = new THREE.BoxGeometry(0.28, 4.8, 0.28);
      const pylonMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        metalness: 0.75,
        roughness: 0.3,
        emissive: 0xd65f24,
        emissiveIntensity: 0.22,
      });
      this.sidePylons = new THREE.InstancedMesh(pylonGeo, pylonMat, 44);
      this.sidePylons.frustumCulled = false;
      this.pylonOffsets = [];
      for (let i = 0; i < 44; i++) {
        const z = 14 - Math.floor(i / 2) * 9;
        this.pylonOffsets.push(z);
        const side = i % 2 === 0 ? -6.6 : 6.6;
        _pos.set(side, 2.4, z);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat.identity(), _scale);
        this.sidePylons.setMatrixAt(i, _mat4);
      }
      this.sidePylons.instanceMatrix.needsUpdate = true;
      this.scene.add(this.sidePylons);

      this.playerCar = createSportsCar(0xd65f24, 0xff3b30, this.shadowTex);
      this.playerCar.group.position.set(0, 0, 2.4);
      this.scene.add(this.playerCar.group);
      this.carLane = 0;
      this.carSpeed = 28;
    } else if (gameId === 'starforge-interceptor') {
      this.addStudioLighting(0x060a14, 0x0b1222, 0.0085);
      this.camera.fov = 56;
      this.camera.position.set(0, 6.2, 11.4);
      this.camera.lookAt(0, 0.4, -14);
      this.camera.updateProjectionMatrix();

      // Instanced starfield (200 stars with subtle color/scale tint)
      const starGeo = new THREE.OctahedronGeometry(0.16, 0);
      const starMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      this.starfield = new THREE.InstancedMesh(starGeo, starMat, 200);
      this.starfield.frustumCulled = false;
      this.pylonOffsets = [];
      for (let i = 0; i < 200; i++) {
        const x = (Math.random() - 0.5) * 95;
        const y = (Math.random() - 0.5) * 45 + 6;
        const z = -Math.random() * 140 + 10;
        this.pylonOffsets.push(x, y, z);
        const s = 0.5 + Math.random() * 1.1;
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

      // Subtle horizon planetary arc below
      const planet = new THREE.Mesh(
        new THREE.SphereGeometry(42, 32, 24),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85, metalness: 0.15 })
      );
      planet.position.set(0, -47, -55);
      this.scene.add(planet);

      this.starfighter = createStarfighter();
      this.starfighter.position.set(0, 0.8, 3.2);
      this.scene.add(this.starfighter);
      this.shipX = 0;
      this.waveNumber = 1;
    } else {
      // Cyber Runner 3D
      this.addStudioLighting(0x101319, 0x161a22, 0.016);
      this.camera.fov = 56;
      this.camera.position.set(0, 5.4, 10.6);
      this.camera.lookAt(0, 1.5, -10);
      this.camera.updateProjectionMatrix();

      const outerFloor = new THREE.Mesh(
        new THREE.PlaneGeometry(220, 240),
        new THREE.MeshStandardMaterial({ color: 0x12161e, roughness: 0.9, metalness: 0.08 })
      );
      outerFloor.rotation.x = -Math.PI / 2;
      outerFloor.position.set(0, -0.06, -55);
      this.scene.add(outerFloor);

      this.activeRoadTex = createRoadTexture(maxAniso, 'runner');
      const track = new THREE.Mesh(
        new THREE.PlaneGeometry(10.8, 210),
        new THREE.MeshStandardMaterial({
          map: this.activeRoadTex,
          roughness: 0.65,
          metalness: 0.18,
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
      const postGeo = new THREE.BoxGeometry(0.32, 5.2, 0.42);
      const postMat = new THREE.MeshStandardMaterial({
        color: 0x27272a,
        metalness: 0.72,
        roughness: 0.34,
        emissive: 0x00b050,
        emissiveIntensity: 0.18,
      });
      this.sidePylons = new THREE.InstancedMesh(postGeo, postMat, 40);
      this.sidePylons.frustumCulled = false;
      this.pylonOffsets = [];
      for (let i = 0; i < 40; i++) {
        const z = 12 - Math.floor(i / 2) * 10;
        this.pylonOffsets.push(z);
        const side = i % 2 === 0 ? -6.2 : 6.2;
        _pos.set(side, 2.6, z);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat.identity(), _scale);
        this.sidePylons.setMatrixAt(i, _mat4);
      }
      this.sidePylons.instanceMatrix.needsUpdate = true;
      this.scene.add(this.sidePylons);

      this.mech = createMechRunner(this.shadowTex);
      this.mech.group.position.set(0, 0, 2.5);
      this.scene.add(this.mech.group);
      this.runnerLane = 0;
      this.runnerY = 0;
      this.runnerVy = 0;
      this.runnerSpeed = 21;
    }
  }

  private resetGameEntities() {
    this.score = 0;
    this.health = 3;
    this.combo = 1;
    this.elapsed = 0;

    for (const c of this.trafficCars) this.scene.remove(c.group);
    this.trafficCars = [];
    for (const b of this.boostCells) this.scene.remove(b.mesh);
    this.boostCells = [];
    for (const l of this.lasers) this.scene.remove(l);
    this.lasers = [];
    for (const e of this.enemies) this.scene.remove(e.group);
    this.enemies = [];
    for (const o of this.runnerObstacles) this.scene.remove(o.group);
    this.runnerObstacles = [];
    for (const c of this.runnerCores) this.scene.remove(c.group);
    this.runnerCores = [];

    this.carLane = 0;
    this.carSpeed = 28;
    this.driftSpawnTimer = 0.6;
    if (this.playerCar) {
      this.playerCar.group.position.set(0, 0, 2.4);
      this.playerCar.group.rotation.set(0, 0, 0);
    }

    this.shipX = 0;
    this.waveNumber = 1;
    this.waveTimer = 0.5;
    if (this.starfighter) {
      this.starfighter.position.set(0, 0.8, 3.2);
      this.starfighter.rotation.set(0, 0, 0);
    }

    this.runnerLane = 0;
    this.runnerY = 0;
    this.runnerVy = 0;
    this.runnerSpeed = 21;
    this.runnerSpawnTimer = 0.6;
    if (this.mech) {
      this.mech.group.position.set(0, 0, 2.5);
      this.mech.bodyRoot.position.y = 0;
    }
  }

  private firePlayerLaser() {
    if (!this.starfighter || this.fireCooldown > 0) return;
    this.fireCooldown = 0.18;
    arcadeAudio.playLaser();
    const boltMat = new THREE.MeshBasicMaterial({ color: 0xff7a2f });
    const boltGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.3, 6);
    boltGeo.rotateX(Math.PI / 2);

    for (const side of [-1.2, 1.2]) {
      const bolt = new THREE.Mesh(boltGeo, boltMat);
      bolt.position.set(
        this.starfighter.position.x + side,
        this.starfighter.position.y,
        this.starfighter.position.z - 1.2
      );
      this.scene.add(bolt);
      this.lasers.push(bolt);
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
          this.laneSwitchCooldown = 0.18;
        } else if (this.input.right) {
          this.carLane = Math.min(1, this.carLane + 1);
          this.laneSwitchCooldown = 0.18;
        }
      }

      const targetSpeed = this.input.up ? 46 : Math.min(44, 28 + this.elapsed * 0.45);
      this.carSpeed = THREE.MathUtils.damp(this.carSpeed, targetSpeed, 5, dt);
      this.score += dt * this.carSpeed * 2.1;

      const targetFov = this.input.up ? 65 : 58 + (this.carSpeed - 28) * 0.25;
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();

      // Spawn oncoming traffic & turbo cells
      this.driftSpawnTimer -= dt;
      if (this.driftSpawnTimer <= 0) {
        this.driftSpawnTimer = Math.max(0.58, 1.15 - this.elapsed * 0.012);
        const occupiedLane = Math.floor(Math.random() * 3) - 1;
        const colors = [0x334155, 0x1d4ed8, 0x475569, 0xe2e8f0];
        const carColor = colors[Math.floor(Math.random() * colors.length)];
        const npc = createSportsCar(carColor, 0xef4444, this.shadowTex);
        npc.group.position.set(laneX[occupiedLane + 1], 0, -95);
        this.scene.add(npc.group);
        this.trafficCars.push({
          group: npc.group,
          wheels: npc.wheels,
          lane: occupiedLane,
          speed: 12 + Math.random() * 8,
        });

        // 45% chance to spawn a collectible orange turbo cell in a free lane
        if (Math.random() < 0.45) {
          const freeLanes = [-1, 0, 1].filter((l) => l !== occupiedLane);
          const pickLane = freeLanes[Math.floor(Math.random() * freeLanes.length)];
          const cellGroup = new THREE.Group();
          const outer = new THREE.Mesh(
            new THREE.TorusGeometry(0.55, 0.1, 8, 18),
            new THREE.MeshStandardMaterial({
              color: 0xd65f24,
              emissive: 0xd65f24,
              emissiveIntensity: 1.5,
              metalness: 0.6,
              roughness: 0.2,
            })
          );
          const core = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.28, 0),
            new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 2 })
          );
          cellGroup.add(outer, core);
          cellGroup.position.set(laneX[pickLane + 1], 0.9, -95);
          this.scene.add(cellGroup);
          this.boostCells.push({ mesh: cellGroup, lane: pickLane });
        }
      }
    } else {
      // Smooth idle cruise demo before starting
      this.carSpeed = 16;
      this.carLane = Math.round(Math.sin(this.elapsed * 0.7) * 0.8);
    }

    const targetX = laneX[this.carLane + 1];
    const prevX = this.playerCar.group.position.x;
    this.playerCar.group.position.x = THREE.MathUtils.damp(prevX, targetX, 11, dt);
    const vx = (this.playerCar.group.position.x - prevX) / Math.max(dt, 0.001);
    this.playerCar.group.rotation.z = THREE.MathUtils.damp(
      this.playerCar.group.rotation.z,
      THREE.MathUtils.clamp(-vx * 0.025, -0.18, 0.18),
      10,
      dt
    );
    this.playerCar.group.rotation.y = THREE.MathUtils.damp(
      this.playerCar.group.rotation.y,
      THREE.MathUtils.clamp(-vx * 0.02, -0.15, 0.15),
      10,
      dt
    );
    for (const w of this.playerCar.wheels) {
      w.rotation.x -= dt * this.carSpeed * 0.5;
    }

    this.camera.position.x = THREE.MathUtils.damp(
      this.camera.position.x,
      this.playerCar.group.position.x * 0.48,
      6,
      dt
    );

    if (this.activeRoadTex) {
      this.activeRoadTex.offset.y += dt * this.carSpeed * 0.095;
    }

    // Move instanced streetlights
    if (this.sidePylons) {
      for (let i = 0; i < this.pylonOffsets.length; i++) {
        let z = this.pylonOffsets[i] + dt * this.carSpeed;
        if (z > 16) z -= 198;
        this.pylonOffsets[i] = z;
        const side = i % 2 === 0 ? -6.6 : 6.6;
        _pos.set(side, 2.4, z);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat.identity(), _scale);
        this.sidePylons.setMatrixAt(i, _mat4);
      }
      this.sidePylons.instanceMatrix.needsUpdate = true;
    }

    // Update traffic & collisions
    for (let i = this.trafficCars.length - 1; i >= 0; i--) {
      const npc = this.trafficCars[i];
      npc.group.position.z += dt * (this.carSpeed - npc.speed * 0.35);
      for (const w of npc.wheels) w.rotation.x -= dt * 10;

      if (this.status === 'playing') {
        const dx = Math.abs(npc.group.position.x - this.playerCar.group.position.x);
        const dz = Math.abs(npc.group.position.z - this.playerCar.group.position.z);
        if (dx < 1.55 && dz < 3.2) {
          arcadeAudio.playExplosion();
          this.scene.remove(npc.group);
          this.trafficCars.splice(i, 1);
          this.health -= 1;
          this.combo = 1;
          if (this.health <= 0) {
            this.status = 'gameover';
            this.emitHud(true);
          }
          continue;
        }
      }

      if (npc.group.position.z > 16) {
        this.scene.remove(npc.group);
        this.trafficCars.splice(i, 1);
      }
    }

    // Update boost cells
    for (let i = this.boostCells.length - 1; i >= 0; i--) {
      const cell = this.boostCells[i];
      cell.mesh.position.z += dt * this.carSpeed;
      cell.mesh.rotation.y += dt * 3.2;

      if (this.status === 'playing') {
        const dx = Math.abs(cell.mesh.position.x - this.playerCar.group.position.x);
        const dz = Math.abs(cell.mesh.position.z - this.playerCar.group.position.z);
        if (dx < 1.5 && dz < 2.2) {
          arcadeAudio.playCollect();
          this.combo = Math.min(8, this.combo + 1);
          this.score += 150 * this.combo;
          this.scene.remove(cell.mesh);
          this.boostCells.splice(i, 1);
          continue;
        }
      }

      if (cell.mesh.position.z > 14) {
        this.scene.remove(cell.mesh);
        this.boostCells.splice(i, 1);
      }
    }
  }

  private updateStarforge(dt: number) {
    if (!this.starfighter) return;

    // Move starfield
    if (this.starfield) {
      for (let i = 0; i < 200; i++) {
        const idx = i * 3;
        let z = this.pylonOffsets[idx + 2] + dt * 32;
        if (z > 14) z -= 145;
        this.pylonOffsets[idx + 2] = z;
        _pos.set(this.pylonOffsets[idx], this.pylonOffsets[idx + 1], z);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat.identity(), _scale);
        this.starfield.setMatrixAt(i, _mat4);
      }
      this.starfield.instanceMatrix.needsUpdate = true;
    }

    if (this.status === 'playing') {
      const moveDir = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
      this.shipX = THREE.MathUtils.clamp(this.shipX + moveDir * dt * 13.5, -7.2, 7.2);

      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
      if (this.input.action || this.input.up) {
        this.firePlayerLaser();
      }

      this.waveNumber = 1 + Math.floor(this.elapsed / 14);
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        this.waveTimer = Math.max(0.45, 1.15 - this.waveNumber * 0.08);
        const drone = createEnemyDrone();
        drone.position.set((Math.random() - 0.5) * 13, 0.85, -78);
        this.scene.add(drone);
        this.enemies.push({
          group: drone,
          hp: 1,
          vx: (Math.random() - 0.5) * 2.5,
          vz: 16 + this.waveNumber * 2.4,
        });
      }
    } else {
      this.shipX = Math.sin(this.elapsed * 0.9) * 3.2;
    }

    const prevX = this.starfighter.position.x;
    this.starfighter.position.x = THREE.MathUtils.damp(prevX, this.shipX, 12, dt);
    this.starfighter.position.y = 0.85 + Math.sin(this.elapsed * 3.2) * 0.14;
    const vx = (this.starfighter.position.x - prevX) / Math.max(dt, 0.001);
    this.starfighter.rotation.z = THREE.MathUtils.damp(
      this.starfighter.rotation.z,
      THREE.MathUtils.clamp(-vx * 0.045, -0.45, 0.45),
      10,
      dt
    );
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.starfighter.position.x * 0.32, 6, dt);

    // Move lasers
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const bolt = this.lasers[i];
      bolt.position.z -= dt * 62;
      if (bolt.position.z < -85) {
        this.scene.remove(bolt);
        this.lasers.splice(i, 1);
      }
    }

    // Move enemy drones & check hits
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      enemy.group.position.z += dt * enemy.vz;
      enemy.group.position.x = THREE.MathUtils.clamp(enemy.group.position.x + enemy.vx * dt, -7.2, 7.2);
      enemy.group.rotation.y += dt * 2.2;
      enemy.group.rotation.z += dt * 1.1;

      let destroyed = false;
      for (let j = this.lasers.length - 1; j >= 0; j--) {
        const bolt = this.lasers[j];
        if (
          Math.abs(bolt.position.x - enemy.group.position.x) < 1.35 &&
          Math.abs(bolt.position.z - enemy.group.position.z) < 1.8
        ) {
          this.scene.remove(bolt);
          this.lasers.splice(j, 1);
          destroyed = true;
          break;
        }
      }

      if (destroyed) {
        arcadeAudio.playCollect();
        this.scene.remove(enemy.group);
        this.enemies.splice(i, 1);
        this.combo = Math.min(10, this.combo + 1);
        this.score += 120 * this.combo;
        continue;
      }

      if (this.status === 'playing') {
        const hitShip =
          Math.abs(enemy.group.position.x - this.starfighter.position.x) < 1.75 &&
          Math.abs(enemy.group.position.z - this.starfighter.position.z) < 2.0;

        if (hitShip || enemy.group.position.z > 8) {
          arcadeAudio.playExplosion();
          this.scene.remove(enemy.group);
          this.enemies.splice(i, 1);
          this.health -= 1;
          this.combo = 1;
          if (this.health <= 0) {
            this.status = 'gameover';
            this.emitHud(true);
          }
          continue;
        }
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
          this.laneSwitchCooldown = 0.18;
        } else if (this.input.right) {
          this.runnerLane = Math.min(1, this.runnerLane + 1);
          this.laneSwitchCooldown = 0.18;
        }
      }

      if ((this.input.action || this.input.up) && this.runnerY <= 0.05) {
        this.runnerVy = 12.2;
        arcadeAudio.playJump();
      }

      this.runnerSpeed = Math.min(36, 21 + this.elapsed * 0.38);
      this.score += dt * this.runnerSpeed * 2.4;

      this.runnerSpawnTimer -= dt;
      if (this.runnerSpawnTimer <= 0) {
        this.runnerSpawnTimer = Math.max(0.62, 1.2 - this.elapsed * 0.01);
        const obsLane = Math.floor(Math.random() * 3) - 1;
        const isHigh = Math.random() < 0.35;

        const obsGroup = new THREE.Group();
        const postMat = new THREE.MeshStandardMaterial({ color: 0x27272a, metalness: 0.7, roughness: 0.3 });
        const beamMat = new THREE.MeshStandardMaterial({
          color: isHigh ? 0xef4444 : 0xd65f24,
          emissive: isHigh ? 0xef4444 : 0xd65f24,
          emissiveIntensity: 2.2,
        });
        const height = isHigh ? 2.8 : 1.05;
        for (const px of [-1.1, 1.1]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, height, 8), postMat);
          post.position.set(px, height / 2, 0);
          obsGroup.add(post);
        }
        const beam = new THREE.Mesh(new THREE.BoxGeometry(2.2, isHigh ? 1.8 : 0.34, 0.2), beamMat);
        beam.position.set(0, isHigh ? 1.7 : 0.78, 0);
        obsGroup.add(beam);
        obsGroup.position.set(laneX[obsLane + 1], 0, -88);
        this.scene.add(obsGroup);
        this.runnerObstacles.push({ group: obsGroup, lane: obsLane, high: isHigh, cleared: false });

        // Spawn collectible energy core
        const coreLane = Math.random() < 0.5 ? obsLane : (obsLane + 2) % 3 - 1;
        const coreY = coreLane === obsLane && !isHigh ? 2.5 : 1.1;
        const coreGroup = new THREE.Group();
        const crystal = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.42, 0),
          new THREE.MeshStandardMaterial({
            color: 0x00b050,
            emissive: 0x00b050,
            emissiveIntensity: 1.8,
            metalness: 0.3,
            roughness: 0.15,
          })
        );
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.58, 0.06, 6, 16),
          new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.85, roughness: 0.2 })
        );
        coreGroup.add(crystal, halo);
        coreGroup.position.set(laneX[coreLane + 1], coreY, -88);
        this.scene.add(coreGroup);
        this.runnerCores.push({ group: coreGroup, lane: coreLane, y: coreY });
      }
    } else {
      this.runnerSpeed = 14;
      this.runnerLane = 0;
    }

    // Jump physics
    this.runnerVy -= 30 * dt;
    this.runnerY = Math.max(0, this.runnerY + this.runnerVy * dt);
    if (this.runnerY <= 0) {
      this.runnerY = 0;
      this.runnerVy = 0;
    }

    this.mech.group.position.x = THREE.MathUtils.damp(
      this.mech.group.position.x,
      laneX[this.runnerLane + 1],
      12,
      dt
    );
    this.mech.bodyRoot.position.y = this.runnerY;
    const shadowScale = Math.max(0.42, 1 - this.runnerY * 0.18);
    this.mech.shadow.scale.set(shadowScale, shadowScale, 1);

    // Articulated running stride animation
    const stride = this.elapsed * (this.runnerSpeed * 0.55);
    if (this.runnerY > 0.08) {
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

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.mech.group.position.x * 0.42, 6, dt);

    if (this.activeRoadTex) {
      this.activeRoadTex.offset.y += dt * this.runnerSpeed * 0.095;
    }

    if (this.sidePylons) {
      for (let i = 0; i < this.pylonOffsets.length; i++) {
        let z = this.pylonOffsets[i] + dt * this.runnerSpeed;
        if (z > 14) z -= 200;
        this.pylonOffsets[i] = z;
        const side = i % 2 === 0 ? -6.2 : 6.2;
        _pos.set(side, 2.6, z);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat.identity(), _scale);
        this.sidePylons.setMatrixAt(i, _mat4);
      }
      this.sidePylons.instanceMatrix.needsUpdate = true;
    }

    // Obstacles
    for (let i = this.runnerObstacles.length - 1; i >= 0; i--) {
      const obs = this.runnerObstacles[i];
      obs.group.position.z += dt * this.runnerSpeed;

      if (this.status === 'playing' && !obs.cleared) {
        const dx = Math.abs(obs.group.position.x - this.mech.group.position.x);
        const dz = Math.abs(obs.group.position.z - this.mech.group.position.z);
        if (dx < 1.25 && dz < 0.95) {
          const clearedByJump = !obs.high && this.runnerY > 0.95;
          if (!clearedByJump) {
            arcadeAudio.playExplosion();
            obs.cleared = true;
            this.scene.remove(obs.group);
            this.runnerObstacles.splice(i, 1);
            this.health -= 1;
            this.combo = 1;
            if (this.health <= 0) {
              this.status = 'gameover';
              this.emitHud(true);
            }
            continue;
          }
        }
      }

      if (obs.group.position.z > 14) {
        this.scene.remove(obs.group);
        this.runnerObstacles.splice(i, 1);
      }
    }

    // Collectible energy cores
    for (let i = this.runnerCores.length - 1; i >= 0; i--) {
      const core = this.runnerCores[i];
      core.group.position.z += dt * this.runnerSpeed;
      core.group.rotation.y += dt * 3.0;

      if (this.status === 'playing') {
        const dx = Math.abs(core.group.position.x - this.mech.group.position.x);
        const dz = Math.abs(core.group.position.z - this.mech.group.position.z);
        const dy = Math.abs(core.y - (this.runnerY + 1.2));
        if (dx < 1.35 && dz < 1.4 && dy < 1.55) {
          arcadeAudio.playCollect();
          this.combo = Math.min(8, this.combo + 1);
          this.score += 140 * this.combo;
          this.scene.remove(core.group);
          this.runnerCores.splice(i, 1);
          continue;
        }
      }

      if (core.group.position.z > 14) {
        this.scene.remove(core.group);
        this.runnerCores.splice(i, 1);
      }
    }
  }

  private emitHud(force = false) {
    const now = performance.now();
    if (!force && now - this.lastHudEmit < 90) return;
    this.lastHudEmit = now;

    let speedOrWave = '';
    if (this.gameId === 'velocity-drift') {
      speedOrWave = `${Math.round(this.carSpeed * 4.8)} KM/H`;
    } else if (this.gameId === 'starforge-interceptor') {
      speedOrWave = `WAVE ${this.waveNumber}`;
    } else {
      speedOrWave = `${Math.round(this.runnerSpeed * 2.1)} M/S`;
    }

    this.onHud({
      status: this.status,
      score: Math.round(this.score),
      speedOrWave,
      health: this.health,
      combo: this.combo,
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

    const dt = Math.min(this.clock.getDelta(), 0.06);
    this.elapsed += dt;

    if (this.gameId === 'velocity-drift') {
      this.updateVelocityDrift(dt);
    } else if (this.gameId === 'starforge-interceptor') {
      this.updateStarforge(dt);
    } else {
      this.updateCyberRunner(dt);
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
