import * as THREE from 'three';
import { AvatarType, normalizeAvatarType } from '../types';

export type EmoteId = 'hello' | 'clap' | 'think' | 'voted';
export type AvatarOutfitTheme = 'default' | 'winter' | 'cinema';

export interface CharacterController {
  group: THREE.Group;
  update: (isMoving: boolean, dt: number, speed: number) => void;
  lookAtAngle: (angle: number) => void;
  triggerEmote: (emojiOrId: string, text?: string, emoteId?: EmoteId) => void;
  setWinterTheme: (enabled: boolean) => void;
  setOutfitTheme: (theme: AvatarOutfitTheme) => void;
  dispose: () => void;
  type: AvatarType | 'npc';
}

const EMOTE_DEFAULTS: Record<EmoteId, { emoji: string; text: string }> = {
  hello: { emoji: '😊', text: '반가워요' },
  clap: { emoji: '👏', text: '박수' },
  think: { emoji: '🤔', text: '신중고민' },
  voted: { emoji: '🗳️', text: '투표완료!' },
};

export function resolveEmoteId(emojiOrId?: string, text?: string, explicitId?: EmoteId): EmoteId {
  if (
    explicitId === 'hello' ||
    explicitId === 'clap' ||
    explicitId === 'think' ||
    explicitId === 'voted'
  ) {
    return explicitId;
  }
  const combined = `${emojiOrId || ''} ${text || ''}`.toLowerCase();
  if (combined.includes('clap') || combined.includes('👏') || combined.includes('박수')) {
    return 'clap';
  }
  if (combined.includes('think') || combined.includes('🤔') || combined.includes('고민')) {
    return 'think';
  }
  if (combined.includes('voted') || combined.includes('🗳') || combined.includes('투표완료')) {
    return 'voted';
  }
  return 'hello';
}

type HairStyleKind =
  | 'shortNeat'
  | 'partedVolume'
  | 'shortDandy'
  | 'bob'
  | 'lowBun'
  | 'longStraight';

interface ClayAvatarSpec {
  top: number;
  sleeves: number;
  collar: number;
  pants: number;
  shoes: number;
  hair: number;
  hairStyle: HairStyleKind;
  accent: number;
  hasGlasses?: boolean;
  outfitKind:
    | 'mustardKnit'
    | 'mintSweat'
    | 'cardiganShirt'
    | 'coralKnit'
    | 'vestWhiteSleeves'
    | 'lavenderDress'
    | 'npcOfficial';
}

const AVATAR_SPECS: Record<AvatarType | 'npc', ClayAvatarSpec> = {
  // 1) male_1 (따뜻한 머스타드남): 코코아 브라운 숏컷 + 머스타드 옐로 니트(#E8B84B) + 웜 브라운 팬츠(#6B5443)
  male_1: {
    top: 0xe8b84b,
    sleeves: 0xe8b84b,
    collar: 0xf1cc75,
    pants: 0x6b5443,
    shoes: 0xf4ede2,
    hair: 0x4a3428,
    hairStyle: 'shortNeat',
    accent: 0xc9962b,
    outfitKind: 'mustardKnit',
  },
  // 2) male_2 (산뜻한 민트남): 짙은 흑갈색 볼륨 가르마 + 세이지 민트 맨투맨(#7BC4A4) + 소프트 네이비 팬츠(#455A75)
  male_2: {
    top: 0x7bc4a4,
    sleeves: 0x7bc4a4,
    collar: 0x9bd6bc,
    pants: 0x455a75,
    shoes: 0xf6f1e9,
    hair: 0x2b1f1b,
    hairStyle: 'partedVolume',
    accent: 0x5ca485,
    outfitKind: 'mintSweat',
  },
  // 3) male_3 (댄디 안경남): 다크 브라운 숏컷 + 동그란 뿔테 안경 + 더스티 블루 가디건(#6C93B8) + 크림 셔츠 + 차콜 슬랙스(#4A4E57)
  male_3: {
    top: 0x6c93b8,
    sleeves: 0x6c93b8,
    collar: 0xfaf3e7,
    pants: 0x4a4e57,
    shoes: 0x4a372c,
    hair: 0x3a2820,
    hairStyle: 'shortDandy',
    accent: 0xfaf3e7,
    hasGlasses: true,
    outfitKind: 'cardiganShirt',
  },
  // 4) female_1 (포근한 단발녀): 코코아 브라운 볼륨 단발 + 피치 코랄 니트(#F09684) + 크림 베이지 팬츠(#D8C9B8)
  female_1: {
    top: 0xf09684,
    sleeves: 0xf09684,
    collar: 0xf7b8ab,
    pants: 0xd8c9b8,
    shoes: 0x8d674f,
    hair: 0x4e3529,
    hairStyle: 'bob',
    accent: 0xf6e2a4,
    outfitKind: 'coralKnit',
  },
  // 5) female_2 (상큼한 묶음머리녀): 짙은 밤색 로우번 + 버터 옐로 니트 조끼(#F2D16B) & 화이트 소매 + 웜 그레이 팬츠(#6F727A)
  female_2: {
    top: 0xf2d16b,
    sleeves: 0xfffdf8,
    collar: 0xfffdf8,
    pants: 0x6f727a,
    shoes: 0xf5efe6,
    hair: 0x362219,
    hairStyle: 'lowBun',
    accent: 0xf2d16b,
    outfitKind: 'vestWhiteSleeves',
  },
  // 6) female_3 (차분한 긴머리녀): 초코 브라운 긴 생머리 + 소프트 라벤더 니트 원피스(#B49BD6) + 딥 브라운 슈즈
  female_3: {
    top: 0xb49bd6,
    sleeves: 0xb49bd6,
    collar: 0xd1bfe8,
    pants: 0xf2d2bc,
    shoes: 0x4b3226,
    hair: 0x3f281e,
    hairStyle: 'longStraight',
    accent: 0x997ec2,
    outfitKind: 'lavenderDress',
  },
  // NPC Election Official (warm pastel sky-blue vest & clay style)
  npc: {
    top: 0x6fa5c9,
    sleeves: 0xf7f1e6,
    collar: 0xf7f1e6,
    pants: 0x5c5149,
    shoes: 0x4b3d35,
    hair: 0x392820,
    hairStyle: 'shortNeat',
    accent: 0x5086ab,
    outfitKind: 'npcOfficial',
  },
};

const PASTEL_FX_COLORS = [0xf7b2bd, 0xf6d57a, 0x8fd6b4, 0x9bc7f4, 0xcab6f2, 0xf7bfa0];

