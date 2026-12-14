// Three.js side of the game: renderer, camera, clump, bug sprites, projection and picking. No rules here
// (logic.ts decides what a tap means); the React component drives it. Loaded with import() so `three` lands in
// this game's own chunk.
import * as THREE from 'three';
import { loadClumpModel, STEM_TINT } from './clump';
import { bugCenter, bugLook, cameraPos, facesCamera, fitDistance, type Bug, type Clump, type TapCandidate, type Vec3, type View } from './logic';

export const FOV = 40;

export interface BugOnScreen {
  id: number;
  /** css px inside the canvas */
  x: number;
  y: number;
  /** drawn radius (css px) */
  r: number;
  /** in front of the camera and inside the canvas */
  onScreen: boolean;
  /** its side faces the camera */
  facing: boolean;
}

export interface LeafScene {
  layout: Clump;
  bugs: Bug[];
  setView(v: View): void;
  resize(w: number, h: number): void;
  render(): void;
  /** current screen position of every bug */
  screen(): BugOnScreen[];
  /** not hidden behind a stem (ray test, a few points of the sprite) */
  visible(id: number): boolean;
  /** what a tap at (x, y) css px could mean */
  tapAt(x: number, y: number): { cands: TapCandidate[]; onPlant: boolean };
  /** show found bugs in their true colours */
  setFound(ids: number[]): void;
  camera(): Vec3;
  target(): Vec3;
  dispose(): void;
}

export interface SceneOptions {
  camouflage: number;
  images: { fly: string; ant: string };
  /** bugs are placed by the caller from the model's anchors (logic.placeBugs) */
  placeBugs(model: { anchors: import('./logic').Anchor[]; layout: Clump }): Bug[];
}

export async function createLeafScene(canvas: HTMLCanvasElement, opts: SceneOptions): Promise<LeafScene> {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  try {
    return await build(renderer, opts);
  } catch (e) {
    renderer.dispose();
    throw e;
  }
}

