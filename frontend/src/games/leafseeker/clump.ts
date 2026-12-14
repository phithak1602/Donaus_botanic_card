// The horsetail clump as Three.js meshes. ONE loader (loadClumpModel) is all the scene uses, so the generated
// clump can be swapped for the real model later (handoff/assets/ASSETS-STATUS.md row 33):
//
//   models/horsetail_clump.glb arrives → in loadClumpModel():
//     const gltf = await new GLTFLoader().loadAsync(`${assetsBase}/models/horsetail_clump.glb`);
//     root = gltf.scene (scale it so the clump is ~3.5 units tall, base at y = 0);
//     occluders = the stem meshes (what may hide a bug), plant = every mesh of the plant (for "tap on the plant");
//     anchors = empties named bug_anchor_* (position = surface point, +Y of the empty = outward normal),
//     layout = a Clump of capsules that roughly follows the stems (used by placeBugs to keep bugs visible), or
//     makeClump() if the model keeps the same stem layout.
//   models/bugs.glb would replace the fly/ant sprites in scene.ts (bugMeshes) the same way.
//
// Everything is built from cylinders (one per joint segment), sheaths, whorls of needles and a cone/bud tip,
// merged per material, toon-shaded with an inverted-hull outline.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clumpAnchors, makeClump, stemBasis, stemPoint, type Anchor, type Clump, type Stem, type Vec3 } from './logic';

export interface ClumpModel {
  root: THREE.Object3D;
  /** meshes that can hide a bug */
  occluders: THREE.Object3D[];
  /** every mesh of the plant: a tap that hits one of these is a tap "on the plant" */
  plant: THREE.Object3D[];
  anchors: Anchor[];
  layout: Clump;
  dispose(): void;
}

export const COLORS = {
  stem: 0x5da83b,
  sheath: 0x7a5a22,
  needle: 0x3f8a2c,
  cone: 0xe6c14f,
  bud: 0x7dbe4a,
  outline: 0x1b3315,
};
/** colour the camouflage tint mixes into a bug sprite */
export const STEM_TINT = 0x6fb544;

/** 3-step toon ramp */
export function toonRamp(): THREE.DataTexture {
  const d = new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/** inverted hull: back faces pushed out along the normal, flat dark colour */
export function outlineMaterial(thickness: number, color: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { thickness: { value: thickness }, color: { value: new THREE.Color(color) } },
    vertexShader: 'uniform float thickness; void main(){ vec3 p = position + normal * thickness; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
    fragmentShader: 'uniform vec3 color; void main(){ gl_FragColor = vec4(color, 1.0); }',
    side: THREE.BackSide,
  });
}

const v3 = (p: Vec3) => new THREE.Vector3(p[0], p[1], p[2]);
const UP = new THREE.Vector3(0, 1, 0);

/** place a Y-up geometry at `at`, pointing along `dir` */
function placed(g: THREE.BufferGeometry, at: Vec3, dir: Vec3): THREE.BufferGeometry {
  const q = new THREE.Quaternion().setFromUnitVectors(UP, v3(dir).normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(v3(at), q, new THREE.Vector3(1, 1, 1)));
  return g;
}