function smoothStep(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

// Shared radial-gradient soft contact shadow texture (created once, zero external assets)
let cachedShadowBlobTexture: THREE.CanvasTexture | null = null;
function getSoftShadowBlobTexture(): THREE.CanvasTexture {
  if (cachedShadowBlobTexture) return cachedShadowBlobTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.48
  );
  grad.addColorStop(0, 'rgba(62, 44, 32, 0.34)');
  grad.addColorStop(0.55, 'rgba(62, 44, 32, 0.16)');
  grad.addColorStop(1, 'rgba(62, 44, 32, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  cachedShadowBlobTexture = tex;
  return tex;
}

function createEmoteBubbleTexture(emoji: string, text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 420;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Warm cozy speech bubble pill + bottom pointer
  const x = 14;
  const y = 10;
  const w = canvas.width - 28;
  const h = 86;
  const r = 40;

  ctx.fillStyle = 'rgba(255, 251, 245, 0.96)';
  ctx.strokeStyle = '#d9a482';
  ctx.lineWidth = 4;

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(canvas.width / 2 + 14, y + h);
  ctx.lineTo(canvas.width / 2, y + h + 18);
  ctx.lineTo(canvas.width / 2 - 14, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#3b2b22';
  ctx.font = 'bold 34px "Pretendard", "Noto Sans KR", -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${emoji} ${text}`, canvas.width / 2, y + h / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

interface MicroParticle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  isRing: boolean;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  spinX: number;
  spinY: number;
  baseScale: number;
}

interface WinterOutfitSpec {
  coat: number;
  scarf: number;
  scarfStripe: number;
  furTrim: number;
  headwearKind: 'beanie' | 'beret' | 'earmuffs' | 'none';
  headwearMain: number;
  headwearAccent: number;
  toggleWood: number;
}

const WINTER_OUTFIT_SPECS: Record<AvatarType | 'npc', WinterOutfitSpec> = {
  male_1: {
    coat: 0xb58143, // Warm camel-mustard winter duffle coat
    scarf: 0xba434b, // Deep cranberry knit scarf
    scarfStripe: 0xf7eee2,
    furTrim: 0xf7f1e7,
    headwearKind: 'beanie',
    headwearMain: 0xf3e8d8, // Warm cream ribbed beanie
    headwearAccent: 0xba434b, // Cranberry cuff & pom-pom
    toggleWood: 0x5c3d28,
  },
  male_2: {
    coat: 0x4b7d6a, // Deep pine-sage padded wool coat
    scarf: 0xf6ecde, // Soft oatmeal-cream knit scarf
    scarfStripe: 0xc95555,
    furTrim: 0xf7f2ea,
    headwearKind: 'beanie',
    headwearMain: 0x3b6653, // Forest knit beanie
    headwearAccent: 0xf6ecde, // Cream cuff & pom-pom
    toggleWood: 0x5a4030,
  },
  male_3: {
    coat: 0x4c6887, // Classic dusty-navy wool coat
    scarf: 0xdfa642, // Warm mustard-gold knit scarf
    scarfStripe: 0x36475e,
    furTrim: 0xf5ede2,
    headwearKind: 'beanie',
    headwearMain: 0x3b485e, // Charcoal-navy knit beanie
    headwearAccent: 0xdfa642, // Mustard-gold cuff & pom-pom
    toggleWood: 0x61422c,
  },
  female_1: {
    coat: 0xd97d6f, // Cozy coral-terracotta winter coat
    scarf: 0xf9f1e6, // Fluffy cream knit scarf
    scarfStripe: 0xd05c69,
    furTrim: 0xfdf8f2,
    headwearKind: 'beret',
    headwearMain: 0xc94e5f, // Warm berry clay beret
    headwearAccent: 0xfbf4ea, // Fluffy cream pom-pom
    toggleWood: 0x734d38,
  },
  female_2: {
    coat: 0x5a8c6b, // Cozy forest-mint wool coat
    scarf: 0xc94b53, // Festive crimson knit scarf
    scarfStripe: 0xf9f2e7,
    furTrim: 0xfaf4ec,
    headwearKind: 'earmuffs', // Clears low bun 100%!
    headwearMain: 0xfaf3e8, // Plush cream muffs
    headwearAccent: 0xc94b53, // Crimson curved headband
    toggleWood: 0x6b4730,
  },
  female_3: {
    coat: 0x9c82ba, // Soft plum-lavender wool coat
    scarf: 0xf8e7c5, // Warm butter-cream knit scarf
    scarfStripe: 0xb56888,
    furTrim: 0xfdf8f2,
    headwearKind: 'beret',
    headwearMain: 0xf5e4be, // Butter-cream tilted beret
    headwearAccent: 0xb58cd4, // Soft lavender pom-pom
    toggleWood: 0x6c4c38,
  },
  npc: {
    coat: 0x4c7a62,
    scarf: 0xc94f56, // Festive red clerk scarf
    scarfStripe: 0xfaf3e6,
    furTrim: 0xfaf5ec,
    headwearKind: 'none',
    headwearMain: 0xc94f56,
    headwearAccent: 0xfaf3e6,
    toggleWood: 0x5c3d28,
  },
};

interface CinemaOutfitSpec {
  kind: 'tuxedo' | 'gown' | 'usher';
  top: number;
  topRoughness: number;
  topMetalness: number;
  sleeves: number;
  sleeveRoughness: number;
  sleeveMetalness: number;
  pants: number;
  pantsRoughness: number;
  shoes: number;
  shoeRoughness: number;
  shoeMetalness: number;
  accent: number;
  lapelOrTrim: number;
  bowTieOrSash: number;
  secondaryTrim: number;
}

const CINEMA_OUTFIT_SPECS: Record<AvatarType | 'npc', CinemaOutfitSpec> = {
  // 1) male_1: 미드나잇 블랙 테일러드 턱시도 + 화이트 드레스 셔츠 + 크림슨 레드 보타이 + 왼쪽 가슴 화이트 포켓스퀘어
  male_1: {
    kind: 'tuxedo',
    top: 0x181a22,
    topRoughness: 0.56,
    topMetalness: 0.08,
    sleeves: 0x181a22,
    sleeveRoughness: 0.56,
    sleeveMetalness: 0.08,
    pants: 0x161820,
    pantsRoughness: 0.64,
    shoes: 0x101116,
    shoeRoughness: 0.2,
    shoeMetalness: 0.18,
    accent: 0xd92338,
    lapelOrTrim: 0x2c3140,
    bowTieOrSash: 0xd92338, // Crimson Red bow tie
    secondaryTrim: 0xffffff, // Crisp white pocket square
  },
  // 2) male_2: 크림 아이보리 화이트 디너 자켓(블랙 라펠) + 화이트 셔츠 + 블랙 보타이 + 골드 미니 부토니에 + 블랙 팬츠
  male_2: {
    kind: 'tuxedo',
    top: 0xf7f2e7,
    topRoughness: 0.64,
    topMetalness: 0.03,
    sleeves: 0xf7f2e7,
    sleeveRoughness: 0.64,
    sleeveMetalness: 0.03,
    pants: 0x171922,
    pantsRoughness: 0.64,
    shoes: 0x101116,
    shoeRoughness: 0.2,
    shoeMetalness: 0.18,
    accent: 0xf4c952,
    lapelOrTrim: 0x191b24, // Jet black contrast satin lapel
    bowTieOrSash: 0x181922, // Classic black bow tie
    secondaryTrim: 0xf4c952, // Champagne gold mini boutonnière
  },
  // 3) male_3: 시그니처 안경 + 로열 네이비 벨벳 턱시도 + 화이트 셔츠 + 샴페인 골드 보타이 + 버건디 커머번드 & 네이비 팬츠
  male_3: {
    kind: 'tuxedo',
    top: 0x1e396d,
    topRoughness: 0.68,
    topMetalness: 0.06,
    sleeves: 0x1e396d,
    sleeveRoughness: 0.68,
    sleeveMetalness: 0.06,
    pants: 0x182d57,
    pantsRoughness: 0.66,
    shoes: 0x17151a,
    shoeRoughness: 0.22,
    shoeMetalness: 0.16,
    accent: 0xf0c862,
    lapelOrTrim: 0x112040, // Midnight navy satin lapel
    bowTieOrSash: 0xf0c862, // Champagne gold bow tie
    secondaryTrim: 0x8f1e36, // Burgundy pleated cummerbund
  },
  // 4) female_1: 샴페인 골드 & 크림 실크 A라인 이브닝드레스 + 미니 진주 목걸이 + 단발 골드/진주 헤어핀
  female_1: {
    kind: 'gown',
    top: 0xf1cf82,
    topRoughness: 0.42,
    topMetalness: 0.18,
    sleeves: 0xf8d5bc,
    sleeveRoughness: 0.82,
    sleeveMetalness: 0.0,
    pants: 0xf8d5bc,
    pantsRoughness: 0.82,
    shoes: 0xe6bf6a,
    shoeRoughness: 0.28,
    shoeMetalness: 0.25,
    accent: 0xf4cb58,
    lapelOrTrim: 0xfff8e7, // Cream silk sweetheart & hem ruffle
    bowTieOrSash: 0xe0b14d, // Warm champagne-gold waist sash
    secondaryTrim: 0xfffdf8, // Lustrous pearls
  },
  // 5) female_2: 로열 에메랄드 그린 벨벳 이브닝드레스 + 화이트/실버 크리스탈 네크리스 + 실버·골드 미니 티아라
  female_2: {
    kind: 'gown',
    top: 0x15855e,
    topRoughness: 0.6,
    topMetalness: 0.08,
    sleeves: 0xf8d5bc,
    sleeveRoughness: 0.82,
    sleeveMetalness: 0.0,
    pants: 0xf8d5bc,
    pantsRoughness: 0.82,
    shoes: 0xeaf0f8,
    shoeRoughness: 0.26,
    shoeMetalness: 0.26,
    accent: 0xf2c85b,
    lapelOrTrim: 0xdaf4ea, // Luminous silver-mint hem trim
    bowTieOrSash: 0x0d5c40, // Deep emerald satin waist ribbon
    secondaryTrim: 0xf4f9ff, // White/silver crystals
  },
  // 6) female_3: 로즈 핑크 실크 시사회 드레스 + 허리 골드 리본 벨트 & 어깨 숄 디테일 + 진주 펜던트 목걸이
  female_3: {
    kind: 'gown',
    top: 0xe87896,
    topRoughness: 0.45,
    topMetalness: 0.1,
    sleeves: 0xf8d5bc,
    sleeveRoughness: 0.82,
    sleeveMetalness: 0.0,
    pants: 0xf8d5bc,
    pantsRoughness: 0.82,
    shoes: 0xde6d8b,
    shoeRoughness: 0.28,
    shoeMetalness: 0.22,
    accent: 0xf2c85b,
    lapelOrTrim: 0xf8b9ca, // Soft blush-rose silk shoulder shawl
    bowTieOrSash: 0xf2c85b, // Champagne-gold ribbon belt
    secondaryTrim: 0xfffdf8, // Pearl pendant
  },
  // NPC Premiere Box-Office / VIP Concierge Officer
  npc: {
    kind: 'usher',
    top: 0x7d1e32,
    topRoughness: 0.62,
    topMetalness: 0.06,
    sleeves: 0xfaf6ee,
    sleeveRoughness: 0.78,
    sleeveMetalness: 0.0,
    pants: 0x1a1922,
    pantsRoughness: 0.68,
    shoes: 0x121218,
    shoeRoughness: 0.24,
    shoeMetalness: 0.14,
    accent: 0xf0c862,
    lapelOrTrim: 0x24151c,
    bowTieOrSash: 0xf0c862,
    secondaryTrim: 0xffffff,
  },
};

export function createProceduralAvatar(
  rawType: AvatarType | 'male' | 'female' | 'npc',
  _colorSeed?: string,
  initialTheme: AvatarOutfitTheme | boolean = 'default'
): CharacterController {
  const type: AvatarType | 'npc' = rawType === 'npc' ? 'npc' : normalizeAvatarType(rawType);
  const spec = AVATAR_SPECS[type];
  const winterSpec = WINTER_OUTFIT_SPECS[type];
  const cinemaSpec = CINEMA_OUTFIT_SPECS[type];
  const resolvedInitialTheme: AvatarOutfitTheme =
    typeof initialTheme === 'boolean' ? (initialTheme ? 'winter' : 'default') : initialTheme;

  const group = new THREE.Group();
  group.name = `avatar_${type}`;

  // Matte clay & knit PBR materials (roughness: 0.82, metalness: 0.0)
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xf8d5bc,
    roughness: 0.82,
    metalness: 0.0,
  });

  const blushMat = new THREE.MeshStandardMaterial({
    color: 0xf29f9f,
    roughness: 0.86,
    metalness: 0.0,
    transparent: true,
    opacity: 0.58,
  });

  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x261c17,
    roughness: 0.18,
    metalness: 0.05,
  });

  const eyeHighlightMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
  });

  const topMat = new THREE.MeshStandardMaterial({
    color: spec.top,
    roughness: 0.82,
    metalness: 0.0,
  });

  const sleeveMat = new THREE.MeshStandardMaterial({
    color: spec.sleeves,
    roughness: 0.82,
    metalness: 0.0,
  });

  const collarMat = new THREE.MeshStandardMaterial({
    color: spec.collar,
    roughness: 0.84,
    metalness: 0.0,
  });

  const pantsMat = new THREE.MeshStandardMaterial({
    color: spec.pants,
    roughness: 0.82,
    metalness: 0.0,
  });

  const shoeMat = new THREE.MeshStandardMaterial({
    color: spec.shoes,
    roughness: 0.72,
    metalness: 0.0,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: spec.hair,
    roughness: 0.8,
    metalness: 0.0,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.accent,
    roughness: 0.82,
    metalness: 0.0,
  });

  // Base vertical anchors for adorable ~2.7-head-tall miniature clay proportions
  const PELVIS_BASE_Y = 0.54;
  const LEG_PIVOT_BASE_Y = 0.5;
  const TORSO_BASE_Y = 0.55;

  // Snug shoulder rest anchors (arm length +18% for expressive claps & chin rest)
  const LEFT_SHOULDER_BASE_X = -0.23;
  const RIGHT_SHOULDER_BASE_X = 0.23;
  const SHOULDER_BASE_Y = 0.405;
  const SHOULDER_BASE_Z = 0.012;

  // Inner animated body rig (pivot at feet y=0 so clay squash & stretch stays grounded!)
  const rigGroup = new THREE.Group();
  group.add(rigGroup);

  // --- Pelvis / Rounded Hips ---
  const pelvisMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.195, 18, 14),
    spec.outfitKind === 'lavenderDress' ? topMat : pantsMat
  );
  pelvisMesh.scale.set(1.06, 0.58, 0.86);
  pelvisMesh.position.y = PELVIS_BASE_Y;
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  rigGroup.add(pelvisMesh);

  // --- Rounded Clay Legs & Plump Shoes ---
  const legGeo = new THREE.CapsuleGeometry(0.068, 0.25, 8, 14);
  const shoeGeo = new THREE.CapsuleGeometry(0.066, 0.09, 8, 14);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.11, LEG_PIVOT_BASE_Y, 0);

  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.y = -0.22;
  leftLeg.castShadow = true;
  leftLeg.receiveShadow = true;
  leftLegPivot.add(leftLeg);

  const leftShoe = new THREE.Mesh(shoeGeo, shoeMat);
  leftShoe.rotation.x = Math.PI / 2;
  leftShoe.scale.set(1.02, 1.0, 0.82);
  leftShoe.position.set(0, -0.445, 0.045);
  leftShoe.castShadow = true;
  leftShoe.receiveShadow = true;
  leftLegPivot.add(leftShoe);

  rigGroup.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.11, LEG_PIVOT_BASE_Y, 0);

  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.y = -0.22;
  rightLeg.castShadow = true;
  rightLeg.receiveShadow = true;
  rightLegPivot.add(rightLeg);

  const rightShoe = new THREE.Mesh(shoeGeo, shoeMat);
  rightShoe.rotation.x = Math.PI / 2;
  rightShoe.scale.set(1.02, 1.0, 0.82);
  rightShoe.position.set(0, -0.445, 0.045);
  rightShoe.castShadow = true;
  rightShoe.receiveShadow = true;
  rightLegPivot.add(rightShoe);

  rigGroup.add(rightLegPivot);

  // --- Torso Waist Pivot (`torsoGroup`: torso + head + both articulated arms) ---
  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = TORSO_BASE_Y;
  rigGroup.add(torsoGroup);

  const torsoMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.19, 10, 20), topMat);
  torsoMesh.scale.set(1.08, 1.0, 0.88);
  torsoMesh.position.y = 0.24;
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoGroup.add(torsoMesh);

  const defaultOutfitDetailsGroup = new THREE.Group();
  defaultOutfitDetailsGroup.name = 'defaultOutfitDetailsGroup';
  torsoGroup.add(defaultOutfitDetailsGroup);

  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.032, 10, 20), collarMat);
  collarRing.rotation.x = Math.PI / 2;
  collarRing.position.set(0, 0.455, 0.0);
  defaultOutfitDetailsGroup.add(collarRing);

  // Outfit-specific sculpted clay details (100% preserved across all 6 variants + NPC)
  if (spec.outfitKind === 'mustardKnit') {
    const hemMesh = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.032, 10, 22), collarMat);
    hemMesh.rotation.x = Math.PI / 2;
    hemMesh.scale.set(1.06, 0.86, 1.0);
    hemMesh.position.y = 0.05;
    defaultOutfitDetailsGroup.add(hemMesh);

    const buttonGeo = new THREE.SphereGeometry(0.017, 10, 8);
    [0.35, 0.25, 0.15].forEach((by) => {
      const btn = new THREE.Mesh(buttonGeo, accentMat);
      btn.scale.set(1, 1, 0.5);
      btn.position.set(0, by, 0.172);
      defaultOutfitDetailsGroup.add(btn);
    });
  } else if (spec.outfitKind === 'mintSweat') {
    const hemMesh = new THREE.Mesh(new THREE.TorusGeometry(0.182, 0.034, 10, 22), collarMat);
    hemMesh.rotation.x = Math.PI / 2;
    hemMesh.scale.set(1.06, 0.86, 1.0);
    hemMesh.position.y = 0.05;
    defaultOutfitDetailsGroup.add(hemMesh);

    const chestPatch = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.028, 0.025, 6, 10),
      new THREE.MeshStandardMaterial({ color: 0xf7f2e8, roughness: 0.85 })
    );
    chestPatch.scale.set(1.2, 0.85, 0.35);
    chestPatch.position.set(0.085, 0.31, 0.165);
    defaultOutfitDetailsGroup.add(chestPatch);
  } else if (spec.outfitKind === 'cardiganShirt') {
    const creamShirtMat = new THREE.MeshStandardMaterial({
      color: 0xfaf3e7,
      roughness: 0.84,
      metalness: 0.0,
    });
    const innerShirt = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.22, 8, 12), creamShirtMat);
    innerShirt.scale.set(1.0, 1.0, 0.45);
    innerShirt.position.set(0, 0.28, 0.152);
    defaultOutfitDetailsGroup.add(innerShirt);

    const btnMat = new THREE.MeshStandardMaterial({ color: 0x3f434c, roughness: 0.6 });
    const btnGeo = new THREE.SphereGeometry(0.015, 10, 8);
    [0.24, 0.16, 0.09].forEach((by) => {
      const btn = new THREE.Mesh(btnGeo, btnMat);
      btn.scale.set(1, 1, 0.55);
      btn.position.set(0.052, by, 0.172);
      defaultOutfitDetailsGroup.add(btn);
    });

    const hemMesh = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.03, 10, 22), topMat);
    hemMesh.rotation.x = Math.PI / 2;
    hemMesh.scale.set(1.06, 0.86, 1.0);
    hemMesh.position.y = 0.05;
    defaultOutfitDetailsGroup.add(hemMesh);
  } else if (spec.outfitKind === 'coralKnit') {
    const hemMesh = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.032, 10, 22), collarMat);
    hemMesh.rotation.x = Math.PI / 2;
    hemMesh.scale.set(1.06, 0.86, 1.0);
    hemMesh.position.y = 0.05;
    defaultOutfitDetailsGroup.add(hemMesh);

    const trimGeo = new THREE.SphereGeometry(0.025, 12, 10);
    [-0.045, 0.045].forEach((tx) => {
      const trim = new THREE.Mesh(trimGeo, accentMat);
      trim.position.set(tx, 0.43, 0.125);
      defaultOutfitDetailsGroup.add(trim);
    });
  } else if (spec.outfitKind === 'vestWhiteSleeves') {
    const whiteHem = new THREE.Mesh(new THREE.TorusGeometry(0.182, 0.032, 10, 22), collarMat);
    whiteHem.rotation.x = Math.PI / 2;
    whiteHem.scale.set(1.06, 0.86, 1.0);
    whiteHem.position.y = 0.045;
    defaultOutfitDetailsGroup.add(whiteHem);

    const shirtFront = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), collarMat);
    shirtFront.scale.set(1.15, 0.85, 0.45);
    shirtFront.position.set(0, 0.405, 0.135);
    defaultOutfitDetailsGroup.add(shirtFront);

    [-0.2, 0.2].forEach((sx) => {
      const armhole = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.018, 8, 14), topMat);
      armhole.rotation.y = Math.PI / 2;
      armhole.position.set(sx, 0.36, 0);
      defaultOutfitDetailsGroup.add(armhole);
    });
  } else if (spec.outfitKind === 'lavenderDress') {
    const skirtMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.255, 0.25, 22), topMat);
    skirtMesh.scale.set(1.05, 1.0, 0.9);
    skirtMesh.position.y = -0.02;
    skirtMesh.castShadow = true;
    skirtMesh.receiveShadow = true;
    defaultOutfitDetailsGroup.add(skirtMesh);

    const skirtHem = new THREE.Mesh(new THREE.TorusGeometry(0.246, 0.025, 10, 24), collarMat);
    skirtHem.rotation.x = Math.PI / 2;
    skirtHem.scale.set(1.04, 0.9, 1.0);
    skirtHem.position.y = -0.14;
    defaultOutfitDetailsGroup.add(skirtHem);

    const beltMesh = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.022, 10, 22), accentMat);
    beltMesh.rotation.x = Math.PI / 2;
    beltMesh.scale.set(1.07, 0.88, 1.0);
    beltMesh.position.y = 0.11;
    defaultOutfitDetailsGroup.add(beltMesh);
  } else {
    const badge = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.13, 0.022),
      new THREE.MeshStandardMaterial({ color: 0xfffaf2, roughness: 0.6, metalness: 0.0 })
    );
    badge.position.set(0.075, 0.23, 0.175);
    defaultOutfitDetailsGroup.add(badge);

    const badgeStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.095, 0.03, 0.025),
      new THREE.MeshStandardMaterial({ color: 0x5dae74, roughness: 0.6 })
    );
    badgeStripe.position.set(0.075, 0.27, 0.176);
    defaultOutfitDetailsGroup.add(badgeStripe);

    const lanyard = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.18, 8), accentMat);
    lanyard.rotation.z = -0.35;
    lanyard.position.set(0.04, 0.36, 0.155);
    defaultOutfitDetailsGroup.add(lanyard);
  }

  // Short rounded neck
  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.082, 0.1, 14), skinMat);
  neckMesh.position.y = 0.5;
  torsoGroup.add(neckMesh);

  // --- Head Group (Preserved facial features, blush, glasses, and 6 sculpted hairstyles) ---
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.74;
  torsoGroup.add(headGroup);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.285, 28, 22), skinMat);
  headMesh.scale.set(1.04, 0.96, 1.0);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  const earGeo = new THREE.SphereGeometry(0.056, 14, 12);
  const leftEar = new THREE.Mesh(earGeo, skinMat);
  leftEar.scale.set(0.65, 1.0, 0.85);
  leftEar.position.set(-0.285, -0.02, -0.01);
  headGroup.add(leftEar);

  const rightEar = new THREE.Mesh(earGeo, skinMat);
  rightEar.scale.set(0.65, 1.0, 0.85);
  rightEar.position.set(0.285, -0.02, -0.01);
  headGroup.add(rightEar);

  const eyeGeo = new THREE.SphereGeometry(0.028, 14, 12);
  const catchlightGeo = new THREE.SphereGeometry(0.008, 8, 8);

  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.scale.set(1.0, 1.08, 0.7);
  leftEye.position.set(-0.095, 0.015, 0.268);
  headGroup.add(leftEye);

  const leftCatch = new THREE.Mesh(catchlightGeo, eyeHighlightMat);
  leftCatch.position.set(-0.086, 0.026, 0.287);
  headGroup.add(leftCatch);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.scale.set(1.0, 1.08, 0.7);
  rightEye.position.set(0.095, 0.015, 0.268);
  headGroup.add(rightEye);

  const rightCatch = new THREE.Mesh(catchlightGeo, eyeHighlightMat);
  rightCatch.position.set(0.104, 0.026, 0.287);
  headGroup.add(rightCatch);

  const blushGeo = new THREE.SphereGeometry(0.048, 14, 10);
  const leftBlush = new THREE.Mesh(blushGeo, blushMat);
  leftBlush.scale.set(1.25, 0.72, 0.28);
  leftBlush.position.set(-0.155, -0.042, 0.244);
  leftBlush.rotation.y = -0.35;
  headGroup.add(leftBlush);

  const rightBlush = new THREE.Mesh(blushGeo, blushMat);
  rightBlush.scale.set(1.25, 0.72, 0.28);
  rightBlush.position.set(0.155, -0.042, 0.244);
  rightBlush.rotation.y = 0.35;
  headGroup.add(rightBlush);

  const noseMesh = new THREE.Mesh(new THREE.SphereGeometry(0.021, 12, 10), skinMat);
  noseMesh.scale.set(1.0, 0.85, 0.9);
  noseMesh.position.set(0, -0.022, 0.286);
  headGroup.add(noseMesh);

  const smileMesh = new THREE.Mesh(
    new THREE.TorusGeometry(0.036, 0.0075, 8, 14, Math.PI * 0.72),
    new THREE.MeshStandardMaterial({ color: 0xb66f5d, roughness: 0.7, metalness: 0.0 })
  );
  smileMesh.rotation.z = Math.PI + Math.PI * 0.14;
  smileMesh.position.set(0, -0.068, 0.273);
  headGroup.add(smileMesh);

  // Cute Round Horn-Rimmed Glasses for male_3 (댄디 안경남)
  if (spec.hasGlasses) {
    const glassesGroup = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x2c1e18,
      roughness: 0.35,
      metalness: 0.08,
    });
    const lensMat = new THREE.MeshStandardMaterial({
      color: 0xeef7ff,
      transparent: true,
      opacity: 0.22,
      roughness: 0.12,
      metalness: 0.05,
    });

    const rimGeo = new THREE.TorusGeometry(0.068, 0.011, 10, 24);
    const lensGeo = new THREE.CircleGeometry(0.062, 20);

    [-0.098, 0.098].forEach((gx) => {
      const rim = new THREE.Mesh(rimGeo, frameMat);
      rim.position.set(gx, 0.014, 0.288);
      glassesGroup.add(rim);

      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.set(gx, 0.014, 0.286);
      glassesGroup.add(lens);
    });

    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.06, 8), frameMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.02, 0.292);
    glassesGroup.add(bridge);

    const templeGeo = new THREE.CylinderGeometry(0.0075, 0.0075, 0.24, 8);
    [-1, 1].forEach((side) => {
      const temple = new THREE.Mesh(templeGeo, frameMat);
      temple.rotation.x = Math.PI / 2;
      temple.rotation.z = side * -0.42;
      temple.position.set(side * 0.22, 0.012, 0.17);
      glassesGroup.add(temple);
    });

    headGroup.add(glassesGroup);
  }

  // Sculpted Rounded Clay Hairstyles
  const crownMesh = new THREE.Mesh(new THREE.SphereGeometry(0.302, 26, 20), hairMat);
  crownMesh.scale.set(1.05, 0.96, 1.03);
  crownMesh.position.set(0, 0.055, -0.032);
  crownMesh.castShadow = true;
  headGroup.add(crownMesh);

  if (spec.hairStyle === 'shortNeat' || spec.hairStyle === 'shortDandy') {
    const fringeSpecs =
      spec.hairStyle === 'shortDandy'
        ? [
            { x: -0.15, y: 0.16, z: 0.18, r: 0.095 },
            { x: -0.04, y: 0.185, z: 0.21, r: 0.105 },
            { x: 0.08, y: 0.175, z: 0.205, r: 0.1 },
            { x: 0.175, y: 0.135, z: 0.16, r: 0.088 },
          ]
        : [
            { x: -0.14, y: 0.16, z: 0.185, r: 0.096 },
            { x: -0.02, y: 0.18, z: 0.215, r: 0.106 },
            { x: 0.1, y: 0.165, z: 0.205, r: 0.1 },
            { x: 0.18, y: 0.12, z: 0.15, r: 0.085 },
          ];
    fringeSpecs.forEach(({ x, y, z, r }) => {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 14), hairMat);
      puff.scale.set(1.15, 0.85, 0.85);
      puff.position.set(x, y, z);
      puff.castShadow = true;
      headGroup.add(puff);
    });

    const sideTuftGeo = new THREE.CapsuleGeometry(0.048, 0.09, 6, 12);
    [-0.26, 0.26].forEach((sx) => {
      const side = new THREE.Mesh(sideTuftGeo, hairMat);
      side.position.set(sx, 0.05, 0.05);
      headGroup.add(side);
    });

    const nape = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 14), hairMat);
    nape.scale.set(1.06, 0.88, 0.82);
    nape.position.set(0, -0.05, -0.13);
    headGroup.add(nape);
  } else if (spec.hairStyle === 'partedVolume') {
    const leftWave = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 14), hairMat);
    leftWave.scale.set(1.22, 0.92, 0.92);
    leftWave.position.set(-0.12, 0.185, 0.185);
    leftWave.rotation.z = 0.2;
    leftWave.castShadow = true;
    headGroup.add(leftWave);

    const rightWave = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 14), hairMat);
    rightWave.scale.set(1.18, 0.88, 0.9);
    rightWave.position.set(0.13, 0.17, 0.185);
    rightWave.rotation.z = -0.22;
    rightWave.castShadow = true;
    headGroup.add(rightWave);

    const topVolume = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 14), hairMat);
    topVolume.scale.set(1.28, 0.72, 1.05);
    topVolume.position.set(-0.04, 0.275, 0.04);
    topVolume.castShadow = true;
    headGroup.add(topVolume);

    const sideLockGeo = new THREE.CapsuleGeometry(0.054, 0.11, 8, 12);
    [-0.265, 0.265].forEach((sx) => {
      const side = new THREE.Mesh(sideLockGeo, hairMat);
      side.position.set(sx, 0.045, 0.055);
      headGroup.add(side);
    });

    const nape = new THREE.Mesh(new THREE.SphereGeometry(0.245, 18, 14), hairMat);
    nape.scale.set(1.08, 0.9, 0.84);
    nape.position.set(0, -0.05, -0.13);
    headGroup.add(nape);
  } else if (spec.hairStyle === 'bob') {
    const bangSpecs = [
      { x: -0.15, y: 0.15, z: 0.19, r: 0.098 },
      { x: -0.05, y: 0.175, z: 0.22, r: 0.102 },
      { x: 0.055, y: 0.175, z: 0.22, r: 0.102 },
      { x: 0.155, y: 0.145, z: 0.19, r: 0.095 },
    ];
    bangSpecs.forEach(({ x, y, z, r }) => {
      const bang = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 14), hairMat);
      bang.scale.set(1.08, 0.86, 0.8);
      bang.position.set(x, y, z);
      bang.castShadow = true;
      headGroup.add(bang);
    });

    const sideBobGeo = new THREE.CapsuleGeometry(0.092, 0.22, 10, 16);
    const leftBob = new THREE.Mesh(sideBobGeo, hairMat);
    leftBob.position.set(-0.245, -0.045, 0.02);
    leftBob.rotation.z = -0.12;
    leftBob.castShadow = true;
    headGroup.add(leftBob);

    const rightBob = new THREE.Mesh(sideBobGeo, hairMat);
    rightBob.position.set(0.245, -0.045, 0.02);
    rightBob.rotation.z = 0.12;
    rightBob.castShadow = true;
    headGroup.add(rightBob);

    const backBob = new THREE.Mesh(new THREE.SphereGeometry(0.285, 20, 16), hairMat);
    backBob.scale.set(1.12, 1.05, 0.86);
    backBob.position.set(0, -0.05, -0.115);
    backBob.castShadow = true;
    headGroup.add(backBob);
  } else if (spec.hairStyle === 'lowBun') {
    const bangSpecs = [
      { x: -0.14, y: 0.155, z: 0.195, r: 0.095 },
      { x: -0.03, y: 0.175, z: 0.22, r: 0.1 },
      { x: 0.09, y: 0.165, z: 0.21, r: 0.098 },
      { x: 0.18, y: 0.13, z: 0.175, r: 0.088 },
    ];
    bangSpecs.forEach(({ x, y, z, r }) => {
      const bang = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 14), hairMat);
      bang.scale.set(1.12, 0.82, 0.78);
      bang.position.set(x, y, z);
      bang.castShadow = true;
      headGroup.add(bang);
    });

    const wispGeo = new THREE.CapsuleGeometry(0.052, 0.14, 8, 12);
    const leftWisp = new THREE.Mesh(wispGeo, hairMat);
    leftWisp.position.set(-0.25, -0.02, 0.06);
    leftWisp.rotation.z = -0.1;
    headGroup.add(leftWisp);

    const rightWisp = new THREE.Mesh(wispGeo, hairMat);
    rightWisp.position.set(0.25, -0.02, 0.06);
    rightWisp.rotation.z = 0.1;
    headGroup.add(rightWisp);

    const tieMesh = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.024, 10, 18), accentMat);
    tieMesh.position.set(0, -0.06, -0.295);
    headGroup.add(tieMesh);

    const bunMesh = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 14), hairMat);
    bunMesh.scale.set(1.08, 0.98, 0.98);
    bunMesh.position.set(0, -0.07, -0.38);
    bunMesh.castShadow = true;
    headGroup.add(bunMesh);
  } else {
    const bangSpecs = [
      { x: -0.155, y: 0.15, z: 0.185, r: 0.098 },
      { x: -0.055, y: 0.178, z: 0.215, r: 0.102 },
      { x: 0.065, y: 0.172, z: 0.21, r: 0.1 },
      { x: 0.165, y: 0.14, z: 0.18, r: 0.094 },
    ];
    bangSpecs.forEach(({ x, y, z, r }) => {
      const bang = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 14), hairMat);
      bang.scale.set(1.1, 0.84, 0.8);
      bang.position.set(x, y, z);
      bang.castShadow = true;
      headGroup.add(bang);
    });

    const longSideGeo = new THREE.CapsuleGeometry(0.068, 0.36, 10, 14);
    const leftStrand = new THREE.Mesh(longSideGeo, hairMat);
    leftStrand.position.set(-0.245, -0.14, 0.01);
    leftStrand.rotation.z = -0.06;
    leftStrand.castShadow = true;
    headGroup.add(leftStrand);

    const rightStrand = new THREE.Mesh(longSideGeo, hairMat);
    rightStrand.position.set(0.245, -0.14, 0.01);
    rightStrand.rotation.z = 0.06;
    rightStrand.castShadow = true;
    headGroup.add(rightStrand);

    const backCascade = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.36, 12, 20), hairMat);
    backCascade.scale.set(1.22, 1.0, 0.56);
    backCascade.position.set(0, -0.25, -0.22);
    backCascade.rotation.x = 0.08;
    backCascade.castShadow = true;
    backCascade.receiveShadow = true;
    headGroup.add(backCascade);

    [-0.14, 0.14].forEach((bx) => {
      const endLock = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.26, 8, 14), hairMat);
      endLock.scale.set(1.0, 1.0, 0.72);
      endLock.position.set(bx, -0.27, -0.19);
      endLock.rotation.x = 0.08;
      endLock.castShadow = true;
      headGroup.add(endLock);
    });
  }

  // ========================================================
  // 2-Segment Articulated Clay Arms + Sculpted Open Clay Hands
  // (Flattened rounded palm + inward small thumb + 4 neatly spread rounded clay fingers)
  // ========================================================
  const upperArmGeo = new THREE.CapsuleGeometry(0.055, 0.115, 8, 14);
  const elbowBallGeo = new THREE.SphereGeometry(0.052, 12, 10);
  const forearmGeo = new THREE.CapsuleGeometry(0.049, 0.095, 8, 14);

  const wristCapGeo = new THREE.SphereGeometry(0.032, 10, 8);
  const palmGeo = new THREE.SphereGeometry(0.048, 16, 12);
  const thumbGeo = new THREE.CapsuleGeometry(0.014, 0.022, 6, 10);
  const fingerIndexGeo = new THREE.CapsuleGeometry(0.0112, 0.026, 6, 10);
  const fingerMiddleGeo = new THREE.CapsuleGeometry(0.0115, 0.031, 6, 10);
  const fingerRingGeo = new THREE.CapsuleGeometry(0.0112, 0.027, 6, 10);
  const fingerPinkyGeo = new THREE.CapsuleGeometry(0.0102, 0.020, 6, 10);

  const buildOpenClayHand = (side: -1 | 1): THREE.Group => {
    // side = -1 (left arm, palm faces +X inward), side = +1 (right arm, palm faces -X inward)
    const handGroup = new THREE.Group();
    handGroup.name = side === -1 ? 'leftHand' : 'rightHand';

    // Seamless rounded wrist join
    const wristCap = new THREE.Mesh(wristCapGeo, skinMat);
    wristCap.position.set(0, -0.008, 0);
    handGroup.add(wristCap);

    // Flattened rounded clay palm
    const palm = new THREE.Mesh(palmGeo, skinMat);
    palm.scale.set(0.52, 1.0, 0.96);
    palm.position.set(0, -0.044, 0);
    palm.castShadow = true;
    palm.receiveShadow = true;
    handGroup.add(palm);

    // Cute rounded thumb angled forward (+Z) and gently inward toward palm
    const thumb = new THREE.Mesh(thumbGeo, skinMat);
    thumb.position.set(-side * 0.007, -0.042, 0.046);
    thumb.rotation.set(0.68, 0, side * 0.14);
    thumb.castShadow = true;
    handGroup.add(thumb);

    // 4 neatly spread rounded clay fingers (index -> middle -> ring -> pinky)
    const fingerSpecs = [
      { geo: fingerIndexGeo, z: 0.028, y: -0.088, rotX: 0.14 },
      { geo: fingerMiddleGeo, z: 0.009, y: -0.092, rotX: 0.04 },
      { geo: fingerRingGeo, z: -0.010, y: -0.090, rotX: -0.05 },
      { geo: fingerPinkyGeo, z: -0.028, y: -0.083, rotX: -0.15 },
    ];
    fingerSpecs.forEach(({ geo, z, y, rotX }) => {
      const finger = new THREE.Mesh(geo, skinMat);
      finger.position.set(0, y, z);
      finger.rotation.x = rotX;
      finger.castShadow = true;
      handGroup.add(finger);
    });

    return handGroup;
  };

  // Left Arm (Shoulder Pivot -> Upper Arm -> Elbow Pivot -> Forearm + Open Clay Hand)
  const leftArm = new THREE.Group();
  leftArm.name = 'leftArm';
  leftArm.position.set(LEFT_SHOULDER_BASE_X, SHOULDER_BASE_Y, SHOULDER_BASE_Z);

  const leftUpperArm = new THREE.Mesh(upperArmGeo, sleeveMat);
  leftUpperArm.position.y = -0.092;
  leftUpperArm.castShadow = true;
  leftUpperArm.receiveShadow = true;
  leftArm.add(leftUpperArm);

  const leftElbowBall = new THREE.Mesh(elbowBallGeo, sleeveMat);
  leftElbowBall.position.y = -0.185;
  leftArm.add(leftElbowBall);

  const leftElbow = new THREE.Group();
  leftElbow.name = 'leftElbow';
  leftElbow.position.set(0, -0.185, 0);
  leftArm.add(leftElbow);

  const leftForearm = new THREE.Mesh(forearmGeo, sleeveMat);
  leftForearm.position.y = -0.085;
  leftForearm.castShadow = true;
  leftForearm.receiveShadow = true;
  leftElbow.add(leftForearm);

  const leftHand = buildOpenClayHand(-1);
  leftHand.position.set(0, -0.158, 0);
  leftElbow.add(leftHand);

  torsoGroup.add(leftArm);

  // Right Arm (Shoulder Pivot -> Upper Arm -> Elbow Pivot -> Forearm + Open Clay Hand)
  const rightArm = new THREE.Group();
  rightArm.name = 'rightArm';
  rightArm.position.set(RIGHT_SHOULDER_BASE_X, SHOULDER_BASE_Y, SHOULDER_BASE_Z);

  const rightUpperArm = new THREE.Mesh(upperArmGeo, sleeveMat);
  rightUpperArm.position.y = -0.092;
  rightUpperArm.castShadow = true;
  rightUpperArm.receiveShadow = true;
  rightArm.add(rightUpperArm);

  const rightElbowBall = new THREE.Mesh(elbowBallGeo, sleeveMat);
  rightElbowBall.position.y = -0.185;
  rightArm.add(rightElbowBall);

  const rightElbow = new THREE.Group();
  rightElbow.name = 'rightElbow';
  rightElbow.position.set(0, -0.185, 0);
  rightArm.add(rightElbow);

  const rightForearm = new THREE.Mesh(forearmGeo, sleeveMat);
  rightForearm.position.y = -0.085;
  rightForearm.castShadow = true;
  rightForearm.receiveShadow = true;
  rightElbow.add(rightForearm);

  const rightHand = buildOpenClayHand(1);
  rightHand.position.set(0, -0.158, 0);
  rightElbow.add(rightHand);

  torsoGroup.add(rightArm);

  // ========================================================
  // Cozy Clay Winter Outfit Layer (Activated ONLY in 'poll-winter-snacks')
  // Modularly attached to torsoGroup, headGroup, leftElbow, and rightElbow
  // so 2-segment arms, sculpted open clay hands, 3-clap sync, hair & glasses stay 100% crisp.
  // ========================================================
  const winterCoatMat = new THREE.MeshStandardMaterial({
    color: winterSpec.coat,
    roughness: 0.86,
    metalness: 0.0,
  });
  const winterScarfMat = new THREE.MeshStandardMaterial({
    color: winterSpec.scarf,
    roughness: 0.88,
    metalness: 0.0,
  });
  const winterScarfStripeMat = new THREE.MeshStandardMaterial({
    color: winterSpec.scarfStripe,
    roughness: 0.86,
    metalness: 0.0,
  });
  const winterFurMat = new THREE.MeshStandardMaterial({
    color: winterSpec.furTrim,
    roughness: 0.92,
    metalness: 0.0,
  });
  const winterHeadMainMat = new THREE.MeshStandardMaterial({
    color: winterSpec.headwearMain,
    roughness: 0.86,
    metalness: 0.0,
  });
  const winterHeadAccentMat = new THREE.MeshStandardMaterial({
    color: winterSpec.headwearAccent,
    roughness: 0.88,
    metalness: 0.0,
  });
  const winterToggleMat = new THREE.MeshStandardMaterial({
    color: winterSpec.toggleWood,
    roughness: 0.68,
    metalness: 0.0,
  });

  // 1) Torso Winter Coat Overlay + Wooden Duffle Toggles + Fluffy Hem + Knitted Scarf
  const winterTorsoGroup = new THREE.Group();
  winterTorsoGroup.name = 'winterTorsoGroup';
  torsoGroup.add(winterTorsoGroup);

  if (type !== 'npc') {
    // Soft clay winter wool coat shell hugging torso cleanly
    const coatBody = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.203, 0.175, 10, 20),
      winterCoatMat
    );
    coatBody.scale.set(1.08, 1.0, 0.90);
    coatBody.position.y = 0.228;
    coatBody.castShadow = true;
    coatBody.receiveShadow = true;
    winterTorsoGroup.add(coatBody);

    // Cozy front duffle-coat wooden toggle buttons
    const toggleGeo = new THREE.CapsuleGeometry(0.012, 0.036, 6, 10);
    const loopGeo = new THREE.BoxGeometry(0.064, 0.012, 0.012);
    [0.295, 0.205, 0.115].forEach((ty) => {
      const loop = new THREE.Mesh(loopGeo, winterFurMat);
      loop.position.set(0, ty, 0.184);
      winterTorsoGroup.add(loop);

      const toggle = new THREE.Mesh(toggleGeo, winterToggleMat);
      toggle.rotation.z = Math.PI / 2;
      toggle.position.set(0, ty, 0.193);
      winterTorsoGroup.add(toggle);
    });

    // Fluffy winter trim along coat hem (matches dress skirt hem for female_3)
    if (spec.outfitKind === 'lavenderDress') {
      const coatSkirtHem = new THREE.Mesh(
        new THREE.TorusGeometry(0.252, 0.034, 10, 24),
        winterFurMat
      );
      coatSkirtHem.rotation.x = Math.PI / 2;
      coatSkirtHem.scale.set(1.04, 0.9, 1.0);
      coatSkirtHem.position.y = -0.135;
      winterTorsoGroup.add(coatSkirtHem);
    } else {
      const coatHem = new THREE.Mesh(
        new THREE.TorusGeometry(0.194, 0.038, 10, 22),
        winterFurMat
      );
      coatHem.rotation.x = Math.PI / 2;
      coatHem.scale.set(1.07, 0.88, 1.0);
      coatHem.position.y = 0.045;
      winterTorsoGroup.add(coatHem);
    }
  }

  // Knitted neck scarf wrap (sits snugly below chin, never clips head or blush)
  const scarfWrap = new THREE.Mesh(
    new THREE.TorusGeometry(0.146, 0.048, 12, 24),
    winterScarfMat
  );
  scarfWrap.rotation.x = Math.PI / 2;
  scarfWrap.scale.set(1.08, 1.0, 0.94);
  scarfWrap.position.set(0, 0.448, 0.008);
  scarfWrap.castShadow = true;
  winterTorsoGroup.add(scarfWrap);

  // Accent knit stripe around neck scarf
  const scarfAccentRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.156, 0.016, 8, 22),
    winterScarfStripeMat
  );
  scarfAccentRing.rotation.x = Math.PI / 2;
  scarfAccentRing.scale.set(1.08, 1.0, 0.94);
  scarfAccentRing.position.set(0, 0.445, 0.01);
  winterTorsoGroup.add(scarfAccentRing);

  // Draped front scarf tail with cute stripe & fringe tassels
  const scarfTailGroup = new THREE.Group();
  scarfTailGroup.position.set(0.075, 0.305, 0.186);
  scarfTailGroup.rotation.set(-0.08, 0.14, -0.14);

  const scarfTail = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.044, 0.135, 8, 14),
    winterScarfMat
  );
  scarfTail.scale.set(1.12, 1.0, 0.44);
  scarfTail.castShadow = true;
  scarfTailGroup.add(scarfTail);

  const tailStripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.095, 0.022, 0.042),
    winterScarfStripeMat
  );
  tailStripe.position.set(0, -0.042, 0.002);
  scarfTailGroup.add(tailStripe);

  [-0.03, 0, 0.03].forEach((fx) => {
    const tassel = new THREE.Mesh(
      new THREE.SphereGeometry(0.013, 8, 6),
      winterScarfStripeMat
    );
    tassel.position.set(fx, -0.112, 0);
    scarfTailGroup.add(tassel);
  });
  winterTorsoGroup.add(scarfTailGroup);

  // 2) Fluffy Winter Wrist Cuffs (cleanly above open clay hands so fingers & 3-clap stay 100% clear)
  const wristCuffGeo = new THREE.TorusGeometry(0.052, 0.022, 10, 18);
  const leftWinterCuff = new THREE.Mesh(wristCuffGeo, winterFurMat);
  leftWinterCuff.rotation.x = Math.PI / 2;
  leftWinterCuff.position.set(0, -0.132, 0);
  leftElbow.add(leftWinterCuff);

  const rightWinterCuff = new THREE.Mesh(wristCuffGeo, winterFurMat);
  rightWinterCuff.rotation.x = Math.PI / 2;
  rightWinterCuff.position.set(0, -0.132, 0);
  rightElbow.add(rightWinterCuff);

  // 3) Hairstyle-Tailored Winter Headwear (Beanie / Beret / Earmuffs — zero hair or glasses clipping)
  const winterHeadGroup = new THREE.Group();
  winterHeadGroup.name = 'winterHeadGroup';
  headGroup.add(winterHeadGroup);

  if (winterSpec.headwearKind === 'beanie') {
    const beanieGroup = new THREE.Group();
    beanieGroup.position.set(0, 0.195, -0.028);
    beanieGroup.rotation.x = -0.15;

    // Ribbed folded cuff (clears forehead bangs & male_3 glasses)
    const cuff = new THREE.Mesh(
      new THREE.TorusGeometry(0.288, 0.056, 12, 26),
      winterHeadAccentMat
    );
    cuff.rotation.x = Math.PI / 2;
    cuff.scale.set(1.06, 1.04, 1.0);
    cuff.castShadow = true;
    beanieGroup.add(cuff);

    // Rounded knit beanie dome
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.296, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.6),
      winterHeadMainMat
    );
    dome.scale.set(1.04, 0.94, 1.03);
    dome.position.y = -0.015;
    dome.castShadow = true;
    beanieGroup.add(dome);

    // Cute fluffy pom-pom topper
    const pom = new THREE.Mesh(
      new THREE.SphereGeometry(0.088, 16, 12),
      winterHeadAccentMat
    );
    pom.position.set(0, 0.285, -0.01);
    pom.castShadow = true;
    beanieGroup.add(pom);

    winterHeadGroup.add(beanieGroup);
  } else if (winterSpec.headwearKind === 'beret') {
    const beretGroup = new THREE.Group();
    beretGroup.position.set(-0.015, 0.235, -0.032);
    beretGroup.rotation.set(-0.14, 0, 0.16);

    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.276, 0.04, 10, 24),
      winterHeadMainMat
    );
    band.rotation.x = Math.PI / 2;
    band.scale.set(1.04, 1.02, 1.0);
    beretGroup.add(band);

    const beretCrown = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 22, 16),
      winterHeadMainMat
    );
    beretCrown.scale.set(1.12, 0.44, 1.08);
    beretCrown.position.set(-0.02, 0.095, -0.01);
    beretCrown.castShadow = true;
    beretGroup.add(beretCrown);

    const beretPom = new THREE.Mesh(
      new THREE.SphereGeometry(0.068, 14, 12),
      winterHeadAccentMat
    );
    beretPom.position.set(-0.035, 0.235, -0.015);
    beretPom.castShadow = true;
    beretGroup.add(beretPom);

    winterHeadGroup.add(beretGroup);
  } else if (winterSpec.headwearKind === 'earmuffs') {
    // Curved headband spanning cleanly over crown (100% clear of female_2's low bun!)
    const headband = new THREE.Mesh(
      new THREE.TorusGeometry(0.328, 0.028, 10, 26, Math.PI),
      winterHeadAccentMat
    );
    headband.position.set(0, 0.055, -0.012);
    headband.castShadow = true;
    winterHeadGroup.add(headband);

    // Big plush fluffy clay ear muffs over both ears
    const muffGeo = new THREE.SphereGeometry(0.114, 16, 14);
    const hubGeo = new THREE.SphereGeometry(0.052, 12, 10);
    [-1, 1].forEach((side) => {
      const muff = new THREE.Mesh(muffGeo, winterHeadMainMat);
      muff.scale.set(0.68, 1.04, 1.04);
      muff.position.set(side * 0.328, -0.01, -0.012);
      muff.castShadow = true;
      winterHeadGroup.add(muff);

      const hub = new THREE.Mesh(hubGeo, winterHeadAccentMat);
      hub.scale.set(0.55, 1.0, 1.0);
      hub.position.set(side * 0.378, -0.01, -0.012);
      winterHeadGroup.add(hub);
    });
  }

  // ========================================================
  // Cinema Red Carpet Premiere Dress-Code Layer (Activated when theme === 'cinema')
  // Tailored Tuxedos & Bow Ties (male_1..3), Flared Bell-Volume Evening Gowns & Jewelry (female_1..3),
  // and Premiere Concierge Uniform (npc). Zero leg-through-skirt or hand/clap clipping!
  // ========================================================
  const cinemaTorsoGroup = new THREE.Group();
  cinemaTorsoGroup.name = 'cinemaTorsoGroup';
  torsoGroup.add(cinemaTorsoGroup);

  const cinemaHeadGroup = new THREE.Group();
  cinemaHeadGroup.name = 'cinemaHeadGroup';
  headGroup.add(cinemaHeadGroup);

  const leftCinemaUpperArmGroup = new THREE.Group();
  leftCinemaUpperArmGroup.name = 'leftCinemaUpperArmGroup';
  leftArm.add(leftCinemaUpperArmGroup);

  const rightCinemaUpperArmGroup = new THREE.Group();
  rightCinemaUpperArmGroup.name = 'rightCinemaUpperArmGroup';
  rightArm.add(rightCinemaUpperArmGroup);

  const leftCinemaCuffGroup = new THREE.Group();
  leftCinemaCuffGroup.name = 'leftCinemaCuffGroup';
  leftElbow.add(leftCinemaCuffGroup);

  const rightCinemaCuffGroup = new THREE.Group();
  rightCinemaCuffGroup.name = 'rightCinemaCuffGroup';
  rightElbow.add(rightCinemaCuffGroup);

  const crispWhiteShirtMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.68,
    metalness: 0.02,
  });
  const champagneGoldMetalMat = new THREE.MeshStandardMaterial({
    color: 0xf3ca5c,
    roughness: 0.28,
    metalness: 0.42,
  });
  const pearlLustreMat = new THREE.MeshStandardMaterial({
    color: 0xfffdf8,
    roughness: 0.2,
    metalness: 0.14,
  });
  const silverCrystalMat = new THREE.MeshStandardMaterial({
    color: 0xf4f9ff,
    roughness: 0.16,
    metalness: 0.42,
  });

  const buildClayBowTie = (bowColor: number, isMetallic = false): THREE.Group => {
    const bowGroup = new THREE.Group();
    const bowMat = new THREE.MeshStandardMaterial({
      color: bowColor,
      roughness: isMetallic ? 0.3 : 0.44,
      metalness: isMetallic ? 0.34 : 0.08,
    });

    // Plump center silk knot
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.021, 12, 10), bowMat);
    knot.scale.set(0.92, 0.9, 0.8);
    knot.castShadow = true;
    bowGroup.add(knot);

    // Sculpted left & right flared butterfly bow wings
    const wingGeo = new THREE.ConeGeometry(0.036, 0.068, 12);
    [-1, 1].forEach((side) => {
      const wing = new THREE.Mesh(wingGeo, bowMat);
      wing.rotation.z = side * (Math.PI / 2);
      wing.scale.set(1.0, 1.0, 0.56);
      wing.position.set(side * 0.038, 0, -0.002);
      wing.castShadow = true;
      bowGroup.add(wing);

      const outerLobe = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), bowMat);
      outerLobe.scale.set(0.68, 1.22, 0.52);
      outerLobe.position.set(side * 0.062, 0, 0);
      outerLobe.castShadow = true;
      bowGroup.add(outerLobe);
    });

    return bowGroup;
  };

  if (cinemaSpec.kind === 'tuxedo' || cinemaSpec.kind === 'usher') {
    const lapelMat = new THREE.MeshStandardMaterial({
      color: cinemaSpec.lapelOrTrim,
      roughness: 0.28,
      metalness: 0.16,
    });

    // 1) Brilliant White Dress Shirt V-Bib & Wing-Tip Collar
    const shirtBib = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.076, 0.175, 8, 14),
      crispWhiteShirtMat
    );
    shirtBib.scale.set(1.04, 1.0, 0.36);
    shirtBib.position.set(0, 0.312, 0.156);
    shirtBib.castShadow = true;
    cinemaTorsoGroup.add(shirtBib);

    const collarWingGeo = new THREE.BoxGeometry(0.056, 0.038, 0.018);
    [-1, 1].forEach((side) => {
      const wing = new THREE.Mesh(collarWingGeo, crispWhiteShirtMat);
      wing.position.set(side * 0.044, 0.456, 0.118);
      wing.rotation.set(-0.25, side * -0.34, side * -0.24);
      cinemaTorsoGroup.add(wing);
    });

    // Tiny dress shirt studs down center placket
    const studMat = new THREE.MeshStandardMaterial({
      color: type === 'male_3' || type === 'npc' ? 0xf3ca5c : 0x1a1c24,
      roughness: 0.28,
      metalness: 0.35,
    });
    const studGeo = new THREE.SphereGeometry(0.0105, 8, 8);
    [0.355, 0.295, 0.235].forEach((sy) => {
      const stud = new THREE.Mesh(studGeo, studMat);
      stud.scale.set(1, 1, 0.55);
      stud.position.set(0, sy, 0.181);
      cinemaTorsoGroup.add(stud);
    });

    // 2) Sculpted Satin V-Neck Tuxedo Lapels + Waist Closure Button + Tailored Jacket Hem
    const lapelGeo = new THREE.CapsuleGeometry(0.025, 0.21, 8, 12);
    [-1, 1].forEach((side) => {
      const lapel = new THREE.Mesh(lapelGeo, lapelMat);
      lapel.scale.set(1.12, 1.0, 0.52);
      lapel.position.set(side * 0.064, 0.305, 0.162);
      lapel.rotation.set(-0.14, side * 0.18, side * -0.32);
      lapel.castShadow = true;
      cinemaTorsoGroup.add(lapel);
    });

    const waistBtn = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), lapelMat);
    waistBtn.scale.set(1, 1, 0.55);
    waistBtn.position.set(0, 0.165, 0.178);
    cinemaTorsoGroup.add(waistBtn);

    const tuxHem = new THREE.Mesh(new THREE.TorusGeometry(0.184, 0.026, 10, 22), topMat);
    tuxHem.rotation.x = Math.PI / 2;
    tuxHem.scale.set(1.07, 0.87, 1.0);
    tuxHem.position.y = 0.045;
    cinemaTorsoGroup.add(tuxHem);

    // 3) 3D Sculpted Bow Tie (Crimson for male_1, Jet Black for male_2, Champagne Gold for male_3 & npc)
    const isGoldBow = type === 'male_3' || type === 'npc';
    const bowTie = buildClayBowTie(cinemaSpec.bowTieOrSash, isGoldBow);
    bowTie.position.set(0, 0.436, 0.158);
    bowTie.rotation.x = -0.08;
    cinemaTorsoGroup.add(bowTie);

    // 4) Crisp White Shirt Cuffs + Gold Cufflinks (cleanly above hands so 3-clap palms stay 100% clear)
    const shirtCuffGeo = new THREE.TorusGeometry(0.047, 0.011, 8, 18);
    const cuffStudGeo = new THREE.SphereGeometry(0.01, 8, 8);
    [
      { grp: leftCinemaCuffGroup, side: -1 },
      { grp: rightCinemaCuffGroup, side: 1 },
    ].forEach(({ grp, side }) => {
      const cuff = new THREE.Mesh(shirtCuffGeo, crispWhiteShirtMat);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.set(0, -0.132, 0);
      grp.add(cuff);

      const link = new THREE.Mesh(cuffStudGeo, champagneGoldMetalMat);
      link.position.set(side * 0.052, -0.132, 0.008);
      grp.add(link);
    });

    // 5) Character-Specific Premiere Accents
    if (type === 'male_1') {
      // Crisp White Folded Pocket Square on anatomical left breast pocket (+X)
      const welt = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.012, 0.014), lapelMat);
      welt.position.set(0.092, 0.305, 0.166);
      welt.rotation.z = -0.06;
      cinemaTorsoGroup.add(welt);

      const peakGeo = new THREE.ConeGeometry(0.022, 0.038, 4);
      const peak1 = new THREE.Mesh(peakGeo, crispWhiteShirtMat);
      peak1.scale.set(1.0, 1.0, 0.35);
      peak1.position.set(0.082, 0.326, 0.165);
      peak1.rotation.z = 0.16;
      cinemaTorsoGroup.add(peak1);

      const peak2 = new THREE.Mesh(peakGeo, crispWhiteShirtMat);
      peak2.scale.set(0.88, 0.88, 0.35);
      peak2.position.set(0.103, 0.323, 0.164);
      peak2.rotation.z = -0.18;
      cinemaTorsoGroup.add(peak2);
    } else if (type === 'male_2') {
      // Champagne-Gold Mini Boutonnière (chest corsage floret) on anatomical left lapel/chest (+X)
      const corsageGroup = new THREE.Group();
      corsageGroup.position.set(0.088, 0.324, 0.172);
      corsageGroup.rotation.set(0.15, -0.2, -0.15);

      const roseCenter = new THREE.Mesh(
        new THREE.SphereGeometry(0.019, 12, 10),
        champagneGoldMetalMat
      );
      corsageGroup.add(roseCenter);

      [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].forEach((ang) => {
        const petal = new THREE.Mesh(
          new THREE.SphereGeometry(0.013, 10, 8),
          champagneGoldMetalMat
        );
        petal.scale.set(1.1, 0.8, 0.65);
        petal.position.set(Math.cos(ang) * 0.015, Math.sin(ang) * 0.015, -0.003);
        corsageGroup.add(petal);
      });

      const pearlPip = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 8), pearlLustreMat);
      pearlPip.position.set(0, 0, 0.016);
      corsageGroup.add(pearlPip);

      const pinStem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0035, 0.0035, 0.038, 6),
        champagneGoldMetalMat
      );
      pinStem.position.set(0.004, -0.025, -0.003);
      pinStem.rotation.z = 0.22;
      corsageGroup.add(pinStem);

      cinemaTorsoGroup.add(corsageGroup);
    } else if (type === 'male_3') {
      // Pleated Burgundy Silk Cummerbund around waist
      const cummerbundMat = new THREE.MeshStandardMaterial({
        color: cinemaSpec.secondaryTrim,
        roughness: 0.44,
        metalness: 0.08,
      });
      [0.068, 0.095, 0.122].forEach((cy, idx) => {
        const pleat = new THREE.Mesh(
          new THREE.TorusGeometry(0.187 + idx * 0.001, 0.018, 10, 24),
          cummerbundMat
        );
        pleat.rotation.x = Math.PI / 2;
        pleat.scale.set(1.07, 0.88, 1.0);
        pleat.position.y = cy;
        pleat.castShadow = true;
        cinemaTorsoGroup.add(pleat);
      });

      // Subtle champagne-gold pocket edge peek
      const goldWelt = new THREE.Mesh(
        new THREE.BoxGeometry(0.052, 0.011, 0.014),
        champagneGoldMetalMat
      );
      goldWelt.position.set(0.092, 0.31, 0.165);
      goldWelt.rotation.z = -0.05;
      cinemaTorsoGroup.add(goldWelt);
    } else if (type === 'npc') {
      // Premiere VIP Concierge Gold Lapel Pin
      const vipBadge = new THREE.Mesh(
        new THREE.BoxGeometry(0.072, 0.042, 0.016),
        champagneGoldMetalMat
      );
      vipBadge.position.set(0.088, 0.29, 0.172);
      cinemaTorsoGroup.add(vipBadge);
    }
  } else if (cinemaSpec.kind === 'gown') {
    // ========================================================
    // Clay Bell-Shaped Flared A-Line Evening Gown (female_1, female_2, female_3)
    // Bottom-to-top LatheGeometry points ensure outward front normals + wide bell clearance
    // so swinging legs (0.58 rad walk / 0.42 rad jump) NEVER poke through the dress!
    // ========================================================
    const gownMat = new THREE.MeshStandardMaterial({
      color: cinemaSpec.top,
      roughness: cinemaSpec.topRoughness,
      metalness: cinemaSpec.topMetalness,
      side: THREE.DoubleSide,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: cinemaSpec.lapelOrTrim,
      roughness: 0.48,
      metalness: 0.08,
    });
    const sashMat = new THREE.MeshStandardMaterial({
      color: cinemaSpec.bowTieOrSash,
      roughness: type === 'female_2' ? 0.44 : 0.32,
      metalness: type === 'female_2' ? 0.1 : 0.32,
    });

    const bellPoints = [
      new THREE.Vector2(0.342, -0.35),
      new THREE.Vector2(0.366, -0.342),
      new THREE.Vector2(0.356, -0.315),
      new THREE.Vector2(0.332, -0.25),
      new THREE.Vector2(0.296, -0.17),
      new THREE.Vector2(0.262, -0.09),
      new THREE.Vector2(0.232, -0.01),
      new THREE.Vector2(0.214, 0.06),
      new THREE.Vector2(0.198, 0.13),
    ];
    const bellSkirtGeo = new THREE.LatheGeometry(bellPoints, 28);
    const bellSkirtMesh = new THREE.Mesh(bellSkirtGeo, gownMat);
    bellSkirtMesh.scale.set(1.03, 1.0, 0.96);
    bellSkirtMesh.castShadow = true;
    bellSkirtMesh.receiveShadow = true;
    cinemaTorsoGroup.add(bellSkirtMesh);

    // Rolled clay silk hem border at bottom of bell skirt
    const gownHem = new THREE.Mesh(new THREE.TorusGeometry(0.358, 0.022, 10, 28), trimMat);
    gownHem.rotation.x = Math.PI / 2;
    gownHem.scale.set(1.03, 0.96, 1.0);
    gownHem.position.y = -0.342;
    gownHem.castShadow = true;
    cinemaTorsoGroup.add(gownHem);

    // Open evening-gown neckline skin decolletage insert so collarbone jewelry pops warmly
    const necklineSkin = new THREE.Mesh(new THREE.SphereGeometry(0.092, 14, 12), skinMat);
    necklineSkin.scale.set(1.22, 0.68, 0.56);
    necklineSkin.position.set(0, 0.435, 0.112);
    cinemaTorsoGroup.add(necklineSkin);

    // Waist Sash / Belt common base
    const waistSash = new THREE.Mesh(new THREE.TorusGeometry(0.194, 0.023, 10, 24), sashMat);
    waistSash.rotation.x = Math.PI / 2;
    waistSash.scale.set(1.07, 0.89, 1.0);
    waistSash.position.y = 0.128;
    waistSash.castShadow = true;
    cinemaTorsoGroup.add(waistSash);

    if (type === 'female_1') {
      // 4) female_1: Champagne Gold & Cream Silk A-Line Gown + Mini Pearl Necklace + Bob Gold/Pearl Hairpin
      // Cream silk sweetheart bodice trim & second cream silk hem layer
      const sweetheartTrim = new THREE.Mesh(
        new THREE.TorusGeometry(0.128, 0.018, 10, 22, Math.PI),
        trimMat
      );
      sweetheartTrim.rotation.set(Math.PI * 0.62, 0, 0);
      sweetheartTrim.scale.set(1.12, 0.72, 1.0);
      sweetheartTrim.position.set(0, 0.392, 0.082);
      cinemaTorsoGroup.add(sweetheartTrim);

      const secondCreamRuffle = new THREE.Mesh(
        new THREE.TorusGeometry(0.344, 0.015, 8, 28),
        champagneGoldMetalMat
      );
      secondCreamRuffle.rotation.x = Math.PI / 2;
      secondCreamRuffle.scale.set(1.03, 0.96, 1.0);
      secondCreamRuffle.position.y = -0.312;
      cinemaTorsoGroup.add(secondCreamRuffle);

      // Delicate champagne-gold silk cap-sleeve puffs on upper shoulders
      const capGeo = new THREE.SphereGeometry(0.068, 14, 12);
      [leftCinemaUpperArmGroup, rightCinemaUpperArmGroup].forEach((armGrp) => {
        const cap = new THREE.Mesh(capGeo, gownMat);
        cap.scale.set(1.04, 0.78, 1.04);
        cap.position.set(0, -0.024, 0);
        cap.castShadow = true;
        armGrp.add(cap);
      });

      // Mini Pearl Necklace around neckline (9 lustrous cream pearls)
      const pearlGeo = new THREE.SphereGeometry(0.0145, 10, 8);
      for (let i = -4; i <= 4; i++) {
        const ang = (i / 4) * 0.95;
        const pearl = new THREE.Mesh(pearlGeo, pearlLustreMat);
        pearl.position.set(
          Math.sin(ang) * 0.098,
          0.456 - Math.cos(ang) * 0.032,
          0.042 + Math.cos(ang) * 0.102
        );
        cinemaTorsoGroup.add(pearl);
      }

      // Gold & Pearl Hairpin on her bob hair
      const hairpinGroup = new THREE.Group();
      hairpinGroup.position.set(0.228, 0.088, 0.162);
      hairpinGroup.rotation.set(0.16, 0.58, -0.26);

      const goldBar = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.011, 0.056, 6, 10),
        champagneGoldMetalMat
      );
      goldBar.rotation.z = Math.PI / 2;
      hairpinGroup.add(goldBar);

      [-0.016, 0.016].forEach((px) => {
        const pinPearl = new THREE.Mesh(
          new THREE.SphereGeometry(0.016, 10, 8),
          pearlLustreMat
        );
        pinPearl.position.set(px, 0.003, 0.012);
        hairpinGroup.add(pinPearl);
      });
      cinemaHeadGroup.add(hairpinGroup);
    } else if (type === 'female_2') {
      // 5) female_2: Royal Emerald Velvet Gown + White/Silver Crystal Necklace + Silver-Gold Mini Tiara
      // Emerald velvet flutter shoulder straps
      const strapGeo = new THREE.SphereGeometry(0.066, 14, 12);
      [leftCinemaUpperArmGroup, rightCinemaUpperArmGroup].forEach((armGrp) => {
        const strap = new THREE.Mesh(strapGeo, gownMat);
        strap.scale.set(1.02, 0.72, 1.02);
        strap.position.set(0, -0.022, 0);
        strap.castShadow = true;
        armGrp.add(strap);
      });

      // Silver crystal brooch on front emerald waist ribbon
      const waistGem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.026, 0),
        silverCrystalMat
      );
      waistGem.scale.set(1.1, 1.25, 0.6);
      waistGem.position.set(0, 0.128, 0.195);
      cinemaTorsoGroup.add(waistGem);

      // White/Silver Crystal Necklace + Faceted Center Drop
      const crystalPipGeo = new THREE.OctahedronGeometry(0.015, 0);
      for (let i = -4; i <= 4; i++) {
        const ang = (i / 4) * 0.95;
        const pip = new THREE.Mesh(crystalPipGeo, silverCrystalMat);
        pip.position.set(
          Math.sin(ang) * 0.098,
          0.456 - Math.cos(ang) * 0.032,
          0.042 + Math.cos(ang) * 0.102
        );
        cinemaTorsoGroup.add(pip);
      }
      const centerDrop = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.024, 0),
        silverCrystalMat
      );
      centerDrop.scale.set(0.85, 1.25, 0.65);
      centerDrop.position.set(0, 0.402, 0.15);
      cinemaTorsoGroup.add(centerDrop);

      // Cute Miniature Silver & Gold Tiara / Hair Corsage perched cleanly atop crown (forward of low bun!)
      const tiaraGroup = new THREE.Group();
      tiaraGroup.position.set(0, 0.286, 0.052);
      tiaraGroup.rotation.x = -0.16;

      const tiaraBand = new THREE.Mesh(
        new THREE.TorusGeometry(0.132, 0.014, 10, 24, Math.PI),
        silverCrystalMat
      );
      tiaraBand.rotation.set(Math.PI * 0.36, 0, 0);
      tiaraGroup.add(tiaraBand);

      // Center gold & crystal tiara spire + 2 side spires
      const centerSpire = new THREE.Mesh(
        new THREE.ConeGeometry(0.026, 0.072, 6),
        champagneGoldMetalMat
      );
      centerSpire.position.set(0, 0.052, 0.108);
      centerSpire.rotation.x = 0.18;
      tiaraGroup.add(centerSpire);

      const topJewel = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.018, 0),
        silverCrystalMat
      );
      topJewel.position.set(0, 0.09, 0.116);
      tiaraGroup.add(topJewel);

      [-1, 1].forEach((side) => {
        const sideSpire = new THREE.Mesh(
          new THREE.ConeGeometry(0.019, 0.048, 6),
          silverCrystalMat
        );
        sideSpire.position.set(side * 0.062, 0.036, 0.092);
        sideSpire.rotation.set(0.16, 0, side * -0.22);
        tiaraGroup.add(sideSpire);

        const sideGoldPip = new THREE.Mesh(
          new THREE.SphereGeometry(0.012, 8, 8),
          champagneGoldMetalMat
        );
        sideGoldPip.position.set(side * 0.068, 0.062, 0.097);
        tiaraGroup.add(sideGoldPip);
      });

      cinemaHeadGroup.add(tiaraGroup);
    } else if (type === 'female_3') {
      // 6) female_3: Rose Pink Silk Premiere Gown + Shoulder Shawl + Waist Gold Ribbon Belt + Pearl Pendant Necklace
      // Draped Soft Blush-Rose Silk Shoulder Shawl / Capelet
      const shawlCollar = new THREE.Mesh(
        new THREE.TorusGeometry(0.168, 0.042, 12, 26),
        trimMat
      );
      shawlCollar.rotation.x = Math.PI / 2 + 0.12;
      shawlCollar.scale.set(1.16, 0.92, 1.0);
      shawlCollar.position.set(0, 0.388, 0.014);
      shawlCollar.castShadow = true;
      cinemaTorsoGroup.add(shawlCollar);

      // Soft shawl drape caps over upper arms so arm swings & claps blend seamlessly
      const shawlCapGeo = new THREE.SphereGeometry(0.072, 14, 12);
      [leftCinemaUpperArmGroup, rightCinemaUpperArmGroup].forEach((armGrp) => {
        const shawlCap = new THREE.Mesh(shawlCapGeo, trimMat);
        shawlCap.scale.set(1.06, 0.92, 1.06);
        shawlCap.position.set(0, -0.035, 0);
        shawlCap.castShadow = true;
        armGrp.add(shawlCap);
      });

      // 3D Sculpted Gold Ribbon Bow on front waist belt + dainty gold ribbon tails
      const waistGoldBow = buildClayBowTie(cinemaSpec.bowTieOrSash, true);
      waistGoldBow.scale.setScalar(0.95);
      waistGoldBow.position.set(0, 0.128, 0.194);
      cinemaTorsoGroup.add(waistGoldBow);

      [-1, 1].forEach((side) => {
        const tail = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.013, 0.068, 6, 10),
          champagneGoldMetalMat
        );
        tail.scale.set(1.1, 1.0, 0.45);
        tail.position.set(side * 0.026, 0.072, 0.198);
        tail.rotation.set(-0.12, 0, side * -0.26);
        cinemaTorsoGroup.add(tail);
      });

      // Gold Chain + Luminous Pearl Pendant Necklace
      const chainArc = new THREE.Mesh(
        new THREE.TorusGeometry(0.098, 0.0065, 8, 22),
        champagneGoldMetalMat
      );
      chainArc.rotation.x = Math.PI / 2 + 0.24;
      chainArc.position.set(0, 0.452, 0.032);
      cinemaTorsoGroup.add(chainArc);

      const pendantBail = new THREE.Mesh(
        new THREE.SphereGeometry(0.01, 8, 8),
        champagneGoldMetalMat
      );
      pendantBail.position.set(0, 0.438, 0.136);
      cinemaTorsoGroup.add(pendantBail);

      const pearlPendant = new THREE.Mesh(
        new THREE.SphereGeometry(0.021, 12, 10),
        pearlLustreMat
      );
      pearlPendant.scale.set(0.94, 1.16, 0.94);
      pearlPendant.position.set(0, 0.418, 0.144);
      cinemaTorsoGroup.add(pearlPendant);
    }
  }

  let activeOutfitTheme: AvatarOutfitTheme = 'default';

  const setOutfitTheme = (nextTheme: AvatarOutfitTheme) => {
    activeOutfitTheme = nextTheme;
    const isWinter = nextTheme === 'winter';
    const isCinema = nextTheme === 'cinema';

    // 1) Toggle seasonal / premiere mesh layers cleanly
    defaultOutfitDetailsGroup.visible = !isCinema;

    winterTorsoGroup.visible = isWinter;
    winterHeadGroup.visible = isWinter;
    leftWinterCuff.visible = isWinter;
    rightWinterCuff.visible = isWinter;

    cinemaTorsoGroup.visible = isCinema;
    cinemaHeadGroup.visible = isCinema;
    leftCinemaUpperArmGroup.visible = isCinema;
    rightCinemaUpperArmGroup.visible = isCinema;
    leftCinemaCuffGroup.visible = isCinema;
    rightCinemaCuffGroup.visible = isCinema;

    // 2) Update base garment PBR materials (restores 100% original clay palette when !isCinema)
    if (isCinema) {
      topMat.color.setHex(cinemaSpec.top);
      topMat.roughness = cinemaSpec.topRoughness;
      topMat.metalness = cinemaSpec.topMetalness;

      sleeveMat.color.setHex(cinemaSpec.sleeves);
      sleeveMat.roughness = cinemaSpec.sleeveRoughness;
      sleeveMat.metalness = cinemaSpec.sleeveMetalness;

      pantsMat.color.setHex(cinemaSpec.pants);
      pantsMat.roughness = cinemaSpec.pantsRoughness;
      pantsMat.metalness = 0.0;

      shoeMat.color.setHex(cinemaSpec.shoes);
      shoeMat.roughness = cinemaSpec.shoeRoughness;
      shoeMat.metalness = cinemaSpec.shoeMetalness;

      accentMat.color.setHex(cinemaSpec.accent);
      pelvisMesh.material = cinemaSpec.kind === 'gown' ? topMat : pantsMat;
    } else {
      topMat.color.setHex(spec.top);
      topMat.roughness = 0.82;
      topMat.metalness = 0.0;

      sleeveMat.color.setHex(spec.sleeves);
      sleeveMat.roughness = 0.82;
      sleeveMat.metalness = 0.0;

      collarMat.color.setHex(spec.collar);
      collarMat.roughness = 0.84;
      collarMat.metalness = 0.0;

      pantsMat.color.setHex(spec.pants);
      pantsMat.roughness = 0.82;
      pantsMat.metalness = 0.0;

      shoeMat.color.setHex(spec.shoes);
      shoeMat.roughness = 0.72;
      shoeMat.metalness = 0.0;

      accentMat.color.setHex(spec.accent);
      pelvisMesh.material = spec.outfitKind === 'lavenderDress' ? topMat : pantsMat;
    }
  };

  const setWinterTheme = (enabled: boolean) => {
    if (enabled) {
      setOutfitTheme('winter');
    } else if (activeOutfitTheme === 'winter') {
      setOutfitTheme('default');
    }
  };

  setOutfitTheme(resolvedInitialTheme);

  // ========================================================
  // Pre-Allocated Micro 3D Pastel Particle Pool (Clap Sparkles/Rings & Jump Confetti)
  // Zero per-frame GPU/GC allocations!
  // ========================================================
  const fxGroup = new THREE.Group();
  group.add(fxGroup);

  const sparkGeo = new THREE.OctahedronGeometry(0.036, 0);
  const ringFxGeo = new THREE.TorusGeometry(0.06, 0.012, 8, 18);
  const particles: MicroParticle[] = [];

  for (let i = 0; i < 14; i++) {
    const isRing = i < 2;
    const mat = new THREE.MeshBasicMaterial({
      color: PASTEL_FX_COLORS[i % PASTEL_FX_COLORS.length],
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(isRing ? ringFxGeo : sparkGeo, mat);
    mesh.visible = false;
    fxGroup.add(mesh);
    particles.push({
      mesh,
      mat,
      active: false,
      isRing,
      age: 0,
      life: 0.45,
      vx: 0,
      vy: 0,
      vz: 0,
      gravity: 0,
      spinX: 0,
      spinY: 0,
      baseScale: 1,
    });
  }

  let ringCursor = 0;
  let sparkCursor = 2;

  const spawnClapSparkleBurst = () => {
    // 1 subtle expanding pastel ring at chest-front midpoint where hands meet
    const ringP = particles[ringCursor];
    ringCursor = (ringCursor + 1) % 2;
    ringP.active = true;
    ringP.age = 0;
    ringP.life = 0.28;
    ringP.vx = 0;
    ringP.vy = 0.08;
    ringP.vz = 0.04;
    ringP.gravity = 0;
    ringP.spinX = 0;
    ringP.spinY = 0;
    ringP.baseScale = 0.7;
    ringP.mat.color.setHex(PASTEL_FX_COLORS[Math.floor(Math.random() * PASTEL_FX_COLORS.length)]);
    ringP.mat.opacity = 0.85;
    ringP.mesh.position.set(0, 0.91, 0.305);
    ringP.mesh.rotation.set(0, 0, 0);
    ringP.mesh.scale.setScalar(0.5);
    ringP.mesh.visible = true;

    // 3 cute pastel sparkle pips popping from between hands
    for (let k = 0; k < 3; k++) {
      const p = particles[sparkCursor];
      sparkCursor = 2 + ((sparkCursor - 2 + 1) % 12);
      const angle = (k / 3) * Math.PI * 2 + Math.random() * 0.6;
      const spd = 0.55 + Math.random() * 0.35;
      p.active = true;
      p.age = 0;
      p.life = 0.34 + Math.random() * 0.1;
      p.vx = Math.cos(angle) * spd;
      p.vy = 0.35 + Math.abs(Math.sin(angle)) * 0.45;
      p.vz = 0.22 + Math.random() * 0.25;
      p.gravity = -1.6;
      p.spinX = (Math.random() - 0.5) * 10;
      p.spinY = (Math.random() - 0.5) * 10;
      p.baseScale = 0.72 + Math.random() * 0.32;
      p.mat.color.setHex(PASTEL_FX_COLORS[(sparkCursor + k) % PASTEL_FX_COLORS.length]);
      p.mat.opacity = 0.95;
      p.mesh.position.set((Math.random() - 0.5) * 0.04, 0.91, 0.295);
      p.mesh.scale.setScalar(p.baseScale);
      p.mesh.visible = true;
    }
  };

  const spawnJumpConfettiBurst = (originY: number) => {
    for (let k = 0; k < 7; k++) {
      const p = particles[sparkCursor];
      sparkCursor = 2 + ((sparkCursor - 2 + 1) % 12);
      const angle = (k / 7) * Math.PI * 2 + Math.random() * 0.35;
      const radSpd = 0.85 + Math.random() * 0.55;
      p.active = true;
      p.age = 0;
      p.life = 0.62 + Math.random() * 0.22;
      p.vx = Math.cos(angle) * radSpd;
      p.vy = 0.65 + Math.random() * 0.55;
      p.vz = Math.sin(angle) * radSpd;
      p.gravity = -2.1;
      p.spinX = (Math.random() - 0.5) * 12;
      p.spinY = (Math.random() - 0.5) * 12;
      p.baseScale = 0.82 + Math.random() * 0.38;
      p.mat.color.setHex(PASTEL_FX_COLORS[(k + sparkCursor) % PASTEL_FX_COLORS.length]);
      p.mat.opacity = 0.95;
      p.mesh.position.set(Math.cos(angle) * 0.16, originY, Math.sin(angle) * 0.16);
      p.mesh.scale.setScalar(p.baseScale);
      p.mesh.visible = true;
    }
  };

  const updateParticles = (dt: number) => {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const u = p.age / p.life;
      p.vy += p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;

      if (p.isRing) {
        const s = p.baseScale * (0.55 + u * 1.9);
        p.mesh.scale.setScalar(s);
        p.mat.opacity = (1 - u) * 0.78;
      } else {
        p.mesh.rotation.x += p.spinX * dt;
        p.mesh.rotation.y += p.spinY * dt;
        const s = p.baseScale * (1 - u * 0.65);
        p.mesh.scale.setScalar(Math.max(0.05, s));
        p.mat.opacity = u < 0.25 ? 0.95 : (1 - (u - 0.25) / 0.75) * 0.95;
      }
    }
  };

  // --- Soft Semi-Transparent Circular Ground Shadow Blob ---
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getSoftShadowBlobTexture(),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const shadowDisk = new THREE.Mesh(new THREE.CircleGeometry(0.46, 28), shadowMat);
  shadowDisk.rotation.x = -Math.PI / 2;
  shadowDisk.position.y = 0.015;
  group.add(shadowDisk);

  // Floating 3D Emote Speech Bubble Sprite (above nametag)
  const emoteMat = new THREE.SpriteMaterial({
    transparent: true,
    depthTest: false,
  });
  const emoteSprite = new THREE.Sprite(emoteMat);
  emoteSprite.position.set(0, 2.46, 0);
  emoteSprite.scale.set(2.05, 0.62, 1);
  emoteSprite.renderOrder = 10;
  emoteSprite.visible = false;
  group.add(emoteSprite);

  // Animation state tracking
  const EMOTE_TOTAL_DURATION = 2.9;
  const CLAP_EMOTE_DURATION = 1.72;
  const CLAP_HIT_TIMES = [0.28, 0.68, 1.08]; // 1:1 synced with playEmoteSound('clap')
  const EMOTE_FADE_DURATION = 0.25;

  let walkPhase = 0;
  let idleTime = Math.random() * 10;
  let currentAngle = 0;
  let emoteRemaining = 0;
  let emoteElapsed = 0;
  let activeEmoteId: EmoteId = 'hello';
  let lastClapBeat = -1;
  let jumpBurst1Fired = false;
  let jumpBurst2Fired = false;
  let currentHopY = 0;

  const triggerEmote = (emojiOrId: string, text?: string, explicitId?: EmoteId) => {
    const resolvedId = resolveEmoteId(emojiOrId, text, explicitId);
    const defaults = EMOTE_DEFAULTS[resolvedId];
    const displayEmoji =
      emojiOrId === 'hello' ||
      emojiOrId === 'clap' ||
      emojiOrId === 'think' ||
      emojiOrId === 'voted'
        ? defaults.emoji
        : emojiOrId || defaults.emoji;
    const displayText = text && text.trim() ? text.trim() : defaults.text;

    const prevMap = emoteMat.map;
    const nextMap = createEmoteBubbleTexture(displayEmoji, displayText);
    emoteMat.map = nextMap;
    emoteMat.needsUpdate = true;
    if (prevMap) {
      prevMap.dispose();
    }
    emoteSprite.visible = true;
    activeEmoteId = resolvedId;
    emoteRemaining = resolvedId === 'clap' ? CLAP_EMOTE_DURATION : EMOTE_TOTAL_DURATION;
    emoteElapsed = 0;
    lastClapBeat = -1;
    jumpBurst1Fired = false;
    jumpBurst2Fired = false;
  };

  const update = (isMoving: boolean, dt: number, speed: number) => {
    const clampedDt = Math.min(Math.max(dt, 0.0001), 0.05);
    const smooth = 1 - Math.exp(-12 * clampedDt);
    const snappy = 1 - Math.exp(-20 * clampedDt);

    idleTime += clampedDt;
    updateParticles(clampedDt);

    // Update emote timer
    if (emoteRemaining > 0) {
      emoteRemaining -= clampedDt;
      emoteElapsed += clampedDt;
      if (emoteRemaining <= 0) {
        emoteRemaining = 0;
        emoteSprite.visible = false;
      }
    }

    // Subtle alive Idle baseline targets (always computed so emote ease-in-out blends seamlessly)
    const breathe = Math.sin(idleTime * 2.1);
    const idleArmSway = Math.sin(idleTime * 1.65);

    let tHopY = 0;
    let tRigRotY = 0;
    let tScaleX = 1 - breathe * 0.007;
    let tScaleY = 1 + breathe * 0.012;
    let tScaleZ = 1 - breathe * 0.007;

    let tTorsoY = TORSO_BASE_Y + breathe * 0.015;
    let tTorsoRotX = 0;
    let tTorsoRotY = 0;
    let tTorsoRotZ = 0;

    let tHeadRotX = breathe * 0.02;
    let tHeadRotY = 0;
    let tHeadRotZ = Math.sin(idleTime * 1.1) * 0.02;

    let tLeftArmX = LEFT_SHOULDER_BASE_X;
    let tLeftArmY = SHOULDER_BASE_Y;
    let tLeftArmZ = SHOULDER_BASE_Z;
    let tLeftArmRotX = 0.03 + idleArmSway * 0.035;
    let tLeftArmRotY = 0;
    let tLeftArmRotZ = -0.075 + idleArmSway * 0.025;
    let tLeftElbowRotX = -0.14;
    let tLeftElbowRotY = 0;
    let tLeftElbowRotZ = 0.04;

    let tRightArmX = RIGHT_SHOULDER_BASE_X;
    let tRightArmY = SHOULDER_BASE_Y;
    let tRightArmZ = SHOULDER_BASE_Z;
    let tRightArmRotX = 0.03 - idleArmSway * 0.035;
    let tRightArmRotY = 0;
    let tRightArmRotZ = 0.075 - idleArmSway * 0.025;
    let tRightElbowRotX = -0.14;
    let tRightElbowRotY = 0;
    let tRightElbowRotZ = -0.04;

    let tLeftHandRotX = 0;
    let tLeftHandRotY = 0;
    let tLeftHandRotZ = 0;
    let tRightHandRotX = 0;
    let tRightHandRotY = 0;
    let tRightHandRotZ = 0;

    let tLeftLegRotX = 0;
    let tRightLegRotX = 0;
    let useFastArmLerp = false;

    const isPlayingBodyEmote = emoteRemaining > 0 && !isMoving && type !== 'npc';

    if (isMoving) {
      // Immediately clear body emote spin/offset when user starts walking
      walkPhase += clampedDt * (speed > 0 ? speed * 7.8 : 7.2);
      const stride = Math.sin(walkPhase);
      const stepBounce = Math.abs(Math.sin(walkPhase));

      tHopY = stepBounce * 0.032;
      // Gentle bouncy clay squash & stretch synchronized to footsteps
      tScaleY = 1 + (stepBounce - 0.45) * 0.06;
      tScaleX = 1 - (stepBounce - 0.45) * 0.035;
      tScaleZ = tScaleX;

      // Legs swing briskly
      tLeftLegRotX = stride * 0.58;
      tRightLegRotX = -stride * 0.58;

      // Charming clay waddle + slight forward momentum lean + torso counter-twist
      tTorsoY = TORSO_BASE_Y + stepBounce * 0.028;
      tTorsoRotX = 0.06;
      tTorsoRotY = -stride * 0.095;
      tTorsoRotZ = stride * 0.075;

      // Head gently counter-stabilizes
      tHeadRotX = -0.03;
      tHeadRotY = stride * 0.08;
      tHeadRotZ = -stride * 0.04;

      // Arms cross-swing naturally with bent elbows (deeper bend on forward swing)
      tLeftArmRotX = -stride * 0.52;
      tLeftArmRotZ = -0.09;
      tLeftElbowRotX = -0.32 - Math.max(0, stride) * 0.38;
      tLeftElbowRotZ = 0.06;

      tRightArmRotX = stride * 0.52;
      tRightArmRotZ = 0.09;
      tRightElbowRotX = -0.32 - Math.max(0, -stride) * 0.38;
      tRightElbowRotZ = -0.06;
    } else if (isPlayingBodyEmote) {
      const t = emoteElapsed;
      // Smooth 0.25s ease-in & 0.25s ease-out envelope
      const enterW = smoothStep(t / EMOTE_FADE_DURATION);
      const exitW = smoothStep(emoteRemaining / EMOTE_FADE_DURATION);
      const w = enterW * exitW;

      if (activeEmoteId === 'hello') {
        // a) [😊 반가워요]: Polite gentle bow, raised shoulder, 65~72° bent elbow waving smoothly + phase-lag head tilt
        const bowArc = t < 0.9 ? Math.sin((t / 0.9) * Math.PI) : 0;
        const waveOsc = Math.sin(t * 11.5);
        const headLagOsc = Math.sin(t * 11.5 - 0.85);
        const bounce = Math.abs(Math.sin(t * 5.2));

        tHopY = bounce * 0.042 * w;
        tScaleY = 1 + (bounce - 0.35) * 0.045 * w;
        tScaleX = 1 - (bounce - 0.35) * 0.025 * w;
        tScaleZ = tScaleX;

        tTorsoY = TORSO_BASE_Y + bounce * 0.022 * w;
        tTorsoRotX = bowArc * 0.17 * w;
        tTorsoRotY = -0.08 * w;
        tTorsoRotZ = headLagOsc * 0.045 * w;

        // Head tilts warmly with subtle phase lag behind hand wave
        tHeadRotX = (bowArc * 0.12 - 0.03) * w;
        tHeadRotY = Math.sin(t * 3.6) * 0.1 * w;
        tHeadRotZ = headLagOsc * 0.15 * w;

        // Left arm softly relaxed & balanced
        tLeftArmRotX = THREE.MathUtils.lerp(tLeftArmRotX, 0.08, w);
        tLeftArmRotZ = THREE.MathUtils.lerp(tLeftArmRotZ, -0.18, w);
        tLeftElbowRotX = THREE.MathUtils.lerp(tLeftElbowRotX, -0.26, w);
        tLeftElbowRotZ = THREE.MathUtils.lerp(tLeftElbowRotZ, 0.08, w);

        // Right arm raised cleanly & elbow bent ~65~72° waving forearm/hand cheerfully
        tRightArmX = THREE.MathUtils.lerp(RIGHT_SHOULDER_BASE_X, RIGHT_SHOULDER_BASE_X + 0.015, w);
        tRightArmY = THREE.MathUtils.lerp(SHOULDER_BASE_Y, SHOULDER_BASE_Y + 0.025, w);
        tRightArmZ = THREE.MathUtils.lerp(SHOULDER_BASE_Z, 0.045, w);
        tRightArmRotX = THREE.MathUtils.lerp(tRightArmRotX, -0.34, w);
        tRightArmRotZ = THREE.MathUtils.lerp(tRightArmRotZ, 1.94 + waveOsc * 0.09, w);
        tRightElbowRotX = THREE.MathUtils.lerp(tRightElbowRotX, -0.22, w);
        // Elbow ~66° (1.15 rad) bent with breezy ±22° forearm wave & open palm facing forward
        tRightElbowRotZ = THREE.MathUtils.lerp(tRightElbowRotZ, 1.15 + waveOsc * 0.38, w);
        tRightHandRotY = THREE.MathUtils.lerp(tRightHandRotY, -1.15, w);
      } else if (activeEmoteId === 'clap') {
        // b) [👏 박수]: Calm, natural 3-hit applause ("짝 · 짝 · 짝") at [0.28, 0.68, 1.08]s
        //    1:1 synced with Web Audio API sound — open flat clay palms face each other flush and meet at chest center!
        useFastArmLerp = true;

        // Compute smooth anticipation -> crisp strike at hitTime -> brief hold & release for each of the 3 hits
        let clapClose = 0.08;
        for (let i = 0; i < CLAP_HIT_TIMES.length; i++) {
          const hitT = CLAP_HIT_TIMES[i];
          const dtHit = t - hitT;
          if (dtHit >= -0.16 && dtHit < 0) {
            // Crisp closing strike leading right into exact audio hit timestamp
            const u = (dtHit + 0.16) / 0.16;
            clapClose = Math.max(clapClose, Math.pow(u, 1.85));
          } else if (dtHit >= 0 && dtHit <= 0.19) {
            // Brief tactile palm contact (0..0.03s) then calm elastic open rebound
            const u = Math.max(0, (dtHit - 0.03) / 0.16);
            const release = 1 - smoothStep(u);
            clapClose = Math.max(clapClose, 0.08 + release * 0.92);
          }

          // Trigger 3D sparkle/ring burst strictly ONCE on each of the 3 hits (0.28s, 0.68s, 1.08s)
          if (t >= hitT && i > lastClapBeat) {
            lastClapBeat = i;
            spawnClapSparkleBurst();
          }
        }

        // Gentle, poised nod & subtle torso lift synced strictly to the 3 claps
        const impactBounce = clapClose * 0.018 * w;
        tTorsoY = TORSO_BASE_Y + impactBounce;
        tTorsoRotX = (0.035 + clapClose * 0.032) * w;
        tScaleY = 1 + (clapClose * 0.028 - 0.008) * w;
        tScaleX = 1 - (clapClose * 0.015 - 0.004) * w;
        tScaleZ = tScaleX;

        tHeadRotX = (0.03 + clapClose * 0.085) * w;
        tHeadRotZ = Math.sin(t * 3.8) * 0.04 * w;

        // Bring shoulders gently forward/inward so forearms meet comfortably in front of chest
        tLeftArmX = THREE.MathUtils.lerp(LEFT_SHOULDER_BASE_X, -0.184, w);
        tLeftArmY = THREE.MathUtils.lerp(SHOULDER_BASE_Y, SHOULDER_BASE_Y + clapClose * 0.01, w);
        tLeftArmZ = THREE.MathUtils.lerp(SHOULDER_BASE_Z, 0.068, w);

        tRightArmX = THREE.MathUtils.lerp(RIGHT_SHOULDER_BASE_X, 0.184, w);
        tRightArmY = THREE.MathUtils.lerp(SHOULDER_BASE_Y, SHOULDER_BASE_Y + clapClose * 0.01, w);
        tRightArmZ = THREE.MathUtils.lerp(SHOULDER_BASE_Z, 0.068, w);

        // Upper arms angled forward; swing inward on Y axis from open (0.08 rad) to palm-to-palm slap (0.58 rad)
        tLeftArmRotX = THREE.MathUtils.lerp(tLeftArmRotX, -0.52, w);
        tLeftArmRotY = THREE.MathUtils.lerp(tLeftArmRotY, 0.06 + clapClose * 0.52, w);
        tLeftArmRotZ = THREE.MathUtils.lerp(tLeftArmRotZ, -0.06, w);
        // Elbows cleanly bent forward so thumbs point up and open palms face each other
        tLeftElbowRotX = THREE.MathUtils.lerp(tLeftElbowRotX, -1.28, w);
        tLeftElbowRotY = THREE.MathUtils.lerp(tLeftElbowRotY, 0, w);
        tLeftElbowRotZ = THREE.MathUtils.lerp(tLeftElbowRotZ, 0.05, w);
        // Counter-rotate wrist slightly so flat open palms meet flush parallel at x = 0
        tLeftHandRotZ = THREE.MathUtils.lerp(tLeftHandRotZ, -0.44 * clapClose, w);

        tRightArmRotX = THREE.MathUtils.lerp(tRightArmRotX, -0.52, w);
        tRightArmRotY = THREE.MathUtils.lerp(tRightArmRotY, -(0.06 + clapClose * 0.52), w);
        tRightArmRotZ = THREE.MathUtils.lerp(tRightArmRotZ, 0.06, w);
        tRightElbowRotX = THREE.MathUtils.lerp(tRightElbowRotX, -1.28, w);
        tRightElbowRotY = THREE.MathUtils.lerp(tRightElbowRotY, 0, w);
        tRightElbowRotZ = THREE.MathUtils.lerp(tRightElbowRotZ, -0.05, w);
        tRightHandRotZ = THREE.MathUtils.lerp(tRightHandRotZ, 0.44 * clapClose, w);
      } else if (activeEmoteId === 'think') {
        // c) [🤔 신중고민]: Shifted weight, slight torso twist, left hand on hip,
        //    right shoulder raised + right elbow deeply bent so rightHand rests directly under chin!
        const ponderWave = Math.sin(t * 2.1);
        const ponderCos = Math.cos(t * 1.75);

        tTorsoY = TORSO_BASE_Y + Math.sin(t * 1.9) * 0.01 * w;
        tTorsoRotX = 0.06 * w;
        tTorsoRotY = -0.13 * w;
        tTorsoRotZ = (-0.07 + ponderWave * 0.025) * w;

        // Thoughtful slow head sway while keeping chin nestled onto right hand
        tHeadRotX = (-0.03 + Math.sin(t * 2.0) * 0.035) * w;
        tHeadRotY = ponderCos * 0.15 * w;
        tHeadRotZ = (0.06 + ponderWave * 0.14) * w;

        // Left arm folded naturally onto waist/hip
        tLeftArmX = THREE.MathUtils.lerp(LEFT_SHOULDER_BASE_X, -0.225, w);
        tLeftArmZ = THREE.MathUtils.lerp(SHOULDER_BASE_Z, 0.02, w);
        tLeftArmRotX = THREE.MathUtils.lerp(tLeftArmRotX, -0.16, w);
        tLeftArmRotZ = THREE.MathUtils.lerp(tLeftArmRotZ, -0.54, w);
        tLeftElbowRotX = THREE.MathUtils.lerp(tLeftElbowRotX, -0.24, w);
        tLeftElbowRotZ = THREE.MathUtils.lerp(tLeftElbowRotZ, 1.18, w);

        // Right arm raised & deeply bent so hand physically touches under the chin
        tRightArmX = THREE.MathUtils.lerp(RIGHT_SHOULDER_BASE_X, 0.198, w);
        tRightArmY = THREE.MathUtils.lerp(SHOULDER_BASE_Y, SHOULDER_BASE_Y + 0.015, w);
        tRightArmZ = THREE.MathUtils.lerp(SHOULDER_BASE_Z, 0.052, w);
        tRightArmRotX = THREE.MathUtils.lerp(tRightArmRotX, -1.16, w);
        tRightArmRotZ = THREE.MathUtils.lerp(tRightArmRotZ, -0.18, w);
        tRightElbowRotX = THREE.MathUtils.lerp(tRightElbowRotX, -1.94 + ponderWave * 0.05, w);
        tRightElbowRotZ = THREE.MathUtils.lerp(tRightElbowRotZ, -0.78, w);

        // Slight relaxed weight shift in legs
        tLeftLegRotX = 0.06 * w;
        tRightLegRotX = -0.05 * w;
      } else {
        // d) [🗳️ 투표완료!]: 0.2s anticipation crouch (squash) -> 2 elastic 360° V-hurrah jumps
        //    with airborne stretch, juicy landing squash, and apex 3D confetti bursts!
        useFastArmLerp = true;

        const ANTICIPATION_END = 0.2;
        const J1_START = 0.2;
        const J1_END = 1.15;
        const LAND1_END = 1.28;
        const J2_START = 1.28;
        const J2_END = 2.22;
        const LAND2_END = 2.44;

        if (t < ANTICIPATION_END) {
          // Phase 1: 0.2s elastic crouch anticipation (scale.y = 0.86, scale.xz = 1.10)
          const u = smoothStep(t / ANTICIPATION_END);
          tHopY = 0;
          tScaleY = THREE.MathUtils.lerp(1, 0.86, u);
          tScaleX = THREE.MathUtils.lerp(1, 1.1, u);
          tScaleZ = tScaleX;
          tTorsoRotX = 0.2 * u;
          tHeadRotX = -0.12 * u;

          // Pull arms back & bend elbows to coil energy for the jump
          tLeftArmRotX = 0.45 * u;
          tLeftArmRotZ = -0.26 * u;
          tLeftElbowRotX = -0.85 * u;
          tRightArmRotX = 0.45 * u;
          tRightArmRotZ = 0.26 * u;
          tRightElbowRotX = -0.85 * u;
          tLeftLegRotX = -0.24 * u;
          tRightLegRotX = -0.24 * u;
        } else if (t < J1_END) {
          // Jump 1: Stretch + V-hurrah arms + smooth 360° spin + apex confetti burst
          const u = (t - J1_START) / (J1_END - J1_START);
          const arc = Math.sin(u * Math.PI);
          tHopY = arc * 0.48;

          const stretch = Math.sin(u * Math.PI);
          tScaleY = 1 + stretch * 0.12;
          tScaleX = 1 - stretch * 0.08;
          tScaleZ = tScaleX;

          tRigRotY = smoothStep(u) * Math.PI * 2;
          tTorsoRotX = -0.09 * arc;
          tHeadRotX = -0.15 * arc;
          tHeadRotZ = Math.sin(u * Math.PI * 2) * 0.09;

          // Wide joyful V-arms with elbows open
          tLeftArmRotX = -2.78;
          tLeftArmRotZ = -0.45;
          tLeftElbowRotX = -0.06;
          tLeftElbowRotZ = 0.06;

          tRightArmRotX = -2.78;
          tRightArmRotZ = 0.45;
          tRightElbowRotX = -0.06;
          tRightElbowRotZ = -0.06;

          const kick = Math.sin(u * Math.PI * 3) * 0.42;
          tLeftLegRotX = kick;
          tRightLegRotX = -kick;

          if (u >= 0.44 && !jumpBurst1Fired) {
            jumpBurst1Fired = true;
            spawnJumpConfettiBurst(1.45);
          }
        } else if (t < LAND1_END) {
          // Juicy clay squash on first landing before second springy jump
          const u = (t - J1_END) / (LAND1_END - J1_END);
          const sq = Math.sin(u * Math.PI);
          tHopY = 0;
          tRigRotY = Math.PI * 2;
          tScaleY = 1 - sq * 0.14; // dips to 0.86
          tScaleX = 1 + sq * 0.1; // bulges to 1.10
          tScaleZ = tScaleX;
          tTorsoRotX = 0.16 * sq;

          tLeftArmRotX = -1.6;
          tLeftArmRotZ = -0.42;
          tLeftElbowRotX = -0.55;
          tRightArmRotX = -1.6;
          tRightArmRotZ = 0.42;
          tRightElbowRotX = -0.55;
        } else if (t < J2_END) {
          // Jump 2: Second elastic 360° V-hurrah jump + second apex confetti burst
          const u = (t - J2_START) / (J2_END - J2_START);
          const arc = Math.sin(u * Math.PI);
          tHopY = arc * 0.44;

          const stretch = Math.sin(u * Math.PI);
          tScaleY = 1 + stretch * 0.12;
          tScaleX = 1 - stretch * 0.08;
          tScaleZ = tScaleX;

          tRigRotY = Math.PI * 2 + smoothStep(u) * Math.PI * 2;
          tTorsoRotX = -0.08 * arc;
          tHeadRotX = -0.14 * arc;
          tHeadRotZ = Math.sin(u * Math.PI * 2) * 0.08;

          tLeftArmRotX = -2.76;
          tLeftArmRotZ = -0.46;
          tLeftElbowRotX = -0.06;
          tLeftElbowRotZ = 0.06;

          tRightArmRotX = -2.76;
          tRightArmRotZ = 0.46;
          tRightElbowRotX = -0.06;
          tRightElbowRotZ = -0.06;

          const kick = Math.sin(u * Math.PI * 3) * 0.38;
          tLeftLegRotX = -kick;
          tRightLegRotX = kick;

          if (u >= 0.44 && !jumpBurst2Fired) {
            jumpBurst2Fired = true;
            spawnJumpConfettiBurst(1.42);
          }
        } else if (t < LAND2_END) {
          // Soft elastic landing cushion & triumphant V-pose hold fading out cleanly
          const u = (t - J2_END) / (LAND2_END - J2_END);
          const sq = Math.sin(u * Math.PI);
          tHopY = 0;
          tRigRotY = Math.PI * 4;
          tScaleY = 1 - sq * 0.12;
          tScaleX = 1 + sq * 0.085;
          tScaleZ = tScaleX;
          tTorsoRotX = 0.1 * sq;

          tLeftArmRotX = THREE.MathUtils.lerp(-2.5, tLeftArmRotX, u * 0.5);
          tLeftArmRotZ = THREE.MathUtils.lerp(-0.4, tLeftArmRotZ, u * 0.5);
          tRightArmRotX = THREE.MathUtils.lerp(-2.5, tRightArmRotX, u * 0.5);
          tRightArmRotZ = THREE.MathUtils.lerp(0.4, tRightArmRotZ, u * 0.5);
        } else {
          // Final 0.25s+ gentle settle back to idle neutral
          tRigRotY = Math.PI * 4;
          tLeftArmRotX = THREE.MathUtils.lerp(tLeftArmRotX, -1.2, exitW * 0.5);
          tRightArmRotX = THREE.MathUtils.lerp(tRightArmRotX, -1.2, exitW * 0.5);
        }
      }
    } else if (type === 'npc') {
      // Friendly clay NPC waving gently behind the verification desk
      tLeftArmRotX = -0.18;
      tLeftArmRotZ = -0.1;
      tLeftElbowRotX = -0.35;

      tRightArmRotX = -0.35;
      tRightArmRotZ = 0.52;
      tRightElbowRotX = -0.55;
      tRightElbowRotZ = 0.35 + Math.sin(idleTime * 2.8) * 0.22;
      tHeadRotY = Math.sin(idleTime * 0.85) * 0.16;
      tHeadRotZ = Math.sin(idleTime * 1.4) * 0.05;
    }

    // Wrap rigGroup.rotation.y smoothly to nearest 0 when returning to idle/walk
    if (!isPlayingBodyEmote || activeEmoteId !== 'voted') {
      const wrapped = ((rigGroup.rotation.y + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      rigGroup.rotation.y = wrapped;
    }

    // Apply frame-independent smooth Lerp damping across ALL joints, offsets, & squash/stretch
    const armSmooth = useFastArmLerp ? snappy : smooth;

    currentHopY = THREE.MathUtils.lerp(currentHopY, tHopY, snappy);
    rigGroup.position.y = currentHopY;
    rigGroup.rotation.y = THREE.MathUtils.lerp(
      rigGroup.rotation.y,
      tRigRotY,
      activeEmoteId === 'voted' && isPlayingBodyEmote ? snappy : smooth
    );
    rigGroup.scale.set(
      THREE.MathUtils.lerp(rigGroup.scale.x, tScaleX, snappy),
      THREE.MathUtils.lerp(rigGroup.scale.y, tScaleY, snappy),
      THREE.MathUtils.lerp(rigGroup.scale.z, tScaleZ, snappy)
    );

    pelvisMesh.position.y = PELVIS_BASE_Y;
    leftLegPivot.position.y = LEG_PIVOT_BASE_Y;
    rightLegPivot.position.y = LEG_PIVOT_BASE_Y;
    leftLegPivot.rotation.x = THREE.MathUtils.lerp(leftLegPivot.rotation.x, tLeftLegRotX, smooth);
    rightLegPivot.rotation.x = THREE.MathUtils.lerp(rightLegPivot.rotation.x, tRightLegRotX, smooth);

    torsoGroup.position.y = THREE.MathUtils.lerp(torsoGroup.position.y, tTorsoY, smooth);
    torsoGroup.rotation.x = THREE.MathUtils.lerp(torsoGroup.rotation.x, tTorsoRotX, smooth);
    torsoGroup.rotation.y = THREE.MathUtils.lerp(torsoGroup.rotation.y, tTorsoRotY, smooth);
    torsoGroup.rotation.z = THREE.MathUtils.lerp(torsoGroup.rotation.z, tTorsoRotZ, smooth);

    headGroup.rotation.x = THREE.MathUtils.lerp(headGroup.rotation.x, tHeadRotX, smooth);
    headGroup.rotation.y = THREE.MathUtils.lerp(headGroup.rotation.y, tHeadRotY, smooth);
    headGroup.rotation.z = THREE.MathUtils.lerp(headGroup.rotation.z, tHeadRotZ, smooth);

    leftArm.position.x = THREE.MathUtils.lerp(leftArm.position.x, tLeftArmX, armSmooth);
    leftArm.position.y = THREE.MathUtils.lerp(leftArm.position.y, tLeftArmY, armSmooth);
    leftArm.position.z = THREE.MathUtils.lerp(leftArm.position.z, tLeftArmZ, armSmooth);
    leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, tLeftArmRotX, armSmooth);
    leftArm.rotation.y = THREE.MathUtils.lerp(leftArm.rotation.y, tLeftArmRotY, armSmooth);
    leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, tLeftArmRotZ, armSmooth);

    leftElbow.rotation.x = THREE.MathUtils.lerp(leftElbow.rotation.x, tLeftElbowRotX, armSmooth);
    leftElbow.rotation.y = THREE.MathUtils.lerp(leftElbow.rotation.y, tLeftElbowRotY, armSmooth);
    leftElbow.rotation.z = THREE.MathUtils.lerp(leftElbow.rotation.z, tLeftElbowRotZ, armSmooth);

    rightArm.position.x = THREE.MathUtils.lerp(rightArm.position.x, tRightArmX, armSmooth);
    rightArm.position.y = THREE.MathUtils.lerp(rightArm.position.y, tRightArmY, armSmooth);
    rightArm.position.z = THREE.MathUtils.lerp(rightArm.position.z, tRightArmZ, armSmooth);
    rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, tRightArmRotX, armSmooth);
    rightArm.rotation.y = THREE.MathUtils.lerp(rightArm.rotation.y, tRightArmRotY, armSmooth);
    rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, tRightArmRotZ, armSmooth);

    rightElbow.rotation.x = THREE.MathUtils.lerp(rightElbow.rotation.x, tRightElbowRotX, armSmooth);
    rightElbow.rotation.y = THREE.MathUtils.lerp(rightElbow.rotation.y, tRightElbowRotY, armSmooth);
    rightElbow.rotation.z = THREE.MathUtils.lerp(rightElbow.rotation.z, tRightElbowRotZ, armSmooth);

    leftHand.rotation.x = THREE.MathUtils.lerp(leftHand.rotation.x, tLeftHandRotX, armSmooth);
    leftHand.rotation.y = THREE.MathUtils.lerp(leftHand.rotation.y, tLeftHandRotY, armSmooth);
    leftHand.rotation.z = THREE.MathUtils.lerp(leftHand.rotation.z, tLeftHandRotZ, armSmooth);

    rightHand.rotation.x = THREE.MathUtils.lerp(rightHand.rotation.x, tRightHandRotX, armSmooth);
    rightHand.rotation.y = THREE.MathUtils.lerp(rightHand.rotation.y, tRightHandRotY, armSmooth);
    rightHand.rotation.z = THREE.MathUtils.lerp(rightHand.rotation.z, tRightHandRotZ, armSmooth);

    // Ground shadow blob gently tightens when jumping for realistic miniature contact depth
    const shadowScale = Math.max(0.62, 1.0 - currentHopY * 0.55);
    shadowDisk.scale.set(shadowScale, shadowScale, 1);
    shadowMat.opacity = Math.max(0.42, 0.95 - currentHopY * 0.85);

    if (emoteSprite.visible) {
      emoteSprite.position.y = 2.46 + currentHopY + Math.sin(emoteElapsed * 4.5) * 0.05;
    }
  };

  const lookAtAngle = (angle: number) => {
    currentAngle = angle;
    group.rotation.y = currentAngle;
  };

  const dispose = () => {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    const disposedTexs = new Set<THREE.Texture>();

    group.traverse((obj) => {
      if (obj.userData?.isNameTag) return;
      const meshOrSprite = obj as THREE.Mesh | THREE.Sprite;
      if (meshOrSprite.geometry && !disposedGeos.has(meshOrSprite.geometry)) {
        disposedGeos.add(meshOrSprite.geometry);
        meshOrSprite.geometry.dispose();
      }
      const rawMat = (meshOrSprite as THREE.Mesh).material;
      if (rawMat) {
        const mats = Array.isArray(rawMat) ? rawMat : [rawMat];
        for (const m of mats) {
          if (!m || disposedMats.has(m)) continue;
          disposedMats.add(m);
          const texMap = (m as THREE.MeshStandardMaterial | THREE.SpriteMaterial).map;
          if (texMap && texMap !== cachedShadowBlobTexture && !disposedTexs.has(texMap)) {
            disposedTexs.add(texMap);
            texMap.dispose();
          }
          m.dispose();
        }
      }
    });
  };

  return {
    group,
    update,
    lookAtAngle,
    triggerEmote,
    setWinterTheme,
    setOutfitTheme,
    dispose,
    type,
  };
}

