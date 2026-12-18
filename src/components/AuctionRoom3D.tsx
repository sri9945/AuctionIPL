import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FRANCHISES, TEAM_IDS } from '../data/teams';
import {
  LoadedGltfAsset,
  loadGltfForSlot,
  StudioModelSlot,
  StudioSlotsState,
} from '../three/gltfAssetLoader';
import { AuctionPlayer, AuctionRoomDoc, TeamId } from '../types/auction';
import { getTeamCounts } from '../utils/auctionEngine';
import { formatCurrency, roleFullLabel } from '../utils/formatters';
import { getPlayerInitials, getPlayerPhotoUrl } from '../utils/photoResolver';

export type CameraPreset = 'broadcast' | 'table' | 'stage' | 'wide' | 'arc';

interface AuctionRoom3DProps {
  room: AuctionRoomDoc;
  player: AuctionPlayer;
  myTeamId: TeamId | '';
  inspectedTeamId: TeamId | null;
  remainingMs: number;
  cameraPreset: CameraPreset;
  presetTriggerSeq: number;
  studioSlots?: StudioSlotsState;
  onSlotAnimationsDetected?: (slot: StudioModelSlot, clipNames: string[]) => void;
  onSlotLoadError?: (slot: StudioModelSlot, message: string) => void;
  onSelectTeamDesk: (teamId: TeamId) => void;
}

interface DeskEntry {
  teamId: TeamId;
  theta: number;
  group: THREE.Group;
  leadBidderRoot: THREE.Group;
  shoulderPivot: THREE.Group;
  elbowPivot: THREE.Group;
  screenCanvas: HTMLCanvasElement;
  screenTex: THREE.CanvasTexture;
  glowRingMat: THREE.MeshBasicMaterial;
  beamMat: THREE.MeshBasicMaterial;
  worldPos: THREE.Vector3;
  camFocusPos: THREE.Vector3;
  camLookPos: THREE.Vector3;
  shoulderAngle: number;
  shoulderVel: number;
  elbowAngle: number;
  lastSignature: string;
}

// Reusable module-scope math objects (zero GC inside animation loop)
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _dummyObj = new THREE.Object3D();
const _tmpColor = new THREE.Color();
const _goldHexColor = new THREE.Color('#F5C451');
const _primaryConfettiColor = new THREE.Color('#0B3B8C');
const _accentConfettiColor = new THREE.Color('#FFFFFF');

const PRESET_VIEWS: Record<
  'stage' | 'wide' | 'arc',
  { pos: [number, number, number]; look: [number, number, number] }
> = {
  stage: { pos: [0, 2.75, 6.25], look: [0, 2.25, -2.3] },
  wide: { pos: [0, 8.2, 18.8], look: [0, 1.5, -0.8] },
  arc: { pos: [0, 14.8, 12.2], look: [0, 0.5, 0.5] },
};

