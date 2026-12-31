import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { Branch, Catalog, SkillItem } from "../types";

export class ThreeErrorBoundary extends React.Component<
  { children: React.ReactNode; onFallback?: () => void },
  { failed: boolean }
> {
  constructor(props: { children: React.ReactNode; onFallback?: () => void }) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.warn("[WorldTree3D] WebGL error:", err);
  }
  render() {
    if (this.state.failed) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#080b10] text-sm text-[#8b96a8]">
          WebGL view paused. Use the Atlas Directory or Studio views to explore all capabilities.
        </div>
      );
    }
    return this.props.children;
  }
}

interface Props {
  catalog: Catalog;
  selectedBranchId: string | null;
  selectedSubId: string | null;
  highlightedIds: Set<string>;
  routeIds: string[];
  resetSignal: number;
  onSelectBranch: (branchId: string, subId?: string | null) => void;
  onSelectItem: (item: SkillItem) => void;
}

interface BranchAnchor {
  branch: Branch;
  pos: THREE.Vector3;
  camPos: THREE.Vector3;
  target: THREE.Vector3;
}

interface SubAnchor {
  branchId: string;
  subId: string;
  title: string;
  count: number;
  issues: number;
  color: string;
  pos: THREE.Vector3;
}

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeBarkTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const w = 256;
  const h = 512;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  const b = document.createElement("canvas");
  b.width = w;
  b.height = h;
  const bctx = b.getContext("2d")!;

  ctx.fillStyle = "#2b1f18";
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = "#404040";
  bctx.fillRect(0, 0, w, h);

  const rnd = seeded(42);
  for (let i = 0; i < 420; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const lw = 1 + rnd() * 3.8;
    const lh = 26 + rnd() * 110;
    const shade = 22 + Math.floor(rnd() * 34);
    ctx.fillStyle = `rgb(${shade + 18}, ${shade + 7}, ${shade})`;
    ctx.fillRect(x, y, lw, lh);
    const bv = 50 + Math.floor(rnd() * 170);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, lw, lh);
  }
  // Subtle dark fissures
  for (let i = 0; i < 90; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    ctx.strokeStyle = "rgba(8, 6, 5, 0.72)";
    ctx.lineWidth = 1 + rnd() * 1.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(
      x + (rnd() - 0.5) * 14,
      y + 35,
      x + (rnd() - 0.5) * 14,
      y + 70,
      x + (rnd() - 0.5) * 8,
      y + 105
    );
    ctx.stroke();
  }
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 3);
  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(2, 3);
  return { map, bump };
}

function makeGlowSprite(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.28, "rgba(255,255,255,0.62)");
  g.addColorStop(0.62, "rgba(255,255,255,0.16)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Custom tapered organic tube along a CatmullRomCurve3 — real botanical silhouette, never cylinders. */
function createTaperedTube(
  curve: THREE.CatmullRomCurve3,
  rStart: number,
  rEnd: number,
  tubularSegments = 28,
  radialSegments = 10,
  twist = 0,
  flute = 0
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const b = new THREE.Vector3();
  const v = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, p);
    n.copy(frames.normals[i]);
    b.copy(frames.binormals[i]);
    // Organic flare near base + graceful taper to tip
    const baseFlare = Math.pow(Math.max(0, 1 - t * 3.2), 2) * (rStart * 0.28);
    const r = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.85)) + baseFlare;

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const ang = u * Math.PI * 2 + t * twist;
      const fluteFactor = 1 + flute * Math.sin(ang * 5) * Math.pow(1 - t, 1.3);
      const rad = r * fluteFactor;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      v.copy(p)
        .addScaledVector(n, ca * rad)
        .addScaledVector(b, sa * rad);
      positions.push(v.x, v.y, v.z);
      uvs.push(u, t);
    }
  }

  const stride = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j;
      const cIdx = (i + 1) * stride + j;
      const d = (i + 1) * stride + j + 1;
      const e = i * stride + j + 1;
      indices.push(a, cIdx, e, cIdx, d, e);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

const DEFAULT_CAM = new THREE.Vector3(0, 12.2, 41);
const DEFAULT_TARGET = new THREE.Vector3(0, 7.2, 0);

// Even 360° spiral-crown layout (staggered tiers for generous silhouette + zero crowding)
const TIER_SPECS: Record<string, { azDeg: number; elev: number; len: number; tierY: number }> = {
  "ai-agents":      { azDeg: 32,   elev: 0.56, len: 10.6, tierY: 6.4 },
  "coding":         { azDeg: -26,  elev: 0.64, len: 10.0, tierY: 6.6 },
  "design-3d":      { azDeg: 88,   elev: 0.52, len: 9.6,  tierY: 6.1 },
  "video-audio":    { azDeg: -84,  elev: 0.48, len: 9.4,  tierY: 5.9 },
  "security":       { azDeg: 146,  elev: 0.40, len: 9.2,  tierY: 5.3 },
  "marketing-docs": { azDeg: -140, elev: 0.36, len: 9.3,  tierY: 5.1 },
  "science":        { azDeg: 196,  elev: 0.44, len: 9.2,  tierY: 5.6 },
  "mcps-repos":     { azDeg: -10,  elev: 0.14, len: 8.6,  tierY: 3.9 },
  "data-ml":        { azDeg: 116,  elev: 0.17, len: 8.2,  tierY: 4.1 },
  "system-cleanup": { azDeg: -112, elev: 0.12, len: 8.3,  tierY: 3.8 },
};

