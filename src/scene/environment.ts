import * as THREE from 'three';
import { Candidate, StationZone, hasCandidateImage } from '../types';
import { drawCandidateVisualOnCanvas } from '../utils/candidateImage';

export interface StationLocation {
  zone: StationZone;
  position: THREE.Vector3;
  name: string;
  stepNumber: number;
}

export interface EnvironmentResult {
  sceneGroup: THREE.Group;
  stationLocations: StationLocation[];
  updateBillboardTexture: (
    results: { id: string; title: string; votes: number; percent: number }[],
    totalVotes: number,
    pollTitle?: string,
    isClosed?: boolean,
    options?: { hideResults?: boolean; scheduledDeadlineText?: string }
  ) => void;
  updateBeaconActive: (currentStep: number) => void;
  updateBannerTitle: (title: string, sub?: string) => void;
  updateElectionPosterWall: (pollTitle: string, candidates: Candidate[]) => void;
  setWinterTheme: (enabled: boolean) => void;
  setCinemaTheme: (enabled: boolean) => void;
  updateWallCutaway: (cameraPos: THREE.Vector3, targetPos: THREE.Vector3, dt: number) => void;
  update: (dt: number) => void;
  ballotBoxMesh: THREE.Group;
}

// ========================================================
// Rounded Geometry Helpers (Clay / Diorama Soft Silhouettes)
// ========================================================
function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw * 0.9, hh * 0.9);

  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

/**
 * Horizontal rounded slab (rounded corners in X-Z plane, thickness along Y).
 * Ideal for wooden tabletops, ballot box body/lid, rugs, and plinths.
 */
function createRoundedSlabGeometry(
  width: number,
  height: number,
  depth: number,
  cornerRadius: number,
  bevelSize = 0.02
): THREE.BufferGeometry {
  const b = Math.min(bevelSize, height * 0.35, width * 0.15, depth * 0.15);
  const innerW = Math.max(0.02, width - b * 2);
  const innerD = Math.max(0.02, depth - b * 2);
  const innerH = Math.max(0.005, height - b * 2);
  const shape = createRoundedRectShape(innerW, innerD, Math.max(0.01, cornerRadius - b));

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerH,
    bevelEnabled: b > 0.001,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();
  return geo;
}

/**
 * Vertical rounded panel (rounded corners in X-Y plane, thickness along Z).
 * Ideal for billboard casing, pastel room partitions, and rounded signboards.
 */
function createRoundedPanelGeometry(
  width: number,
  height: number,
  depth: number,
  cornerRadius: number,
  bevelSize = 0.02
): THREE.BufferGeometry {
  const b = Math.min(bevelSize, depth * 0.35, width * 0.15, height * 0.15);
  const innerW = Math.max(0.02, width - b * 2);
  const innerH = Math.max(0.02, height - b * 2);
  const innerD = Math.max(0.005, depth - b * 2);
  const shape = createRoundedRectShape(innerW, innerH, Math.max(0.01, cornerRadius - b));

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerD,
    bevelEnabled: b > 0.001,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geo.center();
  return geo;
}

// Deterministic pseudo-random helper so procedural textures look clean and repeatable
function seededNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

// ========================================================
// Procedural Warm Wood & Matte Fabric Canvas Textures
// ========================================================