function computeAdaptiveFov(aspect: number): number {
  if (!Number.isFinite(aspect) || aspect <= 0) return 44;
  if (aspect >= 1.15) return 44;
  return Math.min(62, Math.max(44, 44 + (1.15 - aspect) * 24));
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

type GenderMode = 'male' | 'female';
type HairStyleMode = 'male_short' | 'male_parted' | 'female_waves' | 'female_bun' | 'female_bob';

function createProceduralFaceTexture(opts: {
  gender: GenderMode;
  skinHex: string;
  hairHex: string;
  beard: 'clean' | 'stubble' | 'full';
  glasses: boolean;
  lipHex?: string;
}): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = opts.skinHex;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle cheekbone & jaw contour shading
  const shade = ctx.createRadialGradient(128, 126, 24, 128, 134, 112);
  shade.addColorStop(0, 'rgba(255,255,255,0.14)');
  shade.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 256, 256);

  // Upper hairline band
  ctx.fillStyle = opts.hairHex;
  ctx.fillRect(0, 0, 256, opts.gender === 'female' ? 58 : 62);

  const cx = 128;

  if (opts.gender === 'female') {
    // Soft blush warmth on cheeks
    [-34, 34].forEach((bx) => {
      const blush = ctx.createRadialGradient(cx + bx, 146, 2, cx + bx, 146, 20);
      blush.addColorStop(0, 'rgba(225, 110, 120, 0.24)');
      blush.addColorStop(1, 'rgba(225, 110, 120, 0)');
      ctx.fillStyle = blush;
      ctx.beginPath();
      ctx.arc(cx + bx, 146, 20, 0, Math.PI * 2);
      ctx.fill();
    });

    // Delicate arched female eyebrows
    ctx.strokeStyle = opts.hairHex;
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 38, 103);
    ctx.quadraticCurveTo(cx - 24, 94, cx - 11, 101);
    ctx.moveTo(cx + 11, 101);
    ctx.quadraticCurveTo(cx + 24, 94, cx + 38, 103);
    ctx.stroke();

    // Almond eyes with subtle upper lash wing & warm iris
    [-23, 23].forEach((ox) => {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(cx + ox, 118, 11.5, 6.8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#2B1F1A';
      ctx.beginPath();
      ctx.arc(cx + ox, 118, 5.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(cx + ox + 1.6, 116.4, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Eyeliner & subtle outer lash flick
      ctx.strokeStyle = '#18181B';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(cx + ox - 12, 117);
      ctx.quadraticCurveTo(cx + ox, 109, cx + ox + (ox < 0 ? 11 : 14), 115);
      ctx.stroke();
    });
  } else {
    // Structured male eyebrows
    ctx.strokeStyle = opts.hairHex;
    ctx.lineWidth = 6.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 38, 102);
    ctx.quadraticCurveTo(cx - 24, 96, cx - 11, 102);
    ctx.moveTo(cx + 11, 102);
    ctx.quadraticCurveTo(cx + 24, 96, cx + 38, 102);
    ctx.stroke();

    // Male sclera & iris eyes
    [-24, 24].forEach((ox) => {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(cx + ox, 118, 10.5, 6.4, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#1E1B18';
      ctx.beginPath();
      ctx.arc(cx + ox, 118, 4.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(cx + ox + 1.7, 116.5, 1.7, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Optional slim eyeglasses
  if (opts.glasses) {
    ctx.strokeStyle = opts.gender === 'female' ? '#78350F' : '#1E293B';
    ctx.lineWidth = 2.8;
    drawRoundRect(ctx, cx - 40, 107, 32, 22, opts.gender === 'female' ? 8 : 5);
    ctx.stroke();
    drawRoundRect(ctx, cx + 8, 107, 32, 22, opts.gender === 'female' ? 8 : 5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 8, 116);
    ctx.lineTo(cx + 8, 116);
    ctx.stroke();
  }

  // Nose bridge shading
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.beginPath();
  ctx.ellipse(cx, 141, 6, 10.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Male facial hair only when gender === 'male'
  if (opts.gender === 'male') {
    if (opts.beard === 'full') {
      ctx.fillStyle = opts.hairHex;
      ctx.globalAlpha = 0.88;
      ctx.beginPath();
      ctx.moveTo(cx - 46, 146);
      ctx.quadraticCurveTo(cx - 44, 206, cx, 214);
      ctx.quadraticCurveTo(cx + 44, 206, cx + 46, 146);
      ctx.quadraticCurveTo(cx, 165, cx - 46, 146);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (opts.beard === 'stubble') {
      ctx.fillStyle = opts.hairHex;
      ctx.globalAlpha = 0.24;
      ctx.beginPath();
      ctx.arc(cx, 168, 40, 0.15, Math.PI - 0.15);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  // Natural Lips / Smile
  if (opts.gender === 'female') {
    const lip = opts.lipHex || '#B94A5C';
    ctx.fillStyle = lip;
    ctx.beginPath();
    ctx.moveTo(cx - 17, 168);
    ctx.quadraticCurveTo(cx - 7, 162, cx, 165);
    ctx.quadraticCurveTo(cx + 7, 162, cx + 17, 168);
    ctx.quadraticCurveTo(cx, 180, cx - 17, 168);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 11, 169);
    ctx.quadraticCurveTo(cx, 173, cx + 11, 169);
    ctx.stroke();
  } else {
    ctx.strokeStyle = opts.beard === 'full' ? '#E2A993' : '#8A4B38';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(cx - 15, 168);
    ctx.quadraticCurveTo(cx, 177, cx + 15, 168);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPaddleTexture(teamShort: string, primaryHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, 256, 256);

  // Concentric gold auction rim inside paddle face
  ctx.strokeStyle = '#F5C451';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(128, 128, 110, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.arc(128, 128, 86, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 72px Outfit, sans-serif';
  ctx.fillText(teamShort, 128, 122);

  ctx.fillStyle = '#F5C451';
  ctx.font = '700 22px Outfit, sans-serif';
  ctx.fillText('BID', 128, 174);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const AuctionRoom3D: React.FC<AuctionRoom3DProps> = ({
  room,
  player,
  myTeamId,
  inspectedTeamId,
  remainingMs,
  cameraPreset,
  presetTriggerSeq,
  studioSlots,
  onSlotAnimationsDetected,
  onSlotLoadError,
  onSelectTeamDesk,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);

  const stateRef = useRef({
    room,
    player,
    myTeamId,
    inspectedTeamId,
    remainingMs,
    cameraPreset,
  });
  stateRef.current = { room, player, myTeamId, inspectedTeamId, remainingMs, cameraPreset };

  const callbacksRef = useRef({
    onSelectTeamDesk,
    onSlotAnimationsDetected,
    onSlotLoadError,
  });
  callbacksRef.current = {
    onSelectTeamDesk,
    onSlotAnimationsDetected,
    onSlotLoadError,
  };

  const studioSlotSyncRef = useRef<(nextSlots?: StudioSlotsState) => void>(() => {});
  const latestSlotsRef = useRef<StudioSlotsState | undefined>(studioSlots);
  latestSlotsRef.current = studioSlots;

  const loadedImgRef = useRef<{ url: string; img: HTMLImageElement | null }>({
    url: '',
    img: null,
  });

  const boardRedrawTriggerRef = useRef<() => void>(() => {});
  const cameraFollowActiveRef = useRef<boolean>(true);
  const snapCameraNextRef = useRef<boolean>(true);
  const focusTeamGoalRef = useRef<TeamId | null>(null);
  const lastFollowedBidSeqRef = useRef<number>(-1);
  const lastBroadcastPhaseRef = useRef<string>('');
  const broadcastShotModeRef = useRef<'table' | 'stage'>('stage');

  // Trigger camera transition whenever preset button is pressed
  useEffect(() => {
    if (presetTriggerSeq > 0) {
      focusTeamGoalRef.current = null;
      broadcastShotModeRef.current = cameraPreset === 'stage' ? 'stage' : 'table';
      cameraFollowActiveRef.current = true;
      snapCameraNextRef.current = true;
    }
  }, [presetTriggerSeq, cameraPreset]);

  // Smoothly focus camera when a user clicks a specific team's 3D table
  useEffect(() => {
    if (inspectedTeamId) {
      focusTeamGoalRef.current = inspectedTeamId;
      cameraFollowActiveRef.current = true;
      snapCameraNextRef.current = true;
    }
  }, [inspectedTeamId]);

  // RC20 TV Broadcast Camera Director:
  // - Cuts cleanly to across-the-table close-ups when bids come in
  // - Cuts back to the Stage Master (Auctioneer + Co-Host + Board) on new lot / every 4th bid / Sold & Unsold
  useEffect(() => {
    if (cameraPreset !== 'broadcast' && cameraPreset !== 'table') return;

    if (room.phase !== lastBroadcastPhaseRef.current) {
      lastBroadcastPhaseRef.current = room.phase;
      if (room.phase === 'sold_banner' || room.phase === 'unsold_banner') {
        if (cameraPreset === 'broadcast') {
          broadcastShotModeRef.current = 'stage';
          cameraFollowActiveRef.current = true;
          snapCameraNextRef.current = true;
        }
      } else if (room.phase === 'bidding' && !room.highestBidderTeamId) {
        broadcastShotModeRef.current = cameraPreset === 'table' ? 'table' : 'stage';
        if (!focusTeamGoalRef.current) {
          cameraFollowActiveRef.current = true;
          snapCameraNextRef.current = true;
        }
      }
    }

    if (room.phase === 'bidding' && room.highestBidderTeamId) {
      if (room.bidSeq !== lastFollowedBidSeqRef.current) {
        lastFollowedBidSeqRef.current = room.bidSeq;
        if (cameraPreset === 'broadcast') {
          broadcastShotModeRef.current = room.bidSeq % 4 === 3 ? 'stage' : 'table';
        } else {
          broadcastShotModeRef.current = 'table';
        }
        if (!focusTeamGoalRef.current) {
          cameraFollowActiveRef.current = true;
          snapCameraNextRef.current = true;
        }
      }
    }
  }, [cameraPreset, room.bidSeq, room.phase, room.highestBidderTeamId]);

  // Preload player photo cleanly for 3D Jumbotron texture
  useEffect(() => {
    const url = getPlayerPhotoUrl(player.id);
    if (!url) {
      loadedImgRef.current = { url: '', img: null };
      boardRedrawTriggerRef.current();
      return;
    }
    if (loadedImgRef.current.url === url && loadedImgRef.current.img) {
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (!cancelled) {
        loadedImgRef.current = { url, img };
        boardRedrawTriggerRef.current();
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        loadedImgRef.current = { url, img: null };
        boardRedrawTriggerRef.current();
      }
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
  }, [player.id]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || window.innerWidth || 1280;
    const height = container.clientHeight || window.innerHeight || 720;
    let viewportAspect = width / height;
    let prevIsPortrait = width < height;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }
    renderer.setSize(width, height, false);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    let contextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
      setWebglError(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // 1. Scene, Environment Reflection & Rich Radiant Stadium-Hall Atmosphere
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x091e4a);
    scene.fog = new THREE.FogExp2(0x091e4a, 0.0085);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(computeAdaptiveFov(viewportAspect), viewportAspect, 0.1, 140);
    camera.position.set(...PRESET_VIEWS.stage.pos);

    // Full free 360° orbit, zoom & pan ("scalene" multi-axis unrestricted inspection)
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...PRESET_VIEWS.stage.look);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.minPolarAngle = 0.03; // Top-down bird's-eye unlocked
    controls.maxPolarAngle = Math.PI * 0.495; // Down to tabletop angle without clipping floor
    controls.minAzimuthAngle = -Infinity; // Full 360° horizontal orbit
    controls.maxAzimuthAngle = Infinity;
    controls.enablePan = true; // Right-drag / 2-finger pan anywhere in arena
    controls.screenSpacePanning = false;
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 1.15;
    controls.panSpeed = 0.85;
    controls.minDistance = 1.75; // Intimate table-level inspection of faces, flags, laptops & paddles
    controls.maxDistance = 30;
    controls.update();

    const onControlStart = () => {
      cameraFollowActiveRef.current = false;
    };
    controls.addEventListener('start', onControlStart);

    // 2. Balanced Studio Lighting Rig (bright key, radiant hemisphere fill, warm stage & rim)
    const hemi = new THREE.HemisphereLight(0xc2dcff, 0x10285a, 1.2);
    hemi.position.set(0, 22, 0);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4de, 2.35);
    keyLight.position.set(9, 17, 13);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 45;
    const d = 17;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x5b9dff, 1.18);
    rimLight.position.set(-12, 10, -14);
    scene.add(rimLight);

    const stageSpot = new THREE.SpotLight(0xffe7b8, 28, 30, Math.PI / 3.8, 0.45, 1.2);
    stageSpot.position.set(0, 8.6, 2.8);
    stageSpot.target.position.set(0, 1.2, -1.8);
    scene.add(stageSpot);
    scene.add(stageSpot.target);

    const disposables: { dispose: () => void }[] = [envTex];
    const track = <T extends { dispose: () => void }>(res: T): T => {
      disposables.push(res);
      return res;
    };

    // Calibrated AutoCAD/Studio PBR Materials
    const whiteMarbleMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xf8fafc,
        roughness: 0.14,
        metalness: 0.06,
        clearcoat: 0.55,
      })
    );
    const royalBlueMat = track(
      new THREE.MeshStandardMaterial({ color: 0x0b3b8c, roughness: 0.42, metalness: 0.2 })
    );
    const navyLacquerMat = track(
      new THREE.MeshStandardMaterial({ color: 0x0a2150, roughness: 0.24, metalness: 0.34 })
    );
    const brushedGoldMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xd4af37,
        roughness: 0.16,
        metalness: 0.94,
        anisotropy: 0.75,
        clearcoat: 0.4,
      })
    );
    const chromeMat = track(
      new THREE.MeshStandardMaterial({ color: 0xdbe3ee, roughness: 0.15, metalness: 0.96 })
    );
    const darkMetalMat = track(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.32, metalness: 0.88 })
    );
    const woodMat = track(
      new THREE.MeshStandardMaterial({ color: 0x5c2d16, roughness: 0.32, metalness: 0.05 })
    );
    const shirtMat = track(
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72, metalness: 0.02 })
    );
    const glassMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xdff2fe,
        roughness: 0.06,
        metalness: 0,
        transmission: isSoftwareGl ? 0 : 0.88,
        transparent: true,
        opacity: isSoftwareGl ? 0.42 : 1,
        ior: 1.52,
      })
    );
    const ledGoldMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xf5c451,
        emissive: 0xd4af37,
        emissiveIntensity: 0.8,
        metalness: 0.7,
        roughness: 0.25,
      })
    );

    // 3. Auditorium Floor, Radial Carpet & Tiered Staggered Amphitheater Terrace
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 1024;
    floorCanvas.height = 1024;
    const fCtx = floorCanvas.getContext('2d')!;
    const grad = fCtx.createRadialGradient(512, 512, 30, 512, 512, 512);
    grad.addColorStop(0, '#0E3987');
    grad.addColorStop(0.55, '#082357');
    grad.addColorStop(1, '#051537');
    fCtx.fillStyle = grad;
    fCtx.fillRect(0, 0, 1024, 1024);

    fCtx.strokeStyle = 'rgba(212, 175, 55, 0.3)';
    fCtx.lineWidth = 4;
    [150, 260, 385, 485].forEach((rad) => {
      fCtx.beginPath();
      fCtx.arc(512, 512, rad, 0, Math.PI * 2);
      fCtx.stroke();
    });
    fCtx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    fCtx.lineWidth = 2;
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      fCtx.beginPath();
      fCtx.moveTo(512 + Math.cos(a) * 120, 512 + Math.sin(a) * 120);
      fCtx.lineTo(512 + Math.cos(a) * 490, 512 + Math.sin(a) * 490);
      fCtx.stroke();
    }

    const floorTex = track(new THREE.CanvasTexture(floorCanvas));
    floorTex.colorSpace = THREE.SRGBColorSpace;
    floorTex.anisotropy = maxAniso;

    const marbleFloor = new THREE.Mesh(
      track(new THREE.CylinderGeometry(32, 32, 0.24, 64)),
      track(
        new THREE.MeshPhysicalMaterial({
          color: 0x06173a,
          roughness: 0.16,
          metalness: 0.28,
          clearcoat: 0.75,
          clearcoatRoughness: 0.14,
          reflectivity: 0.9,
        })
      )
    );
    marbleFloor.position.y = -0.12;
    marbleFloor.receiveShadow = true;
    scene.add(marbleFloor);

    const floorGoldRim = new THREE.Mesh(
      track(new THREE.TorusGeometry(13.66, 0.045, 10, 80)),
      brushedGoldMat
    );
    floorGoldRim.rotation.x = Math.PI / 2;
    floorGoldRim.position.y = 0.04;
    scene.add(floorGoldRim);

    const stageCarpet = new THREE.Mesh(
      track(new THREE.CylinderGeometry(13.6, 13.6, 0.04, 64)),
      track(
        new THREE.MeshStandardMaterial({
          map: floorTex,
          roughness: 0.72,
          metalness: 0.05,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      )
    );
    stageCarpet.position.y = 0.02;
    stageCarpet.receiveShadow = true;
    scene.add(stageCarpet);

    // Tiered Amphitheater Riser Ring for Row 2 Franchise Tables (y = 0.62)
    // Radial stepped arc around z = -2.0 from radius 8.9 to 13.8
    const tierShape = new THREE.Shape();
    const tInner = 9.0;
    const tOuter = 13.5;
    const tAngMin = -Math.PI * 0.62;
    const tAngMax = Math.PI * 0.62;
    tierShape.absarc(0, 0, tOuter, Math.PI / 2 - tAngMax, Math.PI / 2 - tAngMin, false);
    tierShape.absarc(0, 0, tInner, Math.PI / 2 - tAngMin, Math.PI / 2 - tAngMax, true);
    tierShape.closePath();

    const tierGeo = track(
      new THREE.ExtrudeGeometry(tierShape, {
        depth: 0.56,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.03,
        curveSegments: 48,
      })
    );
    tierGeo.rotateX(-Math.PI / 2);
    const tierDeck = new THREE.Mesh(tierGeo, navyLacquerMat);
    tierDeck.position.set(0, 0.04, -2.0);
    tierDeck.receiveShadow = true;
    scene.add(tierDeck);

    // Recessed gold LED edge strip along Tier 2 curved step
    const tierLedCurvePts: THREE.Vector3[] = [];
    for (let i = 0; i <= 48; i++) {
      const a = tAngMin + (i / 48) * (tAngMax - tAngMin);
      tierLedCurvePts.push(new THREE.Vector3(Math.sin(a) * 8.98, 0.62, Math.cos(a) * 8.98 - 2.0));
    }
    const tierLedGeo = track(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tierLedCurvePts), 64, 0.035, 8, false)
    );
    scene.add(new THREE.Mesh(tierLedGeo, ledGoldMat));

    // Auditorium Outer Enclosure: Curved Acoustic Wall + Illuminated Gold Wall Arches + Pennant Banners
    const wallMesh = new THREE.Mesh(
      track(new THREE.CylinderGeometry(18.5, 18.5, 10.4, 64, 1, true)),
      track(
        new THREE.MeshStandardMaterial({
          color: 0x092154,
          roughness: 0.58,
          metalness: 0.22,
          side: THREE.BackSide,
        })
      )
    );
    wallMesh.position.y = 5.2;
    scene.add(wallMesh);

    const louverCount = 36;
    const louverGeo = track(new THREE.BoxGeometry(0.18, 9.2, 0.34));
    const louverInst = new THREE.InstancedMesh(louverGeo, brushedGoldMat, louverCount);
    for (let i = 0; i < louverCount; i++) {
      const a = (i / louverCount) * Math.PI * 2;
      _dummyObj.position.set(Math.sin(a) * 17.8, 4.6, Math.cos(a) * 17.8);
      _dummyObj.lookAt(0, 4.6, 0);
      _dummyObj.scale.set(1, 1, 1);
      _dummyObj.updateMatrix();
      louverInst.setMatrixAt(i, _dummyObj.matrix);
    }
    louverInst.computeBoundingSphere();
    scene.add(louverInst);

    // 12 Illuminated Gold Architectural Wall Arches around Perimeter
    const archGlowMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x60a5fa,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
      })
    );
    const archTrimGeo = track(new THREE.TorusGeometry(1.55, 0.06, 8, 28, Math.PI));
    const archPanelGeo = track(new THREE.PlaneGeometry(3.0, 5.2));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const archGrp = new THREE.Group();
      archGrp.position.set(Math.sin(a) * 17.65, 3.0, Math.cos(a) * 17.65);
      archGrp.lookAt(0, 3.0, 0);

      const panel = new THREE.Mesh(archPanelGeo, archGlowMat);
      archGrp.add(panel);

      const crown = new THREE.Mesh(archTrimGeo, ledGoldMat);
      crown.position.y = 2.6;
      archGrp.add(crown);

      [-1.55, 1.55].forEach((px) => {
        const pilaster = new THREE.Mesh(
          track(new THREE.BoxGeometry(0.12, 5.2, 0.14)),
          brushedGoldMat
        );
        pilaster.position.set(px, 0, 0.04);
        archGrp.add(pilaster);
      });

      scene.add(archGrp);
    }

    // Grand Overhead Curved LED Fascia Ribbon ("TATA IPL 2025 · MEGA AUCTION ARENA · LIVE BIDDING")
    const fasciaCanvas = document.createElement('canvas');
    fasciaCanvas.width = 2048;
    fasciaCanvas.height = 192;
    const fsCtx = fasciaCanvas.getContext('2d')!;
    const fsGrad = fsCtx.createLinearGradient(0, 0, 2048, 0);
    fsGrad.addColorStop(0, '#071D49');
    fsGrad.addColorStop(0.5, '#0F43A3');
    fsGrad.addColorStop(1, '#071D49');
    fsCtx.fillStyle = fsGrad;
    fsCtx.fillRect(0, 0, 2048, 192);
    fsCtx.fillStyle = '#D4AF37';
    fsCtx.fillRect(0, 0, 2048, 14);
    fsCtx.fillRect(0, 178, 2048, 14);
    fsCtx.textAlign = 'center';
    fsCtx.textBaseline = 'middle';
    fsCtx.font = '800 40px Outfit, sans-serif';
    for (let rep = 0; rep < 2; rep++) {
      const cxOff = 512 + rep * 1024;
      fsCtx.fillStyle = '#F5C451';
      fsCtx.fillText('★   TATA IPL 2025   ·   MEGA AUCTION ARENA   ★', cxOff, 98);
    }
    const fasciaTex = track(new THREE.CanvasTexture(fasciaCanvas));
    fasciaTex.colorSpace = THREE.SRGBColorSpace;
    fasciaTex.anisotropy = maxAniso;
    fasciaTex.wrapS = THREE.RepeatWrapping;
    // Negative X repeat un-mirrors CanvasTexture on THREE.BackSide interior cylinder walls
    fasciaTex.repeat.set(-2, 1);
    fasciaTex.offset.set(1, 0);

    const fasciaRing = new THREE.Mesh(
      track(new THREE.CylinderGeometry(12.2, 12.2, 1.18, 64, 1, true)),
      track(
        new THREE.MeshBasicMaterial({
          map: fasciaTex,
          side: THREE.BackSide,
        })
      )
    );
    fasciaRing.position.set(0, 6.45, -1.0);
    scene.add(fasciaRing);

    // 10 Hanging Gold-Trimmed Franchise Pennant Banners Around Upper Arena Ring
    const bannerGeo = track(new THREE.PlaneGeometry(1.45, 2.25));
    const bannerFrameGeo = track(new THREE.BoxGeometry(1.56, 2.36, 0.05));
    TEAM_IDS.forEach((tid, idx) => {
      const f = FRANCHISES[tid];
      const bc = document.createElement('canvas');
      bc.width = 256;
      bc.height = 384;
      const bCtx = bc.getContext('2d')!;
      bCtx.fillStyle = f.primaryColor;
      bCtx.fillRect(0, 0, 256, 384);
      bCtx.fillStyle = 'rgba(0,0,0,0.22)';
      bCtx.fillRect(0, 225, 256, 159);
      bCtx.strokeStyle = '#F5C451';
      bCtx.lineWidth = 14;
      bCtx.strokeRect(10, 10, 236, 364);
      bCtx.fillStyle = '#FFFFFF';
      bCtx.textAlign = 'center';
      bCtx.textBaseline = 'middle';
      bCtx.font = '800 84px Outfit, sans-serif';
      bCtx.fillText(f.shortName, 128, 152);
      bCtx.fillStyle = '#FDE68A';
      bCtx.font = '700 22px Outfit, sans-serif';
      bCtx.fillText(f.city.toUpperCase(), 128, 286);
      bCtx.fillStyle = '#FFFFFF';
      bCtx.font = '700 18px Outfit, sans-serif';
      bCtx.fillText('FRANCHISE', 128, 326);

      const bTex = track(new THREE.CanvasTexture(bc));
      bTex.colorSpace = THREE.SRGBColorSpace;
      bTex.anisotropy = maxAniso;

      const ang = -Math.PI * 0.64 + (idx / 9) * Math.PI * 1.28;
      const bGrp = new THREE.Group();
      bGrp.position.set(Math.sin(ang) * 14.8, 5.45, Math.cos(ang) * 14.8 - 1.4);
      bGrp.lookAt(0, 4.2, -1.6);

      const bFrame = new THREE.Mesh(bannerFrameGeo, brushedGoldMat);
      bGrp.add(bFrame);
      const bFront = new THREE.Mesh(
        bannerGeo,
        track(new THREE.MeshBasicMaterial({ map: bTex }))
      );
      bFront.position.z = 0.032;
      bGrp.add(bFront);
      scene.add(bGrp);
    });

    // Royal-Blue & Gold Ceremonial Carpeted Center Aisle Runner from Dais to Front Row
    const aisleRunner = new THREE.Mesh(
      track(new THREE.BoxGeometry(2.35, 0.035, 8.6)),
      track(new THREE.MeshStandardMaterial({ color: 0x103c94, roughness: 0.78 }))
    );
    aisleRunner.position.set(0, 0.035, 3.6);
    aisleRunner.receiveShadow = true;
    scene.add(aisleRunner);

    [-1.22, 1.22].forEach((ax) => {
      const edgeTrim = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.11, 0.042, 8.6)),
        brushedGoldMat
      );
      edgeTrim.position.set(ax, 0.038, 3.6);
      scene.add(edgeTrim);
    });

    // Twin Illuminated IPL Championship Trophy Plinths Flanking the Dais
    const trophyCups: THREE.Mesh[] = [];
    const proceduralTrophyPlinths: THREE.Group[] = [];
    const trophyCustomMountGroups: THREE.Group[] = [];
    const trophyProfile = [
      new THREE.Vector2(0.0, 0),
      new THREE.Vector2(0.19, 0),
      new THREE.Vector2(0.16, 0.07),
      new THREE.Vector2(0.06, 0.14),
      new THREE.Vector2(0.045, 0.34),
      new THREE.Vector2(0.16, 0.56),
      new THREE.Vector2(0.24, 0.78),
      new THREE.Vector2(0.21, 0.8),
      new THREE.Vector2(0.0, 0.62),
    ];
    const trophyCupGeo = track(new THREE.LatheGeometry(trophyProfile, 28));
    [-3.7, 3.7].forEach((tx) => {
      const plinth = new THREE.Group();
      plinth.position.set(tx, 0.04, -2.05);

      const pedestal = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.38, 0.44, 1.15, 24)),
        whiteMarbleMat
      );
      pedestal.position.y = 0.575;
      pedestal.castShadow = true;
      pedestal.receiveShadow = true;
      plinth.add(pedestal);

      const collar = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 24)),
        brushedGoldMat
      );
      collar.position.y = 1.16;
      plinth.add(collar);

      const cup = new THREE.Mesh(trophyCupGeo, brushedGoldMat);
      cup.position.y = 1.19;
      cup.castShadow = true;
      trophyCups.push(cup);
      plinth.add(cup);

      const customMount = new THREE.Group();
      customMount.position.y = 1.19;
      trophyCustomMountGroups.push(customMount);
      plinth.add(customMount);

      const auraRing = new THREE.Mesh(
        track(new THREE.RingGeometry(0.45, 0.62, 28)),
        ledGoldMat
      );
      auraRing.rotation.x = -Math.PI / 2;
      auraRing.position.y = 0.015;
      plinth.add(auraRing);

      proceduralTrophyPlinths.push(plinth);
      scene.add(plinth);
    });

    // VIP Press & Hospitality Gallery behind Tier 2 (36 seats)
    const vipCount = 36;
    const vipSeatGeo = track(new THREE.BoxGeometry(0.42, 0.56, 0.38));
    const vipSeatMat = track(new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.68 }));
    const vipInst = new THREE.InstancedMesh(vipSeatGeo, vipSeatMat, vipCount);
    for (let i = 0; i < vipCount; i++) {
      const a = -Math.PI * 0.68 + (i / (vipCount - 1)) * Math.PI * 1.36;
      _dummyObj.position.set(Math.sin(a) * 14.9, 0.34, Math.cos(a) * 14.9 - 1.0);
      _dummyObj.lookAt(0, 0.34, -2.0);
      _dummyObj.scale.set(1, 1, 1);
      _dummyObj.updateMatrix();
      vipInst.setMatrixAt(i, _dummyObj.matrix);
    }
    vipInst.computeBoundingSphere();
    scene.add(vipInst);

    // AutoCAD Space-Frame Overhead Broadcast Lighting Truss + Warren Struts + 12 Spot Cans + Volumetric Beams
    const trussGroup = new THREE.Group();
    trussGroup.position.set(0, 7.2, -0.5);
    scene.add(trussGroup);

    const upperChord = new THREE.Mesh(
      track(new THREE.TorusGeometry(8.2, 0.08, 12, 64)),
      chromeMat
    );
    upperChord.rotation.x = Math.PI / 2;
    upperChord.position.y = 0.42;
    trussGroup.add(upperChord);

    const lowerChord = new THREE.Mesh(
      track(new THREE.TorusGeometry(8.2, 0.08, 12, 64)),
      darkMetalMat
    );
    lowerChord.rotation.x = Math.PI / 2;
    trussGroup.add(lowerChord);

    const trussGoldNeon = new THREE.Mesh(
      track(new THREE.TorusGeometry(7.92, 0.04, 10, 64)),
      ledGoldMat
    );
    trussGoldNeon.rotation.x = Math.PI / 2;
    trussGoldNeon.position.y = -0.14;
    trussGroup.add(trussGoldNeon);

    // 32 Instanced Diagonal Warren-Truss Web Struts
    const strutCount = 32;
    const strutGeo = track(new THREE.CylinderGeometry(0.025, 0.025, 0.72, 6));
    const strutInst = new THREE.InstancedMesh(strutGeo, chromeMat, strutCount);
    for (let i = 0; i < strutCount; i++) {
      const a = (i / strutCount) * Math.PI * 2;
      _dummyObj.position.set(Math.cos(a) * 8.2, 0.21, Math.sin(a) * 8.2);
      _dummyObj.rotation.set(0, -a, i % 2 === 0 ? 0.55 : -0.55);
      _dummyObj.scale.set(1, 1, 1);
      _dummyObj.updateMatrix();
      strutInst.setMatrixAt(i, _dummyObj.matrix);
    }
    strutInst.computeBoundingSphere();
    trussGroup.add(strutInst);

    const canGeo = track(new THREE.CylinderGeometry(0.12, 0.16, 0.34, 12));
    const canInst = new THREE.InstancedMesh(canGeo, darkMetalMat, 12);
    const spotLensGeo = track(new THREE.CircleGeometry(0.14, 14));
    const spotLensMat = track(new THREE.MeshBasicMaterial({ color: 0xfef3c7 }));
    const spotLensInst = new THREE.InstancedMesh(spotLensGeo, spotLensMat, 12);
    const trussBeamMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xffe599,
        transparent: true,
        opacity: 0.045,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
    );
    const trussBeamGeo = track(new THREE.CylinderGeometry(0.14, 1.35, 6.2, 16, 1, true));
    trussBeamGeo.translate(0, -3.1, 0);

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const cx = Math.cos(a) * 8.15;
      const cz = Math.sin(a) * 8.15;
      _dummyObj.position.set(cx, -0.26, cz);
      _dummyObj.lookAt(0, -6.0, -1.2);
      _dummyObj.rotateX(Math.PI / 2);
      _dummyObj.scale.set(1, 1, 1);
      _dummyObj.updateMatrix();
      canInst.setMatrixAt(i, _dummyObj.matrix);

      _dummyObj.position.set(cx, -0.41, cz);
      _dummyObj.lookAt(0, 0.8, -1.2);
      _dummyObj.scale.set(1, 1, 1);
      _dummyObj.updateMatrix();
      spotLensInst.setMatrixAt(i, _dummyObj.matrix);

      if (i % 3 === 0) {
        const beam = new THREE.Mesh(trussBeamGeo, trussBeamMat);
        beam.position.set(cx, -0.35, cz);
        beam.lookAt(0, 0.9, -1.5);
        beam.rotateX(-Math.PI / 2);
        trussGroup.add(beam);
      }
    }
    canInst.computeBoundingSphere();
    spotLensInst.computeBoundingSphere();
    trussGroup.add(canInst);
    trussGroup.add(spotLensInst);

    // 4. Sculpted Central Auctioneer Dais, Chamfered Lectern, Carafe, Mics & Gavel
    const podiumGroup = new THREE.Group();
    podiumGroup.position.set(0, 0.04, -2.0);
    scene.add(podiumGroup);

    const daisStep1 = new THREE.Mesh(
      track(new THREE.CylinderGeometry(2.9, 3.12, 0.22, 48)),
      whiteMarbleMat
    );
    daisStep1.position.y = 0.11;
    daisStep1.receiveShadow = true;
    podiumGroup.add(daisStep1);

    const daisTrim = new THREE.Mesh(
      track(new THREE.CylinderGeometry(2.95, 2.95, 0.055, 48)),
      brushedGoldMat
    );
    daisTrim.position.y = 0.235;
    podiumGroup.add(daisTrim);

    const daisStep2 = new THREE.Mesh(
      track(new THREE.CylinderGeometry(2.15, 2.3, 0.24, 48)),
      royalBlueMat
    );
    daisStep2.position.y = 0.36;
    daisStep2.receiveShadow = true;
    podiumGroup.add(daisStep2);

    // Beveled AutoCAD Lectern Silhouette (ExtrudeGeometry)
    const lecShape = new THREE.Shape();
    lecShape.moveTo(-0.82, 0);
    lecShape.lineTo(0.82, 0);
    lecShape.lineTo(0.92, 1.08);
    lecShape.lineTo(-0.92, 1.08);
    lecShape.closePath();
    const lecGeo = track(
      new THREE.ExtrudeGeometry(lecShape, {
        depth: 0.72,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.03,
        bevelSegments: 2,
      })
    );
    lecGeo.translate(0, 0, -0.36);
    const lecternBody = new THREE.Mesh(lecGeo, navyLacquerMat);
    lecternBody.position.set(0, 0.48, 0.68);
    lecternBody.castShadow = true;
    podiumGroup.add(lecternBody);

    const lecternTop = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.96, 0.075, 0.92)),
      whiteMarbleMat
    );
    lecternTop.position.set(0, 1.59, 0.68);
    lecternTop.castShadow = true;
    podiumGroup.add(lecternTop);

    // Gold Front Crest Shield
    const shieldShape = new THREE.Shape();
    shieldShape.moveTo(-0.36, 0.36);
    shieldShape.lineTo(0.36, 0.36);
    shieldShape.lineTo(0.36, -0.08);
    shieldShape.quadraticCurveTo(0, -0.46, -0.36, -0.08);
    shieldShape.closePath();
    const shieldGeo = track(
      new THREE.ExtrudeGeometry(shieldShape, {
        depth: 0.05,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
      })
    );
    const shieldMesh = new THREE.Mesh(shieldGeo, brushedGoldMat);
    shieldMesh.position.set(0, 1.02, 1.06);
    podiumGroup.add(shieldMesh);

    // Dual Gooseneck Microphones with Wire Pop Filters
    [-0.4, -0.2].forEach((mx) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(mx, 1.63, 0.48),
        new THREE.Vector3(mx * 0.8, 1.85, 0.38),
        new THREE.Vector3(mx * 0.55, 1.95, 0.25),
      ]);
      const micNeck = new THREE.Mesh(
        track(new THREE.TubeGeometry(curve, 14, 0.015, 8, false)),
        chromeMat
      );
      podiumGroup.add(micNeck);

      const micHead = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.036, 12, 12)),
        darkMetalMat
      );
      micHead.position.set(mx * 0.55, 1.95, 0.25);
      podiumGroup.add(micHead);

      const popRing = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.055, 0.008, 8, 20)),
        chromeMat
      );
      popRing.position.set(mx * 0.55, 1.94, 0.2);
      podiumGroup.add(popRing);
    });

    // Auctioneer Ledger + LatheGeometry Glass Water Carafe
    const ledger = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.42, 0.04, 0.3)),
      royalBlueMat
    );
    ledger.position.set(-0.46, 1.645, 0.72);
    ledger.rotation.y = 0.14;
    podiumGroup.add(ledger);

    const carafePts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.06, 0),
      new THREE.Vector2(0.065, 0.07),
      new THREE.Vector2(0.032, 0.15),
      new THREE.Vector2(0.038, 0.2),
      new THREE.Vector2(0.032, 0.2),
    ];
    const carafe = new THREE.Mesh(track(new THREE.LatheGeometry(carafePts, 18)), glassMat);
    carafe.position.set(-0.74, 1.63, 0.58);
    podiumGroup.add(carafe);

    // Gender-Distinct Sculpted Lathe Head Profiles (rotated PI so U=0.5 faces +Z forward)
    const maleHeadProfile = [
      new THREE.Vector2(0.0, -0.145),
      new THREE.Vector2(0.06, -0.138),
      new THREE.Vector2(0.098, -0.09),
      new THREE.Vector2(0.12, -0.01),
      new THREE.Vector2(0.124, 0.055),
      new THREE.Vector2(0.102, 0.12),
      new THREE.Vector2(0.045, 0.155),
      new THREE.Vector2(0.0, 0.16),
    ];
    const maleHeadGeo = track(new THREE.LatheGeometry(maleHeadProfile, 24));
    maleHeadGeo.rotateY(Math.PI);

    const femaleHeadProfile = [
      new THREE.Vector2(0.0, -0.138),
      new THREE.Vector2(0.046, -0.13),
      new THREE.Vector2(0.084, -0.085),
      new THREE.Vector2(0.112, -0.008),
      new THREE.Vector2(0.116, 0.055),
      new THREE.Vector2(0.096, 0.116),
      new THREE.Vector2(0.044, 0.15),
      new THREE.Vector2(0.0, 0.155),
    ];
    const femaleHeadGeo = track(new THREE.LatheGeometry(femaleHeadProfile, 24));
    femaleHeadGeo.rotateY(Math.PI);

    const buildRealisticPerson = (opts: {
      gender: GenderMode;
      hairStyle: HairStyleMode;
      scale: number;
      coatMat: THREE.Material;
      skinHex: string;
      hairHex: string;
      beard: 'clean' | 'stubble' | 'full';
      glasses: boolean;
      hasTie?: boolean;
      lipHex?: string;
      seated: boolean;
    }) => {
      const root = new THREE.Group();
      const s = opts.scale;
      const isFemale = opts.gender === 'female';

      const skinM = track(
        new THREE.MeshStandardMaterial({ color: opts.skinHex, roughness: 0.54, metalness: 0.02 })
      );
      const hairM = track(
        new THREE.MeshStandardMaterial({ color: opts.hairHex, roughness: 0.72, metalness: 0.06 })
      );
      const faceTex = track(
        createProceduralFaceTexture({
          gender: opts.gender,
          skinHex: opts.skinHex,
          hairHex: opts.hairHex,
          beard: isFemale ? 'clean' : opts.beard,
          glasses: opts.glasses,
          lipHex: opts.lipHex,
        })
      );
      const faceMat = track(
        new THREE.MeshStandardMaterial({
          map: faceTex,
          roughness: 0.52,
          metalness: 0.02,
        })
      );

      // Tailored Blazer / Silk Top Torso + Collar + Lapels + Standing Lower Body
      const baseY = opts.seated ? 0.52 : 0.72;
      if (!opts.seated) {
        if (isFemale) {
          // Tailored midi pencil skirt + slender legs + heels
          const skirt = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.135 * s, 0.165 * s, 0.46 * s, 16)),
            opts.coatMat
          );
          skirt.position.y = 0.52 * s;
          skirt.castShadow = true;
          root.add(skirt);

          [-0.055 * s, 0.055 * s].forEach((lx) => {
            const leg = new THREE.Mesh(
              track(new THREE.CylinderGeometry(0.038 * s, 0.03 * s, 0.36 * s, 10)),
              skinM
            );
            leg.position.set(lx, 0.18 * s, 0);
            root.add(leg);
          });
        } else {
          // Tailored suit trousers
          [-0.072 * s, 0.072 * s].forEach((lx) => {
            const trouser = new THREE.Mesh(
              track(new THREE.CylinderGeometry(0.068 * s, 0.055 * s, 0.74 * s, 10)),
              opts.coatMat
            );
            trouser.position.set(lx, 0.37 * s, 0);
            trouser.castShadow = true;
            root.add(trouser);
          });
        }
      }

      const topRad = (isFemale ? 0.156 : 0.185) * s;
      const botRad = (isFemale ? 0.132 : 0.154) * s;
      const torso = new THREE.Mesh(
        track(new THREE.CylinderGeometry(topRad, botRad, 0.54 * s, 16)),
        opts.coatMat
      );
      torso.position.y = baseY + 0.27 * s;
      torso.castShadow = true;
      root.add(torso);

      // Tailored Rounded Shoulder Caps for seamless arm articulation
      [-(topRad * 0.96), topRad * 0.96].forEach((sx) => {
        const shCap = new THREE.Mesh(
          track(new THREE.SphereGeometry((isFemale ? 0.056 : 0.068) * s, 10, 10)),
          opts.coatMat
        );
        shCap.position.set(sx, baseY + 0.48 * s, 0);
        root.add(shCap);
      });

      const shirtFront = new THREE.Mesh(
        track(new THREE.BoxGeometry((isFemale ? 0.1 : 0.12) * s, 0.24 * s, 0.05 * s)),
        shirtMat
      );
      shirtFront.position.set(0, baseY + 0.4 * s, (isFemale ? 0.128 : 0.145) * s);
      root.add(shirtFront);

      if (opts.hasTie && !isFemale) {
        const tie = new THREE.Mesh(
          track(new THREE.BoxGeometry(0.048 * s, 0.28 * s, 0.03 * s)),
          brushedGoldMat
        );
        tie.position.set(0, baseY + 0.34 * s, 0.165 * s);
        root.add(tie);
      }

      // Gold Pin / Pocket Square accent on left lapel
      const lapelPin = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.035 * s, 0.018 * s, 0.015 * s)),
        brushedGoldMat
      );
      lapelPin.position.set(0.088 * s, baseY + 0.41 * s, (isFemale ? 0.148 : 0.172) * s);
      root.add(lapelPin);

      // Neck (slimmer for female rig)
      const neck = new THREE.Mesh(
        track(
          new THREE.CylinderGeometry(
            (isFemale ? 0.044 : 0.052) * s,
            (isFemale ? 0.052 : 0.062) * s,
            0.11 * s,
            12
          )
        ),
        skinM
      );
      neck.position.y = baseY + 0.57 * s;
      root.add(neck);

      // Head Group
      const headGroup = new THREE.Group();
      headGroup.position.set(0, baseY + 0.71 * s, 0.01 * s);
      headGroup.scale.setScalar(s);

      const cranium = new THREE.Mesh(isFemale ? femaleHeadGeo : maleHeadGeo, faceMat);
      cranium.castShadow = true;
      headGroup.add(cranium);

      // 3D Sculpted Nose Bridge
      const nose = new THREE.Mesh(
        track(new THREE.ConeGeometry(isFemale ? 0.014 : 0.018, 0.045, 8)),
        skinM
      );
      nose.rotation.x = Math.PI * 0.38;
      nose.position.set(0, -0.012, isFemale ? 0.118 : 0.124);
      headGroup.add(nose);

      // Left/Right Ears (+ Gold Studs for female managers)
      const earX = isFemale ? 0.111 : 0.118;
      [-earX, earX].forEach((ex) => {
        const ear = new THREE.Mesh(track(new THREE.SphereGeometry(0.024, 8, 8)), skinM);
        ear.scale.set(0.55, 1.12, 0.72);
        ear.position.set(ex, -0.01, -0.005);
        headGroup.add(ear);

        if (isFemale) {
          const stud = new THREE.Mesh(track(new THREE.SphereGeometry(0.014, 8, 8)), brushedGoldMat);
          stud.position.set(ex * 1.04, -0.036, 0.004);
          headGroup.add(stud);
        }
      });

      // Distinct Gender-Based 3D Hairstyles
      const hairCap = new THREE.Mesh(
        track(
          new THREE.SphereGeometry(
            isFemale ? 0.124 : 0.128,
            18,
            12,
            0,
            Math.PI * 2,
            0,
            Math.PI * 0.56
          )
        ),
        hairM
      );
      hairCap.position.set(0, 0.038, -0.012);
      hairCap.rotation.x = -0.18;
      headGroup.add(hairCap);

      if (opts.hairStyle === 'female_waves') {
        // Flowing shoulder-length wavy hair locks on both cheeks + full rear drape
        [-0.106, 0.106].forEach((hx) => {
          const lock = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.042, 0.032, 0.28, 12)),
            hairM
          );
          lock.position.set(hx, -0.075, -0.028);
          lock.rotation.z = hx < 0 ? 0.12 : -0.12;
          headGroup.add(lock);
        });
        const backDrape = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.118, 0.128, 0.3, 16, 1, false, -Math.PI * 0.65, Math.PI * 1.3)),
          hairM
        );
        backDrape.position.set(0, -0.08, -0.018);
        backDrape.rotation.y = Math.PI;
        headGroup.add(backDrape);
      } else if (opts.hairStyle === 'female_bun') {
        // Sleek rear chignon bun + side sweeps
        const bun = new THREE.Mesh(track(new THREE.SphereGeometry(0.068, 14, 12)), hairM);
        bun.position.set(0, 0.01, -0.155);
        headGroup.add(bun);

        [-0.1, 0.1].forEach((hx) => {
          const sweep = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.11, 0.1)), hairM);
          sweep.position.set(hx, 0.005, -0.04);
          headGroup.add(sweep);
        });
      } else if (opts.hairStyle === 'female_bob') {
        // Layered chin-length bob framing face
        [-0.106, 0.106].forEach((hx) => {
          const sideBob = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.042, 0.028, 0.19, 10)),
            hairM
          );
          sideBob.position.set(hx, -0.035, -0.02);
          headGroup.add(sideBob);
        });
        const backBob = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.115, 0.105, 0.2, 14, 1, false, -Math.PI * 0.6, Math.PI * 1.2)),
          hairM
        );
        backBob.position.set(0, -0.04, -0.015);
        backBob.rotation.y = Math.PI;
        headGroup.add(backBob);
      } else {
        // Male structured sideburns & upper crown crest
        [-0.112, 0.112].forEach((sx) => {
          const sb = new THREE.Mesh(track(new THREE.BoxGeometry(0.022, 0.065, 0.048)), hairM);
          sb.position.set(sx, 0.015, 0.018);
          headGroup.add(sb);
        });
        if (opts.hairStyle === 'male_parted') {
          const quiff = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.042, 0.09)), hairM);
          quiff.position.set(0.015, 0.132, 0.032);
          quiff.rotation.z = -0.1;
          headGroup.add(quiff);
        }
      }

      root.add(headGroup);
      return { root, headGroup, baseY };
    };

    // Build Expressive Auctioneer + Standing Female Co-Host + Flanking Stage Analysts (RC20 Stage Shot)
    const suitMat = track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 }));
    const coHostDressMat = track(new THREE.MeshStandardMaterial({ color: 0x164e63, roughness: 0.48, metalness: 0.08 }));
    const auctioneerRig = buildRealisticPerson({
      gender: 'male',
      hairStyle: 'male_parted',
      scale: 1.24,
      coatMat: suitMat,
      skinHex: '#C68857',
      hairHex: '#27272A',
      beard: 'full',
      glasses: true,
      hasTie: true,
      seated: false,
    });
    auctioneerRig.root.position.set(0, 0.48, 0.05);
    podiumGroup.add(auctioneerRig.root);

    // Custom GLB Mount Point for Auctioneer Slot (hides procedural rig cleanly when active)
    const auctioneerCustomMount = new THREE.Group();
    auctioneerCustomMount.position.set(0, 0.48, 0.05);
    podiumGroup.add(auctioneerCustomMount);

    // Optional Stage Analyst Prop GLB Mount Point (beside Stage Wing Desk)
    const stagePropCustomMount = new THREE.Group();
    stagePropCustomMount.position.set(2.85, 0.24, 0.18);
    podiumGroup.add(stagePropCustomMount);

    // Auctioneer Left Arm resting on Lectern
    const auctLeftArm = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.052, 0.045, 0.46, 10)),
      suitMat
    );
    auctLeftArm.position.set(-0.28, 1.62, 0.34);
    auctLeftArm.rotation.set(Math.PI * 0.38, 0, -0.2);
    podiumGroup.add(auctLeftArm);

    // Standing Female Co-Host on the Dais beside the Auctioneer
    const coHostRig = buildRealisticPerson({
      gender: 'female',
      hairStyle: 'female_waves',
      scale: 1.18,
      coatMat: coHostDressMat,
      skinHex: '#D9A278',
      hairHex: '#1C1917',
      beard: 'clean',
      glasses: false,
      lipHex: '#B94A5C',
      seated: false,
    });
    coHostRig.root.position.set(-1.38, 0.48, 0.22);
    coHostRig.root.rotation.y = 0.24;
    podiumGroup.add(coHostRig.root);

    // Sculpted Arms + Sleek Dark Tablet held naturally at waist height by Co-Host
    [-0.22, 0.22].forEach((ax, aIdx) => {
      const arm = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.036, 0.03, 0.38, 10)),
        coHostDressMat
      );
      arm.position.set(ax, 1.02, aIdx === 1 ? 0.08 : 0.02);
      arm.rotation.set(aIdx === 1 ? 0.42 : 0.08, 0, aIdx === 0 ? -0.1 : 0.12);
      coHostRig.root.add(arm);
    });
    const cueTablet = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.2, 0.26, 0.015)),
      darkMetalMat
    );
    cueTablet.position.set(0.18, 0.96, 0.22);
    cueTablet.rotation.set(-0.65, -0.18, 0.08);
    coHostRig.root.add(cueTablet);

    // Flanking Stage Analyst Wing Tables + Seated Broadcast Officials (visible in Stage Wide Shot)
    [-2.55, 2.55].forEach((sx, sIdx) => {
      const sideWing = new THREE.Group();
      sideWing.position.set(sx, 0.22, -0.25);
      sideWing.rotation.y = sIdx === 0 ? 0.28 : -0.28;

      const wingDesk = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.78, 0.84, 0.72, 24)),
        royalBlueMat
      );
      wingDesk.position.y = 0.36;
      wingDesk.castShadow = true;
      sideWing.add(wingDesk);

      const wingTop = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.84, 0.84, 0.06, 24)),
        whiteMarbleMat
      );
      wingTop.position.y = 0.75;
      sideWing.add(wingTop);

      const analyst = buildRealisticPerson({
        gender: sIdx === 0 ? 'male' : 'female',
        hairStyle: sIdx === 0 ? 'male_short' : 'female_bun',
        scale: 1.02,
        coatMat: suitMat,
        skinHex: sIdx === 0 ? '#B57644' : '#E0B48F',
        hairHex: '#1C1917',
        beard: sIdx === 0 ? 'stubble' : 'clean',
        glasses: sIdx === 0,
        hasTie: sIdx === 0,
        seated: true,
      });
      analyst.root.position.set(0, 0, -0.52);
      sideWing.add(analyst.root);

      podiumGroup.add(sideWing);
    });

    // Brass Strike Anvil + Hardwood/Brass Gavel
    const anvil = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.18, 0.21, 0.07, 24)),
      brushedGoldMat
    );
    anvil.position.set(0.52, 1.66, 0.74);
    podiumGroup.add(anvil);

    const gavelPivot = new THREE.Group();
    gavelPivot.position.set(0.2, 1.7, 0.74);
    podiumGroup.add(gavelPivot);

    const handle = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.025, 0.03, 0.38, 12)),
      woodMat
    );
    handle.rotation.z = -Math.PI / 2;
    handle.position.set(0.18, 0, 0);
    gavelPivot.add(handle);

    const gavelHead = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.072, 0.072, 0.2, 16)),
      woodMat
    );
    gavelHead.position.set(0.35, 0, 0);
    gavelPivot.add(gavelHead);

    const gavelBand = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.077, 0.077, 0.055, 16)),
      brushedGoldMat
    );
    gavelBand.position.set(0.35, 0, 0);
    gavelPivot.add(gavelBand);

    const shockMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xf5c451,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const shockRing = new THREE.Mesh(track(new THREE.RingGeometry(0.2, 0.36, 32)), shockMat);
    shockRing.rotation.x = -Math.PI / 2;
    shockRing.position.set(0.52, 1.71, 0.74);
    podiumGroup.add(shockRing);

    // 5. Giant Broadcast Jumbotron + Twin Side Wing Banners
    const jumboGroup = new THREE.Group();
    jumboGroup.position.set(0, 3.85, -4.9);
    scene.add(jumboGroup);

    const jumboFrame = new THREE.Mesh(
      track(new THREE.BoxGeometry(6.3, 3.35, 0.26)),
      brushedGoldMat
    );
    jumboFrame.castShadow = true;
    jumboGroup.add(jumboFrame);

    const jumboBacking = new THREE.Mesh(
      track(new THREE.BoxGeometry(6.1, 3.16, 0.28)),
      darkMetalMat
    );
    jumboGroup.add(jumboBacking);

    [-2.4, 2.4].forEach((cx) => {
      const col = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.14, 0.18, 3.9, 16)),
        darkMetalMat
      );
      col.position.set(cx, -1.95, -0.05);
      jumboGroup.add(col);
    });

    const boardCanvas = document.createElement('canvas');
    boardCanvas.width = 1024;
    boardCanvas.height = 512;
    const boardTex = track(new THREE.CanvasTexture(boardCanvas));
    boardTex.colorSpace = THREE.SRGBColorSpace;
    boardTex.anisotropy = maxAniso;

    const boardScreen = new THREE.Mesh(
      track(new THREE.PlaneGeometry(5.96, 3.02)),
      track(
        new THREE.MeshBasicMaterial({
          map: boardTex,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      )
    );
    boardScreen.position.z = 0.15;
    jumboGroup.add(boardScreen);

    // Side Broadcast Wing Banners
    const wingCanvas = document.createElement('canvas');
    wingCanvas.width = 512;
    wingCanvas.height = 512;
    const wCtx = wingCanvas.getContext('2d')!;
    const wGrad = wCtx.createLinearGradient(0, 0, 0, 512);
    wGrad.addColorStop(0, '#072152');
    wGrad.addColorStop(1, '#0B3B8C');
    wCtx.fillStyle = wGrad;
    wCtx.fillRect(0, 0, 512, 512);
    wCtx.strokeStyle = '#D4AF37';
    wCtx.lineWidth = 10;
    wCtx.strokeRect(16, 16, 480, 480);
    wCtx.fillStyle = '#F5C451';
    wCtx.textAlign = 'center';
    wCtx.font = '800 54px Outfit, sans-serif';
    wCtx.fillText('IPL 2025', 256, 210);
    wCtx.fillStyle = '#FFFFFF';
    wCtx.font = '800 44px Outfit, sans-serif';
    wCtx.fillText('MEGA', 256, 270);
    wCtx.fillText('AUCTION', 256, 326);
    const wingTex = track(new THREE.CanvasTexture(wingCanvas));
    wingTex.colorSpace = THREE.SRGBColorSpace;
    wingTex.anisotropy = maxAniso;

    [-4.65, 4.65].forEach((wx, idx) => {
      const wing = new THREE.Group();
      wing.position.set(wx, 3.45, -4.15);
      wing.rotation.y = idx === 0 ? 0.36 : -0.36;
      const wf = new THREE.Mesh(track(new THREE.BoxGeometry(2.2, 2.5, 0.16)), brushedGoldMat);
      wing.add(wf);
      const ws = new THREE.Mesh(
        track(new THREE.PlaneGeometry(2.02, 2.32)),
        track(new THREE.MeshBasicMaterial({ map: wingTex }))
      );
      ws.position.z = 0.09;
      wing.add(ws);
      scene.add(wing);
    });

    // 6. Floating 3D SOLD / UNSOLD Card Plaque + Bid Surge Pulse Ring + Confetti
    const cardCanvas = document.createElement('canvas');
    cardCanvas.width = 640;
    cardCanvas.height = 384;
    const cardTex = track(new THREE.CanvasTexture(cardCanvas));
    cardTex.colorSpace = THREE.SRGBColorSpace;
    cardTex.anisotropy = maxAniso;

    const soldCardGroup = new THREE.Group();
    soldCardGroup.position.set(0, 2.45, 0.35);
    soldCardGroup.scale.set(0.001, 0.001, 0.001);
    scene.add(soldCardGroup);

    const cardFrame = new THREE.Mesh(track(new THREE.BoxGeometry(3.15, 1.9, 0.1)), brushedGoldMat);
    soldCardGroup.add(cardFrame);

    const cardFace = new THREE.Mesh(
      track(new THREE.PlaneGeometry(3.0, 1.76)),
      track(new THREE.MeshBasicMaterial({ map: cardTex }))
    );
    cardFace.position.z = 0.056;
    soldCardGroup.add(cardFace);

    const cardBack = new THREE.Mesh(track(new THREE.PlaneGeometry(3.0, 1.76)), royalBlueMat);
    cardBack.rotation.y = Math.PI;
    cardBack.position.z = -0.056;
    soldCardGroup.add(cardBack);

    // 3D Rising Bid Pulse Ring (pops above active bidding table on every new bid!)
    const bidWaveMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xf5c451,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const bidWaveRing = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.85, 0.045, 10, 36)),
      bidWaveMat
    );
    bidWaveRing.rotation.x = Math.PI / 2;
    scene.add(bidWaveRing);

    const confettiCount = 72;
    const confettiGeo = track(new THREE.PlaneGeometry(0.12, 0.075));
    const confettiMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xf5c451,
        metalness: 0.78,
        roughness: 0.22,
        side: THREE.DoubleSide,
      })
    );
    const confettiMesh = new THREE.InstancedMesh(confettiGeo, confettiMat, confettiCount);
    confettiMesh.frustumCulled = false;
    confettiMesh.visible = false;
    scene.add(confettiMesh);

    const confettiParticles = Array.from({ length: confettiCount }, (_, i) => ({
      x: 0,
      y: -10,
      z: 0,
      vx: ((i % 9) - 4) * 0.48,
      vy: 3 + (i % 5) * 0.7,
      vz: (((i * 7) % 9) - 4) * 0.48,
      rot: i * 0.4,
    }));

    const chairMat = track(
      new THREE.MeshStandardMaterial({ color: 0x172554, roughness: 0.65, metalness: 0.15 })
    );

    // Bottle Geometry + Brand Label Sleeve (RC20 circular banquet tabletop realism)
    const bottlePts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.036, 0),
      new THREE.Vector2(0.038, 0.13),
      new THREE.Vector2(0.015, 0.175),
      new THREE.Vector2(0.017, 0.205),
      new THREE.Vector2(0, 0.205),
    ];
    const bottleGeo = track(new THREE.LatheGeometry(bottlePts, 16));
    const bottleLabelGeo = track(new THREE.CylinderGeometry(0.039, 0.039, 0.065, 16, 1, true));
    const bottleLabelMat = track(
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.3, metalness: 0.1 })
    );
    const bottleCapGeo = track(new THREE.CylinderGeometry(0.019, 0.019, 0.018, 12));

    // Draped Banquet Satin Tablecloth Palette (Crimson, Royal Blue, Amber Gold, Teal, Emerald like RC20)
    const CLOTH_PALETTE = [0x991b1b, 0x1e3a8a, 0x7c2d12, 0x065f46, 0x581c87];
    const tableTrimWhiteMat = track(
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.05 })
    );

    // Laptop Screen Procedural Analytics Texture showing "AUCTION HUB"
    const lapCanvas = document.createElement('canvas');
    lapCanvas.width = 256;
    lapCanvas.height = 160;
    const lCtx = lapCanvas.getContext('2d')!;
    lCtx.fillStyle = '#0F172A';
    lCtx.fillRect(0, 0, 256, 160);
    lCtx.fillStyle = '#1E3A8A';
    lCtx.fillRect(0, 0, 256, 32);
    lCtx.fillStyle = '#F5C451';
    lCtx.font = '800 18px Outfit, sans-serif';
    lCtx.fillText('AUCTION HUB', 14, 22);
    lCtx.fillStyle = '#38BDF8';
    lCtx.fillRect(14, 48, 150, 14);
    lCtx.fillStyle = '#94A3B8';
    lCtx.fillRect(14, 74, 220, 10);
    lCtx.fillRect(14, 94, 190, 10);
    lCtx.fillRect(14, 114, 205, 10);
    lCtx.fillStyle = '#10B981';
    lCtx.fillRect(180, 44, 62, 32);
    const lapTex = track(new THREE.CanvasTexture(lapCanvas));
    lapTex.colorSpace = THREE.SRGBColorSpace;
    const laptopScreenMat2 = track(new THREE.MeshBasicMaterial({ map: lapTex }));

    // 7. Ten Franchise Circular Banquet Tables Arranged in 2-Tier Staggered Auction Theater
    // Front Tier (5 circular tables): radius 7.45, y = 0.04
    // Rear Elevated Tier (5 circular tables): radius 10.75, y = 0.62
    const desks: DeskEntry[] = [];
    const clickableTargets: THREE.Object3D[] = [];

    const SKIN_PALETTE = ['#C98A55', '#B57644', '#D9A57C', '#9E6238', '#E0B48F'];
    const HAIR_PALETTE = ['#1C1917', '#292524', '#44403C', '#57534E', '#171717'];

    TEAM_IDS.forEach((tid, index) => {
      const f = FRANCHISES[tid];
      const isRearRow = index >= 5;
      const colIdx = isRearRow ? index - 5 : index;

      const arcSpan = isRearRow ? Math.PI * 0.50 : Math.PI * 0.44;
      const theta = -arcSpan + (colIdx / 4) * (arcSpan * 2);
      const radius = isRearRow ? 10.75 : 7.45;
      const baseY = isRearRow ? 0.62 : 0.04;

      const x = Math.sin(theta) * radius;
      const z = Math.cos(theta) * radius - 2.0;

      const deskGroup = new THREE.Group();
      deskGroup.position.set(x, baseY, z);
      deskGroup.lookAt(0, baseY + 0.4, -2.0);
      deskGroup.userData.teamId = tid;
      scene.add(deskGroup);

      // Floor Contact Halo + Vertical Spotlight Cone
      const glowRingMat = track(
        new THREE.MeshBasicMaterial({
          color: 0xd4af37,
          transparent: true,
          opacity: 0.1,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const glowRing = new THREE.Mesh(track(new THREE.RingGeometry(1.18, 1.48, 32)), glowRingMat);
      glowRing.rotation.x = -Math.PI / 2;
      glowRing.position.y = 0.015;
      deskGroup.add(glowRing);

      const beamMat = track(
        new THREE.MeshBasicMaterial({
          color: 0xf5c451,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const beamCone = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.45, 1.32, 5.4, 24, 1, true)),
        beamMat
      );
      beamCone.position.y = 2.75;
      deskGroup.add(beamCone);

      // Circular Draped Satin Banquet Table (RC20-style draped skirt + crisp top rim)
      const clothColor = CLOTH_PALETTE[index % CLOTH_PALETTE.length];
      const satinClothMat = track(
        new THREE.MeshStandardMaterial({
          color: clothColor,
          roughness: 0.68,
          metalness: 0.08,
        })
      );

      const tableSkirt = new THREE.Mesh(
        track(new THREE.CylinderGeometry(1.12, 1.24, 0.76, 36)),
        satinClothMat
      );
      tableSkirt.position.y = 0.39;
      tableSkirt.castShadow = true;
      tableSkirt.receiveShadow = true;
      tableSkirt.userData.teamId = tid;
      deskGroup.add(tableSkirt);
      clickableTargets.push(tableSkirt);

      // Subtle vertical satin drapery folds around circular table skirt
      for (let fIdx = 0; fIdx < 10; fIdx++) {
        const fa = (fIdx / 10) * Math.PI * 2;
        const fold = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.032, 0.05, 0.72, 8)),
          satinClothMat
        );
        fold.position.set(Math.sin(fa) * 1.15, 0.38, Math.cos(fa) * 1.15);
        deskGroup.add(fold);
      }

      // Crisp Gold-Rimmed White/Satin Tabletop
      const tableTop = new THREE.Mesh(
        track(new THREE.CylinderGeometry(1.18, 1.15, 0.065, 36)),
        tableTrimWhiteMat
      );
      tableTop.position.y = 0.79;
      tableTop.castShadow = true;
      tableTop.receiveShadow = true;
      tableTop.userData.teamId = tid;
      deskGroup.add(tableTop);
      clickableTargets.push(tableTop);

      const topCenterCloth = new THREE.Mesh(
        track(new THREE.CylinderGeometry(1.06, 1.06, 0.015, 36)),
        satinClothMat
      );
      topCenterCloth.position.y = 0.825;
      deskGroup.add(topCenterCloth);

      // Gold Brass Rim Collar
      const rimRing = new THREE.Mesh(
        track(new THREE.TorusGeometry(1.16, 0.018, 10, 36)),
        brushedGoldMat
      );
      rimRing.rotation.x = Math.PI / 2;
      rimRing.position.y = 0.795;
      deskGroup.add(rimRing);

      // Invisible generous click hitbox over circular table + officials
      const hitProxy = new THREE.Mesh(
        track(new THREE.CylinderGeometry(1.38, 1.38, 1.9, 18)),
        track(new THREE.MeshBasicMaterial({ visible: false }))
      );
      hitProxy.position.set(0, 0.95, -0.2);
      hitProxy.userData.teamId = tid;
      deskGroup.add(hitProxy);
      clickableTargets.push(hitProxy);

      // Mini Chrome Desk Flagpole + Double-Sided Franchise Flag on Table Side-Front (keeps faces clear)
      const flagGroup = new THREE.Group();
      flagGroup.position.set(-0.56, 0.83, 0.34);
      deskGroup.add(flagGroup);

      const flagBase = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.05, 0.07, 0.022, 16)),
        chromeMat
      );
      flagGroup.add(flagBase);

      const flagPole = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.009, 0.011, 0.32, 10)),
        chromeMat
      );
      flagPole.position.y = 0.16;
      flagGroup.add(flagPole);

      const flagFinial = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.016, 10, 10)),
        brushedGoldMat
      );
      flagFinial.position.y = 0.325;
      flagGroup.add(flagFinial);

      const flagCanvas = document.createElement('canvas');
      flagCanvas.width = 256;
      flagCanvas.height = 144;
      const flCtx = flagCanvas.getContext('2d')!;
      flCtx.fillStyle = f.primaryColor;
      flCtx.fillRect(0, 0, 256, 144);
      flCtx.strokeStyle = '#F5C451';
      flCtx.lineWidth = 10;
      flCtx.strokeRect(5, 5, 246, 134);
      flCtx.fillStyle = '#FFFFFF';
      flCtx.textAlign = 'center';
      flCtx.textBaseline = 'middle';
      flCtx.font = '800 56px Outfit, sans-serif';
      flCtx.fillText(f.shortName, 128, 66);
      flCtx.fillStyle = '#FDE68A';
      flCtx.font = '700 18px Outfit, sans-serif';
      flCtx.fillText(f.city.toUpperCase(), 128, 114);
      const flagTex = track(new THREE.CanvasTexture(flagCanvas));
      flagTex.colorSpace = THREE.SRGBColorSpace;

      const flagCloth = new THREE.Mesh(
        track(new THREE.PlaneGeometry(0.24, 0.14)),
        track(new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide }))
      );
      flagCloth.position.set(0.12, 0.24, 0);
      flagCloth.rotation.y = 0.22;
      flagGroup.add(flagCloth);

      // Twin Hinged Laptops Facing Strategists + Labelled Mineral Water Bottles + Team Ledger
      [-0.58, 0.32].forEach((lx, lIdx) => {
        const lapGrp = new THREE.Group();
        lapGrp.position.set(lx, 0.835, lIdx === 0 ? -0.32 : -0.42);
        lapGrp.rotation.y = lIdx === 0 ? 0.35 : -0.25;
        deskGroup.add(lapGrp);

        const lapBase = new THREE.Mesh(
          track(new THREE.BoxGeometry(0.32, 0.016, 0.22)),
          chromeMat
        );
        lapGrp.add(lapBase);

        const lapLid = new THREE.Mesh(
          track(new THREE.BoxGeometry(0.32, 0.2, 0.012)),
          chromeMat
        );
        lapLid.position.set(0, 0.095, 0.1);
        lapLid.rotation.x = 0.24;
        lapGrp.add(lapLid);

        const lapGlow = new THREE.Mesh(
          track(new THREE.PlaneGeometry(0.29, 0.17)),
          laptopScreenMat2
        );
        lapGlow.position.set(0, 0.095, 0.092);
        lapGlow.rotation.set(0.24, Math.PI, 0);
        lapGrp.add(lapGlow);
      });

      [
        [-0.08, 0.24],
        [0.44, 0.18],
        [0.12, 0.36],
      ].forEach(([bx, bz]) => {
        const bGrp = new THREE.Group();
        bGrp.position.set(bx, 0.835, bz);
        bGrp.add(new THREE.Mesh(bottleGeo, glassMat));
        const sleeve = new THREE.Mesh(bottleLabelGeo, bottleLabelMat);
        sleeve.position.y = 0.072;
        bGrp.add(sleeve);
        const cap = new THREE.Mesh(bottleCapGeo, bottleLabelMat);
        cap.position.y = 0.21;
        bGrp.add(cap);
        deskGroup.add(bGrp);
      });

      // Curved Front LED Team Purse & Status Plaque on Banquet Table Skirt
      const screenCanvas = document.createElement('canvas');
      screenCanvas.width = 256;
      screenCanvas.height = 128;
      const screenTex = track(new THREE.CanvasTexture(screenCanvas));
      screenTex.colorSpace = THREE.SRGBColorSpace;
      screenTex.anisotropy = maxAniso;
      const screenMat = track(
        new THREE.MeshStandardMaterial({
          map: screenTex,
          roughness: 0.35,
          metalness: 0.1,
          emissive: new THREE.Color(0xffffff),
          emissiveMap: screenTex,
          emissiveIntensity: 0.45,
        })
      );
      const frontScreen = new THREE.Mesh(track(new THREE.PlaneGeometry(1.16, 0.44)), screenMat);
      frontScreen.position.set(0, 0.43, 1.21);
      frontScreen.userData.teamId = tid;
      deskGroup.add(frontScreen);
      clickableTargets.push(frontScreen);

      // Team Jersey / Blazer Material & Textured Branded Bidding Paddle
      const teamJerseyMat = track(
        new THREE.MeshStandardMaterial({ color: f.primaryColor, roughness: 0.5, metalness: 0.08 })
      );
      const paddleTex = track(createPaddleTexture(f.shortName, f.primaryColor));
      const paddleFaceMat = track(
        new THREE.MeshStandardMaterial({ map: paddleTex, roughness: 0.32, metalness: 0.1 })
      );

      // 3 Realistic Franchise Officials Seated Around the Circular Table Rear Arc!
      const seatArc = [
        { x: -0.78, z: -0.92, yaw: 0.36 },
        { x: 0.0, z: -1.16, yaw: 0.0 },
        { x: 0.78, z: -0.92, yaw: -0.34 },
      ];

      seatArc.forEach((seat, mIdx) => {
        const mgrGroup = new THREE.Group();
        mgrGroup.position.set(seat.x, 0, seat.z);
        mgrGroup.rotation.y = seat.yaw;

        // Ergonomic Swivel Chair (Backrest + Cushion + Chrome Stem)
        const chairBack = new THREE.Mesh(
          track(new THREE.BoxGeometry(0.4, 0.66, 0.08)),
          chairMat
        );
        chairBack.position.set(0, 0.68, -0.2);
        mgrGroup.add(chairBack);

        const chairStem = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.035, 0.035, 0.42, 10)),
          chromeMat
        );
        chairStem.position.set(0, 0.21, -0.06);
        mgrGroup.add(chairStem);

        const skinHex = SKIN_PALETTE[(index + mIdx * 2) % SKIN_PALETTE.length];
        const hairHex = HAIR_PALETTE[(index * 2 + mIdx) % HAIR_PALETTE.length];
        const isFemaleOfficial =
          (mIdx === 1 && index % 2 === 0) ||
          (mIdx === 2 && (index === 2 || index === 4 || index === 7 || index === 9)) ||
          (mIdx === 0 && index % 3 === 1);

        const femaleHairCycle: HairStyleMode[] = ['female_waves', 'female_bun', 'female_bob'];
        const hairStyle: HairStyleMode = isFemaleOfficial
          ? femaleHairCycle[(index + mIdx) % femaleHairCycle.length]
          : mIdx === 1
          ? 'male_parted'
          : 'male_short';

        const beardMode: 'clean' | 'stubble' | 'full' = isFemaleOfficial
          ? 'clean'
          : mIdx === 0
          ? 'clean'
          : mIdx === 1
          ? 'stubble'
          : 'full';

        const lipColors = ['#B94A5C', '#A63D4E', '#C45B6B'];
        const person = buildRealisticPerson({
          gender: isFemaleOfficial ? 'female' : 'male',
          hairStyle,
          scale: isFemaleOfficial ? 0.96 : 1.0,
          coatMat: mIdx === 1 ? navyLacquerMat : teamJerseyMat,
          skinHex,
          hairHex,
          beard: beardMode,
          glasses: mIdx === 0 || (index % 2 === 0 && mIdx === 1),
          hasTie: !isFemaleOfficial && mIdx === 1,
          lipHex: lipColors[(index + mIdx) % lipColors.length],
          seated: true,
        });
        // Subtle natural head angle toward center/teammates (not robotic symmetry)
        person.headGroup.rotation.y = mIdx === 0 ? 0.16 : mIdx === 2 ? -0.14 : 0.05;
        mgrGroup.add(person.root);

        // Natural forearm pose on tabletop edge
        if (mIdx < 2) {
          const restArm = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.038, 0.034, 0.36, 8)),
            mIdx === 1 ? navyLacquerMat : teamJerseyMat
          );
          restArm.rotation.set(Math.PI * 0.42, 0, mIdx === 0 ? 0.25 : -0.18);
          restArm.position.set(mIdx === 0 ? 0.14 : -0.12, 0.87, 0.22);
          mgrGroup.add(restArm);
        }

        deskGroup.add(mgrGroup);

        // Right Chief Bidder: Articulated 2-Joint Arm + Sculpted Hand + Branded 3D Bidding Paddle
        if (mIdx === 2) {
          const shoulderPivot = new THREE.Group();
          shoulderPivot.position.set(seat.x + 0.18, 0.96, seat.z + 0.1);
          deskGroup.add(shoulderPivot);

          const upperArm = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.046, 0.04, 0.32, 10)),
            teamJerseyMat
          );
          upperArm.rotation.x = Math.PI / 2;
          upperArm.position.set(0, 0, 0.16);
          shoulderPivot.add(upperArm);

          const elbowPivot = new THREE.Group();
          elbowPivot.position.set(0, 0, 0.32);
          shoulderPivot.add(elbowPivot);

          const elbowSphere = new THREE.Mesh(
            track(new THREE.SphereGeometry(0.042, 10, 10)),
            teamJerseyMat
          );
          elbowPivot.add(elbowSphere);

          const forearm = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.04, 0.034, 0.3, 10)),
            teamJerseyMat
          );
          forearm.rotation.x = Math.PI / 2;
          forearm.position.set(0, 0, 0.15);
          elbowPivot.add(forearm);

          const handGrip = new THREE.Mesh(
            track(new THREE.SphereGeometry(0.038, 10, 10)),
            track(new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.54 }))
          );
          handGrip.position.set(0, 0.02, 0.29);
          elbowPivot.add(handGrip);

          // Anodized Gold Paddle Shaft + Double-Sided Branded Disc
          const paddleShaft = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.018, 0.02, 0.54, 10)),
            brushedGoldMat
          );
          paddleShaft.position.set(0, 0.27, 0.29);
          elbowPivot.add(paddleShaft);

          const paddleRim = new THREE.Mesh(
            track(new THREE.TorusGeometry(0.25, 0.022, 10, 28)),
            brushedGoldMat
          );
          paddleRim.position.set(0, 0.69, 0.29);
          elbowPivot.add(paddleRim);

          const paddleCore = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.245, 0.245, 0.034, 28)),
            whiteMarbleMat
          );
          paddleCore.rotation.x = Math.PI / 2;
          paddleCore.position.set(0, 0.69, 0.29);
          elbowPivot.add(paddleCore);

          const faceFront = new THREE.Mesh(
            track(new THREE.CircleGeometry(0.24, 28)),
            paddleFaceMat
          );
          faceFront.position.set(0, 0.69, 0.31);
          elbowPivot.add(faceFront);

          const faceBack = new THREE.Mesh(
            track(new THREE.CircleGeometry(0.24, 28)),
            paddleFaceMat
          );
          faceBack.rotation.y = Math.PI;
          faceBack.position.set(0, 0.69, 0.27);
          elbowPivot.add(faceBack);

          shoulderPivot.rotation.x = 0.58;
          elbowPivot.rotation.x = 0.42;

          // RC20-Style Intimate Table-Level Broadcast Framing (~3.15m across the circular table!)
          const worldPos = new THREE.Vector3(x, baseY + 0.95, z);
          const dirToCenter = new THREE.Vector3(0 - x, 0, -2.0 - z).normalize();
          const sideVec = new THREE.Vector3(-dirToCenter.z, 0, dirToCenter.x);
          const camFocusPos = new THREE.Vector3(
            x + dirToCenter.x * 3.1 + sideVec.x * 0.45,
            baseY + 1.66,
            z + dirToCenter.z * 3.1 + sideVec.z * 0.45
          );
          const camLookPos = new THREE.Vector3(
            x - dirToCenter.x * 0.45,
            baseY + 1.18,
            z - dirToCenter.z * 0.45
          );

          desks.push({
            teamId: tid,
            theta,
            group: deskGroup,
            leadBidderRoot: person.root,
            shoulderPivot,
            elbowPivot,
            screenCanvas,
            screenTex,
            glowRingMat,
            beamMat,
            worldPos,
            camFocusPos,
            camLookPos,
            shoulderAngle: 0.58,
            shoulderVel: 0,
            elbowAngle: 0.42,
            lastSignature: '',
          });
        }
      });
    });

    // Helper: Redraw 3D Jumbotron CanvasTexture
    let lastJumboKey = '';
    const drawJumbotron = (force = false) => {
      const { room: r, player: p } = stateRef.current;
      const key = `${p.id}|${r.currentBidLakhs}|${r.highestBidderTeamId}|${r.phase}|${r.rtmCandidateTeamId}|${loadedImgRef.current.img ? 'img' : 'noimg'}`;
      if (!force && key === lastJumboKey) return;
      lastJumboKey = key;

      const ctx = boardCanvas.getContext('2d')!;
      ctx.clearRect(0, 0, 1024, 512);

      const bg = ctx.createLinearGradient(0, 0, 1024, 512);
      bg.addColorStop(0, '#071D49');
      bg.addColorStop(0.55, '#0B3B8C');
      bg.addColorStop(1, '#08255E');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1024, 512);

      ctx.strokeStyle = 'rgba(245, 196, 81, 0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(170, 260, 220, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#D4AF37';
      ctx.fillRect(0, 0, 1024, 12);

      const px = 48;
      const py = 54;
      const pw = 250;
      const ph = 310;
      ctx.save();
      drawRoundRect(ctx, px, py, pw, ph, 18);
      ctx.fillStyle = '#0B2353';
      ctx.fill();
      ctx.clip();

      const img = loadedImgRef.current.img;
      if (img && img.complete && img.naturalWidth > 0) {
        const aspect = img.naturalWidth / img.naturalHeight;
        let dw = pw;
        let dh = pw / aspect;
        if (dh < ph) {
          dh = ph;
          dw = ph * aspect;
        }
        const dx = px + (pw - dw) / 2;
        ctx.drawImage(img, dx, py, dw, dh);
      } else {
        ctx.fillStyle = '#123A82';
        ctx.fillRect(px, py, pw, ph);
        ctx.fillStyle = '#F5C451';
        ctx.font = '800 84px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(getPlayerInitials(p.name), px + pw / 2, py + ph / 2 - 12);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 28px monospace';
        ctx.fillText(`#${p.appearance.jerseyNumber}`, px + pw / 2, py + ph - 45);
      }
      ctx.restore();

      ctx.strokeStyle = '#D4AF37';
      ctx.lineWidth = 4;
      drawRoundRect(ctx, px, py, pw, ph, 18);
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#F5C451';
      ctx.font = '700 22px Outfit, sans-serif';
      ctx.fillText(
        `${p.setCode} · ${roleFullLabel(p.role).toUpperCase()} · ${p.isOverseas ? p.country.toUpperCase() : 'INDIA'}`,
        336,
        88
      );

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 50px Outfit, sans-serif';
      ctx.fillText(p.name, 336, 148, 640);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = '500 22px Plus Jakarta Sans, sans-serif';
      const styleLine =
        p.bowlingStyle !== 'None' ? `${p.battingStyle}  ·  ${p.bowlingStyle}` : p.battingStyle;
      ctx.fillText(styleLine, 336, 186, 640);

      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      drawRoundRect(ctx, 336, 212, 640, 88, 12);
      ctx.fill();

      const statCols = [
        { k: 'BASE', v: formatCurrency(p.basePriceLakhs) },
        { k: 'MATCHES', v: `${p.stats.matches}` },
        {
          k: p.stats.runs > 100 ? 'RUNS (SR)' : 'WICKETS',
          v:
            p.stats.runs > 100
              ? `${p.stats.runs} (${p.stats.strikeRate.toFixed(0)})`
              : `${p.stats.wickets}`,
        },
        {
          k: p.stats.wickets > 5 ? 'WKTS (ECON)' : 'AVERAGE',
          v:
            p.stats.wickets > 5
              ? `${p.stats.wickets} (${p.stats.economy.toFixed(2)})`
              : p.stats.average
              ? p.stats.average.toFixed(1)
              : '-',
        },
      ];
      statCols.forEach((sc, idx) => {
        const sx = 354 + idx * 158;
        ctx.fillStyle = '#93C5FD';
        ctx.font = '700 15px Outfit, sans-serif';
        ctx.fillText(sc.k, sx, 240);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 21px monospace';
        ctx.fillText(sc.v, sx, 278, 146);
      });

      ctx.fillStyle = '#FFFFFF';
      drawRoundRect(ctx, 336, 326, 640, 134, 16);
      ctx.fill();

      ctx.fillStyle = '#475569';
      ctx.font = '700 20px Outfit, sans-serif';
      ctx.fillText(
        r.highestBidderTeamId ? 'CURRENT HIGHEST BID' : 'OPENING BASE PRICE',
        366,
        366
      );

      ctx.fillStyle = '#0B3B8C';
      ctx.font = '800 58px monospace';
      ctx.fillText(formatCurrency(r.currentBidLakhs), 366, 434);

      if (r.highestBidderTeamId) {
        const leadF = FRANCHISES[r.highestBidderTeamId as TeamId];
        ctx.fillStyle = leadF.primaryColor;
        drawRoundRect(ctx, 738, 350, 212, 86, 14);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 34px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(leadF.shortName, 844, 396);
        ctx.font = '600 17px Plus Jakarta Sans, sans-serif';
        ctx.fillText('PADDLE UP', 844, 424);
        ctx.textAlign = 'left';
      }

      if (r.phase === 'sold_banner' || r.phase === 'unsold_banner') {
        const isSold = r.phase === 'sold_banner';
        ctx.save();
        ctx.fillStyle = isSold ? 'rgba(5, 150, 105, 0.94)' : 'rgba(185, 28, 28, 0.94)';
        drawRoundRect(ctx, 48, 384, 250, 76, 14);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 38px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(isSold ? 'SOLD!' : 'UNSOLD', 173, 435);
        ctx.restore();
      }

      boardTex.needsUpdate = true;
    };

    boardRedrawTriggerRef.current = () => drawJumbotron(true);

    // Helper: Redraw 3D Floating SOLD / UNSOLD Card
    let lastCardKey = '';
    const drawResultCard = () => {
      const { room: r, player: p } = stateRef.current;
      if (r.phase !== 'sold_banner' && r.phase !== 'unsold_banner') return;
      const key = `${p.id}|${r.phase}|${r.highestBidderTeamId}|${r.currentBidLakhs}|${r.rtmMatched}`;
      if (key === lastCardKey) return;
      lastCardKey = key;

      const ctx = cardCanvas.getContext('2d')!;
      const isSold = r.phase === 'sold_banner' && Boolean(r.highestBidderTeamId);
      const lead = r.highestBidderTeamId ? FRANCHISES[r.highestBidderTeamId as TeamId] : null;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, 640, 384);

      ctx.fillStyle = isSold && lead ? lead.primaryColor : '#991B1B';
      ctx.fillRect(0, 0, 640, 118);

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.font = '800 44px Outfit, sans-serif';
      ctx.fillText(isSold ? (r.rtmMatched ? 'SOLD VIA RTM!' : 'SOLD!') : 'UNSOLD', 320, 64);
      ctx.font = '700 22px Outfit, sans-serif';
      ctx.fillText(isSold && lead ? lead.name.toUpperCase() : 'MOVES TO RESERVE POOL', 320, 98);

      ctx.fillStyle = '#0B1D3A';
      ctx.font = '800 42px Outfit, sans-serif';
      ctx.fillText(p.name, 320, 200, 580);

      ctx.fillStyle = '#475569';
      ctx.font = '600 22px Plus Jakarta Sans, sans-serif';
      ctx.fillText(`${roleFullLabel(p.role)} · ${p.country}`, 320, 240);

      ctx.fillStyle = isSold ? '#0B3B8C' : '#991B1B';
      ctx.font = '800 56px monospace';
      ctx.fillText(
        isSold ? formatCurrency(r.currentBidLakhs) : `Base ${formatCurrency(p.basePriceLakhs)}`,
        320,
        328
      );

      cardTex.needsUpdate = true;
    };

    // Helper: Sync 10 Franchise Desks + Spring-Physics 3D Paddle Lift
    let hoveredTeamId: TeamId | null = null;
    let lastBidWaveSeq = -1;
    let bidWaveLife = 0;

    const syncDesks = (delta: number) => {
      const { room: r, myTeamId: mine, inspectedTeamId: insp } = stateRef.current;

      // Trigger rising bid pulse wave above newly raised paddle
      if (r.bidSeq !== lastBidWaveSeq && r.highestBidderTeamId && r.phase === 'bidding') {
        lastBidWaveSeq = r.bidSeq;
        const winDesk = desks.find((dItem) => dItem.teamId === r.highestBidderTeamId);
        if (winDesk) {
          bidWaveRing.position.set(winDesk.worldPos.x, winDesk.worldPos.y - 0.1, winDesk.worldPos.z);
          bidWaveRing.scale.set(1.1, 1.1, 1.1);
          bidWaveLife = 0.85;
        }
      }

      desks.forEach((dEntry) => {
        const teamState = r.teams[dEntry.teamId];
        const counts = getTeamCounts(teamState);
        const isLeading = r.highestBidderTeamId === dEntry.teamId;
        const isPassed = r.passedTeamIds.includes(dEntry.teamId);
        const isMine = mine === dEntry.teamId;
        const isInspected = insp === dEntry.teamId;
        const isHover = hoveredTeamId === dEntry.teamId;
        const f = FRANCHISES[dEntry.teamId];

        const sig = `${teamState.purseLakhs}|${counts.total}|${isLeading}|${isPassed}|${isMine}|${isInspected}`;
        if (sig !== dEntry.lastSignature) {
          dEntry.lastSignature = sig;
          const ctx = dEntry.screenCanvas.getContext('2d')!;
          ctx.fillStyle = isLeading ? '#FEF3C7' : isPassed ? '#1E293B' : '#0A2252';
          ctx.fillRect(0, 0, 256, 128);

          ctx.fillStyle = f.primaryColor;
          ctx.fillRect(0, 0, 256, 44);

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 26px Outfit, sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(f.shortName, 14, 31);

          ctx.textAlign = 'right';
          ctx.font = '700 18px Outfit, sans-serif';
          ctx.fillText(
            isLeading
              ? 'PADDLE UP'
              : isInspected
              ? 'VIEWING'
              : isMine
              ? 'YOURS'
              : isPassed
              ? 'PASSED'
              : `${counts.total}/25`,
            242,
            29
          );

          ctx.textAlign = 'center';
          ctx.fillStyle = isLeading ? '#92400E' : '#F5C451';
          ctx.font = '800 32px monospace';
          ctx.fillText(formatCurrency(teamState.purseLakhs), 128, 92);

          ctx.fillStyle = isLeading ? '#78350F' : '#CBD5E1';
          ctx.font = '600 15px monospace';
          ctx.fillText(`OS ${counts.overseas}/8 · RTM ${teamState.rtmLeft}`, 128, 117);

          dEntry.screenTex.needsUpdate = true;
        }

        // Second-order spring kinematics on Shoulder + Elbow + subtle forward torso lean
        const targetShoulder = isLeading ? -0.94 : 0.58;
        const stiffness = 155;
        const damping = 14;
        const accel =
          (targetShoulder - dEntry.shoulderAngle) * stiffness - dEntry.shoulderVel * damping;
        dEntry.shoulderVel += accel * delta;
        dEntry.shoulderAngle += dEntry.shoulderVel * delta;
        dEntry.shoulderPivot.rotation.x = dEntry.shoulderAngle;

        const targetElbow = isLeading ? -0.36 : 0.42;
        dEntry.elbowAngle = THREE.MathUtils.damp(dEntry.elbowAngle, targetElbow, 12, delta);
        dEntry.elbowPivot.rotation.x = dEntry.elbowAngle;

        const targetLean = isLeading ? 0.08 : 0;
        dEntry.leadBidderRoot.rotation.x = THREE.MathUtils.damp(
          dEntry.leadBidderRoot.rotation.x,
          targetLean,
          8,
          delta
        );

        const targetRing = isLeading
          ? 0.95
          : isInspected
          ? 0.72
          : isHover
          ? 0.55
          : isMine
          ? 0.35
          : 0.08;
        dEntry.glowRingMat.opacity = THREE.MathUtils.damp(
          dEntry.glowRingMat.opacity,
          targetRing,
          10,
          delta
        );
        dEntry.beamMat.opacity = THREE.MathUtils.damp(
          dEntry.beamMat.opacity,
          isLeading ? 0.19 : isInspected ? 0.09 : 0,
          8,
          delta
        );
      });
    };

    // Raycasting on 3D Franchise Desks (Click + Throttled Hover Cursor)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let lastHoverCheck = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 55) return;
      lastHoverCheck = now;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableTargets, false);
      const hitTid = (hits[0]?.object.userData.teamId as TeamId | undefined) || null;
      hoveredTeamId = hitTid;
      renderer.domElement.style.cursor = hitTid ? 'pointer' : 'grab';
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 9) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableTargets, false);
      if (hits.length > 0) {
        const teamId = hits[0].object.userData.teamId as TeamId | undefined;
        if (teamId) {
          callbacksRef.current.onSelectTeamDesk(teamId);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // 8. Hardware-GPU Post-Processing Pipeline (Bloom on gold LEDs & spotlights; skipped cleanly on software WebGL)
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.setSize(width, height);
      composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.26,
        0.42,
        0.92
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    // 9. Custom GLB/GLTF Model Slot Manager (zero 404s by default; mounts user-uploaded or URL .glb rigs)
    const activeCustomAssets: Partial<Record<StudioModelSlot, LoadedGltfAsset[]>> = {};
    const slotAbortControllers: Partial<Record<StudioModelSlot, AbortController>> = {};
    const slotVersions: Record<StudioModelSlot, number> = {
      auctioneer: 0,
      centerpiece: 0,
      stageProp: 0,
    };

    const clearSlotAssets = (slot: StudioModelSlot) => {
      const list = activeCustomAssets[slot];
      if (list) {
        list.forEach((asset) => {
          asset.group.parent?.remove(asset.group);
          asset.dispose();
        });
        delete activeCustomAssets[slot];
      }
      if (slot === 'auctioneer') {
        auctioneerRig.root.visible = true;
        auctLeftArm.visible = true;
      } else if (slot === 'centerpiece') {
        trophyCups.forEach((cup) => {
          cup.visible = true;
        });
      }
    };

    const applyStudioSlots = (nextSlots?: StudioSlotsState) => {
      if (!nextSlots) return;
      (['auctioneer', 'centerpiece', 'stageProp'] as StudioModelSlot[]).forEach((slot) => {
        const cfg = nextSlots[slot];
        slotAbortControllers[slot]?.abort();

        if (!cfg || cfg.sourceType === 'procedural') {
          clearSlotAssets(slot);
          callbacksRef.current.onSlotAnimationsDetected?.(slot, []);
          return;
        }

        const version = ++slotVersions[slot];
        const ac = new AbortController();
        slotAbortControllers[slot] = ac;

        if (slot === 'centerpiece') {
          Promise.all([
            loadGltfForSlot({ config: cfg, isSoftwareGl, maxAniso, signal: ac.signal }),
            loadGltfForSlot({ config: cfg, isSoftwareGl, maxAniso, signal: ac.signal }),
          ])
            .then(([leftAsset, rightAsset]) => {
              if (ac.signal.aborted || version !== slotVersions[slot]) {
                leftAsset?.dispose();
                rightAsset?.dispose();
                return;
              }
              clearSlotAssets('centerpiece');
              if (leftAsset && rightAsset) {
                trophyCups.forEach((cup) => {
                  cup.visible = false;
                });
                trophyCustomMountGroups[0].add(leftAsset.group);
                trophyCustomMountGroups[1].add(rightAsset.group);
                activeCustomAssets.centerpiece = [leftAsset, rightAsset];
                callbacksRef.current.onSlotAnimationsDetected?.('centerpiece', leftAsset.clipNames);
              }
            })
            .catch((err) => {
              if (!ac.signal.aborted) {
                callbacksRef.current.onSlotLoadError?.(
                  slot,
                  err instanceof Error ? err.message : 'Unable to load GLB model.'
                );
              }
            });
          return;
        }

        loadGltfForSlot({ config: cfg, isSoftwareGl, maxAniso, signal: ac.signal })
          .then((asset) => {
            if (ac.signal.aborted || version !== slotVersions[slot]) {
              asset?.dispose();
              return;
            }
            clearSlotAssets(slot);
            if (!asset) return;

            if (slot === 'auctioneer') {
              auctioneerRig.root.visible = false;
              auctLeftArm.visible = false;
              auctioneerCustomMount.add(asset.group);
            } else {
              stagePropCustomMount.add(asset.group);
            }
            activeCustomAssets[slot] = [asset];
            callbacksRef.current.onSlotAnimationsDetected?.(slot, asset.clipNames);
          })
          .catch((err) => {
            if (!ac.signal.aborted) {
              callbacksRef.current.onSlotLoadError?.(
                slot,
                err instanceof Error ? err.message : 'Unable to load GLB model.'
              );
            }
          });
      });
    };

    studioSlotSyncRef.current = applyStudioSlots;
    if (latestSlotsRef.current) {
      applyStudioSlots(latestSlotsRef.current);
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    drawJumbotron(true);

    const clock = new THREE.Clock();
    let frameId = 0;
    let gavelAngle = 0.25;
    let shockScale = 1;
    let shockOpacity = 0;
    let cardScale = 0.001;
    let cardRotY = Math.PI;
    let prevPhase = '';
    let confettiLife = 0;
    let auctioneerHeadYaw = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext | null;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = requestAnimationFrame(cb);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (contextLost) {
        frameId = requestAnimationFrame(tick);
        return;
      }
      const delta = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;
      const { room: r, remainingMs: remMs, cameraPreset: preset } = stateRef.current;

      drawJumbotron(false);
      drawResultCard();
      syncDesks(delta);

      // Update any rigged GLB AnimationMixers
      (['auctioneer', 'centerpiece', 'stageProp'] as StudioModelSlot[]).forEach((slot) => {
        const list = activeCustomAssets[slot];
        if (!list) return;
        for (let i = 0; i < list.length; i++) {
          list[i].mixer?.update(delta);
        }
      });

      // Living stadium kinematics: scrolling overhead LED fascia + glinting championship trophies
      fasciaTex.offset.x = (fasciaTex.offset.x + delta * 0.025) % 1;
      for (let i = 0; i < trophyCups.length; i++) {
        trophyCups[i].rotation.y += delta * 0.45;
      }

      // Auctioneer & Co-Host expressive breathing and bidder head-tracking
      const leadDesk = r.highestBidderTeamId
        ? desks.find((dItem) => dItem.teamId === r.highestBidderTeamId)
        : null;
      const targetAuctYaw = leadDesk ? Math.sin(leadDesk.theta) * 0.36 : Math.sin(elapsed * 0.6) * 0.08;
      auctioneerHeadYaw = THREE.MathUtils.damp(auctioneerHeadYaw, targetAuctYaw, 6, delta);
      auctioneerRig.headGroup.rotation.y = auctioneerHeadYaw;
      auctioneerRig.headGroup.rotation.x =
        r.phase === 'bidding' && remMs > 0 && remMs <= 4500 ? Math.sin(elapsed * 5) * 0.06 : 0;
      coHostRig.headGroup.rotation.y = 0.14 + Math.sin(elapsed * 0.85) * 0.08;
      coHostRig.headGroup.rotation.x = -0.04 + Math.sin(elapsed * 1.1) * 0.03;

      // Animate subtle gold bid pulse halo around tabletop rim (never obscures faces)
      if (bidWaveLife > 0) {
        bidWaveLife -= delta;
        bidWaveRing.position.y += 0.35 * delta;
        const sc = 1.25 + (0.85 - bidWaveLife) * 0.9;
        bidWaveRing.scale.set(sc, sc, sc);
        bidWaveMat.opacity = Math.max(0, (bidWaveLife / 0.85) * 0.32);
      } else {
        bidWaveMat.opacity = 0;
      }

      if (r.phase !== prevPhase) {
        if (r.phase === 'sold_banner') {
          gavelAngle = -0.05;
          shockScale = 1;
          shockOpacity = 0.95;
          confettiLife = 2.2;
          confettiMesh.visible = true;

          const winF = r.highestBidderTeamId
            ? FRANCHISES[r.highestBidderTeamId as TeamId]
            : null;
          _primaryConfettiColor.set(winF ? winF.primaryColor : '#0B3B8C');
          _accentConfettiColor.set(winF ? winF.secondaryColor : '#FFFFFF');

          confettiParticles.forEach((pt, idx) => {
            pt.x = ((idx % 5) - 2) * 0.25;
            pt.y = 2.4;
            pt.z = -1.4;
            pt.vx = ((idx % 11) - 5) * 0.78;
            pt.vy = 2.7 + (idx % 6) * 0.85;
            pt.vz = (((idx * 3) % 11) - 5) * 0.78;
            _tmpColor.copy(
              idx % 3 === 0 ? _goldHexColor : idx % 3 === 1 ? _primaryConfettiColor : _accentConfettiColor
            );
            confettiMesh.setColorAt(idx, _tmpColor);
          });
          if (confettiMesh.instanceColor) {
            confettiMesh.instanceColor.needsUpdate = true;
          }

          activeCustomAssets.auctioneer?.[0]?.playByKeywords(['gavel', 'celebrate', 'cheer', 'win'], true);
        } else if (r.phase === 'unsold_banner') {
          gavelAngle = -0.02;
        } else if (r.phase === 'bidding') {
          activeCustomAssets.auctioneer?.[0]?.playByKeywords(['idle', 'talk', 'stand'], false);
        }
        prevPhase = r.phase;
      }

      let targetGavel = 0.18;
      if (r.phase === 'bidding' && r.highestBidderTeamId && remMs > 0 && remMs <= 4500) {
        targetGavel = 0.56 + Math.sin(elapsed * 9) * 0.16;
      } else if (r.phase === 'sold_banner' || r.phase === 'unsold_banner') {
        targetGavel = -0.05;
      }
      gavelAngle = THREE.MathUtils.damp(gavelAngle, targetGavel, 14, delta);
      gavelPivot.rotation.z = gavelAngle;

      if (shockOpacity > 0.01) {
        shockScale = THREE.MathUtils.damp(shockScale, 9.0, 4, delta);
        shockOpacity = THREE.MathUtils.damp(shockOpacity, 0, 5, delta);
        shockRing.scale.set(shockScale, shockScale, 1);
        shockMat.opacity = shockOpacity;
      }

      const showCard = r.phase === 'sold_banner' || r.phase === 'unsold_banner';
      cardScale = THREE.MathUtils.damp(cardScale, showCard ? 1 : 0.001, 8, delta);
      cardRotY = THREE.MathUtils.damp(cardRotY, showCard ? 0 : Math.PI, 7, delta);
      soldCardGroup.visible = cardScale > 0.02;
      soldCardGroup.scale.set(cardScale, cardScale, cardScale);
      soldCardGroup.rotation.y = cardRotY;

      if (confettiLife > 0) {
        confettiLife -= delta;
        for (let i = 0; i < confettiCount; i++) {
          const pt = confettiParticles[i];
          pt.vy -= 7.2 * delta;
          pt.x += pt.vx * delta;
          pt.y += pt.vy * delta;
          pt.z += pt.vz * delta;
          pt.rot += 5 * delta;
          _dummyObj.position.set(pt.x, Math.max(0.05, pt.y), pt.z);
          _dummyObj.rotation.set(pt.rot, pt.rot * 0.7, 0);
          _dummyObj.scale.set(1, 1, 1);
          _dummyObj.updateMatrix();
          confettiMesh.setMatrixAt(i, _dummyObj.matrix);
        }
        confettiMesh.instanceMatrix.needsUpdate = true;
        if (confettiLife <= 0) confettiMesh.visible = false;
      }

      if (cameraFollowActiveRef.current) {
        const focusTid = focusTeamGoalRef.current;
        const { myTeamId: mine } = stateRef.current;
        const isNarrow = viewportAspect < 0.95;
        if (focusTid) {
          const desk = desks.find((dItem) => dItem.teamId === focusTid);
          if (desk) {
            _camTargetPos.copy(desk.camFocusPos);
            _camTargetLook.copy(desk.camLookPos);
            if (isNarrow) {
              const pullback = Math.min(1.4, 1 + (0.95 - viewportAspect) * 0.55);
              _camTargetPos.sub(_camTargetLook).multiplyScalar(pullback).add(_camTargetLook);
            }
          }
        } else if (
          preset === 'table' ||
          (preset === 'broadcast' && broadcastShotModeRef.current === 'table')
        ) {
          const targetTid = r.highestBidderTeamId || mine || TEAM_IDS[0];
          const desk = desks.find((dItem) => dItem.teamId === targetTid);
          if (desk) {
            _camTargetPos.copy(desk.camFocusPos);
            _camTargetLook.copy(desk.camLookPos);
            if (isNarrow) {
              const pullback = Math.min(1.4, 1 + (0.95 - viewportAspect) * 0.55);
              _camTargetPos.sub(_camTargetLook).multiplyScalar(pullback).add(_camTargetLook);
            }
          } else {
            _camTargetPos.set(...PRESET_VIEWS.stage.pos);
            _camTargetLook.set(...PRESET_VIEWS.stage.look);
          }
        } else {
          const viewKey = preset === 'wide' || preset === 'arc' ? preset : 'stage';
          const v = PRESET_VIEWS[viewKey];
          _camTargetPos.set(...v.pos);
          _camTargetLook.set(...v.look);
          if (isNarrow) {
            const pullback = Math.min(1.45, 1 + (0.95 - viewportAspect) * 0.65);
            _camTargetLook.y -= 0.25;
            _camTargetPos.sub(_camTargetLook).multiplyScalar(pullback).add(_camTargetLook);
          }
        }

        if (snapCameraNextRef.current) {
          camera.position.copy(_camTargetPos);
          controls.target.copy(_camTargetLook);
          snapCameraNextRef.current = false;
          cameraFollowActiveRef.current = false;
        } else {
          const camLambda = preset === 'table' || preset === 'broadcast' ? 10.5 : 7.5;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _camTargetPos.x, camLambda, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _camTargetPos.y, camLambda, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _camTargetPos.z, camLambda, delta);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _camTargetLook.x, camLambda, delta);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _camTargetLook.y, camLambda, delta);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _camTargetLook.z, camLambda, delta);

          if (camera.position.distanceTo(_camTargetPos) < 0.08) {
            cameraFollowActiveRef.current = false;
          }
        }
      }

      controls.update();
      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    frameId = requestAnimationFrame(tick);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      if (!w || !h) return;
      viewportAspect = w / h;
      const isPortrait = w < h;
      const crossedOrientation = isPortrait !== prevIsPortrait;
      prevIsPortrait = isPortrait;

      camera.aspect = viewportAspect;
      camera.fov = computeAdaptiveFov(viewportAspect);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      const pr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
      renderer.setPixelRatio(pr);
      if (composer) {
        composer.setPixelRatio(pr);
        composer.setSize(w, h);
        bloomPass?.resolution.set(w, h);
      }

      if (crossedOrientation) {
        const preset = stateRef.current.cameraPreset;
        const viewKey = preset === 'wide' || preset === 'arc' ? preset : 'stage';
        const v = PRESET_VIEWS[viewKey];
        _camTargetPos.set(...v.pos);
        _camTargetLook.set(...v.look);
        if (viewportAspect < 0.95) {
          const pullback = Math.min(1.45, 1 + (0.95 - viewportAspect) * 0.65);
          _camTargetLook.y -= 0.25;
          _camTargetPos.sub(_camTargetLook).multiplyScalar(pullback).add(_camTargetLook);
        }
        camera.position.copy(_camTargetPos);
        controls.target.copy(_camTargetLook);
        cameraFollowActiveRef.current = true;
        snapCameraNextRef.current = true;
      }

      if (!contextLost) {
        controls.update();
        if (composer) composer.render();
        else renderer.render(scene, camera);
      }
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost, false);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored, false);
      (['auctioneer', 'centerpiece', 'stageProp'] as StudioModelSlot[]).forEach((slot) => {
        slotAbortControllers[slot]?.abort();
        clearSlotAssets(slot);
      });
      composer?.dispose();
      controls.dispose();
      disposables.forEach((item) => item.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Sync runtime updates to custom .glb/.gltf Studio Model Slots without resetting WebGL
  useEffect(() => {
    studioSlotSyncRef.current(studioSlots);
  }, [studioSlots]);

  if (webglError) {
    const leaderTeam =
      room.highestBidderTeamId && room.highestBidderTeamId in FRANCHISES
        ? FRANCHISES[room.highestBidderTeamId as TeamId]
        : null;
    const bidVal = room.currentBidLakhs || player.basePriceLakhs;
    const photoUrl = getPlayerPhotoUrl(player.id);
    return (
      <div
        role="region"
        aria-label="Broadcast Stage"
        className="w-full h-full flex flex-col items-center justify-center px-3 sm:px-6 py-4 bg-gradient-to-b from-[#071535] via-[#0b1f4d] to-[#050d24] text-white select-none overflow-y-auto"
      >
        <div className="w-full max-w-4xl rounded-2xl border border-[#f5c451]/35 bg-[#09183a]/90 shadow-2xl p-3.5 sm:p-5 flex flex-col gap-3 sm:gap-4 my-auto">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-white/10 pb-3 sm:pb-4">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-xl bg-slate-900 border border-amber-400/40 overflow-hidden flex items-center justify-center shrink-0">
                {photoUrl ? (
                  <img src={photoUrl} alt={player.name} className="w-full h-full object-cover object-top" />
                ) : (
                  <span className="text-lg sm:text-xl font-black text-amber-300">{getPlayerInitials(player.name)}</span>
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[11px] sm:text-xs font-bold uppercase tracking-widest text-amber-400">
                  Live Broadcast Stage · {roleFullLabel(player.role)}
                </div>
                <h2 className="text-lg sm:text-2xl font-black tracking-tight text-white truncate">{player.name}</h2>
                <div className="text-xs text-slate-300 mt-0.5">
                  {player.country} · Base {formatCurrency(player.basePriceLakhs)}
                </div>
              </div>
            </div>
            <div className="flex sm:flex-col items-baseline sm:items-end justify-between gap-2 text-left sm:text-right">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                {room.highestBidderTeamId ? 'Current Bid' : 'Opening Bid'}
              </div>
              <div className="text-2xl sm:text-3xl font-black text-amber-300">{formatCurrency(bidVal)}</div>
              <div className="text-xs font-bold sm:mt-1" style={{ color: leaderTeam?.primaryColor || '#94a3b8' }}>
                {leaderTeam ? `Held by ${leaderTeam.shortName}` : 'Awaiting Opening Paddle'}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {TEAM_IDS.map((tid) => {
              const team = FRANCHISES[tid];
              const state = room.teams[tid];
              const isLeader = room.highestBidderTeamId === tid;
              const isSelected = inspectedTeamId === tid || myTeamId === tid;
              return (
                <button
                  key={tid}
                  type="button"
                  onClick={() => onSelectTeamDesk(tid)}
                  className={`rounded-lg px-2.5 py-2 text-left border transition cursor-pointer ${
                    isLeader
                      ? 'bg-amber-400/20 border-amber-400'
                      : isSelected
                      ? 'bg-white/10 border-sky-400/70'
                      : 'bg-white/5 border-white/10 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black" style={{ color: team.primaryColor }}>
                      {team.shortName}
                    </span>
                    <span className="text-[10px] text-slate-300">{state?.squad.length ?? 0}/25</span>
                  </div>
                  <div className="text-[11px] font-bold text-white/90 mt-0.5">
                    {formatCurrency(state?.purseLakhs ?? 0)}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className="w-full h-full touch-none select-none"
      aria-label="Immersive 3D IPL Auction Room"
    />
  );
};