function stemParts(s: Stem, parts: Record<'stem' | 'sheath' | 'needle' | 'cone' | 'bud', THREE.BufferGeometry[]>) {
  const r = s.radius;
  for (let k = 0; k < s.segments; k++) {
    const g = new THREE.CylinderGeometry(r * 0.95, r, s.segLen, 12, 1, true);
    parts.stem.push(placed(g, stemPoint(s, k + 0.5), s.dir));
  }
  const { u, v } = stemBasis(s);
  for (let k = 1; k <= s.segments; k++) {
    parts.sheath.push(placed(new THREE.CylinderGeometry(r * 1.32, r * 1.04, 0.08, 12, 1, true), stemPoint(s, k - 0.02), s.dir));
    if (k < 2 || k >= s.segments) continue;
    // whorl of needles, shorter toward the top
    const n = 12, length = 0.36 * (1 - (k / s.segments) * 0.4);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + k * 0.4;
      const radial: Vec3 = [u[0] * Math.cos(a) + v[0] * Math.sin(a), u[1] * Math.cos(a) + v[1] * Math.sin(a), u[2] * Math.cos(a) + v[2] * Math.sin(a)];
      const up = 0.55;
      const dir = new THREE.Vector3(...radial).multiplyScalar(Math.cos(up)).add(v3(s.dir).multiplyScalar(Math.sin(up))).normalize();
      const start = stemPoint(s, k);
      const mid: Vec3 = [start[0] + radial[0] * r + dir.x * length * 0.5, start[1] + radial[1] * r + dir.y * length * 0.5, start[2] + radial[2] * r + dir.z * length * 0.5];
      parts.needle.push(placed(new THREE.CylinderGeometry(0.008, 0.014, length, 4, 1, true), mid, [dir.x, dir.y, dir.z]));
    }
  }
  const top = stemPoint(s, s.segments);
  if (s.tip === 'cone') {
    const prof = [
      [0, 0],
      [r * 1.25, 0.02],
      [r * 1.55, 0.12],
      [r * 1.45, 0.26],
      [r * 0.9, 0.38],
      [0, 0.44],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    parts.cone.push(placed(new THREE.LatheGeometry(prof, 12), top, s.dir));
  } else {
    parts.bud.push(placed(new THREE.CylinderGeometry(0, r * 1.05, 0.3, 12, 1, false), stemPoint(s, s.segments + 0.37), s.dir));
  }
}

/** strip to position + normal so every part merges (lathe/cylinder differ in uv layout only) */
function plain(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', ng.getAttribute('position'));
  out.setAttribute('normal', ng.getAttribute('normal'));
  return out;
}

function buildGenerated(layout: Clump): ClumpModel {
  const parts = { stem: [], sheath: [], needle: [], cone: [], bud: [] } as Record<'stem' | 'sheath' | 'needle' | 'cone' | 'bud', THREE.BufferGeometry[]>;
  layout.stems.forEach((s) => stemParts(s, parts));
  const ramp = toonRamp();
  const mats: THREE.Material[] = [];
  const geoms: THREE.BufferGeometry[] = [];
  const root = new THREE.Group();
  const occluders: THREE.Object3D[] = [];
  const plant: THREE.Object3D[] = [];
  const outlined: THREE.BufferGeometry[] = [];
  const add = (list: THREE.BufferGeometry[], color: number, occludes: boolean, outline: boolean) => {
    if (!list.length) return;
    const g = mergeGeometries(list.map(plain), false);
    list.forEach((x) => x.dispose());
    if (!g) return;
    const m = new THREE.MeshToonMaterial({ color, gradientMap: ramp, side: outline ? THREE.FrontSide : THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, m);
    root.add(mesh);
    plant.push(mesh);
    if (occludes) occluders.push(mesh);
    if (outline) outlined.push(g);
    geoms.push(g);
    mats.push(m);
  };
  add(parts.stem, COLORS.stem, true, true);
  add(parts.sheath, COLORS.sheath, true, true);
  add(parts.needle, COLORS.needle, false, false);
  add(parts.cone, COLORS.cone, true, true);
  add(parts.bud, COLORS.bud, true, true);
  const ol = outlineMaterial(0.014, COLORS.outline);
  mats.push(ol);
  for (const g of outlined) {
    const m = new THREE.Mesh(g, ol);
    m.raycast = () => {}; // outlines are not tappable
    root.add(m);
  }
  return {
    root,
    occluders,
    plant,
    anchors: clumpAnchors(layout),
    layout,
    dispose() {
      geoms.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      ramp.dispose();
    },
  };
}

/** The clump the game uses. Today: generated in code. Later: the .glb (see the comment at the top). */
export async function loadClumpModel(): Promise<ClumpModel> {
  return buildGenerated(makeClump());
}
