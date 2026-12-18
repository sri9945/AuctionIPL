import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export type StudioModelSlot = 'auctioneer' | 'centerpiece' | 'stageProp';

export interface StudioSlotConfig {
  slot: StudioModelSlot;
  sourceType: 'procedural' | 'url' | 'file';
  url?: string;
  fileName?: string;
  scaleMultiplier: number;
  preferredClip?: string;
}

export type StudioSlotsState = Record<StudioModelSlot, StudioSlotConfig>;

export interface LoadedGltfAsset {
  slot: StudioModelSlot;
  group: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  clipNames: string[];
  actions: Record<string, THREE.AnimationAction>;
  activeClip: string | null;
  playClip: (name: string) => void;
  playByKeywords: (keywords: string[], loopOnce?: boolean) => boolean;
  dispose: () => void;
}

export const STUDIO_SLOT_DEFAULTS: Record<
  StudioModelSlot,
  { label: string; description: string; targetHeightMeters: number }
> = {
  auctioneer: {
    label: 'Auctioneer Avatar',
    description: 'Central podium host standing behind the marble lectern.',
    targetHeightMeters: 2.08,
  },
  centerpiece: {
    label: 'Stage Trophy / Mascot',
    description: 'Replaces the championship trophy cup atop the illuminated plinths.',
    targetHeightMeters: 0.92,
  },
  stageProp: {
    label: 'Broadcast Wing Prop',
    description: 'Mounted beside the stage analyst desk inside the wide camera shot.',
    targetHeightMeters: 1.45,
  },
};

export const DEFAULT_STUDIO_SLOTS: StudioSlotsState = {
  auctioneer: { slot: 'auctioneer', sourceType: 'procedural', scaleMultiplier: 1 },
  centerpiece: { slot: 'centerpiece', sourceType: 'procedural', scaleMultiplier: 1 },
  stageProp: { slot: 'stageProp', sourceType: 'procedural', scaleMultiplier: 1 },
};

const STUDIO_META_KEY = 'ipl_auction_3d_studio_slots_v1';
const IDB_NAME = 'ipl_auction_3d_assets_v1';
const IDB_STORE = 'glb_binaries';

THREE.Cache.enabled = true;

let sharedLoader: GLTFLoader | null = null;
let sharedDraco: DRACOLoader | null = null;

function getSharedGltfLoader(): GLTFLoader {
  if (sharedLoader) return sharedLoader;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);

  sharedDraco = new DRACOLoader();
  sharedDraco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
  loader.setDRACOLoader(sharedDraco);

  sharedLoader = loader;
  return loader;
}

export function loadStudioSlotsConfig(): StudioSlotsState {
  try {
    const raw = localStorage.getItem(STUDIO_META_KEY);
    if (!raw) return structuredClone(DEFAULT_STUDIO_SLOTS);
    const parsed = JSON.parse(raw) as Partial<StudioSlotsState>;
    return {
      auctioneer: { ...DEFAULT_STUDIO_SLOTS.auctioneer, ...(parsed.auctioneer || {}) },
      centerpiece: { ...DEFAULT_STUDIO_SLOTS.centerpiece, ...(parsed.centerpiece || {}) },
      stageProp: { ...DEFAULT_STUDIO_SLOTS.stageProp, ...(parsed.stageProp || {}) },
    };
  } catch {
    return structuredClone(DEFAULT_STUDIO_SLOTS);
  }
}

export function saveStudioSlotsConfig(state: StudioSlotsState): void {
  try {
    localStorage.setItem(STUDIO_META_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function openAssetDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveSlotBinary(slot: StudioModelSlot, buffer: ArrayBuffer): Promise<void> {
  const db = await openAssetDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(buffer, slot);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      resolve();
    }
  });
}

export async function loadSlotBinary(slot: StudioModelSlot): Promise<ArrayBuffer | null> {
  const db = await openAssetDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(slot);
      req.onsuccess = () => {
        db.close();
        resolve(req.result instanceof ArrayBuffer ? req.result : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      resolve(null);
    }
  });
}

export async function clearSlotBinary(slot: StudioModelSlot): Promise<void> {
  const db = await openAssetDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(slot);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      resolve();
    }
  });
}

function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (mat) {
      const mats = Array.isArray(mat) ? mat : [mat];
      for (const m of mats) {
        for (const val of Object.values(m)) {
          if (val && typeof val === 'object' && 'isTexture' in val) {
            (val as THREE.Texture).dispose();
          }
        }
        m.dispose();
      }
    }
  });
}