/**
 * Disposes a 3D billboard name tag sprite's geometry, CanvasTexture, and SpriteMaterial cleanly
 */
export function disposeNameTagSprite(sprite?: THREE.Sprite | null): void {
  if (!sprite) return;
  if (sprite.geometry) {
    sprite.geometry.dispose();
  }
  const mat = sprite.material as THREE.SpriteMaterial | undefined;
  if (mat) {
    if (mat.map) {
      mat.map.dispose();
    }
    mat.dispose();
  }
}

/**
 * Creates a soft rounded pill-shaped 3D billboard name tag sprite above the clay figure's head
 */
export function createNameTagSprite(name: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 76;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const x = 10;
    const y = 10;
    const w = canvas.width - 20;
    const h = canvas.height - 20;
    const r = h / 2;

    ctx.save();
    ctx.shadowColor = 'rgba(72, 52, 36, 0.22)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;

    ctx.fillStyle = 'rgba(255, 250, 242, 0.92)';
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(196, 165, 134, 0.9)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#3b2b22';
    ctx.font =
      'bold 26px "Pretendard", "Noto Sans KR", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const trimmed = name.length > 14 ? `${name.slice(0, 14)}…` : name;
    ctx.fillText(trimmed, canvas.width / 2, canvas.height / 2 + 1);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  const spriteMat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
  });

  const sprite = new THREE.Sprite(spriteMat);
  sprite.userData.isNameTag = true;
  sprite.position.set(0, 1.9, 0);
  sprite.scale.set(1.52, 0.36, 1);
  sprite.renderOrder = 9;
  return sprite;
}