async function build(renderer: THREE.WebGLRenderer, opts: SceneOptions): Promise<LeafScene> {
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 60);
  scene.add(camera);
  scene.add(new THREE.AmbientLight(0xffffff, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(2.5, 3.5, 4);
  camera.add(sun); // light follows the camera: the side you look at is always lit

  const model = await loadClumpModel();
  scene.add(model.root);
  const bugs = opts.placeBugs({ anchors: model.anchors, layout: model.layout });

  // camouflage: the bug picture blended toward the stem green (alpha kept), found bugs switch to the plain picture
  const look = bugLook(opts.camouflage);
  const loadImg = (url: string) =>
    new Promise<HTMLImageElement>((res, rej) => {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => res(im);
      im.onerror = rej;
      im.src = url;
    });
  const texOf = (im: HTMLImageElement, tint: number) => {
    const c = document.createElement('canvas');
    const k = Math.min(1, 256 / Math.max(im.naturalWidth, im.naturalHeight));
    c.width = Math.max(1, Math.round(im.naturalWidth * k));
    c.height = Math.max(1, Math.round(im.naturalHeight * k));
    const g = c.getContext('2d')!;
    g.drawImage(im, 0, 0, c.width, c.height);
    if (tint > 0) {
      g.globalCompositeOperation = 'source-atop';
      g.globalAlpha = tint;
      g.fillStyle = `#${new THREE.Color(STEM_TINT).getHexString()}`;
      g.fillRect(0, 0, c.width, c.height);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const [flyImg, antImg] = await Promise.all([loadImg(opts.images.fly), loadImg(opts.images.ant)]);
  const tex = {
    fly: { hidden: texOf(flyImg, look.tint), plain: texOf(flyImg, 0) },
    ant: { hidden: texOf(antImg, look.tint), plain: texOf(antImg, 0) },
  };
  const sprites = new Map<number, { s: THREE.Sprite; kind: Bug['kind'] }>();
  const spriteMats: THREE.SpriteMaterial[] = [];
  for (const b of bugs) {
    const m = new THREE.SpriteMaterial({ map: tex[b.kind].hidden, alphaTest: 0.5, transparent: false, rotation: b.rot });
    spriteMats.push(m);
    const s = new THREE.Sprite(m);
    s.position.set(...bugCenter(b));
    s.scale.set(b.size, b.size, 1);
    s.renderOrder = 2;
    scene.add(s);
    sprites.set(b.id, { s, kind: b.kind });
  }

  let w = 1, h = 1, view: View | null = null;
  const tgt = new THREE.Vector3();
  const place = () => {
    if (!view) return;
    const d = fitDistance(model.layout, w / h, FOV);
    const p = cameraPos(view, d);
    tgt.set(0, view.ty, 0);
    camera.position.set(p[0], p[1], p[2]);
    camera.up.set(0, 1, 0);
    camera.lookAt(tgt);
    camera.updateMatrixWorld();
  };

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const tmp = new THREE.Vector3();
  const halfTan = Math.tan(((FOV / 2) * Math.PI) / 180);

  const project = (b: Bug): BugOnScreen => {
    const c = bugCenter(b);
    tmp.set(...c).project(camera);
    const x = ((tmp.x + 1) / 2) * w, y = ((1 - tmp.y) / 2) * h;
    const depth = camera.position.distanceTo(new THREE.Vector3(...c));
    const r = (b.size / 2 / (depth * halfTan)) * (h / 2);
    const cam: Vec3 = [camera.position.x, camera.position.y, camera.position.z];
    return { id: b.id, x, y, r, onScreen: tmp.z < 1 && x >= 0 && x <= w && y >= 0 && y <= h, facing: facesCamera(b, cam) };
  };

  const isVisible = (b: Bug) => {
    const c = new THREE.Vector3(...bugCenter(b));
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(b.size * 0.3);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(b.size * 0.3);
    const pts = [c, c.clone().add(right), c.clone().sub(right), c.clone().add(up), c.clone().sub(up)];
    return pts.some((pt) => {
      const dir = pt.clone().sub(camera.position);
      const far = dir.length();
      ray.set(camera.position, dir.normalize());
      ray.near = 0;
      ray.far = far - 0.03;
      return ray.intersectObjects(model.occluders, false).length === 0;
    });
  };

  return {
    layout: model.layout,
    bugs,
    setView(v) {
      view = v;
      place();
    },
    resize(nw, nh) {
      w = Math.max(1, nw);
      h = Math.max(1, nh);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      place();
    },
    render() {
      renderer.render(scene, camera);
    },
    screen: () => bugs.map(project),
    visible(id) {
      const b = bugs.find((x) => x.id === id);
      return !!b && project(b).onScreen && isVisible(b);
    },
    tapAt(x, y) {
      const cands: TapCandidate[] = bugs.map((b) => {
        const s = project(b);
        const distPx = Math.hypot(s.x - x, s.y - y);
        // occlusion only matters for bugs near the tap
        const visible = distPx <= Math.max(60, s.r * 1.5) && s.onScreen && isVisible(b);
        return { id: b.id, distPx, radiusPx: s.r, visible };
      });
      let onPlant = false;
      for (const [dx, dy] of [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6]]) {
        ndc.set(((x + dx) / w) * 2 - 1, -((y + dy) / h) * 2 + 1);
        ray.near = 0;
        ray.far = Infinity;
        ray.setFromCamera(ndc, camera);
        if (ray.intersectObjects(model.plant, false).length) {
          onPlant = true;
          break;
        }
      }
      return { cands, onPlant };
    },
    setFound(ids) {
      for (const [id, { s, kind }] of sprites) {
        const m = s.material as THREE.SpriteMaterial;
        const map = ids.includes(id) ? tex[kind].plain : tex[kind].hidden;
        if (m.map !== map) {
          m.map = map;
          m.needsUpdate = true;
        }
      }
    },
    camera: () => [camera.position.x, camera.position.y, camera.position.z],
    target: () => [tgt.x, tgt.y, tgt.z],
    dispose() {
      model.dispose();
      spriteMats.forEach((m) => m.dispose());
      for (const k of ['fly', 'ant'] as const) {
        tex[k].hidden.dispose();
        tex[k].plain.dispose();
      }
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