function upgradeModelMaterials(model: THREE.Object3D, isSoftwareGl: boolean, maxAniso: number): void {
  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = !isSoftwareGl;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m) continue;
      if ('envMapIntensity' in m) {
        (m as THREE.MeshStandardMaterial).envMapIntensity = 1.1;
      }
      const std = m as THREE.MeshStandardMaterial;
      if (std.map) {
        std.map.colorSpace = THREE.SRGBColorSpace;
        std.map.anisotropy = maxAniso;
        std.map.needsUpdate = true;
      }
      if (std.emissiveMap) {
        std.emissiveMap.colorSpace = THREE.SRGBColorSpace;
        std.emissiveMap.anisotropy = maxAniso;
        std.emissiveMap.needsUpdate = true;
      }
      m.needsUpdate = true;
    }
  });
}

function normalizeAndGroundModel(
  model: THREE.Object3D,
  targetHeightMeters: number,
  scaleMultiplier: number
): THREE.Group {
  const wrapper = new THREE.Group();
  model.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const safeHeight = Math.max(size.y, size.x * 0.6, size.z * 0.6, 0.01);
  const finalScale = (targetHeightMeters * Math.max(0.25, Math.min(3, scaleMultiplier))) / safeHeight;

  model.scale.multiplyScalar(finalScale);
  model.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(model);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);

  // Center X/Z at origin and ground min.y flush at y = 0
  model.position.x -= scaledCenter.x;
  model.position.z -= scaledCenter.z;
  model.position.y -= scaledBox.min.y;

  wrapper.add(model);
  return wrapper;
}

export async function loadGltfForSlot(params: {
  config: StudioSlotConfig;
  isSoftwareGl: boolean;
  maxAniso: number;
  signal?: AbortSignal;
}): Promise<LoadedGltfAsset | null> {
  const { config, isSoftwareGl, maxAniso, signal } = params;
  if (config.sourceType === 'procedural') return null;

  const loader = getSharedGltfLoader();
  let gltf: GLTF;

  if (config.sourceType === 'file') {
    const buffer = await loadSlotBinary(config.slot);
    if (!buffer || signal?.aborted) return null;
    gltf = await loader.parseAsync(buffer, '');
  } else {
    const url = config.url?.trim();
    if (!url) return null;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort);
    try {
      const resp = await fetch(url, { signal: controller.signal });
      if (!resp.ok) {
        throw new Error(`Model fetch returned HTTP ${resp.status}`);
      }
      const buffer = await resp.arrayBuffer();
      if (signal?.aborted) return null;
      gltf = await loader.parseAsync(buffer, '');
    } finally {
      window.clearTimeout(timeout);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  if (signal?.aborted) {
    disposeObjectTree(gltf.scene);
    return null;
  }

  const slotMeta = STUDIO_SLOT_DEFAULTS[config.slot];
  upgradeModelMaterials(gltf.scene, isSoftwareGl, maxAniso);
  const group = normalizeAndGroundModel(
    gltf.scene,
    slotMeta.targetHeightMeters,
    config.scaleMultiplier || 1
  );

  let mixer: THREE.AnimationMixer | null = null;
  const actions: Record<string, THREE.AnimationAction> = {};
  const clipNames: string[] = [];
  let activeClip: string | null = null;

  if (gltf.animations && gltf.animations.length > 0) {
    mixer = new THREE.AnimationMixer(gltf.scene);
    for (const clip of gltf.animations) {
      clip.optimize();
      clipNames.push(clip.name);
      actions[clip.name] = mixer.clipAction(clip);
    }

    const preferred =
      (config.preferredClip && actions[config.preferredClip] ? config.preferredClip : null) ||
      clipNames.find((n) => /idle|stand|breath|talk/i.test(n)) ||
      clipNames[0];

    if (preferred && actions[preferred]) {
      actions[preferred].reset().play();
      activeClip = preferred;
    }
  }

  const playClip = (name: string) => {
    if (!actions[name] || activeClip === name) return;
    const prev = activeClip ? actions[activeClip] : null;
    const next = actions[name];
    next.reset().setEffectiveWeight(1).play();
    if (prev && prev !== next) {
      prev.crossFadeTo(next, 0.35, true);
    }
    activeClip = name;
  };

  const playByKeywords = (keywords: string[], loopOnce = false): boolean => {
    if (!mixer || clipNames.length === 0) return false;
    const matched = clipNames.find((n) =>
      keywords.some((kw) => n.toLowerCase().includes(kw.toLowerCase()))
    );
    if (!matched || !actions[matched]) return false;
    const act = actions[matched];
    if (loopOnce) {
      act.loop = THREE.LoopOnce;
      act.clampWhenFinished = true;
    } else {
      act.loop = THREE.LoopRepeat;
    }
    playClip(matched);
    return true;
  };

  const dispose = () => {
    if (mixer) {
      mixer.stopAllAction();
      mixer.uncacheRoot(gltf.scene);
    }
    disposeObjectTree(group);
  };

  return {
    slot: config.slot,
    group,
    mixer,
    clipNames,
    actions,
    activeClip,
    playClip,
    playByKeywords,
    dispose,
  };
}