// Warm Light Oak Wood Floor Texture (Entrance & Waiting Aisle)
function createWarmOakFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#E6CEB0';
  ctx.fillRect(0, 0, 1024, 1024);

  const plankH = 64;
  const plankW = 256;

  for (let row = 0; row < 1024 / plankH; row++) {
    const y = row * plankH;
    const shift = (row % 2) * (plankW / 2);
    for (let col = -1; col <= 1024 / plankW + 1; col++) {
      const x = col * plankW - shift;
      const n = seededNoise(row * 31 + col * 17) - 0.5;

      // Soft warm honey-oak variation
      const r = Math.round(231 + n * 16);
      const g = Math.round(205 + n * 14);
      const b = Math.round(172 + n * 12);
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fillRect(x + 1, y + 1, plankW - 2, plankH - 2);

      // Gentle wood grain wisps
      ctx.fillStyle = 'rgba(168, 129, 88, 0.12)';
      for (let gIdx = 0; gIdx < 5; gIdx++) {
        const gx = x + seededNoise(row * 73 + col * 19 + gIdx * 7) * (plankW - 40);
        const gy = y + 6 + gIdx * 11;
        const gw = 40 + seededNoise(row * 29 + gIdx * 11) * 90;
        ctx.fillRect(gx, gy, gw, 1.5);
      }

      // Soft highlight along upper plank bevel
      ctx.fillStyle = 'rgba(255, 248, 236, 0.18)';
      ctx.fillRect(x + 2, y + 2, plankW - 4, 2);
    }
  }

  // Soft warm plank seams
  ctx.strokeStyle = 'rgba(158, 125, 92, 0.34)';
  ctx.lineWidth = 1.6;
  for (let y = 0; y <= 1024; y += plankH) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1024, y);
    ctx.stroke();
  }
  for (let row = 0; row < 1024 / plankH; row++) {
    const y = row * plankH;
    const shift = (row % 2) * (plankW / 2);
    for (let col = -1; col <= 1024 / plankW + 1; col++) {
      const x = col * plankW - shift;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + plankH);
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4.5, 3.8);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Matte Light-Beige Woven Mat Texture (Central Polling Area)
function createCentralBeigeMatTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#F2EAE0';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle woven linen grain
  for (let y = 0; y < 512; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? 'rgba(216, 200, 180, 0.22)' : 'rgba(255, 251, 246, 0.28)';
    ctx.fillRect(0, y, 512, 3);
  }
  for (let x = 0; x < 512; x += 8) {
    ctx.fillStyle = x % 16 === 0 ? 'rgba(210, 193, 173, 0.16)' : 'rgba(255, 252, 247, 0.2)';
    ctx.fillRect(x, 0, 3, 512);
  }

  // Soft speckling for tactile clay-diorama feel
  for (let i = 0; i < 650; i++) {
    const sx = seededNoise(i * 13.1) * 512;
    const sy = seededNoise(i * 29.7) * 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(195, 176, 154, 0.14)' : 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(sx, sy, 2.5, 2.5);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 4);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Warm Light-Wood Wainscoting Beadboard Texture
function createWainscotingTexture(repeatX: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#E2C39D';
  ctx.fillRect(0, 0, 512, 256);

  const slatW = 32;
  for (let x = 0; x < 512; x += slatW) {
    const shade = (seededNoise(x * 0.37) - 0.5) * 10;
    ctx.fillStyle = `rgb(${Math.round(226 + shade)}, ${Math.round(195 + shade * 0.9)}, ${Math.round(157 + shade * 0.8)})`;
    ctx.fillRect(x + 1, 0, slatW - 2, 256);

    // Subtle groove shadow + highlight
    ctx.fillStyle = 'rgba(156, 118, 80, 0.32)';
    ctx.fillRect(x, 0, 2, 256);
    ctx.fillStyle = 'rgba(255, 246, 234, 0.22)';
    ctx.fillRect(x + 2, 0, 1.5, 256);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.repeat.set(repeatX, 1);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Warm Diorama Sign Canvas Maker (Pastel header pill + warm cream card)
function createSignTexture(title: string, sub: string, bgColor = '#5DAE74'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFBF5';
  ctx.fillRect(0, 0, 512, 256);

  // Soft warm border
  ctx.strokeStyle = '#E6D6C3';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 246);

  // Rounded pastel header band
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(18, 18, 476, 80, 18);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 34px "Pretendard", "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 59);

  // Body text in warm cocoa
  ctx.fillStyle = '#3F3128';
  ctx.font = '700 26px "Pretendard", "Noto Sans KR", sans-serif';
  ctx.fillText(sub, 256, 150);

  ctx.fillStyle = '#8C7A6B';
  ctx.font = '600 20px "Pretendard", "Noto Sans KR", sans-serif';
  ctx.fillText('보트버스 선거관리위원회', 256, 208);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// ========================================================
// Procedural Boutique Cinema Textures (Dark Walnut, Velvet Carpet, Brass Molding, Night Vista)
// ========================================================
function createCinemaWalnutFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#24202B';
  ctx.fillRect(0, 0, 1024, 1024);

  const plankH = 64;
  const plankW = 256;

  for (let row = 0; row < 1024 / plankH; row++) {
    const y = row * plankH;
    const shift = (row % 2) * (plankW / 2);
    for (let col = -1; col <= 1024 / plankW + 1; col++) {
      const x = col * plankW - shift;
      const n = seededNoise(row * 37 + col * 23) - 0.5;
      const r = Math.round(38 + n * 10);
      const g = Math.round(33 + n * 8);
      const b = Math.round(45 + n * 10);
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fillRect(x + 1, y + 1, plankW - 2, plankH - 2);

      // Subtle dark-walnut wood grain
      ctx.fillStyle = 'rgba(212, 175, 55, 0.04)';
      for (let gIdx = 0; gIdx < 4; gIdx++) {
        const gx = x + seededNoise(row * 59 + col * 13 + gIdx * 9) * (plankW - 50);
        const gy = y + 8 + gIdx * 13;
        const gw = 45 + seededNoise(row * 19 + gIdx * 17) * 85;
        ctx.fillRect(gx, gy, gw, 1.5);
      }

      ctx.fillStyle = 'rgba(255, 236, 205, 0.045)';
      ctx.fillRect(x + 2, y + 2, plankW - 4, 1.5);
    }
  }

  ctx.strokeStyle = 'rgba(14, 12, 19, 0.62)';
  ctx.lineWidth = 1.6;
  for (let y = 0; y <= 1024; y += plankH) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1024, y);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4.5, 3.8);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createCinemaRedCarpetTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#8B1E2F';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle plush velvet weave
  for (let y = 0; y < 512; y += 6) {
    ctx.fillStyle = y % 12 === 0 ? 'rgba(164, 42, 62, 0.24)' : 'rgba(92, 15, 28, 0.22)';
    ctx.fillRect(0, y, 512, 2.5);
  }
  for (let i = 0; i < 700; i++) {
    const sx = seededNoise(i * 17.3) * 512;
    const sy = seededNoise(i * 31.9) * 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(212, 175, 55, 0.06)' : 'rgba(56, 8, 16, 0.18)';
    ctx.fillRect(sx, sy, 2, 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createCinemaWainscotingTexture(repeatX: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#252131';
  ctx.fillRect(0, 0, 512, 256);

  const panelW = 64;
  for (let x = 0; x < 512; x += panelW) {
    ctx.fillStyle = '#1E1A28';
    ctx.fillRect(x + 6, 18, panelW - 12, 220);

    ctx.strokeStyle = 'rgba(212, 175, 55, 0.36)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 8, 20, panelW - 16, 216);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.repeat.set(repeatX, 1);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createCinemaSignTexture(
  title: string,
  sub: string,
  accentColor = '#8B1E2F'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#171421';
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = '#D4AF37';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 244);

  ctx.strokeStyle = 'rgba(212, 175, 55, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, 484, 228);

  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.roundRect(22, 22, 468, 78, 14);
  ctx.fill();

  ctx.strokeStyle = 'rgba(246, 211, 101, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#FFF5D6';
  ctx.font = 'bold 31px "Pretendard", "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 62);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 25px "Pretendard", "Noto Sans KR", sans-serif';
  ctx.fillText(sub, 256, 150);

  ctx.fillStyle = '#D4AF37';
  ctx.font = '600 19px "Pretendard", "Noto Sans KR", sans-serif';
  ctx.fillText('보트버스 선거관리위원회 · CINEMA', 256, 206);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createNightCinemaWindowTexture(seedOffset: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 448;
  const ctx = c.getContext('2d')!;

  // Deep midnight-indigo lounge sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, 448);
  skyGrad.addColorStop(0, '#0B0F1D');
  skyGrad.addColorStop(0.48, '#151D36');
  skyGrad.addColorStop(0.82, '#272643');
  skyGrad.addColorStop(1, '#3B2B3D');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, 768, 448);

  // Soft golden crescent moon & twilight glow
  const moonX = seedOffset === 0 ? 585 : 195;
  const moonY = 86;
  const moonHalo = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 110);
  moonHalo.addColorStop(0, 'rgba(255, 232, 178, 0.72)');
  moonHalo.addColorStop(0.4, 'rgba(245, 196, 112, 0.22)');
  moonHalo.addColorStop(1, 'rgba(245, 196, 112, 0)');
  ctx.fillStyle = moonHalo;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 110, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFF2C6';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#11172C';
  ctx.beginPath();
  ctx.arc(moonX + 8, moonY - 5, 19, 0, Math.PI * 2);
  ctx.fill();

  // Subtle stars
  for (let i = 0; i < 34; i++) {
    const sx = seededNoise(i * 19 + seedOffset * 41) * 768;
    const sy = seededNoise(i * 29 + seedOffset * 67) * 200;
    const sr = 1 + seededNoise(i * 11) * 1.8;
    ctx.fillStyle = `rgba(255, 246, 220, ${0.35 + seededNoise(i * 7) * 0.55})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // City skyline silhouettes with warm glowing lounge windows
  const buildings = [
    { x: 18, w: 78, h: 175, c: '#121629' },
    { x: 88, w: 94, h: 235, c: '#171C33' },
    { x: 174, w: 72, h: 155, c: '#111526' },
    { x: 238, w: 108, h: 262, c: '#191E36' },
    { x: 338, w: 84, h: 192, c: '#14192D' },
    { x: 414, w: 112, h: 248, c: '#181D34' },
    { x: 518, w: 78, h: 168, c: '#121628' },
    { x: 586, w: 104, h: 224, c: '#171C31' },
    { x: 682, w: 86, h: 186, c: '#13182B' },
  ];

  buildings.forEach((b, bIdx) => {
    const topY = 448 - b.h;
    ctx.fillStyle = b.c;
    ctx.fillRect(b.x, topY, b.w, b.h);

    const cols = Math.max(2, Math.floor((b.w - 16) / 16));
    const rows = Math.max(4, Math.floor((b.h - 24) / 20));
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const lit = seededNoise(bIdx * 97 + r * 13 + col * 29 + seedOffset * 53) > 0.36;
        if (!lit) continue;
        const wx = b.x + 10 + col * 16;
        const wy = topY + 14 + r * 20;
        const warmPick = seededNoise(bIdx * 31 + r * 7 + col * 17);
        ctx.fillStyle =
          warmPick > 0.65
            ? 'rgba(255, 216, 128, 0.88)'
            : warmPick > 0.25
            ? 'rgba(255, 236, 185, 0.78)'
            : 'rgba(244, 162, 126, 0.72)';
        ctx.fillRect(wx, wy, 9, 11);
      }
    }
  });

  // Warm city bokeh horizon lights
  const bokehColors = [
    'rgba(255, 206, 115, 0.28)',
    'rgba(244, 122, 132, 0.22)',
    'rgba(255, 235, 175, 0.25)',
  ];
  for (let k = 0; k < 16; k++) {
    const bx = 30 + seededNoise(k * 23 + seedOffset * 17) * 708;
    const by = 330 + seededNoise(k * 41 + seedOffset * 31) * 95;
    const br = 14 + seededNoise(k * 13) * 24;
    ctx.fillStyle = bokehColors[k % bokehColors.length];
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ========================================================
// Procedural Korean Flag (Taegeukgi) following exact National Flag Act (국기법) proportions
// NOTE: Strictly preserved verbatim without modification.
// ========================================================
function createKoreanFlagTexture(): THREE.CanvasTexture {
  const width = 900;
  const height = 600;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // White background + subtle frame border for crisp contrast on off-white wall
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, width - 4, height - 4);

  const cx = width / 2; // 450
  const cy = height / 2; // 300
  const D = height / 2; // 300 (Taegeuk diameter = 1/2 height)
  const R = D / 2; // 150 (Taegeuk radius)
  const alpha = Math.atan2(2, 3); // Exact diagonal angle (~33.69 deg)

  // 1. Red upper half-circle (clockwise in Canvas 2D from top-left Math.PI+alpha to bottom-right alpha)
  ctx.fillStyle = '#CD2E3A';
  ctx.beginPath();
  ctx.arc(cx, cy, R, Math.PI + alpha, alpha, false);
  ctx.closePath();
  ctx.fill();

  // 2. Blue lower half-circle (clockwise in Canvas 2D from bottom-right alpha to top-left Math.PI+alpha)
  ctx.fillStyle = '#0047A0';
  ctx.beginPath();
  ctx.arc(cx, cy, R, alpha, Math.PI + alpha, false);
  ctx.closePath();
  ctx.fill();

  // 3. Top-left small Red circle (Geon direction bulge)
  ctx.fillStyle = '#CD2E3A';
  ctx.beginPath();
  ctx.arc(
    cx - (R / 2) * Math.cos(alpha),
    cy - (R / 2) * Math.sin(alpha),
    R / 2,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // 4. Bottom-right small Blue circle (Gon direction bulge)
  ctx.fillStyle = '#0047A0';
  ctx.beginPath();
  ctx.arc(
    cx + (R / 2) * Math.cos(alpha),
    cy + (R / 2) * Math.sin(alpha),
    R / 2,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // 5. Four Trigrams (건곤감리) - #000000
  // Distance from center to inner bar edge = 1.5 * R
  // Bar length = R, thickness = R / 6, gap between bars = R / 12, broken bar center gap = R / 12
  const drawTrigram = (theta: number, bars: [number, number, number]) => {
    const startX = 1.5 * R;
    const barLength = R;
    const barThickness = R / 6;
    const barGap = R / 12;
    const barStep = barThickness + barGap; // R / 4
    const centerGap = R / 12;
    const halfLen = (barLength - centerGap) / 2;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(theta);
    ctx.fillStyle = '#000000';

    bars.forEach((isSolid, i) => {
      const x = startX + i * barStep;
      if (isSolid === 1) {
        ctx.fillRect(x, -barLength / 2, barThickness, barLength);
      } else {
        ctx.fillRect(x, -barLength / 2, barThickness, halfLen);
        ctx.fillRect(x, centerGap / 2, barThickness, halfLen);
      }
    });

    ctx.restore();
  };

  // Top-Left: 건 (乾, 3 solid)
  drawTrigram(Math.PI + alpha, [1, 1, 1]);
  // Bottom-Right: 곤 (坤, 3 broken)
  drawTrigram(alpha, [0, 0, 0]);
  // Top-Right: 감 (坎, broken - solid - broken)
  drawTrigram(-alpha, [0, 1, 0]);
  // Bottom-Left: 리 (離, solid - broken - solid)
  drawTrigram(Math.PI - alpha, [1, 0, 1]);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// ========================================================
// Miniature Clay Potted Plant Helper (Corner Diorama Accent)
// ========================================================
function createClayPottedPlant(): THREE.Group {
  const group = new THREE.Group();

  const potMat = new THREE.MeshStandardMaterial({
    color: 0xd98a6c, // Warm clay terracotta
    roughness: 0.85,
    metalness: 0.0,
  });
  const soilMat = new THREE.MeshStandardMaterial({
    color: 0x6e5443,
    roughness: 0.95,
  });
  const leafMat1 = new THREE.MeshStandardMaterial({
    color: 0x6db37f,
    roughness: 0.82,
    metalness: 0.0,
  });
  const leafMat2 = new THREE.MeshStandardMaterial({
    color: 0x8cc896,
    roughness: 0.82,
    metalness: 0.0,
  });

  const potBody = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.17, 0.36, 18), potMat);
  potBody.position.y = 0.18;
  potBody.castShadow = true;
  potBody.receiveShadow = true;
  group.add(potBody);

  const potRim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.032, 10, 20), potMat);
  potRim.rotation.x = Math.PI / 2;
  potRim.position.y = 0.35;
  potRim.castShadow = true;
  group.add(potRim);

  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.04, 16), soilMat);
  soil.position.y = 0.34;
  group.add(soil);

  // Sculpted rounded clay foliage puffs
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.04, 0.42, 10),
    new THREE.MeshStandardMaterial({ color: 0x8a6548, roughness: 0.85 })
  );
  stem.position.y = 0.54;
  stem.castShadow = true;
  group.add(stem);

  const puffs: [number, number, number, number, boolean][] = [
    [0, 0.86, 0, 0.26, false],
    [-0.17, 0.72, 0.1, 0.18, true],
    [0.18, 0.74, -0.08, 0.19, false],
    [0.05, 0.72, 0.16, 0.17, true],
    [-0.08, 0.98, -0.05, 0.16, true],
  ];
  puffs.forEach(([x, y, z, r, alt]) => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), alt ? leafMat2 : leafMat1);
    puff.position.set(x, y, z);
    puff.scale.set(1.05, 0.92, 1.05);
    puff.castShadow = true;
    puff.receiveShadow = true;
    group.add(puff);
  });

  return group;
}

// ========================================================
// Cozy Pastel Low Partition Helper (Soft Matte Clay Panels)
// ========================================================
function createPastelPartition(
  width: number,
  height: number,
  colorHex: number,
  woodMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();

  const panelMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.84,
    metalness: 0.0,
  });

  const panel = new THREE.Mesh(
    createRoundedPanelGeometry(width, height - 0.1, 0.1, 0.12, 0.025),
    panelMat
  );
  panel.position.y = height / 2 + 0.04;
  panel.castShadow = true;
  panel.receiveShadow = true;
  group.add(panel);

  // Warm oak top cap rail
  const topCap = new THREE.Mesh(
    createRoundedSlabGeometry(width + 0.04, 0.06, 0.13, 0.05, 0.015),
    woodMat
  );
  topCap.position.y = height + 0.01;
  topCap.castShadow = true;
  group.add(topCap);

  // Cute stubby wooden feet
  const footGeo = new THREE.CylinderGeometry(0.045, 0.055, 0.12, 12);
  const footOffset = Math.max(0.25, width / 2 - 0.24);
  [-footOffset, footOffset].forEach((fx) => {
    const foot = new THREE.Mesh(footGeo, woodMat);
    foot.position.set(fx, 0.06, 0);
    foot.castShadow = true;
    group.add(foot);
  });

  return group;
}

export function buildPollingStationEnvironment(): EnvironmentResult {
  const sceneGroup = new THREE.Group();

  // ========================================================
  // Shared Warm Matte Clay & Light-Oak Diorama Materials
  // ========================================================
  const creamWallMat = new THREE.MeshStandardMaterial({
    color: 0xf4ece1, // Warm cream ivory
    roughness: 0.88,
    metalness: 0.0,
  });

  const lightOakMat = new THREE.MeshStandardMaterial({
    color: 0xdfbc92, // Warm honey light oak
    roughness: 0.68,
    metalness: 0.0,
  });

  const mediumOakMat = new THREE.MeshStandardMaterial({
    color: 0xcba175, // Slightly deeper oak trim/legs
    roughness: 0.72,
    metalness: 0.0,
  });

  const warmCreamMat = new THREE.MeshStandardMaterial({
    color: 0xfaf4eb, // Matte porcelain cream
    roughness: 0.82,
    metalness: 0.0,
  });

  const softSandFrameMat = new THREE.MeshStandardMaterial({
    color: 0xefe3d2, // Warm sand-cream booth frame
    roughness: 0.74,
    metalness: 0.02,
  });

  const sageGreenMat = new THREE.MeshStandardMaterial({
    color: 0x5dae74, // Friendly soft sage green (Ballot Box & Exit)
    roughness: 0.76,
    metalness: 0.0,
  });

  const pastelMintMat = new THREE.MeshStandardMaterial({
    color: 0xb6dec6,
    roughness: 0.84,
    metalness: 0.0,
  });

  const coralAccentMat = new THREE.MeshStandardMaterial({
    color: 0xe36b6b, // Warm coral-red seals & stamp
    roughness: 0.65,
    metalness: 0.0,
  });

  // ========================================================
  // 1. Dual-Zone Floor (22m x 18m)
  //    - Full warm light-oak wood planks (clearly visible in entrance/waiting aisle)
  //    - Central matte light-beige woven polling mat
  // ========================================================
  const floorGeo = new THREE.PlaneGeometry(22, 18);
  const floorTexture = createWarmOakFloorTexture();
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTexture,
    roughness: 0.72,
    metalness: 0.0,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  sceneGroup.add(floorMesh);

  // Central Light-Beige Matte Polling Area Mat (rounded corners, subtle woven texture)
  const matBorderGeo = new THREE.ShapeGeometry(createRoundedRectShape(17.9, 10.6, 0.85), 14);
  const matBorderMat = new THREE.MeshStandardMaterial({
    color: 0xe3d2be,
    roughness: 0.9,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -0.5,
    polygonOffsetUnits: -0.5,
  });
  const matBorder = new THREE.Mesh(matBorderGeo, matBorderMat);
  matBorder.rotation.x = -Math.PI / 2;
  matBorder.position.set(-0.55, 0.006, -2.9);
  matBorder.receiveShadow = true;
  sceneGroup.add(matBorder);

  const centralMatGeo = new THREE.ShapeGeometry(createRoundedRectShape(17.5, 10.2, 0.72), 14);
  const centralMatTex = createCentralBeigeMatTexture();
  const centralMatMaterial = new THREE.MeshStandardMaterial({
    map: centralMatTex,
    roughness: 0.92,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const centralMatMesh = new THREE.Mesh(centralMatGeo, centralMatMaterial);
  centralMatMesh.rotation.x = -Math.PI / 2;
  centralMatMesh.position.set(-0.55, 0.01, -2.9);
  centralMatMesh.receiveShadow = true;
  sceneGroup.add(centralMatMesh);

  // ========================================================
  // 2. Boundary Walls (Warm Cream Ivory + Light-Wood Wainscoting)
  // ========================================================
  // Back Wall (Z = -9.2)
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(22, 5.5, 0.4), creamWallMat);
  backWall.position.set(0, 2.75, -9.2);
  backWall.receiveShadow = true;
  sceneGroup.add(backWall);

  // Left Wall (X = -11.2)
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5.5, 18), creamWallMat);
  leftWall.position.set(-11.2, 2.75, 0);
  leftWall.receiveShadow = true;
  sceneGroup.add(leftWall);

  // Light-Wood Wainscoting along Back Wall & Left Wall
  const backWainscotMat = new THREE.MeshStandardMaterial({
    map: createWainscotingTexture(11),
    roughness: 0.74,
    metalness: 0.0,
  });
  const backWainscot = new THREE.Mesh(new THREE.BoxGeometry(21.95, 1.28, 0.06), backWainscotMat);
  backWainscot.position.set(0, 0.64, -8.97);
  backWainscot.receiveShadow = true;
  sceneGroup.add(backWainscot);

  const leftWainscotMat = new THREE.MeshStandardMaterial({
    map: createWainscotingTexture(9),
    roughness: 0.74,
    metalness: 0.0,
  });
  const leftWainscot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.28, 17.95), leftWainscotMat);
  leftWainscot.position.set(-10.97, 0.64, 0);
  leftWainscot.receiveShadow = true;
  sceneGroup.add(leftWainscot);

  // Warm Oak Chair Rails (top molding of wainscoting) & Baseboards
  const backChairRail = new THREE.Mesh(
    createRoundedSlabGeometry(22, 0.08, 0.13, 0.03, 0.015),
    mediumOakMat
  );
  backChairRail.position.set(0, 1.3, -8.94);
  backChairRail.castShadow = true;
  sceneGroup.add(backChairRail);

  const leftChairRail = new THREE.Mesh(
    createRoundedSlabGeometry(0.13, 0.08, 18, 0.03, 0.015),
    mediumOakMat
  );
  leftChairRail.position.set(-10.94, 1.3, 0);
  leftChairRail.castShadow = true;
  sceneGroup.add(leftChairRail);

  const bb1 = new THREE.Mesh(new THREE.BoxGeometry(22, 0.18, 0.1), mediumOakMat);
  bb1.position.set(0, 0.09, -8.94);
  sceneGroup.add(bb1);

  const bb2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 18), mediumOakMat);
  bb2.position.set(-10.94, 0.09, 0);
  sceneGroup.add(bb2);

  // Cozy Pastel Low Partitions (strictly tucked at wall edges/corners, clear of all paths)
  const mintPartition = createPastelPartition(2.1, 1.15, 0xb8dec9, lightOakMat); // Soft Mint
  mintPartition.position.set(-3.2, 0, -8.72);
  sceneGroup.add(mintPartition);

  const lavenderPartition = createPastelPartition(2.1, 1.15, 0xd7cceb, lightOakMat); // Soft Lavender
  lavenderPartition.position.set(2.9, 0, -8.72);
  sceneGroup.add(lavenderPartition);

  const peachPartition = createPastelPartition(2.3, 1.12, 0xf5cbb6, lightOakMat); // Soft Peach
  peachPartition.rotation.y = Math.PI / 2;
  peachPartition.position.set(-10.62, 0, 4.9);
  sceneGroup.add(peachPartition);

  const butterPartition = createPastelPartition(2.1, 1.12, 0xf6e2a4, lightOakMat); // Butter Yellow
  butterPartition.rotation.y = Math.PI / 2;
  butterPartition.position.set(-10.62, 0, 2.2);
  sceneGroup.add(butterPartition);

  const cornerMintPartition = createPastelPartition(1.9, 1.12, 0xc3e4d0, lightOakMat);
  cornerMintPartition.rotation.y = -Math.PI / 5;
  cornerMintPartition.position.set(9.2, 0, -6.4);
  sceneGroup.add(cornerMintPartition);

  // Miniature Clay Potted Plants tucked into non-walkable corners (swapped for snowy fir trees in winter theme)
  const defaultPlantsGroup = new THREE.Group();
  sceneGroup.add(defaultPlantsGroup);

  const plantBackLeft = createClayPottedPlant();
  plantBackLeft.position.set(-9.9, 0, -7.9);
  defaultPlantsGroup.add(plantBackLeft);

  const plantBackRight = createClayPottedPlant();
  plantBackRight.position.set(9.7, 0, -7.8);
  plantBackRight.scale.setScalar(1.08);
  defaultPlantsGroup.add(plantBackRight);

  const plantFrontLeft = createClayPottedPlant();
  plantFrontLeft.position.set(-9.8, 0, 7.6);
  plantFrontLeft.scale.setScalar(0.95);
  defaultPlantsGroup.add(plantFrontLeft);

  // ========================================================
  // 3. Overhead Grand Banner with Dynamic Title
  // ========================================================
  const bannerCanvas = document.createElement('canvas');
  bannerCanvas.width = 1200;
  bannerCanvas.height = 240;
  const bannerCtx = bannerCanvas.getContext('2d')!;
  const bannerTexture = new THREE.CanvasTexture(bannerCanvas);
  bannerTexture.colorSpace = THREE.SRGBColorSpace;

  let winterEnabled = false;
  let cinemaEnabled = false;
  let lastBannerArgs: { title: string; sub?: string } = {
    title: '제1회 오늘 점심 메뉴 모의투표',
  };
  let lastPosterArgs: { pollTitle: string; candidates: Candidate[] } = {
    pollTitle: '제1회 오늘 점심 메뉴 모의투표',
    candidates: [],
  };
  let lastBillboardArgs: {
    results: { id: string; title: string; votes: number; percent: number }[];
    totalVotes: number;
    pollTitle?: string;
    isClosed?: boolean;
    options?: { hideResults?: boolean; scheduledDeadlineText?: string };
  } | null = null;
  let paintCinemaWallAndEaselPosters: ((pollTitle: string, candidates: Candidate[]) => void) | null =
    null;

  const updateBannerTitle = (
    titleText: string,
    subText = '서울특별시 가상 제1투표구  |  소중한 한 표, 현명한 선택!'
  ) => {
    lastBannerArgs = { title: titleText, sub: subText };

    if (cinemaEnabled) {
      // Boutique Cinema Marquee Banner Surface (Deep Velvet Charcoal + Warm Gold Trim)
      const bgGrad = bannerCtx.createLinearGradient(0, 0, 1200, 240);
      bgGrad.addColorStop(0, '#14111D');
      bgGrad.addColorStop(0.5, '#211829');
      bgGrad.addColorStop(1, '#14111D');
      bannerCtx.fillStyle = bgGrad;
      bannerCtx.fillRect(0, 0, 1200, 240);

      // Burgundy & Gold marquee border rails
      bannerCtx.fillStyle = '#8B1E2F';
      bannerCtx.fillRect(0, 0, 1200, 16);
      bannerCtx.fillRect(0, 224, 1200, 16);

      bannerCtx.strokeStyle = '#D4AF37';
      bannerCtx.lineWidth = 4;
      bannerCtx.strokeRect(16, 22, 1168, 196);

      // Left Gold Cinema Emblem
      bannerCtx.fillStyle = '#8B1E2F';
      bannerCtx.beginPath();
      bannerCtx.arc(84, 120, 46, 0, Math.PI * 2);
      bannerCtx.fill();

      bannerCtx.strokeStyle = '#F3D27A';
      bannerCtx.lineWidth = 4;
      bannerCtx.beginPath();
      bannerCtx.arc(84, 120, 40, 0, Math.PI * 2);
      bannerCtx.stroke();

      bannerCtx.fillStyle = '#FFF3C4';
      bannerCtx.font = '900 28px "Pretendard", "Noto Sans KR", sans-serif';
      bannerCtx.textAlign = 'center';
      bannerCtx.textBaseline = 'middle';
      bannerCtx.fillText('상영작', 84, 121);

      // Kicker line + Main Cinema Poll Title
      bannerCtx.textAlign = 'left';
      bannerCtx.fillStyle = '#F3D27A';
      bannerCtx.font = '800 22px "Pretendard", "Noto Sans KR", sans-serif';
      bannerCtx.fillText('🎬 CINEMA VOTEVERSE — 상영작 선정 투표소', 154, 62);

      bannerCtx.fillStyle = '#FFF9EC';
      const fontSize = titleText.length > 22 ? 38 : 46;
      bannerCtx.font = `900 ${fontSize}px "Pretendard", "Noto Sans KR", sans-serif`;
      bannerCtx.fillText(titleText, 154, 118);

      bannerCtx.fillStyle = '#C8B9A6';
      bannerCtx.font = '600 23px "Pretendard", "Noto Sans KR", sans-serif';
      bannerCtx.fillText('프리미엄 시네마 특별관  |  포스터와 줄거리를 감상하고 투표하세요', 154, 174);

      // Right Gold Commission Seal
      bannerCtx.strokeStyle = '#D4AF37';
      bannerCtx.lineWidth = 3.5;
      bannerCtx.beginPath();
      bannerCtx.roundRect(1020, 50, 132, 136, 16);
      bannerCtx.stroke();

      bannerCtx.fillStyle = '#F3D27A';
      bannerCtx.font = 'bold 23px "Pretendard", sans-serif';
      bannerCtx.textAlign = 'center';
      bannerCtx.fillText('보트버스', 1086, 102);
      bannerCtx.fillText('선관위인', 1086, 138);

      bannerTexture.needsUpdate = true;
      return;
    }

    // Warm cream diorama banner surface
    bannerCtx.fillStyle = '#FFFBF4';
    bannerCtx.fillRect(0, 0, 1200, 240);

    // Soft pastel sky & sage ribbon stripes
    bannerCtx.fillStyle = '#7EB8F0';
    bannerCtx.fillRect(0, 0, 1200, 16);
    bannerCtx.fillStyle = '#6BC287';
    bannerCtx.fillRect(0, 224, 1200, 16);

    // Official Election Emblem Mark (Warm sage badge)
    bannerCtx.fillStyle = '#5DAE74';
    bannerCtx.beginPath();
    bannerCtx.arc(82, 120, 44, 0, Math.PI * 2);
    bannerCtx.fill();

    bannerCtx.strokeStyle = '#FFFBF4';
    bannerCtx.lineWidth = 4;
    bannerCtx.beginPath();
    bannerCtx.arc(82, 120, 36, 0, Math.PI * 2);
    bannerCtx.stroke();

    bannerCtx.fillStyle = '#FFFFFF';
    bannerCtx.font = 'bold 34px "Pretendard", "Noto Sans KR", sans-serif';
    bannerCtx.textAlign = 'center';
    bannerCtx.textBaseline = 'middle';
    bannerCtx.fillText('선거', 82, 121);

    // Main Banner Title in warm cocoa ink
    bannerCtx.textAlign = 'left';
    bannerCtx.fillStyle = '#362820';
    const fontSize = titleText.length > 22 ? 38 : 48;
    bannerCtx.font = `bold ${fontSize}px "Pretendard", "Noto Sans KR", sans-serif`;
    bannerCtx.fillText(titleText, 152, 95);

    bannerCtx.fillStyle = '#7A685C';
    bannerCtx.font = '600 26px "Pretendard", "Noto Sans KR", sans-serif';
    bannerCtx.fillText(subText, 152, 155);

    // Right side warm coral-red stamp seal
    bannerCtx.strokeStyle = '#DC5A5A';
    bannerCtx.lineWidth = 4;
    bannerCtx.beginPath();
    bannerCtx.roundRect(1020, 50, 132, 132, 16);
    bannerCtx.stroke();

    bannerCtx.fillStyle = '#DC5A5A';
    bannerCtx.font = 'bold 24px "Pretendard", sans-serif';
    bannerCtx.textAlign = 'center';
    bannerCtx.fillText('보트버스', 1086, 100);
    bannerCtx.fillText('선관위인', 1086, 136);

    bannerTexture.needsUpdate = true;
  };

  updateBannerTitle('제1회 오늘 점심 메뉴 모의투표');

  // Slim warm oak backing frame behind banner
  const bannerBackFrame = new THREE.Mesh(
    createRoundedPanelGeometry(10.22, 2.22, 0.08, 0.14, 0.025),
    lightOakMat
  );
  bannerBackFrame.position.set(0, 4.0, -8.95);
  bannerBackFrame.castShadow = true;
  sceneGroup.add(bannerBackFrame);

  const bannerMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 2.0),
    new THREE.MeshStandardMaterial({
      map: bannerTexture,
      roughness: 0.72,
      metalness: 0.0,
    })
  );
  bannerMesh.position.set(0, 4.0, -8.9);
  sceneGroup.add(bannerMesh);

  // Korean Flag on back wall (Exact National Flag Act texture + subtle warm oak backing frame)
  const flagBackFrame = new THREE.Mesh(
    createRoundedPanelGeometry(2.58, 1.78, 0.07, 0.08, 0.02),
    mediumOakMat
  );
  flagBackFrame.position.set(-8.0, 3.8, -8.94);
  flagBackFrame.castShadow = true;
  sceneGroup.add(flagBackFrame);

  const flagGeo = new THREE.PlaneGeometry(2.4, 1.6);
  const flagMat = new THREE.MeshStandardMaterial({
    map: createKoreanFlagTexture(),
    roughness: 0.62,
    metalness: 0.0,
  });
  const flagMesh = new THREE.Mesh(flagGeo, flagMat);
  flagMesh.position.set(-8.0, 3.8, -8.9);
  sceneGroup.add(flagMesh);

  // ========================================================
  // 3-B. Central Floor Election Poster Mat ('바닥형 후보자 선거 벽보')
  // Placed cleanly in the central open walkway (X=-0.5, Z=0.15), zero Z-fighting,
  // completely clear of all 4 station beacons, furniture, and the floor guidance strip.
  // ========================================================
  const floorPosterGroup = new THREE.Group();
  floorPosterGroup.position.set(-0.5, 0.018, 0.15);

  // Outer warm light-oak rounded mat frame
  const floorPosterOuterFrame = new THREE.Mesh(
    new THREE.ShapeGeometry(createRoundedRectShape(6.52, 4.02, 0.28), 14),
    new THREE.MeshStandardMaterial({
      color: 0xd9b68c,
      roughness: 0.78,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1.4,
      polygonOffsetUnits: -1.4,
    })
  );
  floorPosterOuterFrame.rotation.x = -Math.PI / 2;
  floorPosterOuterFrame.position.y = -0.004;
  floorPosterOuterFrame.receiveShadow = true;
  floorPosterGroup.add(floorPosterOuterFrame);

  // Soft ivory inner trim frame
  const floorPosterInnerFrame = new THREE.Mesh(
    new THREE.ShapeGeometry(createRoundedRectShape(6.34, 3.84, 0.22), 14),
    new THREE.MeshStandardMaterial({
      color: 0xfffbf3,
      roughness: 0.85,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1.8,
      polygonOffsetUnits: -1.8,
    })
  );
  floorPosterInnerFrame.rotation.x = -Math.PI / 2;
  floorPosterInnerFrame.position.y = -0.002;
  floorPosterInnerFrame.receiveShadow = true;
  floorPosterGroup.add(floorPosterInnerFrame);

  const posterCanvas = document.createElement('canvas');
  posterCanvas.width = 1280;
  posterCanvas.height = 760;
  const posterCtx = posterCanvas.getContext('2d')!;
  const posterTexture = new THREE.CanvasTexture(posterCanvas);
  posterTexture.colorSpace = THREE.SRGBColorSpace;
  posterTexture.anisotropy = 8;

  const posterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(6.16, 3.66),
    new THREE.MeshStandardMaterial({
      map: posterTexture,
      roughness: 0.82,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2.4,
      polygonOffsetUnits: -2.4,
    })
  );
  posterMesh.rotation.x = -Math.PI / 2;
  posterMesh.position.y = 0;
  posterMesh.receiveShadow = true;
  floorPosterGroup.add(posterMesh);

  sceneGroup.add(floorPosterGroup);

  let posterRenderSeq = 0;

  const updateElectionPosterWall = (pollTitle: string, candidates: Candidate[]) => {
    lastPosterArgs = { pollTitle, candidates };
    if (paintCinemaWallAndEaselPosters) {
      paintCinemaWallAndEaselPosters(pollTitle, candidates);
    }

    const seq = ++posterRenderSeq;
    const W = 1280;
    const H = 760;

    const paintPosterBoard = async () => {
      if (cinemaEnabled) {
        // Boutique Cinema Floor Showcase: Deep Velvet Ebony + Gold Frame + Vertical 2:3 Movie Poster Cards
        posterCtx.fillStyle = '#14121D';
        posterCtx.fillRect(0, 0, W, H);

        posterCtx.strokeStyle = '#D4AF37';
        posterCtx.lineWidth = 5;
        posterCtx.beginPath();
        posterCtx.roundRect(14, 14, W - 28, H - 28, 22);
        posterCtx.stroke();

        // Cinema Header Ribbon
        posterCtx.fillStyle = '#221728';
        posterCtx.beginPath();
        posterCtx.roundRect(28, 24, W - 56, 74, 16);
        posterCtx.fill();
        posterCtx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
        posterCtx.lineWidth = 2;
        posterCtx.stroke();

        posterCtx.fillStyle = '#8B1E2F';
        posterCtx.beginPath();
        posterCtx.roundRect(42, 38, 246, 46, 10);
        posterCtx.fill();
        posterCtx.strokeStyle = '#F3D27A';
        posterCtx.lineWidth = 1.8;
        posterCtx.stroke();

        posterCtx.fillStyle = '#FFF3C4';
        posterCtx.font = '900 21px "Pretendard", "Noto Sans KR", sans-serif';
        posterCtx.textAlign = 'center';
        posterCtx.textBaseline = 'middle';
        posterCtx.fillText('🎬 NOW VOTING 상영작', 165, 62);

        posterCtx.fillStyle = '#FFF9EC';
        posterCtx.font = 'bold 27px "Pretendard", "Noto Sans KR", sans-serif';
        posterCtx.textAlign = 'left';
        const trimmedCinemaTitle =
          pollTitle.length > 25 ? `${pollTitle.slice(0, 25)}…` : pollTitle;
        posterCtx.fillText(trimmedCinemaTitle, 306, 62);

        posterCtx.fillStyle = '#D4AF37';
        posterCtx.font = '600 18px "Pretendard", "Noto Sans KR", sans-serif';
        posterCtx.textAlign = 'right';
        posterCtx.fillText('보트버스 선거관리위원회', W - 48, 62);

        const list = candidates.slice(0, 8);
        const count = Math.max(1, list.length);
        const rows = count <= 4 ? 1 : 2;
        const cols = rows === 1 ? Math.max(2, count) : Math.ceil(count / 2);

        const padX = 32;
        const topY = 114;
        const bottomPad = 26;
        const gapX = 18;
        const gapY = 16;
        const availW = W - padX * 2;
        const availH = H - topY - bottomPad;
        const cardW = (availW - gapX * (cols - 1)) / cols;
        const cardH = (availH - gapY * (rows - 1)) / rows;

        for (let i = 0; i < list.length; i++) {
          if (seq !== posterRenderSeq) return;
          const cand = list[i];
          const col = i % cols;
          const row = Math.floor(i / cols);
          const x = padX + col * (cardW + gapX);
          const y = topY + row * (cardH + gapY);

          posterCtx.fillStyle = '#1D192B';
          posterCtx.beginPath();
          posterCtx.roundRect(x, y, cardW, cardH, 16);
          posterCtx.fill();

          posterCtx.strokeStyle = 'rgba(212, 175, 55, 0.55)';
          posterCtx.lineWidth = 2.5;
          posterCtx.stroke();

          if (rows === 1 && count <= 4) {
            // Vertical 2:3 Poster Showcase + Title & Director/Genre below or beside
            const useSideLayout = count <= 3;
            if (useSideLayout) {
              const pH = Math.min(cardH - 36, 460);
              const pW = Math.round((pH * 2) / 3);
              const pX = x + 18;
              const pY = y + (cardH - pH) / 2;

              await drawCandidateVisualOnCanvas(posterCtx, cand, pX, pY, pW, pH, {
                radius: 10,
                isCinema: true,
              });
              if (seq !== posterRenderSeq) return;

              posterCtx.strokeStyle = '#D4AF37';
              posterCtx.lineWidth = 2.2;
              posterCtx.beginPath();
              posterCtx.roundRect(pX, pY, pW, pH, 10);
              posterCtx.stroke();

              const tx = pX + pW + 18;
              const maxTW = x + cardW - tx - 16;
              posterCtx.fillStyle = '#F3D27A';
              posterCtx.textAlign = 'left';
              posterCtx.textBaseline = 'middle';
              posterCtx.font = '800 20px "Pretendard", "Noto Sans KR", sans-serif';
              posterCtx.fillText(`기호 ${cand.symbolNumber}`, tx, pY + 30);

              if (cand.party) {
                posterCtx.fillStyle = '#CBD5E1';
                posterCtx.font = '600 16px "Pretendard", "Noto Sans KR", sans-serif';
                const pTrim = cand.party.length > 15 ? `${cand.party.slice(0, 15)}…` : cand.party;
                posterCtx.fillText(pTrim, tx, pY + 62);
              }

              posterCtx.fillStyle = '#FFFFFF';
              posterCtx.font = '900 26px "Pretendard", "Noto Sans KR", sans-serif';
              const words = cand.title.split(' ');
              const lines: string[] = [];
              let cur = '';
              for (const w of words) {
                const test = cur ? `${cur} ${w}` : w;
                if (posterCtx.measureText(test).width > maxTW && cur) {
                  lines.push(cur);
                  cur = w;
                } else {
                  cur = test;
                }
              }
              if (cur) lines.push(cur);
              lines.slice(0, 3).forEach((ln, li) => {
                posterCtx.fillText(ln, tx, pY + 114 + li * 34);
              });

              const syn = cand.subtitle || cand.description || '';
              if (syn) {
                posterCtx.fillStyle = '#94A3B8';
                posterCtx.font = '500 16px "Pretendard", "Noto Sans KR", sans-serif';
                const chars = Array.from(syn);
                const synLines: string[] = [];
                let sCur = '';
                for (const ch of chars) {
                  const test = sCur + ch;
                  if (posterCtx.measureText(test).width > maxTW && sCur) {
                    synLines.push(sCur);
                    sCur = ch;
                  } else {
                    sCur = test;
                  }
                }
                if (sCur) synLines.push(sCur);
                const synBaseY = pY + 124 + Math.min(3, lines.length) * 34 + 20;
                synLines.slice(0, 5).forEach((sln, si) => {
                  const txt = si === 4 && synLines.length > 5 ? `${sln.slice(0, -1)}…` : sln;
                  posterCtx.fillText(txt, tx, synBaseY + si * 24);
                });
              }
            } else {
              // 4 vertical 2:3 movie posters side-by-side in 1 row
              const maxPH = cardH - 126;
              const pW = Math.min(cardW - 36, Math.round((maxPH * 2) / 3));
              const pH = Math.round((pW * 3) / 2);
              const pX = x + (cardW - pW) / 2;
              const pY = y + 16;

              await drawCandidateVisualOnCanvas(posterCtx, cand, pX, pY, pW, pH, {
                radius: 10,
                isCinema: true,
              });
              if (seq !== posterRenderSeq) return;

              posterCtx.strokeStyle = '#D4AF37';
              posterCtx.lineWidth = 2.4;
              posterCtx.beginPath();
              posterCtx.roundRect(pX, pY, pW, pH, 10);
              posterCtx.stroke();

              posterCtx.fillStyle = '#F3D27A';
              posterCtx.textAlign = 'center';
              posterCtx.textBaseline = 'middle';
              posterCtx.font = '800 18px "Pretendard", "Noto Sans KR", sans-serif';
              const metaLine = cand.party
                ? `기호 ${cand.symbolNumber} · ${cand.party.slice(0, 10)}`
                : `기호 ${cand.symbolNumber}`;
              posterCtx.fillText(metaLine, x + cardW / 2, pY + pH + 28);

              posterCtx.fillStyle = '#FFFFFF';
              posterCtx.font = '900 23px "Pretendard", "Noto Sans KR", sans-serif';
              const cleanT = cand.title.length > 13 ? `${cand.title.slice(0, 13)}…` : cand.title;
              posterCtx.fillText(cleanT, x + cardW / 2, pY + pH + 64);
            }
          } else {
            // 2-row compact cinema card with 2:3 poster on left
            const pH = cardH - 28;
            const pW = Math.round((pH * 2) / 3);
            const pX = x + 14;
            const pY = y + 14;

            await drawCandidateVisualOnCanvas(posterCtx, cand, pX, pY, pW, pH, {
              radius: 8,
              isCinema: true,
            });
            if (seq !== posterRenderSeq) return;

            posterCtx.strokeStyle = '#D4AF37';
            posterCtx.lineWidth = 2;
            posterCtx.beginPath();
            posterCtx.roundRect(pX, pY, pW, pH, 8);
            posterCtx.stroke();

            const tx = pX + pW + 14;
            const maxTW = x + cardW - tx - 12;
            posterCtx.fillStyle = '#F3D27A';
            posterCtx.textAlign = 'left';
            posterCtx.textBaseline = 'middle';
            posterCtx.font = '800 17px "Pretendard", "Noto Sans KR", sans-serif';
            posterCtx.fillText(`기호 ${cand.symbolNumber}`, tx, pY + 26);

            posterCtx.fillStyle = '#FFFFFF';
            posterCtx.font = '900 21px "Pretendard", "Noto Sans KR", sans-serif';
            const cleanT = cand.title.length > 11 ? `${cand.title.slice(0, 11)}…` : cand.title;
            posterCtx.fillText(cleanT, tx, pY + 62, maxTW);

            if (cand.party) {
              posterCtx.fillStyle = '#CBD5E1';
              posterCtx.font = '600 15px "Pretendard", "Noto Sans KR", sans-serif';
              const cleanP = cand.party.length > 13 ? `${cand.party.slice(0, 13)}…` : cand.party;
              posterCtx.fillText(cleanP, tx, pY + 96, maxTW);
            }
          }
        }

        if (seq === posterRenderSeq) {
          posterTexture.needsUpdate = true;
        }
        return;
      }

      // Warm soft parchment/linen floor exhibit mat background
      posterCtx.fillStyle = '#FBF5EA';
      posterCtx.fillRect(0, 0, W, H);

      // Crisp inner decorative border
      posterCtx.strokeStyle = '#DFCBB2';
      posterCtx.lineWidth = 6;
      posterCtx.beginPath();
      posterCtx.roundRect(14, 14, W - 28, H - 28, 22);
      posterCtx.stroke();

      // Header Banner Ribbon
      posterCtx.fillStyle = '#362820';
      posterCtx.beginPath();
      posterCtx.roundRect(28, 24, W - 56, 74, 16);
      posterCtx.fill();

      posterCtx.fillStyle = '#F6C667';
      posterCtx.beginPath();
      posterCtx.roundRect(44, 40, 228, 42, 10);
      posterCtx.fill();

      posterCtx.fillStyle = '#2B1F19';
      posterCtx.font = '900 22px "Pretendard", "Noto Sans KR", sans-serif';
      posterCtx.textAlign = 'center';
      posterCtx.textBaseline = 'middle';
      posterCtx.fillText('후보자 선거 벽보', 158, 62);

      posterCtx.fillStyle = '#FFFBF4';
      posterCtx.font = 'bold 28px "Pretendard", "Noto Sans KR", sans-serif';
      posterCtx.textAlign = 'left';
      const trimmedPollTitle =
        pollTitle.length > 26 ? `${pollTitle.slice(0, 26)}…` : pollTitle;
      posterCtx.fillText(trimmedPollTitle, 290, 62);

      posterCtx.fillStyle = '#D9C8B8';
      posterCtx.font = '600 18px "Pretendard", "Noto Sans KR", sans-serif';
      posterCtx.textAlign = 'right';
      posterCtx.fillText('보트버스 선거관리위원회', W - 50, 62);

      const list = candidates.slice(0, 10);
      const count = Math.max(1, list.length);
      const anyHasImg = list.some((c) => hasCandidateImage(c));
      const isFourPhotoGrid = count === 4 && anyHasImg;
      const rows = isFourPhotoGrid ? 2 : count <= 4 ? 1 : 2;
      const cols = isFourPhotoGrid ? 2 : rows === 1 ? Math.max(2, count) : Math.ceil(count / 2);

      const padX = 32;
      const topY = 114;
      const bottomPad = 26;
      const gapX = isFourPhotoGrid ? 20 : 16;
      const gapY = isFourPhotoGrid ? 18 : 16;
      const availW = W - padX * 2;
      const availH = H - topY - bottomPad;
      const cardW = (availW - gapX * (cols - 1)) / cols;
      const cardH = (availH - gapY * (rows - 1)) / rows;

      const palette = [
        '#F59E0B',
        '#EA580C',
        '#7C3AED',
        '#0284C7',
        '#E11D48',
        '#78350F',
        '#CA8A04',
        '#059669',
        '#6366F1',
        '#0D9488',
      ];

      for (let i = 0; i < list.length; i++) {
        if (seq !== posterRenderSeq) return;
        const cand = list[i];
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = padX + col * (cardW + gapX);
        const y = topY + row * (cardH + gapY);
        const accent = cand.accentBg || palette[i % palette.length];
        const hasImg = hasCandidateImage(cand);

        // Paper poster card shadow & body
        posterCtx.fillStyle = 'rgba(72, 52, 38, 0.14)';
        posterCtx.beginPath();
        posterCtx.roundRect(x + 4, y + 5, cardW, cardH, 16);
        posterCtx.fill();

        posterCtx.fillStyle = '#FFFFFF';
        posterCtx.beginPath();
        posterCtx.roundRect(x, y, cardW, cardH, 16);
        posterCtx.fill();

        posterCtx.strokeStyle = '#E5D5C0';
        posterCtx.lineWidth = 2.5;
        posterCtx.stroke();

        // Colored top ribbon bar
        const ribbonH = isFourPhotoGrid ? 48 : rows === 1 ? 56 : 42;
        posterCtx.save();
        posterCtx.beginPath();
        posterCtx.roundRect(x, y, cardW, ribbonH, [16, 16, 0, 0]);
        posterCtx.fillStyle = accent;
        posterCtx.fill();
        posterCtx.restore();

        // Symbol badge text + Party name
        posterCtx.fillStyle = '#FFFFFF';
        posterCtx.textAlign = 'left';
        posterCtx.textBaseline = 'middle';
        posterCtx.font = `900 ${isFourPhotoGrid ? 24 : rows === 1 ? 24 : 21}px "Pretendard", "Noto Sans KR", sans-serif`;
        posterCtx.fillText(`기호 ${cand.symbolNumber}`, x + 16, y + ribbonH / 2 + 1);

        posterCtx.fillStyle = 'rgba(255,255,255,0.94)';
        posterCtx.textAlign = 'right';
        posterCtx.font = `700 ${isFourPhotoGrid ? 18 : rows === 1 ? 18 : 15}px "Pretendard", "Noto Sans KR", sans-serif`;
        const shortParty =
          cand.party.length > (isFourPhotoGrid ? 14 : 9)
            ? `${cand.party.slice(0, isFourPhotoGrid ? 14 : 9)}…`
            : cand.party;
        posterCtx.fillText(shortParty, x + cardW - 16, y + ribbonH / 2 + 1);

        if (hasImg && isFourPhotoGrid) {
          // 2x2 Large Horizontal Photo Card: Crisp 1:1 square photo on left + bold Korean title & pledge on right
          const bodyY = y + ribbonH;
          const bodyH = cardH - ribbonH;
          const imgSize = Math.min(bodyH - 28, 224);
          const imgX = x + 18;
          const imgY = bodyY + (bodyH - imgSize) / 2;

          await drawCandidateVisualOnCanvas(posterCtx, cand, imgX, imgY, imgSize, imgSize, {
            radius: 14,
          });
          if (seq !== posterRenderSeq) return;

          posterCtx.strokeStyle = 'rgba(15, 23, 42, 0.12)';
          posterCtx.lineWidth = 2.5;
          posterCtx.beginPath();
          posterCtx.roundRect(imgX, imgY, imgSize, imgSize, 14);
          posterCtx.stroke();

          // Right-hand text area
          const textX = imgX + imgSize + 22;
          const textMaxW = x + cardW - textX - 18;

          posterCtx.fillStyle = '#0F172A';
          posterCtx.textAlign = 'left';
          posterCtx.textBaseline = 'middle';
          posterCtx.font = '900 30px "Pretendard", "Noto Sans KR", sans-serif';

          // Wrap title cleanly across up to 2 lines
          const titleWords = cand.title.split(' ');
          const titleLines: string[] = [];
          let curLine = '';
          for (const w of titleWords) {
            const candidateLine = curLine ? `${curLine} ${w}` : w;
            if (posterCtx.measureText(candidateLine).width > textMaxW && curLine) {
              titleLines.push(curLine);
              curLine = w;
            } else {
              curLine = candidateLine;
            }
          }
          if (curLine) titleLines.push(curLine);

          const titleTopY = bodyY + (titleLines.length > 1 ? 66 : 84);
          titleLines.slice(0, 2).forEach((ln, li) => {
            posterCtx.fillText(ln, textX, titleTopY + li * 38);
          });

          // Subtitle / slogan wrapped across up to 2 lines
          const subText = cand.subtitle || cand.description || '';
          if (subText) {
            posterCtx.fillStyle = '#475569';
            posterCtx.font = '600 19px "Pretendard", "Noto Sans KR", sans-serif';
            const subWords = subText.split(' ');
            const subLines: string[] = [];
            let curSub = '';
            for (const w of subWords) {
              const testSub = curSub ? `${curSub} ${w}` : w;
              if (posterCtx.measureText(testSub).width > textMaxW && curSub) {
                subLines.push(curSub);
                curSub = w;
              } else {
                curSub = testSub;
              }
            }
            if (curSub) subLines.push(curSub);

            const subStartY = titleTopY + Math.min(2, titleLines.length) * 38 + 20;
            subLines.slice(0, 2).forEach((sln, si) => {
              const trimmed =
                si === 1 && subLines.length > 2 ? `${sln.slice(0, Math.max(4, sln.length - 1))}…` : sln;
              posterCtx.fillText(trimmed, textX, subStartY + si * 26);
            });
          }
        } else if (hasImg) {
          // Photo poster area (e.g., 4x2 winter snacks grid)
          const imgPad = 10;
          const imgX = x + imgPad;
          const imgY = y + ribbonH + 9;
          const imgW = cardW - imgPad * 2;
          const imgH = cardH - ribbonH - (rows === 1 ? 114 : 78);

          await drawCandidateVisualOnCanvas(posterCtx, cand, imgX, imgY, imgW, imgH, {
            radius: 12,
          });
          if (seq !== posterRenderSeq) return;

          posterCtx.strokeStyle = 'rgba(15, 23, 42, 0.1)';
          posterCtx.lineWidth = 2;
          posterCtx.beginPath();
          posterCtx.roundRect(imgX, imgY, imgW, imgH, 12);
          posterCtx.stroke();

          // Candidate title below photo (bold, high contrast for isometric floor viewing)
          posterCtx.fillStyle = '#1E293B';
          posterCtx.textAlign = 'center';
          posterCtx.textBaseline = 'middle';
          const titleFontSize = rows === 1 ? 26 : 21;
          posterCtx.font = `900 ${titleFontSize}px "Pretendard", "Noto Sans KR", sans-serif`;
          const maxChars = rows === 1 ? 14 : 12;
          const cleanTitle =
            cand.title.length > maxChars ? `${cand.title.slice(0, maxChars)}…` : cand.title;
          posterCtx.fillText(cleanTitle, x + cardW / 2, imgY + imgH + (rows === 1 ? 34 : 24));

          // Subtitle / slogan
          if (cand.subtitle) {
            posterCtx.fillStyle = '#64748B';
            posterCtx.font = `600 ${rows === 1 ? 16 : 13}px "Pretendard", "Noto Sans KR", sans-serif`;
            const maxSub = rows === 1 ? 19 : 16;
            const cleanSub =
              cand.subtitle.length > maxSub ? `${cand.subtitle.slice(0, maxSub)}…` : cand.subtitle;
            posterCtx.fillText(cleanSub, x + cardW / 2, imgY + imgH + (rows === 1 ? 68 : 49));
          }
        } else {
          // Classic Typographic Election Floor Guide Card (for text-only polls)
          const centerX = x + cardW / 2;
          const badgeY = y + ribbonH + (rows === 1 ? 120 : 62);
          const badgeR = rows === 1 ? 58 : 34;

          posterCtx.fillStyle = `${accent}22`;
          posterCtx.beginPath();
          posterCtx.arc(centerX, badgeY, badgeR + 10, 0, Math.PI * 2);
          posterCtx.fill();

          posterCtx.fillStyle = accent;
          posterCtx.beginPath();
          posterCtx.arc(centerX, badgeY, badgeR, 0, Math.PI * 2);
          posterCtx.fill();

          posterCtx.fillStyle = '#FFFFFF';
          posterCtx.textAlign = 'center';
          posterCtx.textBaseline = 'middle';
          posterCtx.font = `900 ${rows === 1 ? 48 : 30}px "Pretendard", sans-serif`;
          posterCtx.fillText(`${cand.symbolNumber}`, centerX, badgeY + 2);

          // Wrapped candidate title
          posterCtx.fillStyle = '#1E293B';
          posterCtx.font = `900 ${rows === 1 ? 28 : 20}px "Pretendard", "Noto Sans KR", sans-serif`;
          const maxLineW = cardW - 32;
          const words = cand.title.split(' ');
          const lines: string[] = [];
          let cur = '';
          for (const w of words) {
            const test = cur ? `${cur} ${w}` : w;
            if (posterCtx.measureText(test).width > maxLineW && cur) {
              lines.push(cur);
              cur = w;
            } else {
              cur = test;
            }
          }
          if (cur) lines.push(cur);

          const titleStartY = badgeY + badgeR + (rows === 1 ? 52 : 34);
          lines.slice(0, 2).forEach((ln, li) => {
            posterCtx.fillText(ln, centerX, titleStartY + li * (rows === 1 ? 34 : 24));
          });

          if (cand.subtitle) {
            posterCtx.fillStyle = '#64748B';
            posterCtx.font = `600 ${rows === 1 ? 18 : 14}px "Pretendard", "Noto Sans KR", sans-serif`;
            const subTrim =
              cand.subtitle.length > 20 ? `${cand.subtitle.slice(0, 20)}…` : cand.subtitle;
            posterCtx.fillText(
              subTrim,
              centerX,
              titleStartY + Math.min(2, lines.length) * (rows === 1 ? 34 : 24) + 18
            );
          }
        }
      }

      if (seq === posterRenderSeq) {
        posterTexture.needsUpdate = true;
      }
    };

    void paintPosterBoard();
  };

  // ========================================================
  // 3-B2. Standard Daylight Left-Wall Windows & Afternoon Sunlight Patches
  // Shown in all non-winter polling stations; automatically hidden in 'poll-winter-snacks'
  // ========================================================
  const defaultWindowsGroup = new THREE.Group();
  defaultWindowsGroup.visible = true;
  sceneGroup.add(defaultWindowsGroup);

  const createDaylightParkBackdropTexture = (seedOffset: number): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 768;
    c.height = 448;
    const ctx = c.getContext('2d')!;

    // Bright, serene afternoon sky gradient (calibrated for toneMappingExposure 1.02)
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 448);
    skyGrad.addColorStop(0, '#6CAEE6');
    skyGrad.addColorStop(0.5, '#A5D2F2');
    skyGrad.addColorStop(0.82, '#DFEFFA');
    skyGrad.addColorStop(1, '#F5F9EC');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, 768, 448);

    // Warm afternoon sun halo
    const sunX = seedOffset === 0 ? 560 : 210;
    const sunY = 84;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 130);
    sunGlow.addColorStop(0, 'rgba(255, 250, 224, 0.92)');
    sunGlow.addColorStop(0.38, 'rgba(255, 243, 201, 0.42)');
    sunGlow.addColorStop(1, 'rgba(255, 243, 201, 0)');
    ctx.fillStyle = sunGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 130, 0, Math.PI * 2);
    ctx.fill();

    // Soft puffy clay-style clouds
    const drawCloud = (cx: number, cy: number, s: number) => {
      ctx.fillStyle = 'rgba(255, 253, 248, 0.88)';
      const puffs = [
        [0, 0, 34],
        [-28, 8, 24],
        [28, 7, 26],
        [52, 12, 18],
      ];
      puffs.forEach(([ox, oy, r]) => {
        ctx.beginPath();
        ctx.arc(cx + ox * s, cy + oy * s, r * s, 0, Math.PI * 2);
        ctx.fill();
      });
    };
    drawCloud(seedOffset === 0 ? 190 : 490, 108, 1.05);
    drawCloud(seedOffset === 0 ? 430 : 165, 148, 0.82);

    // Distant soft sage-green park hills
    ctx.fillStyle = '#A8D0A0';
    ctx.beginPath();
    ctx.moveTo(0, 326);
    ctx.quadraticCurveTo(210, 264, 420, 306);
    ctx.quadraticCurveTo(610, 344, 768, 286);
    ctx.lineTo(768, 448);
    ctx.lineTo(0, 448);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#C2E0B2';
    ctx.beginPath();
    ctx.moveTo(0, 366);
    ctx.quadraticCurveTo(250, 322, 470, 356);
    ctx.quadraticCurveTo(650, 384, 768, 344);
    ctx.lineTo(768, 448);
    ctx.lineTo(0, 448);
    ctx.closePath();
    ctx.fill();

    // Outdoor park tree silhouettes along the horizon
    const treeSpecs =
      seedOffset === 0
        ? [
            { x: 96, y: 342, r: 46, c: '#6DA86E' },
            { x: 162, y: 350, r: 38, c: '#7FB97C' },
            { x: 325, y: 336, r: 50, c: '#639D66' },
            { x: 545, y: 344, r: 44, c: '#79B477' },
            { x: 668, y: 334, r: 52, c: '#66A168' },
          ]
        : [
            { x: 112, y: 338, r: 48, c: '#67A269' },
            { x: 256, y: 348, r: 42, c: '#7CB679' },
            { x: 446, y: 336, r: 52, c: '#629B65' },
            { x: 590, y: 348, r: 38, c: '#81BC7E' },
            { x: 686, y: 340, r: 45, c: '#6DA86E' },
          ];

    treeSpecs.forEach(({ x, y, r, c: treeColor }) => {
      ctx.fillStyle = '#7E5E45';
      ctx.fillRect(x - 6, y, 12, 48);

      ctx.fillStyle = treeColor;
      ctx.beginPath();
      ctx.arc(x, y - r * 0.25, r, 0, Math.PI * 2);
      ctx.arc(x - r * 0.55, y + r * 0.1, r * 0.72, 0, Math.PI * 2);
      ctx.arc(x + r * 0.55, y + r * 0.1, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
    });

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const createDaylightOakWindow = (
    width: number,
    height: number,
    verticalMullions: number,
    seedOffset: number
  ): THREE.Group => {
    const winGroup = new THREE.Group();
    const frameThick = 0.14;
    const frameDepth = 0.24;
    const innerW = width - frameThick * 2;
    const innerH = height - frameThick * 2;

    const foliageMatA = new THREE.MeshStandardMaterial({
      color: 0x67a86b,
      roughness: 0.82,
      metalness: 0.0,
    });
    const foliageMatB = new THREE.MeshStandardMaterial({
      color: 0x82be7e,
      roughness: 0.82,
      metalness: 0.0,
    });
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x826046,
      roughness: 0.86,
      metalness: 0.0,
    });
    const lawnMat = new THREE.MeshStandardMaterial({
      color: 0x9ec98f,
      roughness: 0.88,
      metalness: 0.0,
    });

    // 1. Warm Oak Shadowbox Molding & Sill
    const topBeam = new THREE.Mesh(
      createRoundedSlabGeometry(width + 0.08, frameThick, frameDepth + 0.04, 0.04, 0.015),
      lightOakMat
    );
    topBeam.position.set(0, height / 2 - frameThick / 2, frameDepth / 2);
    topBeam.castShadow = true;
    winGroup.add(topBeam);

    const bottomSill = new THREE.Mesh(
      createRoundedSlabGeometry(width + 0.2, frameThick + 0.02, frameDepth + 0.14, 0.05, 0.02),
      mediumOakMat
    );
    bottomSill.position.set(0, -height / 2 + frameThick / 2 - 0.01, frameDepth / 2 + 0.05);
    bottomSill.castShadow = true;
    bottomSill.receiveShadow = true;
    winGroup.add(bottomSill);

    [-1, 1].forEach((side) => {
      const sideBeam = new THREE.Mesh(
        createRoundedPanelGeometry(frameThick, height - frameThick * 1.4, frameDepth, 0.04, 0.015),
        lightOakMat
      );
      sideBeam.position.set(side * (width / 2 - frameThick / 2), 0, frameDepth / 2);
      sideBeam.castShadow = true;
      winGroup.add(sideBeam);
    });

    // 2. Daylight Sky & Park Vista Canvas Backdrop
    const backdropMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(innerW + 0.04, innerH + 0.04),
      new THREE.MeshBasicMaterial({
        map: createDaylightParkBackdropTexture(seedOffset),
      })
    );
    backdropMesh.position.set(0, 0, 0.03);
    winGroup.add(backdropMesh);

    // 3. 3D Miniature Outdoor Leafy Park Trees & Grass Strip inside window recess
    const grassStrip = new THREE.Mesh(new THREE.BoxGeometry(innerW, 0.18, 0.14), lawnMat);
    grassStrip.position.set(0, -innerH / 2 + 0.08, 0.1);
    winGroup.add(grassStrip);

    const treeOffsets = innerW > 3.8 ? [-1.45, -0.55, 0.85, 1.52] : [-1.15, 0.2, 1.12];
    treeOffsets.forEach((tx, idx) => {
      const treeG = new THREE.Group();
      const s = 0.8 + (idx % 2) * 0.22;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032 * s, 0.045 * s, 0.34 * s, 8),
        trunkMat
      );
      trunk.position.y = 0.17 * s;
      treeG.add(trunk);

      const crown = new THREE.Mesh(
        new THREE.SphereGeometry(0.22 * s, 12, 10),
        idx % 2 === 0 ? foliageMatA : foliageMatB
      );
      crown.position.y = 0.42 * s;
      crown.scale.set(1.08, 1.16, 0.45);
      treeG.add(crown);

      treeG.position.set(tx, -innerH / 2 + 0.14, 0.085);
      winGroup.add(treeG);
    });

    // 4. Clear Soft-Tinted Daylight Window Glass
    const glassMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(innerW, innerH),
      new THREE.MeshStandardMaterial({
        color: 0xeef8ff,
        transparent: true,
        opacity: 0.14,
        roughness: 0.12,
        metalness: 0.06,
        depthWrite: false,
      })
    );
    glassMesh.position.set(0, 0, 0.2);
    winGroup.add(glassMesh);

    // 5. Warm Oak Lattice Mullions
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(innerW, 0.065, 0.05), lightOakMat);
    hBar.position.set(0, 0.08, 0.215);
    winGroup.add(hBar);

    for (let m = 1; m <= verticalMullions; m++) {
      const mx = -innerW / 2 + (innerW / (verticalMullions + 1)) * m;
      const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.065, innerH, 0.05), lightOakMat);
      vBar.position.set(mx, 0, 0.215);
      winGroup.add(vBar);
    }

    // Small terracotta windowsill planter pot for cozy interior detail
    const miniPot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.056, 0.11, 12),
      new THREE.MeshStandardMaterial({ color: 0xd98a63, roughness: 0.78 })
    );
    miniPot.position.set(-innerW * 0.28, -height / 2 + frameThick + 0.055, frameDepth + 0.05);
    winGroup.add(miniPot);

    const miniSprout = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), foliageMatB);
    miniSprout.scale.set(1.1, 0.88, 1.1);
    miniSprout.position.set(-innerW * 0.28, -height / 2 + frameThick + 0.13, frameDepth + 0.05);
    winGroup.add(miniSprout);

    return winGroup;
  };

  // Two panoramic daylight oak windows along the Left Wall (-X) above the oak wainscoting
  const leftDayWindowNorth = createDaylightOakWindow(4.35, 2.34, 2, 0);
  leftDayWindowNorth.position.set(-10.98, 3.38, -3.25);
  leftDayWindowNorth.rotation.y = Math.PI / 2;
  defaultWindowsGroup.add(leftDayWindowNorth);

  const leftDayWindowSouth = createDaylightOakWindow(3.75, 2.34, 2, 1);
  leftDayWindowSouth.position.set(-10.98, 3.38, 2.45);
  leftDayWindowSouth.rotation.y = Math.PI / 2;
  defaultWindowsGroup.add(leftDayWindowSouth);

  // Soft Warm Afternoon Sunlight Patches projected onto the oak floor near the Left Wall windows
  const createSunlightPatchTexture = (panes: number): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 512, 512);

    const padX = 42;
    const padY = 38;
    const totalW = 512 - padX * 2;
    const totalH = 512 - padY * 2;
    const gap = 22;
    const paneW = (totalW - gap * (panes - 1)) / panes;
    const rowH = (totalH - gap) / 2;

    for (let r = 0; r < 2; r++) {
      for (let p = 0; p < panes; p++) {
        const px = padX + p * (paneW + gap);
        const py = padY + r * (rowH + gap);
        const grad = ctx.createLinearGradient(0, py, 0, py + rowH);
        grad.addColorStop(0, r === 0 ? 'rgba(255, 244, 206, 0.26)' : 'rgba(255, 244, 206, 0.20)');
        grad.addColorStop(1, r === 0 ? 'rgba(255, 244, 206, 0.18)' : 'rgba(255, 244, 206, 0.05)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(px, py, paneW, rowH, 16);
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const sunlightPatchTex = createSunlightPatchTexture(3);
  const sunlightPatchMat = new THREE.MeshBasicMaterial({
    map: sunlightPatchTex,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1.2,
    polygonOffsetUnits: -1.2,
  });

  const sunPatchNorth = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 4.15), sunlightPatchMat);
  sunPatchNorth.rotation.x = -Math.PI / 2;
  sunPatchNorth.rotation.z = -0.06;
  sunPatchNorth.position.set(-9.35, 0.014, -3.1);
  defaultWindowsGroup.add(sunPatchNorth);

  const sunPatchSouth = new THREE.Mesh(new THREE.PlaneGeometry(2.25, 3.55), sunlightPatchMat);
  sunPatchSouth.rotation.x = -Math.PI / 2;
  sunPatchSouth.rotation.z = -0.06;
  sunPatchSouth.position.set(-9.35, 0.014, 2.6);
  defaultWindowsGroup.add(sunPatchSouth);

  // ========================================================
  // 3-C. Winter Theme Exclusive Diorama ('poll-winter-snacks' ONLY)
  // - 2 Large Warm-Oak Lattice Windows with 3D Snowy Outdoor Scenery & Falling Snow
  // - Snow-dusted miniature clay winter fir trees in ceramic pots
  // - Warm twinkling fairy-light garlands & festive winter wreaths
  // - Gentle cozy hearth glow (safe with toneMappingExposure = 1.02)
  // ========================================================
  const winterThemeGroup = new THREE.Group();
  winterThemeGroup.visible = false;
  sceneGroup.add(winterThemeGroup);

  interface SnowParticleField {
    positions: Float32Array;
    attr: THREE.BufferAttribute;
    baseX: Float32Array;
    speeds: Float32Array;
    swayAmp: Float32Array;
    swayFreq: Float32Array;
    phases: Float32Array;
    minY: number;
    maxY: number;
    minX: number;
    maxX: number;
  }

  const snowFields: SnowParticleField[] = [];
  const twinkleBulbMaterials: { mat: THREE.MeshStandardMaterial; phase: number }[] = [];
  let winterAnimTime = 0;

  // Shared soft circular radial snowflake sprite texture
  const createSnowflakeTexture = (): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.45, 'rgba(244, 250, 255, 0.92)');
    grad.addColorStop(1, 'rgba(230, 245, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  const sharedSnowflakeTex = createSnowflakeTexture();

  // Crisp twilight/snowy winter outdoor sky canvas backdrop
  const createWinterSkyBackdropTexture = (seedOffset: number): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 768;
    c.height = 448;
    const ctx = c.getContext('2d')!;

    // Cozy clear winter dusk-to-horizon sky gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 448);
    skyGrad.addColorStop(0, '#2B4C7E');
    skyGrad.addColorStop(0.45, '#5680B3');
    skyGrad.addColorStop(0.78, '#A9CBE8');
    skyGrad.addColorStop(1, '#DCECF8');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, 768, 448);

    // Soft glowing winter moon & halo
    const moonX = seedOffset === 0 ? 590 : 195;
    const moonY = 92;
    const moonGlow = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 96);
    moonGlow.addColorStop(0, 'rgba(255, 248, 224, 0.95)');
    moonGlow.addColorStop(0.32, 'rgba(255, 242, 204, 0.45)');
    moonGlow.addColorStop(1, 'rgba(255, 242, 204, 0.0)');
    ctx.fillStyle = moonGlow;
    ctx.beginPath();
    ctx.arc(moonX, moonY, 96, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFF9E6';
    ctx.beginPath();
    ctx.arc(moonX, moonY, 26, 0, Math.PI * 2);
    ctx.fill();

    // Subtle twinkling winter stars in upper sky
    for (let s = 0; s < 26; s++) {
      const sx = seededNoise(s * 17 + seedOffset * 91) * 768;
      const sy = seededNoise(s * 31 + seedOffset * 53) * 180;
      const sr = 1.2 + seededNoise(s * 7) * 2.1;
      ctx.fillStyle = `rgba(255, 253, 245, ${0.45 + seededNoise(s * 11) * 0.5})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distant snow-covered hills (2 soft depth layers)
    ctx.fillStyle = '#B8D4EA';
    ctx.beginPath();
    ctx.moveTo(0, 315);
    ctx.quadraticCurveTo(190, 245, 390, 295);
    ctx.quadraticCurveTo(600, 340, 768, 270);
    ctx.lineTo(768, 448);
    ctx.lineTo(0, 448);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#EBF5FC';
    ctx.beginPath();
    ctx.moveTo(0, 355);
    ctx.quadraticCurveTo(220, 305, 450, 345);
    ctx.quadraticCurveTo(640, 375, 768, 330);
    ctx.lineTo(768, 448);
    ctx.lineTo(0, 448);
    ctx.closePath();
    ctx.fill();

    // Distant warm glowing cozy village cabin silhouette with glowing yellow windows
    const houseX = seedOffset === 0 ? 155 : 535;
    const houseY = 296;
    ctx.fillStyle = '#536885';
    ctx.fillRect(houseX, houseY, 68, 44);
    ctx.fillStyle = '#F7FBFF';
    ctx.beginPath();
    ctx.moveTo(houseX - 10, houseY + 2);
    ctx.lineTo(houseX + 34, houseY - 28);
    ctx.lineTo(houseX + 78, houseY + 2);
    ctx.closePath();
    ctx.fill();
    // Warm glowing cabin windows
    ctx.fillStyle = '#FFD984';
    ctx.fillRect(houseX + 12, houseY + 12, 16, 16);
    ctx.fillRect(houseX + 40, houseY + 12, 16, 16);

    // Distant soft winter pine silhouettes
    const treeXs = [70, 118, 268, 335, 448, 635, 695];
    treeXs.forEach((tx, idx) => {
      const ty = 328 + (idx % 2) * 14;
      const th = 56 + (idx % 3) * 16;
      ctx.fillStyle = '#4B6B7C';
      ctx.beginPath();
      ctx.moveTo(tx, ty - th);
      ctx.lineTo(tx - th * 0.34, ty);
      ctx.lineTo(tx + th * 0.34, ty);
      ctx.closePath();
      ctx.fill();

      // White snow cap on distant pine
      ctx.fillStyle = '#F4FAFF';
      ctx.beginPath();
      ctx.moveTo(tx, ty - th);
      ctx.lineTo(tx - th * 0.19, ty - th * 0.56);
      ctx.lineTo(tx + th * 0.19, ty - th * 0.56);
      ctx.closePath();
      ctx.fill();
    });

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  // Helper: Build a recessed 3D Winter Snow Window with animated falling snowflakes
  const createWinterSnowWindow = (
    width: number,
    height: number,
    verticalMullions: number,
    seedOffset: number
  ): THREE.Group => {
    const winGroup = new THREE.Group();
    const frameThick = 0.14;
    const frameDepth = 0.24;
    const innerW = width - frameThick * 2;
    const innerH = height - frameThick * 2;

    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xf7fbff,
      roughness: 0.78,
      metalness: 0.0,
      emissive: 0x3a5270,
      emissiveIntensity: 0.16,
    });
    const outdoorPineMat = new THREE.MeshStandardMaterial({
      color: 0x355c50,
      roughness: 0.84,
      metalness: 0.0,
    });

    // 1. Deep Wooden Shadowbox Frame (protrudes cleanly from wall face)
    const topBeam = new THREE.Mesh(
      createRoundedSlabGeometry(width + 0.08, frameThick, frameDepth + 0.04, 0.04, 0.015),
      lightOakMat
    );
    topBeam.position.set(0, height / 2 - frameThick / 2, frameDepth / 2);
    topBeam.castShadow = true;
    winGroup.add(topBeam);

    const bottomSill = new THREE.Mesh(
      createRoundedSlabGeometry(width + 0.2, frameThick + 0.02, frameDepth + 0.14, 0.05, 0.02),
      mediumOakMat
    );
    bottomSill.position.set(0, -height / 2 + frameThick / 2 - 0.01, frameDepth / 2 + 0.05);
    bottomSill.castShadow = true;
    bottomSill.receiveShadow = true;
    winGroup.add(bottomSill);

    [-1, 1].forEach((side) => {
      const sideBeam = new THREE.Mesh(
        createRoundedPanelGeometry(frameThick, height - frameThick * 1.4, frameDepth, 0.04, 0.015),
        lightOakMat
      );
      sideBeam.position.set(side * (width / 2 - frameThick / 2), 0, frameDepth / 2);
      sideBeam.castShadow = true;
      winGroup.add(sideBeam);
    });

    // 2. Snowy Winter Sky Canvas Backdrop inside window alcove
    const backdropMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(innerW + 0.04, innerH + 0.04),
      new THREE.MeshBasicMaterial({
        map: createWinterSkyBackdropTexture(seedOffset),
      })
    );
    backdropMesh.position.set(0, 0, 0.03);
    winGroup.add(backdropMesh);

    // 3. 3D Miniature Snow-Dusted Pines & Warm Streetlamp inside window depth
    const baseSnowFloor = new THREE.Mesh(
      new THREE.BoxGeometry(innerW, 0.22, 0.16),
      snowMat
    );
    baseSnowFloor.position.set(0, -innerH / 2 + 0.08, 0.11);
    winGroup.add(baseSnowFloor);

    // Sculpted rolling snowdrifts along the bottom outer windowsill
    const driftCount = Math.max(4, Math.round(innerW * 1.8));
    for (let d = 0; d < driftCount; d++) {
      const frac = driftCount === 1 ? 0.5 : d / (driftCount - 1);
      const dx = -innerW * 0.44 + frac * innerW * 0.88;
      const r = 0.13 + seededNoise(d * 19 + seedOffset * 7) * 0.09;
      const drift = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), snowMat);
      drift.scale.set(1.75, 0.55, 0.65);
      drift.position.set(dx, -innerH / 2 + 0.16, 0.145);
      winGroup.add(drift);
    }

    // 3D miniature snow-capped fir trees inside the window vista
    const pineOffsets =
      innerW > 3.5
        ? [-1.62, -0.82, 0.95, 1.65]
        : [-1.08, -0.35, 1.02];
    pineOffsets.forEach((px, idx) => {
      const pineG = new THREE.Group();
      const s = 0.78 + (idx % 2) * 0.22;
      const lowerCone = new THREE.Mesh(new THREE.ConeGeometry(0.2 * s, 0.44 * s, 10), outdoorPineMat);
      lowerCone.position.y = 0.22 * s;
      pineG.add(lowerCone);

      const upperCone = new THREE.Mesh(new THREE.ConeGeometry(0.15 * s, 0.36 * s, 10), outdoorPineMat);
      upperCone.position.y = 0.46 * s;
      pineG.add(upperCone);

      const snowTip = new THREE.Mesh(new THREE.ConeGeometry(0.115 * s, 0.22 * s, 10), snowMat);
      snowTip.position.y = 0.54 * s;
      pineG.add(snowTip);

      pineG.scale.z = 0.38;
      pineG.position.set(px, -innerH / 2 + 0.15, 0.085);
      winGroup.add(pineG);
    });

    // Warm glowing miniature outdoor streetlamp inside the window scene
    const lampX = innerW > 3.5 ? 0.25 : 0.38;
    const lampPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.024, 0.78, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.6 })
    );
    lampPost.position.set(lampX, -innerH / 2 + 0.52, 0.095);
    winGroup.add(lampPost);

    const lampHeadMat = new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffc864,
      emissiveIntensity: 1.75,
      roughness: 0.3,
    });
    const lampHead = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), lampHeadMat);
    lampHead.scale.set(1, 1, 0.65);
    lampHead.position.set(lampX, -innerH / 2 + 0.92, 0.095);
    winGroup.add(lampHead);

    // 4. Animated Falling Snowflakes (THREE.Points inside window volume)
    const flakeCount = innerW > 3.5 ? 110 : 80;
    const positions = new Float32Array(flakeCount * 3);
    const baseX = new Float32Array(flakeCount);
    const speeds = new Float32Array(flakeCount);
    const swayAmp = new Float32Array(flakeCount);
    const swayFreq = new Float32Array(flakeCount);
    const phases = new Float32Array(flakeCount);

    const minX = -innerW / 2 + 0.08;
    const maxX = innerW / 2 - 0.08;
    const minY = -innerH / 2 + 0.16;
    const maxY = innerH / 2 - 0.06;

    for (let i = 0; i < flakeCount; i++) {
      const rx = minX + seededNoise(i * 13.7 + seedOffset * 101) * (maxX - minX);
      const ry = minY + seededNoise(i * 29.3 + seedOffset * 47) * (maxY - minY);
      const rz = 0.115 + seededNoise(i * 7.1 + seedOffset * 19) * 0.065;
      baseX[i] = rx;
      positions[i * 3] = rx;
      positions[i * 3 + 1] = ry;
      positions[i * 3 + 2] = rz;
      speeds[i] = 0.28 + seededNoise(i * 41.2 + seedOffset) * 0.34;
      swayAmp[i] = 0.05 + seededNoise(i * 19.8) * 0.11;
      swayFreq[i] = 1.1 + seededNoise(i * 23.4) * 1.4;
      phases[i] = seededNoise(i * 5.9) * Math.PI * 2;
    }

    const snowGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    snowGeo.setAttribute('position', posAttr);

    const snowPointsMat = new THREE.PointsMaterial({
      map: sharedSnowflakeTex,
      color: 0xffffff,
      size: 0.115,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const snowPoints = new THREE.Points(snowGeo, snowPointsMat);
    winGroup.add(snowPoints);

    snowFields.push({
      positions,
      attr: posAttr,
      baseX,
      speeds,
      swayAmp,
      swayFreq,
      phases,
      minY,
      maxY,
      minX,
      maxX,
    });

    // 5. Low-opacity glossy glass pane (keeps snowy view & snowflakes crisp)
    const glassMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(innerW, innerH),
      new THREE.MeshStandardMaterial({
        color: 0xe6f4ff,
        transparent: true,
        opacity: 0.15,
        roughness: 0.12,
        metalness: 0.08,
        depthWrite: false,
      })
    );
    glassMesh.position.set(0, 0, 0.2);
    winGroup.add(glassMesh);

    // 6. Warm Oak Lattice Mullions (window grid bars)
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(innerW, 0.065, 0.05), lightOakMat);
    hBar.position.set(0, 0.08, 0.215);
    winGroup.add(hBar);

    for (let m = 1; m <= verticalMullions; m++) {
      const mx = -innerW / 2 + (innerW / (verticalMullions + 1)) * m;
      const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.065, innerH, 0.05), lightOakMat);
      vBar.position.set(mx, 0, 0.215);
      winGroup.add(vBar);
    }

    // Subtle indoor snow-puff frost accents resting on lower mullion bar
    for (let f = 0; f <= verticalMullions; f++) {
      const paneW = innerW / (verticalMullions + 1);
      const cx = -innerW / 2 + paneW * (f + 0.5);
      const sillSnow = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.032, paneW * 0.55, 6, 10),
        snowMat
      );
      sillSnow.rotation.z = Math.PI / 2;
      sillSnow.scale.set(0.75, 1, 0.7);
      sillSnow.position.set(cx, -innerH / 2 + 0.04, 0.21);
      winGroup.add(sillSnow);
    }

    return winGroup;
  };

  // Window #1: Panoramic Left Wall Winter Window (replaces old blind-spot poster wall space!)
  const leftWinterWindow = createWinterSnowWindow(4.65, 2.38, 2, 0);
  leftWinterWindow.position.set(-10.98, 3.45, -1.8);
  leftWinterWindow.rotation.y = Math.PI / 2;
  winterThemeGroup.add(leftWinterWindow);

  // Window #2: Back Wall Right Winter Window (balances Taegeukgi on back wall left; clear of banner!)
  const backRightWinterWindow = createWinterSnowWindow(3.3, 2.22, 1, 1);
  backRightWinterWindow.position.set(7.9, 3.55, -8.98);
  winterThemeGroup.add(backRightWinterWindow);

  // Helper: Snow-Dusted Clay Miniature Winter Fir Tree in Warm Ceramic Pot
  const createClayWinterFirTree = (scale = 1): THREE.Group => {
    const treeGroup = new THREE.Group();
    const ceramicPotMat = new THREE.MeshStandardMaterial({
      color: 0xc95a5a, // Festive warm winter cranberry pot
      roughness: 0.78,
      metalness: 0.0,
    });
    const creamPotTrimMat = new THREE.MeshStandardMaterial({
      color: 0xfaf3e8,
      roughness: 0.82,
    });
    const firMat1 = new THREE.MeshStandardMaterial({
      color: 0x3b6e56,
      roughness: 0.84,
      metalness: 0.0,
    });
    const firMat2 = new THREE.MeshStandardMaterial({
      color: 0x4b8267,
      roughness: 0.84,
      metalness: 0.0,
    });
    const snowCapMat = new THREE.MeshStandardMaterial({
      color: 0xf8fbff,
      roughness: 0.82,
      metalness: 0.0,
    });

    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.18, 0.36, 18), ceramicPotMat);
    pot.position.y = 0.18;
    pot.castShadow = true;
    pot.receiveShadow = true;
    treeGroup.add(pot);

    const potRim = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.036, 10, 20), creamPotTrimMat);
    potRim.rotation.x = Math.PI / 2;
    potRim.position.y = 0.35;
    potRim.castShadow = true;
    treeGroup.add(potRim);

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.07, 0.36, 10),
      new THREE.MeshStandardMaterial({ color: 0x7b583e, roughness: 0.88 })
    );
    trunk.position.y = 0.45;
    trunk.castShadow = true;
    treeGroup.add(trunk);

    // 3 tiered rounded clay fir boughs + snow dusting rings
    const tiers = [
      { y: 0.78, r: 0.44, h: 0.56, mat: firMat1 },
      { y: 1.15, r: 0.35, h: 0.48, mat: firMat2 },
      { y: 1.48, r: 0.25, h: 0.42, mat: firMat1 },
    ];
    tiers.forEach(({ y, r, h, mat }) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 16), mat);
      cone.position.y = y;
      cone.castShadow = true;
      cone.receiveShadow = true;
      treeGroup.add(cone);

      // Soft snowy frosting rim on bough
      const snowRim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.76, 0.036, 8, 16), snowCapMat);
      snowRim.rotation.x = Math.PI / 2;
      snowRim.position.y = y - h * 0.28;
      treeGroup.add(snowRim);
    });

    // Cute warm gold topper star/orb & tiny pastel clay ornaments
    const topperMat = new THREE.MeshStandardMaterial({
      color: 0xffd56b,
      emissive: 0xffbc42,
      emissiveIntensity: 0.65,
      roughness: 0.4,
    });
    const topper = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 0), topperMat);
    topper.position.y = 1.75;
    treeGroup.add(topper);

    const ornColors = [0xe86161, 0xffd166, 0xfff8ec, 0x7ec4f0];
    const ornPositions: [number, number, number][] = [
      [0.24, 0.72, 0.22],
      [-0.26, 0.78, 0.16],
      [0.04, 0.82, -0.28],
      [0.18, 1.1, 0.16],
      [-0.17, 1.16, 0.15],
      [0.08, 1.4, 0.14],
    ];
    ornPositions.forEach(([ox, oy, oz], idx) => {
      const ornMat = new THREE.MeshStandardMaterial({
        color: ornColors[idx % ornColors.length],
        emissive: idx % 2 === 1 ? 0xffc864 : 0x000000,
        emissiveIntensity: idx % 2 === 1 ? 0.55 : 0,
        roughness: 0.45,
      });
      const orn = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), ornMat);
      orn.position.set(ox, oy, oz);
      treeGroup.add(orn);
    });

    treeGroup.scale.setScalar(scale);
    return treeGroup;
  };

  // Place 3 snow-dusted winter trees in exact non-walkable corner spots (+ 1 cozy edge tree)
  const winterTreeBackLeft = createClayWinterFirTree(1.06);
  winterTreeBackLeft.position.set(-9.9, 0, -7.9);
  winterThemeGroup.add(winterTreeBackLeft);

  const winterTreeBackRight = createClayWinterFirTree(1.14);
  winterTreeBackRight.position.set(9.7, 0, -7.8);
  winterThemeGroup.add(winterTreeBackRight);

  const winterTreeFrontLeft = createClayWinterFirTree(0.96);
  winterTreeFrontLeft.position.set(-9.8, 0, 7.6);
  winterThemeGroup.add(winterTreeFrontLeft);

  // Helper: Warm Glowing Fairy-Light Garland Draped Along Banner / Windows
  const createFairyLightGarland = (
    points: THREE.Vector3[],
    bulbCount: number
  ): THREE.Group => {
    const g = new THREE.Group();
    const curve = new THREE.CatmullRomCurve3(points);
    const cordGeo = new THREE.TubeGeometry(curve, 32, 0.018, 8, false);
    const cordMat = new THREE.MeshStandardMaterial({
      color: 0x3b634b,
      roughness: 0.85,
    });
    const cordMesh = new THREE.Mesh(cordGeo, cordMat);
    g.add(cordMesh);

    const bulbGeo = new THREE.SphereGeometry(0.046, 10, 8);
    const warmBulbColors = [0xffe7a8, 0xffd584, 0xfff3d4];

    for (let i = 0; i < bulbCount; i++) {
      const t = bulbCount === 1 ? 0.5 : i / (bulbCount - 1);
      const pt = curve.getPoint(t);
      const mat = new THREE.MeshStandardMaterial({
        color: warmBulbColors[i % warmBulbColors.length],
        emissive: 0xffc666,
        emissiveIntensity: 1.25,
        roughness: 0.25,
      });
      const bulb = new THREE.Mesh(bulbGeo, mat);
      bulb.position.copy(pt);
      bulb.position.y -= 0.032;
      g.add(bulb);
      twinkleBulbMaterials.push({ mat, phase: i * 0.85 });
    }
    return g;
  };

  // Garland #1: Draped along the top edge of the Overhead Grand Banner
  const bannerGarland = createFairyLightGarland(
    [
      new THREE.Vector3(-5.15, 5.14, -8.84),
      new THREE.Vector3(-2.6, 4.92, -8.84),
      new THREE.Vector3(0, 5.1, -8.84),
      new THREE.Vector3(2.6, 4.92, -8.84),
      new THREE.Vector3(5.15, 5.14, -8.84),
    ],
    15
  );
  winterThemeGroup.add(bannerGarland);

  // Garland #2: Draped across top of Left Wall Winter Window
  const leftWindowGarland = createFairyLightGarland(
    [
      new THREE.Vector3(-10.74, 4.74, -4.15),
      new THREE.Vector3(-10.74, 4.54, -2.95),
      new THREE.Vector3(-10.74, 4.7, -1.8),
      new THREE.Vector3(-10.74, 4.54, -0.65),
      new THREE.Vector3(-10.74, 4.74, 0.55),
    ],
    11
  );
  winterThemeGroup.add(leftWindowGarland);

  // Garland #3: Draped across top of Back Wall Right Winter Window
  const backWindowGarland = createFairyLightGarland(
    [
      new THREE.Vector3(6.2, 4.76, -8.74),
      new THREE.Vector3(7.05, 4.58, -8.74),
      new THREE.Vector3(7.9, 4.72, -8.74),
      new THREE.Vector3(8.75, 4.58, -8.74),
      new THREE.Vector3(9.6, 4.76, -8.74),
    ],
    9
  );
  winterThemeGroup.add(backWindowGarland);

  // Helper: Sculpted Clay Winter Wreath with Red Berries & Ribbon Bow
  const createClayWinterWreath = (): THREE.Group => {
    const w = new THREE.Group();
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x3b7252,
      roughness: 0.84,
    });
    const berryMat = new THREE.MeshStandardMaterial({
      color: 0xd9454b,
      roughness: 0.45,
    });
    const ribbonMat = new THREE.MeshStandardMaterial({
      color: 0xd94b50,
      roughness: 0.65,
    });

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.088, 12, 24), ringMat);
    ring.castShadow = true;
    w.add(ring);

    // Subtle snow puffs & holly berries around the wreath
    const berryGeo = new THREE.SphereGeometry(0.036, 10, 8);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const berry = new THREE.Mesh(berryGeo, berryMat);
      berry.position.set(Math.cos(ang) * 0.32, Math.sin(ang) * 0.32, 0.075);
      w.add(berry);
    }

    // Top red clay bow
    const bowCenter = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), ribbonMat);
    bowCenter.position.set(0, 0.33, 0.09);
    w.add(bowCenter);

    [-1, 1].forEach((side) => {
      const loop = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), ribbonMat);
      loop.scale.set(1.25, 0.72, 0.55);
      loop.position.set(side * 0.095, 0.35, 0.085);
      loop.rotation.z = side * -0.22;
      w.add(loop);

      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.14, 6, 10), ribbonMat);
      tail.position.set(side * 0.055, 0.21, 0.08);
      tail.rotation.z = side * 0.28;
      w.add(tail);
    });

    return w;
  };

  // Wreath #1: Back wall between Taegeukgi (-8.0) and Overhead Banner (-5.1) -> clear spot at X = -5.85
  const backWreath = createClayWinterWreath();
  backWreath.position.set(-5.85, 3.85, -8.92);
  winterThemeGroup.add(backWreath);

  // Wreath #2: Left wall south of Left Window (above butterPartition) -> clear spot at Z = 2.2
  const leftWreath = createClayWinterWreath();
  leftWreath.position.set(-10.92, 3.35, 2.2);
  leftWreath.rotation.y = Math.PI / 2;
  winterThemeGroup.add(leftWreath);

  // Subtle cozy warm interior glow for winter cabin vibe (gentle intensity — never washes out exposure 1.02)
  const winterWarmLight = new THREE.PointLight(0xffcb85, 0.35, 16, 1.8);
  winterWarmLight.position.set(-3.2, 4.1, -3.2);
  winterThemeGroup.add(winterWarmLight);

  // ========================================================
  // 3-D. Boutique Cinema Exclusive Diorama ('theme === cinema' ONLY)
  // - Burgundy Red Carpet with Gold Borders & Warm Floor Guide Lights
  // - Back-Wall Pleated Burgundy Velvet Curtains & Bulb Marquee Frame
  // - Left-Wall Night Cinema Lounge Window + Vertical 2:3 'NOW VOTING' LED Poster Lightboxes
  // - 3D '오늘의 상영 후보 안내' Tripod Easel Stand beside Zone 1 Desk
  // ========================================================
  const cinemaFloorTexture = createCinemaWalnutFloorTexture();
  const cinemaCarpetTexture = createCinemaRedCarpetTexture();
  const classicBackWainscotTex = backWainscotMat.map;
  const classicLeftWainscotTex = leftWainscotMat.map;
  const cinemaBackWainscotTex = createCinemaWainscotingTexture(11);
  const cinemaLeftWainscotTex = createCinemaWainscotingTexture(9);

  const cinemaBrushedGoldMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    roughness: 0.34,
    metalness: 0.65,
  });
  const cinemaDarkWalnutMat = new THREE.MeshStandardMaterial({
    color: 0x2a212d,
    roughness: 0.56,
    metalness: 0.06,
  });
  const cinemaVelvetA = new THREE.MeshStandardMaterial({
    color: 0x8b1e2f,
    roughness: 0.92,
    metalness: 0.0,
  });
  const cinemaVelvetB = new THREE.MeshStandardMaterial({
    color: 0x681321,
    roughness: 0.94,
    metalness: 0.0,
  });
  const cinemaMarqueeBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff1c2,
    emissive: 0xffbc4c,
    emissiveIntensity: 0.95,
    roughness: 0.28,
    metalness: 0.05,
  });

  // 1) Burgundy Red Carpet & Floor Guide Lights (Entrance -> 1 -> 2 -> 3 -> 4 -> Exit)
  const cinemaCarpetGroup = new THREE.Group();
  cinemaCarpetGroup.visible = false;
  sceneGroup.add(cinemaCarpetGroup);

  const carpetGoldBorderMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    roughness: 0.38,
    metalness: 0.58,
    polygonOffset: true,
    polygonOffsetFactor: -1.1,
    polygonOffsetUnits: -1.1,
  });
  const carpetVelvetMat = new THREE.MeshStandardMaterial({
    map: cinemaCarpetTexture,
    roughness: 0.9,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1.5,
    polygonOffsetUnits: -1.5,
  });

  const addRedCarpetRunner = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    rotY = 0,
    yBase = 0.012
  ) => {
    const seg = new THREE.Group();
    seg.position.set(cx, yBase, cz);
    seg.rotation.y = rotY;

    const goldBase = new THREE.Mesh(
      new THREE.ShapeGeometry(createRoundedRectShape(w + 0.14, d + 0.14, 0.14), 10),
      carpetGoldBorderMat
    );
    goldBase.rotation.x = -Math.PI / 2;
    goldBase.receiveShadow = true;
    seg.add(goldBase);

    const redTop = new THREE.Mesh(
      new THREE.ShapeGeometry(createRoundedRectShape(w, d, 0.1), 10),
      carpetVelvetMat
    );
    redTop.rotation.x = -Math.PI / 2;
    redTop.position.y = 0.002;
    redTop.receiveShadow = true;
    seg.add(redTop);

    cinemaCarpetGroup.add(seg);
  };

  // Entrance (-6.5, 4.5) -> Zone 1 Desk (-6.5, -3.3)
  addRedCarpetRunner(-6.5, 0.65, 1.66, 8.1, 0, 0.011);
  // Zone 1 (-6.5, -3.38) -> Zone 2 (0, -3.38) -> Zone 3 (5.5, -3.38)
  addRedCarpetRunner(-0.35, -3.38, 13.9, 1.62, 0, 0.012);
  // Zone 3 (5.95, -3.38) -> Zone 4 Billboard (6.1, 1.8)
  addRedCarpetRunner(5.95, -0.55, 1.62, 5.9, 0, 0.011);
  // Zone 4 (6.05, 1.95) -> Exit (8.5, 4.3)
  addRedCarpetRunner(7.25, 3.12, 1.56, 3.85, Math.PI / 4, 0.012);

  // Cinema Red Carpet Front Premiere Title Strip (replaces classic sage directional strip)
  const cinemaPathCanvas = document.createElement('canvas');
  cinemaPathCanvas.width = 1024;
  cinemaPathCanvas.height = 224;
  const cpCtx = cinemaPathCanvas.getContext('2d')!;
  cpCtx.fillStyle = 'rgba(23, 18, 31, 0.96)';
  cpCtx.beginPath();
  cpCtx.roundRect(14, 22, 996, 180, 90);
  cpCtx.fill();
  cpCtx.strokeStyle = '#D4AF37';
  cpCtx.lineWidth = 8;
  cpCtx.stroke();
  cpCtx.fillStyle = '#F5D77F';
  cpCtx.font = 'bold 35px "Pretendard", "Noto Sans KR", sans-serif';
  cpCtx.textAlign = 'center';
  cpCtx.textBaseline = 'middle';
  cpCtx.fillText(
    '🎬 상영작 투표 동선  ▶  1. 티켓·투표권  ▶  2. 기표 부스  ▶  3. 투표함  ▶  4. BOX OFFICE',
    512,
    112
  );
  const cinemaPathTex = new THREE.CanvasTexture(cinemaPathCanvas);
  cinemaPathTex.colorSpace = THREE.SRGBColorSpace;
  const cinemaPathMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(10.6, 1.12),
    new THREE.MeshBasicMaterial({
      map: cinemaPathTex,
      transparent: true,
      opacity: 0.95,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  cinemaPathMesh.rotation.x = -Math.PI / 2;
  cinemaPathMesh.position.set(0.1, 0.022, 3.85);
  cinemaCarpetGroup.add(cinemaPathMesh);

  // Warm Glowing Circular Brass Floor Guide Lights along the Red Carpet edges
  const guideRimGeo = new THREE.CylinderGeometry(0.085, 0.098, 0.02, 16);
  const guideLensGeo = new THREE.CylinderGeometry(0.058, 0.058, 0.024, 16);
  const guideLensMat = new THREE.MeshStandardMaterial({
    color: 0xfff0c2,
    emissive: 0xffb84d,
    emissiveIntensity: 1.15,
    roughness: 0.25,
  });
  const guideLightCoords: [number, number][] = [
    [-7.46, 3.8],
    [-5.54, 3.8],
    [-7.46, 1.2],
    [-5.54, 1.2],
    [-7.46, -1.4],
    [-5.54, -1.4],
    [-3.35, -4.32],
    [-3.35, -2.44],
    [2.75, -4.32],
    [2.75, -2.44],
    [5.02, -0.8],
    [6.88, -0.8],
    [5.02, 1.4],
    [7.05, 1.75],
    [7.62, 4.48],
    [9.18, 3.45],
  ];
  guideLightCoords.forEach(([gx, gz]) => {
    const puck = new THREE.Group();
    puck.position.set(gx, 0.012, gz);
    const rim = new THREE.Mesh(guideRimGeo, cinemaBrushedGoldMat);
    const lens = new THREE.Mesh(guideLensGeo, guideLensMat);
    lens.position.y = 0.003;
    puck.add(rim, lens);
    cinemaCarpetGroup.add(puck);
  });

  // 2) Back-Wall Pleated Burgundy Velvet Curtains & Marquee Bulb Frame (included in backWallAssembly)
  const cinemaBackWallGroup = new THREE.Group();
  cinemaBackWallGroup.visible = false;
  sceneGroup.add(cinemaBackWallGroup);

  const buildVelvetCurtainWing = (
    centerX: number,
    spanW: number,
    pleats: number,
    tieSide: -1 | 1
  ): THREE.Group => {
    const wing = new THREE.Group();
    wing.position.set(centerX, 0, -8.86);

    const curtainH = 3.74;
    const pleatR = (spanW / pleats) * 0.62;
    const pleatGeo = new THREE.CylinderGeometry(pleatR * 0.92, pleatR * 1.06, curtainH, 12);

    for (let i = 0; i < pleats; i++) {
      const t = pleats === 1 ? 0.5 : i / (pleats - 1);
      const px = -spanW / 2 + t * spanW;
      const pz = Math.sin(i * 1.6) * 0.025;
      const fold = new THREE.Mesh(pleatGeo, i % 2 === 0 ? cinemaVelvetA : cinemaVelvetB);
      fold.position.set(px, 1.35 + curtainH / 2, pz);
      fold.scale.set(1.05, 1, 0.68);
      fold.castShadow = true;
      fold.receiveShadow = true;
      wing.add(fold);
    }

    // Sculpted upper velvet valance pelmet + gold trim rail
    const pelmet = new THREE.Mesh(
      createRoundedPanelGeometry(spanW + 0.14, 0.34, 0.16, 0.06, 0.02),
      cinemaVelvetB
    );
    pelmet.position.set(0, 5.14, 0.04);
    wing.add(pelmet);

    const pelmetGoldBar = new THREE.Mesh(
      createRoundedSlabGeometry(spanW + 0.18, 0.055, 0.19, 0.02, 0.01),
      cinemaBrushedGoldMat
    );
    pelmetGoldBar.position.set(0, 4.96, 0.045);
    wing.add(pelmetGoldBar);

    // Gold rope tieback + tassel
    const tieBand = new THREE.Mesh(
      new THREE.TorusGeometry(Math.min(0.42, spanW * 0.32), 0.028, 8, 18, Math.PI),
      cinemaBrushedGoldMat
    );
    tieBand.rotation.x = Math.PI / 2;
    tieBand.position.set(tieSide * (spanW * 0.14), 2.38, 0.04);
    wing.add(tieBand);

    const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 10), cinemaBrushedGoldMat);
    tassel.position.set(tieSide * (spanW * 0.36), 2.24, 0.12);
    wing.add(tassel);

    return wing;
  };

  // Left velvet drape between Taegeukgi (-9.29..-6.71) and Banner (-5.11..5.11)
  cinemaBackWallGroup.add(buildVelvetCurtainWing(-5.92, 1.24, 7, -1));
  // Right grand theater velvet drapes flanking right side of Banner (5.26..9.6)
  cinemaBackWallGroup.add(buildVelvetCurtainWing(6.28, 1.85, 10, 1));
  cinemaBackWallGroup.add(buildVelvetCurtainWing(8.52, 2.15, 11, 1));

  // Bulb Marquee Sign Frame surrounding Overhead Banner (X ∈ [-5.18, 5.18], Y ∈ [2.84, 5.16])
  const marqueeBulbGeo = new THREE.SphereGeometry(0.044, 10, 8);
  const addMarqueeBulbsAroundRect = (
    parent: THREE.Group,
    cx: number,
    cy: number,
    cz: number,
    halfW: number,
    halfH: number,
    topCount: number,
    sideCount: number
  ) => {
    for (let i = 0; i < topCount; i++) {
      const t = i / (topCount - 1);
      const bx = cx - halfW + t * (halfW * 2);
      const topBulb = new THREE.Mesh(marqueeBulbGeo, cinemaMarqueeBulbMat);
      topBulb.position.set(bx, cy + halfH, cz);
      const botBulb = new THREE.Mesh(marqueeBulbGeo, cinemaMarqueeBulbMat);
      botBulb.position.set(bx, cy - halfH, cz);
      parent.add(topBulb, botBulb);
    }
    for (let j = 1; j < sideCount - 1; j++) {
      const t = j / (sideCount - 1);
      const by = cy - halfH + t * (halfH * 2);
      const leftBulb = new THREE.Mesh(marqueeBulbGeo, cinemaMarqueeBulbMat);
      leftBulb.position.set(cx - halfW, by, cz);
      const rightBulb = new THREE.Mesh(marqueeBulbGeo, cinemaMarqueeBulbMat);
      rightBulb.position.set(cx + halfW, by, cz);
      parent.add(leftBulb, rightBulb);
    }
  };
  addMarqueeBulbsAroundRect(cinemaBackWallGroup, 0, 4.0, -8.88, 5.04, 1.06, 21, 6);

  // 3) Left-Wall Night Cinema Lounge Window (Z = -5.3, leaving Z ∈ [-2.3, 6.5] for 2:3 LED Poster Lightboxes)
  const cinemaWindowsGroup = new THREE.Group();
  cinemaWindowsGroup.visible = false;
  sceneGroup.add(cinemaWindowsGroup);

  const createNightCinemaLoungeWindow = (
    width: number,
    height: number,
    verticalMullions: number,
    seedOffset: number
  ): THREE.Group => {
    const winGroup = new THREE.Group();
    const frameThick = 0.14;
    const frameDepth = 0.24;
    const innerW = width - frameThick * 2;
    const innerH = height - frameThick * 2;

    const topBeam = new THREE.Mesh(
      createRoundedSlabGeometry(width + 0.08, frameThick, frameDepth + 0.04, 0.04, 0.015),
      cinemaDarkWalnutMat
    );
    topBeam.position.set(0, height / 2 - frameThick / 2, frameDepth / 2);
    winGroup.add(topBeam);

    const bottomSill = new THREE.Mesh(
      createRoundedSlabGeometry(width + 0.2, frameThick + 0.02, frameDepth + 0.14, 0.05, 0.02),
      cinemaBrushedGoldMat
    );
    bottomSill.position.set(0, -height / 2 + frameThick / 2 - 0.01, frameDepth / 2 + 0.05);
    winGroup.add(bottomSill);

    [-1, 1].forEach((side) => {
      const sideBeam = new THREE.Mesh(
        createRoundedPanelGeometry(frameThick, height - frameThick * 1.4, frameDepth, 0.04, 0.015),
        cinemaDarkWalnutMat
      );
      sideBeam.position.set(side * (width / 2 - frameThick / 2), 0, frameDepth / 2);
      winGroup.add(sideBeam);
    });

    const backdropMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(innerW + 0.04, innerH + 0.04),
      new THREE.MeshBasicMaterial({
        map: createNightCinemaWindowTexture(seedOffset),
      })
    );
    backdropMesh.position.set(0, 0, 0.03);
    winGroup.add(backdropMesh);

    const glassMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(innerW, innerH),
      new THREE.MeshStandardMaterial({
        color: 0x1c2540,
        transparent: true,
        opacity: 0.18,
        roughness: 0.1,
        metalness: 0.12,
        depthWrite: false,
      })
    );
    glassMesh.position.set(0, 0, 0.2);
    winGroup.add(glassMesh);

    const hBar = new THREE.Mesh(
      new THREE.BoxGeometry(innerW, 0.055, 0.05),
      cinemaBrushedGoldMat
    );
    hBar.position.set(0, 0.08, 0.215);
    winGroup.add(hBar);

    for (let m = 1; m <= verticalMullions; m++) {
      const mx = -innerW / 2 + (innerW / (verticalMullions + 1)) * m;
      const vBar = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, innerH, 0.05),
        cinemaBrushedGoldMat
      );
      vBar.position.set(mx, 0, 0.215);
      winGroup.add(vBar);
    }

    return winGroup;
  };

  const leftCinemaNightWindow = createNightCinemaLoungeWindow(3.85, 2.32, 2, 0);
  leftCinemaNightWindow.position.set(-10.98, 3.38, -5.35);
  leftCinemaNightWindow.rotation.y = Math.PI / 2;
  cinemaWindowsGroup.add(leftCinemaNightWindow);

  // 4) Left-Wall Vertical 2:3 'NOW VOTING' LED Movie Poster Lightbox Gallery (included in leftWallAssembly)
  const cinemaPosterGalleryGroup = new THREE.Group();
  cinemaPosterGalleryGroup.visible = false;
  sceneGroup.add(cinemaPosterGalleryGroup);

  // Illuminated Header Bar above Left-Wall Poster Gallery
  const galleryHeaderCanvas = document.createElement('canvas');
  galleryHeaderCanvas.width = 1024;
  galleryHeaderCanvas.height = 128;
  const ghCtx = galleryHeaderCanvas.getContext('2d')!;
  const paintCinemaGalleryHeader = (candidateCount: number) => {
    const safeCount = Math.max(1, candidateCount || 4);
    ghCtx.fillStyle = '#15121F';
    ghCtx.fillRect(0, 0, 1024, 128);
    ghCtx.strokeStyle = '#D4AF37';
    ghCtx.lineWidth = 6;
    ghCtx.strokeRect(6, 6, 1012, 116);
    ghCtx.fillStyle = '#F5D77F';
    ghCtx.font = '900 42px "Pretendard", "Noto Sans KR", sans-serif';
    ghCtx.textAlign = 'center';
    ghCtx.textBaseline = 'middle';
    ghCtx.fillText(`🎬 NOW VOTING  ·  상영 후보작 ${safeCount}선`, 512, 66);
  };
  paintCinemaGalleryHeader(4);
  const galleryHeaderTex = new THREE.CanvasTexture(galleryHeaderCanvas);
  galleryHeaderTex.colorSpace = THREE.SRGBColorSpace;
  galleryHeaderTex.anisotropy = 8;

  const galleryHeaderFrame = new THREE.Mesh(
    createRoundedPanelGeometry(6.2, 0.48, 0.08, 0.08, 0.015),
    cinemaBrushedGoldMat
  );
  galleryHeaderFrame.position.set(-10.93, 4.46, 2.15);
  galleryHeaderFrame.rotation.y = Math.PI / 2;
  cinemaPosterGalleryGroup.add(galleryHeaderFrame);

  const galleryHeaderPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(6.04, 0.38),
    new THREE.MeshBasicMaterial({ map: galleryHeaderTex })
  );
  galleryHeaderPlane.position.set(-10.885, 4.46, 2.15);
  galleryHeaderPlane.rotation.y = Math.PI / 2;
  cinemaPosterGalleryGroup.add(galleryHeaderPlane);

  interface CinemaLightboxSlot {
    group: THREE.Group;
    posterCanvas: HTMLCanvasElement;
    posterTex: THREE.CanvasTexture;
    plateCanvas: HTMLCanvasElement;
    plateTex: THREE.CanvasTexture;
  }

  const MAX_LIGHTBOX_SLOTS = 5;
  const cinemaLightboxSlots: CinemaLightboxSlot[] = [];

  for (let s = 0; s < MAX_LIGHTBOX_SLOTS; s++) {
    const slotGroup = new THREE.Group();
    slotGroup.rotation.y = Math.PI / 2;
    slotGroup.position.set(-10.92, 2.92, -1.2 + s * 1.68);

    // Outer Brushed Gold LED Lightbox Bezel (true 2:3 vertical frame: 1.18m x 1.77m)
    const goldBezel = new THREE.Mesh(
      createRoundedPanelGeometry(1.3, 1.89, 0.09, 0.07, 0.018),
      cinemaBrushedGoldMat
    );
    goldBezel.castShadow = true;
    slotGroup.add(goldBezel);

    // Inner Glowing Warm White LED Backlight Rim
    const ledRim = new THREE.Mesh(
      new THREE.PlaneGeometry(1.22, 1.81),
      new THREE.MeshBasicMaterial({ color: 0xfff5d6 })
    );
    ledRim.position.z = 0.047;
    slotGroup.add(ledRim);

    // Vertical 2:3 Movie Poster Canvas (360 x 540)
    const pCanvas = document.createElement('canvas');
    pCanvas.width = 360;
    pCanvas.height = 540;
    const pTex = new THREE.CanvasTexture(pCanvas);
    pTex.colorSpace = THREE.SRGBColorSpace;
    pTex.anisotropy = 8;

    const posterPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.16, 1.74),
      new THREE.MeshBasicMaterial({ map: pTex })
    );
    posterPlane.position.z = 0.05;
    slotGroup.add(posterPlane);

    // Brass Nameplate below poster ('기호 N · 영화 제목')
    const nCanvas = document.createElement('canvas');
    nCanvas.width = 384;
    nCanvas.height = 96;
    const nTex = new THREE.CanvasTexture(nCanvas);
    nTex.colorSpace = THREE.SRGBColorSpace;

    const plateBack = new THREE.Mesh(
      createRoundedPanelGeometry(1.26, 0.3, 0.06, 0.05, 0.012),
      cinemaDarkWalnutMat
    );
    plateBack.position.set(0, -1.16, 0.01);
    slotGroup.add(plateBack);

    const plateFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 0.24),
      new THREE.MeshBasicMaterial({ map: nTex })
    );
    plateFace.position.set(0, -1.16, 0.044);
    slotGroup.add(plateFace);

    cinemaPosterGalleryGroup.add(slotGroup);
    cinemaLightboxSlots.push({
      group: slotGroup,
      posterCanvas: pCanvas,
      posterTex: pTex,
      plateCanvas: nCanvas,
      plateTex: nTex,
    });
  }

  // 5) 3D '오늘의 상영 후보 안내 이젤 스탠드' beside Zone 1 Desk (tucked cleanly at X = -8.88, Z = -4.65)
  const cinemaEaselGroup = new THREE.Group();
  cinemaEaselGroup.visible = false;
  cinemaEaselGroup.position.set(-8.88, 0, -4.65);
  cinemaEaselGroup.rotation.y = 0.36;
  sceneGroup.add(cinemaEaselGroup);

  const easelLegGeo = new THREE.CylinderGeometry(0.026, 0.032, 1.92, 12);
  const easelFrontLeftLeg = new THREE.Mesh(easelLegGeo, cinemaDarkWalnutMat);
  easelFrontLeftLeg.position.set(-0.34, 0.94, 0.14);
  easelFrontLeftLeg.rotation.z = -0.11;
  easelFrontLeftLeg.rotation.x = -0.1;
  easelFrontLeftLeg.castShadow = true;
  cinemaEaselGroup.add(easelFrontLeftLeg);

  const easelFrontRightLeg = new THREE.Mesh(easelLegGeo, cinemaDarkWalnutMat);
  easelFrontRightLeg.position.set(0.34, 0.94, 0.14);
  easelFrontRightLeg.rotation.z = 0.11;
  easelFrontRightLeg.rotation.x = -0.1;
  easelFrontRightLeg.castShadow = true;
  cinemaEaselGroup.add(easelFrontRightLeg);

  const easelRearLeg = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.032, 1.88, 12),
    cinemaDarkWalnutMat
  );
  easelRearLeg.position.set(0, 0.91, -0.34);
  easelRearLeg.rotation.x = 0.28;
  easelRearLeg.castShadow = true;
  cinemaEaselGroup.add(easelRearLeg);

  // Brass top hinge cap & horizontal easel ledge tray
  const easelTopCap = new THREE.Mesh(
    createRoundedSlabGeometry(0.28, 0.07, 0.14, 0.03, 0.01),
    cinemaBrushedGoldMat
  );
  easelTopCap.position.set(0, 1.86, -0.02);
  cinemaEaselGroup.add(easelTopCap);

  const easelLedge = new THREE.Mesh(
    createRoundedSlabGeometry(1.06, 0.055, 0.14, 0.03, 0.01),
    cinemaBrushedGoldMat
  );
  easelLedge.position.set(0, 0.68, 0.17);
  easelLedge.rotation.x = -0.1;
  easelLedge.castShadow = true;
  cinemaEaselGroup.add(easelLedge);

  // Vertical 2:3 Gold-Framed Easel Poster Board (0.94m x 1.32m)
  const easelBoardBack = new THREE.Mesh(
    createRoundedPanelGeometry(0.98, 1.36, 0.055, 0.06, 0.015),
    cinemaBrushedGoldMat
  );
  easelBoardBack.position.set(0, 1.36, 0.09);
  easelBoardBack.rotation.x = -0.1;
  easelBoardBack.castShadow = true;
  cinemaEaselGroup.add(easelBoardBack);

  const easelCanvas = document.createElement('canvas');
  easelCanvas.width = 480;
  easelCanvas.height = 680;
  const easelTex = new THREE.CanvasTexture(easelCanvas);
  easelTex.colorSpace = THREE.SRGBColorSpace;

  const easelBoardFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 1.28),
    new THREE.MeshBasicMaterial({ map: easelTex })
  );
  easelBoardFace.position.set(0, 1.36, 0.122);
  easelBoardFace.rotation.x = -0.1;
  cinemaEaselGroup.add(easelBoardFace);

  let cinemaGallerySeq = 0;
  paintCinemaWallAndEaselPosters = (pollTitle: string, candidates: Candidate[]) => {
    const gSeq = ++cinemaGallerySeq;

    const run = async () => {
      // A. Paint Left-Wall 2:3 LED Lightboxes & Dynamic 'NOW VOTING · 상영 후보작 N선' Marquee
      const visibleList = candidates.slice(0, MAX_LIGHTBOX_SLOTS);
      const count = visibleList.length;
      paintCinemaGalleryHeader(count || candidates.length || 4);
      galleryHeaderTex.needsUpdate = true;

      const spacing = count <= 3 ? 2.05 : count === 4 ? 1.78 : 1.56;
      const centerZ = 2.15;
      const startZ = centerZ - ((Math.max(1, count) - 1) * spacing) / 2;

      for (let i = 0; i < MAX_LIGHTBOX_SLOTS; i++) {
        const slot = cinemaLightboxSlots[i];
        if (i >= count) {
          slot.group.visible = false;
          continue;
        }
        slot.group.visible = true;
        slot.group.position.z = startZ + i * spacing;

        const cand = visibleList[i];
        const pCtx = slot.posterCanvas.getContext('2d')!;
        pCtx.fillStyle = '#141722';
        pCtx.fillRect(0, 0, 360, 540);
        await drawCandidateVisualOnCanvas(pCtx, cand, 0, 0, 360, 540, {
          radius: 0,
          isCinema: true,
        });
        if (gSeq !== cinemaGallerySeq) return;
        slot.posterTex.needsUpdate = true;

        const nCtx = slot.plateCanvas.getContext('2d')!;
        nCtx.fillStyle = '#181423';
        nCtx.fillRect(0, 0, 384, 96);
        nCtx.strokeStyle = '#D4AF37';
        nCtx.lineWidth = 4;
        nCtx.strokeRect(4, 4, 376, 88);

        nCtx.textAlign = 'center';
        nCtx.textBaseline = 'middle';
        nCtx.fillStyle = '#FFF7D6';
        nCtx.font = '900 23px "Pretendard", "Noto Sans KR", sans-serif';
        const rawTitle = (cand.title || `후보작 ${cand.symbolNumber}`).trim();
        const titleShort = rawTitle.length > 11 ? `${rawTitle.slice(0, 11)}…` : rawTitle;
        nCtx.fillText(`기호 ${cand.symbolNumber} · ${titleShort}`, 192, 33);

        nCtx.fillStyle = '#D4AF37';
        nCtx.font = '700 18px "Pretendard", "Noto Sans KR", sans-serif';
        const partyLine = cand.party
          ? cand.party.length > 16
            ? `${cand.party.slice(0, 15)}…`
            : cand.party
          : '시네마 특별 상영 후보작';
        nCtx.fillText(partyLine, 192, 68);
        slot.plateTex.needsUpdate = true;
      }

      // B. Paint Zone 1 '오늘의 상영 후보 안내' Easel Board (480 x 680)
      const eCtx = easelCanvas.getContext('2d')!;
      eCtx.fillStyle = '#161321';
      eCtx.fillRect(0, 0, 480, 680);

      eCtx.strokeStyle = '#D4AF37';
      eCtx.lineWidth = 6;
      eCtx.strokeRect(12, 12, 456, 656);

      eCtx.fillStyle = '#8B1E2F';
      eCtx.beginPath();
      eCtx.roundRect(26, 26, 428, 62, 12);
      eCtx.fill();

      eCtx.fillStyle = '#FFF3C4';
      eCtx.font = '900 24px "Pretendard", "Noto Sans KR", sans-serif';
      eCtx.textAlign = 'center';
      eCtx.textBaseline = 'middle';
      eCtx.fillText('🎬 오늘의 상영 후보 안내', 240, 57);

      eCtx.fillStyle = '#FFFFFF';
      eCtx.font = 'bold 22px "Pretendard", "Noto Sans KR", sans-serif';
      const easelPollT = pollTitle.length > 19 ? `${pollTitle.slice(0, 19)}…` : pollTitle;
      eCtx.fillText(easelPollT, 240, 116);

      eCtx.strokeStyle = 'rgba(212, 175, 55, 0.35)';
      eCtx.lineWidth = 2;
      eCtx.beginPath();
      eCtx.moveTo(32, 142);
      eCtx.lineTo(448, 142);
      eCtx.stroke();

      const easelList = candidates.slice(0, 4);
      const rowH = 118;
      for (let idx = 0; idx < easelList.length; idx++) {
        const c = easelList[idx];
        const ry = 158 + idx * rowH;

        eCtx.fillStyle = 'rgba(255, 255, 255, 0.05)';
        eCtx.beginPath();
        eCtx.roundRect(28, ry, 424, 104, 12);
        eCtx.fill();

        await drawCandidateVisualOnCanvas(eCtx, c, 40, ry + 8, 58, 88, {
          radius: 6,
          isCinema: true,
        });
        if (gSeq !== cinemaGallerySeq) return;

        eCtx.strokeStyle = '#D4AF37';
        eCtx.lineWidth = 1.6;
        eCtx.strokeRect(40, ry + 8, 58, 88);

        eCtx.textAlign = 'left';
        eCtx.fillStyle = '#F3D27A';
        eCtx.font = '800 17px "Pretendard", "Noto Sans KR", sans-serif';
        const subMeta = c.party ? `기호 ${c.symbolNumber} · ${c.party.slice(0, 13)}` : `기호 ${c.symbolNumber}`;
        eCtx.fillText(subMeta, 114, ry + 34);

        eCtx.fillStyle = '#FFFFFF';
        eCtx.font = '900 22px "Pretendard", "Noto Sans KR", sans-serif';
        const cTitle = c.title.length > 14 ? `${c.title.slice(0, 14)}…` : c.title;
        eCtx.fillText(cTitle, 114, ry + 70);
      }

      if (candidates.length > 4) {
        eCtx.textAlign = 'center';
        eCtx.fillStyle = '#D4AF37';
        eCtx.font = '700 17px "Pretendard", "Noto Sans KR", sans-serif';
        eCtx.fillText(`외 ${candidates.length - 4}편 후보작 상영 투표 진행 중`, 240, 642);
      } else {
        eCtx.textAlign = 'center';
        eCtx.fillStyle = '#C8B9A6';
        eCtx.font = '600 16px "Pretendard", "Noto Sans KR", sans-serif';
        eCtx.fillText('1번 교부대에서 본인 확인 후 투표권을 수령하세요', 240, 642);
      }

      easelTex.needsUpdate = true;
    };

    void run();
  };

  const syncSeasonalAndThemeWindows = () => {
    winterThemeGroup.visible = winterEnabled && !cinemaEnabled;
    defaultPlantsGroup.visible = !winterEnabled;
    defaultWindowsGroup.visible = !winterEnabled && !cinemaEnabled;
    cinemaWindowsGroup.visible = cinemaEnabled;
  };

  const setWinterTheme = (enabled: boolean) => {
    winterEnabled = enabled;
    syncSeasonalAndThemeWindows();
  };

  const update = (dt: number) => {
    if (!winterThemeGroup.visible) return;
    const clampedDt = Math.min(Math.max(dt, 0.0001), 0.05);
    winterAnimTime += clampedDt;

    // Animate gently drifting falling snow outside both windows
    for (let f = 0; f < snowFields.length; f++) {
      const field = snowFields[f];
      const { positions, baseX, speeds, swayAmp, swayFreq, phases, minY, maxY, minX, maxX } = field;
      const count = speeds.length;
      for (let i = 0; i < count; i++) {
        let y = positions[i * 3 + 1] - speeds[i] * clampedDt;
        if (y < minY) {
          y = maxY;
        }
        const x = THREE.MathUtils.clamp(
          baseX[i] + Math.sin(winterAnimTime * swayFreq[i] + phases[i]) * swayAmp[i],
          minX,
          maxX
        );
        positions[i * 3] = x;
        positions[i * 3 + 1] = y;
      }
      field.attr.needsUpdate = true;
    }

    // Subtle warm fairy-light twinkle
    for (let b = 0; b < twinkleBulbMaterials.length; b++) {
      const item = twinkleBulbMaterials[b];
      item.mat.emissiveIntensity = 1.05 + 0.38 * Math.sin(winterAnimTime * 2.4 + item.phase);
    }
  };

  // ========================================================
  // 4. Floor Directional Guidance Strip (Warm Cream & Sage)
  // ========================================================
  const pathCanvas = document.createElement('canvas');
  pathCanvas.width = 1024;
  pathCanvas.height = 256;
  const pctx = pathCanvas.getContext('2d')!;
  pctx.clearRect(0, 0, 1024, 256);

  // Warm cream pill with soft sage border
  pctx.fillStyle = 'rgba(255, 250, 242, 0.94)';
  pctx.beginPath();
  pctx.roundRect(14, 26, 996, 204, 102);
  pctx.fill();

  pctx.strokeStyle = '#6DB884';
  pctx.lineWidth = 10;
  pctx.stroke();

  pctx.fillStyle = '#3E7A51';
  pctx.font = 'bold 38px "Pretendard", "Noto Sans KR", sans-serif';
  pctx.textAlign = 'center';
  pctx.textBaseline = 'middle';
  pctx.fillText('투표 진행 방향  ▶  본인확인  ▶  기표소  ▶  투표함  ▶  개표 전광판', 512, 128);

  const pathTexture = new THREE.CanvasTexture(pathCanvas);
  pathTexture.colorSpace = THREE.SRGBColorSpace;
  const pathMat = new THREE.MeshBasicMaterial({
    map: pathTexture,
    transparent: true,
    opacity: 0.92,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const pathMesh = new THREE.Mesh(new THREE.PlaneGeometry(11, 1.2), pathMat);
  pathMesh.rotation.x = -Math.PI / 2;
  pathMesh.position.set(0, 0.02, 3.8);
  sceneGroup.add(pathMesh);

  // ========================================================
  // ZONE 1: Verification Desk (신분확인·투표용지 교부대)
  // Located at X = -6.5, Z = -4.5 (Exact coordinates preserved)
  // ========================================================
  const deskZoneGroup = new THREE.Group();
  deskZoneGroup.position.set(-6.5, 0, -4.5);

  // Rounded Light-Oak Tabletop
  const tableTop = new THREE.Mesh(
    createRoundedSlabGeometry(4.24, 0.13, 1.44, 0.18, 0.03),
    lightOakMat
  );
  tableTop.position.set(0, 0.84, 0);
  tableTop.castShadow = true;
  tableTop.receiveShadow = true;
  deskZoneGroup.add(tableTop);

  // Warm Cream Modesty Panel + Pastel Mint Ribbon Accent
  const deskPanel = new THREE.Mesh(
    createRoundedPanelGeometry(3.86, 0.72, 0.09, 0.08, 0.02),
    warmCreamMat
  );
  deskPanel.position.set(0, 0.42, 0.54);
  deskPanel.castShadow = true;
  deskPanel.receiveShadow = true;
  deskZoneGroup.add(deskPanel);

  const deskAccentBand = new THREE.Mesh(
    createRoundedPanelGeometry(3.54, 0.18, 0.04, 0.06, 0.01),
    pastelMintMat
  );
  deskAccentBand.position.set(0, 0.54, 0.59);
  deskZoneGroup.add(deskAccentBand);

  // 4 Tapered Round Wooden Legs
  const deskLegGeo = new THREE.CylinderGeometry(0.055, 0.04, 0.8, 14);
  const legPositions = [
    [-1.88, 0.4, -0.52],
    [1.88, 0.4, -0.52],
    [-1.88, 0.4, 0.52],
    [1.88, 0.4, 0.52],
  ];
  legPositions.forEach(([x, y, z]) => {
    const leg = new THREE.Mesh(deskLegGeo, mediumOakMat);
    leg.position.set(x, y, z);
    leg.castShadow = true;
    deskZoneGroup.add(leg);
  });

  // Low Clear Rounded Acrylic Guard (keeps clay NPC face at y~1.29 unobstructed!)
  const partitionMat = new THREE.MeshStandardMaterial({
    color: 0xdff2fa,
    transparent: true,
    opacity: 0.28,
    roughness: 0.15,
    metalness: 0.05,
  });
  const partition = new THREE.Mesh(
    createRoundedPanelGeometry(3.3, 0.34, 0.025, 0.08, 0.008),
    partitionMat
  );
  partition.position.set(0, 1.08, 0.22);
  deskZoneGroup.add(partition);

  // Cute wooden acrylic stand feet
  [-1.3, 1.3].forEach((px) => {
    const standFoot = new THREE.Mesh(
      createRoundedSlabGeometry(0.14, 0.05, 0.16, 0.03, 0.01),
      mediumOakMat
    );
    standFoot.position.set(px, 0.92, 0.22);
    deskZoneGroup.add(standFoot);
  });

  // Desk Signage Board (Offset slightly to the right so it never hides NPC's cute face)
  const deskSignTex = createSignTexture('1. 본인 확인 · 투표용지 교부', '신분증 확인 및 서명', '#6EAEE8');
  const deskSignBack = new THREE.Mesh(
    createRoundedPanelGeometry(1.38, 0.44, 0.06, 0.07, 0.015),
    lightOakMat
  );
  deskSignBack.position.set(1.22, 1.12, 0.54);
  deskSignBack.rotation.x = -0.14;
  deskSignBack.castShadow = true;
  deskZoneGroup.add(deskSignBack);

  const deskSignFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.28, 0.36),
    new THREE.MeshStandardMaterial({ map: deskSignTex, roughness: 0.65 })
  );
  deskSignFace.position.set(1.22, 1.12, 0.576);
  deskSignFace.rotation.x = -0.14;
  deskZoneGroup.add(deskSignFace);

  // Rounded Clay Miniature Laptop on Desk
  const laptopBase = new THREE.Mesh(
    createRoundedSlabGeometry(0.42, 0.03, 0.28, 0.04, 0.008),
    softSandFrameMat
  );
  laptopBase.position.set(-0.78, 0.92, -0.05);
  laptopBase.castShadow = true;
  deskZoneGroup.add(laptopBase);

  const laptopScreenBack = new THREE.Mesh(
    createRoundedPanelGeometry(0.42, 0.27, 0.03, 0.04, 0.008),
    softSandFrameMat
  );
  laptopScreenBack.position.set(-0.78, 1.05, -0.18);
  laptopScreenBack.rotation.x = 0.2;
  laptopScreenBack.castShadow = true;
  deskZoneGroup.add(laptopScreenBack);

  const laptopScreenFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.35, 0.21),
    new THREE.MeshStandardMaterial({ color: 0x86c5f4, roughness: 0.35 })
  );
  laptopScreenFace.position.set(-0.78, 1.05, -0.16);
  laptopScreenFace.rotation.x = 0.2;
  deskZoneGroup.add(laptopScreenFace);

  // Ballot Paper Stack Tray (Warm peach tray + crisp paper stack)
  const paperTray = new THREE.Mesh(
    createRoundedSlabGeometry(0.36, 0.04, 0.46, 0.05, 0.01),
    new THREE.MeshStandardMaterial({ color: 0xf4c4ae, roughness: 0.8 })
  );
  paperTray.position.set(0.55, 0.92, -0.05);
  deskZoneGroup.add(paperTray);

  const paperStack = new THREE.Mesh(
    createRoundedSlabGeometry(0.28, 0.07, 0.38, 0.03, 0.008),
    new THREE.MeshStandardMaterial({ color: 0xfffdf9, roughness: 0.78 })
  );
  paperStack.position.set(0.55, 0.97, -0.05);
  paperStack.castShadow = true;
  deskZoneGroup.add(paperStack);

  // Cute Rounded Coral Stamp Pad
  const stampPad = new THREE.Mesh(
    createRoundedSlabGeometry(0.18, 0.04, 0.14, 0.04, 0.01),
    coralAccentMat
  );
  stampPad.position.set(0.1, 0.92, 0.08);
  deskZoneGroup.add(stampPad);

  // Cinema Box-Office Desk Props (Miniature 3D Movie Clapperboard & Striped Popcorn Bucket)
  const cinemaDeskPropsGroup = new THREE.Group();
  cinemaDeskPropsGroup.visible = false;
  cinemaDeskPropsGroup.position.set(-1.52, 0.905, 0.18);
  deskZoneGroup.add(cinemaDeskPropsGroup);

  // 3D Movie Clapperboard (슬레이트)
  const clapperGroup = new THREE.Group();
  clapperGroup.rotation.y = 0.28;
  clapperGroup.rotation.x = -0.22;
  clapperGroup.position.set(0, 0.08, 0.05);

  const slateCanvas = document.createElement('canvas');
  slateCanvas.width = 256;
  slateCanvas.height = 192;
  const slCtx = slateCanvas.getContext('2d')!;
  slCtx.fillStyle = '#14151A';
  slCtx.fillRect(0, 0, 256, 192);
  slCtx.strokeStyle = '#F8FAFC';
  slCtx.lineWidth = 4;
  slCtx.strokeRect(10, 10, 236, 172);
  slCtx.beginPath();
  slCtx.moveTo(10, 68);
  slCtx.lineTo(246, 68);
  slCtx.moveTo(10, 128);
  slCtx.lineTo(246, 128);
  slCtx.moveTo(128, 68);
  slCtx.lineTo(128, 128);
  slCtx.stroke();
  slCtx.fillStyle = '#F3D27A';
  slCtx.font = '900 24px "Pretendard", sans-serif';
  slCtx.textAlign = 'center';
  slCtx.fillText('VOTEVERSE', 128, 46);
  slCtx.fillStyle = '#FFFFFF';
  slCtx.font = 'bold 20px "Pretendard", sans-serif';
  slCtx.fillText('SCENE 1', 68, 104);
  slCtx.fillText('TAKE 1', 188, 104);
  slCtx.fillText('CINEMA POLL', 128, 162);
  const slateTex = new THREE.CanvasTexture(slateCanvas);
  slateTex.colorSpace = THREE.SRGBColorSpace;

  const slateBody = new THREE.Mesh(
    createRoundedPanelGeometry(0.3, 0.21, 0.024, 0.02, 0.004),
    new THREE.MeshStandardMaterial({ color: 0x16181f, roughness: 0.48 })
  );
  slateBody.castShadow = true;
  clapperGroup.add(slateBody);

  const slateFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.28, 0.19),
    new THREE.MeshBasicMaterial({ map: slateTex })
  );
  slateFace.position.z = 0.014;
  clapperGroup.add(slateFace);

  // Diagonal chevron clapper sticks (lower + angled upper hinged stick)
  const clapStickCanvas = document.createElement('canvas');
  clapStickCanvas.width = 256;
  clapStickCanvas.height = 48;
  const csCtx = clapStickCanvas.getContext('2d')!;
  csCtx.fillStyle = '#111318';
  csCtx.fillRect(0, 0, 256, 48);
  csCtx.fillStyle = '#F8FAFC';
  for (let s = -1; s < 7; s++) {
    csCtx.beginPath();
    csCtx.moveTo(s * 44, 48);
    csCtx.lineTo(s * 44 + 22, 48);
    csCtx.lineTo(s * 44 + 40, 0);
    csCtx.lineTo(s * 44 + 18, 0);
    csCtx.closePath();
    csCtx.fill();
  }
  const clapStickTex = new THREE.CanvasTexture(clapStickCanvas);
  clapStickTex.colorSpace = THREE.SRGBColorSpace;
  const clapStickMat = new THREE.MeshStandardMaterial({ map: clapStickTex, roughness: 0.45 });

  const lowerStick = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.036, 0.026), clapStickMat);
  lowerStick.position.set(0, 0.123, 0);
  clapperGroup.add(lowerStick);

  const upperStickPivot = new THREE.Group();
  upperStickPivot.position.set(-0.145, 0.142, 0);
  upperStickPivot.rotation.z = 0.26;
  const upperStick = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.036, 0.026), clapStickMat);
  upperStick.position.set(0.145, 0.018, 0);
  upperStickPivot.add(upperStick);
  clapperGroup.add(upperStickPivot);

  const hingePin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.034, 10),
    cinemaBrushedGoldMat
  );
  hingePin.rotation.x = Math.PI / 2;
  hingePin.position.set(-0.135, 0.138, 0);
  clapperGroup.add(hingePin);
  cinemaDeskPropsGroup.add(clapperGroup);

  // 3D Red-White Striped Popcorn Bucket filled with Golden Popcorn
  const popcornGroup = new THREE.Group();
  popcornGroup.position.set(0.32, 0, -0.08);

  const bucketCanvas = document.createElement('canvas');
  bucketCanvas.width = 256;
  bucketCanvas.height = 128;
  const bkCtx = bucketCanvas.getContext('2d')!;
  for (let i = 0; i < 12; i++) {
    bkCtx.fillStyle = i % 2 === 0 ? '#C81E32' : '#FFFDF7';
    bkCtx.fillRect(i * (256 / 12), 0, 256 / 12 + 1, 128);
  }
  bkCtx.fillStyle = '#181422';
  bkCtx.beginPath();
  bkCtx.roundRect(62, 34, 132, 58, 12);
  bkCtx.fill();
  bkCtx.strokeStyle = '#D4AF37';
  bkCtx.lineWidth = 4;
  bkCtx.stroke();
  bkCtx.fillStyle = '#F5D77F';
  bkCtx.font = '900 22px "Pretendard", sans-serif';
  bkCtx.textAlign = 'center';
  bkCtx.textBaseline = 'middle';
  bkCtx.fillText('POPCORN', 128, 64);
  const bucketTex = new THREE.CanvasTexture(bucketCanvas);
  bucketTex.colorSpace = THREE.SRGBColorSpace;

  const bucketBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.112, 0.082, 0.23, 18),
    new THREE.MeshStandardMaterial({ map: bucketTex, roughness: 0.58 })
  );
  bucketBody.position.y = 0.115;
  bucketBody.castShadow = true;
  popcornGroup.add(bucketBody);

  const bucketRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.112, 0.012, 8, 18),
    cinemaBrushedGoldMat
  );
  bucketRim.rotation.x = Math.PI / 2;
  bucketRim.position.y = 0.23;
  popcornGroup.add(bucketRim);

  const kernelMatA = new THREE.MeshStandardMaterial({ color: 0xffe082, roughness: 0.78 });
  const kernelMatB = new THREE.MeshStandardMaterial({ color: 0xfff3c4, roughness: 0.82 });
  const kernelCoords: [number, number, number, number][] = [
    [0, 0.255, 0, 0.048],
    [-0.052, 0.24, 0.036, 0.04],
    [0.055, 0.242, 0.032, 0.042],
    [-0.046, 0.244, -0.044, 0.04],
    [0.048, 0.238, -0.042, 0.038],
    [0.005, 0.246, 0.062, 0.038],
    [-0.066, 0.232, -0.005, 0.036],
    [0.068, 0.235, -0.004, 0.037],
    [0.015, 0.278, -0.012, 0.038],
  ];
  kernelCoords.forEach(([kx, ky, kz, kr], idx) => {
    const kMesh = new THREE.Mesh(
      new THREE.SphereGeometry(kr, 10, 8),
      idx % 2 === 0 ? kernelMatA : kernelMatB
    );
    kMesh.position.set(kx, ky, kz);
    popcornGroup.add(kMesh);
  });
  cinemaDeskPropsGroup.add(popcornGroup);

  const cinemaDeskSignTex = createCinemaSignTexture(
    '1. TICKET & BALLOT',
    '본인 확인 · 상영작 투표권 교부',
    '#8B1E2F'
  );

  sceneGroup.add(deskZoneGroup);

  // ========================================================
  // ZONE 2: Voting Booths (기표소 x 2)
  // Located at X = 0, Z = -5.0 (Exact coordinates preserved)
  // Warm cream frame + pleated beige vertical-cylinder curtains
  // ========================================================
  const boothZoneGroup = new THREE.Group();
  boothZoneGroup.position.set(0, 0, -5.0);

  const curtainMatA = new THREE.MeshStandardMaterial({
    color: 0xe7d7c2, // Warm oatmeal beige
    roughness: 0.94,
    metalness: 0.0,
  });
  const curtainMatB = new THREE.MeshStandardMaterial({
    color: 0xddcab2, // Slightly deeper warm beige fold
    roughness: 0.95,
    metalness: 0.0,
  });

  const createSingleBooth = (offsetX: number) => {
    const singleBooth = new THREE.Group();
    singleBooth.position.x = offsetX;

    // 4 Rounded Warm Cream Frame Posts + Wooden Feet + Rounded Corner Joint Balls
    const poleGeo = new THREE.CylinderGeometry(0.038, 0.038, 2.2, 14);
    const jointGeo = new THREE.SphereGeometry(0.048, 12, 10);
    const footGeo = new THREE.CylinderGeometry(0.055, 0.06, 0.06, 12);

    const corners = [
      [-0.7, 1.1, -0.5],
      [0.7, 1.1, -0.5],
      [-0.7, 1.1, 0.5],
      [0.7, 1.1, 0.5],
    ];
    corners.forEach(([x, y, z]) => {
      const pole = new THREE.Mesh(poleGeo, softSandFrameMat);
      pole.position.set(x, y, z);
      pole.castShadow = true;
      singleBooth.add(pole);

      const topJoint = new THREE.Mesh(jointGeo, lightOakMat);
      topJoint.position.set(x, 2.2, z);
      singleBooth.add(topJoint);

      const foot = new THREE.Mesh(footGeo, mediumOakMat);
      foot.position.set(x, 0.03, z);
      singleBooth.add(foot);
    });

    // Rounded Top Crossbars (Cylindrical tubes for clay softness)
    const backBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 1.4, 12),
      softSandFrameMat
    );
    backBar.rotation.z = Math.PI / 2;
    backBar.position.set(0, 2.2, -0.5);
    singleBooth.add(backBar);

    const frontRod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.026, 1.4, 12),
      mediumOakMat
    );
    frontRod.rotation.z = Math.PI / 2;
    frontRod.position.set(0, 2.13, 0.48);
    singleBooth.add(frontRod);

    [-0.7, 0.7].forEach((sx) => {
      const sideBar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, 1.0, 12),
        softSandFrameMat
      );
      sideBar.rotation.x = Math.PI / 2;
      sideBar.position.set(sx, 2.2, 0);
      singleBooth.add(sideBar);
    });

    // Matte Warm Cream Privacy Side & Back Panels
    const sideWallGeo = createRoundedPanelGeometry(0.94, 1.56, 0.045, 0.07, 0.012);
    const leftWallMesh = new THREE.Mesh(sideWallGeo, warmCreamMat);
    leftWallMesh.rotation.y = Math.PI / 2;
    leftWallMesh.position.set(-0.7, 1.24, 0);
    leftWallMesh.castShadow = true;
    leftWallMesh.receiveShadow = true;
    singleBooth.add(leftWallMesh);

    const rightWallMesh = new THREE.Mesh(sideWallGeo, warmCreamMat);
    rightWallMesh.rotation.y = Math.PI / 2;
    rightWallMesh.position.set(0.7, 1.24, 0);
    rightWallMesh.castShadow = true;
    rightWallMesh.receiveShadow = true;
    singleBooth.add(rightWallMesh);

    const backWallMesh = new THREE.Mesh(
      createRoundedPanelGeometry(1.36, 1.56, 0.045, 0.07, 0.012),
      warmCreamMat
    );
    backWallMesh.position.set(0, 1.24, -0.5);
    backWallMesh.castShadow = true;
    backWallMesh.receiveShadow = true;
    singleBooth.add(backWallMesh);

    // Inner Light-Oak Writing Shelf
    const shelf = new THREE.Mesh(
      createRoundedSlabGeometry(1.34, 0.06, 0.46, 0.07, 0.015),
      lightOakMat
    );
    shelf.position.set(0, 0.94, -0.22);
    shelf.castShadow = true;
    shelf.receiveShadow = true;
    singleBooth.add(shelf);

    // Cute rounded coral stamp holder on shelf
    const stampHolder = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.052, 0.12, 14),
      coralAccentMat
    );
    stampHolder.position.set(0.4, 1.02, -0.2);
    singleBooth.add(stampHolder);

    // Warm Wooden-Framed Top Sign: "2. 기표소"
    const boothSignTex = createSignTexture('2. 기표소', '비밀투표 보장 (Secret Ballot)', '#5DAE74');
    const boothSignBack = new THREE.Mesh(
      createRoundedPanelGeometry(1.26, 0.39, 0.055, 0.07, 0.015),
      lightOakMat
    );
    boothSignBack.position.set(0, 2.38, 0.5);
    boothSignBack.castShadow = true;
    singleBooth.add(boothSignBack);

    const boothSignFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 0.32),
      new THREE.MeshStandardMaterial({ map: boothSignTex, roughness: 0.65 })
    );
    boothSignFace.position.set(0, 2.38, 0.532);
    singleBooth.add(boothSignFace);

    // Pleated Beige Fabric Curtain (Row of slender vertical cylinders for cozy miniature folds)
    const pleatCount = 11;
    const curtainSpan = 1.22;
    const pleatGeo = new THREE.CylinderGeometry(0.058, 0.064, 1.44, 12);
    const ringGeo = new THREE.TorusGeometry(0.036, 0.01, 8, 12);

    for (let i = 0; i < pleatCount; i++) {
      const t = i / (pleatCount - 1);
      const px = -curtainSpan / 2 + t * curtainSpan;
      // Gentle cloth ripple along Z
      const waveZ = Math.sin(i * 1.45) * 0.022;
      const pleat = new THREE.Mesh(pleatGeo, i % 2 === 0 ? curtainMatA : curtainMatB);
      pleat.position.set(px, 1.38, 0.48 + waveZ);
      pleat.scale.set(1.08, 1.0, 0.72);
      pleat.castShadow = true;
      pleat.receiveShadow = true;
      singleBooth.add(pleat);

      // Cute wooden curtain rings along the top rod
      if (i % 2 === 0) {
        const ring = new THREE.Mesh(ringGeo, lightOakMat);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(px, 2.13, 0.48);
        singleBooth.add(ring);
      }
    }

    // Cinema Exclusive 'ON AIR' Vintage Studio Lamp atop each booth
    const onAirGroup = new THREE.Group();
    onAirGroup.name = 'cinemaOnAirLamp';
    onAirGroup.visible = false;
    onAirGroup.position.set(0, 2.66, 0.5);

    const onAirBracket = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.06, 0.04),
      cinemaBrushedGoldMat
    );
    onAirBracket.position.set(0, -0.08, -0.01);
    onAirGroup.add(onAirBracket);

    const onAirHousing = new THREE.Mesh(
      createRoundedPanelGeometry(0.48, 0.17, 0.09, 0.035, 0.01),
      cinemaDarkWalnutMat
    );
    onAirHousing.castShadow = true;
    onAirGroup.add(onAirHousing);

    const oaCanvas = document.createElement('canvas');
    oaCanvas.width = 256;
    oaCanvas.height = 96;
    const oaCtx = oaCanvas.getContext('2d')!;
    oaCtx.fillStyle = '#991B27';
    oaCtx.fillRect(0, 0, 256, 96);
    oaCtx.strokeStyle = '#F5D77F';
    oaCtx.lineWidth = 6;
    oaCtx.strokeRect(5, 5, 246, 86);
    oaCtx.fillStyle = '#FFF5D6';
    oaCtx.font = '900 44px "Pretendard", sans-serif';
    oaCtx.textAlign = 'center';
    oaCtx.textBaseline = 'middle';
    oaCtx.fillText('ON AIR', 128, 50);
    const oaTex = new THREE.CanvasTexture(oaCanvas);
    oaTex.colorSpace = THREE.SRGBColorSpace;

    const onAirFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.13),
      new THREE.MeshStandardMaterial({
        map: oaTex,
        emissive: 0xff5a36,
        emissiveMap: oaTex,
        emissiveIntensity: 0.85,
        roughness: 0.25,
      })
    );
    onAirFace.position.z = 0.048;
    onAirGroup.add(onAirFace);
    singleBooth.add(onAirGroup);

    return singleBooth;
  };

  const classicBoothSignTex = createSignTexture(
    '2. 기표소',
    '비밀투표 보장 (Secret Ballot)',
    '#5DAE74'
  );
  const cinemaBoothSignTex = createCinemaSignTexture(
    '2. SCREENING BOOTH',
    '비밀 기표 부스 (Secret Ballot)',
    '#8B1E2F'
  );

  const booth1 = createSingleBooth(-1.0);
  const booth2 = createSingleBooth(1.0);
  boothZoneGroup.add(booth1);
  boothZoneGroup.add(booth2);

  sceneGroup.add(boothZoneGroup);

  // ========================================================
  // ZONE 3: Ballot Box (투표함)
  // Located at X = 5.5, Z = -4.5 (Exact coordinates preserved)
  // Friendly Soft Sage Green rounded body + Clean White top slot panel
  // ========================================================
  const boxZoneGroup = new THREE.Group();
  boxZoneGroup.position.set(5.5, 0, -4.5);

  // Rounded Light-Oak Stand Table
  const boxTableTop = new THREE.Mesh(
    createRoundedSlabGeometry(1.86, 0.11, 1.44, 0.16, 0.028),
    lightOakMat
  );
  boxTableTop.position.set(0, 0.72, 0);
  boxTableTop.castShadow = true;
  boxTableTop.receiveShadow = true;
  boxZoneGroup.add(boxTableTop);

  // Soft cream apron under stand table
  const boxTableApron = new THREE.Mesh(
    createRoundedSlabGeometry(1.56, 0.14, 1.14, 0.1, 0.015),
    warmCreamMat
  );
  boxTableApron.position.set(0, 0.61, 0);
  boxZoneGroup.add(boxTableApron);

  const boxLegGeo = new THREE.CylinderGeometry(0.052, 0.038, 0.7, 14);
  const boxTableLegs = [
    [-0.74, 0.35, -0.52],
    [0.74, 0.35, -0.52],
    [-0.74, 0.35, 0.52],
    [0.74, 0.35, 0.52],
  ];
  boxTableLegs.forEach(([x, y, z]) => {
    const leg = new THREE.Mesh(boxLegGeo, mediumOakMat);
    leg.position.set(x, y, z);
    leg.castShadow = true;
    boxZoneGroup.add(leg);
  });

  // Ballot Box Group (Positioned at y = 0.77 so top slot aligns with ballot drop endY = 1.50)
  const ballotBoxMesh = new THREE.Group();
  ballotBoxMesh.position.set(0, 0.77, 0);

  // Friendly Soft Sage Green Rounded Body
  const bodyMesh = new THREE.Mesh(
    createRoundedSlabGeometry(0.88, 0.68, 0.68, 0.1, 0.035),
    sageGreenMat
  );
  bodyMesh.position.y = 0.34;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  ballotBoxMesh.add(bodyMesh);

  // Subtle decorative cream base trim collar
  const baseCollar = new THREE.Mesh(
    createRoundedSlabGeometry(0.91, 0.07, 0.71, 0.1, 0.02),
    warmCreamMat
  );
  baseCollar.position.y = 0.035;
  ballotBoxMesh.add(baseCollar);

  // Clean White/Ivory Rounded Top Slot Panel
  const topPanelMat = new THREE.MeshStandardMaterial({
    color: 0xfbf8f3,
    roughness: 0.72,
    metalness: 0.0,
  });
  const lid = new THREE.Mesh(
    createRoundedSlabGeometry(0.92, 0.1, 0.72, 0.1, 0.028),
    topPanelMat
  );
  lid.position.y = 0.71;
  lid.castShadow = true;
  lid.receiveShadow = true;
  ballotBoxMesh.add(lid);

  // Recessed Slot Surround + Dark Slot Opening (Top surface at local y ≈ 0.76 -> world y ≈ 1.53)
  const slotBezel = new THREE.Mesh(
    createRoundedSlabGeometry(0.46, 0.024, 0.11, 0.035, 0.008),
    new THREE.MeshStandardMaterial({ color: 0xdfe9e1, roughness: 0.75 })
  );
  slotBezel.position.set(0, 0.76, 0);
  ballotBoxMesh.add(slotBezel);

  const slot = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.018, 0.042),
    new THREE.MeshBasicMaterial({ color: 0x1e3326 })
  );
  slot.position.set(0, 0.768, 0);
  ballotBoxMesh.add(slot);

  // Cute Rounded Coral-Red Security Seals ("특수 봉인 스티커")
  const sealGeo = createRoundedPanelGeometry(0.13, 0.09, 0.025, 0.025, 0.008);
  const sealLeft = new THREE.Mesh(sealGeo, coralAccentMat);
  sealLeft.position.set(-0.26, 0.67, 0.345);
  ballotBoxMesh.add(sealLeft);

  const sealRight = new THREE.Mesh(sealGeo, coralAccentMat);
  sealRight.position.set(0.26, 0.67, 0.345);
  ballotBoxMesh.add(sealRight);

  // Front Rounded Cream Nameplate ("투 표 함 / BALLOT BOX")
  const ballotCanvas = document.createElement('canvas');
  ballotCanvas.width = 512;
  ballotCanvas.height = 256;
  const bctx = ballotCanvas.getContext('2d')!;
  bctx.fillStyle = '#FFFDF9';
  bctx.beginPath();
  bctx.roundRect(8, 8, 496, 240, 32);
  bctx.fill();
  bctx.strokeStyle = '#9CD1AA';
  bctx.lineWidth = 10;
  bctx.stroke();

  bctx.fillStyle = '#3B7D50';
  bctx.font = 'bold 72px "Pretendard", "Noto Sans KR", sans-serif';
  bctx.textAlign = 'center';
  bctx.textBaseline = 'middle';
  bctx.fillText('투  표  함', 256, 102);

  bctx.fillStyle = '#7E6E62';
  bctx.font = '700 30px "Pretendard", sans-serif';
  bctx.fillText('BALLOT BOX', 256, 178);

  const ballotTex = new THREE.CanvasTexture(ballotCanvas);
  ballotTex.colorSpace = THREE.SRGBColorSpace;
  const ballotDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.58, 0.29),
    new THREE.MeshBasicMaterial({
      map: ballotTex,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  ballotDecal.position.set(0, 0.34, 0.344);
  ballotBoxMesh.add(ballotDecal);

  boxZoneGroup.add(ballotBoxMesh);

  // Warm Oak-Framed Top Sign for Ballot Box (Mounted cleanly above box)
  const boxSignTex = createSignTexture('3. 투표함', '접은 투표용지를 투입구에 넣어주세요', '#5DAE74');
  const boxSignBack = new THREE.Mesh(
    createRoundedPanelGeometry(1.46, 0.44, 0.06, 0.07, 0.015),
    lightOakMat
  );
  boxSignBack.position.set(0, 1.9, -0.32);
  boxSignBack.castShadow = true;
  boxZoneGroup.add(boxSignBack);

  const boxSignFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.38, 0.36),
    new THREE.MeshStandardMaterial({ map: boxSignTex, roughness: 0.65 })
  );
  boxSignFace.position.set(0, 1.9, -0.285);
  boxZoneGroup.add(boxSignFace);

  // Cinema Burgundy & Gold Ballot Box Decal Texture
  const cinemaBallotCanvas = document.createElement('canvas');
  cinemaBallotCanvas.width = 512;
  cinemaBallotCanvas.height = 256;
  const cbCtx = cinemaBallotCanvas.getContext('2d')!;
  cbCtx.fillStyle = '#171321';
  cbCtx.beginPath();
  cbCtx.roundRect(8, 8, 496, 240, 32);
  cbCtx.fill();
  cbCtx.strokeStyle = '#D4AF37';
  cbCtx.lineWidth = 10;
  cbCtx.stroke();
  cbCtx.fillStyle = '#F5D77F';
  cbCtx.font = 'bold 68px "Pretendard", "Noto Sans KR", sans-serif';
  cbCtx.textAlign = 'center';
  cbCtx.textBaseline = 'middle';
  cbCtx.fillText('투  표  함', 256, 100);
  cbCtx.fillStyle = '#E2E8F0';
  cbCtx.font = '700 26px "Pretendard", sans-serif';
  cbCtx.fillText('CINEMA BALLOT BOX', 256, 178);
  const cinemaBallotTex = new THREE.CanvasTexture(cinemaBallotCanvas);
  cinemaBallotTex.colorSpace = THREE.SRGBColorSpace;

  const cinemaBoxSignTex = createCinemaSignTexture(
    '3. BALLOT BOX',
    '상영작 투표용지를 투입구에 넣어주세요',
    '#8B1E2F'
  );

  // Slim wooden rear sign posts down to table
  [-0.5, 0.5].forEach((sx) => {
    const signPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 1.15, 10),
      mediumOakMat
    );
    signPost.position.set(sx, 1.28, -0.34);
    boxZoneGroup.add(signPost);
  });

  sceneGroup.add(boxZoneGroup);

  // ========================================================
  // ZONE 4: Results Billboard (개표 전광판) & Exit Door
  // Located at X = 7.0, Z = 1.5 (Exact coordinates & angle preserved)
  // Rounded Deep Navy frame + Vivid Pastel Bar Graphs
  // ========================================================
  const billboardGroup = new THREE.Group();
  billboardGroup.position.set(7.0, 0, 1.5);
  billboardGroup.rotation.y = -Math.PI / 4; // Angled toward center aisle

  // Warm Oak Support Pillars + Rounded Foot Caps
  const pillarGeo = new THREE.CylinderGeometry(0.065, 0.075, 3.2, 16);
  const footBaseGeo = new THREE.CylinderGeometry(0.16, 0.18, 0.1, 16);
  [-1.55, 1.55].forEach((px) => {
    const pillar = new THREE.Mesh(pillarGeo, mediumOakMat);
    pillar.position.set(px, 1.6, 0);
    pillar.castShadow = true;
    billboardGroup.add(pillar);

    const footBase = new THREE.Mesh(footBaseGeo, lightOakMat);
    footBase.position.set(px, 0.05, 0);
    footBase.castShadow = true;
    billboardGroup.add(footBase);
  });

  // Outer Warm Honey-Oak Backing Trim
  const billboardOakTrim = new THREE.Mesh(
    createRoundedPanelGeometry(3.8, 2.4, 0.16, 0.22, 0.035),
    lightOakMat
  );
  billboardOakTrim.position.set(0, 2.3, -0.04);
  billboardOakTrim.castShadow = true;
  billboardGroup.add(billboardOakTrim);

  // Rounded Deep Navy Display Casing
  const deepNavyFrameMat = new THREE.MeshStandardMaterial({
    color: 0x1f2a44, // Deep cozy navy
    roughness: 0.52,
    metalness: 0.08,
  });
  const frame = new THREE.Mesh(
    createRoundedPanelGeometry(3.66, 2.26, 0.2, 0.18, 0.04),
    deepNavyFrameMat
  );
  frame.position.set(0, 2.3, 0.01);
  frame.castShadow = true;
  billboardGroup.add(frame);

  // Screen Canvas (Dynamic CanvasTexture)
  const boardCanvas = document.createElement('canvas');
  boardCanvas.width = 1024;
  boardCanvas.height = 640;
  const bCtx = boardCanvas.getContext('2d')!;

  const boardTexture = new THREE.CanvasTexture(boardCanvas);
  boardTexture.colorSpace = THREE.SRGBColorSpace;
  const boardScreenMat = new THREE.MeshBasicMaterial({ map: boardTexture });
  const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.38, 1.98), boardScreenMat);
  screenMesh.position.set(0, 2.3, 0.116);
  billboardGroup.add(screenMesh);

  // Billboard Top Header (Warm Apricot/Amber Rounded Plaque)
  const bbHeaderTex = createSignTexture('4. 개표 현황판', '실시간 투표 결과 집계', '#E68A5C');
  const bbHeaderBack = new THREE.Mesh(
    createRoundedPanelGeometry(1.68, 0.4, 0.06, 0.07, 0.015),
    lightOakMat
  );
  bbHeaderBack.position.set(0, 3.64, 0);
  bbHeaderBack.castShadow = true;
  billboardGroup.add(bbHeaderBack);

  const bbHeaderFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.58, 0.33),
    new THREE.MeshStandardMaterial({ map: bbHeaderTex, roughness: 0.65 })
  );
  bbHeaderFace.position.set(0, 3.64, 0.036);
  billboardGroup.add(bbHeaderFace);

  const cinemaBbHeaderTex = createCinemaSignTexture(
    '4. BOX OFFICE 집계',
    '실시간 상영작 득표 현황',
    '#8B1E2F'
  );

  // Cinema Marquee Bulb Perimeter around Zone 4 Box Office Screen
  const cinemaBillboardMarqueeGroup = new THREE.Group();
  cinemaBillboardMarqueeGroup.visible = false;
  addMarqueeBulbsAroundRect(cinemaBillboardMarqueeGroup, 0, 2.3, 0.125, 1.77, 1.07, 13, 8);
  billboardGroup.add(cinemaBillboardMarqueeGroup);

  sceneGroup.add(billboardGroup);

  // ========================================================
  // Exit Doorway on Right Side (Exact coordinates preserved: 8.5, 0, 5.5)
  // Warm Oak Frame + Soft Frosted Glass + Friendly Sage Exit Sign
  // ========================================================
  const exitDoorGroup = new THREE.Group();
  exitDoorGroup.position.set(8.5, 0, 5.5);

  const exitFrame = new THREE.Mesh(
    createRoundedPanelGeometry(2.44, 3.2, 0.22, 0.12, 0.03),
    lightOakMat
  );
  exitFrame.position.set(0, 1.6, 0);
  exitFrame.castShadow = true;
  exitDoorGroup.add(exitFrame);

  // Soft Warm Frosted Glass Door
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xdff1e9,
    transparent: true,
    opacity: 0.48,
    roughness: 0.25,
    metalness: 0.05,
  });
  const glassDoor = new THREE.Mesh(new THREE.BoxGeometry(2.08, 2.86, 0.05), glassMat);
  glassDoor.position.set(0, 1.52, 0.02);
  exitDoorGroup.add(glassDoor);

  // Center wooden door mullion + cute rounded wooden handles
  const doorMullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.86, 0.09), mediumOakMat);
  doorMullion.position.set(0, 1.52, 0.02);
  exitDoorGroup.add(doorMullion);

  [-0.16, 0.16].forEach((hx) => {
    const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.24, 6, 10), mediumOakMat);
    handle.position.set(hx, 1.3, 0.09);
    exitDoorGroup.add(handle);
  });

  // Friendly Soft Sage Exit Sign
  const exitSignCanvas = document.createElement('canvas');
  exitSignCanvas.width = 512;
  exitSignCanvas.height = 160;
  const ectx = exitSignCanvas.getContext('2d')!;
  ectx.fillStyle = '#5DAE74';
  ectx.beginPath();
  ectx.roundRect(6, 6, 500, 148, 28);
  ectx.fill();
  ectx.strokeStyle = '#FFFBF4';
  ectx.lineWidth = 8;
  ectx.stroke();

  ectx.fillStyle = '#FFFFFF';
  ectx.font = 'bold 54px "Pretendard", sans-serif';
  ectx.textAlign = 'center';
  ectx.textBaseline = 'middle';
  ectx.fillText('출  구  EXIT  ▶', 256, 82);

  const exitSignTex = new THREE.CanvasTexture(exitSignCanvas);
  exitSignTex.colorSpace = THREE.SRGBColorSpace;

  const exitSignBack = new THREE.Mesh(
    createRoundedPanelGeometry(1.48, 0.46, 0.07, 0.08, 0.015),
    lightOakMat
  );
  exitSignBack.position.set(0, 3.44, 0.08);
  exitDoorGroup.add(exitSignBack);

  const exitSignMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 0.39),
    new THREE.MeshBasicMaterial({ map: exitSignTex, transparent: true })
  );
  exitSignMesh.position.set(0, 3.44, 0.12);
  exitDoorGroup.add(exitSignMesh);

  sceneGroup.add(exitDoorGroup);

  // ========================================================
  // Dynamic Billboard Canvas Painter (Deep Navy + Vivid Pastel Bars)
  // ========================================================
  const updateBillboardTexture = (
    results: { id: string; title: string; votes: number; percent: number }[],
    totalVotes: number,
    pollTitle?: string,
    isClosed = false,
    options?: { hideResults?: boolean; scheduledDeadlineText?: string }
  ) => {
    lastBillboardArgs = { results, totalVotes, pollTitle, isClosed, options };
    const isSealed = Boolean(options?.hideResults && !isClosed);

    // Deep warm navy display backdrop (or luxury theater ebony-crimson in cinema mode)
    bCtx.fillStyle = cinemaEnabled ? '#14111D' : '#1B253E';
    bCtx.fillRect(0, 0, 1024, 640);

    // Soft rounded inner frame glow
    bCtx.strokeStyle = cinemaEnabled
      ? 'rgba(212, 175, 55, 0.55)'
      : isSealed
      ? 'rgba(246, 198, 103, 0.34)'
      : 'rgba(182, 206, 240, 0.18)';
    bCtx.lineWidth = 4;
    bCtx.beginPath();
    bCtx.roundRect(18, 18, 988, 604, 24);
    bCtx.stroke();

    // Subtle soft dot-grid feel
    bCtx.strokeStyle = cinemaEnabled
      ? 'rgba(212, 175, 55, 0.07)'
      : 'rgba(165, 198, 245, 0.06)';
    bCtx.lineWidth = 1;
    for (let y = 96; y < 608; y += 44) {
      bCtx.beginPath();
      bCtx.moveTo(44, y);
      bCtx.lineTo(980, y);
      bCtx.stroke();
    }

    // Header Title (Warm cream + pastel amber live badge)
    bCtx.fillStyle = isClosed ? '#7AD3A4' : cinemaEnabled ? '#D4AF37' : '#F6C667';
    bCtx.beginPath();
    bCtx.arc(58, 56, 10, 0, Math.PI * 2);
    bCtx.fill();

    bCtx.fillStyle = cinemaEnabled ? '#FFF5D6' : '#FFF7EB';
    bCtx.font = 'bold 30px "Pretendard", "Noto Sans KR", sans-serif';
    bCtx.textAlign = 'left';
    bCtx.textBaseline = 'middle';
    const rawHeader = pollTitle
      ? cinemaEnabled
        ? `🎬 BOX OFFICE · ${pollTitle}`
        : pollTitle
      : cinemaEnabled
      ? '🎬 BOX OFFICE 실시간 집계'
      : '실시간 개표 현황 (LIVE TALLY)';
    bCtx.fillText(rawHeader.length > 25 ? rawHeader.slice(0, 25) + '...' : rawHeader, 80, 56);

    bCtx.fillStyle = isClosed
      ? '#7AD3A4'
      : isSealed
      ? '#F6C667'
      : cinemaEnabled
      ? '#F3D27A'
      : '#C7D6EE';
    bCtx.font = '600 22px "Pretendard", "Noto Sans KR", sans-serif';
    bCtx.textAlign = 'right';
    const statusLabel = isClosed
      ? cinemaEnabled
        ? '상영작 확정 (100%)'
        : '개표 완료 (100%)'
      : isSealed
      ? '🔒 비밀 개표 진행 중'
      : cinemaEnabled
      ? 'BOX OFFICE 실시간 집계'
      : '실시간 집계 중';
    bCtx.fillText(
      isSealed ? `총 참여: ${totalVotes}명  |  ${statusLabel}` : `총 투표: ${totalVotes}표  |  ${statusLabel}`,
      972,
      56
    );

    // Warm navy / gold divider
    bCtx.strokeStyle = cinemaEnabled
      ? 'rgba(212, 175, 55, 0.28)'
      : 'rgba(205, 222, 248, 0.18)';
    bCtx.lineWidth = 2;
    bCtx.beginPath();
    bCtx.moveTo(44, 88);
    bCtx.lineTo(980, 88);
    bCtx.stroke();

    // Sealed Mode (after_close before deadline): Never render candidate bars, counts, or percentages
    if (isSealed) {
      bCtx.fillStyle = 'rgba(34, 47, 79, 0.92)';
      bCtx.beginPath();
      bCtx.roundRect(72, 124, 880, 452, 26);
      bCtx.fill();

      bCtx.strokeStyle = 'rgba(246, 198, 103, 0.45)';
      bCtx.lineWidth = 3;
      bCtx.stroke();

      // Padlock badge circle
      bCtx.fillStyle = 'rgba(246, 198, 103, 0.16)';
      bCtx.beginPath();
      bCtx.arc(512, 206, 48, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.strokeStyle = '#F6C667';
      bCtx.lineWidth = 3;
      bCtx.stroke();

      // Padlock shackle & body
      bCtx.strokeStyle = '#F6C667';
      bCtx.lineWidth = 6;
      bCtx.beginPath();
      bCtx.arc(512, 196, 15, Math.PI, 0, false);
      bCtx.stroke();
      bCtx.fillStyle = '#F6C667';
      bCtx.beginPath();
      bCtx.roundRect(490, 198, 44, 34, 7);
      bCtx.fill();
      bCtx.fillStyle = '#1B253E';
      bCtx.beginPath();
      bCtx.arc(512, 214, 5, 0, Math.PI * 2);
      bCtx.fill();

      // Main sealed headline
      bCtx.textAlign = 'center';
      bCtx.textBaseline = 'middle';
      bCtx.fillStyle = '#FFF7EB';
      bCtx.font = 'bold 42px "Pretendard", "Noto Sans KR", sans-serif';
      bCtx.fillText('🔒 마감 후 개표 결과 공개', 512, 294);

      bCtx.fillStyle = '#C7D6EE';
      bCtx.font = '600 22px "Pretendard", "Noto Sans KR", sans-serif';
      bCtx.fillText('투표 마감 전까지 후보별 득표수와 순위는 비밀로 봉인됩니다', 512, 344);

      // Two clean info pills: Current total participants + Scheduled deadline
      bCtx.fillStyle = 'rgba(20, 30, 52, 0.92)';
      bCtx.beginPath();
      bCtx.roundRect(114, 392, 360, 114, 18);
      bCtx.fill();
      bCtx.strokeStyle = 'rgba(122, 211, 164, 0.35)';
      bCtx.lineWidth = 2;
      bCtx.stroke();

      bCtx.fillStyle = '#9FB3D4';
      bCtx.font = '600 19px "Pretendard", "Noto Sans KR", sans-serif';
      bCtx.fillText('현재 총 참여 인원', 294, 426);
      bCtx.fillStyle = '#7AD3A4';
      bCtx.font = 'bold 34px "Pretendard", "Noto Sans KR", sans-serif';
      bCtx.fillText(`${totalVotes}명 참여 중`, 294, 470);

      bCtx.fillStyle = 'rgba(20, 30, 52, 0.92)';
      bCtx.beginPath();
      bCtx.roundRect(510, 392, 400, 114, 18);
      bCtx.fill();
      bCtx.strokeStyle = 'rgba(246, 198, 103, 0.35)';
      bCtx.lineWidth = 2;
      bCtx.stroke();

      bCtx.fillStyle = '#9FB3D4';
      bCtx.font = '600 19px "Pretendard", "Noto Sans KR", sans-serif';
      bCtx.fillText('개표 공개 예정 시각', 710, 426);
      bCtx.fillStyle = '#F6C667';
      bCtx.font = 'bold 24px "Pretendard", "Noto Sans KR", sans-serif';
      const deadlineLabel = options?.scheduledDeadlineText || '방장 개표 확정 시 공개';
      bCtx.fillText(
        deadlineLabel.length > 22 ? deadlineLabel.slice(0, 22) + '...' : deadlineLabel,
        710,
        470
      );

      // Commission footer note
      bCtx.fillStyle = '#8FA6CC';
      bCtx.font = '600 18px "Pretendard", "Noto Sans KR", sans-serif';
      bCtx.fillText('보트버스 선거관리위원회 · 4번 전광판에서 방명록은 상시 이용 가능합니다', 512, 544);

      boardTexture.needsUpdate = true;
      return;
    }

    // Vivid Pastel Bar Graph Palette (or Gold/Crimson Box Office Palette in cinema mode)
    const pastelBars = cinemaEnabled
      ? ['#F5C451', '#E11D48', '#A78BFA', '#38BDF8', '#34D399']
      : ['#F48B94', '#7EB8F0', '#7AD3A4', '#F5CA73', '#BCA2F2'];
    const count = Math.max(1, results.length);
    const rowHeight = Math.min(130, 505 / count);

    results.forEach((item, idx) => {
      const topY = 104 + idx * rowHeight;
      const barY = topY + Math.min(40, rowHeight * 0.45);
      const barH = Math.max(20, Math.min(30, rowHeight * 0.34));
      const color = pastelBars[idx % pastelBars.length];

      // Rounded Pastel Candidate Number Badge
      bCtx.fillStyle = color;
      bCtx.beginPath();
      bCtx.arc(76, topY + 20, 21, 0, Math.PI * 2);
      bCtx.fill();

      bCtx.fillStyle = '#1B253E';
      bCtx.font = 'bold 22px "Pretendard", sans-serif';
      bCtx.textAlign = 'center';
      bCtx.textBaseline = 'middle';
      bCtx.fillText(`${idx + 1}`, 76, topY + 21);

      // Candidate Title
      bCtx.textAlign = 'left';
      bCtx.fillStyle = '#FFF9F0';
      bCtx.font = 'bold 26px "Pretendard", "Noto Sans KR", sans-serif';
      const displayTitle = item.title.length > 21 ? item.title.slice(0, 21) + '...' : item.title;
      bCtx.fillText(displayTitle, 114, topY + 21);

      // Percentage & votes
      bCtx.textAlign = 'right';
      bCtx.fillStyle = color;
      bCtx.font = 'bold 28px "Pretendard", monospace';
      bCtx.fillText(`${item.percent}%`, 844, topY + 21);

      bCtx.fillStyle = cinemaEnabled ? '#D6CBB8' : '#B8C7E0';
      bCtx.font = '600 20px "Pretendard", sans-serif';
      bCtx.fillText(`(${item.votes}표)`, 972, topY + 21);

      // Rounded Pill Bar Track
      bCtx.fillStyle = cinemaEnabled ? '#262033' : '#2A3859';
      bCtx.beginPath();
      bCtx.roundRect(114, barY, 858, barH, barH / 2);
      bCtx.fill();

      // Filled Vivid Pastel Pill Bar
      const fillW = Math.max(barH, (858 * item.percent) / 100);
      bCtx.fillStyle = color;
      bCtx.beginPath();
      bCtx.roundRect(114, barY, fillW, barH, barH / 2);
      bCtx.fill();

      // Subtle top gloss highlight on pastel bar
      bCtx.fillStyle = 'rgba(255, 255, 255, 0.24)';
      bCtx.beginPath();
      bCtx.roundRect(120, barY + 3, Math.max(8, fillW - 12), Math.max(4, barH * 0.28), 6);
      bCtx.fill();
    });

    boardTexture.needsUpdate = true;
  };

  // Initial billboard draw with placeholder
  updateBillboardTexture(
    [
      { id: 'c1', title: '따끈한 김치찌개 정식', votes: 12, percent: 43 },
      { id: 'c2', title: '바삭 수제 등심 돈가스', votes: 10, percent: 36 },
      { id: 'c3', title: '아보카도 연어 포케볼', votes: 6, percent: 21 },
    ],
    28,
    '제1회 오늘 점심 메뉴 모의투표'
  );

  // ========================================================
  // Animated Interactive Floor Beacons (Exact coordinates preserved)
  // ========================================================
  const beaconRings: { mesh: THREE.Mesh; step: number }[] = [];

  const createBeacon = (x: number, z: number, step: number) => {
    const ringGeo = new THREE.RingGeometry(0.8, 1.05, 36);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x6eaee8,
      transparent: true,
      opacity: 0.6,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.03, z);
    sceneGroup.add(ring);
    beaconRings.push({ mesh: ring, step });
  };

  createBeacon(-6.5, -3.2, 1); // Desk beacon
  createBeacon(0.0, -3.6, 2);  // Booth beacon
  createBeacon(5.5, -3.3, 3);  // Box beacon
  createBeacon(6.2, 1.8, 4);   // Billboard beacon

  // Dedicated soft sage floor interaction circle in front of '출구 EXIT ▶'
  const exitRingGeo = new THREE.RingGeometry(0.85, 1.12, 36);
  const exitRingMat = new THREE.MeshBasicMaterial({
    color: 0x5dae74,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const exitRing = new THREE.Mesh(exitRingGeo, exitRingMat);
  exitRing.rotation.x = -Math.PI / 2;
  exitRing.position.set(8.5, 0.032, 4.3);
  sceneGroup.add(exitRing);

  const exitDiscGeo = new THREE.CircleGeometry(0.85, 36);
  const exitDiscMat = new THREE.MeshBasicMaterial({
    color: 0x6dc485,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const exitDisc = new THREE.Mesh(exitDiscGeo, exitDiscMat);
  exitDisc.rotation.x = -Math.PI / 2;
  exitDisc.position.set(8.5, 0.03, 4.3);
  sceneGroup.add(exitDisc);

  const updateBeaconActive = (currentStep: number) => {
    beaconRings.forEach(({ mesh, step }) => {
      const mat = mesh.material as THREE.MeshBasicMaterial;
      if (step === currentStep) {
        mat.color.setHex(0xf2a93b); // Warm glowing honey amber
        mat.opacity = 0.85;
      } else if (step < currentStep) {
        mat.color.setHex(0x5dae74); // Completed soft sage green
        mat.opacity = 0.4;
      } else {
        mat.color.setHex(0xb8a898); // Pending warm taupe
        mat.opacity = 0.28;
      }
    });
  };

  // ========================================================
  // Smart Exterior Wall Cutaway Occlusion (Independent Cloned Materials)
  // Fades only the occluding boundary wall & its attached wall props to ~0.18
  // when the camera orbits behind that wall, keeping all interior furniture 100% crisp.
  // ========================================================
  interface CutawayMatEntry {
    mat: THREE.Material;
    baseOpacity: number;
    baseTransparent: boolean;
    baseDepthWrite: boolean;
  }

  interface CutawayWallAssembly {
    entries: CutawayMatEntry[];
    currentFactor: number;
    isCutawayActive: boolean;
  }

  // Track twinkle bulb replacements so winter fairy-light twinkle continues working on cloned materials
  const replaceTwinkleMatRef = (oldMat: THREE.Material, newMat: THREE.Material) => {
    for (let i = 0; i < twinkleBulbMaterials.length; i++) {
      if (twinkleBulbMaterials[i].mat === oldMat && newMat instanceof THREE.MeshStandardMaterial) {
        twinkleBulbMaterials[i].mat = newMat;
      }
    }
  };

  const buildCutawayAssembly = (roots: THREE.Object3D[]): CutawayWallAssembly => {
    const clonedMap = new Map<THREE.Material, THREE.Material>();
    const entries: CutawayMatEntry[] = [];

    const cloneForWall = (m: THREE.Material): THREE.Material => {
      const existing = clonedMap.get(m);
      if (existing) return existing;
      const cloned = m.clone();
      clonedMap.set(m, cloned);
      replaceTwinkleMatRef(m, cloned);
      entries.push({
        mat: cloned,
        baseOpacity: cloned.opacity,
        baseTransparent: cloned.transparent,
        baseDepthWrite: cloned.depthWrite,
      });
      return cloned;
    };

    roots.forEach((root) => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
          if (Array.isArray(obj.material)) {
            obj.material = obj.material.map((m) => cloneForWall(m));
          } else if (obj.material) {
            obj.material = cloneForWall(obj.material);
          }
        }
      });
    });

    return {
      entries,
      currentFactor: 1.0,
      isCutawayActive: false,
    };
  };

  const leftWallAssembly = buildCutawayAssembly([
    leftWall,
    leftWainscot,
    leftChairRail,
    bb2,
    peachPartition,
    butterPartition,
    leftDayWindowNorth,
    leftDayWindowSouth,
    leftWinterWindow,
    leftWindowGarland,
    leftWreath,
    cinemaWindowsGroup,
    cinemaPosterGalleryGroup,
  ]);

  const backWallAssembly = buildCutawayAssembly([
    backWall,
    backWainscot,
    backChairRail,
    bb1,
    mintPartition,
    lavenderPartition,
    bannerBackFrame,
    bannerMesh,
    flagBackFrame,
    flagMesh,
    backRightWinterWindow,
    bannerGarland,
    backWindowGarland,
    backWreath,
    cinemaBackWallGroup,
  ]);

  const rightCornerAssembly = buildCutawayAssembly([cornerMintPartition]);
  const exitDoorAssembly = buildCutawayAssembly([exitDoorGroup]);

  // Helper to update cloned or direct MeshStandardMaterial safely after buildCutawayAssembly
  const mutateStdMesh = (
    mesh: THREE.Mesh,
    opts: {
      colorHex?: number;
      roughness?: number;
      metalness?: number;
      map?: THREE.Texture | null;
    }
  ) => {
    const mat = mesh.material;
    if (mat instanceof THREE.MeshStandardMaterial) {
      if (opts.colorHex !== undefined) mat.color.setHex(opts.colorHex);
      if (opts.roughness !== undefined) mat.roughness = opts.roughness;
      if (opts.metalness !== undefined) mat.metalness = opts.metalness;
      if (opts.map !== undefined) {
        mat.map = opts.map;
        mat.needsUpdate = true;
      }
    }
  };

  const setCinemaTheme = (enabled: boolean) => {
    const changed = cinemaEnabled !== enabled;
    cinemaEnabled = enabled;

    // 1. Floor, Classic Mats & Burgundy Red Carpet
    floorMat.map = enabled ? cinemaFloorTexture : floorTexture;
    floorMat.roughness = enabled ? 0.62 : 0.72;
    floorMat.needsUpdate = true;

    matBorder.visible = !enabled;
    centralMatMesh.visible = !enabled;
    pathMesh.visible = !enabled;
    cinemaCarpetGroup.visible = enabled;

    // 2. Boundary Walls, Wainscoting, Brass Moldings & Curtains/Windows/Poster Gallery
    mutateStdMesh(backWall, {
      colorHex: enabled ? 0x1d2233 : 0xf4ece1,
      roughness: enabled ? 0.9 : 0.88,
    });
    mutateStdMesh(leftWall, {
      colorHex: enabled ? 0x1d2233 : 0xf4ece1,
      roughness: enabled ? 0.9 : 0.88,
    });
    mutateStdMesh(backWainscot, {
      map: enabled ? cinemaBackWainscotTex : classicBackWainscotTex,
      roughness: enabled ? 0.68 : 0.74,
    });
    mutateStdMesh(leftWainscot, {
      map: enabled ? cinemaLeftWainscotTex : classicLeftWainscotTex,
      roughness: enabled ? 0.68 : 0.74,
    });

    const moldingOpts = enabled
      ? { colorHex: 0xc9a24b, roughness: 0.36, metalness: 0.58 }
      : { colorHex: 0xcba175, roughness: 0.72, metalness: 0.0 };
    mutateStdMesh(backChairRail, moldingOpts);
    mutateStdMesh(leftChairRail, moldingOpts);
    mutateStdMesh(bb1, moldingOpts);
    mutateStdMesh(bb2, moldingOpts);
    mutateStdMesh(flagBackFrame, moldingOpts);
    mutateStdMesh(
      bannerBackFrame,
      enabled
        ? { colorHex: 0xc9a24b, roughness: 0.35, metalness: 0.6 }
        : { colorHex: 0xdfbc92, roughness: 0.68, metalness: 0.0 }
    );

    // Hide pastel room partitions in cinema mode so velvet curtains & LED poster lightboxes shine cleanly
    mintPartition.visible = !enabled;
    lavenderPartition.visible = !enabled;
    peachPartition.visible = !enabled;
    butterPartition.visible = !enabled;
    cornerMintPartition.visible = !enabled;

    cinemaBackWallGroup.visible = enabled;
    cinemaPosterGalleryGroup.visible = enabled;
    cinemaEaselGroup.visible = enabled;
    syncSeasonalAndThemeWindows();

    // Central Floor Poster Frame finish
    mutateStdMesh(
      floorPosterOuterFrame,
      enabled
        ? { colorHex: 0xd4af37, roughness: 0.38, metalness: 0.58 }
        : { colorHex: 0xd9b68c, roughness: 0.78, metalness: 0.0 }
    );
    mutateStdMesh(
      floorPosterInnerFrame,
      enabled
        ? { colorHex: 0x1b1726, roughness: 0.85, metalness: 0.0 }
        : { colorHex: 0xfffbf3, roughness: 0.85, metalness: 0.0 }
    );

    // 3. Shared Furniture Materials & 4-Stage Cinema Details
    lightOakMat.color.setHex(enabled ? 0x2e2431 : 0xdfbc92);
    lightOakMat.roughness = enabled ? 0.54 : 0.68;
    mediumOakMat.color.setHex(enabled ? 0xc9a24b : 0xcba175);
    mediumOakMat.roughness = enabled ? 0.38 : 0.72;
    mediumOakMat.metalness = enabled ? 0.52 : 0.0;

    warmCreamMat.color.setHex(enabled ? 0x1c1a27 : 0xfaf4eb);
    softSandFrameMat.color.setHex(enabled ? 0x352a38 : 0xefe3d2);
    pastelMintMat.color.setHex(enabled ? 0xd4af37 : 0xb6dec6);
    pastelMintMat.metalness = enabled ? 0.58 : 0.0;
    pastelMintMat.roughness = enabled ? 0.36 : 0.84;

    // Zone 1 Desk Sign & Cinema Props (Clapperboard + Popcorn)
    cinemaDeskPropsGroup.visible = enabled;
    mutateStdMesh(deskSignFace, { map: enabled ? cinemaDeskSignTex : deskSignTex });

    // Zone 2 Booth Burgundy Velvet Curtains, Sign & 'ON AIR' Mood Lamps
    curtainMatA.color.setHex(enabled ? 0x8b1e2f : 0xe7d7c2);
    curtainMatB.color.setHex(enabled ? 0x691321 : 0xddcab2);
    [booth1, booth2].forEach((bGroup) => {
      bGroup.traverse((child) => {
        if (child.name === 'cinemaOnAirLamp') {
          child.visible = enabled;
        }
        if (
          child instanceof THREE.Mesh &&
          child.material instanceof THREE.MeshStandardMaterial &&
          (child.material.map === classicBoothSignTex ||
            child.material.map === cinemaBoothSignTex ||
            (child.geometry instanceof THREE.PlaneGeometry &&
              Math.abs(child.position.y - 2.38) < 0.02))
        ) {
          child.material.map = enabled ? cinemaBoothSignTex : classicBoothSignTex;
          child.material.needsUpdate = true;
        }
      });
    });

    // Zone 3 Ballot Box Burgundy & Brushed Gold Styling
    sageGreenMat.color.setHex(enabled ? 0x8b1e2f : 0x5dae74);
    sageGreenMat.roughness = enabled ? 0.58 : 0.76;
    topPanelMat.color.setHex(enabled ? 0xd4af37 : 0xfbf8f3);
    topPanelMat.metalness = enabled ? 0.55 : 0.0;
    topPanelMat.roughness = enabled ? 0.34 : 0.72;
    if (ballotDecal.material instanceof THREE.MeshBasicMaterial) {
      ballotDecal.material.map = enabled ? cinemaBallotTex : ballotTex;
      ballotDecal.material.needsUpdate = true;
    }
    mutateStdMesh(boxSignFace, { map: enabled ? cinemaBoxSignTex : boxSignTex });

    // Zone 4 Box Office Billboard Marquee Bulbs & Header Plaque
    deepNavyFrameMat.color.setHex(enabled ? 0x16131f : 0x1f2a44);
    cinemaBillboardMarqueeGroup.visible = enabled;
    mutateStdMesh(bbHeaderFace, { map: enabled ? cinemaBbHeaderTex : bbHeaderTex });

    // Exit Door Frame & Trim
    mutateStdMesh(
      exitFrame,
      enabled
        ? { colorHex: 0x2e2431, roughness: 0.52, metalness: 0.08 }
        : { colorHex: 0xdfbc92, roughness: 0.68, metalness: 0.0 }
    );
    mutateStdMesh(doorMullion, moldingOpts);
    mutateStdMesh(
      exitSignBack,
      enabled
        ? { colorHex: 0xc9a24b, roughness: 0.36, metalness: 0.55 }
        : { colorHex: 0xdfbc92, roughness: 0.68, metalness: 0.0 }
    );

    // Repaint dynamic canvases immediately when theme changes
    if (changed) {
      updateBannerTitle(lastBannerArgs.title, lastBannerArgs.sub);
      updateElectionPosterWall(lastPosterArgs.pollTitle, lastPosterArgs.candidates);
      if (lastBillboardArgs) {
        updateBillboardTexture(
          lastBillboardArgs.results,
          lastBillboardArgs.totalVotes,
          lastBillboardArgs.pollTitle,
          lastBillboardArgs.isClosed,
          lastBillboardArgs.options
        );
      }
    }
  };

  const applyAssemblyFactor = (
    assembly: CutawayWallAssembly,
    targetFactor: number,
    dt: number
  ) => {
    const nextFactor = THREE.MathUtils.damp(assembly.currentFactor, targetFactor, 10.5, dt);
    assembly.currentFactor = nextFactor;
    const shouldBeTranslucent = nextFactor < 0.992;
    const stateChanged = shouldBeTranslucent !== assembly.isCutawayActive;
    assembly.isCutawayActive = shouldBeTranslucent;

    for (let i = 0; i < assembly.entries.length; i++) {
      const entry = assembly.entries[i];
      if (shouldBeTranslucent) {
        entry.mat.transparent = true;
        entry.mat.depthWrite = false;
        entry.mat.opacity = entry.baseOpacity * nextFactor;
      } else {
        entry.mat.transparent = entry.baseTransparent;
        entry.mat.depthWrite = entry.baseDepthWrite;
        entry.mat.opacity = entry.baseOpacity;
      }
      if (stateChanged) {
        entry.mat.needsUpdate = true;
      }
    }
  };

  const updateWallCutaway = (
    cameraPos: THREE.Vector3,
    targetPos: THREE.Vector3,
    dt: number
  ) => {
    const clampedDt = Math.min(Math.max(dt, 0.001), 0.1);
    const CUTAWAY_OPACITY = 0.18;

    // 1. Left Wall (-X plane at X ≈ -10.95, height 5.5m, Z ∈ [-9.2, 9.0])
    let leftOccludes = false;
    if (cameraPos.x < -10.25 && cameraPos.y < 5.75 && cameraPos.x < targetPos.x - 0.5) {
      leftOccludes = true;
    } else if (cameraPos.x < -10.82 && targetPos.x > -10.82) {
      const t = (-10.82 - cameraPos.x) / (targetPos.x - cameraPos.x);
      if (t > 0 && t < 1) {
        const hitY = cameraPos.y + t * (targetPos.y - cameraPos.y);
        const hitZ = cameraPos.z + t * (targetPos.z - cameraPos.z);
        if (hitY < 5.72 && hitZ > -9.6 && hitZ < 9.4) {
          leftOccludes = true;
        }
      }
    }

    // 2. Back Wall (-Z plane at Z ≈ -8.95, height 5.5m, X ∈ [-11.2, 11.2])
    let backOccludes = false;
    if (cameraPos.z < -8.25 && cameraPos.y < 5.75 && cameraPos.z < targetPos.z - 0.5) {
      backOccludes = true;
    } else if (cameraPos.z < -8.82 && targetPos.z > -8.82) {
      const t = (-8.82 - cameraPos.z) / (targetPos.z - cameraPos.z);
      if (t > 0 && t < 1) {
        const hitY = cameraPos.y + t * (targetPos.y - cameraPos.y);
        const hitX = cameraPos.x + t * (targetPos.x - cameraPos.x);
        if (hitY < 5.72 && hitX > -11.6 && hitX < 11.6) {
          backOccludes = true;
        }
      }
    }

    // 3. Exit Doorway (centered at X = 8.5, Z = 5.5, width ~2.5m, height ~3.7m)
    let exitOccludes = false;
    if ((cameraPos.z > 5.35 || cameraPos.x > 8.6) && cameraPos.y < 4.4) {
      const segDx = targetPos.x - cameraPos.x;
      const segDz = targetPos.z - cameraPos.z;
      const segLenSq = segDx * segDx + segDz * segDz;
      if (segLenSq > 0.01) {
        const t = THREE.MathUtils.clamp(
          ((8.5 - cameraPos.x) * segDx + (5.5 - cameraPos.z) * segDz) / segLenSq,
          0,
          1
        );
        const nearX = cameraPos.x + t * segDx;
        const nearZ = cameraPos.z + t * segDz;
        const nearY = cameraPos.y + t * (targetPos.y - cameraPos.y);
        if (Math.hypot(nearX - 8.5, nearZ - 5.5) < 1.55 && nearY < 3.85) {
          exitOccludes = true;
        }
      }
    }

    // 4. Right-Rear Corner Low Partition (centered at X = 9.2, Z = -6.4, height ~1.2m)
    let rightCornerOccludes = false;
    if ((cameraPos.x > 8.9 || cameraPos.z < -6.2) && cameraPos.y < 2.2) {
      const segDx = targetPos.x - cameraPos.x;
      const segDz = targetPos.z - cameraPos.z;
      const segLenSq = segDx * segDx + segDz * segDz;
      if (segLenSq > 0.01) {
        const t = THREE.MathUtils.clamp(
          ((9.2 - cameraPos.x) * segDx + (-6.4 - cameraPos.z) * segDz) / segLenSq,
          0,
          1
        );
        const nearX = cameraPos.x + t * segDx;
        const nearZ = cameraPos.z + t * segDz;
        const nearY = cameraPos.y + t * (targetPos.y - cameraPos.y);
        if (Math.hypot(nearX - 9.2, nearZ - -6.4) < 1.25 && nearY < 1.45) {
          rightCornerOccludes = true;
        }
      }
    }

    applyAssemblyFactor(leftWallAssembly, leftOccludes ? CUTAWAY_OPACITY : 1.0, clampedDt);
    applyAssemblyFactor(backWallAssembly, backOccludes ? CUTAWAY_OPACITY : 1.0, clampedDt);
    applyAssemblyFactor(exitDoorAssembly, exitOccludes ? CUTAWAY_OPACITY : 1.0, clampedDt);
    applyAssemblyFactor(
      rightCornerAssembly,
      rightCornerOccludes ? CUTAWAY_OPACITY : 1.0,
      clampedDt
    );
  };

  // Exact Station Locations (100% preserved)
  const stationLocations: StationLocation[] = [
    { zone: 'desk', position: new THREE.Vector3(-6.5, 0, -3.2), name: '본인확인 및 교부대', stepNumber: 1 },
    { zone: 'booth', position: new THREE.Vector3(0.0, 0, -3.6), name: '기표소', stepNumber: 2 },
    { zone: 'box', position: new THREE.Vector3(5.5, 0, -3.3), name: '투표함', stepNumber: 3 },
    { zone: 'billboard', position: new THREE.Vector3(6.2, 0, 1.8), name: '개표 전광판', stepNumber: 4 },
    { zone: 'exit', position: new THREE.Vector3(8.5, 0, 4.3), name: '출구 (EXIT)', stepNumber: 5 },
  ];

  return {
    sceneGroup,
    stationLocations,
    updateBillboardTexture,
    updateBeaconActive,
    updateBannerTitle,
    updateElectionPosterWall,
    setWinterTheme,
    setCinemaTheme,
    updateWallCutaway,
    update,
    ballotBoxMesh,
  };
}