export const WorldTree3D: React.FC<Props> = ({
  catalog,
  selectedBranchId,
  selectedSubId,
  highlightedIds,
  routeIds,
  resetSignal,
  onSelectBranch,
  onSelectItem,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const subLabelsRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const [hoverItem, setHoverItem] = useState<{ item: SkillItem; x: number; y: number } | null>(null);
  const [subAnchorsState, setSubAnchorsState] = useState<SubAnchor[]>([]);

  // Mutable refs so animation loop reads freshest React props without tearing down WebGL context!
  const stateRef = useRef({
    selectedBranchId,
    selectedSubId,
    highlightedIds,
    routeIds,
    onSelectBranch,
    onSelectItem,
  });
  stateRef.current = {
    selectedBranchId,
    selectedSubId,
    highlightedIds,
    routeIds,
    onSelectBranch,
    onSelectItem,
  };

  const flyRef = useRef<{
    active: boolean;
    camTo: THREE.Vector3;
    targetTo: THREE.Vector3;
  }>({ active: false, camTo: DEFAULT_CAM.clone(), targetTo: DEFAULT_TARGET.clone() });

  const anchorsRef = useRef<Map<string, BranchAnchor>>(new Map());
  const subAnchorsRef = useRef<SubAnchor[]>([]);

  // Trigger camera fly-to when branch selection or reset changes
  useEffect(() => {
    if (!selectedBranchId) {
      flyRef.current = { active: true, camTo: DEFAULT_CAM.clone(), targetTo: DEFAULT_TARGET.clone() };
      return;
    }
    const anchor = anchorsRef.current.get(selectedBranchId);
    if (anchor) {
      if (selectedSubId) {
        const sub = subAnchorsRef.current.find(
          (s) => s.branchId === selectedBranchId && s.subId === selectedSubId
        );
        if (sub) {
          const out = sub.pos.clone().normalize().setY(0.28).normalize();
          const rightShift = new THREE.Vector3(-out.z, 0, out.x).multiplyScalar(3.6);
          flyRef.current = {
            active: true,
            camTo: sub.pos.clone().addScaledVector(out, 14.0).add(rightShift).add(new THREE.Vector3(0, 2.4, 0)),
            targetTo: sub.pos.clone().add(rightShift),
          };
          return;
        }
      }
      flyRef.current = {
        active: true,
        camTo: anchor.camPos.clone(),
        targetTo: anchor.target.clone(),
      };
    }
  }, [selectedBranchId, selectedSubId, resetSignal]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const width = container.clientWidth || 1280;
    const height = container.clientHeight || 720;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x06090f);
    scene.fog = new THREE.FogExp2(0x06090f, 0.0145);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.2, 180);
    camera.position.copy(DEFAULT_CAM);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
      alpha: false,
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.24, 0.45, 0.56);
    composer.addPass(bloom);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.target.copy(DEFAULT_TARGET);
    controls.minDistance = 8.5;
    controls.maxDistance = 68;
    controls.maxPolarAngle = Math.PI * 0.53;
    let userTouched = false;
    controls.addEventListener("start", () => {
      userTouched = true;
      flyRef.current.active = false;
    });

    // Warm cinematic lighting so bark ridges, braided roots, and boughs sculpt clearly
    scene.add(new THREE.AmbientLight(0x9fb4c7, 0.85));
    scene.add(new THREE.HemisphereLight(0x6ee7b7, 0x261a12, 0.88));
    const keyLight = new THREE.DirectionalLight(0xffeed0, 1.85);
    keyLight.position.set(18, 28, 26);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0x38bdf8, 0.72);
    fillLight.position.set(-22, 16, -16);
    scene.add(fillLight);
    const rootWarmLight = new THREE.PointLight(0xe5b567, 6.5, 22, 1.35);
    rootWarmLight.position.set(0, 2.8, 5.5);
    scene.add(rootWarmLight);
    const coreLight = new THREE.PointLight(0x22c58b, 5.0, 26, 1.3);
    coreLight.position.set(0, 5.2, 0);
    scene.add(coreLight);

    const { map: barkMap, bump: barkBump } = makeBarkTextures();
    const glowSprite = makeGlowSprite();
    const barkMat = new THREE.MeshStandardMaterial({
      map: barkMap,
      bumpMap: barkBump,
      bumpScale: 0.18,
      roughness: 0.84,
      metalness: 0.06,
      color: 0xa47c5b,
      emissive: 0x1a110a,
      emissiveIntensity: 0.45,
    });

    const disposables: { dispose: () => void }[] = [barkMap, barkBump, glowSprite, barkMat];
    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    // ===== Atmospheric GLSL Sky Dome (midnight emerald horizon -> deep obsidian zenith) =====
    const skyG = new THREE.SphereGeometry(105, 32, 24);
    const skyM = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x04070d) },
        uMid: { value: new THREE.Color(0x08131a) },
        uHorizon: { value: new THREE.Color(0x0d2122) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y * 1.15, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.36, h));
          col = mix(col, uTop, smoothstep(0.32, 0.92, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    scene.add(new THREE.Mesh(skyG, skyM));
    disposables.push(skyG, skyM);

    // ===== Soft Obsidian Sanctuary Disc (fades gently without harsh blue specular edge) =====
    const floorGeom = new THREE.CircleGeometry(21, 72);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x090e16,
      roughness: 0.86,
      metalness: 0.18,
    });
    const floor = new THREE.Mesh(floorGeom, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    worldGroup.add(floor);
    disposables.push(floorGeom, floorMat);

    // Expanding luminous pulse wave radiating from root core
    const pulseRingG = new THREE.RingGeometry(0.95, 1.0, 72);
    const pulseRingM = new THREE.MeshBasicMaterial({
      color: 0x22c58b,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const pulseRing = new THREE.Mesh(pulseRingG, pulseRingM);
    pulseRing.rotation.x = -Math.PI / 2;
    pulseRing.position.y = 0.035;
    worldGroup.add(pulseRing);
    disposables.push(pulseRingG, pulseRingM);

    // Soft emerald moss spore glow nestled around the root buttresses
    const mossN = 120;
    const mossPos = new Float32Array(mossN * 3);
    const rndMoss = seeded(314);
    for (let i = 0; i < mossN; i++) {
      const az = rndMoss() * Math.PI * 2;
      const rr = 1.6 + rndMoss() * 5.6;
      mossPos[i * 3] = Math.cos(az) * rr;
      mossPos[i * 3 + 1] = 0.08 + rndMoss() * 0.65;
      mossPos[i * 3 + 2] = Math.sin(az) * rr;
    }
    const mossG = new THREE.BufferGeometry();
    mossG.setAttribute("position", new THREE.BufferAttribute(mossPos, 3));
    const mossM = new THREE.PointsMaterial({
      size: 0.28,
      map: glowSprite,
      color: 0x34d399,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    worldGroup.add(new THREE.Points(mossG, mossM));
    disposables.push(mossG, mossM);

    const groundRings: THREE.Mesh[] = [];
    for (const [rIn, rOut, col, op] of [
      [4.2, 4.26, 0x22c58b, 0.34],
      [7.8, 7.85, 0xe5b567, 0.2],
      [12.4, 12.45, 0x38bdf8, 0.16],
      [16.2, 16.26, 0xffffff, 0.08],
    ] as [number, number, number, number][]) {
      const rg = new THREE.RingGeometry(rIn, rOut, 96);
      const rm = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(rg, rm);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.02 + groundRings.length * 0.005;
      worldGroup.add(mesh);
      groundRings.push(mesh);
      disposables.push(rg, rm);
    }

    // ===== Sculpted Braided Root System =====
    const rootCount = 9;
    for (let i = 0; i < rootCount; i++) {
      const az = (i / rootCount) * Math.PI * 2 + (i % 2) * 0.14;
      const reach = 5.2 + (i % 3) * 1.45;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(az) * 0.85, 3.0, Math.sin(az) * 0.85),
        new THREE.Vector3(Math.cos(az + 0.12) * 1.9, 1.3, Math.sin(az + 0.12) * 1.9),
        new THREE.Vector3(Math.cos(az - 0.06) * (reach * 0.65), 0.38, Math.sin(az - 0.06) * (reach * 0.65)),
        new THREE.Vector3(Math.cos(az) * reach, 0.05, Math.sin(az) * reach),
      ]);
      const rg = createTaperedTube(curve, 0.62, 0.07, 22, 8, 0.8, 0.12);
      worldGroup.add(new THREE.Mesh(rg, barkMat));
      disposables.push(rg);
    }

    // ===== Central Fluted Trunk + Braided Ribs =====
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.1, 0),
      new THREE.Vector3(0.18, 2.2, -0.12),
      new THREE.Vector3(-0.12, 4.8, 0.16),
      new THREE.Vector3(0.06, 7.6, 0),
    ]);
    const trunkGeom = createTaperedTube(trunkCurve, 1.55, 0.56, 36, 16, 1.4, 0.16);
    worldGroup.add(new THREE.Mesh(trunkGeom, barkMat));
    disposables.push(trunkGeom);

    for (let i = 0; i < 4; i++) {
      const ph = (i / 4) * Math.PI * 2;
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 5; k++) {
        const t = k / 5;
        const base = trunkCurve.getPoint(t);
        const rad = THREE.MathUtils.lerp(1.22, 0.48, t);
        pts.push(new THREE.Vector3(base.x + Math.cos(ph + t * 2.2) * rad, base.y, base.z + Math.sin(ph + t * 2.2) * rad));
      }
      const veinCurve = new THREE.CatmullRomCurve3(pts);
      const ribGeom = createTaperedTube(veinCurve, 0.24, 0.06, 28, 6, 0.4, 0);
      worldGroup.add(new THREE.Mesh(ribGeom, barkMat));
      disposables.push(ribGeom);

      // Subtle glowing sap vein winding up trunk
      const svGeom = new THREE.TubeGeometry(veinCurve, 44, 0.025, 6, false);
      const svMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x22c58b : 0xe5b567,
        transparent: true,
        opacity: 0.65,
      });
      worldGroup.add(new THREE.Mesh(svGeom, svMat));
      disposables.push(svGeom, svMat);
    }

    // ===== APEX-UI Inspired Core Heart Orb + Floating Meridian Arcs =====
    const orbGroup = new THREE.Group();
    orbGroup.position.set(0, 5.2, 0);
    const icoG = new THREE.IcosahedronGeometry(1.18, 1);
    const icoM = new THREE.MeshBasicMaterial({ color: 0xe5b567, wireframe: true, transparent: true, opacity: 0.52 });
    const icoMesh = new THREE.Mesh(icoG, icoM);
    orbGroup.add(icoMesh);

    const haloArcs: THREE.Mesh[] = [];
    for (const [rr, tiltX, tiltZ, col] of [
      [1.68, 0.55, 0.2, 0xe5b567],
      [2.02, -0.62, 0.45, 0x22d3ee],
    ] as [number, number, number, number][]) {
      const hg = new THREE.TorusGeometry(rr, 0.016, 8, 72);
      const hm = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.34 });
      const hmMesh = new THREE.Mesh(hg, hm);
      hmMesh.rotation.set(tiltX, 0, tiltZ);
      orbGroup.add(hmMesh);
      haloArcs.push(hmMesh);
      disposables.push(hg, hm);
    }

    const innerPtsG = new THREE.BufferGeometry();
    const innerPos = new Float32Array(260 * 3);
    const rndOrb = seeded(7);
    for (let i = 0; i < 260; i++) {
      const th = rndOrb() * Math.PI * 2;
      const ph = Math.acos(2 * rndOrb() - 1);
      const r = 0.22 + rndOrb() * 0.62;
      innerPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      innerPos[i * 3 + 1] = r * Math.cos(ph);
      innerPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    innerPtsG.setAttribute("position", new THREE.BufferAttribute(innerPos, 3));
    const innerPtsM = new THREE.PointsMaterial({
      size: 0.14,
      map: glowSprite,
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    orbGroup.add(new THREE.Points(innerPtsG, innerPtsM));
    worldGroup.add(orbGroup);
    disposables.push(icoG, icoM, innerPtsG, innerPtsM);

    // ===== 10 Primary 3D Boughs + 38 Sub-Branch Hubs =====
    const branchMap = new Map<string, BranchAnchor>();
    const subAnchors: SubAnchor[] = [];
    const subPosMap = new Map<string, THREE.Vector3>();
    const sapMeshes: { mesh: THREE.Mesh; branchId: string; baseOpacity: number }[] = [];
    const subHubMeshes: { mesh: THREE.Mesh; branchId: string; subId: string; ring: THREE.Mesh }[] = [];
    const rndTree = seeded(2026);

    for (const br of catalog.branches) {
      const spec = TIER_SPECS[br.id] || { azDeg: br.angle, elev: 0.45, len: 8.8, tierY: 5.5 };
      const az = THREE.MathUtils.degToRad(spec.azDeg);
      const dir = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
      const scaleLen = spec.len + Math.min(2.2, Math.sqrt(br.total) * 0.055);
      const start = new THREE.Vector3(dir.x * 0.42, spec.tierY, dir.z * 0.42);
      const mid1 = new THREE.Vector3(
        dir.x * (scaleLen * 0.36) + (rndTree() - 0.5) * 0.9,
        spec.tierY + scaleLen * spec.elev * 0.42,
        dir.z * (scaleLen * 0.36) + (rndTree() - 0.5) * 0.9
      );
      const mid2 = new THREE.Vector3(
        dir.x * (scaleLen * 0.72) + (rndTree() - 0.5) * 0.8,
        spec.tierY + scaleLen * spec.elev * 0.78 + 0.5,
        dir.z * (scaleLen * 0.72) + (rndTree() - 0.5) * 0.8
      );
      const end = new THREE.Vector3(
        dir.x * scaleLen,
        spec.tierY + scaleLen * spec.elev + 0.75,
        dir.z * scaleLen
      );

      const bCurve = new THREE.CatmullRomCurve3([start, mid1, mid2, end]);
      const baseR = 0.28 + Math.min(0.28, Math.sqrt(br.total) * 0.011);
      const bGeom = createTaperedTube(bCurve, baseR, 0.085, 26, 9, 0.6, 0.08);
      worldGroup.add(new THREE.Mesh(bGeom, barkMat));
      disposables.push(bGeom);

      const bColor = new THREE.Color(br.color);
      const sapGeom = new THREE.TubeGeometry(bCurve, 30, 0.024, 5, false);
      const sapMat = new THREE.MeshBasicMaterial({ color: bColor, transparent: true, opacity: 0.72 });
      const sapMesh = new THREE.Mesh(sapGeom, sapMat);
      worldGroup.add(sapMesh);
      sapMeshes.push({ mesh: sapMesh, branchId: br.id, baseOpacity: 0.72 });
      disposables.push(sapGeom, sapMat);

      // Branch primary node crystal
      const hubG = new THREE.OctahedronGeometry(0.42, 0);
      const hubM = new THREE.MeshStandardMaterial({
        color: bColor,
        emissive: bColor,
        emissiveIntensity: 0.85,
        roughness: 0.22,
        metalness: 0.5,
      });
      const hubMesh = new THREE.Mesh(hubG, hubM);
      hubMesh.position.copy(end);
      hubMesh.userData = { type: "branch", branchId: br.id };
      worldGroup.add(hubMesh);
      disposables.push(hubG, hubM);

      const camShift = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(3.2);
      const camPos = end.clone().addScaledVector(dir, 14.2).add(camShift).add(new THREE.Vector3(0, 3.6, 0));
      branchMap.set(br.id, { branch: br, pos: end.clone(), camPos, target: end.clone().add(camShift) });

      // Sub-Branch Limbs radiating organically around the bough tip
      const sideVec = new THREE.Vector3(-dir.z, 0, dir.x);
      const subs = br.sub_branches;
      subs.forEach((sb, idx) => {
        const frac = subs.length === 1 ? 0 : idx / (subs.length - 1) - 0.5;
        const spread = Math.min(4.6, 2.2 + subs.length * 0.42);
        const sEnd = end
          .clone()
          .addScaledVector(dir, 2.3 + Math.abs(Math.cos(frac * 2.2)) * 1.65)
          .addScaledVector(sideVec, frac * spread * 1.55)
          .add(new THREE.Vector3(0, 1.05 + (idx % 2) * 1.15 - Math.abs(frac) * 0.5, 0));
        const sMid = end
          .clone()
          .lerp(sEnd, 0.52)
          .add(new THREE.Vector3(0, 0.55, 0));
        const sCurve = new THREE.CatmullRomCurve3([end.clone(), sMid, sEnd]);
        const sGeom = createTaperedTube(sCurve, 0.095, 0.025, 14, 6, 0, 0);
        worldGroup.add(new THREE.Mesh(sGeom, barkMat));
        disposables.push(sGeom);

        const ssGeom = new THREE.TubeGeometry(sCurve, 16, 0.015, 4, false);
        const ssMat = new THREE.MeshBasicMaterial({ color: bColor, transparent: true, opacity: 0.55 });
        const ssMesh = new THREE.Mesh(ssGeom, ssMat);
        worldGroup.add(ssMesh);
        sapMeshes.push({ mesh: ssMesh, branchId: br.id, baseOpacity: 0.55 });
        disposables.push(ssGeom, ssMat);

        // Volumetric lush botanical crown puff around every sub-branch hub
        const canopyCloudM = new THREE.SpriteMaterial({
          map: glowSprite,
          color: bColor,
          transparent: true,
          opacity: 0.14,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const cloud = new THREE.Sprite(canopyCloudM);
        cloud.position.copy(sEnd).add(new THREE.Vector3(0, 0.35, 0));
        const cloudSz = 3.6 + Math.min(3.4, Math.sqrt(sb.count + 1) * 0.24);
        cloud.scale.set(cloudSz * 1.25, cloudSz * 0.85, 1);
        worldGroup.add(cloud);
        disposables.push(canopyCloudM);

        // Two organic tertiary wooden twig tendrils sprouting off each sub-branch limb
        for (const side of [-1, 1]) {
          const twigDir = sEnd.clone().sub(end).normalize();
          const twigSide = new THREE.Vector3(-twigDir.z, 0.15, twigDir.x).normalize();
          const tEnd = sEnd
            .clone()
            .addScaledVector(twigDir, 1.35 + rndTree() * 0.65)
            .addScaledVector(twigSide, side * (1.05 + rndTree() * 0.55))
            .add(new THREE.Vector3(0, 0.35 + rndTree() * 0.5, 0));
          const tMid = sEnd.clone().lerp(tEnd, 0.5).add(new THREE.Vector3(0, 0.25, 0));
          const tCurve = new THREE.CatmullRomCurve3([sEnd.clone(), tMid, tEnd]);
          const tGeom = createTaperedTube(tCurve, 0.036, 0.01, 8, 5, 0, 0);
          worldGroup.add(new THREE.Mesh(tGeom, barkMat));
          disposables.push(tGeom);
        }

        const sHubG = new THREE.OctahedronGeometry(0.18 + Math.min(0.18, Math.sqrt(sb.count + 1) * 0.012), 0);
        const sColor = sb.issues > 0 ? new THREE.Color(0xf59e0b) : bColor;
        const sHubM = new THREE.MeshStandardMaterial({
          color: sColor,
          emissive: sColor,
          emissiveIntensity: 0.9,
          roughness: 0.25,
        });
        const sHub = new THREE.Mesh(sHubG, sHubM);
        sHub.position.copy(sEnd);
        sHub.userData = { type: "sub", branchId: br.id, subId: sb.id };
        worldGroup.add(sHub);

        const rG = new THREE.RingGeometry(0.32, 0.36, 28);
        const rM = new THREE.MeshBasicMaterial({ color: sColor, transparent: true, opacity: 0.4, side: THREE.DoubleSide });
        const ring = new THREE.Mesh(rG, rM);
        ring.position.copy(sEnd);
        ring.rotation.x = Math.PI / 2;
        worldGroup.add(ring);

        subHubMeshes.push({ mesh: sHub, branchId: br.id, subId: sb.id, ring });
        disposables.push(sHubG, sHubM, rG, rM);

        subAnchors.push({
          branchId: br.id,
          subId: sb.id,
          title: sb.title,
          count: sb.count,
          issues: sb.issues,
          color: br.color,
          pos: sEnd.clone(),
        });
        subPosMap.set(`${br.id}:${sb.id}`, sEnd.clone());
      });
    }
    anchorsRef.current = branchMap;
    subAnchorsRef.current = subAnchors;
    setSubAnchorsState(subAnchors);

    // ===== ALL 2,312 REAL ITEMS IN ONE GPU-INSTANCED BOTANICAL LEAF CANOPY =====
    const items = catalog.items;
    const itemCount = items.length;
    const leafGeom = new THREE.OctahedronGeometry(0.068, 0);
    // Elongate into sleek tapered botanical leaf-petal blades
    leafGeom.scale(0.68, 1.55, 0.36);
    const leafMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
    });
    const instanced = new THREE.InstancedMesh(leafGeom, leafMat, itemCount);
    const basePositions: THREE.Vector3[] = [];
    const baseColors: THREE.Color[] = [];
    const baseScales: number[] = [];
    const itemPosById = new Map<string, THREE.Vector3>();
    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();
    const subCounters = new Map<string, number>();

    const branchColorMap = new Map(catalog.branches.map((b) => [b.id, new THREE.Color(b.color)]));

    items.forEach((it, idx) => {
      const subKey = `${it.branch}:${it.sub_branch}`;
      const center = subPosMap.get(subKey) || branchMap.get(it.branch)?.pos || new THREE.Vector3(0, 7, 0);
      const localIdx = subCounters.get(subKey) || 0;
      subCounters.set(subKey, localIdx + 1);

      // Golden-angle Fibonacci sphere distribution around sub-branch hub
      const ga = Math.PI * (3 - Math.sqrt(5));
      const radius = it.kind === "mcp" ? 0.65 + (localIdx % 3) * 0.18 : 0.42 + Math.pow(localIdx + 1, 0.44) * 0.32;
      const yNorm = 1 - ((localIdx % 29) / 29) * 1.45;
      const radXZ = Math.sqrt(Math.max(0.08, 1 - Math.min(0.95, yNorm * yNorm * 0.62)));
      const th = ga * localIdx + idx * 0.03;

      const pos = new THREE.Vector3(
        center.x + Math.cos(th) * radius * radXZ * 1.25,
        center.y + yNorm * radius * 0.62 + 0.18,
        center.z + Math.sin(th) * radius * radXZ * 1.25
      );
      basePositions.push(pos);
      itemPosById.set(it.id, pos);

      const bCol = (branchColorMap.get(it.branch) || new THREE.Color(0x22c58b)).clone();
      if (it.status === "broken") tmpCol.setHex(0xf43f5e);
      else if (it.status === "warning") tmpCol.setHex(0xf59e0b);
      else if (it.kind === "mcp") tmpCol.setHex(0xe5b567);
      else if (it.is_new) tmpCol.copy(bCol).lerp(new THREE.Color(0x38bdf8), 0.52);
      else tmpCol.copy(bCol);
      baseColors.push(tmpCol.clone());

      const sc = it.kind === "mcp" ? 1.85 : it.kind === "tool" ? 1.38 : it.kind === "repo" ? 1.28 : it.kind === "llm-app" ? 1.22 : 0.92;
      baseScales.push(sc);

      dummy.position.copy(pos);
      dummy.lookAt(center);
      dummy.rotateZ(th * 0.6);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      instanced.setMatrixAt(idx, dummy.matrix);
      instanced.setColorAt(idx, tmpCol);
    });
    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
    worldGroup.add(instanced);
    disposables.push(leafGeom, leafMat);

    // ===== Ambient Starfield & Floating Canopy Pollen =====
    const starN = 900;
    const starPos = new Float32Array(starN * 3);
    const rndStar = seeded(99);
    for (let i = 0; i < starN; i++) {
      const r = 34 + rndStar() * 58;
      const th = rndStar() * Math.PI * 2;
      const ph = Math.acos(2 * rndStar() - 1);
      starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      starPos[i * 3 + 1] = Math.abs(r * Math.cos(ph)) * 0.72 + 1;
      starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const starG = new THREE.BufferGeometry();
    starG.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    const starM = new THREE.PointsMaterial({ size: 0.24, map: glowSprite, color: 0xa7c5d8, transparent: true, opacity: 0.55, depthWrite: false });
    scene.add(new THREE.Points(starG, starM));
    disposables.push(starG, starM);

    const pollenN = 180;
    const pollenPos = new Float32Array(pollenN * 3);
    const pollenBase: THREE.Vector3[] = [];
    for (let i = 0; i < pollenN; i++) {
      const r = 2 + rndStar() * 14.5;
      const th = rndStar() * Math.PI * 2;
      const y = 0.8 + rndStar() * 13.5;
      const v = new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r);
      pollenBase.push(v);
      pollenPos[i * 3] = v.x;
      pollenPos[i * 3 + 1] = v.y;
      pollenPos[i * 3 + 2] = v.z;
    }
    const pollenG = new THREE.BufferGeometry();
    pollenG.setAttribute("position", new THREE.BufferAttribute(pollenPos, 3));
    const pollenM = new THREE.PointsMaterial({
      size: 0.22,
      map: glowSprite,
      color: 0xe5b567,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    scene.add(new THREE.Points(pollenG, pollenM));
    disposables.push(pollenG, pollenM);

    // Dynamic Route Arcs Group (updated when Task Router matches!)
    const routeGroup = new THREE.Group();
    worldGroup.add(routeGroup);
    let lastRouteSig = "";

    function rebuildRouteArcs(ids: string[]) {
      while (routeGroup.children.length > 0) {
        const ch = routeGroup.children[0] as THREE.Mesh;
        ch.geometry?.dispose();
        (ch.material as THREE.Material)?.dispose();
        routeGroup.remove(ch);
      }
      if (ids.length < 2) return;
      for (let i = 0; i < Math.min(ids.length - 1, 6); i++) {
        const a = itemPosById.get(ids[i]);
        const b = itemPosById.get(ids[i + 1]);
        if (!a || !b) continue;
        const mid = a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, 2.2 + a.distanceTo(b) * 0.14, 0));
        const arc = new THREE.CatmullRomCurve3([a, mid, b]);
        const ag = new THREE.TubeGeometry(arc, 30, 0.045, 6, false);
        const am = new THREE.MeshBasicMaterial({ color: 0xe5b567, transparent: true, opacity: 0.88 });
        routeGroup.add(new THREE.Mesh(ag, am));
      }
    }

    // Raycasting for clicking 3D branch hubs & hovering individual leaf-nodes!
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };
    const clickableHubs = subHubMeshes.map((s) => s.mesh);
    const dimCol = new THREE.Color(0x18202c);
    const routeCol = new THREE.Color(0xf6cf7c);

    function onPointerMove(e: PointerEvent) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObject(instanced, false);
      if (hits.length > 0 && hits[0].instanceId !== undefined) {
        const it = items[hits[0].instanceId];
        renderer.domElement.style.cursor = "pointer";
        setHoverItem({ item: it, x: e.clientX - rect.left, y: e.clientY - rect.top });
      } else {
        const hHits = raycaster.intersectObjects(clickableHubs, false);
        renderer.domElement.style.cursor = hHits.length ? "pointer" : "grab";
        setHoverItem(null);
      }
    }

    function onPointerDown(e: PointerEvent) {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    }

    function onPointerUp(e: PointerEvent) {
      if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const hubHits = raycaster.intersectObjects(clickableHubs, false);
      if (hubHits.length) {
        const ud = hubHits[0].object.userData;
        stateRef.current.onSelectBranch(ud.branchId, ud.subId);
        return;
      }
      const leafHits = raycaster.intersectObject(instanced, false);
      if (leafHits.length && leafHits[0].instanceId !== undefined) {
        stateRef.current.onSelectItem(items[leafHits[0].instanceId]);
      }
    }

    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    function onResize() {
      if (!container) return;
      const w = container.clientWidth || 1280;
      const h = container.clientHeight || 720;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer.setSize(w, h);
    }
    window.addEventListener("resize", onResize);

    // Animation loop
    let raf = 0;
    const proj = new THREE.Vector3();
    let lastHighlightSig = "";

    const animate = (nowMs: number) => {
      raf = requestAnimationFrame(animate);
      const t = nowMs * 0.001;
      const { selectedBranchId: selBr, highlightedIds: hiIds, routeIds: rIds } = stateRef.current;

      // Smooth cubic fly-to camera
      if (flyRef.current.active) {
        camera.position.lerp(flyRef.current.camTo, 0.065);
        controls.target.lerp(flyRef.current.targetTo, 0.075);
        if (camera.position.distanceTo(flyRef.current.camTo) < 0.08) {
          flyRef.current.active = false;
        }
      } else if (!userTouched && !reduceMotion && !selBr) {
        // Gentle slow showcase rotation until user grabs orbit controls
        const orbitR = 41;
        camera.position.x = Math.sin(t * 0.045) * orbitR;
        camera.position.z = Math.cos(t * 0.045) * orbitR;
      }

      controls.update();

      if (!reduceMotion) {
        icoMesh.rotation.y = t * 0.25;
        icoMesh.rotation.x = Math.sin(t * 0.18) * 0.22;
        haloArcs.forEach((h, i) => {
          h.rotation.y = t * (i === 0 ? 0.32 : -0.24);
        });
        groundRings.forEach((rg, i) => {
          rg.rotation.z = t * (i % 2 === 0 ? 0.04 : -0.028);
        });
        const pCycle = (t * 0.24) % 1;
        pulseRing.scale.setScalar(2.4 + pCycle * 15.5);
        pulseRingM.opacity = (1 - pCycle) * 0.22;
        const pArr = pollenG.attributes.position.array as Float32Array;
        for (let i = 0; i < pollenN; i++) {
          const base = pollenBase[i];
          pArr[i * 3] = base.x + Math.sin(t * 0.35 + i) * 0.25;
          pArr[i * 3 + 1] = ((base.y + t * 0.18) % 14.2) + 0.6;
          pArr[i * 3 + 2] = base.z + Math.cos(t * 0.3 + i) * 0.25;
        }
        pollenG.attributes.position.needsUpdate = true;
      }

      // Route arcs refresh
      const rSig = rIds.join(",");
      if (rSig !== lastRouteSig) {
        lastRouteSig = rSig;
        rebuildRouteArcs(rIds);
      }

      // Leaf highlighting & route dimming (only re-uploads GPU buffer when filter changes!)
      const hSig = `${selBr || ""}|${hiIds.size}|${rSig}`;
      if (hSig !== lastHighlightSig) {
        lastHighlightSig = hSig;
        const routeSet = new Set(rIds);
        const hasFilter = hiIds.size > 0 || rIds.length > 0;
        for (let i = 0; i < itemCount; i++) {
          const it = items[i];
          let sc = baseScales[i];
          if (routeSet.has(it.id)) {
            tmpCol.copy(routeCol);
            sc *= 2.15;
          } else if (hasFilter) {
            if (hiIds.has(it.id)) {
              tmpCol.copy(baseColors[i]);
              sc *= 1.35;
            } else {
              tmpCol.copy(dimCol);
              sc *= 0.68;
            }
          } else if (selBr) {
            if (it.branch === selBr || (it.also_in || []).includes(selBr)) {
              tmpCol.copy(baseColors[i]);
              sc *= 1.15;
            } else {
              tmpCol.copy(baseColors[i]).lerp(dimCol, 0.72);
              sc *= 0.78;
            }
          } else {
            tmpCol.copy(baseColors[i]);
          }
          dummy.position.copy(basePositions[i]);
          dummy.scale.setScalar(sc);
          dummy.updateMatrix();
          instanced.setMatrixAt(i, dummy.matrix);
          instanced.setColorAt(i, tmpCol);
        }
        instanced.instanceMatrix.needsUpdate = true;
        if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;

        for (const s of sapMeshes) {
          const m = s.mesh.material as THREE.MeshBasicMaterial;
          m.opacity = !selBr || s.branchId === selBr ? s.baseOpacity : 0.14;
        }
      }

      composer.render();

      // Project crisp 2D HTML branch labels with vertical collision repulsion (ZERO overlaps!)
      const cw = container.clientWidth || 1280;
      const ch = container.clientHeight || 720;
      const projectedLabels: { el: HTMLButtonElement; x: number; y: number; fade: number }[] = [];
      for (const anchor of branchMap.values()) {
        const elBtn = labelsRef.current[anchor.branch.id];
        if (!elBtn) continue;
        proj.copy(anchor.pos).add(new THREE.Vector3(0, 1.55, 0)).project(camera);
        if (proj.z > 1 || proj.z < -1) {
          elBtn.style.opacity = "0";
          elBtn.style.pointerEvents = "none";
          continue;
        }
        const x = (proj.x * 0.5 + 0.5) * cw;
        const y = (-proj.y * 0.5 + 0.5) * ch;
        const dist = camera.position.distanceTo(anchor.pos);
        const fade = selBr && selBr !== anchor.branch.id ? 0.2 : THREE.MathUtils.clamp(1.32 - dist / 64, 0.78, 1);
        projectedLabels.push({ el: elBtn, x, y: THREE.MathUtils.clamp(y, 76, ch - 78), fade });
      }
      // Simple greedy repulsion when two pills horizontally & vertically overlap
      projectedLabels.sort((a, b) => a.y - b.y);
      for (let i = 0; i < projectedLabels.length; i++) {
        for (let j = i + 1; j < projectedLabels.length; j++) {
          const a = projectedLabels[i];
          const b = projectedLabels[j];
          if (Math.abs(a.x - b.x) < 176 && Math.abs(b.y - a.y) < 34) {
            b.y = Math.min(ch - 78, a.y + 36);
          }
        }
      }
      for (const pl of projectedLabels) {
        pl.el.style.transform = `translate3d(${pl.x.toFixed(1)}px, ${pl.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        pl.el.style.opacity = pl.fade.toFixed(2);
        pl.el.style.pointerEvents = "auto";
      }

      // Sub-branch labels shown cleanly when a branch is focused!
      for (const sa of subAnchors) {
        const elBtn = subLabelsRef.current[`${sa.branchId}:${sa.subId}`];
        if (!elBtn) continue;
        if (selBr !== sa.branchId) {
          elBtn.style.opacity = "0";
          elBtn.style.pointerEvents = "none";
          continue;
        }
        proj.copy(sa.pos).project(camera);
        if (proj.z > 1 || proj.z < -1) {
          elBtn.style.opacity = "0";
          elBtn.style.pointerEvents = "none";
          continue;
        }
        const x = (proj.x * 0.5 + 0.5) * cw;
        const y = (-proj.y * 0.5 + 0.5) * ch;
        elBtn.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -125%)`;
        elBtn.style.opacity = "1";
        elBtn.style.pointerEvents = "auto";
      }
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      composer.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [catalog]);

  return (
    <div ref={mountRef} className="relative h-full w-full overflow-hidden">
      {/* Projected Domain Branch Labels */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {catalog.branches.map((br) => {
          const isActive = selectedBranchId === br.id;
          return (
            <button
              key={br.id}
              ref={(el) => {
                labelsRef.current[br.id] = el;
              }}
              type="button"
              onClick={() => onSelectBranch(br.id, null)}
              className={`btn-ui absolute left-0 top-0 flex items-center gap-2 rounded-full px-3 py-1.5 text-left text-xs font-medium whitespace-nowrap shadow-lg backdrop-blur-md ${
                isActive
                  ? "bg-[#141c28]/96 text-white ring-1 ring-white/40"
                  : "bg-[#070b12]/90 text-[#eef2f6] ring-1 ring-white/18 hover:bg-[#131b27]/96 hover:ring-white/35"
              }`}
              style={{ opacity: 0 }}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: br.color }}
              />
              <span>{br.title}</span>
              <span className="font-mono-num text-[11px] text-[#8b96a8]">{br.total}</span>
            </button>
          );
        })}

        {/* Sub-Branch Labels (visible when zoomed into a Branch) */}
        {subAnchorsState.map((sa) => {
          const active = selectedBranchId === sa.branchId && selectedSubId === sa.subId;
          return (
            <button
              key={`${sa.branchId}:${sa.subId}`}
              ref={(el) => {
                subLabelsRef.current[`${sa.branchId}:${sa.subId}`] = el;
              }}
              type="button"
              onClick={() => onSelectBranch(sa.branchId, sa.subId)}
              className={`btn-ui absolute left-0 top-0 flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap backdrop-blur-md ${
                active
                  ? "bg-[#e5b567] text-[#090b10]"
                  : "bg-[#0c1119]/85 text-[#cbd5e1] ring-1 ring-white/12 hover:ring-white/30"
              }`}
              style={{ opacity: 0 }}
            >
              <span>{sa.title}</span>
              <span className={`font-mono-num text-[10px] ${active ? "text-[#090b10]/75" : "text-[#8b96a8]"}`}>
                {sa.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Hover Leaf Tooltip */}
      {hoverItem && (
        <div
          className="pointer-events-none absolute z-20 max-w-[280px] rounded-xl border border-white/15 bg-[#0c1119]/95 px-3 py-2 shadow-2xl backdrop-blur-md"
          style={{
            left: Math.min(hoverItem.x + 14, (mountRef.current?.clientWidth || 1280) - 295),
            top: Math.max(14, hoverItem.y - 12),
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-semibold text-white">{hoverItem.item.name}</span>
            <span className="rounded bg-white/8 px-1.5 py-0.5 font-mono-num text-[10px] uppercase text-[#94a3b8]">
              {hoverItem.item.kind}
            </span>
          </div>
          <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-[#94a3b8]">
            {hoverItem.item.short_desc}
          </p>
        </div>
      )}
    </div>
  );
};
